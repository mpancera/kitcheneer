/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * ADMP Interiors as a discipline package on ifc-lite.
 *
 * The same code runs in two ways. Standalone it is the web app (src/main.tsx).
 * Inside a host, such as an ifc-lite viewer, the host imports this module and
 * either mounts the whole planner into a panel or uses the pieces headless:
 * take the rooms from the architecture model, propose and check fittings,
 * write them as IFC4 and load that IFC beside the architecture.
 *
 * The contract is deliberately small and framework-free, so every discipline
 * package (interiors, fire safety, electrical …) can follow it:
 * an id and a name, the IFC it writes, `roomsFromIfc`, `propose`, `check`,
 * `toIfc` and `mount`.
 */

import { render } from 'preact';
import { App } from './app/App.js';
import { buildIfc } from './ifc.js';
import { meshes } from './geometry.js';
import { readModel, roomFromSpace } from './ifcImport.js';
import { PACKAGES, PACKAGE_ORDER, check, guessPackage } from './packages/index.js';
import { normalize, type Book } from './store.js';
import type { Finding } from './checks.js';
import type { InteriorsHost } from './host.js';
import type { PackageId, Project } from './model.js';
import './style.css';

export type { Book } from './store.js';
export type { Finding } from './checks.js';
export type { InteriorsHost } from './host.js';
export type { Item, PackageId, Project, Room } from './model.js';

/** The contract of a discipline package on ifc-lite. */
export interface DisciplinePackage {
  /** Reverse-domain id, stable across versions. */
  id: string;
  name: string;
  version: string;
  /** The discipline, as a host groups its packages. */
  discipline: string;
  /** The room types or sub-packages it brings. */
  parts: Array<{ id: string; label: string; intro: string; forms: Array<{ key: string; label: string }> }>;
  /** What its IFC holds, so a host can filter, colour and check. */
  ifc: { schema: 'IFC4'; classes: string[]; psets: string[]; classification: string };
  /** Rooms from an architecture model: one per IfcSpace with a floor, at its place, with a package from its name. */
  roomsFromIfc(bytes: Uint8Array, fileName?: string): Promise<Project[]>;
  /** Fittings for a room by one of its forms, without any interface. */
  propose(room: Project, form?: string): Project;
  /** The rules for a room: core rules and its package's. */
  check(room: Project): Finding[];
  /** One IFC4 file for one or many rooms. */
  toIfc(rooms: Project | Project[], opts?: { name?: string }): string;
  /** The planner in an element of the host. */
  mount(el: HTMLElement, opts?: { book?: Book; host?: InteriorsHost }): { unmount(): void };
}

const ALL_CLASSES = ['IfcSpace', 'IfcFurniture', 'IfcElectricAppliance', 'IfcSanitaryTerminal', 'IfcSpaceHeater', 'IfcBuildingElementProxy', 'IfcSystemFurnitureElement', 'IfcWall', 'IfcSlab', 'IfcWindow', 'IfcDoor'];

export const interiors: DisciplinePackage = {
  id: 'ch.admp.interiors',
  name: 'ADMP Interiors',
  version: '0.2.0',
  discipline: 'Innenausbau',
  parts: PACKAGE_ORDER.map((id) => ({ id, label: PACKAGES[id].label, intro: PACKAGES[id].intro, forms: PACKAGES[id].forms.map((f) => ({ key: f.key, label: f.label })) })),
  ifc: { schema: 'IFC4', classes: ALL_CLASSES, psets: PACKAGE_ORDER.map((id) => PACKAGES[id].pset), classification: 'CRB BKP' },

  async roomsFromIfc(bytes, fileName = 'modell.ifc') {
    const ms = await meshes(bytes);
    const m = readModel(new TextDecoder('latin1').decode(bytes), ms);
    return m.spaces.flatMap((sp) => {
      const r = roomFromSpace(m, sp.expressId, fileName);
      if (!r) return [];
      const pkg: PackageId = guessPackage(`${sp.name} ${sp.longName}`);
      return [normalize({ version: 1, pkg, name: r.name, room: r, items: [], settings: PACKAGES[pkg].settings('SMS') })];
    });
  },

  propose(room, form) {
    const P = PACKAGES[room.pkg ?? 'kueche'];
    const r = P.propose(room, form ?? P.forms[0].key);
    return { ...room, items: r.items, settings: { ...room.settings, ...r.settings } };
  },

  check,

  toIfc(rooms, opts = {}) {
    return buildIfc(rooms, opts).text;
  },

  mount(el, opts = {}) {
    render(<App initial={opts.book} host={opts.host} />, el);
    return { unmount: () => render(null, el) };
  },
};

export default interiors;
