/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The room packages and what runs across all of them. */

import { defaultSettings, demoRoom, uid, type PackageId, type Project, type System } from '../model.js';
import { collector, coreRules, type Finding } from '../checks.js';
import { kueche } from './kueche.js';
import { hauswirtschaft } from './hauswirtschaft.js';
import { bad } from './bad.js';
import type { RoomPackage } from './types.js';

export type { RoomPackage } from './types.js';

export const PACKAGES: Record<PackageId, RoomPackage> = { kueche, hauswirtschaft, bad };
export const PACKAGE_ORDER: PackageId[] = ['kueche', 'hauswirtschaft', 'bad'];

export const pkgOf = (p: Pick<Project, 'pkg'>): RoomPackage => PACKAGES[p.pkg ?? 'kueche'];

/** All rules for a room: the core ones and its package's. */
export function check(p: Project): Finding[] {
  const { out, push } = collector();
  coreRules(p, push);
  pkgOf(p).rules(p, push);
  return out;
}

/** An empty room of a package. */
export function emptyRoom(pkg: PackageId, system: System = 'SMS'): Project {
  const P = PACKAGES[pkg];
  return { version: 1, id: uid('r'), pkg, name: P.roomName, room: demoRoom(pkg), items: [], settings: P.settings(system) };
}

/** A room of a package with its first proposal laid in. */
export function demoOf(pkg: PackageId, system: System = 'SMS'): Project {
  const p = emptyRoom(pkg, system);
  const form = pkg === 'kueche' ? 'insel' : PACKAGES[pkg].forms[0].key;
  const r = PACKAGES[pkg].propose(p, form);
  return { ...p, name: `${P(pkg).roomName} Beispiel`, items: r.items, settings: { ...p.settings, ...r.settings } };
}
const P = (pkg: PackageId) => PACKAGES[pkg];

/** The package a space name points to, kitchen if none does. */
export function guessPackage(name: string): PackageId {
  for (const id of ['bad', 'hauswirtschaft', 'kueche'] as PackageId[]) if (PACKAGES[id].names.test(name)) return id;
  return 'kueche';
}

/** Settings for a room of another package, keeping the measure system. */
export function settingsFor(pkg: PackageId, system: System) {
  return PACKAGES[pkg]?.settings(system) ?? defaultSettings(system);
}
