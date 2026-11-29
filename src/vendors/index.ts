/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The suppliers a plan can be compared with. A new one is a module with a `Vendor` and a line here. */

import type { PackageId } from '../model.js';
import { ikea } from './ikea.js';
import { waschturm } from './waschturm.js';
import type { Vendor } from './types.js';

export const VENDORS: Vendor[] = [ikea, waschturm];

export const vendorsFor = (pkg: PackageId = 'kueche') => VENDORS.filter((v) => v.scope.includes(pkg));

export type { Vendor, VendorResult, MatchRow, Offer, MatchStatus } from './types.js';
