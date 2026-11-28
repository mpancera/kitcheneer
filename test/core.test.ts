import { describe, it, expect } from 'vitest';
import { demoRoom, defaultSettings, type Project } from '../src/model.js';
import { propose, FORMS, worktops } from '../src/layout.js';
import { check } from '../src/checks.js';
import { buildIfc } from '../src/ifc.js';
import { bom } from '../src/bom.js';
import { GeometryProcessor } from '@ifc-lite/geometry';
import { writeFileSync } from 'node:fs';

const base = (): Project => ({ version: 1, name: 'Test', room: demoRoom(), items: [], settings: defaultSettings() });

describe('kitchen', () => {
  for (const f of FORMS) {
    it(`proposes ${f.key}`, () => {
      const p = base();
      const r = propose(p, f.key);
      p.items = r.items;
      const fs = check(p);
      console.log(f.key, r.items.map((i) => `${i.type}:${i.w}`).join(' '), '\n notes', r.notes, '\n', fs.filter((x) => x.severity !== 'ok').map((x) => `${x.severity} ${x.rule}: ${x.text}`).join('\n '));
      expect(r.items.length).toBeGreaterThan(3);
      expect(fs.filter((x) => x.severity === 'bad')).toEqual([]);
    });
  }
  it('writes IFC that ifc-lite reads', async () => {
    const p = base();
    p.items = propose(p, 'insel').items;
    const r = buildIfc(p, { timestamp: '2026-11-27T12:00:00' });
    writeFileSync('/tmp/claude-0/k.ifc', r.text);
    const g = new GeometryProcessor();
    await g.init();
    const t0 = performance.now();
    const res = await g.process(new TextEncoder().encode(r.text));
    console.log('meshes', res.meshes.length, 'ms', Math.round(performance.now() - t0), r.counts);
    const ids = new Set(res.meshes.map((m) => m.expressId));
    const missing = [...r.products].filter(([id]) => !ids.has(id)).map(([, v]) => v.cls + ':' + v.name);
    console.log('missing', missing);
    const m0 = res.meshes[0];
    console.log(Object.keys(m0), m0.color, m0.origin, res.meshes.slice(0, 3).map((m) => [m.expressId, m.ifcType, m.color, m.positions.length]));
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (const m of res.meshes) for (let i = 0; i < m.positions.length; i += 3) for (let k = 0; k < 3; k++) { const v = m.positions[i + k] + (m.origin?.[k] ?? 0); mn[k] = Math.min(mn[k], v); mx[k] = Math.max(mx[k], v); }
    console.log('bbox', mn, mx, Object.keys(res));
    expect(missing).toEqual([]);
    console.log(bom(p).total, worktops(p).map((t) => [t.length, t.depth, t.cutouts.length]));
  }, 60000);
});
