import { it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { GeometryProcessor } from '@ifc-lite/geometry';
import { readModel, roomFromSpace } from '../src/ifcImport.js';

const f = '/mnt/project-files/drawing2ifc/testplaene/ifc-offen/AC11-FZK-Haus-IFC/AC11-FZK-Haus-IFC.ifc';
it.skipIf(!existsSync(f))('reads a room from an IFC', async () => {
  const bytes = readFileSync(f);
  const g = new GeometryProcessor();
  await g.init();
  const r = await g.process(new Uint8Array(bytes));
  const model = readModel(bytes.toString('latin1'), r.meshes);
  console.log(model.spaces.map((s) => `${s.name} ${s.longName} ${s.area.toFixed(1)}`));
  const k = model.spaces.find((s) => /k(ü|u)che/i.test(s.longName + s.name)) ?? model.spaces[0];
  const room = roomFromSpace(model, k.expressId, 'fzk.ifc')!;
  console.log(room.name, room.height, room.pts, room.openings);
  expect(room.pts.length).toBeGreaterThanOrEqual(4);
}, 60000);
