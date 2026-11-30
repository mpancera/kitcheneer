/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Waschturm.de: cabinets that raise washing machine and dryer, stacked or
 * side by side, up to a whole wall. Outer sizes and prices from the shop's
 * category page (white), niche and depth from its product pages.
 */

import { CATALOG, corners, polysOverlap, type Item, type Project } from '../model.js';
import { openSpans } from '../packages/runs.js';
import { touching } from '../checks.js';
import type { MatchRow, Offer, Vendor, VendorResult } from './types.js';
import { cmOf, wallAt } from './util.js';

const SHOP = 'https://waschturm.de/de_DE/waschmaschinenschraenke/weiss/';
/** Depth of the cabinets and the niche each machine gets, from the Twin and Schrankwand pages. */
const DEPTH = 650;
const NICHE = { w: 620, h: 860, d: 650 };

type Kind = 'einzeln' | 'uebereinander' | 'nebeneinander' | 'wand';
interface Line { line: string; name: string; kind: Kind; w: number; h: number; eur: number }

/** White, as listed on 2026-11-29 (sale prices; the shop is binding). */
export const LINES: Line[] = [
  ...([[1, 1460, 351.2], [2, 1680, 446.4], [3, 1940, 470.4], [4, 2070, 486.4], [5, 2330, 518.4], [6, 2550, 566.4]] as const).map(([n, h, eur]) => ({ line: 'Original', name: `Original 2.${n}`, kind: 'einzeln' as Kind, w: 670, h, eur })),
  ...([[0, 670, 1850, 255.2], [1, 1120, 2070, 597.6], [2, 1270, 2070, 602.4], [3, 1120, 2330, 716.8], [4, 1270, 2330, 729.6]] as const).map(([n, w, h, eur]) => ({ line: 'Slimline', name: `Slimline 3.${n}`, kind: 'uebereinander' as Kind, w, h, eur })),
  ...([[1, 1460, 702.4], [2, 2070, 972.8], [3, 2330, 1036.8], [4, 2550, 1132.8]] as const).map(([n, h, eur]) => ({ line: 'Twin Collection', name: `Twin 4.${n}`, kind: 'nebeneinander' as Kind, w: 1340, h, eur })),
  ...([[1, 1940, 2070, 1224.8], [2, 2680, 2070, 2248], [3, 3140, 2330, 2102.4], [4, 2680, 2330, 2376], [5, 2240, 2330, 1721.6], [6, 2540, 2330, 1747.2], [7, 2540, 2070, 1476.8], [8, 2240, 2070, 1467.2], [9, 2910, 2070, 2104.8], [10, 1940, 2550, 1504], [11, 2540, 2550, 1875.2]] as const).map(([n, w, h, eur]) => ({ line: 'Schrankwand', name: `Schrankwand 1.${n}`, kind: 'wand' as Kind, w, h, eur })),
];

const offerOf = (l: Line): Offer => ({ line: l.line, name: l.name, w: l.w, d: DEPTH, h: l.h, price: { amount: l.eur, currency: 'EUR' }, url: SHOP });
const KIND_TEXT: Record<Kind, string> = { einzeln: 'eine Maschine erhöht', uebereinander: 'Trockner auf der Waschmaschine', nebeneinander: 'Waschmaschine und Trockner nebeneinander, erhöht', wand: 'ganze Schrankwand mit Maschinen' };

/** Free length along the wall around the given elements, as if they were gone. */
function room(p: Project, its: Item[]): { length: number; loose: number; wall: number } | null {
  const at = its.map((it) => wallAt(p, it));
  if (at.some((a) => !a) || new Set(at.map((a) => a!.wall)).size !== 1) return null;
  const wall = at[0]!.wall;
  const s0 = Math.min(...at.map((a) => a!.s0));
  const s1 = Math.max(...at.map((a) => a!.s1));
  const others = p.items.filter((o) => !its.includes(o));
  const around = (list: Item[]) => {
    const sp = openSpans(p, list, wall, 'hoch').find((x) => x.s0 <= s0 + 1 && x.s1 >= s1 - 1);
    return sp ? sp.s1 - sp.s0 : s1 - s0;
  };
  // Loose: base and wall units beside the machines can make room; tall ones and other walls stay.
  return { length: around(others), loose: around(others.filter((o) => CATALOG[o.type].band === 'hoch' || CATALOG[o.type].band === 'wand')), wall };
}

function pick(kind: Kind, p: Project, r: { length: number; loose: number } | null, notes: string[]): { best?: Line; alts: Line[] } {
  const free = r ? r.loose : null;
  const ceiling = p.room.height;
  const all = LINES.filter((l) => l.kind === kind);
  const fit = all.filter((l) => l.h <= ceiling && (free === null || l.w <= free + 0.5));
  if (!fit.length) {
    const tooHigh = all.every((l) => l.h > ceiling);
    notes.push(tooHigh ? `Raumhöhe ${cmOf(ceiling)} cm reicht für keine Variante.` : `Braucht ${cmOf(Math.min(...all.map((l) => l.w)))} cm Wandlänge, frei sind ${cmOf(free ?? 0)} cm.`);
    return { alts: [] };
  }
  // The tallest that fits: most storage over the machines.
  const sorted = [...fit].sort((a, b) => b.h - a.h || a.w - b.w);
  if (r && sorted[0].w > r.length + 0.5) notes.push(`braucht ${cmOf(sorted[0].w - r.length)} cm von den Schränken daneben`);
  return { best: sorted[0], alts: sorted.slice(1, 3) };
}

function machineNotes(its: Item[]): string[] {
  const big = its.filter((it) => it.w > NICHE.w || it.d > NICHE.d);
  const n = [`Nische je Maschine ${cmOf(NICHE.w)} × ${cmOf(NICHE.d)} × ${cmOf(NICHE.h)} cm (B × T × H)`];
  if (big.length) n.push(`${big.map((i) => CATALOG[i.type].label).join(', ')} grösser als die Nische`);
  return n;
}

function match(p: Project): VendorResult {
  const rows: MatchRow[] = [];
  const system: string[] = [];
  const used = new Set<string>();
  const label = (it: Item) => it.label ?? CATALOG[it.type].label;

  // A planned tower: machines stacked.
  for (const t of p.items.filter((i) => i.type === 'waschturm')) {
    used.add(t.id);
    const r = room(p, [t]);
    const notes: string[] = [];
    const { best, alts } = pick('uebereinander', p, r, notes);
    const slim = LINES.find((l) => l.name === 'Slimline 3.0')!;
    if (best && best.w > t.w + 0.5) notes.push(`${cmOf(best.w)} cm breit statt ${cmOf(t.w)} cm`);
    if (best && best !== slim) notes.push(`mit Seitenschrank; schmal als Slimline 3.0, ${cmOf(slim.w)} × ${cmOf(slim.h)} cm`);
    rows.push({ ids: [t.id], planned: `${label(t)}, ${KIND_TEXT.uebereinander}`, status: best ? (notes.length ? 'anpassen' : 'passt') : 'fehlt', offer: best && offerOf(best), alternatives: alts.map(offerOf), notes: [...notes, ...machineNotes([t])] });
  }

  // Washer and dryer side by side.
  const wms = p.items.filter((i) => i.type === 'waschmaschine');
  for (const wm of wms) {
    const tu = p.items.find((i) => i.type === 'tumbler' && !used.has(i.id) && touching(i, wm));
    if (tu) {
      used.add(wm.id).add(tu.id);
      const r = room(p, [wm, tu]);
      const notes: string[] = [];
      const { best, alts } = pick('nebeneinander', p, r, notes);
      if (best) {
        const need = best.w - (wm.w + tu.w);
        if (need > 0) notes.unshift(`${cmOf(best.w)} cm breit, ${cmOf(need)} cm mehr als die beiden Maschinen`);
        notes.push('Maschinen rund 60 cm erhöht: Laden ohne Bücken, dafür keine Abdeckung darüber zum Falten');
      }
      const slim = LINES.find((l) => l.name === 'Slimline 3.0')!;
      notes.push(`Übereinander als Slimline 3.0 braucht es nur ${cmOf(slim.w)} cm Wand`);
      const upper = p.items.some((o) => CATALOG[o.type].band === 'ober' && o.type !== 'trockenlift' && [wm, tu].some((m) => polysOverlap(corners(o), corners(m), 1)));
      if (upper) notes.push('ersetzt die Oberschränke über den Maschinen');
      rows.push({ ids: [wm.id, tu.id], planned: `${label(wm)} und ${label(tu)} nebeneinander`, status: best ? 'anpassen' : 'fehlt', offer: best && offerOf(best), alternatives: [...alts.map(offerOf), offerOf(slim)], notes: [...notes, ...machineNotes([wm, tu])] });
    }
  }

  // A machine on its own: raise it.
  for (const m of p.items.filter((i) => (i.type === 'waschmaschine' || i.type === 'tumbler') && !used.has(i.id))) {
    const r = room(p, [m]);
    const notes: string[] = [];
    const { best, alts } = pick('einzeln', p, r, notes);
    if (best) notes.push('die Maschine steht erhöht, mit Schrank darüber');
    rows.push({ ids: [m.id], planned: `${label(m)} unter der Abdeckung`, status: best ? 'anpassen' : 'fehlt', offer: best && offerOf(best), alternatives: alts.map(offerOf), notes: [...notes, ...machineNotes([m])] });
  }

  // A whole wall, if one is long enough.
  if (rows.length && p.room.pts.length) {
    const walls = [...Array(p.room.pts.length).keys()].filter((i) => !p.room.open?.includes(i));
    let longest = 0;
    for (const w of walls) for (const sp of openSpans(p, [], w, 'hoch')) longest = Math.max(longest, sp.s1 - sp.s0);
    const fits = LINES.filter((l) => l.kind === 'wand' && l.w <= longest && l.h <= p.room.height).sort((a, b) => b.w - a.w);
    if (fits.length) system.push(`Für die längste freie Wand (${cmOf(longest)} cm) gibt es Schrankwände von ${cmOf(Math.min(...fits.map((f) => f.w)))} bis ${cmOf(fits[0].w)} cm, ab EUR ${Math.min(...fits.map((f) => f.eur)).toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`);
  }
  if (rows.length) system.push(`Alle Schränke ${cmOf(DEPTH)} cm tief, 5 Jahre Garantie, Lieferung laut Shop in 10 Werktagen; Lieferung in die Schweiz im Shop klären.`);
  const other = [...new Set(p.items.filter((i) => !used.has(i.id) && !['waschmaschine', 'tumbler'].includes(i.type)).map((i) => CATALOG[i.type].label))];
  return { rows, system, elsewhere: rows.length && other.length ? [`Übrige Einrichtung: ${other.join(', ')}`] : [] };
}

function adapt(p: Project): { project: Project; changes: string[] } {
  const slim = LINES.find((l) => l.name === 'Slimline 3.0')!;
  const changes: string[] = [];
  const items = p.items.map((it) => {
    if (it.type !== 'waschturm') return it;
    changes.push(`Waschturm auf ${slim.name}: ${cmOf(slim.w)} × ${cmOf(DEPTH)} × ${cmOf(slim.h)} cm`);
    return { ...it, w: slim.w, d: DEPTH, h: slim.h, label: `Waschturm.de ${slim.name}` };
  });
  return { project: { ...p, items, name: `${p.name} · Waschturm.de` }, changes };
}

export const waschturm: Vendor = {
  id: 'waschturm',
  name: 'Waschturm.de',
  site: SHOP,
  scope: ['hauswirtschaft', 'bad'],
  about: 'Schränke, die Waschmaschine und Trockner erhöhen: übereinander, nebeneinander oder als ganze Schrankwand.',
  source: 'Aussenmasse und Preise (weiss) aus der Kategorieseite, Nische und Tiefe aus den Produktseiten',
  asOf: '2026-11-29',
  match,
  adapt,
};
