/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The plan next to what suppliers sell: what fits, what changes, where to buy, and a variant on their sizes. */

import { useMemo, useState } from 'preact/hooks';
import type { Project } from '../model.js';
import { vendorsFor, type MatchStatus, type Offer, type Vendor } from '../vendors/index.js';
import { PIECE_LABEL, frontCsv, frontList } from '../vendors/fronts.js';
import { MAKERS, fromTotal } from '../vendors/makers.js';
import { CATALOG } from '../model.js';
import { download, fileSafe } from '../store.js';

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

const eur = (v: number) => `EUR ${v.toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function FrontsCard({ project, onSelect }: { project: Project; onSelect: (id: string) => void }) {
  const list = useMemo(() => frontList(project), [project]);
  if (!list.pieces.length) return null;
  const label = (id: string) => {
    const it = project.items.find((i) => i.id === id);
    return it ? it.label ?? CATALOG[it.type].label : '';
  };
  return (
    <div class="page vendor">
      <div class="row spread">
        <div>
          <h2>Fronten für IKEA METOD</h2>
          <p class="hint">
            Die Fronten dieser Planung als Bestellliste: Türen, Schubladenfronten, Klappen, Abdeckseiten und Sockel in Breite × Höhe. Damit lässt sich bei IKEA oder bei einem Frontenhersteller bestellen oder eine Offerte einholen.
          </p>
        </div>
        <div class="row noprint">
          <span class="meta small">{list.fronts} Fronten · {list.sizes} Masse{list.custom ? ` · ${list.custom} Sondermass` : ''}</span>
          <button onClick={() => download(`${fileSafe(project.name)}-fronten.csv`, '\ufeff' + frontCsv(project, list), 'text/csv;charset=utf-8')}>CSV</button>
        </div>
      </div>
      {list.custom > 0 && (
        <p class="hint" style={{ marginTop: 6 }}>
          {list.custom} Teile weichen von den METOD-Standardmassen ab{project.settings.system === 'SMS' ? ': die Planung ist im SMS-Raster. Mit «Variante IKEA anlegen» unten wird sie auf METOD-Masse gebracht' : ''}. Viele Hersteller fertigen Sondermasse auf Anfrage.
        </p>
      )}
      <table class="bom vendor-table">
        <thead>
          <tr><th /><th>Teil</th><th class="n">B × H cm</th><th class="n">Menge</th><th>Für</th></tr>
        </thead>
        <tbody>
          {list.pieces.map((x, k) => (
            <tr key={k} onClick={() => x.ids[0] && onSelect(x.ids[0])} style={{ cursor: x.ids.length ? 'pointer' : 'default' }}>
              <td title={x.standard ? 'METOD-Standardmass' : 'Sondermass'}><i class="dot" style={{ background: x.standard ? 'var(--ok)' : 'var(--warn)' }} /></td>
              <td>{PIECE_LABEL[x.kind]}</td>
              <td class="n mono">{x.w} × {x.h}</td>
              <td class="n">{x.qty}</td>
              <td class="small">{[...new Set(x.ids.map(label))].join(', ') || (x.kind === 'sockel' ? 'Unter- und Hochschränke' : '')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {list.skipped.length > 0 && <p class="hint" style={{ marginTop: 8 }}>Ohne METOD-Fronten: {list.skipped.join(' · ')}</p>}

      <h3 style={{ marginTop: 18 }}>Frontenhersteller für IKEA</h3>
      <table class="bom vendor-table">
        <thead>
          <tr><th>Hersteller</th><th>Für</th><th>Angebot</th><th>Preis</th><th>Diese Liste</th></tr>
        </thead>
        <tbody>
          {MAKERS.map((m) => {
            const t = fromTotal(m, list);
            return (
              <tr key={m.id}>
                <td>
                  <a href={m.metodUrl ?? m.url} target="_blank" rel="noopener noreferrer">{m.name}</a>
                  {m.base && <div class="muted small">{m.base}</div>}
                </td>
                <td class="small">{m.unread ? '–' : m.ownSystem ? 'eigener Korpus, keine IKEA-Fronten auf der Seite' : m.systems.join(', ')}</td>
                <td class="small">
                  {m.unread ? 'Seite liess sich nicht automatisch lesen: bitte direkt ansehen.' : (
                    <>
                      {m.offers}
                      <div class="muted">{m.styles}</div>
                      <div class="muted">Lieferung: {m.ships}{m.lead ? ` · ${m.lead}` : ''}</div>
                    </>
                  )}
                </td>
                <td class="small">{m.pricing}{m.tiers ? <div class="muted">{m.tiers}</div> : null}</td>
                <td class="small">
                  {t ? (
                    <>
                      <strong>ab {eur(t.amount)}</strong>
                      <div class="muted">{t.parts} Teile zu Einstiegspreisen{t.missing.length ? `, ohne ${t.missing.map((k) => PIECE_LABEL[k]).join(', ')}` : ''}; der Preis je Mass steht im Shop</div>
                    </>
                  ) : m.unread ? '' : <span class="muted">{m.order}</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p class="hint small" style={{ marginTop: 8 }}>
        Kein Hersteller veröffentlicht Preise je Frontmass. «ab» rechnet die Liste mit dem Einstiegspreis je Teilart, wie ihn der Shop zeigt (Listenpreis, Stand 30.11.2026): eine Untergrenze, keine Offerte. Standardmasse nach der METOD-Grössenliste von Noremax.
      </p>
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
      {(project.pkg ?? 'kueche') !== 'bad' && <FrontsCard project={project} onSelect={onSelect} />}
      {vendors.map((v) => <VendorCard key={v.id} v={v} project={project} onSelect={onSelect} onVariant={onVariant} />)}
      {!vendors.length && <div class="page"><p class="hint">Für diese Raumart ist noch kein Anbieter hinterlegt.</p></div>}
    </div>
  );
}
