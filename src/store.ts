/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The project in the page: undo and redo, kept in the browser between visits. */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { defaultSettings, demoRoom, type Project } from './model.js';
import { propose } from './layout.js';

const KEY = 'admp-kuechenplaner:v1';

export function demoProject(): Project {
  const p: Project = { version: 1, name: 'Küche Beispiel', room: demoRoom(), items: [], settings: defaultSettings('SMS') };
  p.items = propose(p, 'insel').items;
  return p;
}

function load(): Project {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Project;
      if (p && p.version === 1 && p.room?.pts?.length >= 3) return { ...p, settings: { ...defaultSettings(p.settings?.system), ...p.settings } };
    }
  } catch {
    /* private window or blocked storage: start fresh */
  }
  return demoProject();
}

export interface Store {
  project: Project;
  /** Change the project. `transient` changes (a drag in progress) are not undo steps of their own. */
  set: (next: Project | ((p: Project) => Project), opts?: { transient?: boolean }) => void;
  /** Ends a run of transient changes as one undo step. */
  commit: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

export function useStore(): Store {
  const [project, setProject] = useState<Project>(load);
  const past = useRef<Project[]>([]);
  const future = useRef<Project[]>([]);
  const pending = useRef<Project | null>(null);
  const current = useRef(project);
  current.current = project;
  const [, tick] = useState(0);

  const set = useCallback<Store['set']>((next, opts) => {
    const prev = current.current;
    const value = typeof next === 'function' ? next(prev) : next;
    if (value === prev) return;
    if (opts?.transient) {
      if (!pending.current) pending.current = prev;
    } else {
      past.current.push(pending.current ?? prev);
      pending.current = null;
      if (past.current.length > 200) past.current.shift();
      future.current = [];
    }
    current.current = value;
    setProject(value);
    tick((t) => t + 1);
  }, []);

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
    setProject(prev);
    tick((t) => t + 1);
  }, []);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(current.current);
    current.current = next;
    setProject(next);
    tick((t) => t + 1);
  }, []);

  useEffect(() => {
    const h = setTimeout(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(project));
      } catch {
        /* storage blocked: the plan lives on in this tab only */
      }
    }, 300);
    return () => clearTimeout(h);
  }, [project]);

  return { project, set, commit, undo, redo, canUndo: past.current.length > 0, canRedo: future.current.length > 0 };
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

export const fileSafe = (s: string) => s.normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'kueche';
