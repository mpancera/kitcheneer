# Interiors als Erweiterung auf ifc-lite

ADMP Interiors ist ein **Disziplin-Paket**: Fachwissen einer Disziplin
(hier Innenausbau) auf der gemeinsamen Basis ifc-lite. Der gleiche Code läuft
auf zwei Arten:

- **Standalone** als Web-App (`npm run build`, `dist/`). Sie liest Räume aus
  einem IFC, plant und schreibt ein IFC4.
- **Eingebettet** in einen ifc-lite-Viewer oder eine andere Web-App
  (`npm run build:lib`, `dist-lib/admp-interiors.js` und `.css`).

Das offizielle ifc-lite (louistrue/ifc-lite) hat heute **keine Plugin-API**. Es
bietet Bausteine: `@ifc-lite/geometry` und `@ifc-lite/wasm` zum Lesen,
`@ifc-lite/create` zum Schreiben und mit `@ifc-lite/viewer-core` einen Viewer
mit Kommando-Schnittstelle. Deshalb ist der Vertrag unten **unser eigener**. Er
ist bewusst klein und ohne Framework, damit Brandschutz, Elektro und weitere
Pakete denselben Vertrag erfüllen und ein Host sie gleich behandeln kann.
Sobald ifc-lite eine Erweiterungs-API bekommt, braucht es nur eine dünne
Brücke von diesem Vertrag dorthin.

## Der Vertrag

```ts
interface DisciplinePackage {
  id: string;                 // 'ch.admp.interiors'
  name: string;               // 'ADMP Interiors'
  version: string;
  discipline: string;         // 'Innenausbau'
  parts: { id; label; intro; forms: { key; label }[] }[];   // Küche, Hauswirtschaft, Bad
  ifc: { schema: 'IFC4'; classes: string[]; psets: string[]; classification: string };
  roomsFromIfc(bytes: Uint8Array, fileName?: string): Promise<Project[]>;
  propose(room: Project, form?: string): Project;
  check(room: Project): Finding[];
  toIfc(rooms: Project | Project[], opts?: { name?: string }): string;
  mount(el: HTMLElement, opts?: { book?: Book; host?: InteriorsHost }): { unmount(): void };
}

interface InteriorsHost {
  showIfc?(text: string, fileName: string): void;   // das IFC der Wohnung neben der Architektur zeigen
  onChange?(book: Book): void;                       // Pläne speichern, wo der Host will
}
```

Drei Wege, es zu nutzen:

1. **Ganz eingebettet.** `mount(panel, { host })` setzt den Planer in ein Panel
   des Hosts. Bei jeder Änderung ruft er `host.showIfc` mit dem IFC aller Räume
   auf, 600 ms entprellt, und `host.onChange` mit der Wohnung.
2. **Ohne Oberfläche.** Mit `roomsFromIfc` liest man die Räume (IfcSpace) aus
   dem Architekturmodell. `propose` macht einen Vorschlag je Raum, `check`
   prüft ihn und `toIfc` schreibt das IFC. Das reicht für Batch-Läufe oder
   einen Server.
3. **Standalone.** Das ist die Web-App selbst.

```ts
import interiors from 'admp-interiors';
import 'admp-interiors/style.css';

const rooms = await interiors.roomsFromIfc(architekturBytes, 'Wohnung.ifc');
const geplant = rooms.map((r) => interiors.propose(r));
const befunde = geplant.flatMap((r) => interiors.check(r));
const ifc = interiors.toIfc(geplant, { name: 'Innenausbau' });

// oder als Panel:
interiors.mount(document.getElementById('panel')!, {
  book: { version: 2, name: 'Wohnung', rooms: geplant, active: 0 },
  host: { showIfc: (text, name) => viewer.loadText(text, name) },
});
```

`@ifc-lite/geometry` und `@ifc-lite/wasm` sind **Peer-Dependencies**. Der Host
bringt sein ifc-lite mit, Interiors lädt keine zweite Kopie.

## Was im IFC steht

- Je Raum ein `IfcSpace` im selben Geschoss, am Ort aus dem Architekturmodell
  (`room.at`) oder nebeneinander.
- Möbel als `IfcFurniture`, Abdeckungen als `IfcSystemFurnitureElement`
  WORKSURFACE, Geräte als `IfcElectricAppliance`, Sanitärobjekte als
  `IfcSanitaryTerminal`, der Handtuchradiator als `IfcSpaceHeater`, die
  Vorwand als `IfcBuildingElementProxy`.
- Je Element ein Set `ADMP_<Paket>` mit Massen, Richtpreis und `Raumpaket`,
  klassiert nach BKP (eine `IfcClassification`).
- Stabile GlobalIds: Ein zweiter Export ersetzt den ersten, statt ihn zu
  verdoppeln.

## Ein neues Paket

**Ein Raumpaket in Interiors** (zum Beispiel Garderobe oder Büro) ist eine
Datei unter `src/packages/` vom Typ `RoomPackage`. Sie bringt Bibliothek,
Vorschlagsformen, `propose`, `rules`, Grundeinstellungen, Pset und BKP mit
und wird in `src/packages/index.ts` eingetragen. Die Hilfen dafür sind:

- `layRun` (Schränke als Lauf an eine Wand legen),
- `seat` (ein Objekt mit Abständen an die beste Wandstelle setzen),
- `freeAhead` und `freeBeside` für Abstandsregeln.

Den Rest liefert der Kern.

**Eine neue Disziplin** (Brandschutz, Elektro) ist ein eigenes Repo, das denselben
`DisciplinePackage`-Vertrag exportiert. Die Teile, die in jede Disziplin
gehören, sind:

- ein Raum aus `IfcSpace`,
- Regeln als `Finding { severity, rule, text, items }`,
- ein IFC4 mit eigenem Pset und eigener Klassifikation,
- `mount` für die Oberfläche.

Diese Teile kann man später in ein gemeinsames Kernpaket heben.

## Bauen

```bash
npm run build:lib   # dist-lib/admp-interiors.js, admp-interiors.css
```

Der Build ist ein ES-Modul, Preact und three.js sind eingebunden und ifc-lite
ist extern.
