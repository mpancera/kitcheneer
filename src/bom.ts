/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Bill of materials and a cost estimate. The prices are guide values for a
 * Swiss kitchen of middle standard, to be replaced by the offer; they scale
 * with the width, the front and the price level.
 */

import { CATALOG, FRONTS, PRICE_LEVEL, WORKTOPS, bandOf, hasPlinth, zRange, type Item, type Project, type Settings } from './model.js';
import { worktops } from './layout.js';

export const VAT = 0.081;
export const MOUNTING = 0.12;

export function priceOf(it: Item, s: Settings): number {
  const c = CATALOG[it.type];
  const level = PRICE_LEVEL[s.priceLevel];
  const front = FRONTS.find((f) => f.key === s.front) ?? FRONTS[0];
  const ref = c.widths[s.system][0];
  const widthFactor = c.band === 'frei' ? it.w / ref : 0.55 + 0.45 * (it.w / ref);
  const fronted = c.band !== 'wand' && !c.noPlinth && it.type !== 'tisch' && it.type !== 'trockenlift';
  const cabinet = c.price * widthFactor * (fronted ? front.price : 1) * level;
  return cabinet + (c.appliance ?? 0) * level;
}

export interface BomLine {
  pos: string;
  group: string;
  text: string;
  size: string;
  qty: number;
  unit: string;
  price: number;
  total: number;
  items: string[];
}

export interface Bom {
  lines: BomLine[];
  subtotal: number;
  mounting: number;
  vat: number;
  total: number;
  fronts: number;
  plinth: number;
  worktop: number;
}

export function bom(p: Project): Bom {
  const { items, settings: s } = p;
  const groups = new Map<string, { it: Item; ids: string[] }>();
  for (const it of items) {
    const [z0, z1] = zRange(it, s);
    const k = `${CATALOG[it.type].group}|${it.type}|${it.w}|${it.d}|${z1 - z0}|${it.label ?? ''}`;
    const g = groups.get(k);
    if (g) g.ids.push(it.id);
    else groups.set(k, { it, ids: [it.id] });
  }
  const order = ['Unterbau', 'Geräte', 'Waschen', 'Sanitär', 'Waschtisch', 'Hochbau', 'Möbel', 'Ablage', 'Oberbau', 'Clever', 'Schreiner', 'Frei'];
  const lines: BomLine[] = [];
  const sorted = [...groups.values()].sort((a, b) => order.indexOf(CATALOG[a.it.type].group) - order.indexOf(CATALOG[b.it.type].group) || a.it.type.localeCompare(b.it.type) || b.it.w - a.it.w);
  for (const { it, ids } of sorted) {
    const c = CATALOG[it.type];
    const [z0, z1] = zRange(it, s);
    const price = priceOf(it, s);
    lines.push({
      pos: '',
      group: c.group,
      text: it.label || c.label,
      size: `${it.w / 10} × ${it.d / 10} × ${Math.round(z1 - z0) / 10}`,
      qty: ids.length,
      unit: 'Stk',
      price,
      total: price * ids.length,
      items: ids,
    });
  }
  const top = WORKTOPS.find((w) => w.key === s.worktop) ?? WORKTOPS[0];
  const level = PRICE_LEVEL[s.priceLevel];
  const tops = worktops(p);
  const worktopLen = tops.reduce((a, t) => a + t.length, 0);
  for (const t of tops) {
    const lm = t.length / 1000;
    const price = top.price * level;
    lines.push({
      pos: '',
      group: 'Abdeckung',
      text: `Abdeckung ${top.label}, ${s.worktopThickness / 10} cm${t.cutouts.length ? `, ${t.cutouts.length} Ausschnitt${t.cutouts.length > 1 ? 'e' : ''}` : ''}`,
      size: `${(t.length / 10).toFixed(0)} × ${t.depth / 10}`,
      qty: Math.round(lm * 100) / 100,
      unit: 'm',
      price,
      total: price * lm + t.cutouts.length * 180 * level,
      items: t.items.map((i) => i.id),
    });
  }
  // Plinth: along the fronts of base and tall units.
  const plinth = items.filter((it) => hasPlinth(it)).reduce((a, it) => a + it.w, 0);
  if (plinth > 0) {
    const price = 85 * level;
    lines.push({ pos: '', group: 'Zubehör', text: `Sockel ${s.plinthHeight / 10} cm, zurückversetzt`, size: '', qty: Math.round(plinth / 10) / 100, unit: 'm', price, total: (price * plinth) / 1000, items: [] });
  }
  const sidePanels = p.pkg === 'bad' ? 0 : Math.max(0, countRunEnds(p));
  if (sidePanels) {
    const price = 160 * level;
    lines.push({ pos: '', group: 'Zubehör', text: 'Seitenwange an offenen Enden', size: '', qty: sidePanels, unit: 'Stk', price, total: price * sidePanels, items: [] });
  }
  let n = 0;
  let lastGroup = '';
  let g = 0;
  for (const l of lines) {
    if (l.group !== lastGroup) {
      g += 1;
      n = 0;
      lastGroup = l.group;
    }
    n += 1;
    l.pos = `${g}.${n}`;
  }
  const subtotal = lines.reduce((a, l) => a + l.total, 0);
  const mounting = subtotal * MOUNTING;
  const vat = (subtotal + mounting) * VAT;
  const fronts = items.reduce((a, it) => a + frontCount(it), 0);
  return { lines, subtotal, mounting, vat, total: subtotal + mounting + vat, fronts, plinth, worktop: worktopLen };
}

function frontCount(it: Item): number {
  switch (it.type) {
    case 'schubladen':
    case 'kochfeld':
      return 3;
    case 'unterschrank':
    case 'spuele':
    case 'oberschrank':
      return it.w >= 800 ? 2 : 1;
    case 'kuehlschrank':
    case 'hochschrank':
      return 2;
    case 'backofen_hoch':
      return 2;
    case 'insel':
      return Math.round(it.w / 550) * 2;
    case 'tisch':
    case 'regal':
    case 'passleiste':
    case 'waschmaschine':
    case 'tumbler':
    case 'wc':
    case 'dusche':
    case 'dusche_walkin':
    case 'badewanne':
    case 'vorwand':
    case 'handtuchradiator':
    case 'trockenlift':
      return 0;
    case 'waschtisch':
    case 'waschtisch_doppel':
      return (CATALOG[it.type].basins ?? 1) * 2;
    default:
      return 1;
  }
}

/** Open ends of runs: a base or tall unit with nothing beside it on one side and no wall there. */
function countRunEnds(p: Project): number {
  const tops = worktops(p);
  let n = 0;
  for (const t of tops) {
    for (const end of [0, t.length]) {
      const u = { x: Math.cos((t.rot * Math.PI) / 180), y: Math.sin((t.rot * Math.PI) / 180) };
      const q = { x: t.p.x + u.x * (end === 0 ? -30 : end + 30), y: t.p.y + u.y * (end === 0 ? -30 : end + 30) };
      const inWall = !p.room.pts.length || !inside(q, p.room.pts);
      const nextToTall = p.items.some((it) => bandOf(it) === 'hoch' && near(it, q));
      if (!inWall && !nextToTall) n += 1;
    }
  }
  return n;
}

function inside(q: { x: number; y: number }, pts: Array<{ x: number; y: number }>) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if (a.y > q.y !== b.y > q.y && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

function near(it: Item, q: { x: number; y: number }) {
  const u = { x: Math.cos((it.rot * Math.PI) / 180), y: Math.sin((it.rot * Math.PI) / 180) };
  const n = { x: -u.y, y: u.x };
  const s = (q.x - it.x) * u.x + (q.y - it.y) * u.y;
  const t = (q.x - it.x) * n.x + (q.y - it.y) * n.y;
  return s > -1 && s < it.w + 1 && t > -1 && t < it.d + 1;
}

export const chf = (v: number) => `CHF ${Math.round(v / 5) * 5 >= 1000 ? (Math.round(v / 5) * 5).toLocaleString('de-CH') : Math.round(v / 5) * 5}`;

export function bomCsv(b: Bom): string {
  const rows = [['Pos', 'Gruppe', 'Bezeichnung', 'Masse B×T×H cm', 'Menge', 'Einheit', 'Preis CHF', 'Total CHF']];
  for (const l of b.lines) rows.push([l.pos, l.group, l.text, l.size, String(l.qty), l.unit, l.price.toFixed(2), l.total.toFixed(2)]);
  rows.push(['', '', 'Zwischentotal', '', '', '', '', b.subtotal.toFixed(2)]);
  rows.push(['', '', `Montage ${MOUNTING * 100} %`, '', '', '', '', b.mounting.toFixed(2)]);
  rows.push(['', '', `MWST ${(VAT * 100).toFixed(1)} %`, '', '', '', '', b.vat.toFixed(2)]);
  rows.push(['', '', 'Total', '', '', '', '', b.total.toFixed(2)]);
  return rows.map((r) => r.map((c) => (/[;"\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(';')).join('\r\n');
}
