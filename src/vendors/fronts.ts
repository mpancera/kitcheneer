/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The fronts of a plan on IKEA METOD carcasses, as a list one can order from
 * IKEA or from a maker of fronts for METOD: doors, drawer fronts, flaps,
 * dishwasher fronts, cover panels and plinths, each in width × height.
 *
 * The standard sizes are those offered for METOD (a maker's size list, read
 * 2026-11-30); anything else is marked as made to measure.
 */

import { CATALOG, bandOf, carcassTop, corners, dirOf, pointInPolygon, polysOverlap, type Item, type Project } from '../model.js';

export type PieceKind = 'tuer' | 'klappe' | 'schublade' | 'eckture' | 'gs' | 'seite' | 'sockel';

export const PIECE_LABEL: Record<PieceKind, string> = {
  tuer: 'Tür',
  klappe: 'Klappe',
  schublade: 'Schubladenfront',
  eckture: 'Ecktür',
  gs: 'Geschirrspülerfront',
  seite: 'Abdeckseite',
  sockel: 'Sockel',
};

/** Standard METOD front sizes, cm (width × height), from Noremax's METOD list. */
export const STANDARD: Record<PieceKind, string[]> = {
  tuer: ['20x80', '30x60', '30x80', '30x100', '40x40', '40x60', '40x80', '40x100', '40x120', '40x140', '40x180', '40x200', '60x40', '60x60', '60x80', '60x100', '60x120', '60x140', '60x180', '60x200'],
  klappe: ['40x40', '60x40', '80x40'],
  schublade: ['40x10', '40x20', '40x40', '60x10', '60x20', '60x40', '60x60', '80x10', '80x20', '80x40'],
  eckture: ['25x80'],
  gs: ['45x80', '60x80'],
  seite: ['39x40', '39x60', '39x80', '39x88', '39x100', '39x106', '39x120', '39x140', '39x160', '39x200', '39x220', '39x240', '62x80', '62x88', '62x100', '62x140', '62x200', '62x220', '62x240'],
  sockel: ['8x120', '8x240'],
};

export interface Piece {
  kind: PieceKind;
  /** cm */
  w: number;
  h: number;
  qty: number;
  ids: string[];
  standard: boolean;
}

export interface FrontList {
  pieces: Piece[];
  /** Planned elements that get no METOD fronts, by reason. */
  skipped: string[];
  fronts: number;
  sizes: number;
  custom: number;
}

const cm = (mm: number) => Math.round(mm / 10);

/** Doors for a width: 80 and wider in two halves. */
const doors = (w: number): number[] => (w >= 800 ? [w / 2, w / 2] : [w]);

/** The fronts of one carcass, in cm, before the list is merged. */
function piecesOf(it: Item, p: Project): Array<[PieceKind, number, number]> | null {
  const s = p.settings;
  const base = cm(carcassTop(s) - s.plinthHeight);
  const tall = cm((it.h ?? s.tallHeight) - s.plinthHeight);
  const upper = cm(it.h ?? s.upperHeight);
  const w = it.w;
  const out: Array<[PieceKind, number, number]> = [];
  const door = (h: number, width = w) => doors(width).forEach((x) => out.push(['tuer', cm(x), h]));
  // A tall carcass: a long door below and one above, as METOD does it (140 + the rest).
  const tallDoors = () => {
    const low = Math.min(140, tall);
    door(low);
    if (tall - low >= 20) door(tall - low);
  };
  switch (it.type) {
    case 'unterschrank':
    case 'spuele':
    case 'ausguss':
    case 'waeschesammler':
      door(base);
      break;
    case 'schubladen':
    case 'kochfeld': {
      // MAXIMERA: two low drawers and a high one.
      const hi = base - 40;
      out.push(['schublade', cm(w), 20], ['schublade', cm(w), 20], ['schublade', cm(w), hi]);
      break;
    }
    case 'backofen':
      out.push(['schublade', cm(w), Math.max(10, base - 60)]);
      break;
    case 'geschirrspueler':
      out.push(['gs', cm(w), base]);
      break;
    case 'eckschrank':
      door(base, Math.min(w, 400));
      break;
    case 'insel':
      for (let x = w; x > 0; x -= 600) door(base, Math.min(600, x));
      break;
    case 'oberschrank':
      door(upper);
      break;
    case 'klappober':
    case 'liftober':
      out.push(['klappe', cm(w), upper]);
      break;
    case 'hochschrank':
    case 'putzschrank':
    case 'geraeteschrank':
    case 'kuehlschrank':
      tallDoors();
      break;
    case 'backofen_hoch': {
      // Oven at eye level: a drawer below it, doors below and above.
      const low = Math.min(80, tall - 80);
      door(low);
      out.push(['schublade', cm(w), 20]);
      if (tall - low - 20 - 60 >= 20) door(tall - low - 20 - 60);
      break;
    }
    default:
      return null;
  }
  return out;
}

/** Is there a wall or another element just beyond this point? */
function closed(p: Project, q: { x: number; y: number }, self: Item[]): boolean {
  if (!pointInPolygon(q, p.room.pts)) return true;
  const probe = [q, { x: q.x + 1, y: q.y }, { x: q.x + 1, y: q.y + 1 }, { x: q.x, y: q.y + 1 }];
  return p.items.some((o) => !self.includes(o) && (bandOf(o) === 'unter' || bandOf(o) === 'hoch' || bandOf(o) === 'ober') && polysOverlap(corners(o), probe, 0));
}

export function frontList(p: Project): FrontList {
  const s = p.settings;
  const raw: Array<{ kind: PieceKind; w: number; h: number; id: string }> = [];
  const skipped = new Map<string, Set<string>>();
  const skip = (why: string, it: Item) => skipped.set(why, (skipped.get(why) ?? new Set()).add(CATALOG[it.type].label));
  const carcasses: Item[] = [];
  for (const it of p.items) {
    const c = CATALOG[it.type];
    const ps = piecesOf(it, p);
    if (ps) {
      carcasses.push(it);
      for (const [kind, w, h] of ps) raw.push({ kind, w, h, id: it.id });
    } else if (it.type === 'passleiste') skip('Passstücke', it);
    else if (c.custom) skip('Schreinerarbeit nach Mass', it);
    else if (c.appliance && !c.basins) skip('Geräte mit eigener Front', it);
    else if (c.band === 'wand' || c.basins) skip('Sanitär und Bad', it);
    else skip('ohne METOD-Front', it);
  }

  // Cover panels at the open ends of each run, and the plinth along the base and tall units.
  let plinth = 0;
  for (const it of carcasses) {
    const band = bandOf(it);
    const u = dirOf(it.rot);
    const n = { x: -u.y, y: u.x };
    const mid = it.d / 2;
    const at = (sAlong: number) => ({ x: it.x + u.x * sAlong + n.x * mid, y: it.y + u.y * sAlong + n.y * mid });
    const h = band === 'ober' ? cm(it.h ?? s.upperHeight) : band === 'hoch' ? cm((it.h ?? s.tallHeight) - s.plinthHeight) : cm(carcassTop(s) - s.plinthHeight);
    const depth = band === 'ober' ? 39 : 62;
    for (const sAlong of [-30, it.w + 30]) if (!closed(p, at(sAlong), [it])) raw.push({ kind: 'seite', w: depth, h, id: it.id });
    if (band !== 'ober') plinth += it.w;
  }
  if (plinth > 0) {
    const long = Math.floor(plinth / 2400);
    const rest = plinth - long * 2400;
    for (let k = 0; k < long; k++) raw.push({ kind: 'sockel', w: 8, h: 240, id: '' });
    if (rest > 0) raw.push({ kind: 'sockel', w: 8, h: rest > 1200 ? 240 : 120, id: '' });
  }

  const merged = new Map<string, Piece>();
  for (const r of raw) {
    const key = `${r.kind}|${r.w}x${r.h}`;
    const m = merged.get(key);
    if (m) {
      m.qty += 1;
      if (r.id && !m.ids.includes(r.id)) m.ids.push(r.id);
    } else merged.set(key, { kind: r.kind, w: r.w, h: r.h, qty: 1, ids: r.id ? [r.id] : [], standard: STANDARD[r.kind].includes(`${r.w}x${r.h}`) });
  }
  const order: PieceKind[] = ['tuer', 'schublade', 'klappe', 'eckture', 'gs', 'seite', 'sockel'];
  const pieces = [...merged.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || b.w - a.w || b.h - a.h);
  const fronts = pieces.filter((x) => x.kind !== 'seite' && x.kind !== 'sockel').reduce((a, x) => a + x.qty, 0);
  return {
    pieces,
    skipped: [...skipped].map(([why, set]) => `${why}: ${[...set].join(', ')}`),
    fronts,
    sizes: pieces.length,
    custom: pieces.filter((x) => !x.standard).reduce((a, x) => a + x.qty, 0),
  };
}

export function frontCsv(p: Project, list: FrontList): string {
  const rows = [['Teil', 'Breite cm', 'Höhe cm', 'Menge', 'Mass', 'Elemente']];
  for (const x of list.pieces) {
    const labels = x.ids.map((id) => p.items.find((i) => i.id === id)).filter(Boolean).map((i) => i!.label ?? CATALOG[i!.type].label);
    rows.push([PIECE_LABEL[x.kind], String(x.w), String(x.h), String(x.qty), x.standard ? 'METOD-Standard' : 'Sondermass', [...new Set(labels)].join(', ')]);
  }
  return rows.map((r) => r.map((c) => (/[;"\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(';')).join('\n');
}
