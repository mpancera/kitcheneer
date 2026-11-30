/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The bathroom: washbasin, toilet, shower and bath against the walls, with
 * the room beside and in front of them that using them takes. The numbers
 * are common planning guides (side distances, free area in front); the
 * barrier-free values follow the ideas of SIA 500 and are to be checked
 * against the standard for a real project.
 */

import { add, center, corners, defaultSettings, dist, pointInPolygon, polysOverlap, zRange, type Item, type ItemType, type Project, type Pt } from '../model.js';
import { doorZone, frontZone, onWall, onWallAt, seat, type SeatRule } from '../layout.js';
import { freeBeside, labelOf, type Push } from '../checks.js';
import type { RoomPackage } from './types.js';

/** The toilet's ceramic within its 50 cm element. */
const WC_CERAMIC = { from: 70, to: 430, seatDepth: 200 + 300 };

function propose(project: Project, form: string): { items: Item[]; notes: string[] } {
  const items: Item[] = [];
  const notes: string[] = [];
  const { room } = project;
  const barrierFree = form === 'hindernisfrei';
  const free = barrierFree ? 1400 : project.settings.clearance;
  const doors = room.openings.filter((o) => o.kind === 'tuer').map((o) => centroid(doorZone(room, o)));
  let anchor: Item | null = null;
  const near = (it: Item) => (anchor ? -dist(center(it), center(anchor)) * 0.6 : 0);
  const corner = (c: { s: number; it: Item; length: number }) => -Math.min(c.s, c.length - c.s - c.it.w);
  const awayFromDoor = (it: Item) => Math.min(...doors.map((d) => dist(center(it), d)), 4000) * 0.3;
  // What is placed keeps the floor in front of it free for the next.
  const zones: ReturnType<typeof frontZone>[] = [];
  const keep = (it: Item, depth: number) => {
    if (depth > 0) zones.push(frontZone(it, depth));
  };
  const put = (rule: SeatRule, what: string): Item | null => {
    const it = seat(project, items, { ...rule, avoid: zones });
    if (it) {
      items.push(it);
      keep(it, rule.front ?? 0);
    } else notes.push(`Kein Platz für ${what}.`);
    return it;
  };
  const tryTypes = (types: Array<[ItemType, number | undefined]>, rule: Omit<SeatRule, 'type' | 'w'>, what: string) => {
    for (const [type, w] of types) {
      const it = seat(project, items, { ...rule, type, w, avoid: zones });
      if (it) {
        items.push(it);
        keep(it, rule.front ?? 0);
        return it;
      }
    }
    notes.push(`Kein Platz für ${what}.`);
    return null;
  };

  // 1. The big wet objects in the corners.
  if (form === 'familie') {
    const tub = tryTypes([['badewanne', 1700], ['badewanne', 1600]], { front: free, score: (c) => corner(c) * 2 + c.length * 0.2 }, 'die Badewanne');
    anchor = tub;
    const sh = tryTypes([['dusche', 900], ['dusche', 800]], { front: free, score: (c) => corner(c) * 2 + near(c.it) }, 'die Dusche');
    anchor = anchor ?? sh;
  } else {
    const types: Array<[ItemType, number | undefined]> = barrierFree ? [['dusche_walkin', 1400], ['dusche_walkin', 1200]] : [['dusche', 1000], ['dusche', 900]];
    anchor = tryTypes(types, { front: free, score: (c) => corner(c) * 2 + c.length * 0.1 }, 'die Dusche');
  }

  // 3. The toilet: 20 cm beside the ceramic (13 cm to the element), away from the door; barrier-free with its axis 45 cm from a side wall.
  const wcRule: SeatRule = barrierFree
    ? { type: 'wc', wallSide: 200, side: 800 - 70, front: free, score: (c) => -Math.min(Math.abs(c.s - 200), Math.abs(c.length - c.s - c.it.w - 200)) * 10 + near(c.it) * 0.3 }
    : { type: 'wc', wallSide: 130, side: 130, front: free, score: (c) => awayFromDoor(c.it) + near(c.it) * 0.5 };
  if (barrierFree) put(wcRule, 'das WC');

  // 2. The washbasin, best on the wet wall and not under a window (the mirror goes above it).
  const winPenalty = (c: { wall: number; s: number; it: Item }) => (room.openings.some((o) => o.kind === 'fenster' && o.wall === c.wall && o.offset < c.s + c.it.w && o.offset + o.width > c.s && o.sill < 1900) ? -4000 : 0);
  const basinTypes: Array<[ItemType, number | undefined]> = form === 'familie'
    ? [['waschtisch_doppel', 1600], ['waschtisch_doppel', 1400], ['waschtisch', 1000], ['waschtisch', 800]]
    : barrierFree ? [['waschtisch', 800], ['waschtisch', 600]] : [['waschtisch', 800], ['waschtisch', 600]];
  const basin = tryTypes(basinTypes, { front: free, side: 100, score: (c) => winPenalty(c) + near(c.it) - Math.abs(c.s + c.it.w / 2 - c.length / 2) * 0.2 }, 'den Waschtisch');

  if (!barrierFree) put(wcRule, 'das WC');

  // 4. The mirror cabinet over the washbasin, as wide as it.
  if (basin) {
    const wall = room.pts.findIndex((_, i) => onWall(room, i, basin));
    const at = onWall(room, wall, basin);
    if (at) {
      const mirror = onWallAt(project, 'spiegelschrank', wall, at.s, { w: basin.w, ...(barrierFree ? { z: 1100, h: 750 } : {}) });
      const [z0, z1] = zRange(mirror, project.settings);
      const blocked = room.openings.some((o) => o.kind === 'fenster' && o.wall === wall && o.offset < at.s + basin.w && o.offset + o.width > at.s && o.sill < z1 && o.sill + o.height > z0);
      if (blocked) notes.push('Über dem Waschtisch liegt ein Fenster: der Spiegel kommt an die Seitenwand.');
      else items.push(mirror);
    }
    // A tall cabinet beside the washbasin in a family bathroom.
    if (form === 'familie') {
      const tall = seat(project, items, { type: 'bad_hoch', avoid: zones, score: (c) => -dist(center(c.it), center(basin)) });
      if (tall) items.push(tall);
    }
  }

  // 5. A towel radiator on a free piece of wall, near the shower.
  const rad = seat(project, items, { type: 'handtuchradiator', front: 300, avoid: zones, score: (c) => near(c.it) });
  if (rad) items.push(rad);
  else notes.push('Kein freies Wandstück für den Handtuchradiator.');
  return { items, notes, ...(barrierFree ? { settings: { barrierFree: true, clearance: 1400, worktopHeight: 800 } } : {}) };
}

const centroid = (pts: Pt[]): Pt => ({ x: pts.reduce((a, q) => a + q.x, 0) / pts.length, y: pts.reduce((a, q) => a + q.y, 0) / pts.length });

function rules(p: Project, push: Push): void {
  const { items, room, settings: s } = p;
  const wcs = items.filter((i) => i.type === 'wc');
  for (const wc of wcs) {
    const left0 = freeBeside(p, wc, WC_CERAMIC.from, WC_CERAMIC.seatDepth).left;
    const right0 = freeBeside(p, wc, WC_CERAMIC.to, WC_CERAMIC.seatDepth).right;
    const minSide = Math.min(left0, right0);
    if (minSide < 200) push({ severity: minSide < 120 ? 'bad' : 'warn', rule: 'WC', text: `Neben der WC-Schüssel ${Math.round(minSide / 10)} cm frei: Richtwert 20 cm zu Wand und Nachbarobjekt.`, items: [wc.id] });
    else push({ severity: 'ok', rule: 'WC', text: `Neben der WC-Schüssel links ${Math.round(left0 / 10)} cm, rechts ${Math.round(Math.min(right0, 9999) / 10)} cm frei.`, items: [wc.id] });
    if (s.barrierFree) {
      const axisL = left0 + (WC_CERAMIC.to - WC_CERAMIC.from) / 2;
      const axisR = right0 + (WC_CERAMIC.to - WC_CERAMIC.from) / 2;
      const wallSide = Math.min(Math.abs(axisL - 450), Math.abs(axisR - 450));
      if (wallSide > 50) push({ severity: 'warn', rule: 'Hindernisfrei', text: `WC-Achse ${Math.round(Math.min(axisL, axisR) / 10)} cm von der Seite: hindernisfrei rund 45 cm zu einer Seitenwand (SIA 500 prüfen), damit Stützgriffe halten.`, items: [wc.id] });
      const other = axisL < axisR ? right0 : left0;
      if (other < 800) push({ severity: 'warn', rule: 'Hindernisfrei', text: `Auf der freien Seite des WC ${Math.round(other / 10)} cm: zum seitlichen Umsteigen braucht es rund 80 cm.`, items: [wc.id] });
    }
  }
  // Mirror cabinet: over a washbasin, high enough for the tap.
  const basins = items.filter((i) => i.type === 'waschtisch' || i.type === 'waschtisch_doppel');
  for (const mc of items.filter((i) => i.type === 'spiegelschrank')) {
    const c = center(mc);
    const below = basins.find((b) => pointInPolygon(c, corners({ ...b, d: Math.max(b.d, 400) })) || polysOverlap(corners({ ...b, d: Math.max(b.d, mc.d) }), corners(mc), 1));
    if (!below) push({ severity: 'warn', rule: 'Spiegelschrank', text: 'Der Spiegelschrank hängt nicht über einem Waschtisch.', items: [mc.id] });
    else {
      const [z0] = zRange(mc, s);
      const gap = z0 - s.worktopHeight;
      if (gap < 250) push({ severity: 'warn', rule: 'Spiegelschrank', text: `Zwischen Waschtisch und Spiegelschrank ${Math.round(gap / 10)} cm: die Armatur braucht rund 25 cm.`, items: [mc.id, below.id] });
      if (Math.abs(mc.w - below.w) > 210) push({ severity: 'info', rule: 'Spiegelschrank', text: `Spiegelschrank ${mc.w / 10} cm über einem Waschtisch von ${below.w / 10} cm: gleich breit wirkt ruhiger.`, items: [mc.id, below.id] });
    }
  }
  for (const b of basins) {
    if (s.worktopHeight < 800 || s.worktopHeight > 950) push({ severity: 'info', rule: 'Waschtisch', text: `Waschtisch auf ${s.worktopHeight / 10} cm: üblich sind 85 bis 90 cm, für Kinder oder im Rollstuhl tiefer.`, items: [b.id] });
    if (s.barrierFree) push({ severity: 'warn', rule: 'Hindernisfrei', text: `${labelOf(b)} mit Unterbau: im Rollstuhl braucht es Kniefreiheit darunter und eine Oberkante um 80 cm.`, items: [b.id] });
    if (b.type === 'waschtisch_doppel' && b.w < 1400) push({ severity: 'warn', rule: 'Waschtisch', text: `Doppelwaschtisch ${b.w / 10} cm: unter 1.40 m stehen zwei Personen im Weg.`, items: [b.id] });
  }
  if (!items.some((i) => ['dusche', 'dusche_walkin', 'badewanne'].includes(i.type))) push({ severity: 'info', rule: 'Bad', text: 'Weder Dusche noch Badewanne im Raum.', items: [] });
  if (!wcs.length && items.length) push({ severity: 'info', rule: 'Bad', text: 'Kein WC im Bad: steht es in einem eigenen Raum?', items: [] });
  // A shower against at least one wall, the glass on the open side.
  for (const sh of items.filter((i) => i.type === 'dusche' || i.type === 'dusche_walkin')) {
    if (!room.pts.some((_, i) => onWall(room, i, sh))) push({ severity: 'warn', rule: 'Dusche', text: 'Die Dusche steht frei im Raum: Rinne und Armatur brauchen eine Wand.', items: [sh.id] });
  }
  // Turning area when barrier-free.
  if (s.barrierFree) {
    const ok = turningArea(p, 1400);
    if (ok) push({ severity: 'ok', rule: 'Hindernisfrei', text: 'Eine freie Wendefläche von 1.40 × 1.40 m ist da.', items: [], line: [ok, add(ok, { x: 1400, y: 0 })] });
    else push({ severity: 'warn', rule: 'Hindernisfrei', text: 'Keine freie Wendefläche von 1.40 × 1.40 m zwischen den Objekten (Richtwert, SIA 500 prüfen).', items: [] });
  }
  if (!room.openings.some((o) => o.kind === 'fenster')) push({ severity: 'info', rule: 'Lüftung', text: 'Bad ohne Fenster: es braucht eine mechanische Abluft.', items: [] });
}

/** The lower left corner of a free square of size a on the floor, if there is one. */
function turningArea(p: Project, a: number): Pt | null {
  const { room, items, settings } = p;
  const xs = room.pts.map((q) => q.x);
  const ys = room.pts.map((q) => q.y);
  const floor = items.filter((o) => zRange(o, settings)[0] < 700 && o.d >= 120).map((o) => corners(o));
  for (let x = Math.min(...xs); x + a <= Math.max(...xs); x += 50) {
    for (let y = Math.min(...ys); y + a <= Math.max(...ys); y += 50) {
      const sq = [{ x, y }, { x: x + a, y }, { x: x + a, y: y + a }, { x, y: y + a }];
      if (sq.some((q) => !pointInPolygon(q, room.pts))) continue;
      if (floor.some((f) => polysOverlap(sq, f, 1))) continue;
      return { x, y };
    }
  }
  return null;
}

export const bad: RoomPackage = {
  id: 'bad',
  label: 'Bad',
  roomName: 'Bad',
  intro: 'Waschtisch, WC, Dusche und Wanne mit den Abständen, die man zum Benutzen braucht',
  library: [
    { label: 'Sanitär', types: ['wc', 'dusche', 'badewanne', 'handtuchradiator'] },
    { label: 'Waschtisch', types: ['waschtisch', 'waschtisch_doppel', 'spiegelschrank'] },
    { label: 'Möbel', types: ['bad_unter', 'bad_hoch', 'waschmaschine', 'tumbler'] },
    { label: 'Clevere Lösungen', types: ['dusche_walkin', 'vorwand'] },
    { label: 'Schreinerarbeit nach Mass', types: ['sonder_hoch', 'sonder_regal', 'sonder_ober', 'blende'] },
  ],
  forms: [
    { key: 'kompakt', label: 'Kompakt', hint: 'Dusche in der Ecke, Waschtisch mit Spiegelschrank, WC', icon: 'M2 2h7v7H2zM12 2h8v4h-8zM14 12h4v5h-4z' },
    { key: 'familie', label: 'Familienbad', hint: 'Badewanne und Dusche, Doppelwaschtisch, Hochschrank', icon: 'M2 2h12v5H2zM16 2h4v5h-4zM2 12h10v4H2z' },
    { key: 'hindernisfrei', label: 'Hindernisfrei', hint: 'Walk-in-Dusche, viel Fläche vor den Objekten, WC-Achse 45 cm von der Wand', icon: 'M2 2h9v7H2zM11 11a4 4 0 1 0 8 0a4 4 0 1 0-8 0' },
  ],
  formsHint: 'Setzt Dusche oder Wanne in die Ecken, den Waschtisch an die Nasswand und das WC mit 20 cm neben der Schüssel, nicht vor ein Fenster. Danach frei ändern.',
  propose,
  rules,
  settings: (system) => defaultSettings(system, 'bad'),
  pset: 'ADMP_Bad',
  bkp: ['273', 'Schreinerarbeiten'],
  fillsGaps: false,
  show: { system: false, plinth: false, upper: true, tall: false, kitchenOptions: false, worktopLabel: 'Höhe Waschtisch' },
  names: /bad|dusche|wc|toilet|bath|nasszelle|sanit/i,
};
