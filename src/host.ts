/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** What a host viewer may offer the planner when it is mounted inside it. */

import type { Book } from './store.js';

export interface InteriorsHost {
  /** Show this IFC beside the host's own models (a federated model), replacing the last one. */
  showIfc?(text: string, fileName: string): void;
  /** The rooms changed. */
  onChange?(book: Book): void;
}
