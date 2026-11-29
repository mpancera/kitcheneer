/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * What a planner checks before a plan goes out. The values are common
 * planning guides, not a standard's text; each finding says which rule it
 * applies and with which number, so a planner can disagree.
 *
 * `coreRules` hold for every room: inside the room, no collisions, windows,
 * doors, room to move. `kitchenRules` are the kitchen's own; the bathroom and
 * the utility room bring theirs in their packages.
 */

import {
  CATALOG, add, bandOf, center, corners, dirOf, dist, dot, frontCenter, left, mul, pointInPolygon, polysOverlap, rayHit, sub, wallOf, zRange,
  type Item, type ItemType, type Project, type Pt,
} from './model.js';
import { gaps, onWall, wallIndexOf, worktops } from './layout.js';

export type Severity = 'bad' | 'warn' | 'ok' | 'info';

export interface Finding {
  id: string;
  severity: Severity;
  rule: string;
  text: string;
  items: string[];
  /** A line to draw in the plan, e.g. a leg of the triangle or a clearance. */
  line?: [Pt, Pt];
}

export interface Triangle {
  sink: Pt;
  hob: Pt;
  fridge: Pt;
  legs: [number, number, number];
  sum: number;
}

export type Push = (f: Omit<Finding, 'id'>) => void;

export const m = (mm: number) => `${(mm / 1000).toFixed(2)} m`;
export const labelOf = (it: Item) => it.label || CATALOG[it.type].label;

/** A list of findings and the function that adds one with a stable id. */
export function collector(): { out: Finding[]; push: Push } {
  const out: Finding[] = [];
  const push: Push = (f) => out.push({ ...f, id: `${f.rule}:${f.items.join(',')}:${out.length}` });
  return { out, push };
}

/** Two elements touch, within 3 cm. */
export function touching(a: Item, b: Item): boolean {
  const ca = corners(a);
  const cb = corners(b);
  return Math.min(...ca.flatMap((x) => cb.map((y) => dist(x, y)))) < 30;
}

export const HOBS: ItemType[] = ['kochfeld', 'backofen', 'kochfeld_unsichtbar', 'kochfeld_abzug'];

export function triangle(p: Project): Triangle | null {
  const pick = (types: ItemType[]) => p.items.find((it) => types.includes(it.type));
  const s = pick(['spuele']);
  const h = pick(HOBS);
  const f = pick(['kuehlschrank']);
  if (!s || !h || !f) return null;
  // The working spot: front middle of each.
  const at = (it: Item) => {
    const c = frontCenter(it);
    return sub(c, mul(left(dirOf(it.rot)), 150));
  };
  const a = at(s);
  const b = at(h);
  const c = at(f);
  const legs: [number, number, number] = [dist(a, b), dist(b, c), dist(c, a)];
  return { sink: a, hob: b, fridge: c, legs, sum: legs[0] + legs[1] + legs[2] };
}

/** Kitchen and core rules together, as before the packages. */
export function check(p: Project): Finding[] {
  const { out, push } = collector();
  coreRules(p, push);
  kitchenRules(p, push);
  return out;
}

export function coreRules(p: Project, push: Push): void {
  const { room, items, settings: s } = p;
  const label = labelOf;

  // 1. Inside the room.
  for (const it of items) {
    const cs = corners(it);
    const inset = cs.map((c) => add(c, mul(sub(center(it), c), 0.02)));
    if (inset.some((c) => !pointInPolygon(c, room.pts))) {
      push({ severity: 'bad', rule: 'Raum', text: `${label(it)} steht ausserhalb des Raums oder in der Wand.`, items: [it.id] });
    }
  }

  // 2. Collisions within the same height.
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      const [a0, a1] = zRange(a, s);
      const [b0, b1] = zRange(b, s);
      if (a1 <= b0 + 1 || b1 <= a0 + 1) continue;
      if (polysOverlap(corners(a), corners(b), 3)) {
        push({ severity: 'bad', rule: 'Kollision', text: `${label(a)} und ${label(b)} überschneiden sich.`, items: [a.id, b.id] });
      }
    }
  }

  // 3. Openings: tall and wall units in front of windows, anything in a door.
  for (const op of room.openings) {
    const w = wallOf(room, op.wall);
    const a = add(w.a, mul(w.u, op.offset));
    const b = add(w.a, mul(w.u, op.offset + op.width));
    const doorDepth = op.kind === 'tuer' ? (op.inward ? op.width : 300) : 0;
    for (const it of items) {
      const at = onWall(room, op.wall, it);
      const [z0, z1] = zRange(it, s);
      if (op.kind === 'fenster') {
        if (!at) continue;
        if (at.s + it.w <= op.offset + 1 || at.s >= op.offset + op.width - 1) continue;
        if (z1 > op.sill + 5 && z0 < op.sill + op.height) {
          const band = bandOf(it);
          const wet = it.type === 'dusche' || it.type === 'dusche_walkin' || it.type === 'badewanne';
          push({
            severity: band === 'unter' || wet ? 'warn' : 'bad',
            rule: 'Fenster',
            text: band === 'unter'
              ? `${label(it)}: Abdeckung auf ${s.worktopHeight / 10} cm liegt über der Brüstung (${op.sill / 10} cm).`
              : wet
                ? `${label(it)} am Fenster: es braucht ein Fenster, das Spritzwasser verträgt, und einen Sichtschutz.`
                : `${label(it)} steht vor dem Fenster.`,
            items: [it.id],
          });
        }
      } else {
        // The door leaf's sweep, or a strip in front of the door.
        const n = w.n;
        const zone = [a, b, add(b, mul(n, doorDepth)), add(a, mul(n, doorDepth))];
        if (polysOverlap(zone, corners(it), 5)) push({ severity: 'bad', rule: 'Tür', text: `${label(it)} steht im Bereich der Tür.`, items: [it.id] });
      }
    }
  }

  // 8. Moving area in front of the runs.
  const need = s.barrierFree ? Math.max(s.clearance, 1400) : s.clearance;
  const seen = new Set<string>();
  for (const it of items) {
    const band = bandOf(it);
    if (band === 'ober' || it.type === 'passleiste' || it.d < 120) continue;
    if (band !== 'frei' && wallIndexOf(room, it) < 0) continue;
    const n = left(dirOf(it.rot));
    // The open part of a corner cabinet; the rest lies under the other run.
    const from = it.type === 'eckschrank'
      ? add(add({ x: it.x, y: it.y }, mul(dirOf(it.rot), it.fronts === 1 ? 620 + (it.w - 620) / 2 : (it.w - 620) / 2)), mul(n, it.d))
      : frontCenter(it);
    let best = Infinity;
    let hitId = '';
    for (let i = 0; i < room.pts.length; i++) {
      const w = wallOf(room, i);
      const t = rayHit(from, n, w.a, w.b);
      if (t !== null && t > 30 && t < best) {
        best = t;
        hitId = '';
      }
    }
    for (const o of items) {
      if (o.id === it.id || bandOf(o) === 'ober' || o.type === 'passleiste') continue;
      const cs = corners(o);
      for (let k = 0; k < 4; k++) {
        const t = rayHit(from, n, cs[k], cs[(k + 1) % 4]);
        if (t !== null && t > 30 && t < best) {
          best = t;
          hitId = o.id;
        }
      }
    }
    if (!Number.isFinite(best) || best >= need) continue;
    const key = [it.id, hitId].sort().join('|');
    if (hitId && seen.has(key)) continue;
    seen.add(key);
    const to = add(from, mul(n, best));
    push({
      severity: best < Math.min(900, need - 200) ? 'bad' : 'warn',
      rule: 'Bewegungsfläche',
      text: `Vor ${label(it)} nur ${m(best)} frei, ${s.barrierFree ? 'hindernisfrei (SIA 500) ' : ''}gefordert ${m(need)}.`,
      items: hitId ? [it.id, hitId] : [it.id],
      line: [from, to],
    });
  }

}

/** The kitchen: working triangle, worktop beside hob and sink, appliances that belong together, grid. */
export function kitchenRules(p: Project, push: Push): void {
  const { room, items, settings: s } = p;
  const label = labelOf;
  for (const it of items) if (HOBS.includes(it.type) && room.openings.some((op) => op.kind === 'fenster' && onWall(room, op.wall, it) && onWall(room, op.wall, it)!.s < op.offset + op.width - 1 && onWall(room, op.wall, it)!.s + it.w > op.offset + 1)) push({ severity: 'warn', rule: 'Fenster', text: 'Kochfeld unter dem Fenster: Vorhänge und Fensterflügel sind im Weg, der Dampf zieht schlecht ab.', items: [it.id] });

  // 4. The working triangle.
  const t = triangle(p);
  if (!t) {
    const missing = [
      !items.some((i) => i.type === 'spuele') && 'Spüle',
      !items.some((i) => HOBS.includes(i.type)) && 'Kochfeld',
      !items.some((i) => i.type === 'kuehlschrank') && 'Kühlschrank',
    ].filter(Boolean);
    push({ severity: 'info', rule: 'Arbeitsdreieck', text: `Für das Arbeitsdreieck fehlt: ${missing.join(', ')}.`, items: [] });
  } else {
    const names = ['Spüle–Kochfeld', 'Kochfeld–Kühlschrank', 'Kühlschrank–Spüle'];
    const pts = [t.sink, t.hob, t.fridge];
    const ids = [items.find((i) => i.type === 'spuele')!.id, items.find((i) => HOBS.includes(i.type))!.id, items.find((i) => i.type === 'kuehlschrank')!.id];
    t.legs.forEach((l, k) => {
      const line: [Pt, Pt] = [pts[k], pts[(k + 1) % 3]];
      const pair = [ids[k], ids[(k + 1) % 3]];
      if (l < 1200) push({ severity: 'warn', rule: 'Arbeitsdreieck', text: `${names[k]} ${m(l)}: unter 1.20 m wird es eng.`, items: pair, line });
      else if (l > 2700) push({ severity: 'warn', rule: 'Arbeitsdreieck', text: `${names[k]} ${m(l)}: über 2.70 m werden die Wege lang.`, items: pair, line });
    });
    if (t.sum > 7900) push({ severity: 'warn', rule: 'Arbeitsdreieck', text: `Summe ${m(t.sum)}: Richtwert höchstens 7.90 m.`, items: ids });
    else if (t.sum < 3600) push({ severity: 'warn', rule: 'Arbeitsdreieck', text: `Summe ${m(t.sum)}: unter 3.60 m fehlt Arbeitsfläche.`, items: ids });
    else push({ severity: 'ok', rule: 'Arbeitsdreieck', text: `Summe ${m(t.sum)}, Seiten ${t.legs.map(m).join(' · ')}.`, items: ids });
  }

  // 5. Worktop beside the hob and the sink, and between them.
  const tops = worktops(p);
  for (const top of tops) {
    const u = dirOf(top.rot);
    const s0 = dot(top.p, u);
    for (const c of top.cutouts) {
      const leftFree = c.s;
      const rightFree = top.length - (c.s + c.w);
      // Only plain worktop counts: no tall unit or hob next to it within the run is plain.
      const free = (from: number, to: number) => {
        let sum = 0;
        for (const it of top.items) {
          const a = dot({ x: it.x, y: it.y }, u) - s0;
          const b = a + it.w;
          const lo = Math.max(a, from);
          const hi = Math.min(b, to);
          if (hi > lo && !CATALOG[it.type].cutout) sum += hi - lo;
        }
        return sum;
      };
      const l = free(c.s - 1000, c.s);
      const r = free(c.s + c.w, c.s + c.w + 1000);
      if (c.kind === 'kochfeld') {
        if (Math.min(leftFree, l) < 300 || Math.min(rightFree, r) < 300) {
          push({ severity: 'warn', rule: 'Abstellfläche', text: `Kochfeld: beidseits mindestens 30 cm Abdeckung (links ${Math.round(Math.min(leftFree, l) / 10)} cm, rechts ${Math.round(Math.min(rightFree, r) / 10)} cm).`, items: [c.item.id] });
        }
      } else if (Math.max(l, r) < 450) {
        push({ severity: 'warn', rule: 'Abstellfläche', text: `Spüle: auf einer Seite mindestens 45 cm Abstellfläche (jetzt ${Math.round(Math.max(l, r) / 10)} cm).`, items: [c.item.id] });
      }
    }
    const sink = top.cutouts.find((c) => c.kind === 'spuele');
    const hob = top.cutouts.find((c) => c.kind === 'kochfeld');
    if (sink && hob) {
      const gap = sink.s < hob.s ? hob.s - (sink.s + sink.w) : sink.s - (hob.s + hob.w);
      if (gap < 600) push({ severity: 'warn', rule: 'Rüstfläche', text: `Zwischen Spüle und Kochfeld ${Math.round(gap / 10)} cm: die Hauptarbeitsfläche sollte mindestens 60 cm messen, besser 90.`, items: [sink.item.id, hob.item.id] });
      else push({ severity: 'ok', rule: 'Rüstfläche', text: `Zwischen Spüle und Kochfeld ${Math.round(gap / 10)} cm Rüstfläche.`, items: [sink.item.id, hob.item.id] });
    }
  }

  // 6. Neighbours that do not go well together.
  const touching = (a: Item, b: Item) => {
    const ca = corners(a);
    const cb = corners(b);
    return Math.min(...ca.flatMap((x) => cb.map((y) => dist(x, y)))) < 30;
  };
  const dish = items.filter((i) => i.type === 'geschirrspueler');
  const sinks = items.filter((i) => i.type === 'spuele');
  for (const d of dish) {
    if (!sinks.some((sk) => touching(sk, d))) push({ severity: 'warn', rule: 'Geschirrspüler', text: 'Geschirrspüler nicht direkt neben der Spüle: Zu- und Ablauf und der Weg mit dem Geschirr werden länger.', items: [d.id] });
  }
  for (const f of items.filter((i) => i.type === 'kuehlschrank')) {
    const hot = items.find((o) => HOBS.includes(o.type) && touching(o, f));
    if (hot) push({ severity: 'warn', rule: 'Kühlschrank', text: `Kühlschrank direkt neben ${label(hot)}: Wärme kostet Strom. Ein Schrank dazwischen hilft.`, items: [f.id, hot.id] });
  }

  // 7. Hood over the hob.
  for (const h of items.filter((i) => HOBS.includes(i.type))) {
    const c = center(h);
    const above = items.filter((o) => bandOf(o) === 'ober' && pointInPolygon(c, corners({ ...o, d: Math.max(o.d, 600) })));
    if (CATALOG[h.type].extracts) continue;
    if (!above.some((o) => o.type === 'dampfabzug')) {
      const cab = above.find((o) => o.type !== 'dampfabzug');
      push({ severity: 'warn', rule: 'Dampfabzug', text: cab ? `Über dem Kochfeld hängt ${label(cab)} statt eines Dampfabzugs.` : 'Über dem Kochfeld fehlt der Dampfabzug.', items: [h.id] });
    }
  }

  gridRules(p, push);
  // 10. Appliances that need a particular worktop.
  for (const it of items) {
    const need = CATALOG[it.type].needsWorktop;
    if (need && s.worktop !== need) push({ severity: 'bad', rule: 'Abdeckung', text: `${label(it)} braucht eine Abdeckung aus Keramik (Sinterstein), jetzt: ${s.worktop}.`, items: [it.id] });
  }

  gapRules(p, push);
  void tops;
}

export function worst(findings: Finding[], id: string): Severity | null {
  let w: Severity | null = null;
  for (const f of findings) {
    if (!f.items.includes(id)) continue;
    if (f.severity === 'bad') return 'bad';
    if (f.severity === 'warn') w = 'warn';
  }
  return w;
}

/** Sizes off the SMS or EURO grid. */
export function gridRules(p: Project, push: Push): void {
  const { items, settings: s } = p;
  const label = labelOf;
  const mod = s.system === 'SMS' ? 550 : 600;
  for (const it of items) {
    const c = CATALOG[it.type];
    if (c.band === 'frei' || c.band === 'wand' || it.type === 'passleiste' || c.custom || c.noGrid) continue;
    if (!c.widths[s.system].includes(it.w) && it.w % 50 !== 0) {
      push({ severity: 'info', rule: 'Raster', text: `${label(it)} ${it.w / 10} cm breit: Sondermass, Raster ${s.system} ${mod / 10} cm.`, items: [it.id] });
    }
  }

}

/** Gaps in a run that only a joiner can close. */
export function gapRules(p: Project, push: Push): void {
  for (const g of gaps(p)) {
    push({ severity: 'info', rule: 'Lücke', text: `Lücke von ${Math.round(g.w) / 10} cm an Wand ${g.wall + 1}: mit «Lücken schliessen» füllt ein Element nach Mass sie.`, items: g.next });
  }
}

/**
 * What is free in front of an element: the distance from the middle of its
 * front to the next wall or floor-standing element, and what it hits.
 */
export function freeAhead(p: Project, it: Item): { dist: number; hitId: string; from: Pt } {
  const { room, items } = p;
  const n = left(dirOf(it.rot));
  const from = frontCenter(it);
  let best = Infinity;
  let hitId = '';
  for (let i = 0; i < room.pts.length; i++) {
    const w = wallOf(room, i);
    const t = rayHit(from, n, w.a, w.b);
    if (t !== null && t > 30 && t < best) {
      best = t;
      hitId = '';
    }
  }
  for (const o of items) {
    if (o.id === it.id || bandOf(o) === 'ober' || o.type === 'passleiste') continue;
    const cs = corners(o);
    for (let k = 0; k < 4; k++) {
      const t = rayHit(from, n, cs[k], cs[(k + 1) % 4]);
      if (t !== null && t > 30 && t < best) {
        best = t;
        hitId = o.id;
      }
    }
  }
  return { dist: best, hitId, from };
}

/** Free along the wall on both sides of a point of an element, at a depth t from its back: to the next wall or floor-standing element. */
export function freeBeside(p: Project, it: Item, sLocal: number, t: number): { left: number; right: number } {
  const { room, items } = p;
  const u = dirOf(it.rot);
  const n = left(u);
  const from = add(add({ x: it.x, y: it.y }, mul(u, sLocal)), mul(n, t));
  const ray = (dir: Pt) => {
    let best = Infinity;
    for (let i = 0; i < room.pts.length; i++) {
      const w = wallOf(room, i);
      const h = rayHit(from, dir, w.a, w.b);
      if (h !== null && h > 1 && h < best) best = h;
    }
    for (const o of items) {
      if (o.id === it.id || bandOf(o) === 'ober' || o.d < 120) continue;
      const [z0] = zRange(o, p.settings);
      if (z0 > 700) continue;
      const cs = corners(o);
      for (let k = 0; k < 4; k++) {
        const h = rayHit(from, dir, cs[k], cs[(k + 1) % 4]);
        if (h !== null && h > 1 && h < best) best = h;
      }
    }
    return best;
  };
  return { left: ray(mul(u, -1)), right: ray(u) };
}
