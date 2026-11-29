/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * A room package: everything a kind of room brings to the planner. The core
 * (room, snapping, worktop, IFC writer, 3D) is the same for all; a package
 * adds its library, its proposals and its rules. A new room type is a new
 * package, not a change in the core.
 */

import type { Item, ItemType, PackageId, Project, Settings, System } from '../model.js';
import type { Push } from '../checks.js';

export interface ProposalForm {
  key: string;
  label: string;
  hint: string;
  /** SVG path in a 22 × 18 box. */
  icon: string;
}

export interface LibraryGroup {
  label: string;
  types: ItemType[];
}

export interface RoomPackage {
  id: PackageId;
  /** Name in the interface, e.g. «Bad». */
  label: string;
  /** Default name of a new room. */
  roomName: string;
  /** One line on what the package plans. */
  intro: string;
  library: LibraryGroup[];
  forms: ProposalForm[];
  /** A sentence under the proposals: the rules they follow. */
  formsHint: string;
  /** Elements for the room; settings the form implies (barrier-free, say). */
  propose(project: Project, form: string): { items: Item[]; notes: string[]; settings?: Partial<Settings> };
  /** The package's own rules; the core rules run for every room. */
  rules(project: Project, push: Push): void;
  settings(system: System): Settings;
  /** Property set the IFC writes for its elements. */
  pset: string;
  /** BKP number and title for the furniture of this room. */
  bkp: [string, string];
  /** Gaps in runs are closed by joinery (kitchen, utility room). */
  fillsGaps: boolean;
  /** Which settings the panel shows. */
  show: { system: boolean; plinth: boolean; upper: boolean; tall: boolean; kitchenOptions: boolean; worktopLabel: string };
  /** Words in a space name that point to this package (for IFC import). */
  names: RegExp;
}
