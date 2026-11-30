/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** Right column: the selected element, the checks, the running total. */

import { CATALOG, bandOf, uid, zRange, type Item, type ItemType } from '../model.js';
import type { Finding } from '../checks.js';
import { pkgOf } from '../packages/index.js';
import { bom, chf, priceOf } from '../bom.js';
import type { Store } from '../store.js';
import { useMemo } from 'preact/hooks';

interface Props {
  store: Store;
  selected: string | null;
  onSelect: (id: string | null) => void;
  findings: Finding[];
  focus: Finding | null;
  setFocus: (f: Finding | null) => void;
}

const SEV = { bad: 0, warn: 1, info: 2, ok: 3 } as const;

export function Inspector({ store, selected, onSelect, findings, focus, setFocus }: Props) {
  const { project } = store;
  const it = project.items.find((i) => i.id === selected) ?? null;
  const total = useMemo(() => bom(project), [project]);
  const sorted = [...findings].sort((a, b) => SEV[a.severity] - SEV[b.severity]);
  const n = (s: Finding['severity']) => findings.filter((f) => f.severity === s).length;
  return (
    <aside class="inspector">
      {it ? <Selected it={it} store={store} onSelect={onSelect} /> : (
        <div class="stack">
          <h3>Auswahl</h3>
          <p class="hint">Ein Element im Grundriss, in einer Ansicht oder im 3D anklicken. <span class="kbd">Entf</span> löscht, <span class="kbd">R</span> dreht, <span class="kbd">Ctrl D</span> verdoppelt, Pfeile schieben um 1 cm (mit Shift 10 cm).</p>
        </div>
      )}

      <section class="stack">
        <div class="row spread">
          <h3>Prüfung</h3>
          <div class="score">
            <span title="Fehler"><i class="dot" style={{ background: 'var(--bad)' }} />{n('bad')}</span>
            <span title="Hinweise"><i class="dot" style={{ background: 'var(--warn)' }} />{n('warn')}</span>
            <span title="Erfüllt"><i class="dot" style={{ background: 'var(--ok)' }} />{n('ok')}</span>
          </div>
        </div>
        <div class="findings">
          {sorted.map((f) => (
            <div
              key={f.id}
              class={`finding ${f.severity} ${focus?.id === f.id ? 'on' : ''}`}
              onClick={() => {
                setFocus(focus?.id === f.id ? null : f);
                if (f.items[0]) onSelect(f.items[0]);
              }}
            >
              <i />
              <div>
                <b>{f.rule}</b>
                {f.text}
              </div>
            </div>
          ))}
          {!findings.length && <p class="hint">Nichts zu prüfen.</p>}
        </div>
        <p class="hint">Richtwerte aus gängigen Planungshilfen, keine Normtexte. Klick zeigt das Element und die Strecke im Plan.</p>
      </section>

      <section class="stack">
        <h3>Kosten</h3>
        <div class="total">
          <span class="muted small">Richtpreis inkl. Montage und MWST</span>
          <strong>{chf(total.total)}</strong>
        </div>
        <p class="hint">{project.items.length} Elemente · {(total.worktop / 1000).toFixed(2)} m Abdeckung · {total.fronts} Fronten. Einzelheiten unter «Stückliste».</p>
      </section>
    </aside>
  );
}

function Selected({ it, store, onSelect }: { it: Item; store: Store; onSelect: (id: string | null) => void }) {
  const { project, set } = store;
  const s = project.settings;
  const c = CATALOG[it.type];
  const band = bandOf(it);
  const [z0, z1] = zRange(it, s);
  const patch = (p: Partial<Item>) => set((pr) => ({ ...pr, items: pr.items.map((x) => (x.id === it.id ? { ...x, ...p } : x)) }));
  const offered = new Set<ItemType>([...pkgOf(project).library.flatMap((g) => g.types), it.type]);
  const sameBand = [...offered].filter((t) => CATALOG[t].band === band || (band !== 'frei' && CATALOG[t].band !== 'frei' && CATALOG[t].band !== 'ober' && band !== 'ober'));
  const widths = [...new Set([...c.widths[s.system], it.w])].sort((a, b) => a - b);
  const free = c.custom || c.band === 'frei' || c.band === 'ober';
  return (
    <div class="sel">
      <h2>
        <span class="tag">{c.short}</span>
        {it.label || c.label}
      </h2>
      <p class="hint">{c.hint}</p>
      <div class="grid2">
        <label>
          Typ
          <select value={it.type} onChange={(e) => {
            const type = (e.target as HTMLSelectElement).value as ItemType;
            const nc = CATALOG[type];
            patch({ type, w: nc.widths[s.system].includes(it.w) || nc.custom ? it.w : nc.widths[s.system][0], h: undefined, z: undefined, front: nc.custom ? it.front ?? 'tuer' : undefined });
          }}>
            {sameBand.map((t) => <option key={t} value={t}>{CATALOG[t].label}</option>)}
          </select>
        </label>
        <label>
          Breite
          {c.custom ? (
            <span class="unit" data-unit="cm"><input type="number" step={0.5} min={5} value={it.w / 10} onChange={(e) => patch({ w: Math.max(50, Math.round(Number((e.target as HTMLInputElement).value) * 10)) })} /></span>
          ) : (
            <select value={it.w} onChange={(e) => patch({ w: Number((e.target as HTMLSelectElement).value) })}>
              {widths.map((w) => <option key={w} value={w}>{w / 10} cm</option>)}
            </select>
          )}
        </label>
        <label>
          Tiefe
          <span class="unit" data-unit="cm"><input type="number" step={0.5} value={it.d / 10} disabled={!free && !c.custom && band !== 'unter'} onChange={(e) => patch({ d: Math.max(10, Math.round(Number((e.target as HTMLInputElement).value) * 10)) })} /></span>
        </label>
        <label>
          Höhe
          <span class="unit" data-unit="cm"><input type="number" step={0.5} value={(z1 - z0) / 10} disabled={band === 'unter'} onChange={(e) => patch({ h: Math.round(Number((e.target as HTMLInputElement).value) * 10), z: z0 })} /></span>
        </label>
        {(band === 'ober' || band === 'wand' || it.type === 'blende' || it.type === 'sitzbank' || (band === 'hoch' && c.z !== undefined)) && (
          <label>
            Unterkante
            <span class="unit" data-unit="cm"><input type="number" step={0.5} value={z0 / 10} onChange={(e) => patch({ z: Math.round(Number((e.target as HTMLInputElement).value) * 10), h: z1 - z0 })} /></span>
          </label>
        )}
        {c.custom && (
          <label>
            Front
            <select value={it.front ?? 'tuer'} onChange={(e) => patch({ front: (e.target as HTMLSelectElement).value as Item['front'] })}>
              <option value="tuer">Türe</option>
              <option value="schubladen">Schubladen</option>
              <option value="offen">Offen mit Tablaren</option>
              <option value="blende">Blende fest</option>
            </select>
          </label>
        )}
        {(it.type === 'eckschrank' || it.type === 'eckvorrat') && (
          <label>
            Ecke
            <select value={it.fronts === 1 ? 'l' : 'r'} onChange={(e) => patch({ fronts: (e.target as HTMLSelectElement).value === 'l' ? 1 : 0 })}>
              <option value="r">rechts</option>
              <option value="l">links</option>
            </select>
          </label>
        )}
        <label style={{ gridColumn: '1 / -1' }}>
          Bezeichnung
          <input value={it.label ?? ''} placeholder={c.label} onInput={(e) => patch({ label: (e.target as HTMLInputElement).value || undefined })} />
        </label>
        {c.custom && (
          <label style={{ gridColumn: '1 / -1' }}>
            Notiz für den Schreiner
            <input value={it.note ?? ''} placeholder="z. B. Nische zwischen Pfeiler und Fenster, Wand nicht im Lot" onInput={(e) => patch({ note: (e.target as HTMLInputElement).value || undefined })} />
          </label>
        )}
      </div>
      <div class="row">
        <button class="small" onClick={() => patch({ rot: (it.rot + 90) % 360 })} title="R">Drehen</button>
        <button class="small" onClick={() => {
          const u = { x: Math.cos((it.rot * Math.PI) / 180), y: Math.sin((it.rot * Math.PI) / 180) };
          const copy = { ...it, id: uid('k'), x: Math.round(it.x + u.x * it.w), y: Math.round(it.y + u.y * it.w) };
          set((pr) => ({ ...pr, items: [...pr.items, copy] }));
          onSelect(copy.id);
        }} title="Ctrl D">Verdoppeln</button>
        <button class="small bad" onClick={() => { set((pr) => ({ ...pr, items: pr.items.filter((x) => x.id !== it.id) })); onSelect(null); }} title="Entf">Löschen</button>
        <span style={{ flex: 1 }} />
        <span class="mono small">{Math.round(priceOf(it, s) / 5) * 5} CHF</span>
      </div>
      <p class="hint mono">IFC: {c.ifc.entity.replace('IFC', 'Ifc')} · {c.ifc.predefined}{c.custom ? ' · Schreinerarbeit' : ''}</p>
    </div>
  );
}
