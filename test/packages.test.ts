import { describe, it, expect } from 'vitest';
import { GeometryProcessor } from '@ifc-lite/geometry';
import { PACKAGES, PACKAGE_ORDER, check, demoOf, emptyRoom } from '../src/packages/index.js';
import { buildIfc } from '../src/ifc.js';
import { bom } from '../src/bom.js';
import type { Project } from '../src/model.js';

let engine: GeometryProcessor | null = null;
async function readBack(text: string) {
  if (!engine) {
    engine = new GeometryProcessor();
    await engine.init();
  }
  return engine.process(new TextEncoder().encode(text));
}

const report = (p: Project) => check(p).filter((x) => x.severity === 'bad' || x.severity === 'warn').map((x) => `${x.severity} ${x.rule}: ${x.text}`);

describe('room packages', () => {
  for (const id of PACKAGE_ORDER) {
    const P = PACKAGES[id];
    for (const f of P.forms) {
      it(`${id}: proposes ${f.key} without errors`, () => {
        const p = emptyRoom(id);
        const r = P.propose(p, f.key);
        const q = { ...p, items: r.items, settings: { ...p.settings, ...r.settings } };
        console.log(id, f.key, r.items.map((i) => `${i.type}:${i.w}`).join(' '), '\n notes', r.notes, '\n', report(q).join('\n '));
        expect(r.items.length).toBeGreaterThan(2);
        expect(check(q).filter((x) => x.severity === 'bad')).toEqual([]);
        expect(bom(q).total).toBeGreaterThan(0);
      });
    }
  }

  it('writes every package as IFC that ifc-lite reads completely', async () => {
    for (const id of PACKAGE_ORDER) {
      const p = demoOf(id);
      const r = buildIfc(p, { timestamp: '2026-11-29T12:00:00' });
      const res = await readBack(r.text);
      const ids = new Set(res.meshes.map((m) => m.expressId));
      const missing = [...r.products].filter(([eid]) => !ids.has(eid)).map(([, v]) => `${v.cls}:${v.name}`);
      console.log(id, r.counts, 'missing', missing);
      expect(missing).toEqual([]);
    }
  }, 120000);

  it('writes the whole flat as one IFC with one space per room', async () => {
    const rooms = PACKAGE_ORDER.map((id) => demoOf(id));
    const r = buildIfc(rooms, { name: 'Wohnung', timestamp: '2026-11-29T12:00:00' });
    expect(r.counts.IFCSPACE).toBe(3);
    expect(r.text).toContain("'ADMP_Bad'");
    expect(r.text).toContain("'ADMP_Hauswirtschaft'");
    expect(r.text).toContain('.WASHHANDBASIN.');
    expect(r.text).toContain('.TOILETPAN.');
    expect(r.text).toContain('.WASHINGMACHINE.');
    const res = await readBack(r.text);
    const ids = new Set(res.meshes.map((m) => m.expressId));
    const missing = [...r.products].filter(([eid]) => !ids.has(eid)).map(([, v]) => `${v.cls}:${v.name}`);
    expect(missing).toEqual([]);
  }, 120000);
});
