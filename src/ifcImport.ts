/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A room from an IFC model: ifc-lite meshes the file, the chosen IfcSpace's
 * floor outline becomes the room polygon, windows and doors next to its walls
 * become openings. Works for any space, however it is modelled, because it
 * reads the geometry, not the representation.
 */

import { ccw, dist, dot, sub, wallOf, type Opening, type Pt, type Room } from './model.js';
import type { MeshData } from './geometry.js';

export interface SpaceInfo {
  expressId: number;
  name: string;
  longName: string;
  storey: string;
  area: number;
}

export interface IfcModel {
  meshes: MeshData[];
  classes: Map<number, { cls: string; name: string; longName: string }>;
  spaces: SpaceInfo[];
}

/** Class, Name and LongName per entity, straight from the STEP text. */
function indexStep(text: string): Map<number, { cls: string; name: string; longName: string }> {
  const out = new Map<number, { cls: string; name: string; longName: string }>();
  const re = /^#(\d+)\s*=\s*(IFC[A-Z0-9]+)\s*\(\s*'[^']*'\s*,\s*[^,]*,\s*(?:'((?:[^']|'')*)'|\$)\s*,([^;]*)/gim;
  for (const m of text.matchAll(re)) {
    const cls = m[2].toUpperCase();
    let longName = '';
    if (cls === 'IFCSPACE') {
      const strs = [...m[4].matchAll(/'((?:[^']|'')*)'/g)].map((x) => x[1]);
      longName = strs[strs.length - 1] ?? '';
    }
    out.set(Number(m[1]), { cls, name: decode(m[3] ?? ''), longName: decode(longName) });
  }
  return out;
}

function decode(s: string): string {
  return s
    .replace(/''/g, "'")
    .replace(/\\X2\\([0-9A-F]+)\\X0\\/gi, (_, hex: string) => String.fromCharCode(...(hex.match(/.{4}/g) ?? []).map((h) => parseInt(h, 16))))
    .replace(/\\S\\(.)/g, (_, c: string) => String.fromCharCode(c.charCodeAt(0) + 128));
}

/** Points of a mesh in plan (mm) and height (mm). ifc-lite meshes are y-up, plan y is -z. */
function planPoints(m: MeshData): Array<{ x: number; y: number; z: number }> {
  const o = m.origin ?? [0, 0, 0];
  const out: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < m.positions.length; i += 3) {
    out.push({ x: (m.positions[i] + o[0]) * 1000, y: -(m.positions[i + 2] + o[2]) * 1000, z: (m.positions[i + 1] + o[1]) * 1000 });
  }
  return out;
}

export function readModel(text: string, meshes: MeshData[]): IfcModel {
  const classes = indexStep(text);
  const spaces: SpaceInfo[] = [];
  const seen = new Set<number>();
  for (const m of meshes) {
    const c = classes.get(m.expressId);
    if (c?.cls !== 'IFCSPACE' || seen.has(m.expressId)) continue;
    seen.add(m.expressId);
    const outline = spaceOutline(meshes.filter((x) => x.expressId === m.expressId));
    spaces.push({ expressId: m.expressId, name: c.name, longName: c.longName, storey: '', area: outline ? Math.abs(area(outline.pts)) / 1e6 : 0 });
  }
  spaces.sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
  return { meshes, classes, spaces };
}

function area(pts: Pt[]) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

/** The floor outline of a space: edges of its lowest faces that belong to one triangle only. */
export function spaceOutline(ms: MeshData[]): { pts: Pt[]; floor: number; height: number } | null {
  const all: Array<{ x: number; y: number; z: number }> = [];
  const tris: Array<[{ x: number; y: number; z: number }, { x: number; y: number; z: number }, { x: number; y: number; z: number }]> = [];
  for (const m of ms) {
    const p = planPoints(m);
    all.push(...p);
    for (let i = 0; i < m.indices.length; i += 3) tris.push([p[m.indices[i]], p[m.indices[i + 1]], p[m.indices[i + 2]]]);
  }
  if (!all.length) return null;
  const floor = Math.min(...all.map((p) => p.z));
  const top = Math.max(...all.map((p) => p.z));
  const key = (p: { x: number; y: number }) => `${Math.round(p.x)},${Math.round(p.y)}`;
  const edges = new Map<string, { a: Pt; b: Pt; n: number }>();
  for (const t of tris) {
    if (!t.every((p) => Math.abs(p.z - floor) < 2)) continue;
    for (let k = 0; k < 3; k++) {
      const a = t[k];
      const b = t[(k + 1) % 3];
      const ka = key(a);
      const kb = key(b);
      if (ka === kb) continue;
      const id = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const e = edges.get(id);
      if (e) e.n += 1;
      else edges.set(id, { a: { x: Math.round(a.x), y: Math.round(a.y) }, b: { x: Math.round(b.x), y: Math.round(b.y) }, n: 1 });
    }
  }
  const boundary = [...edges.values()].filter((e) => e.n === 1);
  if (boundary.length < 3) return null;
  // Chain the boundary edges into loops, keep the longest.
  const adj = new Map<string, Pt[]>();
  for (const e of boundary) {
    adj.set(key(e.a), [...(adj.get(key(e.a)) ?? []), e.b]);
    adj.set(key(e.b), [...(adj.get(key(e.b)) ?? []), e.a]);
  }
  const used = new Set<string>();
  let best: Pt[] = [];
  for (const e of boundary) {
    const start = key(e.a);
    if (used.has(start)) continue;
    const loop: Pt[] = [e.a];
    used.add(start);
    let prev = e.a;
    let cur = e.b;
    for (let guard = 0; guard < 10000; guard++) {
      const kc = key(cur);
      if (kc === start) break;
      loop.push(cur);
      used.add(kc);
      const next = (adj.get(kc) ?? []).find((q) => key(q) !== key(prev) && (!used.has(key(q)) || key(q) === start));
      if (!next) break;
      prev = cur;
      cur = next;
    }
    if (loop.length > best.length) best = loop;
  }
  // Drop points on straight lines.
  const simple: Pt[] = [];
  for (let i = 0; i < best.length; i++) {
    const a = best[(i - 1 + best.length) % best.length];
    const b = best[i];
    const c = best[(i + 1) % best.length];
    const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cr) / Math.max(1, dist(a, b) * dist(b, c)) > 0.01) simple.push(b);
  }
  if (simple.length < 3) return null;
  return { pts: ccw(simple), floor, height: top - floor };
}

/** The room of a space, moved so its lower left corner sits at the origin, with the windows and doors on its walls. */
export function roomFromSpace(model: IfcModel, expressId: number, fileName: string): Room | null {
  const ms = model.meshes.filter((m) => m.expressId === expressId);
  const outline = spaceOutline(ms);
  if (!outline) return null;
  const ox = Math.min(...outline.pts.map((p) => p.x));
  const oy = Math.min(...outline.pts.map((p) => p.y));
  const pts = outline.pts.map((p) => ({ x: p.x - ox, y: p.y - oy }));
  const info = model.classes.get(expressId);
  const room: Room = {
    name: [info?.name, info?.longName].filter(Boolean).join(' ') || 'Raum',
    pts,
    height: Math.round(outline.height / 10) * 10 || 2500,
    wallThickness: 150,
    openings: [],
    source: fileName,
    at: { x: Math.round(ox), y: Math.round(oy), z: Math.round(outline.floor) },
  };
  // Openings: windows and doors whose footprint lies on one of the room's walls.
  const byId = new Map<number, MeshData[]>();
  for (const m of model.meshes) {
    const c = model.classes.get(m.expressId)?.cls;
    if (c !== 'IFCWINDOW' && c !== 'IFCDOOR' && c !== 'IFCDOORSTANDARDCASE' && c !== 'IFCWINDOWSTANDARDCASE') continue;
    byId.set(m.expressId, [...(byId.get(m.expressId) ?? []), m]);
  }
  let n = 0;
  for (const [id, list] of byId) {
    const p = list.flatMap(planPoints).map((q) => ({ x: q.x - ox, y: q.y - oy, z: q.z }));
    const zMin = Math.min(...p.map((q) => q.z));
    const zMax = Math.max(...p.map((q) => q.z));
    if (zMax < outline.floor + 100 || zMin > outline.floor + outline.height - 100) continue;
    const c = { x: p.reduce((a, q) => a + q.x, 0) / p.length, y: p.reduce((a, q) => a + q.y, 0) / p.length };
    let best: { wall: number; d: number } | null = null;
    for (let i = 0; i < pts.length; i++) {
      const wl = wallOf(room, i);
      const s = dot(sub(c, wl.a), wl.u);
      const d = Math.abs(dot(sub(c, wl.a), wl.n));
      if (s < -50 || s > wl.length + 50 || d > 450) continue;
      if (!best || d < best.d) best = { wall: i, d };
    }
    if (!best) continue;
    const wl = wallOf(room, best.wall);
    const ss = p.map((q) => dot(sub(q, wl.a), wl.u));
    const s0 = Math.max(0, Math.min(...ss));
    const s1 = Math.min(wl.length, Math.max(...ss));
    if (s1 - s0 < 300) continue;
    const isDoor = model.classes.get(id)!.cls.startsWith('IFCDOOR');
    const sill = Math.max(0, Math.round((zMin - outline.floor) / 10) * 10);
    const op: Opening = {
      id: `ifc${id}`,
      kind: isDoor ? 'tuer' : 'fenster',
      wall: best.wall,
      offset: Math.round(s0 / 10) * 10,
      width: Math.round((s1 - s0) / 10) * 10,
      sill: isDoor ? 0 : sill,
      height: Math.round((zMax - Math.max(zMin, outline.floor)) / 10) * 10,
      ...(isDoor ? { hinge: 'a' as const, inward: true } : {}),
    };
    room.openings.push(op);
    n += 1;
  }
  void n;
  return room;
}
