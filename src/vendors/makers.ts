/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Makers of fronts for IKEA carcasses. None of them publishes a price per
 * front size, so what can be said is what each one offers, where it ships, how
 * it prices, and, where a price per kind of part is shown, a lower bound for a
 * plan's front list. Read from the makers' pages on 2026-11-30.
 */

import type { FrontList, PieceKind } from './fronts.js';

export interface Maker {
  id: string;
  name: string;
  url: string;
  /** Where to start for METOD fronts. */
  metodUrl?: string;
  base: string;
  systems: string[];
  offers: string;
  styles: string;
  ships: string;
  pricing: string;
  lead?: string;
  /** How to get an offer for a list. */
  order: string;
  /** EUR from-prices per kind of part, as shown in the shop (list price, not a sale). */
  from?: Partial<Record<PieceKind, number>>;
  minOrder?: number;
  /** Per-kitchen guide prices, EUR. */
  tiers?: string;
  /** The pages could not be read: nothing but the link. */
  unread?: boolean;
  /** Not fronts for IKEA carcasses, as far as its pages say. */
  ownSystem?: boolean;
}

export const MAKERS: Maker[] = [
  {
    id: 'studiofedde', name: 'Studio Fedde', url: 'https://studiofedde.com/de', metodUrl: 'https://studiofedde.com/de/collections/alle-metod-producten',
    base: 'Niederlande', systems: ['METOD', 'PAX', 'BESTÅ'],
    offers: 'Türen, Ecktüren, Klappen, Geschirrspüler-Türen, Schubladenfronten, Abdeckseiten, Sockel, Arbeitsplatten, Griffe',
    styles: 'No.1 bis No.5S, lackiert in eigenen Farben, Eiche und Nussbaum',
    ships: 'Schweiz im Shop wählbar (CHF)', pricing: 'Preis je Teil, Mass bei der Bestellung', lead: '6–12 Wochen',
    order: 'Mass online eingeben oder Plan senden («Schick uns deinen Plan»)',
    from: { tuer: 34.6, eckture: 104.95, gs: 185.8, klappe: 124.9, schublade: 22, seite: 18.85, sockel: 59.8 },
  },
  {
    id: 'noremax', name: 'Noremax', url: 'https://www.noremax.com/de/', metodUrl: 'https://www.noremax.com/de/productcategory/metod-kueche/',
    base: 'Norwegen (Showroom Oslo)', systems: ['METOD', 'FAKTUM', 'PAX', 'BESTÅ'],
    offers: 'Fronten, Seiten, Sockel, Griffe, Möbelfüsse, Holzschubladen, Spülen',
    styles: 'Classic, Elegance, Instyle, Frameline, Nordic, Linoleum, Soft Matte u. a.',
    ships: 'Schweiz nicht genannt', pricing: 'ab EUR 54 je Front (Classic), Mindestbestellung EUR 252 je Farbe; matt +10 %', lead: '5–8 Wochen',
    order: 'Grössen aus der METOD-Liste im Shop, andere Masse auf Anfrage',
    from: { tuer: 54, schublade: 54, klappe: 54, gs: 54, eckture: 54 }, minOrder: 252,
  },
  {
    id: 'superfront', name: 'Superfront', url: 'https://superfront.com/de_de', metodUrl: 'https://superfront.com/de_de/shop/kuechen/ikea-metod/fronten',
    base: 'Schweden', systems: ['METOD', 'FAKTUM', 'PAX', 'BESTÅ'],
    offers: 'Türen, Schubladenfronten, Seiten, Abdeckungen, Sockel, Griffe, Füsse, Wandregale',
    styles: 'Plain, Vertical, Harlequin, Geometric, Golden, Passepartout; lackiert in NCS-Farben, Holz',
    ships: 'EU und UK genannt, Schweiz nicht genannt', pricing: 'Formate und Preise im Shop je Design',
    order: 'Format je Teil im Shop wählen',
    tiers: 'Richtwerte je Küche: klein ab EUR 2’380 (lackiert) bis 4’250 (Shaker Holz), gross ab EUR 3’700 bis 6’590',
  },
  {
    id: 'neuvermoebelt', name: 'neuvermöbelt', url: 'https://www.neuvermoebelt.com/', metodUrl: 'https://www.neuvermoebelt.com/ikea-solution/kuechenfronten/',
    base: 'Wien, eigene Tischlerei', systems: ['METOD', 'FAKTUM', 'PAX', 'PLATSA'],
    offers: 'Fronten, Seiten, Blenden, Arbeitsplatten, Holzschubladen, Griffe; Sockel bis 16 cm',
    styles: 'Linoleum, Ultramatt, HPL, Furnier (Eiche, Nuss, Ahorn), Bambus, Birke Multiplex',
    ships: 'ganz Europa', pricing: 'Offerte, Antwort in 2–3 Werktagen',
    order: 'Elementliste ans Angebotsformular',
  },
  {
    id: 'reform', name: 'Reform', url: 'https://www.reformcph.com/de',
    base: '', systems: [],
    offers: 'ganze Küchen und Stauraum mit eigenem Korpus, Arbeitsplatten',
    styles: 'Kollektionen von Architekten: Column, Reflect, Plain, Profile',
    ships: 'nicht genannt', pricing: 'Offerte; Richtwerte je Küche',
    order: 'Planungstool OUTLINE und Preisanfrage',
    tiers: 'Richtwerte je Küche mit Korpus und Abdeckung: klein EUR 8’000–15’000, mittel 17’000–35’000',
    ownSystem: true,
  },
  {
    id: 'koak', name: 'Koak Design', url: 'https://www.koakdesign.com/',
    base: '', systems: [], offers: '', styles: '', ships: '', pricing: '', order: 'auf der Seite',
    unread: true,
  },
];

/** The lower bound of a list at a maker's from-prices, EUR, or null when it shows none. */
export function fromTotal(m: Maker, list: FrontList): { amount: number; parts: number; missing: PieceKind[] } | null {
  if (!m.from) return null;
  let amount = 0;
  let parts = 0;
  const missing = new Set<PieceKind>();
  for (const x of list.pieces) {
    const price = m.from[x.kind];
    if (price === undefined) {
      missing.add(x.kind);
      continue;
    }
    amount += price * x.qty;
    parts += x.qty;
  }
  if (m.minOrder) amount = Math.max(amount, m.minOrder);
  return { amount, parts, missing: [...missing] };
}
