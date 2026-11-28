/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useStore } from '../store.js';
import { check, type Finding } from '../checks.js';
import { buildIfc } from '../ifc.js';
import { bom, chf } from '../bom.js';
import { dirOf, left, uid } from '../model.js';
import { Plan, type Mode } from './Plan.js';
import { View3D } from './View3D.js';
import { Elevations } from './Elevations.js';
import { Side } from './Side.js';
import { Inspector } from './Inspector.js';
import { BomSheet, IfcSheet } from './Sheets.js';

type Tab = 'plan' | 'ansichten' | '3d' | 'liste' | 'ifc';

export function App() {
  const store = useStore();
  const { project, set } = store;
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('plan');
  const [mode, setMode] = useState<Mode>('moebel');
  const [split, setSplit] = useState(true);
  const [layers, setLayers] = useState({ dims: true, labels: true, triangle: true, upper: true });
  const [focus, setFocus] = useState<Finding | null>(null);
  const [msg, setMsg] = useState('');
  const toastTimer = useRef(0);
  const toast = (s: string) => {
    setMsg(s);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setMsg(''), 5200);
  };

  const findings = useMemo(() => check(project), [project]);
  const ifc = useMemo(() => buildIfc(project), [project]);
  const total = useMemo(() => bom(project).total, [project]);
  useEffect(() => setFocus(null), [project.items.length]);
  const fitKey = `${project.room.pts.length}|${project.room.source ?? ''}|${project.room.pts.map((p) => `${p.x},${p.y}`).join(';').length}|${tab}|${split}`;

  // Keyboard: delete, rotate, duplicate, nudge, undo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) store.redo();
        else store.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        store.redo();
        return;
      }
      const it = project.items.find((i) => i.id === selected);
      if (!it) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        set((p) => ({ ...p, items: p.items.filter((x) => x.id !== it.id) }));
        setSelected(null);
      } else if (e.key === 'Escape') setSelected(null);
      else if (e.key.toLowerCase() === 'r' && !mod) set((p) => ({ ...p, items: p.items.map((x) => (x.id === it.id ? { ...x, rot: (x.rot + 90) % 360 } : x)) }));
      else if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        const u = dirOf(it.rot);
        const copy = { ...it, id: uid('k'), x: Math.round(it.x + u.x * it.w), y: Math.round(it.y + u.y * it.w) };
        set((p) => ({ ...p, items: [...p.items, copy] }));
        setSelected(copy.id);
      } else if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        const step = e.shiftKey ? 100 : 10;
        // Along the element: left/right move along its width, up/down along its depth.
        const u = dirOf(it.rot);
        const n = left(u);
        const v = { ArrowRight: u, ArrowLeft: { x: -u.x, y: -u.y }, ArrowUp: { x: -n.x, y: -n.y }, ArrowDown: n }[e.key as 'ArrowRight']!;
        set((p) => ({ ...p, items: p.items.map((x) => (x.id === it.id ? { ...x, x: Math.round(x.x + v.x * step), y: Math.round(x.y + v.y * step) } : x)) }));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [project, selected]);

  const plan = <Plan store={store} selected={selected} onSelect={setSelected} mode={mode} findings={findings} focus={focus} layers={layers} fitKey={fitKey} />;
  const bad = findings.filter((f) => f.severity === 'bad').length;
  const warn = findings.filter((f) => f.severity === 'warn').length;

  return (
    <div class="layout">
      <Side store={store} mode={mode} setMode={setMode} onSelect={setSelected} selectedId={selected} toast={toast} />
      <main class="main">
        <nav class="tabs">
          {(
            [
              ['plan', 'Grundriss'],
              ['ansichten', 'Ansichten'],
              ['3d', '3D'],
              ['liste', 'Stückliste'],
              ['ifc', 'IFC'],
            ] as Array<[Tab, string]>
          ).map(([k, l]) => (
            <button key={k} class={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              {l}
            </button>
          ))}
          <span class="grow" />
          <span class="meta">
            <span title="Fehler und Hinweise der Prüfung">
              <i class="dot" style={{ background: bad ? 'var(--bad)' : warn ? 'var(--warn)' : 'var(--ok)', marginRight: 5 }} />
              {bad ? `${bad} Fehler` : warn ? `${warn} Hinweise` : 'geprüft'}
            </span>
            <span>{chf(total)}</span>
          </span>
        </nav>
        <div class="content">
          {tab === 'plan' && (
            <>
              {split ? (
                <div class="split">
                  <div>{plan}</div>
                  <div><View3D ifc={ifc} selected={selected} onSelect={setSelected} compact /></div>
                </div>
              ) : (
                plan
              )}
              <div class="overlay">
                <div class="seg">
                  <button class={layers.dims ? 'on' : ''} onClick={() => setLayers({ ...layers, dims: !layers.dims })}>Masse</button>
                  <button class={layers.labels ? 'on' : ''} onClick={() => setLayers({ ...layers, labels: !layers.labels })}>Kürzel</button>
                  <button class={layers.triangle ? 'on' : ''} onClick={() => setLayers({ ...layers, triangle: !layers.triangle })}>Arbeitsdreieck</button>
                  <button class={layers.upper ? 'on' : ''} onClick={() => setLayers({ ...layers, upper: !layers.upper })}>Oberbau</button>
                </div>
                <button class={split ? 'on' : ''} onClick={() => setSplit(!split)} title="3D daneben zeigen">{split ? '3D ausblenden' : '3D daneben'}</button>
              </div>
            </>
          )}
          {tab === 'ansichten' && <Elevations project={project} selected={selected} onSelect={setSelected} />}
          {tab === '3d' && <View3D ifc={ifc} selected={selected} onSelect={setSelected} />}
          {tab === 'liste' && <BomSheet project={project} onSelect={setSelected} />}
          {tab === 'ifc' && <IfcSheet project={project} ifc={ifc} />}
        </div>
      </main>
      <Inspector store={store} selected={selected} onSelect={setSelected} findings={findings} focus={focus} setFocus={setFocus} />
      {msg && <div class="toast" onClick={() => setMsg('')}>{msg}</div>}
    </div>
  );
}
