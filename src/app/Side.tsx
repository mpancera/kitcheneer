/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Left column: project, room, proposal, library, settings. */

import { useState } from 'preact/hooks';
import {
  CATALOG, FRONTS, WORKTOPS, defaultSettings, lRoom, newItem, rectRoom, uid, wallOf,
  type CatalogEntry, type ItemType, type Opening, type Project, type Settings, type System,
} from '../model.js';
import { FORMS, fillGaps, freeSpot, propose, type Form } from '../layout.js';
import { AdmpIcon } from './AdmpIcon.js';
import { dragging, type Mode } from './Plan.js';
import { frontsOf } from './Elevations.js';
import { demoProject, download, fileSafe, type Store } from '../store.js';
import { meshes } from '../geometry.js';
import { readModel, roomFromSpace, type IfcModel } from '../ifcImport.js';

interface Props {
  store: Store;
  mode: Mode;
  setMode: (m: Mode) => void;
  onSelect: (id: string | null) => void;
  selectedId: string | null;
  toast: (s: string) => void;
}

export function Side({ store, mode, setMode, onSelect, selectedId, toast }: Props) {
  const { project, set } = store;
  const { room, settings } = project;
  const [open, setOpen] = useState<Record<string, boolean>>({ raum: false, vorschlag: true, lib: true, einst: false });
  const toggle = (k: string) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const setS = (patch: Partial<Settings>) => set((p) => ({ ...p, settings: { ...p.settings, ...patch } }));

  const doPropose = (f: Form) => {
    const r = propose(project, f);
    set((p) => ({ ...p, items: r.items }));
    onSelect(null);
    toast(r.notes.length ? r.notes.join(' ') : `${FORMS.find((x) => x.key === f)!.label}: ${r.items.length} Elemente gesetzt.`);
  };

  const add = (type: ItemType) => {
    // A free place along the walls, near the selection if there is one.
    const sel = project.items.find((i) => i.id === selectedId);
    const near = sel ? { x: sel.x, y: sel.y } : null;
    const placed = freeSpot(project, newItem(type, settings), near);
    set((p) => ({ ...p, items: [...p.items, placed] }));
    onSelect(placed.id);
  };

  const groups: Array<CatalogEntry['group']> = ['Unterbau', 'Geräte', 'Hochbau', 'Oberbau', 'Clever', 'Schreiner', 'Frei'];

  return (
    <aside class="side">
      <div class="brand">
        <AdmpIcon size={34} />
        <h1>Küchenplaner</h1>
        <p>ADMP · Architektur &amp; Digitale Methoden</p>
      </div>

      <section class="stack">
        <div class="row spread">
          <h3>Projekt</h3>
          <div class="row">
            <button class="small" onClick={store.undo} disabled={!store.canUndo} title="Rückgängig (Ctrl+Z)">↶</button>
            <button class="small" onClick={store.redo} disabled={!store.canRedo} title="Wiederholen (Ctrl+Y)">↷</button>
          </div>
        </div>
        <input value={project.name} onInput={(e) => set((p) => ({ ...p, name: (e.target as HTMLInputElement).value }))} aria-label="Projektname" />
        <div class="row">
          <button class="small" onClick={() => { set(demoProject()); onSelect(null); }}>Beispiel</button>
          <button class="small" onClick={() => { set({ version: 1, name: 'Neue Küche', room: rectRoom(4200, 3400, room), items: [], settings: defaultSettings(settings.system) }); onSelect(null); }}>Neu</button>
          <label class="small" style={{ cursor: 'pointer' }}>
            <span class="chipbtn">Öffnen</span>
            <input type="file" accept=".json,.kueche" style={{ display: 'none' }} onChange={async (e) => {
              const f = (e.target as HTMLInputElement).files?.[0];
              if (!f) return;
              try {
                const p = JSON.parse(await f.text()) as Project;
                if (p.version !== 1 || !p.room) throw new Error('kein Küchenprojekt');
                set({ ...p, settings: { ...defaultSettings(p.settings?.system), ...p.settings } });
                toast(`${f.name} geöffnet.`);
              } catch (err) {
                toast(`Nicht lesbar: ${err instanceof Error ? err.message : String(err)}`);
              }
            }} />
          </label>
          <button class="small" onClick={() => download(`${fileSafe(project.name)}.kueche.json`, JSON.stringify(project, null, 1), 'application/json')}>Speichern</button>
        </div>
      </section>

      <section class="stack">
        <div class="row spread">
          <h3 style={{ cursor: 'pointer' }} onClick={() => toggle('raum')}>{open.raum ? '▾' : '▸'} Raum</h3>
          <div class="seg">
            <button class={mode === 'moebel' ? 'on' : ''} onClick={() => setMode('moebel')}>Möbel</button>
            <button class={mode === 'raum' ? 'on' : ''} onClick={() => { setMode('raum'); setOpen((o) => ({ ...o, raum: true })); }}>Raum</button>
          </div>
        </div>
        {open.raum && <RoomPanel store={store} toast={toast} />}
        {!open.raum && <p class="hint">{room.name} · {room.pts.length} Wände · {room.openings.length} Öffnungen{room.source ? ` · aus ${room.source}` : ''}</p>}
      </section>

      <section class="stack">
        <h3 style={{ cursor: 'pointer' }} onClick={() => toggle('vorschlag')}>{open.vorschlag ? '▾' : '▸'} Vorschlag</h3>
        {open.vorschlag && (
          <>
            <div class="forms">
              {FORMS.map((f) => (
                <button key={f.key} onClick={() => doPropose(f.key)} title={f.hint}>
                  <FormIcon form={f.key} />
                  {f.label}
                </button>
              ))}
              <button onClick={() => {
                const added = fillGaps(project);
                if (!added.length) return toast('Keine Lücken gefunden.');
                set((p) => ({ ...p, items: [...p.items, ...added] }));
                toast(`${added.length} Lücke${added.length > 1 ? 'n' : ''} geschlossen: Passleisten und Schreinerarbeit nach Mass.`);
              }} title="Lücken in den Zeilen mit Passleisten oder Schränken nach Mass füllen">
                <svg width="22" height="16" viewBox="0 0 22 16"><rect x="1" y="4" width="7" height="10" fill="none" stroke="currentColor" /><rect x="14" y="4" width="7" height="10" fill="none" stroke="currentColor" /><rect x="8.5" y="4" width="5" height="10" fill="currentColor" opacity=".35" /></svg>
                Lücken schliessen
              </button>
            </div>
            <p class="hint">Legt eine Küche nach Regeln in den Raum: Spüle unters Fenster, Geschirrspüler daneben, Kochfeld mit Abstellflächen, Hochschränke ans Ende. Danach frei ändern.</p>
          </>
        )}
      </section>

      <section class="stack">
        <h3 style={{ cursor: 'pointer' }} onClick={() => toggle('lib')}>{open.lib ? '▾' : '▸'} Bibliothek {settings.system} {settings.system === 'SMS' ? '55' : '60'}</h3>
        {open.lib && (
          <>
            <div class="lib">
              {groups.map((g) => [
                <div class="libgroup" key={g}>{g === 'Clever' ? 'Clevere Lösungen' : g === 'Schreiner' ? 'Schreinerarbeit nach Mass' : g}</div>,
                ...Object.values(CATALOG)
                  .filter((c) => c.group === g)
                  .map((c) => (
                    <div
                      key={c.type}
                      class="tile"
                      draggable
                      title={`${c.label}: ${c.hint}. Ziehen oder klicken.`}
                      onDragStart={(e) => {
                        dragging.type = c.type;
                        e.dataTransfer?.setData('text/plain', c.type);
                        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onDragEnd={() => (dragging.type = null)}
                      onClick={() => add(c.type)}
                    >
                      <Tile type={c.type} project={project} />
                      <span>{c.label}</span>
                    </div>
                  )),
              ])}
            </div>
            <p class="hint">Ziehen dockt an die nächste Wand und an Nachbarn an, Klick setzt es in den Raum.</p>
          </>
        )}
      </section>

      <section class="stack">
        <h3 style={{ cursor: 'pointer' }} onClick={() => toggle('einst')}>{open.einst ? '▾' : '▸'} Masse und Material</h3>
        {open.einst && <SettingsPanel project={project} setS={setS} set={set} />}
        {!open.einst && (
          <p class="hint">
            {settings.system} · Arbeitshöhe {settings.worktopHeight / 10} cm · {FRONTS.find((f) => f.key === settings.front)?.label} · {WORKTOPS.find((w) => w.key === settings.worktop)?.label}
          </p>
        )}
      </section>
    </aside>
  );
}

function SettingsPanel({ project, setS, set }: { project: Project; setS: (p: Partial<Settings>) => void; set: Store['set'] }) {
  const s = project.settings;
  const num = (k: keyof Settings, label: string) => (
    <label>
      {label}
      <span class="unit" data-unit="cm">
        <input type="number" step={0.5} value={(s[k] as number) / 10} onChange={(e) => setS({ [k]: Math.round(Number((e.target as HTMLInputElement).value) * 10) } as Partial<Settings>)} />
      </span>
    </label>
  );
  const switchSystem = (sys: System) => {
    if (sys === s.system) return;
    // Standard widths follow the system; heights stay.
    const from = s.system;
    set((p) => ({
      ...p,
      settings: { ...p.settings, system: sys, plinthHeight: sys === 'SMS' ? 100 : 140 },
      items: p.items.map((it) => {
        const c = CATALOG[it.type];
        const i = c.widths[from].indexOf(it.w);
        return i >= 0 && !c.custom ? { ...it, w: c.widths[sys][Math.min(i, c.widths[sys].length - 1)] } : it;
      }),
    }));
  };
  return (
    <div class="stack">
      <div class="row spread">
        <span class="small muted">Masssystem</span>
        <div class="seg">
          <button class={s.system === 'SMS' ? 'on' : ''} onClick={() => switchSystem('SMS')} title="Schweizer Masssystem, Raster 55 cm">SMS 55</button>
          <button class={s.system === 'EURO' ? 'on' : ''} onClick={() => switchSystem('EURO')} title="Europäisches Masssystem, Raster 60 cm">EURO 60</button>
        </div>
      </div>
      <p class="hint">Beim Wechsel werden Normbreiten umgerechnet (55 ↔ 60), Masse nach Mass bleiben.</p>
      <div class="grid2">
        {num('worktopHeight', 'Arbeitshöhe')}
        {num('worktopThickness', 'Abdeckung')}
        {num('plinthHeight', 'Sockel')}
        {num('upperBottom', 'UK Oberbau')}
        {num('upperHeight', 'Höhe Oberbau')}
        {num('tallHeight', 'Höhe Hochbau')}
        <label>
          Front
          <select value={s.front} onChange={(e) => setS({ front: (e.target as HTMLSelectElement).value })}>
            {FRONTS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
        </label>
        <label>
          Abdeckung
          <select value={s.worktop} onChange={(e) => setS({ worktop: (e.target as HTMLSelectElement).value })}>
            {WORKTOPS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
        </label>
        {num('clearance', 'Bewegungsfläche')}
        <label>
          Preisniveau
          <select value={s.priceLevel} onChange={(e) => setS({ priceLevel: (e.target as HTMLSelectElement).value as Settings['priceLevel'] })}>
            <option value="basis">Basis</option>
            <option value="mittel">Mittel</option>
            <option value="gehoben">Gehoben</option>
          </select>
        </label>
      </div>
      <label class="check"><input type="checkbox" checked={s.barrierFree} onChange={(e) => setS({ barrierFree: (e.target as HTMLInputElement).checked })} />Hindernisfrei (SIA 500): 1.40 m vor den Zeilen</label>
      <label class="check"><input type="checkbox" checked={!!s.plinthDrawers} onChange={(e) => setS({ plinthDrawers: (e.target as HTMLInputElement).checked })} />Sockelschubladen statt Sockelblende</label>
      <label class="check"><input type="checkbox" checked={!!s.toCeiling} onChange={(e) => setS({ toCeiling: (e.target as HTMLInputElement).checked })} />Hoch- und Oberbau bis an die Decke (Blende)</label>
      <label class="check"><input type="checkbox" checked={!!s.splashback} onChange={(e) => setS({ splashback: (e.target as HTMLInputElement).checked })} />Glasrückwand zwischen Abdeckung und Oberbau</label>
    </div>
  );
}

function RoomPanel({ store, toast }: { store: Store; toast: (s: string) => void }) {
  const { project, set } = store;
  const { room } = project;
  const [model, setModel] = useState<{ m: IfcModel; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const setRoom = (patch: Partial<typeof room>) => set((p) => ({ ...p, room: { ...p.room, ...patch } }));
  const isRect = room.pts.length === 4;
  const xs = room.pts.map((p) => p.x);
  const ys = room.pts.map((p) => p.y);
  const W = Math.max(...xs) - Math.min(...xs);
  const D = Math.max(...ys) - Math.min(...ys);

  const setWallLength = (i: number, len: number) => {
    const n = room.pts.length;
    const wl = wallOf(room, i);
    const delta = len - wl.length;
    const next = wallOf(room, (i + 1) % n);
    const perpendicular = Math.abs(next.u.x * wl.u.x + next.u.y * wl.u.y) < 0.01;
    const moved = new Set([(i + 1) % n, ...(perpendicular ? [(i + 2) % n] : [])]);
    set((p) => ({ ...p, room: { ...p.room, pts: p.room.pts.map((q, k) => (moved.has(k) ? { x: Math.round(q.x + wl.u.x * delta), y: Math.round(q.y + wl.u.y * delta) } : q)) } }));
  };

  const addOpening = (kind: Opening['kind']) => {
    // On the longest wall without an opening.
    const n = room.pts.length;
    let best = 0;
    let bl = -1;
    for (let i = 0; i < n; i++) {
      const l = wallOf(room, i).length - room.openings.filter((o) => o.wall === i).reduce((a, o) => a + o.width, 0);
      if (l > bl) {
        bl = l;
        best = i;
      }
    }
    const wl = wallOf(room, best);
    const width = kind === 'tuer' ? 900 : 1200;
    const op: Opening = { id: uid('o'), kind, wall: best, offset: Math.round((wl.length - width) / 2 / 10) * 10, width, sill: kind === 'tuer' ? 0 : 1000, height: kind === 'tuer' ? 2100 : 1300, ...(kind === 'tuer' ? { hinge: 'a' as const, inward: true } : {}) };
    setRoom({ openings: [...room.openings, op] });
  };

  const loadIfc = async (f: File) => {
    setBusy(true);
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const ms = await meshes(bytes);
      const text = new TextDecoder('latin1').decode(bytes);
      const m = readModel(text, ms);
      if (!m.spaces.length) toast('Im IFC sind keine Räume (IfcSpace) mit Geometrie.');
      setModel({ m, name: f.name });
    } catch (err) {
      toast(`IFC nicht lesbar: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="stack">
      <div class="grid2">
        <label>Name<input value={room.name} onInput={(e) => setRoom({ name: (e.target as HTMLInputElement).value })} /></label>
        <label>Raumhöhe<span class="unit" data-unit="cm"><input type="number" value={room.height / 10} onChange={(e) => setRoom({ height: Number((e.target as HTMLInputElement).value) * 10 })} /></span></label>
        {isRect && (
          <>
            <label>Breite<span class="unit" data-unit="cm"><input type="number" value={W / 10} onChange={(e) => setWallLength(0, Number((e.target as HTMLInputElement).value) * 10)} /></span></label>
            <label>Tiefe<span class="unit" data-unit="cm"><input type="number" value={D / 10} onChange={(e) => setWallLength(1, Number((e.target as HTMLInputElement).value) * 10)} /></span></label>
          </>
        )}
      </div>
      {!isRect && (
        <div class="grid2">
          {room.pts.map((_, i) => (
            <label key={i}>
              Wand {i + 1}
              <span class="unit" data-unit="cm"><input type="number" value={Math.round(wallOf(room, i).length) / 10} onChange={(e) => setWallLength(i, Number((e.target as HTMLInputElement).value) * 10)} /></span>
            </label>
          ))}
        </div>
      )}
      <div class="row">
        <button class="small" onClick={() => setRoom(rectRoom(4200, 3400, room))}>Rechteck</button>
        <button class="small" onClick={() => setRoom(lRoom(room))}>L-Raum</button>
        <button class="small" onClick={() => addOpening('fenster')}>+ Fenster</button>
        <button class="small" onClick={() => addOpening('tuer')}>+ Türe</button>
      </div>
      {room.openings.map((o) => (
        <div key={o.id} class="grid2" style={{ gridTemplateColumns: '1fr 1fr 1fr auto', alignItems: 'end' }}>
          <label>{o.kind === 'tuer' ? 'Türe' : 'Fenster'} W{o.wall + 1}<span class="unit" data-unit="cm"><input type="number" value={o.width / 10} onChange={(e) => setRoom({ openings: room.openings.map((x) => (x.id === o.id ? { ...x, width: Number((e.target as HTMLInputElement).value) * 10 } : x)) })} /></span></label>
          {o.kind === 'fenster' ? (
            <label>Brüstung<span class="unit" data-unit="cm"><input type="number" value={o.sill / 10} onChange={(e) => setRoom({ openings: room.openings.map((x) => (x.id === o.id ? { ...x, sill: Number((e.target as HTMLInputElement).value) * 10 } : x)) })} /></span></label>
          ) : (
            <label>Anschlag<select value={`${o.hinge}${o.inward === false ? 'o' : 'i'}`} onChange={(e) => {
              const v = (e.target as HTMLSelectElement).value;
              setRoom({ openings: room.openings.map((x) => (x.id === o.id ? { ...x, hinge: v[0] as 'a' | 'b', inward: v[1] === 'i' } : x)) });
            }}>
              <option value="ai">links, innen</option>
              <option value="bi">rechts, innen</option>
              <option value="ao">links, aussen</option>
              <option value="bo">rechts, aussen</option>
            </select></label>
          )}
          <label>Höhe<span class="unit" data-unit="cm"><input type="number" value={o.height / 10} onChange={(e) => setRoom({ openings: room.openings.map((x) => (x.id === o.id ? { ...x, height: Number((e.target as HTMLInputElement).value) * 10 } : x)) })} /></span></label>
          <button class="small" title="Entfernen" onClick={() => setRoom({ openings: room.openings.filter((x) => x.id !== o.id) })}>×</button>
        </div>
      ))}
      <div class="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
        <label class="small" style={{ cursor: 'pointer' }}>
          <span class="chipbtn">{busy ? 'ifc-lite liest …' : 'Raum aus IFC laden'}</span>
          <input type="file" accept=".ifc" style={{ display: 'none' }} onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) loadIfc(f); }} />
        </label>
        <p class="hint">Ein Architekturmodell öffnen und einen Raum wählen: ifc-lite liest die Grundfläche, Fenster und Türen werden zu Öffnungen. Die Datei bleibt im Browser.</p>
        {model && (
          <div class="spaces">
            {model.m.spaces.map((sp) => (
              <button key={sp.expressId} class="small" onClick={() => {
                const r = roomFromSpace(model.m, sp.expressId, model.name);
                if (!r) return toast('Für diesen Raum fand ifc-lite keine Grundfläche.');
                set((p) => ({ ...p, room: r, items: [] }));
                toast(`${r.name}: ${r.pts.length} Wände, ${r.openings.length} Öffnungen übernommen. Jetzt einen Vorschlag wählen.`);
              }}>
                <span>{sp.name} {sp.longName}</span>
                <span class="muted mono">{sp.area.toFixed(1)} m²</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Tile({ type, project }: { type: ItemType; project: Project }) {
  const it = newItem(type, project.settings);
  const c = CATALOG[type];
  const fronts = frontsOf(it, project);
  const s = project.settings;
  const top = c.band === 'ober' || c.band === 'frei' ? Math.max(1, ...fronts.map((f) => f.z1), (c.z ?? 0) + (c.height ?? 0)) : c.band === 'hoch' ? s.tallHeight : s.worktopHeight;
  const bottom = c.band === 'ober' || type === 'blende' ? Math.min(...fronts.map((f) => f.z0), c.z ?? 1e9) : 0;
  const w = it.w;
  const H = Math.max(top - bottom, 1);
  const k = Math.min(40 / w, 28 / H);
  const ox = (44 - w * k) / 2;
  const oy = (32 - H * k) / 2;
  const X = (x: number) => ox + x * k;
  const Y = (z: number) => oy + (top - z) * k;
  return (
    <svg viewBox="0 0 44 32">
      <rect x={X(0)} y={Y(top)} width={w * k} height={H * k} fill="none" stroke="currentColor" stroke-width="0.8" />
      {c.band !== 'ober' && c.band !== 'frei' && <line x1={X(0)} y1={Y(s.plinthHeight)} x2={X(w)} y2={Y(s.plinthHeight)} stroke="currentColor" stroke-width="0.6" />}
      {fronts.map((f, i) => (
        <rect key={i} x={X(f.x0) + 0.6} y={Y(f.z1) + 0.6} width={Math.max(0.5, (f.x1 - f.x0) * k - 1.2)} height={Math.max(0.5, (f.z1 - f.z0) * k - 1.2)} fill={f.kind === 'glass' ? 'currentColor' : f.kind === 'steel' || f.kind === 'open' ? 'currentColor' : 'none'} fill-opacity={f.kind === 'glass' ? 0.75 : 0.18} stroke="currentColor" stroke-width="0.5" />
      ))}
      {(type === 'spuele' || type.startsWith('kochfeld') || type === 'backofen') && <line x1={X(0)} y1={Y(top) - 1.2} x2={X(w)} y2={Y(top) - 1.2} stroke="currentColor" stroke-width="1.6" />}
      {c.custom && <text x="40" y="8" font-size="7" text-anchor="end" fill="currentColor">↔</text>}
    </svg>
  );
}

function FormIcon({ form }: { form: Form }) {
  const p: Record<Form, string> = {
    zeile: 'M2 3h18v4H2z',
    zweizeilig: 'M2 2h18v4H2zM2 12h18v4H2z',
    l: 'M2 2h18v4H6v10H2z',
    u: 'M2 2h18v14h-4V6H6v10H2z',
    insel: 'M2 2h18v4H6v10H2zM10 10h8v4h-8z',
  };
  return (
    <svg width="22" height="18" viewBox="0 0 22 18">
      <path d={p[form]} fill="currentColor" fill-opacity=".25" stroke="currentColor" stroke-width="1" />
    </svg>
  );
}
