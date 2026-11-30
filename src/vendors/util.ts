/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { bandOf, dirOf, dot, sub, wallOf, type Item, type Project } from '../model.js';

export const cmOf = (mm: number) => `${Math.round(mm / 10)}`;
export const size = (w: number, d: number, h: number) => `${cmOf(w)} × ${cmOf(d)} × ${cmOf(h)}`;

/**
 * The best way to make `length` from `widths`: the sum closest below it, then
 * the fewest parts. Widths and length in mm, worked in whole centimetres.
 */
export function compose(length: number, widths: number[]): { parts: number[]; rest: number } {
  const n = Math.floor(length / 10);
  const ws = [...new Set(widths.map((w) => Math.round(w / 10)))].sort((a, b) => b - a);
  const best: Array<number[] | null> = Array(n + 1).fill(null);
  best[0] = [];
  for (let i = 1; i <= n; i++) {
    for (const w of ws) {
      const prev = i - w >= 0 ? best[i - w] : null;
      if (prev && (best[i] === null || prev.length + 1 < best[i]!.length)) best[i] = [...prev, w];
    }
  }
  for (let i = n; i >= 0; i--) if (best[i]) return { parts: best[i]!.map((w) => w * 10).sort((a, b) => b - a), rest: length - i * 10 };
  return { parts: [], rest: length };
}

export const nearest = (v: number, opts: number[]) => opts.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
export const largestBelow = (v: number, opts: number[]) => [...opts].sort((a, b) => b - a).find((o) => o <= v + 0.5) ?? Math.min(...opts);

/** The wall an element stands against, and where along it. */
export function wallAt(project: Project, it: Item): { wall: number; s0: number; s1: number } | null {
  const u = dirOf(it.rot);
  for (let i = 0; i < project.room.pts.length; i++) {
    const wl = wallOf(project.room, i);
    if (dot(u, wl.u) < 0.99) continue;
    const t = dot(sub({ x: it.x, y: it.y }, wl.a), wl.n);
    if (Math.abs(t) > 30) continue;
    const s0 = dot(sub({ x: it.x, y: it.y }, wl.a), wl.u);
    return { wall: i, s0, s1: s0 + it.w };
  }
  return null;
}

/**
 * Puts elements on a supplier's widths and closes each run up again: each
 * element takes the nearest width it is offered in, then, while a run of
 * touching elements came out longer than before, the one that grew most steps
 * down. A run keeps its start and never gets longer, so it collides with
 * nothing; what it gives up stays open for a filler. `options` maps element id
 * to the widths it is offered in; elements without options keep theirs.
 */
export function rewidth(project: Project, options: Map<string, number[]>): Item[] {
  const items = project.items.map((it) => ({ ...it }));
  const lines = new Map<string, Item[]>();
  for (const it of items) {
    const band = bandOf(it);
    const level = band === 'ober' ? 'o' : band === 'unter' || band === 'hoch' ? 'u' : null;
    if (!level) continue;
    const u = dirOf(it.rot);
    const n = { x: -u.y, y: u.x };
    const key = `${level}|${Math.round(it.rot)}|${Math.round(dot({ x: it.x, y: it.y }, n) / 20)}`;
    lines.set(key, [...(lines.get(key) ?? []), it]);
  }
  for (const line of lines.values()) {
    const u = dirOf(line[0].rot);
    const sorted = line.map((it) => ({ it, s0: dot({ x: it.x, y: it.y }, u), w0: it.w })).sort((a, b) => a.s0 - b.s0);
    // Chains of touching elements.
    const chains: (typeof sorted)[] = [];
    for (const e of sorted) {
      const last = chains[chains.length - 1];
      if (last && Math.abs(last[last.length - 1].s0 + last[last.length - 1].w0 - e.s0) < 15) last.push(e);
      else chains.push([e]);
    }
    for (const chain of chains) {
      const w = new Map(chain.map((e) => {
        const opts = options.get(e.it.id);
        return [e.it.id, opts ? opts.reduce((a, b) => (Math.abs(b - e.w0) < Math.abs(a - e.w0) || (Math.abs(b - e.w0) === Math.abs(a - e.w0) && b > a) ? b : a)) : e.w0];
      }));
      const growth = () => chain.reduce((a, e) => a + w.get(e.it.id)! - e.w0, 0);
      while (growth() > 0) {
        const down = chain
          .map((e) => ({ e, next: [...(options.get(e.it.id) ?? [])].sort((a, b) => b - a).find((o) => o < w.get(e.it.id)!) }))
          .filter((x) => x.next !== undefined)
          .sort((a, b) => w.get(b.e.it.id)! - b.e.w0 - (w.get(a.e.it.id)! - a.e.w0))[0];
        if (!down) {
          // Nothing smaller on offer: what grew keeps its width.
          for (const e of chain) if (w.get(e.it.id)! > e.w0) w.set(e.it.id, e.w0);
          break;
        }
        w.set(down.e.it.id, down.next!);
      }
      // The chain keeps the end that is held: a corner cabinet, else a wall end, else its start.
      const at = wallAt(project, chain[0].it);
      const wl = at ? wallOf(project.room, at.wall) : null;
      const startS = at ? at.s0 : 0;
      const endS = at ? startS + (chain[chain.length - 1].s0 - chain[0].s0) + chain[chain.length - 1].w0 : 0;
      const corner = (e: (typeof chain)[number]) => e.it.type === 'eckschrank';
      const holdEnd = corner(chain[chain.length - 1]) ? true : corner(chain[0]) ? false : !!wl && startS > 5 && Math.abs(endS - wl.length) < 5;
      const order = holdEnd ? [...chain].reverse() : chain;
      let shift = 0;
      for (const e of order) {
        const dw = w.get(e.it.id)! - e.w0;
        // Holding the end, an element moves back by what it and everything after it changed.
        const move = holdEnd ? -(shift + dw) : shift;
        e.it.x = Math.round(e.it.x + u.x * move);
        e.it.y = Math.round(e.it.y + u.y * move);
        e.it.w = w.get(e.it.id)!;
        shift += dw;
      }
    }
  }
  return items;
}
