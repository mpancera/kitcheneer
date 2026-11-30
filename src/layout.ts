/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Where things go: snapping an element to walls and neighbours, the worktop
 * that follows the base units, and a proposal that fills a room with a kitchen
 * of a chosen form.
 */

import {
  CATALOG, add, bandOf, cross, dirOf, dot, left, mul, newItem, segDist, sub, wallOf, zRange,
  type Band, type Cutout, type Item, type ItemType, type Project, type Pt, type Room, type Settings,
} from './model.js';

const SNAP = 80;

/** Elements standing against wall i: their back on the wall line, parallel to it. */
export function onWall(room: Room, i: number, it: Item, tol = 25): { s: number } | null {
  const w = wallOf(room, i);
  const u = dirOf(it.rot);
  if (cross(u, w.u) > 0.01 || dot(u, w.u) < 0.99) return null;
  const p = { x: it.x, y: it.y };
  const off = dot(sub(p, w.a), w.n);
  if (Math.abs(off) > tol) return null;
  const s = dot(sub(p, w.a), w.u);
  if (s < -tol || s + it.w > w.length + tol) return null;
  return { s };
}

export function wallIndexOf(room: Room, it: Item): number {
  for (let i = 0; i < room.pts.length; i++) if (onWall(room, i, it)) return i;
  return -1;
}

function cornersOf(it: Item): Pt[] {
  const u = dirOf(it.rot);
  const n = left(u);
  const p = { x: it.x, y: it.y };
  return [p, add(p, mul(u, it.w)), add(add(p, mul(u, it.w)), mul(n, it.d)), add(p, mul(n, it.d))];
}

function inPoly(p: Pt, pts: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Smallest distance between two convex polygons that do not overlap (0 if a corner lies inside). */
export function polyGap(a: readonly Pt[], b: readonly Pt[]): number {
  let g = Infinity;
  for (const [p, q] of [[a, b], [b, a]] as const) {
    for (const x of p) {
      if (inPoly(x, q)) return 0;
      for (let i = 0; i < q.length; i++) g = Math.min(g, segDist(x, q[i], q[(i + 1) % q.length]).d);
    }
  }
  return g;
}

const rowOf = (b: Band): Band => (b === 'wand' ? 'unter' : b);
const sameBand = (a: Band, b: Band) => (a === 'hoch' || b === 'hoch' ? true : rowOf(a) === rowOf(b));

/**
 * Snaps an element whose centre the pointer holds at `c`: against the nearest
 * wall (back to the wall, front into the room), then to the ends of its
 * neighbours, the wall ends, the corner depth and the edges of openings.
 */
export function snapItem(project: Project, it: Item, c: Pt, free = false): Item {
  const { room, items } = project;
  const band = bandOf(it);
  if (band === 'frei' || free) {
    const u = dirOf(it.rot);
    const n = left(u);
    const p = sub(sub(c, mul(u, it.w / 2)), mul(n, it.d / 2));
    const g = free ? 10 : 50;
    return { ...it, x: Math.round(p.x / g) * g, y: Math.round(p.y / g) * g };
  }
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < room.pts.length; i++) {
    if (room.open?.includes(i)) continue;
    const w = wallOf(room, i);
    // Inside only: the pointer must be on the room side of the wall.
    if (dot(sub(c, w.a), w.n) < -100) continue;
    const { d } = segDist(c, w.a, w.b);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (best < 0) return it;
  const w = wallOf(room, best);
  let s = dot(sub(c, w.a), w.u) - it.w / 2;
  const targets: number[] = [0, w.length - it.w];
  for (const o of items) {
    if (o.id === it.id || !sameBand(bandOf(o), band)) continue;
    const at = onWall(room, best, o);
    if (at) targets.push(at.s + o.w, at.s - it.w);
  }
  // The corner: the depth of a run on the neighbouring wall.
  const depth = band === 'ober' ? project.settings.upperDepth : 600;
  targets.push(depth, w.length - depth - it.w);
  for (const op of room.openings) {
    if (op.wall !== best) continue;
    targets.push(op.offset - it.w, op.offset + op.width, op.offset + op.width / 2 - it.w / 2);
  }
  let snapped = s;
  let gap = SNAP;
  for (const t of targets) {
    if (Math.abs(t - s) < gap) {
      gap = Math.abs(t - s);
      snapped = t;
    }
  }
  s = Math.max(0, Math.min(w.length - it.w, Math.round(snapped)));
  const p = add(w.a, mul(w.u, s));
  const rot = Math.round((Math.atan2(w.u.y, w.u.x) * 180) / Math.PI * 1000) / 1000;
  return { ...it, x: Math.round(p.x), y: Math.round(p.y), rot };
}

// --- Worktop ---------------------------------------------------------------------------

export interface Worktop {
  id: string;
  /** Back-left corner, direction, length and depth, mm. */
  p: Pt;
  rot: number;
  length: number;
  depth: number;
  items: Item[];
  cutouts: Array<{ kind: Cutout; s: number; w: number; item: Item }>;
}

/**
 * The worktop: one plate per row of base units that touch one another along
 * the same back line. Where two rows meet in a corner, the second plate starts
 * at the front edge of the first.
 */
export function worktops(project: Project): Worktop[] {
  const { items, settings } = project;
  const base = items.filter((it) => bandOf(it) === 'unter');
  const groups = new Map<string, Item[]>();
  for (const it of base) {
    const u = dirOf(it.rot);
    const n = left(u);
    const key = `${Math.round(((it.rot % 360) + 360) % 360)}|${Math.round(dot({ x: it.x, y: it.y }, n) / 10)}`;
    const list = groups.get(key) ?? [];
    list.push(it);
    groups.set(key, list);
  }
  const out: Worktop[] = [];
  for (const list of groups.values()) {
    const u = dirOf(list[0].rot);
    const along = (it: Item) => dot({ x: it.x, y: it.y }, u);
    list.sort((a, b) => along(a) - along(b));
    let run: Item[] = [];
    const flush = () => {
      if (!run.length) return;
      const first = run[0];
      const s0 = along(first);
      const last = run[run.length - 1];
      const lengthMm = along(last) + last.w - s0;
      const depth = Math.max(...run.map((r) => r.d)) + settings.worktopOverhang;
      const cutouts = run
        .filter((r) => CATALOG[r.type].cutout)
        .flatMap((r) => {
          const n = CATALOG[r.type].basins ?? 1;
          return [...Array(n).keys()].map((k) => ({ kind: CATALOG[r.type].cutout!, s: along(r) - s0 + (r.w * k) / n, w: r.w / n, item: r }));
        });
      out.push({ id: `wt-${first.id}`, p: { x: first.x, y: first.y }, rot: first.rot, length: lengthMm, depth, items: run, cutouts });
      run = [];
    };
    for (const it of list) {
      const prev = run[run.length - 1];
      if (prev && along(it) - (along(prev) + prev.w) > 5) flush();
      run.push(it);
    }
    flush();
  }
  // Corners: a plate whose end lies inside another plate starts at that plate's front.
  for (const a of out) {
    for (const b of out) {
      if (a === b) continue;
      const ub = dirOf(b.rot);
      const nb = left(ub);
      const ua = dirOf(a.rot);
      if (Math.abs(dot(ua, ub)) > 0.01) continue;
      const inside = (q: Pt) => {
        const s = dot(sub(q, b.p), ub);
        const t = dot(sub(q, b.p), nb);
        return s > -1 && s < b.length + 1 && t > -1 && t < b.depth - 0.5;
      };
      const na = left(ua);
      const probe = (s: number) => add(add(a.p, mul(ua, s)), mul(na, 5));
      // Start inside b: move the start forward to b's front.
      if (inside(probe(1))) {
        const frontT = b.depth;
        const startT = dot(sub(a.p, b.p), nb);
        // a runs away from b along ua, which is parallel to nb (either sign).
        const sign = dot(ua, nb) > 0 ? 1 : -1;
        const shift = sign > 0 ? frontT - startT : startT;
        if (shift > 0 && shift < a.length) {
          a.p = add(a.p, mul(ua, shift));
          a.length -= shift;
          for (const c of a.cutouts) c.s -= shift;
        }
      }
      if (inside(probe(a.length - 1))) {
        const endPt = add(a.p, mul(ua, a.length));
        const endT = dot(sub(endPt, b.p), nb);
        const sign = dot(ua, nb) > 0 ? 1 : -1;
        const shift = sign > 0 ? endT : b.depth - endT;
        if (shift > 0 && shift < a.length) a.length -= shift;
      }
    }
  }
  return out;
}

// --- Proposal --------------------------------------------------------------------------

export type Form = 'zeile' | 'zweizeilig' | 'l' | 'u' | 'insel';

export const FORMS: Array<{ key: Form; label: string; hint: string }> = [
  { key: 'zeile', label: 'Einzeilig', hint: 'Alles an einer Wand' },
  { key: 'zweizeilig', label: 'Zweizeilig', hint: 'Zwei gegenüberliegende Zeilen' },
  { key: 'l', label: 'L-Form', hint: 'Über Eck an zwei Wänden' },
  { key: 'u', label: 'U-Form', hint: 'An drei Wänden' },
  { key: 'insel', label: 'L + Insel', hint: 'Über Eck mit Kochinsel' },
];

export interface Span {
  s0: number;
  s1: number;
}

/** The floor area a door needs: its leaf's sweep if it opens inwards, else a strip in front. Corners in plan. */
export function doorZone(room: Room, op: Room['openings'][number]): Pt[] {
  const w = wallOf(room, op.wall);
  const a = add(w.a, mul(w.u, op.offset));
  const b = add(w.a, mul(w.u, op.offset + op.width));
  const depth = op.inward ? op.width : 300;
  return [a, b, add(b, mul(w.n, depth)), add(a, mul(w.n, depth))];
}

/** Free intervals on a wall for a band: the wall less door zones (also those of doors on other walls), and less windows where the band reaches them. */
export function freeSpans(room: Room, i: number, band: Band, s: Settings, from: number, to: number): Span[] {
  let spans: Span[] = [{ s0: from, s1: to }];
  const wl = wallOf(room, i);
  const depth = band === 'ober' ? s.upperDepth : 600;
  for (const op of room.openings) {
    if (op.kind === 'tuer') {
      const zone = doorZone(room, op);
      const ss = zone.map((q) => dot(sub(q, wl.a), wl.u));
      const ts = zone.map((q) => dot(sub(q, wl.a), wl.n));
      if (Math.max(...ts) <= 1 || Math.min(...ts) >= depth) continue;
      if (op.wall !== i && band === 'ober') continue;
      spans = subtract(spans, Math.min(...ss) - 50, Math.max(...ss) + 50);
      continue;
    }
    if (op.wall !== i) continue;
    const top = band === 'unter' ? s.worktopHeight : band === 'hoch' ? s.tallHeight : s.upperBottom + s.upperHeight;
    const bottom = band === 'ober' ? s.upperBottom : 0;
    if (op.sill < top && op.sill + op.height > bottom) spans = subtract(spans, op.offset, op.offset + op.width);
  }
  return spans.filter((sp) => sp.s1 - sp.s0 >= 300);
}

export function subtract(spans: Span[], a: number, b: number): Span[] {
  return spans.flatMap((sp) => {
    if (b <= sp.s0 || a >= sp.s1) return [sp];
    const r: Span[] = [];
    if (a > sp.s0) r.push({ s0: sp.s0, s1: a });
    if (b < sp.s1) r.push({ s0: b, s1: sp.s1 });
    return r;
  });
}

/** Module widths that fill a length best: least rest first, then fewest pieces. */
export function fillWidths(length: number, widths: number[]): { parts: number[]; rest: number } {
  const unit = 50;
  const n = Math.floor(length / unit);
  const ws = [...new Set(widths)].filter((w) => w % unit === 0 && w >= 300).map((w) => w / unit);
  const best: Array<{ count: number; parts: number[] } | null> = new Array(n + 1).fill(null);
  best[0] = { count: 0, parts: [] };
  for (let k = 1; k <= n; k++) {
    for (const w of ws) {
      const prev = k >= w ? best[k - w] : null;
      if (!prev) continue;
      if (!best[k] || prev.count + 1 < best[k]!.count) best[k] = { count: prev.count + 1, parts: [...prev.parts, w * unit] };
    }
  }
  for (let k = n; k >= 0; k--) if (best[k]) return { parts: best[k]!.parts.sort((a, b) => b - a), rest: length - k * unit };
  return { parts: [], rest: length };
}

interface WallPlan {
  wall: number;
  from: number;
  to: number;
}

function usable(room: Room, i: number, s: Settings): number {
  const w = wallOf(room, i);
  return freeSpans(room, i, 'unter', s, 0, w.length).reduce((a, sp) => a + sp.s1 - sp.s0, 0);
}

function isRightCorner(room: Room, i: number): boolean {
  // Corner at the end of wall i: convex (inside) and about square.
  const a = wallOf(room, i);
  const b = wallOf(room, (i + 1) % room.pts.length);
  return cross(a.u, b.u) > 0.95;
}

/** A kitchen of the given form, laid into the room. Returns the elements and notes on what did not fit. */
export function propose(project: Project, form: Form): { items: Item[]; notes: string[] } {
  const { room, settings: s } = project;
  const sys = s.system;
  const mod = sys === 'SMS' ? 550 : 600;
  const notes: string[] = [];
  const nW = room.pts.length;
  const walls = [...Array(nW).keys()].filter((i) => !room.open?.includes(i));
  const byUse = [...walls].sort((a, b) => usable(room, b, s) - usable(room, a, s));
  const plans: WallPlan[] = [];
  const full = (i: number) => ({ wall: i, from: 0, to: wallOf(room, i).length });

  if (form === 'zeile') {
    plans.push(full(byUse[0]));
  } else if (form === 'zweizeilig') {
    const a = byUse[0];
    const wa = wallOf(room, a);
    const opposite = walls
      .filter((j) => j !== a && dot(wallOf(room, j).u, wa.u) < -0.99)
      .map((j) => ({ j, gap: Math.abs(dot(sub(wallOf(room, j).a, wa.a), wa.n)) }))
      .filter((o) => o.gap >= 600 + 600 + s.clearance)
      .sort((x, y) => usable(room, y.j, s) - usable(room, x.j, s))[0];
    plans.push(full(a));
    if (opposite) plans.push(full(opposite.j));
    else notes.push(`Für zwei Zeilen fehlt die Breite: ${(600 + 600 + s.clearance) / 1000} m zwischen den Wänden.`);
  } else {
    const count = form === 'u' ? 3 : 2;
    let bestStart = -1;
    let bestScore = -1;
    for (const i of walls) {
      const chain = [...Array(count).keys()].map((k) => (i + k) % nW);
      if (chain.some((j) => room.open?.includes(j))) continue;
      if (chain.slice(0, -1).some((j) => !isRightCorner(room, j))) continue;
      const score = chain.reduce((a, j) => a + usable(room, j, s), 0);
      if (score > bestScore) {
        bestScore = score;
        bestStart = i;
      }
    }
    if (bestStart < 0) {
      notes.push('Keine passenden Ecken gefunden, eine Zeile an der längsten Wand.');
      plans.push(full(byUse[0]));
    } else {
      for (let k = 0; k < count; k++) plans.push(full((bestStart + k) % nW));
    }
  }

  const items: Item[] = [];
  const place = (type: ItemType, wall: number, sAt: number, w?: number): Item => {
    const wl = wallOf(room, wall);
    const it = newItem(type, s, w ? { w } : {});
    const p = add(wl.a, mul(wl.u, sAt));
    const rot = (Math.atan2(wl.u.y, wl.u.x) * 180) / Math.PI;
    Object.assign(it, { x: Math.round(p.x), y: Math.round(p.y), rot: Math.round(rot * 1000) / 1000 });
    items.push(it);
    return it;
  };

  // Free base and tall spans per wall; corners: the first wall of a chain keeps the corner.
  const spans = new Map<number, Span[]>();
  const upperSpans = new Map<number, Span[]>();
  plans.forEach((pl, k) => {
    let from = pl.from;
    let to = pl.to;
    const chained = form === 'l' || form === 'u' || form === 'insel';
    if (chained && k > 0) from += 600; // the previous wall's run fills the corner
    spans.set(pl.wall, freeSpans(room, pl.wall, 'unter', s, from, to));
    const uFrom = chained && k > 0 ? pl.from + s.upperDepth : pl.from;
    upperSpans.set(pl.wall, freeSpans(room, pl.wall, 'ober', s, uFrom, to));
  });

  const take = (wall: number, a: number, b: number) => spans.set(wall, subtract(spans.get(wall) ?? [], a, b));
  const fits = (wall: number, a: number, b: number) => (spans.get(wall) ?? []).some((sp) => a >= sp.s0 - 0.5 && b <= sp.s1 + 0.5);
  const spanAt = (wall: number, x: number) => (spans.get(wall) ?? []).find((sp) => x >= sp.s0 && x <= sp.s1);

  // 1. Corner cabinets where two walls of a chain meet.
  if (form === 'l' || form === 'u' || form === 'insel') {
    for (let k = 0; k < plans.length - 1; k++) {
      const wall = plans[k].wall;
      const wl = wallOf(room, wall);
      const ew = CATALOG.eckschrank.widths[sys][0];
      if (fits(wall, wl.length - ew, wl.length)) {
        place('eckschrank', wall, wl.length - ew);
        take(wall, wl.length - ew, wl.length);
      }
    }
  }

  // 2. The sink: under a window if one is on a planned wall, else a third along the main wall.
  const sinkW = mod;
  let sink: { wall: number; s: number } | null = null;
  for (const pl of plans) {
    const win = room.openings.find((o) => o.wall === pl.wall && o.kind === 'fenster' && o.sill >= s.worktopHeight);
    if (!win) continue;
    const at = Math.round(win.offset + win.width / 2 - sinkW / 2);
    if (fits(pl.wall, at, at + sinkW)) {
      sink = { wall: pl.wall, s: at };
      break;
    }
  }
  if (!sink) {
    const main = plans[0];
    const sp = (spans.get(main.wall) ?? []).sort((a, b) => b.s1 - b.s0 - (a.s1 - a.s0))[0];
    if (sp) sink = { wall: main.wall, s: Math.round(sp.s0 + (sp.s1 - sp.s0) / 3 - sinkW / 2) };
  }
  let sinkItem: Item | null = null;
  if (sink && fits(sink.wall, sink.s, sink.s + sinkW)) {
    sinkItem = place('spuele', sink.wall, sink.s, sinkW);
    take(sink.wall, sink.s, sink.s + sinkW);
    // Dishwasher right beside it, where there is more room.
    const gw = CATALOG.geschirrspueler.widths[sys][0];
    const sp = spanAt(sink.wall, sink.s - 1);
    const sq = spanAt(sink.wall, sink.s + sinkW + 1);
    const leftRoom = sp ? sink.s - sp.s0 : 0;
    const rightRoom = sq ? sq.s1 - (sink.s + sinkW) : 0;
    if (rightRoom >= gw && (rightRoom >= leftRoom || leftRoom < gw)) {
      place('geschirrspueler', sink.wall, sink.s + sinkW, gw);
      take(sink.wall, sink.s + sinkW, sink.s + sinkW + gw);
    } else if (leftRoom >= gw) {
      place('geschirrspueler', sink.wall, sink.s - gw, gw);
      take(sink.wall, sink.s - gw, sink.s);
    } else notes.push('Kein Platz für den Geschirrspüler neben der Spüle.');
  } else notes.push('Kein Platz für die Spüle gefunden.');

  // 3. Tall units: fridge and oven tower together at the end of a run, about 1.8 m from the sink.
  const tallTypes: ItemType[] = ['kuehlschrank', 'backofen_hoch'];
  const mid = (it: Item) => add(add({ x: it.x, y: it.y }, mul(dirOf(it.rot), it.w / 2)), mul(left(dirOf(it.rot)), it.d / 2));
  const tallW = tallTypes.reduce((acc, t) => acc + CATALOG[t].widths[sys][0], 0);
  let fridge: Item | null = null;
  {
    const options: Array<{ wall: number; a: number; atEnd: boolean; score: number; types: ItemType[] }> = [];
    for (const pl of plans) {
      const wl = wallOf(room, pl.wall);
      const tallFree = freeSpans(room, pl.wall, 'hoch', s, 0, wl.length);
      for (const sp of spans.get(pl.wall) ?? []) {
        for (const atEnd of [false, true]) {
          for (const types of [tallTypes, tallTypes.slice(0, 1)]) {
            const w = types.reduce((acc, t) => acc + CATALOG[t].widths[sys][0], 0);
            const a = atEnd ? sp.s1 - w : sp.s0;
            if (a < sp.s0 - 0.5 || !tallFree.some((t) => a >= t.s0 - 1 && a + w <= t.s1 + 1)) continue;
            // What stays of the run beside the tall units must still be a run.
            const rest = sp.s1 - sp.s0 - w;
            if (rest > 0 && rest < 1200 && plans.length === 1) continue;
            const c = add(add(wl.a, mul(wl.u, a + w / 2)), mul(wl.n, 300));
            const d = sinkItem ? Math.hypot(c.x - mid(sinkItem).x, c.y - mid(sinkItem).y) : 1800;
            let score = -Math.abs(d - 1800) - (types.length < tallTypes.length ? 900 : 0);
            // Tall units belong at the end of a run, against a wall or a door, not in its middle.
            const edge = atEnd ? sp.s1 : sp.s0;
            if (Math.abs(edge - (atEnd ? wl.length : 0)) > 1) score -= 200;
            options.push({ wall: pl.wall, a, atEnd, score, types });
          }
        }
      }
    }
    const best = options.sort((x, y) => y.score - x.score)[0];
    if (best) {
      // The fridge outermost, the oven tower towards the working run.
      const order = best.atEnd ? [...best.types].reverse() : best.types;
      let a = best.a;
      for (const t of order) {
        const w = CATALOG[t].widths[sys][0];
        const it = place(t, best.wall, a, w);
        if (t === 'kuehlschrank') fridge = it;
        take(best.wall, a, a + w);
        upperSpans.set(best.wall, subtract(upperSpans.get(best.wall) ?? [], a, a + w));
        tallTypes.splice(tallTypes.indexOf(t), 1);
        a += w;
      }
    }
  }
  void tallW;
  if (tallTypes.includes('kuehlschrank')) notes.push('Kein Platz für einen Hochschrank mit Kühlschrank.');
  else if (tallTypes.length) notes.push('Der Backofen kommt in den Unterbau unter das Kochfeld.');

  // 4. The hob: about 1.4 m from the sink and 1.8 m from the fridge, 60 cm or more of worktop to the sink.
  const hobType: ItemType = tallTypes.includes('backofen_hoch') ? 'backofen' : 'kochfeld';
  const hobW = CATALOG[hobType].widths[sys][0];
  let hob: Item | null = null;
  {
    const options: Array<{ wall: number; a: number; score: number }> = [];
    for (const pl of plans) {
      const wall = pl.wall;
      const wl = wallOf(room, wall);
      const win = room.openings.filter((o) => o.wall === wall && o.kind === 'fenster');
      for (const sp of spans.get(wall) ?? []) {
        for (let a = sp.s0 + 320; a + hobW <= sp.s1 - 320; a += 50) {
          const c = add(add(wl.a, mul(wl.u, a + hobW / 2)), mul(wl.n, 300));
          let score = 0;
          if (sinkItem) {
            const at = onWall(room, wall, sinkItem);
            if (at) {
              const gapMm = a > at.s ? a - (at.s + sinkItem.w) : at.s - (a + hobW);
              if (gapMm < 600) continue;
            }
            score -= Math.abs(Math.hypot(c.x - mid(sinkItem).x, c.y - mid(sinkItem).y) - 1400);
          }
          if (fridge) {
            const at = onWall(room, wall, fridge);
            if (at && Math.min(Math.abs(a - (at.s + fridge.w)), Math.abs(at.s - (a + hobW))) < 300) continue;
            if (Math.hypot(c.x - mid(fridge).x, c.y - mid(fridge).y) < 1250) continue;
            score -= 0.7 * Math.abs(Math.hypot(c.x - mid(fridge).x, c.y - mid(fridge).y) - 1800);
          }
          if (win.some((o) => a + hobW > o.offset && a < o.offset + o.width)) score -= 3000;
          options.push({ wall, a, score });
        }
      }
    }
    const best = options.sort((x, y) => y.score - x.score)[0];
    if (best) {
      hob = place(hobType, best.wall, best.a, hobW);
      take(best.wall, best.a, best.a + hobW);
      // Drawers beside the hob.
      const sw = CATALOG.schubladen.widths[sys][0];
      for (const a of [best.a + hobW, best.a - sw]) {
        if (fits(best.wall, a, a + sw)) {
          place('schubladen', best.wall, a, sw);
          take(best.wall, a, a + sw);
          break;
        }
      }
    }
  }
  if (!hob) notes.push('Kein Platz für das Kochfeld mit 30 cm Abstellfläche beidseits.');

  // 5. Fill the rest of the base run with cabinets and close the ends with fillers.
  const baseWidths = [...new Set([...CATALOG.unterschrank.widths[sys]])];
  for (const pl of plans) {
    for (const sp of spans.get(pl.wall) ?? []) {
      // Leave the stretch in front of a door free and gaps that would only hold a filler.
      if (sp.s1 - sp.s0 < 300) continue;
      const { parts, rest } = fillWidths(sp.s1 - sp.s0, baseWidths);
      let a = sp.s0;
      const wl = wallOf(room, pl.wall);
      // A rest goes to the wall end, as a filler.
      const restAtStart = sp.s0 < 1 && rest >= 20;
      if (restAtStart) {
        place('passleiste', pl.wall, a, rest);
        a += rest;
      }
      for (const w of parts) {
        place(w === mod && parts.length > 2 && a === sp.s0 ? 'schubladen' : 'unterschrank', pl.wall, a, w);
        a += w;
      }
      if (!restAtStart && rest >= 20 && Math.abs(sp.s1 - wl.length) < 1) place('passleiste', pl.wall, a, rest);
    }
  }

  // 6. Wall cabinets over the base run, a hood over the hob, nothing in front of windows.
  const upperWidths = CATALOG.oberschrank.widths[sys];
  for (const pl of plans) {
    let ups = upperSpans.get(pl.wall) ?? [];
    // Only over a base run.
    const wl = wallOf(room, pl.wall);
    const runs = items
      .filter((it) => bandOf(it) === 'unter' && onWall(room, pl.wall, it))
      .map((it) => onWall(room, pl.wall, it)!.s)
      .sort((a, b) => a - b);
    if (!runs.length) continue;
    const minS = Math.min(...runs);
    const maxS = Math.max(...items.filter((it) => bandOf(it) === 'unter' && onWall(room, pl.wall, it)).map((it) => onWall(room, pl.wall, it)!.s + it.w));
    ups = ups.map((sp) => ({ s0: Math.max(sp.s0, minS), s1: Math.min(sp.s1, maxS) })).filter((sp) => sp.s1 - sp.s0 >= 300);
    if (hob && onWall(room, pl.wall, hob)) {
      const at = onWall(room, pl.wall, hob)!.s;
      const hood = place('dampfabzug', pl.wall, at, hob.w);
      void hood;
      ups = subtract(ups, at, at + hob.w);
    }
    for (const sp of ups) {
      const { parts, rest } = fillWidths(sp.s1 - sp.s0, upperWidths);
      let a = sp.s0 + (Math.abs(sp.s0 - minS) < 1 ? 0 : 0);
      // Centre the leftover so the ends look alike.
      a += Math.floor(rest / 2 / 5) * 5 * (sp.s0 > 1 && sp.s1 < wl.length - 1 ? 1 : 0);
      if (sp.s0 < 1) a = sp.s0;
      for (const w of parts) {
        place('oberschrank', pl.wall, a, w);
        a += w;
      }
    }
  }
  if (hob && !items.some((it) => it.type === 'dampfabzug')) notes.push('Über dem Kochfeld ist kein Dampfabzug möglich: Fenster oder kein Oberbau.');

  // 7. The island: where it keeps the most room to everything, parallel to the main run.
  if (form === 'insel') {
    const wa = wallOf(room, plans[0].wall);
    const w = CATALOG.insel.widths[sys][0];
    const d = CATALOG.insel.depth;
    const xs = room.pts.map((p) => dot(sub(p, wa.a), wa.u));
    const ys = room.pts.map((p) => dot(sub(p, wa.a), wa.n));
    const rot = Math.round(((Math.atan2(-wa.u.y, -wa.u.x) * 180) / Math.PI) * 1000) / 1000;
    const others = items.filter((it) => bandOf(it) !== 'ober');
    let best: { it: Item; score: number } | null = null;
    for (let x0 = Math.min(...xs); x0 + w <= Math.max(...xs); x0 += 50) {
      for (let y0 = 600; y0 + d <= Math.max(...ys); y0 += 50) {
        const p = add(add(wa.a, mul(wa.u, x0 + w)), mul(wa.n, y0 + d));
        const it = newItem('insel', s, { w, d, x: Math.round(p.x), y: Math.round(p.y), rot });
        const cs = cornersOf(it);
        if (cs.some((q) => !inPoly(q, room.pts))) continue;
        let gapItems = Infinity;
        for (const o of others) gapItems = Math.min(gapItems, polyGap(cs, cornersOf(o)));
        let gapWalls = Infinity;
        for (let i = 0; i < room.pts.length; i++) {
          const wl = wallOf(room, i);
          for (const q of cs) gapWalls = Math.min(gapWalls, segDist(q, wl.a, wl.b).d);
        }
        for (const op of room.openings.filter((o) => o.kind === 'tuer')) gapItems = Math.min(gapItems, polyGap(cs, doorZone(room, op)) + 900);
        if (gapItems < s.clearance || gapWalls < 900) continue;
        // Close to the main run, but not closer than the clearance; centred along it.
        const score = -Math.abs(gapItems - s.clearance) * 2 - Math.abs(x0 + w / 2 - (Math.min(...xs) + Math.max(...xs)) / 2) * 0.5;
        if (!best || score > best.score) best = { it, score };
      }
    }
    if (best) items.push(best.it);
    else notes.push(`Für die Insel fehlt der Platz: ${s.clearance / 1000} m ringsum zu den Zeilen und 0.90 m zu den Wänden.`);
  }

  // 8. Close what is left between the elements with fillers and joinery.
  const filled = fillGaps({ ...project, items });
  items.push(...filled.filter((f) => f.w >= 20));
  return { items, notes };
}

/** An element against wall i with its back-left corner s along the wall. */
export function onWallAt(project: Project, type: ItemType, wall: number, sAt: number, patch: Partial<Item> = {}): Item {
  const wl = wallOf(project.room, wall);
  const it = newItem(type, project.settings, patch);
  const p = add(wl.a, mul(wl.u, sAt));
  const rot = Math.round(((Math.atan2(wl.u.y, wl.u.x) * 180) / Math.PI) * 1000) / 1000;
  return { ...it, x: Math.round(p.x), y: Math.round(p.y), rot };
}

export function cornersOfItem(it: Item): Pt[] {
  return cornersOf(it);
}

export interface SeatRule {
  type: ItemType;
  w?: number;
  /** Free beside the element on each side, to other floor-standing elements, mm. */
  side?: number;
  /** Free between the element and the end of its wall, mm. */
  wallSide?: number;
  /** Free in front, for using it, mm. */
  front?: number;
  /** Only these walls. */
  walls?: number[];
  /** Areas kept free, such as the space in front of what is already placed. */
  avoid?: Pt[][];
  /** Score of a position; the best wins. */
  score?: (c: { wall: number; s: number; it: Item; length: number }) => number;
}

/**
 * A place against a wall for one more element: inside the room, out of door
 * swings, not in front of a window, with free space beside and in front of
 * it. Returns null if there is none.
 */
export function seat(project: Project, items: Item[], rule: SeatRule): Item | null {
  const { room, settings } = project;
  const side = rule.side ?? 0;
  const wallSide = rule.wallSide ?? 0;
  const front = rule.front ?? 0;
  const doors = room.openings.filter((o) => o.kind === 'tuer').map((o) => doorZone(room, o));
  let best: { it: Item; score: number } | null = null;
  for (let i = 0; i < room.pts.length; i++) {
    if (room.open?.includes(i) || (rule.walls && !rule.walls.includes(i))) continue;
    const wl = wallOf(room, i);
    const patch = rule.w ? { w: rule.w } : {};
    const probe = onWallAt(project, rule.type, i, 0, patch);
    const W = probe.w;
    const D = probe.d;
    const [z0, z1] = zRange(probe, settings);
    const positions = new Set<number>();
    for (let s = wallSide; s + W <= wl.length - wallSide + 0.5; s += 50) positions.add(s);
    if (wl.length - wallSide - W >= wallSide) positions.add(Math.round(wl.length - wallSide - W));
    for (const sAt of positions) {
      const it = onWallAt(project, rule.type, i, sAt, patch);
      const body = cornersOf(it);
      const mid = add(body[0], mul(sub(body[2], body[0]), 0.5));
      if (body.some((q) => !inPoly(add(q, mul(sub(mid, q), 0.01)), room.pts))) continue;
      const base = { x: it.x, y: it.y };
      const box = (a: number, b: number, t0: number, t1: number) => [
        add(add(base, mul(wl.u, a)), mul(wl.n, t0)), add(add(base, mul(wl.u, b)), mul(wl.n, t0)),
        add(add(base, mul(wl.u, b)), mul(wl.n, t1)), add(add(base, mul(wl.u, a)), mul(wl.n, t1)),
      ];
      const beside = box(-side, W + side, 5, Math.max(D - 5, 6));
      const before = box(0, W, D + 5, D + front);
      if (doors.some((z) => overlap(z, body))) continue;
      if (rule.avoid?.some((z) => overlap(z, body))) continue;
      if (front && before.some((q) => !inPoly(q, room.pts))) continue;
      // Windows: nothing taller than the sill in front of one.
      if (room.openings.some((o) => o.kind === 'fenster' && o.wall === i && o.offset < sAt + W && o.offset + o.width > sAt && z1 > o.sill && z0 < o.sill + o.height)) continue;
      let clash = false;
      for (const o of items) {
        const [b0, b1] = zRange(o, settings);
        const oc = cornersOf(o);
        const onFloor = b0 < 1200 && o.d > 100;
        if (!(z1 <= b0 + 1 || b1 <= z0 + 1) && overlap(body, oc)) clash = true;
        else if (onFloor && side && overlap(beside, oc)) clash = true;
        else if (onFloor && front && overlap(before, oc)) clash = true;
        if (clash) break;
      }
      if (clash) continue;
      const score = rule.score ? rule.score({ wall: i, s: sAt, it, length: wl.length }) : -sAt;
      if (!best || score > best.score) best = { it, score };
    }
  }
  return best?.it ?? null;
}

/** The floor in front of an element, `depth` deep. */
export function frontZone(it: Item, depth: number): Pt[] {
  const c = cornersOf(it);
  const n = left(dirOf(it.rot));
  return [c[3], c[2], add(c[2], mul(n, depth)), add(c[3], mul(n, depth))];
}

function overlap(a: Pt[], b: Pt[]): boolean {
  return overlapArea(a, b);
}

// --- Gaps ------------------------------------------------------------------------------

export interface Gap {
  wall: number;
  s: number;
  w: number;
  band: 'unter' | 'hoch' | 'ober';
  /** Elements beside the gap. */
  next: string[];
}

/** Gaps in a row of base or wall units along a wall: between two elements, or between an element and a wall end. */
export function gaps(project: Project, max = 600): Gap[] {
  const { room, items } = project;
  const out: Gap[] = [];
  for (let i = 0; i < room.pts.length; i++) {
    if (room.open?.includes(i)) continue;
    const wl = wallOf(room, i);
    for (const band of ['unter', 'ober'] as const) {
      const row = items
        .filter((it) => (band === 'unter' ? bandOf(it) === 'unter' || bandOf(it) === 'hoch' : bandOf(it) === 'ober' || bandOf(it) === 'hoch'))
        .map((it) => ({ it, at: onWall(room, i, it) }))
        .filter((x) => x.at)
        .map((x) => ({ it: x.it, s0: x.at!.s, s1: x.at!.s + x.it.w }))
        .sort((a, b) => a.s0 - b.s0);
      if (!row.length) continue;
      if (band === 'ober' && !row.some((r) => bandOf(r.it) === 'ober')) continue;
      const blocked = (a: number, b: number) =>
        room.openings.some((o) => o.wall === i && o.offset < b && o.offset + o.width > a && (o.kind === 'tuer' || band === 'ober' || o.sill < project.settings.worktopHeight));
      // Ends: the other wall's run covers the corner up to its depth.
      const ends: Array<[number, number, string[]]> = [];
      for (let k = 0; k < row.length - 1; k++) ends.push([row[k].s1, row[k + 1].s0, [row[k].it.id, row[k + 1].it.id]]);
      ends.push([0, row[0].s0, [row[0].it.id]]);
      ends.push([row[row.length - 1].s1, wl.length, [row[row.length - 1].it.id]]);
      for (const [a, b, next] of ends) {
        let a2 = a;
        let b2 = b;
        // Space taken at a corner by a run on the neighbouring wall.
        for (const o of items) {
          if (bandOf(o) === 'frei' || o.id === next[0]) continue;
          if (band === 'unter' && bandOf(o) === 'ober') continue;
          if (band === 'ober' && bandOf(o) === 'unter') continue;
          const cs = cornersOf(o);
          const ss = cs.map((q) => dot(sub(q, wl.a), wl.u));
          const ts = cs.map((q) => dot(sub(q, wl.a), wl.n));
          if (Math.min(...ts) > 30 || Math.max(...ts) < 5) continue;
          const lo = Math.min(...ss);
          const hi = Math.max(...ss);
          if (hi <= a2 + 1 || lo >= b2 - 1) continue;
          if (lo <= a2 + 1) a2 = Math.max(a2, hi);
          if (hi >= b2 - 1) b2 = Math.min(b2, lo);
        }
        const w = Math.round(b2 - a2);
        if (w >= 20 && w <= max && !blocked(a2, b2)) out.push({ wall: i, s: Math.round(a2), w, band: band === 'ober' ? 'ober' : 'unter', next });
      }
    }
  }
  return out;
}

/** Closes the gaps: below 15 cm a filler, otherwise a cabinet made to measure. */
export function fillGaps(project: Project): Item[] {
  const added: Item[] = [];
  for (const g of gaps(project)) {
    const wl = wallOf(project.room, g.wall);
    const type: ItemType = g.band === 'ober' ? 'sonder_ober' : g.w < 150 ? 'passleiste' : 'sonder_unter';
    const it = newItem(type, project.settings, { w: g.w });
    const p = add(wl.a, mul(wl.u, g.s));
    const rot = Math.round(((Math.atan2(wl.u.y, wl.u.x) * 180) / Math.PI) * 1000) / 1000;
    Object.assign(it, { x: Math.round(p.x), y: Math.round(p.y), rot });
    if (type === 'sonder_ober') it.d = project.settings.upperDepth;
    if (type === 'sonder_ober' || type === 'sonder_unter') it.front = g.w < 150 ? 'blende' : g.w < 300 ? 'offen' : 'tuer';
    it.label = g.w < 150 ? 'Passblende' : undefined;
    added.push(it);
  }
  return added;
}

/** A free place for a new element: along the walls in its band, nearest to `near`, or the room's middle for free ones. */
export function freeSpot(project: Project, it: Item, near: Pt | null): Item {
  const { room, items, settings } = project;
  const band = bandOf(it);
  const xs = room.pts.map((p) => p.x);
  const ys = room.pts.map((p) => p.y);
  const mid = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  const clash = (c: Item) => {
    const cs = cornersOf(c);
    if (cs.some((q) => !inPoly(add(q, mul(sub(mid, q), 0.01)), room.pts))) return true;
    const [a0, a1] = zr(c);
    return items.some((o) => {
      const [b0, b1] = zr(o);
      if (a1 <= b0 + 1 || b1 <= a0 + 1) return false;
      return polyGap(cs, cornersOf(o)) < 1 && overlapArea(cs, cornersOf(o));
    });
  };
  const zr = (c: Item): [number, number] => zRange(c, settings);
  if (band === 'frei') {
    let best: Item | null = null;
    let bd = Infinity;
    for (let x = Math.min(...xs); x < Math.max(...xs); x += 100) {
      for (let y = Math.min(...ys); y < Math.max(...ys); y += 100) {
        const c = snapItem(project, it, { x, y });
        if (clash(c)) continue;
        const d = Math.hypot(x - (near ?? mid).x, y - (near ?? mid).y);
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
    }
    return best ?? snapItem(project, it, mid);
  }
  let best: Item | null = null;
  let bd = Infinity;
  for (let i = 0; i < room.pts.length; i++) {
    if (room.open?.includes(i)) continue;
    const wl = wallOf(room, i);
    for (let s = 0; s + it.w <= wl.length; s += 25) {
      const p = add(wl.a, mul(wl.u, s));
      const rot = Math.round(((Math.atan2(wl.u.y, wl.u.x) * 180) / Math.PI) * 1000) / 1000;
      const c = { ...it, x: Math.round(p.x), y: Math.round(p.y), rot };
      if (clash(c)) continue;
      const cc = add(add(p, mul(wl.u, it.w / 2)), mul(wl.n, it.d / 2));
      const d = Math.hypot(cc.x - (near ?? mid).x, cc.y - (near ?? mid).y);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
  }
  return best ?? snapItem(project, it, mid);
}

function overlapArea(a: Pt[], b: Pt[]): boolean {
  // Strict overlap of two convex polygons (touching does not count).
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const e = sub(poly[(i + 1) % poly.length], poly[i]);
      const ax = { x: -e.y, y: e.x };
      const pa = a.map((q) => q.x * ax.x + q.y * ax.y);
      const pb = b.map((q) => q.x * ax.x + q.y * ax.y);
      const l = Math.hypot(ax.x, ax.y) || 1;
      if (Math.max(...pa) - 2 * l <= Math.min(...pb) || Math.max(...pb) - 2 * l <= Math.min(...pa)) return false;
    }
  }
  return true;
}
