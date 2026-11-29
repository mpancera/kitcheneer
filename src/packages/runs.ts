/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Laying runs of cabinets along walls, for packages that do not need the
 * kitchen's own rules: a sequence of elements at the start or end of the
 * longest free stretch, filled to the wall with standard widths, wall units
 * over it.
 */

import { CATALOG, bandOf, cross, dot, sub, wallOf, type Item, type ItemType, type Project } from '../model.js';
import { cornersOfItem, fillWidths, freeSpans, onWallAt, subtract, type Span } from '../layout.js';

/** Free stretches on a wall for a band, less what already stands there or reaches into it from a neighbouring wall. */
export function openSpans(project: Project, items: Item[], wall: number, band: 'unter' | 'hoch' | 'ober'): Span[] {
  const { room, settings } = project;
  const wl = wallOf(room, wall);
  let spans = freeSpans(room, wall, band, settings, 0, wl.length);
  for (const o of items) {
    const ob = bandOf(o);
    if (band === 'ober' ? ob === 'unter' || ob === 'wand' : ob === 'ober') continue;
    const cs = cornersOfItem(o);
    const ss = cs.map((q) => dot(sub(q, wl.a), wl.u));
    const ts = cs.map((q) => dot(sub(q, wl.a), wl.n));
    const depth = band === 'ober' ? settings.upperDepth : 600;
    if (Math.min(...ts) > depth - 5 || Math.max(...ts) < 5) continue;
    spans = subtract(spans, Math.min(...ss), Math.max(...ss));
  }
  return spans.filter((sp) => sp.s1 - sp.s0 >= 300);
}

/** Walls by free length for base units, longest first. */
export function wallsByUse(project: Project, items: Item[] = []): number[] {
  const { room } = project;
  return [...Array(room.pts.length).keys()]
    .filter((i) => !room.open?.includes(i))
    .map((i) => ({ i, l: openSpans(project, items, i, 'unter').reduce((a, sp) => a + sp.s1 - sp.s0, 0) }))
    .sort((a, b) => b.l - a.l)
    .map((x) => x.i);
}

/** The wall next to wall i across a square inside corner, at its end or start. */
export function neighbour(project: Project, i: number, at: 'end' | 'start'): number | null {
  const n = project.room.pts.length;
  const j = at === 'end' ? (i + 1) % n : (i - 1 + n) % n;
  if (project.room.open?.includes(j)) return null;
  const a = wallOf(project.room, at === 'end' ? i : j);
  const b = wallOf(project.room, at === 'end' ? j : i);
  return cross(a.u, b.u) > 0.95 ? j : null;
}

export interface RunPlan {
  wall: number;
  seq: ItemType[];
  align: 'start' | 'end';
  /** Fill the rest of the stretch with this cabinet and close the wall end with a filler. */
  fill?: ItemType;
  /** Wall units over the base run. */
  uppers?: ItemType;
  /** A corner cabinet at this end of the wall first, its blind part in the corner under the next run. */
  corner?: 'start' | 'end';
}

/**
 * Lays a run: the sequence at one end of the longest stretch that holds it,
 * then the rest of that stretch filled. Returns what it placed and notes on
 * what did not fit.
 */
export function layRun(project: Project, items: Item[], plan: RunPlan): { placed: Item[]; notes: string[] } {
  return runOf(project, items, plan);
}

function runOf(project: Project, items: Item[], plan: RunPlan): { placed: Item[]; notes: string[] } {
  const sys = project.settings.system;
  const wl = wallOf(project.room, plan.wall);
  const tall = plan.seq.some((t) => CATALOG[t].band === 'hoch');
  const spans = openSpans(project, items, plan.wall, tall ? 'hoch' : 'unter');
  const widthOf = (t: ItemType) => CATALOG[t].widths[sys][0];
  const need = plan.seq.reduce((a, t) => a + widthOf(t), 0);
  const notes: string[] = [];
  const placed: Item[] = [];
  if (plan.corner) {
    const ew = CATALOG.eckschrank.widths[sys][0];
    const at = plan.corner === 'start' ? 0 : wl.length - ew;
    if (spans.some((x) => x.s0 <= at + 0.5 && x.s1 >= at + ew - 0.5)) {
      placed.push(onWallAt(project, 'eckschrank', plan.wall, at, { fronts: plan.corner === 'start' ? 1 : 0 }));
      const rest = runOf(project, [...items, ...placed], { ...plan, corner: undefined });
      return { placed: [...placed, ...rest.placed], notes: rest.notes };
    }
  }
  const sp = [...spans].sort((a, b) => b.s1 - b.s0 - (a.s1 - a.s0)).find((x) => x.s1 - x.s0 >= need);
  if (!sp) {
    notes.push(`An Wand ${plan.wall + 1} fehlen ${Math.round((need - Math.max(0, ...spans.map((x) => x.s1 - x.s0))) / 10)} cm für ${plan.seq.map((t) => CATALOG[t].label).join(', ')}.`);
    return { placed, notes };
  }
  let a = plan.align === 'start' ? sp.s0 : sp.s1 - need;
  for (const t of plan.seq) {
    const it = onWallAt(project, t, plan.wall, a);
    placed.push(it);
    a += it.w;
  }
  if (plan.fill) {
    // The rest of the stretch, on the side away from the sequence; base spans only (no window above the worktop matters).
    const baseSpans = openSpans(project, [...items, ...placed], plan.wall, 'unter');
    const widths = CATALOG[plan.fill].widths[sys];
    for (const rest of baseSpans) {
      if (rest.s1 - rest.s0 < 300) continue;
      const touches = rest.s0 < sp.s1 + 1 && rest.s1 > sp.s0 - 1;
      if (!touches) continue;
      const { parts, rest: r } = fillWidths(rest.s1 - rest.s0, widths);
      let x = rest.s0;
      const atWallStart = rest.s0 < 1;
      if (atWallStart && r >= 20) {
        placed.push(onWallAt(project, 'passleiste', plan.wall, x, { w: r }));
        x += r;
      }
      for (const w of parts) {
        placed.push(onWallAt(project, plan.fill, plan.wall, x, { w }));
        x += w;
      }
      if (!atWallStart && r >= 20 && Math.abs(rest.s1 - wl.length) < 1) placed.push(onWallAt(project, 'passleiste', plan.wall, x, { w: r }));
    }
  }
  if (plan.uppers) {
    const all = [...items, ...placed];
    const base = all.filter((it) => bandOf(it) === 'unter').map((it) => ({ it, s: dot(sub({ x: it.x, y: it.y }, wl.a), wl.u), t: dot(sub({ x: it.x, y: it.y }, wl.a), wl.n) })).filter((x) => Math.abs(x.t) < 30 && Math.abs(dot(wl.u, { x: Math.cos((x.it.rot * Math.PI) / 180), y: Math.sin((x.it.rot * Math.PI) / 180) }) - 1) < 0.01);
    if (base.length) {
      const lo = Math.min(...base.map((x) => x.s));
      const hi = Math.max(...base.map((x) => x.s + x.it.w));
      const ups = openSpans(project, all, plan.wall, 'ober').map((x) => ({ s0: Math.max(x.s0, lo), s1: Math.min(x.s1, hi) })).filter((x) => x.s1 - x.s0 >= 300);
      for (const u of ups) {
        const { parts } = fillWidths(u.s1 - u.s0, CATALOG[plan.uppers].widths[sys]);
        let x = u.s0;
        for (const w of parts) {
          placed.push(onWallAt(project, plan.uppers, plan.wall, x, { w }));
          x += w;
        }
      }
    }
  }
  return { placed, notes };
}

/** The wall across the room from wall i, if it runs the other way and lies `gap` or more away. */
export function opposite(project: Project, i: number, gap: number): number | null {
  const { room } = project;
  const wa = wallOf(room, i);
  let best: number | null = null;
  let bd = Infinity;
  for (let j = 0; j < room.pts.length; j++) {
    if (j === i || room.open?.includes(j)) continue;
    const wb = wallOf(room, j);
    if (dot(wb.u, wa.u) > -0.99) continue;
    const d = Math.abs(dot(sub(wb.a, wa.a), wa.n));
    if (d >= gap && d < bd) {
      bd = d;
      best = j;
    }
  }
  return best;
}
