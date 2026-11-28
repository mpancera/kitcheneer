# Hosting: kueche.admp.ch

Wie drawing2ifc.admp.ch eine statische Seite auf Cloudflare Pages.

| Einstellung | Wert |
|---|---|
| Pages-Projekt | `kitcheneer` (Git-Anbindung an mpancera/kitcheneer) |
| Produktions-Branch | `main` |
| Build command | `npm ci && npm run build` |
| Output directory | `dist` |
| Domain | `kueche.admp.ch` (proxied CNAME auf `kitcheneer.pages.dev`) |

`public/_headers` setzt eine Content-Security-Policy mit `connect-src 'self'`:
Die Seite kann keine Verbindung zu einem fremden Server aufbauen, ein Plan
bleibt im Browser. `'wasm-unsafe-eval'` braucht der ifc-lite-Kern.
