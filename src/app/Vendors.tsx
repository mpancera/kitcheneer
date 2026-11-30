/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The plan next to what suppliers sell: what fits, what changes, where to buy, and a variant on their sizes. */

import { useMemo, useState } from 'preact/hooks';
import type { Project } from '../model.js';
import { vendorsFor, type MatchStatus, type Offer, type Vendor } from '../vendors/index.js';

const cmTxt = (mm: number) => `${Math.round(mm / 10)}`;
const STATUS: Record<MatchStatus, { label: string; color: string }> = {
  passt: { label: 'passt', color: 'var(--ok)' },
  anpassen: { label: 'anpassen', color: 'var(--warn)' },
  fehlt: { label: 'fehlt', color: 'var(--muted, #8a8d82)' },
};
const money = (o: Offer) => (o.price ? `${o.price.currency} ${o.price.amount.toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '');

function OfferCell({ o }: { o: Offer }) {
  return (
    <>
      <a href={o.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>{o.name}</a>
      {o.article && <span class="muted mono small"> {o.article}</span>}
      <div class="muted mono small">{cmTxt(o.w)} × {cmTxt(o.d)} × {cmTxt(o.h)}{o.price ? ` · ${money(o)}` : ''}</div>
    </>
  );
}

function VendorCard({ v, project, onSelect, onVariant }: { v: Vendor; project: Project; onSelect: (id: string) => void; onVariant: (p: Project, changes: string[]) => void }) {
  const r = useMemo(() => v.match(project), [v, project]);
  const n = (s: MatchStatus) => r.rows.filter((x) => x.status === s).length;
  const adapted = useMemo(() => (v.adapt ? v.adapt(project) : null), [v, project]);
  const [open, setOpen] = useState(false);
  return (
    <div class="page vendor">
      <div class="row spread">
        <div>
          <h2><a href={v.site} target="_blank" rel="noopener noreferrer">{v.name}</a></h2>
          <p class="hint">{v.about}</p>
        </div>
        <div class="row noprint">
          {r.rows.length > 0 && (
            <span class="meta small">
              {(['passt', 'anpassen', 'fehlt'] as MatchStatus[]).filter((s) => n(s)).map((s) => (
                <span key={s} style={{ marginLeft: 10 }}><i class="dot" style={{ background: STATUS[s].color, marginRight: 4 }} />{n(s)} {STATUS[s].label}</span>
              ))}
            </span>
          )}
          {adapted && adapted.changes.length > 0 && (
            <button onClick={() => onVariant(adapted.project, adapted.changes)} title={adapted.changes.join('\n')}>Variante {v.name} anlegen</button>
          )}
        </div>
      </div>
      {r.rows.length === 0 ? (
        <p class="hint">In diesem Raum ist nichts geplant, wofür {v.name} etwas anbietet.</p>
      ) : (
        <>
          {r.system.length > 0 && (
            <ul class="vendor-system">
              {r.system.map((s) => <li key={s}>{s}</li>)}
            </ul>
          )}
          <table class="bom vendor-table">
            <thead>
              <tr>
                <th />
                <th>Geplant · B × T × H cm</th>
                <th>Bei {v.name}</th>
                <th>Abweichung und Wege</th>
              </tr>
            </thead>
            <tbody>
              {r.rows.map((row, k) => (
                <tr key={k} onClick={() => row.ids[0] && onSelect(row.ids[0])} style={{ cursor: 'pointer' }}>
                  <td title={STATUS[row.status].label}><i class="dot" style={{ background: STATUS[row.status].color }} /></td>
                  <td>{row.planned}</td>
                  <td>
                    {row.offer ? <OfferCell o={row.offer} /> : <span class="muted">nicht im Sortiment</span>}
                    {row.alternatives?.length ? (
                      <div class="small" style={{ marginTop: 4 }}>
                        <span class="muted">oder </span>
                        {row.alternatives.map((a, i) => (
                          <span key={i}>{i > 0 && <span class="muted"> · </span>}<a href={a.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>{a.name}</a> <span class="muted mono">{cmTxt(a.w)}×{cmTxt(a.h)}{a.price ? ` ${money(a)}` : ''}</span></span>
                        ))}
                      </div>
                    ) : null}
                  </td>
                  <td class="small">{row.notes.join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {r.elsewhere.length > 0 && <p class="hint" style={{ marginTop: 8 }}>Nicht bei {v.name}: {r.elsewhere.join(' · ')}</p>}
          {adapted && adapted.changes.length > 0 && (
            <p class="hint noprint">
              <button class="small ghost" onClick={() => setOpen(!open)}>{open ? '▾' : '▸'} Was die Variante ändert ({adapted.changes.length})</button>
              {open && <span> {adapted.changes.join(' · ')}</span>}
            </p>
          )}
        </>
      )}
      <p class="hint small" style={{ marginTop: 8 }}>Quelle: {v.source}, Stand {new Date(v.asOf).toLocaleDateString('de-CH')}. Preise und Lieferbarkeit gelten im Shop, der Link öffnet ihn.</p>
    </div>
  );
}

export function VendorSheet({ project, onSelect, onVariant }: { project: Project; onSelect: (id: string) => void; onVariant: (p: Project, changes: string[]) => void }) {
  const vendors = vendorsFor(project.pkg);
  return (
    <div class="sheet">
      <div class="page">
        <h2>Abgleich mit Anbietern</h2>
        <p class="hint">
          {project.name}: Welche Elemente es fertig zu kaufen gibt, in welchem Mass, und was sich dafür an der Planung ändert. «Variante anlegen» legt den Raum ein zweites Mal an, auf die Masse des Anbieters gebracht, zum Vergleichen in Plan, 3D und Stückliste.
        </p>
      </div>
      {vendors.map((v) => <VendorCard key={v.id} v={v} project={project} onSelect={onSelect} onVariant={onVariant} />)}
      {!vendors.length && <div class="page"><p class="hint">Für diese Raumart ist noch kein Anbieter hinterlegt.</p></div>}
    </div>
  );
}
