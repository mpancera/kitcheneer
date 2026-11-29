/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The kitchen: the planner's first package. */

import { defaultSettings } from '../model.js';
import { FORMS, propose, type Form } from '../layout.js';
import { kitchenRules } from '../checks.js';
import type { RoomPackage } from './types.js';

const ICON: Record<Form, string> = {
  zeile: 'M2 3h18v4H2z',
  zweizeilig: 'M2 2h18v4H2zM2 12h18v4H2z',
  l: 'M2 2h18v4H6v10H2z',
  u: 'M2 2h18v14h-4V6H6v10H2z',
  insel: 'M2 2h18v4H6v10H2zM10 10h8v4h-8z',
};

export const kueche: RoomPackage = {
  id: 'kueche',
  label: 'Küche',
  roomName: 'Küche',
  intro: 'Zeilen, Ecken und Inseln in SMS 55 oder EURO 60, mit Arbeitsdreieck',
  library: [
    { label: 'Unterbau', types: ['unterschrank', 'schubladen', 'eckschrank', 'passleiste'] },
    { label: 'Geräte', types: ['spuele', 'kochfeld', 'backofen', 'geschirrspueler', 'kuehlschrank', 'backofen_hoch', 'dampfabzug'] },
    { label: 'Hochbau', types: ['hochschrank'] },
    { label: 'Oberbau', types: ['oberschrank', 'regal'] },
    { label: 'Clevere Lösungen', types: ['eckvorrat', 'geraeteschrank', 'aufsatzschrank', 'liftober', 'klappober', 'kochfeld_unsichtbar', 'kochfeld_abzug', 'gs_hoch', 'sitzbank'] },
    { label: 'Schreinerarbeit nach Mass', types: ['sonder_unter', 'sonder_hoch', 'sonder_ober', 'sonder_regal', 'blende'] },
    { label: 'Frei', types: ['insel', 'tisch'] },
  ],
  forms: FORMS.map((f) => ({ key: f.key, label: f.label, hint: f.hint, icon: ICON[f.key] })),
  formsHint: 'Legt eine Küche nach Regeln in den Raum: Spüle unters Fenster, Geschirrspüler daneben, Kochfeld mit Abstellflächen, Hochschränke ans Ende. Danach frei ändern.',
  propose: (p, form) => propose(p, form as Form),
  rules: kitchenRules,
  settings: (system) => defaultSettings(system, 'kueche'),
  pset: 'ADMP_Kueche',
  bkp: ['258', 'Kücheneinrichtungen'],
  fillsGaps: true,
  show: { system: true, plinth: true, upper: true, tall: true, kitchenOptions: true, worktopLabel: 'Arbeitshöhe' },
  names: /k(ü|ue)che|kitchen|kochen/i,
};
