/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The utility room: washing and drying, a sink for the rough work, room to
 * fold and iron, a place for the vacuum cleaner. The rules are common
 * planning guides; each finding names its number.
 */

import { add, center, defaultSettings, dist, dirOf, left, mul, newItem, pointInPolygon, polysOverlap, corners, zRange, type Item, type Project } from '../model.js';
import { fillGaps, worktops } from '../layout.js';
import { freeAhead, gapRules, gridRules, labelOf, m, touching, type Push } from '../checks.js';
import { layRun, neighbour, opposite, wallsByUse } from './runs.js';
import type { RoomPackage } from './types.js';

const WASH = ['waschmaschine', 'waschturm'] as const;

function propose(project: Project, form: string): { items: Item[]; notes: string[] } {
  const items: Item[] = [];
  const notes: string[] = [];
  const run = (plan: Parameters<typeof layRun>[2]) => {
    const r = layRun(project, items, plan);
    items.push(...r.placed);
    notes.push(...r.notes);
    return r.placed;
  };
  const [a] = wallsByUse(project);
  if (a === undefined) return { items, notes: ['Der Raum hat keine Wand für Möbel.'] };

  const clearance = project.settings.clearance;
  if (form === 'zeile') {
    run({ wall: a, seq: ['putzschrank'], align: 'start' });
    run({ wall: a, seq: ['waschmaschine', 'tumbler', 'ausguss', 'waeschesammler'], align: 'start', fill: 'unterschrank', uppers: 'oberschrank' });
  } else if (form === 'turm') {
    // The tall group on the long wall; sink and sorter across the room, or beside on the same wall.
    run({ wall: a, seq: ['waschturm', 'buegelstation', 'putzschrank'], align: 'start' });
    const across = opposite(project, a, 650 + 600 + clearance);
    const w2 = across ?? a;
    const r2 = run({ wall: w2, seq: ['ausguss', 'waeschesammler'], align: 'start', fill: 'unterschrank', uppers: 'oberschrank' });
    if (!r2.length && w2 !== a) run({ wall: a, seq: ['ausguss', 'waeschesammler'], align: 'start', fill: 'unterschrank' });
  } else {
    // L: machines under the worktop on the long wall with a corner cabinet, sink and the tall units round the corner.
    const end = neighbour(project, a, 'end');
    const start = neighbour(project, a, 'start');
    const bw = end ?? start;
    if (bw === null) {
      notes.push('Keine zweite Wand über Eck: eine Zeile an der langen Wand.');
      run({ wall: a, seq: ['waschmaschine', 'tumbler', 'ausguss', 'waeschesammler'], align: 'start', fill: 'unterschrank', uppers: 'oberschrank' });
    } else {
      const atEnd = bw === end;
      run({ wall: a, seq: atEnd ? ['waeschesammler', 'tumbler', 'waschmaschine'] : ['waschmaschine', 'tumbler', 'waeschesammler'], align: atEnd ? 'end' : 'start', corner: atEnd ? 'end' : 'start', fill: 'unterschrank', uppers: 'oberschrank' });
      run({ wall: bw, seq: ['buegelstation', 'putzschrank'], align: atEnd ? 'end' : 'start' });
      run({ wall: bw, seq: ['ausguss'], align: atEnd ? 'start' : 'end', fill: 'unterschrank' });
    }
  }

  // A ceiling dryer over the free floor, if the room is high enough.
  if (project.room.height >= 2300) {
    const dryer = ceilingDryer(project, items);
    if (dryer) items.push(dryer);
  }
  const p2 = { ...project, items };
  items.push(...fillGaps(p2).filter((f) => f.w >= 20));
  return { items, notes };
}

/** The ceiling dryer in the middle of the free floor, parallel to the longest wall. */
function ceilingDryer(project: Project, items: Item[]): Item | null {
  const { room, settings } = project;
  const xs = room.pts.map((p) => p.x);
  const ys = room.pts.map((p) => p.y);
  const [wall] = wallsByUse(project);
  const rot = wall === undefined ? 0 : Math.round(((Math.atan2(room.pts[(wall + 1) % room.pts.length].y - room.pts[wall].y, room.pts[(wall + 1) % room.pts.length].x - room.pts[wall].x) * 180) / Math.PI) * 1000) / 1000;
  const it = newItem('trockenlift', settings, { rot, z: room.height - 150 - 120, h: 120 });
  let best: Item | null = null;
  let bd = Infinity;
  const mid = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  for (let x = Math.min(...xs); x < Math.max(...xs); x += 100) {
    for (let y = Math.min(...ys); y < Math.max(...ys); y += 100) {
      const u = dirOf(rot);
      const n = left(u);
      const p = add(add({ x, y }, mul(u, -it.w / 2)), mul(n, -it.d / 2));
      const c = { ...it, x: Math.round(p.x), y: Math.round(p.y) };
      const cs = corners(c);
      if (cs.some((q) => !pointInPolygon(q, room.pts))) continue;
      if (items.some((o) => zRange(o, settings)[1] > 1900 && polysOverlap(cs, corners(o), 1))) continue;
      const d = dist({ x, y }, mid);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
  }
  return best;
}

function rules(p: Project, push: Push): void {
  const { items, room, settings: s } = p;
  const washers = items.filter((i) => (WASH as readonly string[]).includes(i.type));
  const sinks = items.filter((i) => i.type === 'ausguss');
  if (!washers.length) push({ severity: 'info', rule: 'Waschen', text: 'Noch keine Waschmaschine im Raum.', items: [] });
  for (const wm of washers) {
    if (!sinks.length) {
      push({ severity: 'info', rule: 'Anschlüsse', text: `${labelOf(wm)} ohne Ausguss: der Ablauf geht in einen Siphon an der Wand, für Handwäsche und Putzwasser fehlt ein Becken.`, items: [wm.id] });
      continue;
    }
    const near = Math.min(...sinks.map((sk) => dist(center(sk), center(wm))));
    if (near > 2000) push({ severity: 'warn', rule: 'Anschlüsse', text: `${labelOf(wm)} ${m(near)} vom Ausguss: Wasser und Ablauf liegen am besten an derselben Installationswand, Richtwert unter 2 m.`, items: [wm.id, sinks[0].id] });
    else push({ severity: 'ok', rule: 'Anschlüsse', text: `${labelOf(wm)} und Ausguss ${m(near)} auseinander: kurze Leitungen.`, items: [wm.id] });
  }
  // Machines under the worktop.
  const under = items.filter((i) => i.type === 'waschmaschine' || i.type === 'tumbler');
  const room4 = s.worktopHeight - s.worktopThickness;
  if (under.length && room4 < 850) push({ severity: 'bad', rule: 'Unterbau', text: `Unter der Abdeckung bleiben ${room4 / 10} cm, unterbaufähige Maschinen brauchen 85 cm: Arbeitshöhe auf ${(850 + s.worktopThickness) / 10} cm oder mehr.`, items: under.map((i) => i.id) });
  for (const t of items.filter((i) => i.type === 'tumbler')) {
    const wm = items.find((i) => i.type === 'waschmaschine' && touching(i, t));
    if (wm) push({ severity: 'ok', rule: 'Waschen', text: 'Tumbler neben der Waschmaschine: die nasse Wäsche geht direkt hinüber.', items: [t.id, wm.id] });
  }
  // Room to fold.
  const tops = worktops(p);
  const folding = tops.reduce((a, t) => a + t.length - t.cutouts.reduce((x, c) => x + c.w, 0), 0);
  if (washers.length && folding < 1200) push({ severity: 'warn', rule: 'Ablage', text: `Zum Falten ${m(folding)} Abdeckung: Richtwert mindestens 1.20 m neben oder über den Maschinen.`, items: washers.map((i) => i.id) });
  // The ironing board needs room in front.
  for (const b of items.filter((i) => i.type === 'buegelstation')) {
    const f = freeAhead(p, b);
    if (f.dist < 1300) push({ severity: 'warn', rule: 'Bügeln', text: `Vor dem Bügelschrank ${m(f.dist)} frei: das ausgeklappte Brett braucht rund 1.30 m.`, items: f.hitId ? [b.id, f.hitId] : [b.id], line: [f.from, add(f.from, mul(left(dirOf(b.rot)), Math.min(f.dist, 3000)))] });
  }
  // The ceiling dryer: free below, high enough.
  for (const d of items.filter((i) => i.type === 'trockenlift')) {
    const [z0] = zRange(d, s);
    if (z0 < 1950) push({ severity: 'warn', rule: 'Deckentrockner', text: `Der Deckentrockner hängt auf ${z0 / 10} cm: hochgefahren sollte er über 1.95 m liegen, sonst stösst man den Kopf.`, items: [d.id] });
    const under2 = items.filter((o) => o.id !== d.id && zRange(o, s)[1] > 1600 && polysOverlap(corners(d), corners(o), 1));
    if (under2.length) push({ severity: 'warn', rule: 'Deckentrockner', text: `Unter dem Deckentrockner steht ${labelOf(under2[0])}: er fährt zum Aufhängen herunter.`, items: [d.id, ...under2.map((o) => o.id)] });
  }
  // Air.
  if (!room.openings.some((o) => o.kind === 'fenster')) push({ severity: 'info', rule: 'Lüftung', text: 'Kein Fenster: ein Wärmepumpentrockner und ein Entfeuchter oder eine Abluft halten den Raum trocken.', items: [] });
  gridRules(p, push);
  gapRules(p, push);
}

export const hauswirtschaft: RoomPackage = {
  id: 'hauswirtschaft',
  label: 'Hauswirtschaft',
  roomName: 'Hauswirtschaft',
  intro: 'Waschen, Trocknen, Bügeln und Putzen, mit Waschturm und Deckentrockner',
  library: [
    { label: 'Waschen', types: ['waschmaschine', 'tumbler', 'ausguss'] },
    { label: 'Ablage', types: ['unterschrank', 'schubladen', 'hochschrank', 'putzschrank', 'oberschrank', 'regal', 'passleiste'] },
    { label: 'Clevere Lösungen', types: ['waschturm', 'waeschesammler', 'buegelstation', 'trockenlift', 'sitzbank'] },
    { label: 'Schreinerarbeit nach Mass', types: ['sonder_unter', 'sonder_hoch', 'sonder_ober', 'sonder_regal', 'blende'] },
  ],
  forms: [
    { key: 'zeile', label: 'Waschzeile', hint: 'Waschmaschine und Tumbler unter der Abdeckung, Ausguss daneben, Putzschrank am Ende', icon: 'M2 3h18v4H2zM3 4h3v2H3zM7 4h3v2H7z' },
    { key: 'turm', label: 'Waschturm', hint: 'Maschinen übereinander auf Griffhöhe, Bügel- und Putzschrank daneben, Ausguss über Eck', icon: 'M2 2h5v14H2zM8 2h5v14H8zM14 10h6v4h-6z' },
    { key: 'l', label: 'L-Form', hint: 'Maschinen an der langen Wand, Ausguss und Hochschränke über Eck', icon: 'M2 2h18v4H6v10H2z' },
  ],
  formsHint: 'Legt Maschinen, Ausguss und Schränke nach Regeln an die Wände: Wasser und Ablauf beisammen, Abdeckung zum Falten, ein Deckentrockner über der freien Fläche. Danach frei ändern.',
  propose,
  rules,
  settings: (system) => defaultSettings(system, 'hauswirtschaft'),
  pset: 'ADMP_Hauswirtschaft',
  bkp: ['273', 'Schreinerarbeiten'],
  fillsGaps: true,
  show: { system: true, plinth: true, upper: true, tall: true, kitchenOptions: false, worktopLabel: 'Arbeitshöhe' },
  names: /wasch|hauswirt|hwr|reduit|r(é|e)duit|technik|laundry|utility/i,
};
