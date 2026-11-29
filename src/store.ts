/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The rooms in the page: a set of rooms (kitchen, utility room, bathroom …),
 * one of them open, with undo and redo over all of them, kept in the browser
 * between visits.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { uid, type PackageId, type Project } from './model.js';
import { demoOf, emptyRoom, settingsFor } from './packages/index.js';

const KEY = 'admp-interiors:v2';
const OLD_KEY = 'admp-kuechenplaner:v1';

export interface Book {
  version: 2;
  name: string;
  rooms: Project[];
  active: number;
}

/** A kitchen example, kept for the single-room callers. */
export function demoProject(): Project {
  return demoOf('kueche');
}

export function demoBook(): Book {
  return { version: 2, name: 'Wohnung Beispiel', rooms: [demoOf('kueche'), demoOf('hauswirtschaft'), demoOf('bad')], active: 0 };
}

/** A room read from a file or from storage, with what later versions added. */
export function normalize(p: Project): Project {
  const pkg = p.pkg ?? 'kueche';
  return { ...p, id: p.id ?? uid('r'), pkg, settings: { ...settingsFor(pkg, p.settings?.system ?? 'SMS'), ...p.settings } };
}

function load(): Book {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const b = JSON.parse(raw) as Book;
      if (b && b.version === 2 && b.rooms?.length) return { ...b, rooms: b.rooms.map(normalize), active: Math.min(b.active ?? 0, b.rooms.length - 1) };
    }
    const old = localStorage.getItem(OLD_KEY);
    if (old) {
      const p = JSON.parse(old) as Project;
      if (p && p.version === 1 && p.room?.pts?.length >= 3) return { version: 2, name: p.name || 'Wohnung', rooms: [normalize(p)], active: 0 };
    }
  } catch {
    /* private window or blocked storage: start fresh */
  }
  return demoBook();
}

export interface Store {
  book: Book;
  /** The open room. */
  project: Project;
  /** Change the open room. `transient` changes (a drag in progress) are not undo steps of their own. */
  set: (next: Project | ((p: Project) => Project), opts?: { transient?: boolean }) => void;
  /** Change the whole set of rooms. */
  setBook: (next: Book | ((b: Book) => Book)) => void;
  open: (i: number) => void;
  addRoom: (pkg: PackageId, example?: boolean) => void;
  removeRoom: (i: number) => void;
  /** Ends a run of transient changes as one undo step. */
  commit: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

export function useStore(initial?: Book): Store {
  const [book, setState] = useState<Book>(() => (initial ? { ...initial, rooms: initial.rooms.map(normalize) } : load()));
  const past = useRef<Book[]>([]);
  const future = useRef<Book[]>([]);
  const pending = useRef<Book | null>(null);
  const current = useRef(book);
  current.current = book;
  const [, tick] = useState(0);

  const apply = useCallback((value: Book, transient = false) => {
    const prev = current.current;
    if (value === prev) return;
    if (transient) {
      if (!pending.current) pending.current = prev;
    } else {
      past.current.push(pending.current ?? prev);
      pending.current = null;
      if (past.current.length > 200) past.current.shift();
      future.current = [];
    }
    current.current = value;
    setState(value);
    tick((t) => t + 1);
  }, []);

  const set = useCallback<Store['set']>((next, opts) => {
    const b = current.current;
    const prev = b.rooms[b.active];
    const value = typeof next === 'function' ? next(prev) : next;
    if (value === prev) return;
    const rooms = b.rooms.slice();
    rooms[b.active] = value;
    apply({ ...b, rooms }, opts?.transient);
  }, [apply]);

  const setBook = useCallback<Store['setBook']>((next) => {
    const value = typeof next === 'function' ? next(current.current) : next;
    apply(value);
  }, [apply]);

  const open = useCallback((i: number) => {
    const b = current.current;
    if (i === b.active || i < 0 || i >= b.rooms.length) return;
    // Switching rooms is not an undo step.
    current.current = { ...b, active: i };
    setState(current.current);
    tick((t) => t + 1);
  }, []);

  const addRoom = useCallback((pkg: PackageId, example = true) => {
    const b = current.current;
    const sys = b.rooms[b.active]?.settings.system ?? 'SMS';
    const r = example ? demoOf(pkg, sys) : emptyRoom(pkg, sys);
    const same = b.rooms.filter((x) => x.pkg === pkg).length;
    const room = { ...r, name: same ? `${r.name} ${same + 1}` : r.name };
    apply({ ...b, rooms: [...b.rooms, room], active: b.rooms.length });
  }, [apply]);

  const removeRoom = useCallback((i: number) => {
    const b = current.current;
    if (b.rooms.length <= 1) return;
    const rooms = b.rooms.filter((_, k) => k !== i);
    apply({ ...b, rooms, active: Math.min(b.active > i ? b.active - 1 : b.active, rooms.length - 1) });
  }, [apply]);

  const commit = useCallback(() => {
    if (!pending.current) return;
    past.current.push(pending.current);
    pending.current = null;
    future.current = [];
    tick((t) => t + 1);
  }, []);

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(current.current);
    current.current = prev;
    setState(prev);
    tick((t) => t + 1);
  }, []);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(current.current);
    current.current = next;
    setState(next);
    tick((t) => t + 1);
  }, []);

  useEffect(() => {
    const h = setTimeout(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(book));
      } catch {
        /* storage blocked: the plan lives on in this tab only */
      }
    }, 300);
    return () => clearTimeout(h);
  }, [book]);

  return {
    book,
    project: book.rooms[book.active],
    set,
    setBook,
    open,
    addRoom,
    removeRoom,
    commit,
    undo,
    redo,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
  };
}

export function download(name: string, data: BlobPart, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const fileSafe = (s: string) => s.normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'interiors';
