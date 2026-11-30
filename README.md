# ADMP Interiors

*Innenausbau im Browser planen: Küche, Hauswirtschaft und Bad. Das IFC ist das
Modell, ifc-lite zeigt es.*

Aus dem Küchenplaner ist ein Disziplin-Paket «Innenausbau» geworden: ein
gemeinsamer Kern (Raum, Bibliothek, Andocken, Prüfungen, Grundriss, Ansichten,
3D, Stückliste, IFC4) und darauf **Raumpakete** mit eigener Bibliothek, eigenen
Vorschlägen und eigenen Regeln. Mehrere Räume bilden eine **Wohnung**, die als
ein IFC mit einem `IfcSpace` je Raum hinausgeht. Alles läuft im Browser, nichts
verlässt den Rechner.

Läuft **standalone** als Web-App oder **eingebettet** als Erweiterung in einem
ifc-lite-Viewer, siehe [docs/erweiterung.md](docs/erweiterung.md).

## Raumpakete

| Paket | Vorschläge | Eigene Regeln | IFC |
|---|---|---|---|
| **Küche** | Einzeilig, Zweizeilig, L, U, L + Insel | Arbeitsdreieck, Abstell- und Rüstflächen, GS neben Spüle, KS nicht neben Kochfeld, Dampfabzug | `ADMP_Kueche`, BKP 258 |
| **Hauswirtschaft** | Waschzeile, Waschturm, L-Form; Deckentrockner über der freien Fläche | WM nahe Ausguss (< 2 m), Unterbauhöhe 85 cm, 1.20 m Ablage zum Falten, 1.30 m vor dem Bügelschrank, Deckentrockner über 1.95 m und frei darunter, Lüftung | `ADMP_Hauswirtschaft`, BKP 273 / 251 |
| **Bad** | Kompakt, Familienbad, Hindernisfrei | 20 cm neben der WC-Schüssel; hindernisfrei WC-Achse 45 cm und 80 cm frei daneben, Wendekreis 1.40 m, unterfahrbarer Waschtisch 80 cm; Spiegelschrank über dem Becken; Dusche an die Wand; nichts Nasses vors Fenster | `ADMP_Bad`, BKP 273 / 251 / 271 / 24 |

Neu in der Bibliothek: Waschmaschine, Tumbler, Waschturm, Ausguss,
Wäschesortierer, Bügelschrank, Putzschrank, Deckentrockner; Waschtisch einfach
und doppelt (wandhängend), Badunterschrank, Spiegelschrank, Hochschrank Bad,
WC wandhängend, Dusche und Walk-in, Badewanne, Vorwand mit Nische,
Handtuchradiator. Sanitärobjekte gehen als `IfcSanitaryTerminal`
(WASHHANDBASIN, TOILETPAN, SHOWER, BATH, SINK), Maschinen als
`IfcElectricAppliance` WASHINGMACHINE / TUMBLEDRYER, der Radiator als
`IfcSpaceHeater`.

## Abgleich mit Anbietern

Der Reiter **Anbieter** legt die Planung neben das, was es fertig zu kaufen
gibt:

- je Element ein passendes Produkt mit Mass und einem Link in den Shop;
- was abweicht (55er-Raster, Tiefe, Höhe, Sockel, Arbeitshöhe) und welche
  Wege es gibt (nächste Breite, kleinere Breite mit Passstück, zwei
  Elemente);
- was der Anbieter gar nicht führt.

«Variante anlegen» legt den Raum ein zweites Mal an, auf die Masse des
Anbieters gebracht. Jede Zeile bleibt dabei höchstens so lang wie vorher,
Eckschränke bleiben in der Ecke, und Reste werden zu Passstücken. So lassen
sich Plan, 3D, Prüfung und Stückliste der beiden Fassungen vergleichen.

| Anbieter | Für | Was abgeglichen wird |
|---|---|---|
| **IKEA** | Küche, Hauswirtschaft, Bad | METOD: Breiten 20–80 cm, Korpus 80 cm auf 8 cm Beinen, Oberschränke 37 cm tief, Hochschränke 200/220 cm. GODMORGON: Waschbeckenschränke 40–100 cm, Spiegel- und Hochschrank. |
| **Waschturm.de** | Hauswirtschaft, Bad | Schränke, die Waschmaschine und Trockner erhöhen: Original (eine Maschine), Slimline (übereinander), Twin (nebeneinander), Schrankwand. Die Auswahl richtet sich nach Raumhöhe und freier Wandlänge, Preise in EUR. |

**Fronten für IKEA METOD**: Für Küche und Hauswirtschaft listet der Reiter
alle Fronten der Planung in Breite × Höhe. Das sind Türen, Schubladenfronten,
Klappen, Geschirrspülerfronten, Abdeckseiten an offenen Enden und Sockel. Jedes
Teil ist als METOD-Standardmass oder als Sondermass markiert, und die Liste
lässt sich als CSV laden, um Offerten einzuholen. Daneben stehen die
Frontenhersteller für IKEA-Korpusse: Studio Fedde, Noremax, Superfront,
neuvermöbelt, Reform und Koak Design. Für jeden ist vermerkt, für welche
Systeme er liefert, was er anbietet, wohin er liefert und wie er seine Preise
angibt. Wo der Shop einen Einstiegspreis je Teilart zeigt, wird die Liste
damit als Untergrenze gerechnet. Preise je Frontmass veröffentlicht keiner.

Die Masse stammen von den Seiten der Anbieter und sind mit Datum hinterlegt
(`src/vendors/`). Keiner der beiden Anbieter hat eine offene Schnittstelle.
Preise und Lieferbarkeit gelten deshalb im Shop. Ein weiterer Anbieter ist
ein Modul vom Typ `Vendor` mit `match` und optional `adapt`, eingetragen in
`src/vendors/index.ts`.

## Was die Küche kann


- **Raum**: Rechteck, L-Raum oder frei; Ecken und Wände im Plan ziehen,
  Doppelklick setzt einen Knick, Fenster und Türen entlang der Wand schieben.
  Oder **aus einem IFC laden**: ifc-lite liest das Modell, man wählt einen
  Raum (IfcSpace), seine Grundfläche wird zum Raum, Fenster und Türen an seinen
  Wänden zu Öffnungen.
- **Masssystem**: SMS (Schweizer Masssystem, Raster 55 cm) und EURO (60 cm),
  umschaltbar; Normbreiten werden dabei umgerechnet.
- **Vorschlag**: Einzeilig, Zweizeilig, L, U, L mit Insel. Regeln: Spüle unters
  Fenster, Geschirrspüler daneben, Kochfeld mit Abstellflächen und Abstand zur
  Spüle, Hochschränke ans Ende eines Laufs, Dampfabzug übers Kochfeld,
  Oberbau nicht vor Fenstern, nichts im Schwenkbereich einer Türe.
- **Clevere Lösungen**: Eck-Vorratsschrank mit schräger Falttüre,
  Geräteschrank mit Einschwenktüren, Aufsatzschrank auf der Abdeckung,
  Oberschrank mit Absenklift oder Faltklappe, unsichtbares Induktionsfeld unter
  der Keramikabdeckung, Kochfeld mit Abzug, Geschirrspüler hoch, Sitzbank,
  Sockelschubladen, Hoch- und Oberbau bis an die Decke, Glasrückwand.
- **Schreinerarbeit nach Mass**: Nischenschränke unten, hoch und oben in
  jeder Grösse und mit Türe, Schubladen, offen oder als Blende; Nischenregal;
  Blenden. «Lücken schliessen» füllt Lücken in den Zeilen mit Passleisten oder
  Schränken nach Mass. Eine eigene Schreinerliste mit Notizen.
- **Prüfung**, laufend: Kollisionen, Elemente in der Wand, vor Fenstern, im
  Türbereich, Arbeitsdreieck (Seiten 1.20–2.70 m, Summe bis 7.90 m),
  Abstellflächen neben Kochfeld und Spüle, Rüstfläche dazwischen,
  Geschirrspüler neben der Spüle, Kühlschrank nicht neben dem Kochfeld,
  Dampfabzug, Bewegungsfläche vor den Zeilen (1.20 m, hindernisfrei nach SIA 500
  1.40 m), passende Abdeckung, Lücken, Sondermasse. Richtwerte aus der
  Küchenplanung, keine Normtexte.
- **Grundriss** schwarz-weiss mit Kettenmassen, Oberbau gestrichelt,
  Türschwenk, Arbeitsdreieck. Farbe nur, wo sie etwas bedeutet.
- **Ansichten** jeder Wand mit Fronten, Griffen, Höhen- und Breitenketten.
- **3D**: Der Plan wird als IFC4 geschrieben, ifc-lite (`@ifc-lite/geometry`,
  Rust als WebAssembly) liest ihn zurück, three.js zeichnet. Puppenhaus-Ansicht,
  Linien, Klick wählt im Plan.
- **Stückliste** mit Richtpreisen (Preisniveau, Front, Abdeckung), Montage,
  MWST, als CSV.
- **IFC4**: Schränke `IfcFurniture`, Geräte `IfcElectricAppliance`
  (DISHWASHER, FRIDGE_FREEZER, ELECTRICCOOKER), Spüle `IfcSanitaryTerminal`
  SINK, Abdeckung `IfcSystemFurnitureElement` WORKSURFACE mit Ausschnitten als
  `IfcBooleanResult`; Wände mit Öffnungen, Fenster, Türen, Raum. Je Element ein
  `ADMP_Kueche`-Set mit Massen und Richtpreis, klassiert nach BKP 258.
  Stabile GlobalIds.

## Entwicklung

```bash
npm install
npm run dev            # http://localhost:5173
npm test               # Vorschläge, Prüfungen, IFC durch ifc-lite, Raum aus IFC
npm run build          # dist/ zum Hosten
npm run build:lib      # dist-lib/admp-interiors.js als Erweiterung
npm run build:single   # dist-single/index.html: eine Datei mit eingebettetem ifc-lite
```

Hosting siehe [docs/hosting.md](docs/hosting.md), die Recherche zu den
cleveren Lösungen in [docs/trends.md](docs/trends.md).

## Lizenz

MPL-2.0
