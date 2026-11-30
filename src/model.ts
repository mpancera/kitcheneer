/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A room and its fittings as data: kitchen, utility room or bathroom. Everything is in millimetres, plan x to the east and
 * y to the north, the room a polygon running counter-clockwise, so the inside
 * of every wall lies to its left.
 *
 * An element is placed by its back-left corner `p` and an angle: its width runs
 * along `u` (the angle's direction), its depth along `n`, the left normal of `u`,
 * so the front faces `n`. Against a wall from A to B, `u` is the wall's direction
 * and `n` points into the room.
 */

export interface Pt {
  x: number;
  y: number;
}

export type OpeningKind = 'fenster' | 'tuer';

export interface Opening {
  id: string;
  kind: OpeningKind;
  /** Index of the wall: from pts[wall] to pts[wall + 1]. */
  wall: number;
  /** Distance of the opening's start from the wall's start (A), mm. */
  offset: number;
  width: number;
  /** Sill height above floor (0 for a door), mm. */
  sill: number;
  height: number;
  /** Door: which side the hinge is on, seen from inside; and whether it opens into the room. */
  hinge?: 'a' | 'b';
  inward?: boolean;
}

export interface Room {
  name: string;
  pts: Pt[];
  height: number;
  wallThickness: number;
  openings: Opening[];
  /** Walls (by index) that are open to the next room: drawn as a thin line, no wall built. */
  open?: number[];
  /** Where the room came from, if it was read from an IFC. */
  source?: string;
  /** Where the room's origin lies in the building, mm: kept from the IFC so the whole flat exports in place. */
  at?: { x: number; y: number; z: number };
}

/**
 * How an element sits: base units under the worktop, tall units, wall units,
 * free-standing, or against a wall at its own height without worktop
 * (toilet, shower, bath, pre-wall, radiator).
 */
export type Band = 'unter' | 'hoch' | 'ober' | 'frei' | 'wand';

/** The room packages: what kind of room a plan is for. */
export type PackageId = 'kueche' | 'hauswirtschaft' | 'bad';

export type ItemType =
  | 'unterschrank'
  | 'schubladen'
  | 'spuele'
  | 'kochfeld'
  | 'backofen'
  | 'geschirrspueler'
  | 'eckschrank'
  | 'kuehlschrank'
  | 'hochschrank'
  | 'backofen_hoch'
  | 'oberschrank'
  | 'dampfabzug'
  | 'regal'
  | 'insel'
  | 'tisch'
  | 'passleiste'
  // Clever variants
  | 'eckvorrat'
  | 'geraeteschrank'
  | 'aufsatzschrank'
  | 'liftober'
  | 'klappober'
  | 'kochfeld_unsichtbar'
  | 'kochfeld_abzug'
  | 'gs_hoch'
  | 'sitzbank'
  // Joinery to measure
  | 'sonder_unter'
  | 'sonder_hoch'
  | 'sonder_ober'
  | 'sonder_regal'
  | 'blende'
  // Utility room
  | 'waschmaschine'
  | 'tumbler'
  | 'ausguss'
  | 'waschturm'
  | 'waeschesammler'
  | 'buegelstation'
  | 'putzschrank'
  | 'trockenlift'
  // Bathroom
  | 'waschtisch'
  | 'waschtisch_doppel'
  | 'bad_unter'
  | 'spiegelschrank'
  | 'bad_hoch'
  | 'wc'
  | 'dusche'
  | 'dusche_walkin'
  | 'badewanne'
  | 'vorwand'
  | 'handtuchradiator';

export interface Item {
  id: string;
  type: ItemType;
  /** Back-left corner, mm. */
  x: number;
  y: number;
  /** Direction of the width, degrees from east, counter-clockwise. */
  rot: number;
  w: number;
  d: number;
  /** Own height and elevation if set; otherwise from the settings and the band. */
  h?: number;
  z?: number;
  /** Corner cabinet: 1 if the blind part is on the left. */
  fronts?: number;
  /** Joinery: how the front is made. */
  front?: 'tuer' | 'schubladen' | 'offen' | 'blende';
  /** Joinery: own note for the joiner. */
  note?: string;
  label?: string;
}

export type System = 'SMS' | 'EURO';

export interface Front {
  key: string;
  label: string;
  color: string;
  price: number;
}

export interface Settings {
  system: System;
  /** Top of the worktop above the floor. */
  worktopHeight: number;
  worktopThickness: number;
  worktopOverhang: number;
  plinthHeight: number;
  plinthSetback: number;
  /** Underside of the wall cabinets. */
  upperBottom: number;
  upperHeight: number;
  upperDepth: number;
  tallHeight: number;
  front: string;
  worktop: string;
  /** Moving area in front of a run: 1200 is usual, 1400 barrier-free (SIA 500). */
  clearance: number;
  barrierFree: boolean;
  priceLevel: 'basis' | 'mittel' | 'gehoben';
  /** Drawers in the plinth of base units. */
  plinthDrawers?: boolean;
  /** Wall units up to the ceiling (fillers above). */
  toCeiling?: boolean;
  /** A splashback panel between worktop and wall units. */
  splashback?: boolean;
}

export interface Project {
  version: 1;
  /** Stable id within a set of rooms. */
  id?: string;
  /** The room package; plans from before the packages are kitchens. */
  pkg?: PackageId;
  name: string;
  room: Room;
  items: Item[];
  settings: Settings;
}

export interface CatalogEntry {
  type: ItemType;
  label: string;
  short: string;
  band: Band;
  /** Widths offered, mm; the first is the default. */
  widths: { SMS: number[]; EURO: number[] };
  depth: number;
  /** Fixed height for free-standing items; others take theirs from the settings. */
  height?: number;
  ifc: { entity: string; predefined: string; objectType: string };
  /** Guide price in CHF (level "mittel") for the cabinet with fronts, without the appliance. */
  price: number;
  /** Appliance price, CHF, level "mittel". */
  appliance?: number;
  /** Has a cut-out in the worktop. */
  cutout?: Cutout;
  /** Basins in one vanity top. */
  basins?: number;
  group: string;
  /** Wall-hung: carcass height below the top, no plinth. */
  hung?: number;
  /** Stands on the floor without a plinth (appliances that go under the worktop). */
  noPlinth?: boolean;
  /** Not in the SMS/EURO grid: sanitary objects and appliances have their own sizes. */
  noGrid?: boolean;
  /** BKP number and title, if the element belongs elsewhere than its room package says. */
  bkp?: [string, string];
  /** Default elevation and height, for elements that do not follow the bands. */
  z?: number;
  /** Free in all sizes: joinery made to measure. */
  custom?: boolean;
  /** The worktop must be of this kind (invisible hob: ceramic). */
  needsWorktop?: string;
  /** Replaces the hood above (downdraft hob). */
  extracts?: boolean;
  hint: string;
}

export type Cutout = 'spuele' | 'kochfeld' | 'becken';

const SMS = [550, 450, 300, 600, 900, 1100];
const EURO = [600, 450, 300, 400, 800, 900, 1200];

export const CATALOG: Record<ItemType, CatalogEntry> = {
  unterschrank: {
    type: 'unterschrank', label: 'Unterschrank', short: 'US', band: 'unter', group: 'Unterbau',
    widths: { SMS, EURO }, depth: 600, price: 620,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Unterschrank' },
    hint: 'Korpus mit Drehtüre und Tablar',
  },
  schubladen: {
    type: 'schubladen', label: 'Schubladenstock', short: 'SL', band: 'unter', group: 'Unterbau',
    widths: { SMS: [550, 450, 600, 900], EURO: [600, 400, 800, 900] }, depth: 600, price: 980,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Schubladenstock' },
    hint: 'Drei Auszüge, voll ausziehbar',
  },
  eckschrank: {
    type: 'eckschrank', label: 'Eckschrank', short: 'EK', band: 'unter', group: 'Unterbau',
    widths: { SMS: [1100, 900], EURO: [1200, 900] }, depth: 600, price: 1150,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Eckunterschrank' },
    hint: 'Blindecke mit Karussell, läuft unter die andere Zeile',
  },
  spuele: {
    type: 'spuele', label: 'Spüle', short: 'SP', band: 'unter', group: 'Geräte',
    widths: { SMS: [550, 600, 900], EURO: [600, 800, 900] }, depth: 600, price: 700, appliance: 650, cutout: 'spuele',
    ifc: { entity: 'IFCSANITARYTERMINAL', predefined: 'SINK', objectType: 'Spüle mit Unterschrank' },
    hint: 'Becken in der Abdeckung, Kehricht im Unterschrank',
  },
  kochfeld: {
    type: 'kochfeld', label: 'Kochfeld', short: 'KF', band: 'unter', group: 'Geräte',
    widths: { SMS: [550, 600, 900], EURO: [600, 800, 900] }, depth: 600, price: 900, appliance: 1400, cutout: 'kochfeld',
    ifc: { entity: 'IFCELECTRICAPPLIANCE', predefined: 'ELECTRICCOOKER', objectType: 'Induktionskochfeld über Schubladen' },
    hint: 'Induktion, darunter Schubladen',
  },
  backofen: {
    type: 'backofen', label: 'Backofen + Kochfeld', short: 'BO', band: 'unter', group: 'Geräte',
    widths: { SMS: [550], EURO: [600] }, depth: 600, price: 520, appliance: 2600, cutout: 'kochfeld',
    ifc: { entity: 'IFCELECTRICAPPLIANCE', predefined: 'ELECTRICCOOKER', objectType: 'Backofen unter Kochfeld' },
    hint: 'Einbau-Backofen im Unterbau, Kochfeld darüber',
  },
  geschirrspueler: {
    type: 'geschirrspueler', label: 'Geschirrspüler', short: 'GS', band: 'unter', group: 'Geräte',
    widths: { SMS: [550, 450], EURO: [600, 450] }, depth: 600, price: 240, appliance: 1500,
    ifc: { entity: 'IFCELECTRICAPPLIANCE', predefined: 'DISHWASHER', objectType: 'Geschirrspüler vollintegriert' },
    hint: 'Vollintegriert, gehört neben die Spüle',
  },
  kuehlschrank: {
    type: 'kuehlschrank', label: 'Kühlschrank', short: 'KS', band: 'hoch', group: 'Geräte',
    widths: { SMS: [550, 600], EURO: [600] }, depth: 600, price: 1300, appliance: 1900,
    ifc: { entity: 'IFCELECTRICAPPLIANCE', predefined: 'FRIDGE_FREEZER', objectType: 'Kühl-Gefrier-Kombination im Hochschrank' },
    hint: 'Kühl-Gefrier-Kombination im Hochschrank',
  },
  backofen_hoch: {
    type: 'backofen_hoch', label: 'Backofen hoch', short: 'BH', band: 'hoch', group: 'Geräte',
    widths: { SMS: [550, 600], EURO: [600] }, depth: 600, price: 1250, appliance: 3400,
    ifc: { entity: 'IFCELECTRICAPPLIANCE', predefined: 'ELECTRICCOOKER', objectType: 'Backofen und Steamer im Hochschrank' },
    hint: 'Backofen und Steamer auf Griffhöhe',
  },
  hochschrank: {
    type: 'hochschrank', label: 'Hochschrank', short: 'HS', band: 'hoch', group: 'Hochbau',
    widths: { SMS: [550, 450, 600], EURO: [600, 450, 400] }, depth: 600, price: 1450,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Hochschrank Vorrat' },
    hint: 'Vorrat mit Innenauszügen',
  },
  oberschrank: {
    type: 'oberschrank', label: 'Oberschrank', short: 'OS', band: 'ober', group: 'Oberbau',
    widths: { SMS: [550, 300, 450, 600, 900, 1100], EURO: [600, 300, 400, 450, 800, 900] }, depth: 350, price: 480,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Oberschrank' },
    hint: 'Hängeschrank mit Drehtüre',
  },
  dampfabzug: {
    type: 'dampfabzug', label: 'Dampfabzug', short: 'DA', band: 'ober', group: 'Geräte',
    widths: { SMS: [550, 600, 900], EURO: [600, 900] }, depth: 350, price: 180, appliance: 1100,
    ifc: { entity: 'IFCELECTRICAPPLIANCE', predefined: 'USERDEFINED', objectType: 'Dampfabzug Umluft im Oberschrank' },
    hint: 'Flachschirm im Oberbau, über das Kochfeld',
  },
  regal: {
    type: 'regal', label: 'Wandregal', short: 'RG', band: 'ober', group: 'Oberbau',
    widths: { SMS: [1100, 550, 900], EURO: [1200, 600, 900] }, depth: 250, height: 40, price: 260,
    ifc: { entity: 'IFCFURNITURE', predefined: 'SHELF', objectType: 'Wandtablar' },
    hint: 'Offenes Tablar, frei in der Höhe',
  },
  insel: {
    type: 'insel', label: 'Kochinsel', short: 'IN', band: 'frei', group: 'Frei',
    widths: { SMS: [1800, 1650, 2200], EURO: [1800, 2400] }, depth: 900, price: 3200,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Kücheninsel' },
    hint: 'Frei stehend, beidseitig nutzbar',
  },
  tisch: {
    type: 'tisch', label: 'Esstisch', short: 'TI', band: 'frei', group: 'Frei',
    widths: { SMS: [1600, 1200, 2000], EURO: [1600, 1200, 2000] }, depth: 900, height: 750, price: 1600,
    ifc: { entity: 'IFCFURNITURE', predefined: 'TABLE', objectType: 'Esstisch' },
    hint: 'Mit 1 m Abstand ringsum zum Sitzen',
  },
  passleiste: {
    type: 'passleiste', label: 'Passleiste', short: 'PL', band: 'unter', group: 'Unterbau',
    widths: { SMS: [50, 30, 100], EURO: [50, 30, 100] }, depth: 600, price: 90,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Passleiste' },
    hint: 'Schliesst den Rest an der Wand',
  },
  // --- Clever variants -----------------------------------------------------------------
  eckvorrat: {
    type: 'eckvorrat', label: 'Eck-Vorratsschrank', short: 'EV', band: 'hoch', group: 'Clever',
    widths: { SMS: [1100, 1000], EURO: [1100, 1000] }, depth: 1100, price: 3400,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Eck-Hochschrank begehbar mit Falttüre' },
    hint: 'Hochschrank über Eck mit schräger Falttüre, innen Tablare ringsum: die tote Ecke wird Speisekammer',
  },
  geraeteschrank: {
    type: 'geraeteschrank', label: 'Geräteschrank', short: 'GR', band: 'hoch', group: 'Clever',
    widths: { SMS: [1100, 900], EURO: [1200, 900] }, depth: 600, price: 3900,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Hochschrank mit Einschwenktüren (Geräte-Nische)' },
    hint: 'Einschwenktüren verschwinden seitlich im Korpus: Kaffeemaschine und Kleingeräte offen nutzen, geschlossen unsichtbar',
  },
  aufsatzschrank: {
    type: 'aufsatzschrank', label: 'Aufsatzschrank', short: 'AS', band: 'ober', group: 'Clever',
    widths: { SMS: [1100, 900, 550], EURO: [1200, 900, 600] }, depth: 380, height: 1250, z: 900, price: 2100,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Aufsatzschrank auf der Abdeckung mit Rollladen' },
    hint: 'Steht auf der Abdeckung statt zu hängen, unten offen als Geräte-Garage mit Rollladen',
  },
  liftober: {
    type: 'liftober', label: 'Oberschrank mit Absenklift', short: 'AL', band: 'ober', group: 'Clever',
    widths: { SMS: [900, 1100, 600], EURO: [900, 1200, 600] }, depth: 350, price: 1500,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Oberschrank mit absenkbarem Innengestell' },
    hint: 'Das Innengestell fährt auf Griffhöhe herunter: obere Tablare ohne Leiter',
  },
  klappober: {
    type: 'klappober', label: 'Oberschrank mit Faltklappe', short: 'FK', band: 'ober', group: 'Clever',
    widths: { SMS: [1100, 900, 600], EURO: [1200, 900, 600] }, depth: 350, price: 1200,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Oberschrank mit Hochfaltklappe' },
    hint: 'Zweiteilige Front faltet nach oben, nichts schlägt in den Kopfbereich',
  },
  kochfeld_unsichtbar: {
    type: 'kochfeld_unsichtbar', label: 'Unsichtbares Kochfeld', short: 'UK', band: 'unter', group: 'Clever',
    widths: { SMS: [900, 600], EURO: [900, 600] }, depth: 600, price: 900, appliance: 4200, needsWorktop: 'keramik',
    ifc: { entity: 'IFCELECTRICAPPLIANCE', predefined: 'ELECTRICCOOKER', objectType: 'Induktion unter der Keramikabdeckung' },
    hint: 'Induktion unter einer Keramikplatte: kein Ausschnitt, die Kochzonen sind nur markiert, die Fläche bleibt Arbeitsfläche',
  },
  kochfeld_abzug: {
    type: 'kochfeld_abzug', label: 'Kochfeld mit Abzug', short: 'KA', band: 'unter', group: 'Clever',
    widths: { SMS: [800, 900], EURO: [800, 900] }, depth: 600, price: 900, appliance: 3600, cutout: 'kochfeld', extracts: true,
    ifc: { entity: 'IFCELECTRICAPPLIANCE', predefined: 'ELECTRICCOOKER', objectType: 'Induktionskochfeld mit integriertem Dampfabzug' },
    hint: 'Saugt den Dampf nach unten ab: keine Haube, freie Sicht, gut für Inseln',
  },
  gs_hoch: {
    type: 'gs_hoch', label: 'Geschirrspüler hoch', short: 'GH', band: 'hoch', group: 'Clever',
    widths: { SMS: [550, 600], EURO: [600] }, depth: 600, price: 1350, appliance: 1600,
    ifc: { entity: 'IFCELECTRICAPPLIANCE', predefined: 'DISHWASHER', objectType: 'Geschirrspüler erhöht im Hochschrank' },
    hint: 'Auf Brusthöhe eingebaut: Ein- und Ausräumen ohne Bücken',
  },
  sitzbank: {
    type: 'sitzbank', label: 'Sitzbank mit Laden', short: 'SB', band: 'frei', group: 'Clever',
    widths: { SMS: [1650, 1100, 2200], EURO: [1800, 1200, 2400] }, depth: 450, height: 450, price: 1700,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Sitzbank mit Schubladen' },
    hint: 'An die Wand oder ins Fenster, darunter Schubladen',
  },
  // --- Joinery made to measure ------------------------------------------------------
  sonder_unter: {
    type: 'sonder_unter', label: 'Nischenschrank unten', short: 'NU', band: 'unter', group: 'Schreiner', custom: true,
    widths: { SMS: [400, 250], EURO: [400, 250] }, depth: 600, price: 780,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Schreinerarbeit: Unterschrank nach Mass' },
    hint: 'Jede Breite und Tiefe, füllt Lücken und Nischen in der Zeile',
  },
  sonder_hoch: {
    type: 'sonder_hoch', label: 'Nischenschrank hoch', short: 'NH', band: 'hoch', group: 'Schreiner', custom: true,
    widths: { SMS: [400, 300], EURO: [400, 300] }, depth: 600, price: 1500,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Schreinerarbeit: Hochschrank nach Mass' },
    hint: 'Raumhoch nach Mass, zum Beispiel in eine Wandnische oder neben einen Pfeiler',
  },
  sonder_ober: {
    type: 'sonder_ober', label: 'Nischenschrank oben', short: 'NO', band: 'ober', group: 'Schreiner', custom: true,
    widths: { SMS: [400, 250], EURO: [400, 250] }, depth: 350, price: 620,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Schreinerarbeit: Oberschrank nach Mass' },
    hint: 'Frei in Breite, Höhe und Lage, etwa bis an die Decke oder über den Kühlschrank',
  },
  sonder_regal: {
    type: 'sonder_regal', label: 'Nischenregal', short: 'NR', band: 'ober', group: 'Schreiner', custom: true,
    widths: { SMS: [600, 300], EURO: [600, 300] }, depth: 150, height: 600, z: 950, price: 420,
    ifc: { entity: 'IFCFURNITURE', predefined: 'SHELF', objectType: 'Schreinerarbeit: Nischenregal' },
    hint: 'Offenes Regal mit Tablaren, etwa in die Rückwand zwischen Abdeckung und Oberbau',
  },
  blende: {
    type: 'blende', label: 'Blende nach Mass', short: 'BL', band: 'frei', group: 'Schreiner', custom: true,
    widths: { SMS: [300, 100], EURO: [300, 100] }, depth: 20, height: 400, z: 2150, price: 260,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Schreinerarbeit: Blende' },
    hint: 'Deckenblende über dem Hochbau, Seitenblende an einer Wand mit Versatz',
  },
  // --- Utility room ---------------------------------------------------------------------
  waschmaschine: {
    type: 'waschmaschine', label: 'Waschmaschine', short: 'WM', band: 'unter', group: 'Waschen', noPlinth: true, noGrid: true,
    widths: { SMS: [600], EURO: [600] }, depth: 600, price: 160, appliance: 2600,
    ifc: { entity: 'IFCELECTRICAPPLIANCE', predefined: 'WASHINGMACHINE', objectType: 'Waschmaschine unterbaufähig' },
    hint: 'Unterbaufähig unter der Abdeckung: braucht Kalt- und Warmwasser, Ablauf und 85 cm Bauhöhe',
  },
  tumbler: {
    type: 'tumbler', label: 'Tumbler', short: 'TU', band: 'unter', group: 'Waschen', noPlinth: true, noGrid: true,
    widths: { SMS: [600], EURO: [600] }, depth: 600, price: 160, appliance: 2300,
    ifc: { entity: 'IFCELECTRICAPPLIANCE', predefined: 'TUMBLEDRYER', objectType: 'Wärmepumpentrockner unterbaufähig' },
    hint: 'Wärmepumpe: kein Abluftrohr, das Kondensat läuft in den Ablauf der Waschmaschine',
  },
  ausguss: {
    type: 'ausguss', label: 'Ausguss', short: 'AG', band: 'unter', group: 'Waschen', cutout: 'spuele',
    widths: { SMS: [550, 450, 600], EURO: [600, 450] }, depth: 600, price: 650, appliance: 780,
    ifc: { entity: 'IFCSANITARYTERMINAL', predefined: 'SINK', objectType: 'Ausgussbecken mit Unterschrank' },
    bkp: ['251', 'Allgemeine Sanitärapparate'],
    hint: 'Tiefes Becken für Putzwasser, Handwäsche und Blumen, mit hoher Armatur',
  },
  waschturm: {
    type: 'waschturm', label: 'Waschturm', short: 'WT', band: 'hoch', group: 'Clever', noGrid: true,
    widths: { SMS: [650], EURO: [650] }, depth: 650, price: 1900, appliance: 4900,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Waschturm: Waschmaschine und Tumbler übereinander, erhöht' },
    hint: 'Waschmaschine auf einem Auszug erhöht, der Tumbler darüber, Türen davor: Ein- und Ausräumen ohne Bücken, halbe Stellfläche',
  },
  waeschesammler: {
    type: 'waeschesammler', label: 'Wäschesortierer', short: 'WS', band: 'unter', group: 'Clever',
    widths: { SMS: [550, 450], EURO: [600, 450] }, depth: 600, price: 820,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Unterschrank mit Wäschesortierer' },
    hint: 'Drei herausnehmbare Körbe für weiss, bunt und fein: die Wäsche ist sortiert, bevor sie in die Maschine geht',
  },
  buegelstation: {
    type: 'buegelstation', label: 'Bügelschrank', short: 'BÜ', band: 'hoch', group: 'Clever',
    widths: { SMS: [550, 450], EURO: [600, 450] }, depth: 600, price: 1750,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Hochschrank mit ausklappbarem Bügelbrett' },
    hint: 'Das Bügelbrett klappt aus dem Schrank, Steckdose und Bügeleisen sind drin: aufgeräumt in zehn Sekunden',
  },
  putzschrank: {
    type: 'putzschrank', label: 'Putzschrank', short: 'PS', band: 'hoch', group: 'Ablage',
    widths: { SMS: [550, 450, 600], EURO: [600, 450] }, depth: 600, price: 1350,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Hochschrank für Staubsauger und Putzzeug' },
    hint: 'Akkusauger an der Ladestation, Besen und Kübel darunter, Steckdose im Schrank',
  },
  trockenlift: {
    type: 'trockenlift', label: 'Deckentrockner', short: 'DT', band: 'ober', group: 'Clever', noGrid: true,
    widths: { SMS: [1200, 1000, 1600], EURO: [1200, 1000, 1600] }, depth: 600, height: 120, z: 2150, price: 680,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Wäschetrockner unter der Decke, absenkbar' },
    hint: 'Hängt unter der Decke und fährt zum Aufhängen herunter: trocknet ohne Strom und ohne Stellfläche',
  },
  // --- Bathroom ---------------------------------------------------------------------------
  waschtisch: {
    type: 'waschtisch', label: 'Waschtisch', short: 'WA', band: 'unter', group: 'Waschtisch', hung: 480, noGrid: true, cutout: 'becken', basins: 1,
    widths: { SMS: [800, 600, 1000, 1200], EURO: [800, 600, 1000, 1200] }, depth: 500, price: 1300, appliance: 950,
    ifc: { entity: 'IFCSANITARYTERMINAL', predefined: 'WASHHANDBASIN', objectType: 'Waschtisch mit Unterbau hängend' },
    hint: 'Becken in der Platte, Unterbau mit zwei Auszügen, hängend: der Boden bleibt frei zum Putzen',
  },
  waschtisch_doppel: {
    type: 'waschtisch_doppel', label: 'Doppelwaschtisch', short: 'DW', band: 'unter', group: 'Waschtisch', hung: 480, noGrid: true, cutout: 'becken', basins: 2,
    widths: { SMS: [1600, 1400, 1800], EURO: [1600, 1400, 1800] }, depth: 500, price: 2300, appliance: 1900,
    ifc: { entity: 'IFCSANITARYTERMINAL', predefined: 'WASHHANDBASIN', objectType: 'Doppelwaschtisch mit Unterbau hängend' },
    hint: 'Zwei Becken, damit morgens zwei gleichzeitig Platz haben; ab 1.40 m Breite',
  },
  bad_unter: {
    type: 'bad_unter', label: 'Unterschrank Bad', short: 'BU', band: 'unter', group: 'Möbel', hung: 480, noGrid: true,
    widths: { SMS: [400, 600, 800], EURO: [400, 600, 800] }, depth: 500, price: 760,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Unterschrank Bad hängend' },
    hint: 'Hängend neben dem Waschtisch, die Platte läuft durch',
  },
  spiegelschrank: {
    type: 'spiegelschrank', label: 'Spiegelschrank', short: 'SS', band: 'ober', group: 'Waschtisch', noGrid: true,
    widths: { SMS: [800, 600, 1000, 1200, 1600], EURO: [800, 600, 1000, 1200, 1600] }, depth: 160, height: 700, z: 1150, price: 1250,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Spiegelschrank mit Licht' },
    hint: 'Spiegeltüren, Licht und Steckdose innen; so breit wie der Waschtisch',
  },
  bad_hoch: {
    type: 'bad_hoch', label: 'Hochschrank Bad', short: 'BH', band: 'hoch', group: 'Möbel', noGrid: true,
    widths: { SMS: [400, 350, 600], EURO: [400, 350, 600] }, depth: 350, height: 1700, z: 250, price: 1350,
    ifc: { entity: 'IFCFURNITURE', predefined: 'USERDEFINED', objectType: 'Hochschrank Bad hängend' },
    hint: 'Schmal und hängend für Tücher und Vorrat, 35 cm tief',
  },
  wc: {
    type: 'wc', label: 'WC wandhängend', short: 'WC', band: 'wand', group: 'Sanitär', noGrid: true,
    widths: { SMS: [500], EURO: [500] }, depth: 730, height: 1150, price: 950, appliance: 1350,
    ifc: { entity: 'IFCSANITARYTERMINAL', predefined: 'TOILETPAN', objectType: 'WC wandhängend vor Installationselement' },
    hint: 'Keramik 36 cm breit, Sitzhöhe 46 cm, Spülkasten in der Vorwand; das Element ist 50 cm breit',
  },
  dusche: {
    type: 'dusche', label: 'Dusche', short: 'DU', band: 'wand', group: 'Sanitär', noGrid: true,
    widths: { SMS: [900, 1000, 1200], EURO: [900, 1000, 1200] }, depth: 900, height: 2000, price: 900, appliance: 2100,
    ifc: { entity: 'IFCSANITARYTERMINAL', predefined: 'SHOWER', objectType: 'Dusche bodeneben mit Glastüre' },
    hint: 'Bodeneben mit Rinne an der Wand und Glastüre; braucht Gefälle im Unterlagsboden',
  },
  dusche_walkin: {
    type: 'dusche_walkin', label: 'Walk-in-Dusche', short: 'WI', band: 'wand', group: 'Clever', noGrid: true,
    widths: { SMS: [1400, 1200, 1600], EURO: [1400, 1200, 1600] }, depth: 900, height: 2000, price: 1100, appliance: 2300,
    ifc: { entity: 'IFCSANITARYTERMINAL', predefined: 'SHOWER', objectType: 'Walk-in-Dusche bodeneben mit fester Glaswand' },
    hint: 'Eine feste Glaswand, kein Türflügel: offen, hindernisfrei und leicht zu putzen',
  },
  badewanne: {
    type: 'badewanne', label: 'Badewanne', short: 'BW', band: 'wand', group: 'Sanitär', noGrid: true,
    widths: { SMS: [1700, 1800, 1600], EURO: [1700, 1800, 1600] }, depth: 750, height: 580, price: 450, appliance: 1900,
    ifc: { entity: 'IFCSANITARYTERMINAL', predefined: 'BATH', objectType: 'Badewanne eingebaut mit Schürze' },
    hint: 'Eingebaut mit Schürze; unter dem Fenster geht, wenn die Brüstung höher liegt als der Rand',
  },
  vorwand: {
    type: 'vorwand', label: 'Vorwand mit Ablage', short: 'VW', band: 'wand', group: 'Clever', noGrid: true,
    widths: { SMS: [1200, 800, 1600, 2000], EURO: [1200, 800, 1600, 2000] }, depth: 200, height: 1100, price: 650,
    ifc: { entity: 'IFCBUILDINGELEMENTPROXY', predefined: 'USERDEFINED', objectType: 'Vorwand mit Ablage und Nische' },
    bkp: ['271', 'Gipserarbeiten'],
    hint: 'Die Installationswand wird Ablage: durchgehende Platte auf 1.10 m, eine Nische für Seife und Shampoo',
  },
  handtuchradiator: {
    type: 'handtuchradiator', label: 'Handtuchradiator', short: 'HR', band: 'wand', group: 'Sanitär', noGrid: true,
    widths: { SMS: [500, 600], EURO: [500, 600] }, depth: 80, height: 1200, z: 300, price: 650,
    ifc: { entity: 'IFCSPACEHEATER', predefined: 'RADIATOR', objectType: 'Handtuchradiator' },
    bkp: ['24', 'Heizungsanlagen'],
    hint: 'Wärmt das Bad und trocknet die Tücher, am Heizkreis oder elektrisch',
  },
};

export const FRONTS: Front[] = [
  { key: 'weiss', label: 'Weiss matt', color: '#eeede8', price: 1 },
  { key: 'salbei', label: 'Salbei', color: '#a9b5a3', price: 1.1 },
  { key: 'eiche', label: 'Eiche furniert', color: '#c39a6b', price: 1.35 },
  { key: 'anthrazit', label: 'Anthrazit', color: '#3c3f3a', price: 1.1 },
];

export const WORKTOPS: Front[] = [
  { key: 'chromstahl', label: 'Chromstahl', color: '#b9bdbf', price: 620 },
  { key: 'granit', label: 'Granit dunkel', color: '#2d2e2c', price: 780 },
  { key: 'kunststein', label: 'Kunststein hell', color: '#e3e0d8', price: 690 },
  { key: 'eiche', label: 'Eiche massiv', color: '#b98c5a', price: 540 },
  { key: 'keramik', label: 'Keramik (Sinterstein)', color: '#d9d6cf', price: 980 },
];

export const PRICE_LEVEL = { basis: 0.75, mittel: 1, gehoben: 1.6 } as const;

export function defaultSettings(system: System = 'SMS', pkg: PackageId = 'kueche'): Settings {
  const base: Settings = {
    system,
    worktopHeight: 900,
    worktopThickness: 40,
    worktopOverhang: 20,
    plinthHeight: system === 'SMS' ? 100 : 140,
    plinthSetback: 50,
    upperBottom: 1450,
    upperHeight: 700,
    upperDepth: 350,
    tallHeight: 2150,
    front: 'weiss',
    worktop: 'chromstahl',
    clearance: 1200,
    barrierFree: false,
    priceLevel: 'mittel',
  };
  if (pkg === 'hauswirtschaft') return { ...base, worktopHeight: 920, upperBottom: 1500, clearance: 1100, worktop: 'kunststein' };
  // Bathroom: the vanity top at 85 cm, mirror cabinet above, 80 cm in front of the objects.
  if (pkg === 'bad') return { ...base, worktopHeight: 850, worktopThickness: 30, worktopOverhang: 10, upperBottom: 1150, tallHeight: 2000, clearance: 800, front: 'eiche', worktop: 'keramik' };
  return base;
}

export function bandOf(it: Item): Band {
  return CATALOG[it.type].band;
}

/** Height range of an element above the floor, mm. */
export function zRange(it: Item, s: Settings): [number, number] {
  const c = CATALOG[it.type];
  if (it.z !== undefined && it.h !== undefined) return [it.z, it.z + it.h];
  switch (c.band) {
    case 'unter':
      return [c.hung ? carcassTop(s) - c.hung : 0, s.worktopHeight];
    case 'hoch':
      if (c.z !== undefined) {
        const z = it.z ?? c.z;
        return [z, z + (it.h ?? c.height ?? s.tallHeight - z)];
      }
      return [0, it.h ?? s.tallHeight];
    case 'wand': {
      const z = it.z ?? c.z ?? 0;
      return [z, z + (it.h ?? c.height ?? 1000)];
    }
    case 'ober': {
      const z = it.z ?? c.z ?? (it.type === 'regal' ? s.upperBottom + 150 : s.upperBottom);
      return [z, z + (it.h ?? c.height ?? s.upperHeight)];
    }
    case 'frei': {
      const z = it.z ?? c.z ?? 0;
      return [z, z + (it.h ?? c.height ?? s.worktopHeight)];
    }
  }
}

/** Carcass top for base units: worktop height less the worktop. */
export function carcassTop(s: Settings): number {
  return s.worktopHeight - s.worktopThickness;
}

/** Bottom and top of the carcass of a base or tall unit: above the plinth, or hung, or on the floor. */
export function carcassRange(it: Item, s: Settings): [number, number] {
  const c = CATALOG[it.type];
  const [z0, z1] = zRange(it, s);
  const top = c.band === 'unter' ? carcassTop(s) : z1;
  if (c.hung || (c.band === 'hoch' && c.z !== undefined)) return [z0, top];
  if (c.noPlinth) return [0, top];
  return [s.plinthHeight, top];
}

/** Has a plinth under it. */
export function hasPlinth(it: Item): boolean {
  const c = CATALOG[it.type];
  return (c.band === 'unter' || c.band === 'hoch') && !c.hung && !c.noPlinth && c.z === undefined;
}

// --- Geometry -------------------------------------------------------------------------

export const rad = (deg: number) => (deg * Math.PI) / 180;
export const dirOf = (deg: number): Pt => ({ x: Math.cos(rad(deg)), y: Math.sin(rad(deg)) });
export const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
export const cross = (a: Pt, b: Pt) => a.x * b.y - a.y * b.x;
export const len = (a: Pt) => Math.hypot(a.x, a.y);
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const left = (u: Pt): Pt => ({ x: -u.y, y: u.x });
export const norm = (a: Pt): Pt => {
  const l = len(a) || 1;
  return { x: a.x / l, y: a.y / l };
};

/** The four corners of an element's footprint: back-left, back-right, front-right, front-left. */
export function corners(it: Pick<Item, 'x' | 'y' | 'rot' | 'w' | 'd'>): Pt[] {
  const u = dirOf(it.rot);
  const n = left(u);
  const p = { x: it.x, y: it.y };
  return [p, add(p, mul(u, it.w)), add(add(p, mul(u, it.w)), mul(n, it.d)), add(p, mul(n, it.d))];
}

export function center(it: Pick<Item, 'x' | 'y' | 'rot' | 'w' | 'd'>): Pt {
  const c = corners(it);
  return mul(add(c[0], c[2]), 0.5);
}

export function frontCenter(it: Pick<Item, 'x' | 'y' | 'rot' | 'w' | 'd'>): Pt {
  const c = corners(it);
  return mul(add(c[2], c[3]), 0.5);
}

export function wallOf(room: Room, i: number): { a: Pt; b: Pt; u: Pt; n: Pt; length: number } {
  const a = room.pts[i];
  const b = room.pts[(i + 1) % room.pts.length];
  const u = norm(sub(b, a));
  return { a, b, u, n: left(u), length: dist(a, b) };
}

export function signedArea(pts: readonly Pt[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) s += cross(pts[i], pts[(i + 1) % pts.length]);
  return s / 2;
}

/** The room's points counter-clockwise, so the inside lies left of every wall. */
export function ccw(pts: Pt[]): Pt[] {
  return signedArea(pts) < 0 ? [...pts].reverse() : pts;
}

export function pointInPolygon(p: Pt, pts: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Separating axis test for two convex polygons, with a tolerance (positive shrinks). */
export function polysOverlap(a: readonly Pt[], b: readonly Pt[], tol = 1): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const e = sub(poly[(i + 1) % poly.length], poly[i]);
      const ax = norm(left(e));
      let [minA, maxA, minB, maxB] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const p of a) {
        const v = dot(p, ax);
        minA = Math.min(minA, v);
        maxA = Math.max(maxA, v);
      }
      for (const p of b) {
        const v = dot(p, ax);
        minB = Math.min(minB, v);
        maxB = Math.max(maxB, v);
      }
      if (maxA - tol <= minB || maxB - tol <= minA) return false;
    }
  }
  return true;
}

/** Distance from p to segment ab, and the parameter along it (0..1). */
export function segDist(p: Pt, a: Pt, b: Pt): { d: number; t: number } {
  const ab = sub(b, a);
  const l2 = dot(ab, ab) || 1;
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
  return { d: dist(p, add(a, mul(ab, t))), t };
}

/** Where a ray from p along dir hits segment ab first, as distance, or null. */
export function rayHit(p: Pt, dir: Pt, a: Pt, b: Pt): number | null {
  const e = sub(b, a);
  const den = cross(dir, e);
  if (Math.abs(den) < 1e-9) return null;
  const ap = sub(a, p);
  const t = cross(ap, e) / den;
  const s = cross(ap, dir) / den;
  return t > 0.5 && s >= -1e-6 && s <= 1 + 1e-6 ? t : null;
}

let counter = 0;
export function uid(prefix = 'e'): string {
  counter = (counter + 1) % 1_000_000;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

export const cm = (mm: number) => {
  const v = Math.round(mm) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};

export function newItem(type: ItemType, s: Settings, at: Partial<Item> = {}): Item {
  const c = CATALOG[type];
  return {
    id: uid('k'),
    type,
    x: 0,
    y: 0,
    rot: 0,
    w: c.widths[s.system][0],
    d: c.band === 'ober' && !c.custom && c.height === undefined ? s.upperDepth : c.depth,
    ...at,
  };
}

/** A rectangular room with a window and a door, the starting point of a new plan. */
export function demoRoom(pkg: PackageId = 'kueche'): Room {
  if (pkg === 'bad') {
    return {
      name: 'Bad',
      pts: [{ x: 0, y: 0 }, { x: 3200, y: 0 }, { x: 3200, y: 2600 }, { x: 0, y: 2600 }],
      height: 2500,
      wallThickness: 150,
      openings: [
        { id: 'o1', kind: 'fenster', wall: 2, offset: 900, width: 900, sill: 1200, height: 1000 },
        { id: 'o2', kind: 'tuer', wall: 0, offset: 2250, width: 800, sill: 0, height: 2100, hinge: 'b', inward: true },
      ],
    };
  }
  if (pkg === 'hauswirtschaft') {
    return {
      name: 'Hauswirtschaft',
      pts: [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 2400 }, { x: 0, y: 2400 }],
      height: 2500,
      wallThickness: 150,
      openings: [
        { id: 'o1', kind: 'fenster', wall: 1, offset: 900, width: 800, sill: 1200, height: 1000 },
        { id: 'o2', kind: 'tuer', wall: 0, offset: 2050, width: 800, sill: 0, height: 2100, hinge: 'b', inward: true },
      ],
    };
  }
  return {
    name: 'Küche',
    pts: [
      { x: 0, y: 0 },
      { x: 5400, y: 0 },
      { x: 5400, y: 4200 },
      { x: 0, y: 4200 },
    ],
    height: 2500,
    wallThickness: 150,
    openings: [
      { id: 'o1', kind: 'fenster', wall: 2, offset: 2000, width: 1400, sill: 1000, height: 1300 },
      { id: 'o2', kind: 'tuer', wall: 0, offset: 4250, width: 900, sill: 0, height: 2100, hinge: 'b', inward: true },
      { id: 'o3', kind: 'fenster', wall: 1, offset: 1300, width: 1400, sill: 0, height: 2200 },
    ],
  };
}

/** A rectangle room of the given size, keeping nothing else. */
export function rectRoom(w: number, d: number, base: Room): Room {
  return { ...base, pts: [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: d }, { x: 0, y: d }], openings: [], source: undefined, open: [] };
}

/** An L-shaped room. */
export function lRoom(base: Room): Room {
  return {
    ...base,
    pts: [{ x: 0, y: 0 }, { x: 5200, y: 0 }, { x: 5200, y: 2400 }, { x: 3000, y: 2400 }, { x: 3000, y: 4200 }, { x: 0, y: 4200 }],
    openings: [{ id: uid('o'), kind: 'fenster', wall: 4, offset: 900, width: 1200, sill: 1000, height: 1300 }],
    source: undefined,
    open: [],
  };
}
