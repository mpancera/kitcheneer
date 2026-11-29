/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * IKEA: the METOD kitchen system (also for utility rooms) and GODMORGON in the
 * bathroom. Sizes from IKEA's product pages and the GODMORGON buying guide,
 * only those seen there; anything else is left to the shop.
 */

import { bandOf, CATALOG, type Item, type ItemType, type Project } from '../model.js';
import { fillGaps, worktops } from '../layout.js';
import type { MatchRow, Offer, Vendor, VendorResult } from './types.js';
import { cmOf, compose, largestBelow, nearest, rewidth, size } from './util.js';

const SHOP = 'https://www.ikea.com/ch/de/search/?q=';
const search = (q: string) => SHOP + encodeURIComponent(q);

/** METOD, sizes as on ikea.com (2026-11). Base carcass 80 high on 8 cm legs. */
export const METOD = {
  base: { widths: [200, 300, 400, 600, 800], depths: [600, 370], h: 800 },
  wall: { widths: [400, 600, 800], depth: 370, heights: [400, 600, 800] },
  tall: { widths: [400, 600], depth: 600, heights: [2000, 2200] },
  legs: 80,
  /** White base frames, 60 deep: article numbers by width. */
  frames: { 200: '302.125.62', 300: '504.171.95', 400: '802.134.32', 600: '502.056.26', 800: '102.056.33' } as Record<number, string>,
};

/** GODMORGON, from the buying guide (IKEA, 2020). */
export const GODMORGON = {
  washstand: { widths: [400, 600, 800, 1000], d: 470, h: 580 },
  high: { w: 400, d: 320, h: 1920 },
  mirror: { widths: [400, 600, 800, 1000], d: 140, h: 960 },
};

type Kind = 'base' | 'wall' | 'tall' | 'washstand' | 'mirror' | 'high' | 'double';
const MAP: Partial<Record<ItemType, { kind: Kind; name: string; note?: string }>> = {
  unterschrank: { kind: 'base', name: 'Unterschrank' },
  schubladen: { kind: 'base', name: 'Unterschrank mit Schubladen (MAXIMERA)' },
  spuele: { kind: 'base', name: 'Unterschrank für Spüle' },
  kochfeld: { kind: 'base', name: 'Unterschrank für Kochfeld' },
  backofen: { kind: 'base', name: 'Unterschrank für Einbaubackofen' },
  geschirrspueler: { kind: 'base', name: 'Front für integrierten Geschirrspüler' },
  waeschesammler: { kind: 'base', name: 'Unterschrank', note: 'Wäschekörbe als Innenausstattung dazu' },
  ausguss: { kind: 'base', name: 'Unterschrank für Spüle', note: 'Tiefes Ausgussbecken nicht im METOD-Programm' },
  eckschrank: { kind: 'base', name: 'Eckunterschrank', note: 'Eckmasse im Shop prüfen' },
  insel: { kind: 'base', name: 'Insel aus Unterschränken' },
  oberschrank: { kind: 'wall', name: 'Oberschrank' },
  liftober: { kind: 'wall', name: 'Oberschrank mit Klappe', note: 'Lift-Beschlag im Shop prüfen' },
  klappober: { kind: 'wall', name: 'Oberschrank mit Klappe' },
  hochschrank: { kind: 'tall', name: 'Hochschrank' },
  backofen_hoch: { kind: 'tall', name: 'Hochschrank für Einbaugeräte' },
  kuehlschrank: { kind: 'tall', name: 'Hochschrank für Kühlschrank' },
  geraeteschrank: { kind: 'tall', name: 'Hochschrank', note: 'Einschwenktüren gibt es bei METOD nicht' },
  putzschrank: { kind: 'tall', name: 'Hochschrank', note: 'als Putzschrank einrichten' },
  waschtisch: { kind: 'washstand', name: 'GODMORGON Waschbeckenschrank' },
  waschtisch_doppel: { kind: 'double', name: 'GODMORGON Waschbeckenschränke' },
  spiegelschrank: { kind: 'mirror', name: 'GODMORGON Spiegelschrank' },
  bad_hoch: { kind: 'high', name: 'GODMORGON Hochschrank' },
};

const ELSEWHERE: Partial<Record<ItemType, string>> = {
  waschmaschine: 'Geräte', tumbler: 'Geräte', dampfabzug: 'Geräte', kochfeld_unsichtbar: 'Geräte', kochfeld_abzug: 'Geräte',
  wc: 'Sanitär', dusche: 'Sanitär', dusche_walkin: 'Sanitär', badewanne: 'Sanitär', vorwand: 'Sanitär', handtuchradiator: 'Heizung',
  sonder_unter: 'Schreinerarbeit', sonder_hoch: 'Schreinerarbeit', sonder_ober: 'Schreinerarbeit', sonder_regal: 'Schreinerarbeit', blende: 'Schreinerarbeit', passleiste: 'Schreinerarbeit',
  waschturm: 'Waschturm (siehe Waschturm.de)', trockenlift: 'Deckentrockner', buegelstation: 'Bügelschrank', eckvorrat: 'Eck-Vorratsschrank', gs_hoch: 'Geschirrspüler hoch',
  aufsatzschrank: 'Aufsatzschrank', sitzbank: 'Sitzbank', regal: 'Regal', tisch: 'Tisch', bad_unter: 'Badunterschrank',
};

function heightOf(it: Item, p: Project): number {
  const s = p.settings;
  const c = CATALOG[it.type];
  if (it.h !== undefined) return it.h;
  if (c.band === 'ober') return c.height ?? s.upperHeight;
  if (c.band === 'hoch') return s.tallHeight - s.plinthHeight;
  return s.worktopHeight - s.worktopThickness - s.plinthHeight;
}

function rowFor(it: Item, p: Project): MatchRow | null {
  const m = MAP[it.type];
  if (!m) return null;
  const planned = `${it.label ?? CATALOG[it.type].label} ${size(it.w, it.d, heightOf(it, p))}`;
  const notes: string[] = m.note ? [m.note] : [];
  const offer = (w: number, d: number, h: number, name = m.name, article?: string): Offer => {
    const line = m.kind === 'washstand' || m.kind === 'mirror' || m.kind === 'high' || m.kind === 'double' ? 'GODMORGON' : 'METOD';
    const full = name.startsWith(line) ? name : `${line} ${name}`;
    return { line, name: full, w, d, h, article, url: search(article ? article.replace(/\./g, '') : `${full.replace(/ \(.*\)/, '')} ${cmOf(w)}x${cmOf(d)}`) };
  };
  const widthRow = (widths: number[], d: number, h: number, article?: (w: number) => string | undefined): MatchRow => {
    if (widths.includes(it.w)) {
      if (Math.abs(it.d - d) > 15) notes.push(`Tiefe ${cmOf(d)} statt ${cmOf(it.d)} cm`);
      return { ids: [it.id], planned, status: notes.length && Math.abs(it.d - d) > 15 ? 'anpassen' : 'passt', offer: offer(it.w, d, h, m.name, article?.(it.w)), notes };
    }
    const sorted = [...widths].sort((a, b) => a - b);
    const below = [...sorted].reverse().find((w) => w < it.w);
    const above = sorted.find((w) => w > it.w);
    const best = nearest(it.w, widths);
    const ways: string[] = [];
    if (above !== undefined && above - it.w <= 100) ways.push(`${cmOf(above)} cm (${cmOf(above - it.w)} cm breiter)`);
    if (below !== undefined) ways.push(`${cmOf(below)} cm mit ${cmOf(it.w - below)} cm Passstück`);
    const parts = compose(it.w, widths);
    if (parts.parts.length > 1 && below !== undefined && parts.rest < it.w - below) ways.push(`${parts.parts.map(cmOf).join(' + ')} cm${parts.rest ? ` mit ${cmOf(parts.rest)} cm Passstück` : ''}`);
    notes.unshift(`${cmOf(it.w)} cm gibt es nicht: ${ways.join(' oder ') || `nächste Breite ${cmOf(best)} cm`}`);
    const alt = [above, below].find((w) => w !== undefined && w !== best && Math.abs(w - it.w) <= 150);
    return { ids: [it.id], planned, status: 'anpassen', offer: offer(best, d, h, m.name, article?.(best)), alternatives: alt !== undefined ? [offer(alt, d, h, m.name, article?.(alt))] : undefined, notes };
  };
  switch (m.kind) {
    case 'base': {
      if (it.type === 'eckschrank') return { ids: [it.id], planned, status: 'anpassen', offer: offer(it.w, 600, METOD.base.h), notes };
      if (it.type === 'insel') {
        const c = compose(it.w, METOD.base.widths);
        return { ids: [it.id], planned, status: c.rest ? 'anpassen' : 'passt', offer: offer(it.w, 600, METOD.base.h), notes: [`aus ${c.parts.map(cmOf).join(' + ')} cm${c.rest ? `, ${cmOf(c.rest)} cm Passstück` : ''}, beidseitig oder mit Rückwand`] };
      }
      if (it.type === 'geschirrspueler') return widthRow([600], 600, METOD.base.h);
      const d = it.d < 450 ? 370 : 600;
      return widthRow(METOD.base.widths, d, METOD.base.h, (w) => (d === 600 && it.type === 'unterschrank' ? METOD.frames[w] : undefined));
    }
    case 'wall': {
      const h = nearest(it.h ?? p.settings.upperHeight, METOD.wall.heights);
      const r = widthRow(METOD.wall.widths, METOD.wall.depth, h);
      if (Math.abs(h - (it.h ?? p.settings.upperHeight)) > 15) {
        r.notes.push(`Höhe ${cmOf(h)} statt ${cmOf(it.h ?? p.settings.upperHeight)} cm`);
        r.status = 'anpassen';
      }
      return r;
    }
    case 'tall': {
      const top = it.h ?? p.settings.tallHeight;
      const h = nearest(top - METOD.legs, METOD.tall.heights);
      const r = widthRow(METOD.tall.widths, METOD.tall.depth, h);
      if (Math.abs(h + METOD.legs - top) > 30) {
        r.notes.push(`Oberkante ${cmOf(h + METOD.legs)} statt ${cmOf(top)} cm`);
        r.status = 'anpassen';
      }
      return r;
    }
    case 'washstand':
      return widthRow(GODMORGON.washstand.widths, GODMORGON.washstand.d, GODMORGON.washstand.h);
    case 'mirror':
      return widthRow(GODMORGON.mirror.widths, GODMORGON.mirror.d, GODMORGON.mirror.h);
    case 'high': {
      const g = GODMORGON.high;
      const ok = Math.abs(it.w - g.w) < 5;
      return { ids: [it.id], planned, status: ok ? 'passt' : 'anpassen', offer: offer(g.w, g.d, g.h), notes: ok ? [] : [`nur ${cmOf(g.w)} cm breit, ${cmOf(g.d)} tief, ${cmOf(g.h)} hoch`] };
    }
    case 'double': {
      const ws = GODMORGON.washstand.widths;
      const pair = ws.flatMap((a) => ws.map((b) => [a, b])).find(([a, b]) => a === b && a + b === it.w) ?? ws.flatMap((a) => ws.map((b) => [a, b])).find(([a, b]) => a + b === it.w);
      if (pair) return { ids: [it.id], planned, status: 'passt', offer: offer(pair[0], GODMORGON.washstand.d, GODMORGON.washstand.h, `${m.name} 2 Stück`), notes: [`${cmOf(pair[0])} + ${cmOf(pair[1])} cm nebeneinander, je ein Becken`] };
      const c = compose(it.w, ws);
      return { ids: [it.id], planned, status: 'anpassen', offer: offer(c.parts[0] ?? 600, GODMORGON.washstand.d, GODMORGON.washstand.h), notes: [`zwei Schränke ergeben ${cmOf(it.w)} cm nicht: ${c.parts.map(cmOf).join(' + ')} cm und ${cmOf(c.rest)} cm Passstück`] };
    }
  }
}

function match(p: Project): VendorResult {
  const s = p.settings;
  const rows = p.items.map((it) => rowFor(it, p)).filter((r): r is MatchRow => r !== null);
  const groups = new Map<string, Set<string>>();
  for (const it of p.items) {
    const g = ELSEWHERE[it.type];
    if (g) groups.set(g, (groups.get(g) ?? new Set()).add(CATALOG[it.type].label));
  }
  const elsewhere = [...groups].map(([g, set]) => `${g}: ${[...set].join(', ')}`);
  const system: string[] = [];
  const metodUsed = p.items.some((it) => MAP[it.type] && ['base', 'wall', 'tall'].includes(MAP[it.type]!.kind));
  if (metodUsed) {
    if (s.system === 'SMS') system.push('Geplant im Schweizer Masssystem SMS (55 cm). METOD ist ein 60er-System: 55er Elemente gibt es nicht, die Zeilen ändern sich.');
    const top = METOD.base.h + METOD.legs + s.worktopThickness;
    if (Math.abs(top - s.worktopHeight) > 10) system.push(`Arbeitshöhe mit METOD ${cmOf(top)} cm (80 cm Korpus, 8 cm Beine, ${cmOf(s.worktopThickness)} cm Abdeckung), geplant ${cmOf(s.worktopHeight)} cm.`);
    if (s.plinthHeight !== METOD.legs) system.push(`Sockel 8 cm (METOD-Beine) statt ${cmOf(s.plinthHeight)} cm.`);
    if (p.items.some((it) => bandOf(it) === 'ober') && Math.abs(s.upperDepth - METOD.wall.depth) > 10) system.push(`Oberschränke ${cmOf(METOD.wall.depth)} cm tief statt ${cmOf(s.upperDepth)} cm.`);
    for (const t of worktops(p)) {
      const metod = t.items.filter((it) => MAP[it.type]?.kind === 'base');
      if (metod.length < 2) continue;
      const c = compose(t.length, METOD.base.widths);
      system.push(`Zeile ${(t.length / 1000).toFixed(2)} m: ${c.rest ? `geht in METOD-Breiten bis auf ${cmOf(c.rest)} cm auf, dafür ein Passstück` : 'geht in METOD-Breiten ohne Rest auf'}.`);
    }
  }
  if (rows.some((r) => r.offer?.line === 'GODMORGON')) system.push(`GODMORGON-Waschbeckenschränke sind ${cmOf(GODMORGON.washstand.d)} cm tief und ${cmOf(GODMORGON.washstand.h)} cm hoch, wandhängend.`);
  return { rows, system, elsewhere };
}

function adapt(p: Project): { project: Project; changes: string[] } {
  const s = p.settings;
  const changes: string[] = [];
  const options = new Map<string, number[]>();
  const patch = new Map<string, Partial<Item>>();
  for (const it of p.items) {
    const m = MAP[it.type];
    if (!m || it.type === 'eckschrank' || it.type === 'insel' || it.type === 'bad_hoch' || it.type === 'waschtisch_doppel') continue;
    options.set(it.id, m.kind === 'base' ? (it.type === 'geschirrspueler' ? [600] : METOD.base.widths) : m.kind === 'wall' ? METOD.wall.widths : m.kind === 'tall' ? METOD.tall.widths : m.kind === 'washstand' ? GODMORGON.washstand.widths : GODMORGON.mirror.widths);
    if (m.kind === 'wall' && it.d !== METOD.wall.depth) patch.set(it.id, { d: METOD.wall.depth });
    if (m.kind === 'washstand') patch.set(it.id, { d: GODMORGON.washstand.d });
    if (m.kind === 'mirror') patch.set(it.id, { d: GODMORGON.mirror.d });
  }
  const bad = p.pkg === 'bad';
  const settings = bad
    ? s
    : {
        ...s,
        system: 'EURO' as const,
        plinthHeight: METOD.legs,
        worktopHeight: METOD.base.h + METOD.legs + s.worktopThickness,
        upperDepth: METOD.wall.depth,
        upperHeight: nearest(s.upperHeight, METOD.wall.heights),
        tallHeight: nearest(s.tallHeight - METOD.legs, METOD.tall.heights) + METOD.legs,
      };
  if (!bad) {
    if (settings.worktopHeight !== s.worktopHeight) changes.push(`Arbeitshöhe ${cmOf(s.worktopHeight)} → ${cmOf(settings.worktopHeight)} cm`);
    if (settings.plinthHeight !== s.plinthHeight) changes.push(`Sockel ${cmOf(s.plinthHeight)} → 8 cm`);
    if (settings.upperHeight !== s.upperHeight) changes.push(`Oberschränke ${cmOf(s.upperHeight)} → ${cmOf(settings.upperHeight)} cm hoch`);
    if (settings.tallHeight !== s.tallHeight) changes.push(`Hochschränke bis ${cmOf(settings.tallHeight)} cm`);
  }
  let items = rewidth({ ...p, settings }, options).map((it) => ({ ...it, ...patch.get(it.id) }));
  for (const it of items) {
    const was = p.items.find((o) => o.id === it.id)!;
    if (was.w !== it.w) changes.unshift(`${CATALOG[it.type].label} ${cmOf(was.w)} → ${cmOf(it.w)} cm`);
  }
  // What the narrower cabinets leave open: a filler, which IKEA calls a cover panel.
  const fills = fillGaps({ ...p, settings, items }).filter((f) => f.w >= 20);
  if (fills.length) changes.push(`${fills.length} Passstücke für die Reste`);
  items = [...items, ...fills];
  return { project: { ...p, settings, items, name: `${p.name} · IKEA` }, changes };
}

export const ikea: Vendor = {
  id: 'ikea',
  name: 'IKEA',
  site: 'https://www.ikea.com/ch/de/',
  scope: ['kueche', 'hauswirtschaft', 'bad'],
  about: 'METOD für Küche und Hauswirtschaft, GODMORGON im Bad: 60er-Raster, Korpus auf Beinen, Fronten frei wählbar.',
  source: 'Systemmasse von ikea.com (METOD-Korpusse) und aus dem GODMORGON-Kaufberater',
  asOf: '2026-11-29',
  match,
  adapt,
};

