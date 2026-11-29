/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** The bill of materials with costs, and the IFC as it is handed over. */

import { useMemo, useState } from 'preact/hooks';
import { CATALOG, FRONTS, WORKTOPS, type Project } from '../model.js';
import { MOUNTING, VAT, bom, bomCsv, chf } from '../bom.js';
import { buildIfc, type IfcResult } from '../ifc.js';
import { pkgOf } from '../packages/index.js';
import { download, fileSafe, type Book } from '../store.js';

export function BomSheet({ project, onSelect }: { project: Project; onSelect: (id: string) => void }) {
  const b = useMemo(() => bom(project), [project]);
  const s = project.settings;
  const custom = project.items.filter((it) => CATALOG[it.type].custom);
  let group = '';
  return (
    <div class="sheet">
      <div class="page">
        <div class="row spread">
          <div>
            <h2>Stückliste und Kostenschätzung</h2>
            <p class="hint">
              {project.name} · {s.system === 'SMS' ? 'SMS 55 cm' : 'EURO 60 cm'} · Front {FRONTS.find((f) => f.key === s.front)?.label} · Abdeckung {WORKTOPS.find((w) => w.key === s.worktop)?.label} · Preisniveau {s.priceLevel}
            </p>
          </div>
          <div class="row noprint">
            <button onClick={() => download(`${fileSafe(project.name)}-stueckliste.csv`, '﻿' + bomCsv(b), 'text/csv;charset=utf-8')}>CSV</button>
            <button onClick={() => window.print()}>Drucken</button>
          </div>
        </div>
        <table class="bom">
          <thead>
            <tr>
              <th>Pos.</th>
              <th>Bezeichnung</th>
              <th>B × T × H cm</th>
              <th class="n">Menge</th>
              <th class="n">Preis</th>
              <th class="n">Total</th>
            </tr>
          </thead>
          <tbody>
            {b.lines.flatMap((l) => {
              const rows = [];
              if (l.group !== group) {
                group = l.group;
                rows.push(<tr class="grp" key={`g-${l.group}`}><td colSpan={6}>{l.group === 'Clever' ? 'Clevere Lösungen' : l.group === 'Schreiner' ? 'Schreinerarbeit nach Mass' : l.group}</td></tr>);
              }
              rows.push(
                <tr key={l.pos} onClick={() => l.items[0] && onSelect(l.items[0])} style={{ cursor: l.items.length ? 'pointer' : 'default' }}>
                  <td class="mono">{l.pos}</td>
                  <td>{l.text}</td>
                  <td class="mono">{l.size}</td>
                  <td class="n">{l.qty} {l.unit}</td>
                  <td class="n">{Math.round(l.price).toLocaleString('de-CH')}</td>
                  <td class="n">{Math.round(l.total).toLocaleString('de-CH')}</td>
                </tr>,
              );
              return rows;
            })}
            <tr class="sum"><td /><td>Zwischentotal</td><td /><td /><td /><td class="n">{Math.round(b.subtotal).toLocaleString('de-CH')}</td></tr>
            <tr class="sum"><td /><td>Lieferung und Montage {MOUNTING * 100} %</td><td /><td /><td /><td class="n">{Math.round(b.mounting).toLocaleString('de-CH')}</td></tr>
            <tr class="sum"><td /><td>MWST {(VAT * 100).toFixed(1)} %</td><td /><td /><td /><td class="n">{Math.round(b.vat).toLocaleString('de-CH')}</td></tr>
            <tr class="sum big"><td /><td>Total, gerundet</td><td /><td /><td /><td class="n">{chf(b.total)}</td></tr>
          </tbody>
        </table>
        <p class="hint" style={{ marginTop: 10 }}>
          Richtpreise für den Schweizer Innenausbau, mit Breite, Front und Preisniveau skaliert. Sie ersetzen keine Offerte, zeigen aber, was eine Änderung kostet.
          {' '}{b.fronts} Fronten · {(b.plinth / 1000).toFixed(2)} m Sockel · {(b.worktop / 1000).toFixed(2)} m Abdeckung.
        </p>
      </div>
      {custom.length > 0 && (
        <div class="page">
          <h2>Schreinerliste</h2>
          <p class="hint">Elemente nach Mass, mit den Massen für den Zuschnitt.</p>
          <table class="bom">
            <thead><tr><th>Element</th><th>B × T × H cm</th><th>Front</th><th>Notiz</th></tr></thead>
            <tbody>
              {custom.map((it) => (
                <tr key={it.id} onClick={() => onSelect(it.id)} style={{ cursor: 'pointer' }}>
                  <td>{it.label || CATALOG[it.type].label}</td>
                  <td class="mono">{it.w / 10} × {it.d / 10} × {it.h ? it.h / 10 : '–'}</td>
                  <td>{{ tuer: 'Türe', schubladen: 'Schubladen', offen: 'Offen', blende: 'Blende' }[it.front ?? 'tuer']}</td>
                  <td>{it.note ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function IfcSheet({ project, ifc, book }: { project: Project; ifc: IfcResult; book: Book }) {
  const pk = pkgOf(project);
  const [all, setAll] = useState(false);
  const lines = ifc.text.split('\n');
  const shown = all ? lines : lines.slice(0, 220);
  const bytes = new Blob([ifc.text]).size;
  return (
    <div class="sheet">
      <div class="page">
        <div class="row spread">
          <div>
            <h2>IFC4 · das Modell</h2>
            <p class="hint">Der 3D-Ansicht liegt genau diese Datei zugrunde: geschrieben aus dem Plan, gelesen von ifc-lite. Was hier fehlt, fehlt auch im Modell.</p>
          </div>
          <div class="row">
            <button class="primary" onClick={() => download(`${fileSafe(project.name)}.ifc`, ifc.text, 'application/x-step')}>IFC {project.name}</button>
            {book.rooms.length > 1 && <button onClick={() => download(`${fileSafe(book.name)}.ifc`, buildIfc(book.rooms, { name: book.name }).text, 'application/x-step')} title="Alle Räume in einer Datei, je ein IfcSpace">IFC ganze Wohnung</button>}
          </div>
        </div>
        <div class="counts" style={{ marginTop: 10 }}>
          {Object.entries(ifc.counts).map(([cls, n]) => (
            <div key={cls}><span>{cls.replace(/^IFC/, 'Ifc').replace(/(?<=Ifc)([A-Z]+)/, (m) => m[0] + m.slice(1).toLowerCase())}</span><b>{n}</b></div>
          ))}
          <div><span>Datei</span><b>{(bytes / 1024).toFixed(0)} kB · {lines.length} Zeilen</b></div>
        </div>
        <ul class="hint" style={{ paddingLeft: 18, marginTop: 10 }}>
          <li>Möbel als <span class="mono">IfcFurniture</span>, Geräte als <span class="mono">IfcElectricAppliance</span> (DISHWASHER, FRIDGE_FREEZER, ELECTRICCOOKER, WASHINGMACHINE, TUMBLEDRYER), Spüle, Ausguss, Waschtisch, WC, Dusche und Wanne als <span class="mono">IfcSanitaryTerminal</span> (SINK, WASHHANDBASIN, TOILETPAN, SHOWER, BATH), Handtuchradiator als <span class="mono">IfcSpaceHeater</span>, Abdeckung als <span class="mono">IfcSystemFurnitureElement</span> WORKSURFACE.</li>
          <li>Ausschnitte und Becken als Boolesche Differenz (<span class="mono">IfcBooleanResult</span>), Fenster und Türen mit <span class="mono">IfcOpeningElement</span> in der Wand.</li>
          <li>Je Element <span class="mono">{pk.pset}</span> mit Raumpaket, Massen, Front und Richtpreis; klassiert nach BKP: {pk.id === 'kueche' ? '258 Kücheneinrichtungen' : `${pk.bkp[0]} ${pk.bkp[1]}, Sanitärapparate 251`}.</li>
          <li>Mehrere Räume: je ein <span class="mono">IfcSpace</span> im selben Geschoss, an der Stelle aus dem Architekturmodell oder nebeneinander.</li>
          <li>GlobalIds aus den Element-Kennungen: derselbe Plan gibt dieselbe Datei, Änderungen lassen sich vergleichen.</li>
        </ul>
        <pre class="ifctext">{shown.join('\n')}{!all && lines.length > shown.length ? `\n… ${lines.length - shown.length} weitere Zeilen` : ''}</pre>
        {!all && lines.length > shown.length && <button class="small" onClick={() => setAll(true)}>Alles zeigen</button>}
      </div>
    </div>
  );
}
