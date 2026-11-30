/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Comparing a plan with what a supplier sells: its system sizes, which of the
 * planned elements it has, what would have to change, and a link to its shop.
 *
 * Suppliers have no open interface, so a catalogue here is a small table of
 * system sizes taken from the supplier's own pages (with the date), not live
 * data. Prices and availability stay in the shop: the link opens it.
 */

import type { PackageId, Project } from '../model.js';

export interface Offer {
  /** Product line, e.g. METOD or Twin Collection. */
  line: string;
  name: string;
  article?: string;
  /** Outer size, mm. */
  w: number;
  d: number;
  h: number;
  /** As shown on the supplier's page on `asOf`; it changes, the shop is binding. */
  price?: { amount: number; currency: 'EUR' | 'CHF' };
  url: string;
}

export type MatchStatus = 'passt' | 'anpassen' | 'fehlt';

export interface MatchRow {
  /** The planned elements this row is about. */
  ids: string[];
  /** What is planned, in words. */
  planned: string;
  status: MatchStatus;
  offer?: Offer;
  /** Other products that would fit too. */
  alternatives?: Offer[];
  /** What differs, or why there is nothing. */
  notes: string[];
}

export interface VendorResult {
  rows: MatchRow[];
  /** System-wide differences: heights, plinth, runs. */
  system: string[];
  /** Planned things this supplier does not sell at all (sanitary ware, appliances …). */
  elsewhere: string[];
}

export interface Vendor {
  id: string;
  name: string;
  site: string;
  /** Room packages it has something for. */
  scope: PackageId[];
  /** One line on what it is good for. */
  about: string;
  /** Where the sizes come from and when they were read. */
  source: string;
  asOf: string;
  match(project: Project): VendorResult;
  /** The room re-planned to this supplier's sizes, as a variant. */
  adapt?(project: Project): { project: Project; changes: string[] };
}
