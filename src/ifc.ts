/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The rooms as IFC4: kitchen, utility room, bathroom, one or many. This file is the model: the 3D view is this text read
 * back by ifc-lite, so what is seen is what is handed over.
 *
 * Every element is built from extruded boxes and cylinders, the sink bowl and
 * the worktop cut-outs as boolean differences, every solid with its surface
 * colour. Cabinets are IfcFurniture, appliances IfcElectricAppliance with
 * their predefined type, sinks, basins, toilets, showers and baths
 * IfcSanitaryTerminal, the towel radiator IfcSpaceHeater, the pre-wall an
 * IfcBuildingElementProxy, the worktop IfcSystemFurnitureElement (WORKSURFACE). GlobalIds come from the element ids,
 * so the same plan gives the same file.
 */

import {
  CATALOG, FRONTS, PRICE_LEVEL, WORKTOPS, bandOf, carcassRange, carcassTop, dirOf, hasPlinth, wallOf, zRange,
  type Item, type Project,
} from './model.js';
import { worktops } from './layout.js';
import { priceOf } from './bom.js';
import { pkgOf } from './packages/index.js';

export function stepString(s: string): string {
  let out = '';
  let wide = '';
  const flush = () => {
    if (wide) {
      out += `\\X2\\${wide}\\X0\\`;
      wide = '';
    }
  };
  for (const ch of s) {
    const code = ch.codePointAt(0)!;
    if (code >= 0x20 && code <= 0x7e) {
      flush();
      if (ch === "'") out += "''";
      else if (ch === '\\') out += '\\\\';
      else out += ch;
    } else if (code <= 0xffff) wide += code.toString(16).toUpperCase().padStart(4, '0');
  }
  flush();
  return `'${out}'`;
}

export function stepReal(v: number): string {
  const r = Math.round(v * 1e6) / 1e6;
  if (Object.is(r, -0) || r === 0) return '0.';
  const s = String(r);
  if (s.includes('e') || s.includes('E')) return r.toExponential().replace('e', 'E');
  return s.includes('.') ? s : `${s}.`;
}

const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

/** A stable IFC GlobalId (22 characters) from any key. */
export function globalId(key: string): string {
  // Four 32-bit FNV-1a hashes with different seeds give 128 bits.
  const words: number[] = [];
  for (let k = 0; k < 4; k++) {
    let h = (0x811c9dc5 ^ (k * 0x9e3779b9)) >>> 0;
    for (let i = 0; i < key.length; i++) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d) >>> 0;
    h ^= h >>> 12;
    words.push(h >>> 0);
  }
  let big = 0n;
  for (const w of words) big = (big << 32n) | BigInt(w);
  let out = '';
  for (let i = 0; i < 22; i++) {
    const shift = BigInt((21 - i) * 6);
    const v = Number((big >> shift) & (i === 0 ? 3n : 63n));
    out += CHARS[v];
  }
  return out;
}

class StepWriter {
  private lines: string[] = [];
  private next = 1;
  add(entity: string, args: string): string {
    const id = this.next++;
    this.lines.push(`#${id}=${entity}(${args});`);
    return `#${id}`;
  }
  text(header: { name: string; timestamp: string }): string {
    return [
      'ISO-10303-21;',
      'HEADER;',
      "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');",
      `FILE_NAME(${stepString(header.name)},${stepString(header.timestamp)},(''),(''),'ADMP Interiors','ADMP Interiors','');`,
      "FILE_SCHEMA(('IFC4'));",
      'ENDSEC;',
      'DATA;',
      ...this.lines,
      'ENDSEC;',
      'END-ISO-10303-21;',
      '',
    ].join('\n');
  }
}

export type Role = 'item' | 'worktop' | 'wall' | 'space' | 'slab' | 'window' | 'door';

export interface IfcResult {
  text: string;
  /** Express id of each product and what it stands for. */
  products: Map<number, { role: Role; id: string; cls: string; name: string }>;
  counts: Record<string, number>;
}

type Rgb = [number, number, number];
const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

const COLOR = {
  carcass: '#f2f1ec',
  plinth: '#4a4c47',
  steel: '#b9bdbf',
  black: '#1c1d1b',
  glass: '#2a2f33',
  wall: '#f3f2ee',
  floor: '#c9c3b6',
  pane: '#a8c4d4',
  frame: '#e9e8e3',
  handle: '#8d9091',
  zone: '#5a5c58',
  ceramic: '#f5f5f2',
  tile: '#e6e4de',
  chrome: '#c8ccce',
  appliance: '#f0f0ed',
};

/** Where each room's origin lies: its place from the IFC, else side by side after the others. */
export function roomOffsets(list: Project[]): Array<{ x: number; y: number; z: number }> {
  let maxX = 0;
  for (const p of list) if (p.room.at) maxX = Math.max(maxX, p.room.at.x + Math.max(...p.room.pts.map((q) => q.x)));
  let next = list.some((p) => p.room.at) ? maxX + 2000 : 0;
  return list.map((p) => {
    if (p.room.at) return p.room.at;
    const at = { x: next, y: 0, z: 0 };
    next += Math.max(...p.room.pts.map((q) => q.x)) - Math.min(...p.room.pts.map((q) => q.x)) + 1500;
    return at;
  });
}

export function buildIfc(input: Project | Project[], opts: { walls?: boolean; timestamp?: string; name?: string } = {}): IfcResult {
  const list = Array.isArray(input) ? input : [input];
  const title = opts.name ?? (list.length === 1 ? list[0].name : 'Wohnung');
  const w = new StepWriter();
  const products: IfcResult['products'] = new Map();
  const counts: Record<string, number> = {};
  const key = title || 'interiors';
  const gid = (...parts: string[]) => globalId([key, ...parts].join('/'));
  const str = stepString;
  const num = (mm: number) => stepReal(mm / 1000);
  const real = stepReal;

  const person = w.add('IFCPERSON', `$,$,${str('ADMP')},$,$,$,$,$`);
  const org = w.add('IFCORGANIZATION', `$,${str('ADMP Architektur & Digitale Methoden Pancera')},$,$,$`);
  const po = w.add('IFCPERSONANDORGANIZATION', `${person},${org},$`);
  const app = w.add('IFCAPPLICATION', `${org},'0.1',${str('ADMP Interiors')},'admp-interiors'`);
  const history = w.add('IFCOWNERHISTORY', `${po},${app},$,.ADDED.,$,$,$,0`);
  const origin = w.add('IFCCARTESIANPOINT', '(0.,0.,0.)');
  const zUp = w.add('IFCDIRECTION', '(0.,0.,1.)');
  const xDir = w.add('IFCDIRECTION', '(1.,0.,0.)');
  const world = w.add('IFCAXIS2PLACEMENT3D', `${origin},${zUp},${xDir}`);
  const ctx = w.add('IFCGEOMETRICREPRESENTATIONCONTEXT', `$,'Model',3,1.E-05,${world},$`);
  const body = w.add('IFCGEOMETRICREPRESENTATIONSUBCONTEXT', `'Body','Model',*,*,*,*,${ctx},$,.MODEL_VIEW.,$`);
  const units = w.add(
    'IFCUNITASSIGNMENT',
    `(${[
      w.add('IFCSIUNIT', '*,.LENGTHUNIT.,$,.METRE.'),
      w.add('IFCSIUNIT', '*,.AREAUNIT.,$,.SQUARE_METRE.'),
      w.add('IFCSIUNIT', '*,.VOLUMEUNIT.,$,.CUBIC_METRE.'),
      w.add('IFCSIUNIT', '*,.PLANEANGLEUNIT.,$,.RADIAN.'),
    ].join(',')})`,
  );
  const projectRef = w.add('IFCPROJECT', `${str(gid('project'))},${history},${str(title || 'Interiors')},${str('Innenausbau: ' + [...new Set(list.map((p) => pkgOf(p).label))].join(', '))},$,$,$,(${ctx}),${units}`);

  const point3 = (x: number, y: number, z: number) => w.add('IFCCARTESIANPOINT', `(${num(x)},${num(y)},${num(z)})`);
  const point2 = (x: number, y: number) => w.add('IFCCARTESIANPOINT', `(${num(x)},${num(y)})`);
  const place = (parent: string | null, x: number, y: number, z: number, rotDeg = 0) => {
    const d = dirOf(rotDeg);
    const axis = rotDeg
      ? w.add('IFCAXIS2PLACEMENT3D', `${point3(x, y, z)},${zUp},${w.add('IFCDIRECTION', `(${real(d.x)},${real(d.y)},0.)`)}`)
      : w.add('IFCAXIS2PLACEMENT3D', `${point3(x, y, z)},$,$`);
    return w.add('IFCLOCALPLACEMENT', `${parent ?? '$'},${axis}`);
  };

  const sitePl = place(null, 0, 0, 0);
  const site = w.add('IFCSITE', `${str(gid('site'))},${history},'Grundstück',$,$,${sitePl},$,$,.ELEMENT.,$,$,$,$,$`);
  const bldPl = place(sitePl, 0, 0, 0);
  const building = w.add('IFCBUILDING', `${str(gid('building'))},${history},'Gebäude',$,$,${bldPl},$,$,.ELEMENT.,$,$,$`);
  const stPl = place(bldPl, 0, 0, 0);
  const storey = w.add('IFCBUILDINGSTOREY', `${str(gid('storey'))},${history},'Geschoss',$,$,${stPl},$,$,.ELEMENT.,0.`);
  w.add('IFCRELAGGREGATES', `${str(gid('rel', 'ps'))},${history},$,$,${projectRef},(${site})`);
  w.add('IFCRELAGGREGATES', `${str(gid('rel', 'sb'))},${history},$,$,${site},(${building})`);
  w.add('IFCRELAGGREGATES', `${str(gid('rel', 'bs'))},${history},$,$,${building},(${storey})`);

  // --- Styles and solids ---------------------------------------------------------------
  const styles = new Map<string, string>();
  const styleOf = (color: string, transparency = 0) => {
    const k = `${color}|${transparency}`;
    let ref = styles.get(k);
    if (!ref) {
      const [r, g, b] = hex(color);
      const rgb = w.add('IFCCOLOURRGB', `$,${real(r)},${real(g)},${real(b)}`);
      const shading = w.add('IFCSURFACESTYLESHADING', `${rgb},${real(transparency)}`);
      ref = w.add('IFCSURFACESTYLE', `$,.BOTH.,(${shading})`);
      styles.set(k, ref);
    }
    return ref;
  };
  const styled = (solid: string, color: string, transparency = 0) => {
    w.add('IFCSTYLEDITEM', `${solid},(${styleOf(color, transparency)}),$`);
    return solid;
  };
  /** A box from (x0,y0,z0) to (x1,y1,z1) in the element's own frame, mm. */
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    const [ax, bx] = x0 < x1 ? [x0, x1] : [x1, x0];
    const [ay, by] = y0 < y1 ? [y0, y1] : [y1, y0];
    const [az, bz] = z0 < z1 ? [z0, z1] : [z1, z0];
    const profile = w.add('IFCRECTANGLEPROFILEDEF', `.AREA.,$,${w.add('IFCAXIS2PLACEMENT2D', `${point2((ax + bx) / 2, (ay + by) / 2)},$`)},${num(bx - ax)},${num(by - ay)}`);
    return w.add('IFCEXTRUDEDAREASOLID', `${profile},${w.add('IFCAXIS2PLACEMENT3D', `${point3(0, 0, az)},$,$`)},${zUp},${num(bz - az)}`);
  };
  const cylinder = (x: number, y: number, z0: number, r: number, h: number) => {
    const profile = w.add('IFCCIRCLEPROFILEDEF', `.AREA.,$,${w.add('IFCAXIS2PLACEMENT2D', `${point2(x, y)},$`)},${num(r)}`);
    return w.add('IFCEXTRUDEDAREASOLID', `${profile},${w.add('IFCAXIS2PLACEMENT3D', `${point3(0, 0, z0)},$,$`)},${zUp},${num(h)}`);
  };
  const diff = (a: string, b: string) => w.add('IFCBOOLEANRESULT', `.DIFFERENCE.,${a},${b}`);
  const shape = (solids: string[], kind = 'SweptSolid') =>
    w.add('IFCPRODUCTDEFINITIONSHAPE', `$,$,(${w.add('IFCSHAPEREPRESENTATION', `${body},'Body',${str(kind)},(${solids.join(',')})`)})`);

  const inStorey: string[] = [];
  const spaces: string[] = [];
  const reg = (ref: string, role: Role, id: string, cls: string, name: string) => {
    products.set(Number(ref.slice(1)), { role, id, cls, name });
    counts[cls] = (counts[cls] ?? 0) + 1;
  };
  const poly = (pts: Array<{ x: number; y: number }>) => {
    const refs = pts.map((p) => point2(p.x, p.y));
    refs.push(refs[0]);
    return w.add('IFCARBITRARYCLOSEDPROFILEDEF', `.AREA.,$,${w.add('IFCPOLYLINE', `(${refs.join(',')})`)}`);
  };
  const extrudePoly = (pts: Array<{ x: number; y: number }>, z: number, h: number) =>
    w.add('IFCEXTRUDEDAREASOLID', `${poly(pts)},${w.add('IFCAXIS2PLACEMENT3D', `${point3(0, 0, z)},$,$`)},${zUp},${num(h)}`);
  /** A cylinder lying along y (a round door in a front), from y0 to y1, centre (x, z). */
  const cylY = (x: number, z: number, r: number, y0: number, y1: number) => {
    const yAxis = w.add('IFCDIRECTION', '(0.,1.,0.)');
    const profile = w.add('IFCCIRCLEPROFILEDEF', `.AREA.,$,${w.add('IFCAXIS2PLACEMENT2D', `${point2(x, -z)},$`)},${num(r)}`);
    return w.add('IFCEXTRUDEDAREASOLID', `${profile},${w.add('IFCAXIS2PLACEMENT3D', `${point3(0, y0, 0)},${yAxis},${xDir}`)},${zUp},${num(y1 - y0)}`);
  };
  const classification = w.add('IFCCLASSIFICATION', `'CRB',$,$,'BKP',$,$,$`);
  const bkpRefs = new Map<string, string>();
  const bkpRef = (code: string, text: string) => {
    let r = bkpRefs.get(code);
    if (!r) {
      r = w.add('IFCCLASSIFICATIONREFERENCE', `$,${str(code)},${str(text)},${classification},$,$`);
      bkpRefs.set(code, r);
    }
    return r;
  };
  const offsets = roomOffsets(list);

  for (const [ri, project] of list.entries()) {
  const { room, items, settings: s } = project;
  const pk = pkgOf(project);
  const rk = project.id ?? `room${ri}`;
  const many = list.length > 1;
  const gidR = (...parts: string[]) => (many ? gid(rk, ...parts) : gid(...parts));
  const inSpace: string[] = [];
  const byBkp = new Map<string, { text: string; refs: string[] }>();
  const classify = (ref: string, b: [string, string] | null) => {
    if (!b) return;
    const g = byBkp.get(b[0]) ?? { text: b[1], refs: [] };
    g.refs.push(ref);
    byBkp.set(b[0], g);
  };

  // --- Room: space, floor, walls with openings ----------------------------------------
  const roomPts = room.pts;
  const off = offsets[ri];
  const roomPl = place(stPl, off.x, off.y, off.z);
  const spacePl = place(roomPl, 0, 0, 0);
  const space = w.add(
    'IFCSPACE',
    `${str(gidR('space'))},${history},${str(room.name || pk.roomName)},${str(pk.label)},$,${spacePl},${shape([styled(extrudePoly(roomPts, 0, room.height), '#9fb3c8', 0.85)])},${str(project.name || room.name || pk.roomName)},.ELEMENT.,.SPACE.,$`,
  );
  reg(space, 'space', many ? `${rk}:space` : 'space', 'IFCSPACE', room.name);
  spaces.push(space);

  if (opts.walls !== false) {
    const t = room.wallThickness;
    // Floor slab under the room and the walls.
    const grow = offsetPolygon(roomPts, t);
    const slabPl = place(roomPl, 0, 0, 0);
    const slab = w.add('IFCSLAB', `${str(gidR('slab'))},${history},'Boden',$,$,${slabPl},${shape([styled(extrudePoly(grow, -200, 200), COLOR.floor)])},$,.FLOOR.`);
    reg(slab, 'slab', many ? `${rk}:slab` : 'slab', 'IFCSLAB', 'Boden');
    inStorey.push(slab);

    for (let i = 0; i < roomPts.length; i++) {
      if (room.open?.includes(i)) continue;
      const wl = wallOf(room, i);
      const rot = (Math.atan2(wl.u.y, wl.u.x) * 180) / Math.PI;
      // Wall frame: x along the wall from A, y outwards (negative n), so y from -t to 0 is the wall.
      const wallPl = place(roomPl, wl.a.x, wl.a.y, 0, rot);
      const solid = styled(box(-t, -t, 0, wl.length + t, 0, room.height), COLOR.wall);
      const wall = w.add('IFCWALL', `${str(gidR('wall', String(i)))},${history},${str(`Wand ${i + 1}`)},$,$,${wallPl},${shape([solid])},$,.STANDARD.`);
      reg(wall, 'wall', many ? `${rk}:wall:${i}` : `wall:${i}`, 'IFCWALL', `Wand ${i + 1}`);
      inStorey.push(wall);
      for (const op of room.openings.filter((o) => o.wall === i)) {
        const opPl = w.add('IFCLOCALPLACEMENT', `${wallPl},${w.add('IFCAXIS2PLACEMENT3D', `${origin},$,$`)}`);
        const opening = w.add(
          'IFCOPENINGELEMENT',
          `${str(gidR('opening', op.id))},${history},'Öffnung',$,$,${opPl},${shape([box(op.offset, -t - 50, op.sill, op.offset + op.width, 50, op.sill + op.height)])},$,.OPENING.`,
        );
        w.add('IFCRELVOIDSELEMENT', `${str(gidR('void', op.id))},${history},$,$,${wall},${opening}`);
        const fillPl = w.add('IFCLOCALPLACEMENT', `${wallPl},${w.add('IFCAXIS2PLACEMENT3D', `${origin},$,$`)}`);
        const x0 = op.offset;
        const x1 = op.offset + op.width;
        const z0 = op.sill;
        const z1 = op.sill + op.height;
        const fr = 60;
        if (op.kind === 'fenster') {
          const yc = -t / 2;
          const parts = [
            styled(box(x0, yc - 35, z0, x1, yc + 35, z0 + fr), COLOR.frame),
            styled(box(x0, yc - 35, z1 - fr, x1, yc + 35, z1), COLOR.frame),
            styled(box(x0, yc - 35, z0, x0 + fr, yc + 35, z1), COLOR.frame),
            styled(box(x1 - fr, yc - 35, z0, x1, yc + 35, z1), COLOR.frame),
            styled(box(x0 + fr, yc - 6, z0 + fr, x1 - fr, yc + 6, z1 - fr), COLOR.pane, 0.6),
            // Sill board inside.
            styled(box(x0 - 20, yc, z0 - 25, x1 + 20, 30, z0), COLOR.frame),
          ];
          if (op.width > 1000) parts.push(styled(box((x0 + x1) / 2 - 30, yc - 35, z0, (x0 + x1) / 2 + 30, yc + 35, z1), COLOR.frame));
          const win = w.add('IFCWINDOW', `${str(gidR('window', op.id))},${history},'Fenster',$,$,${fillPl},${shape(parts)},$,${num(op.height)},${num(op.width)},.WINDOW.,.SINGLE_PANEL.,$`);
          w.add('IFCRELFILLSELEMENT', `${str(gidR('fill', op.id))},${history},$,$,${opening},${win}`);
          reg(win, 'window', op.id, 'IFCWINDOW', 'Fenster');
          inStorey.push(win);
        } else {
          const parts = [
            styled(box(x0, -t, z1 - fr, x1, 0, z1), COLOR.frame),
            styled(box(x0, -t, 0, x0 + fr, 0, z1), COLOR.frame),
            styled(box(x1 - fr, -t, 0, x1, 0, z1), COLOR.frame),
            styled(box(x0 + fr, -45, 0, x1 - fr, -5, z1 - fr), '#d8d6cf'),
          ];
          const door = w.add('IFCDOOR', `${str(gidR('door', op.id))},${history},'Türe',$,$,${fillPl},${shape(parts)},$,${num(op.height)},${num(op.width)},.DOOR.,.SINGLE_SWING_LEFT.,$`);
          w.add('IFCRELFILLSELEMENT', `${str(gidR('fill', op.id))},${history},$,$,${opening},${door}`);
          reg(door, 'door', op.id, 'IFCDOOR', 'Türe');
          inStorey.push(door);
        }
      }
    }
  }

  // --- Elements ------------------------------------------------------------------------
  const front = FRONTS.find((f) => f.key === s.front) ?? FRONTS[0];
  const top = WORKTOPS.find((f) => f.key === s.worktop) ?? WORKTOPS[0];
  const ct = carcassTop(s);
  const gap = 3;
  const ft = 19;
  const psetFor = (product: string, it: Item) => {
    const c = CATALOG[it.type];
    const [z0, z1] = zRange(it, s);
    const props: Array<[string, string]> = [
      ['Katalog', `IFCLABEL(${str(c.label)})`],
      ['Kurzzeichen', `IFCIDENTIFIER(${str(c.short)})`],
      ['Breite', `IFCLENGTHMEASURE(${num(it.w)})`],
      ['Tiefe', `IFCLENGTHMEASURE(${num(it.d)})`],
      ['Hoehe', `IFCLENGTHMEASURE(${num(z1 - z0)})`],
      ['Unterkante', `IFCLENGTHMEASURE(${num(z0)})`],
      ['Raumpaket', `IFCLABEL(${str(pk.label)})`],
      ...(c.noGrid ? [] : ([['Masssystem', `IFCLABEL(${str(s.system === 'SMS' ? 'SMS (Schweizer Masssystem, 55 cm)' : 'EURO (60 cm)')})`]] as Array<[string, string]>)),
      ['Front', `IFCLABEL(${str(front.label)})`],
      ['Richtpreis_CHF', `IFCREAL(${real(Math.round(priceOf(it, s)))})`],
      ['Preisniveau', `IFCLABEL(${str(s.priceLevel)})`],
    ];
    const refs = props.map(([n, v]) => w.add('IFCPROPERTYSINGLEVALUE', `${str(n)},$,${v},$`));
    const pset = w.add('IFCPROPERTYSET', `${str(gid('pset', it.id))},${history},${str(pk.pset)},$,(${refs.join(',')})`);
    w.add('IFCRELDEFINESBYPROPERTIES', `${str(gid('relpset', it.id))},${history},$,$,(${product}),${pset}`);
  };

  const fronts = (solids: string[], x0: number, x1: number, z0: number, z1: number, y: number, rows: number[], handle: 'top' | 'bottom' | 'vertical' | 'none' = 'top', color = front.color) => {
    // rows: relative heights from bottom.
    const total = rows.reduce((a, b) => a + b, 0);
    let z = z0;
    for (const r of rows) {
      const h = ((z1 - z0) * r) / total;
      const a = z + gap / 2;
      const b = z + h - gap / 2;
      solids.push(styled(box(x0 + gap / 2, y - ft, a, x1 - gap / 2, y, b), color));
      const hw = Math.min(400, (x1 - x0) * 0.6);
      const xm = (x0 + x1) / 2;
      if (handle === 'top') solids.push(styled(box(xm - hw / 2, y, b - 45, xm + hw / 2, y + 18, b - 33), COLOR.handle));
      else if (handle === 'bottom') solids.push(styled(box(xm - hw / 2, y, a + 33, xm + hw / 2, y + 18, a + 45), COLOR.handle));
      else if (handle === 'vertical') solids.push(styled(box(x1 - 60, y, a + 60, x1 - 48, y + 18, Math.min(b - 60, a + 60 + 600)), COLOR.handle));
      z += h;
    }
  };
  const doorsAcross = (solids: string[], x0: number, x1: number, z0: number, z1: number, y: number, handle: 'top' | 'bottom' | 'vertical' | 'none') => {
    if (x1 - x0 >= 800) {
      const xm = (x0 + x1) / 2;
      fronts(solids, x0, xm, z0, z1, y, [1], handle);
      fronts(solids, xm, x1, z0, z1, y, [1], handle);
    } else fronts(solids, x0, x1, z0, z1, y, [1], handle);
  };

  for (const it of items) {
    const c = CATALOG[it.type];
    const band = bandOf(it);
    const [z0, z1] = zRange(it, s);
    const W = it.w;
    const D = it.d;
    const solids: string[] = [];
    const ph = s.plinthHeight;
    if (band === 'unter' || band === 'hoch') {
      const top1 = band === 'unter' ? ct : z1;
      const [cb, ctop] = carcassRange(it, s);
      if (it.type === 'waschmaschine' || it.type === 'tumbler') {
        // Appliance under the worktop: white body, round door, panel on top.
        const hgt = Math.min(850, ct - 5);
        solids.push(styled(box(0, 0, 0, W, D - 4, hgt), COLOR.appliance));
        solids.push(styled(box(gap, D - 4, hgt - 110, W - gap, D, hgt - gap), it.type === 'tumbler' ? '#e4e6e3' : COLOR.appliance));
        solids.push(styled(box(W - 200, D, hgt - 80, W - 60, D + 6, hgt - 30), COLOR.black));
        const zc = (hgt - 110) / 2 + 40;
        solids.push(styled(diff(cylY(W / 2, zc, 200, D - 2, D + 28), cylY(W / 2, zc, 160, D - 10, D + 40)), COLOR.chrome));
        solids.push(styled(cylY(W / 2, zc, 160, D - 2, D + 12), it.type === 'tumbler' ? '#3c4044' : COLOR.glass, 0.25));
        solids.push(styled(box(gap, D - 4, 0, W - gap, D, 40), '#d8d9d5'));
      } else if (c.hung) {
        // Wall-hung vanity: carcass under the top, drawers, floor free.
        solids.push(styled(box(0, 0, cb, W, D - ft - 1, ctop), COLOR.carcass));
        if (it.type === 'bad_unter') fronts(solids, 0, W, cb, ctop, D, W >= 800 ? [1, 1] : [1], 'none');
        else {
          const n = c.basins ?? 1;
          for (let k = 0; k < n; k++) fronts(solids, (W * k) / n, (W * (k + 1)) / n, cb, ctop, D, [1, 1], 'none');
        }
        // Grip edge.
        solids.push(styled(box(gap, D - ft - 8, ctop - 30, W - gap, D - ft, ctop), COLOR.black));
      } else if (it.type === 'waschturm') {
        // Washer raised on a pull-out, dryer above, doors folded aside.
        const plat = 380;
        const m1 = plat + 850;
        const m2 = Math.min(z1 - 60, m1 + 850);
        solids.push(styled(box(0, 0, 0, W, D - s.plinthSetback, ph), COLOR.plinth));
        solids.push(styled(diff(box(0, 0, ph, W, D - 1, z1), box(19, 19, plat, W - 19, D + 10, m2)), COLOR.carcass));
        fronts(solids, 0, W, ph, plat, D, [1], 'top');
        for (const [zb, zt, col] of [[plat, m1, COLOR.appliance], [m1, m2, '#e4e6e3']] as Array<[number, number, string]>) {
          solids.push(styled(box(30, 40, zb + 5, W - 30, D - 30, zt - 5), col));
          const zc = zb + (zt - zb) / 2 - 40;
          solids.push(styled(diff(cylY(W / 2, zc, 195, D - 32, D - 6), cylY(W / 2, zc, 155, D - 40, D)), COLOR.chrome));
          solids.push(styled(box(W - 200, D - 30, zt - 80, W - 70, D - 26, zt - 35), COLOR.black));
        }
        fronts(solids, 0, W, m2, z1, D, [1], 'bottom');
        // The doors, pushed into the sides.
        solids.push(styled(box(20, D - 60, plat + 10, 40, D - 5, m2 - 10), front.color));
        solids.push(styled(box(W - 40, D - 60, plat + 10, W - 20, D - 5, m2 - 10), front.color));
      } else if (it.type === 'bad_hoch') {
        solids.push(styled(box(0, 0, z0, W, D - ft - 1, z1), COLOR.carcass));
        fronts(solids, 0, W, z0, z1, D, [1], 'vertical');
      } else if (it.type === 'passleiste') {
        solids.push(styled(box(0, D - 40, ph, W, D - ft, top1), front.color));
        solids.push(styled(box(0, D - 40, 0, W, D - s.plinthSetback, ph), COLOR.plinth));
      } else if (it.type === 'eckvorrat') {
        // Square corner cabinet with a diagonal front; the corner on the right unless flipped.
        const flip = it.fronts === 1;
        const fx = (x: number) => (flip ? W - x : x);
        const outline = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: D }, { x: W - 600, y: D }, { x: 0, y: 600 }].map((q) => ({ x: fx(q.x), y: q.y }));
        const inset = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: D - 60 }, { x: W - 600 + 25, y: D - 60 }, { x: 0, y: 600 - 60 }].map((q) => ({ x: fx(q.x), y: q.y }));
        solids.push(styled(extrudePoly(inset, 0, ph), COLOR.plinth));
        solids.push(styled(extrudePoly(outline, ph, z1 - ph), COLOR.carcass));
        const a = { x: fx(0), y: 600 };
        const b = { x: fx(W - 600), y: D };
        const ux = (b.x - a.x) / Math.hypot(b.x - a.x, b.y - a.y);
        const uy = (b.y - a.y) / Math.hypot(b.x - a.x, b.y - a.y);
        const nx = flip ? -uy : uy;
        const ny = flip ? ux : -ux;
        const panel = (t0: number, t1: number) => [
          { x: a.x + ux * t0, y: a.y + uy * t0 }, { x: a.x + ux * t1, y: a.y + uy * t1 },
          { x: a.x + ux * t1 - nx * 20, y: a.y + uy * t1 - ny * 20 }, { x: a.x + ux * t0 - nx * 20, y: a.y + uy * t0 - ny * 20 },
        ];
        const L = Math.hypot(b.x - a.x, b.y - a.y);
        // Two-part folding door.
        solids.push(styled(extrudePoly(panel(3, L / 2 - 2), ph + 2, z1 - ph - 4), front.color));
        solids.push(styled(extrudePoly(panel(L / 2 + 2, L - 3), ph + 2, z1 - ph - 4), front.color));
        const hx = a.x + ux * (L / 2) + nx * 10;
        const hy = a.y + uy * (L / 2) + ny * 10;
        solids.push(styled(cylinder(hx, hy, 900, 8, 600), COLOR.handle));
      } else {
        if (s.plinthDrawers && band === 'unter' && !['geschirrspueler', 'spuele'].includes(it.type)) {
          solids.push(styled(box(0, 0, 0, W, D - 60, 15), COLOR.plinth));
          solids.push(styled(box(gap, D - ft, 15, W - gap, D, ph - gap / 2), front.color));
        } else solids.push(styled(box(0, 0, 0, W, D - s.plinthSetback, ph), COLOR.plinth));
        const open = it.front === 'offen';
        solids.push(styled(open ? diff(box(0, 0, ph, W, D - 1, top1), box(19, 19, ph + 19, W - 19, D + 10, top1 - 19)) : box(0, 0, ph, W, D - ft - 1, top1), COLOR.carcass));
        const y = D;
        switch (it.type) {
          case 'sonder_unter':
          case 'sonder_hoch':
            if (it.front === 'offen') {
              const n = Math.max(1, Math.round((top1 - ph) / 380));
              for (let k = 1; k < n; k++) {
                const z = ph + ((top1 - ph) * k) / n;
                solids.push(styled(box(19, 19, z - 9, W - 19, D - 20, z + 9), COLOR.carcass));
              }
            } else if (it.front === 'schubladen') fronts(solids, 0, W, ph, top1, y, band === 'hoch' ? [2, 2, 2, 3, 3] : [3, 3, 2], 'top');
            else if (it.front === 'blende') fronts(solids, 0, W, ph, top1, y, [1], 'none');
            else if (band === 'hoch') {
              doorsAcross(solids, 0, W, ph, Math.min(top1, 1450), y, 'vertical');
              if (top1 > 1460) doorsAcross(solids, 0, W, 1450, top1, y, 'bottom');
            } else doorsAcross(solids, 0, W, ph, top1, y, 'top');
            break;
          case 'kochfeld_unsichtbar':
          case 'kochfeld_abzug':
            fronts(solids, 0, W, ph, top1, y, it.type === 'kochfeld_abzug' ? [3, 2] : [3, 3, 2], 'top');
            break;
          case 'gs_hoch':
            doorsAcross(solids, 0, W, ph, 800, y, 'top');
            fronts(solids, 0, W, 800, 1400, y, [1], 'top');
            fronts(solids, 0, W, 1400, z1, y, [1], 'bottom');
            break;
          case 'geraeteschrank': {
            // Open niche with the doors pushed into the sides.
            const n0 = 900;
            const n1 = 1500;
            doorsAcross(solids, 0, W, ph, n0, y, 'top');
            solids.push(styled(box(19, 0, n0, W - 19, D - 80, n1), '#e3ddd2'));
            solids.push(styled(box(19, 0, n0 - 19, W - 19, D - 30, n0), COLOR.carcass));
            solids.push(styled(box(25, D - 80, n0 + 5, 45, D - 25, n1 - 5), front.color));
            solids.push(styled(box(W - 45, D - 80, n0 + 5, W - 25, D - 25, n1 - 5), front.color));
            solids.push(styled(box(W * 0.25, 120, n0, W * 0.25 + 260, 420, n0 + 380), COLOR.black));
            doorsAcross(solids, 0, W, n1, z1, y, 'bottom');
            break;
          }
          case 'unterschrank':
          case 'spuele':
          case 'ausguss':
            doorsAcross(solids, 0, W, ph, top1, y, 'top');
            break;
          case 'waeschesammler':
            fronts(solids, 0, W, ph, top1, y, [1], 'top');
            for (let k = 0; k < 3; k++) solids.push(styled(box(40 + ((W - 80) * k) / 3 + 10, 60, ph + 40, 40 + ((W - 80) * (k + 1)) / 3 - 10, D - 80, top1 - 120), '#d9d2c3'));
            break;
          case 'buegelstation':
            fronts(solids, 0, W, ph, z1, y, [1], 'vertical');
            solids.push(styled(box(60, 40, 400, 90, D - 60, 1700), '#8d9091'));
            break;
          case 'putzschrank':
            fronts(solids, 0, W, ph, z1, y, [1], 'vertical');
            break;
          case 'schubladen':
          case 'kochfeld':
            fronts(solids, 0, W, ph, top1, y, [3, 3, 2], 'top');
            break;
          case 'eckschrank': {
            const blindLeft = it.fronts === 1;
            const [a, b] = blindLeft ? [600 + 20, W] : [0, W - 600 - 20];
            fronts(solids, a, b, ph, top1, y, [1], 'top');
            solids.push(styled(box(blindLeft ? 0 : W - 620, y - ft, ph, blindLeft ? 620 : W, y, top1), COLOR.carcass));
            break;
          }
          case 'geschirrspueler':
            fronts(solids, 0, W, ph, top1, y, [1], 'top');
            break;
          case 'backofen': {
            const ovenTop = top1 - 40;
            const ovenBottom = ovenTop - 600;
            fronts(solids, 0, W, ph, ovenBottom, y, [1], 'top');
            solids.push(styled(box(gap, y - ft, ovenBottom + gap, W - gap, y, ovenTop - 100), COLOR.glass));
            solids.push(styled(box(gap, y - ft, ovenTop - 100, W - gap, y, top1 - gap), COLOR.steel));
            solids.push(styled(box(60, y, ovenTop - 150, W - 60, y + 25, ovenTop - 135), COLOR.steel));
            break;
          }
          case 'kuehlschrank':
            fronts(solids, 0, W, ph, z1, y, [7, 11], 'vertical');
            break;
          case 'hochschrank':
            fronts(solids, 0, W, ph, z1, y, [13, 5], 'vertical');
            break;
          case 'backofen_hoch': {
            const a = 800;
            const b = a + 600;
            const c2 = b + 460;
            fronts(solids, 0, W, ph, a, y, [1], 'top');
            solids.push(styled(box(gap, y - ft, a + gap, W - gap, y, b - 90), COLOR.glass));
            solids.push(styled(box(gap, y - ft, b - 90, W - gap, y, b - gap), COLOR.steel));
            solids.push(styled(box(gap, y - ft, b + gap, W - gap, y, c2 - 80), COLOR.glass));
            solids.push(styled(box(gap, y - ft, c2 - 80, W - gap, y, c2 - gap), COLOR.steel));
            fronts(solids, 0, W, c2, z1, y, [1], 'bottom');
            break;
          }
        }
      }
      if (band === 'hoch' && hasPlinth(it) && s.toCeiling && z1 < room.height - 30) solids.push(styled(box(0, 0, z1, W, D, room.height), front.color));
      if (c.cutout === 'becken') {
        // Basins in the vanity top, a tap behind each.
        const n = c.basins ?? 1;
        for (let k = 0; k < n; k++) {
          const cx = (W * (k + 0.5)) / n;
          const bw = Math.min(W / n - 160, 560);
          const outer = box(cx - bw / 2, 60, s.worktopHeight - 160, cx + bw / 2, 420, s.worktopHeight + 1);
          const inner = box(cx - bw / 2 + 14, 74, s.worktopHeight - 146, cx + bw / 2 - 14, 406, s.worktopHeight + 20);
          solids.push(styled(diff(outer, inner), COLOR.ceramic));
          solids.push(styled(cylinder(cx, 30, s.worktopHeight, 18, 220), COLOR.chrome));
          solids.push(styled(box(cx - 12, 30, s.worktopHeight + 195, cx + 12, 150, s.worktopHeight + 220), COLOR.chrome));
        }
      }
      if (it.type === 'spuele' || it.type === 'ausguss') {
        // The bowl: a box less its inside, hung into the worktop cut-out; the tap behind it.
        const bw = W - 140;
        const bd = 400;
        const x0 = (W - bw) / 2;
        const y0 = 70;
        const deep = it.type === 'ausguss' ? 320 : 200;
        const outer = box(x0, y0, s.worktopHeight - deep, x0 + bw, y0 + bd, s.worktopHeight + 1);
        const inner = box(x0 + 12, y0 + 12, s.worktopHeight - deep + 12, x0 + bw - 12, y0 + bd - 12, s.worktopHeight + 20);
        solids.push(styled(diff(outer, inner), COLOR.steel));
        const tx = W / 2;
        solids.push(styled(cylinder(tx, 40, s.worktopHeight, 22, 300), COLOR.steel));
        solids.push(styled(box(tx - 14, 40, s.worktopHeight + 270, tx + 14, 220, s.worktopHeight + 300), COLOR.steel));
      }
      if (it.type === 'kochfeld_unsichtbar') {
        const pw = Math.min(W - 60, 860);
        const x0 = (W - pw) / 2;
        for (const [fx, fy] of [[0.25, 0.35], [0.25, 0.75], [0.6, 0.55], [0.85, 0.35]]) {
          const cx = x0 + fx * pw;
          const cy = 40 + fy * 520;
          solids.push(styled(diff(cylinder(cx, cy, s.worktopHeight, 100, 1), cylinder(cx, cy, s.worktopHeight - 1, 96, 3)), '#8f8b83'));
        }
      }
      if (it.type === 'kochfeld_abzug') {
        const pw = Math.min(W - 30, 900);
        const x0 = (W - pw) / 2;
        solids.push(styled(box(x0, 40, s.worktopHeight - 6, x0 + pw, 560, s.worktopHeight + 4), COLOR.black));
        solids.push(styled(box(W / 2 - 60, 80, s.worktopHeight + 4, W / 2 + 60, 520, s.worktopHeight + 6), '#55585a'));
        for (const [fx, fy] of [[0.2, 0.3], [0.2, 0.72], [0.8, 0.3], [0.8, 0.72]]) {
          solids.push(styled(diff(cylinder(x0 + fx * pw, 40 + fy * 520, s.worktopHeight + 4, 95, 1), cylinder(x0 + fx * pw, 40 + fy * 520, s.worktopHeight + 3, 89, 3)), COLOR.zone));
        }
      }
      if (it.type === 'kochfeld' || it.type === 'backofen') {
        const pw = Math.min(W - 30, 900);
        const x0 = (W - pw) / 2;
        solids.push(styled(box(x0, 40, s.worktopHeight - 6, x0 + pw, 560, s.worktopHeight + 4), COLOR.black));
        const zones = pw > 700 ? 5 : 4;
        const spots = zones === 5
          ? [[0.2, 0.3], [0.2, 0.72], [0.5, 0.5], [0.8, 0.3], [0.8, 0.72]]
          : [[0.28, 0.3], [0.28, 0.72], [0.72, 0.3], [0.72, 0.72]];
        spots.forEach(([fx, fy], k) => {
          const r = k % 2 ? 85 : 105;
          solids.push(styled(diff(cylinder(x0 + fx * pw, 40 + fy * 520, s.worktopHeight + 4, r, 1), cylinder(x0 + fx * pw, 40 + fy * 520, s.worktopHeight + 3, r - 6, 3)), COLOR.zone));
        });
      }
    } else if (band === 'ober') {
      if (it.type === 'sonder_regal' || (it.type === 'sonder_ober' && it.front === 'offen')) {
        solids.push(styled(diff(box(0, 0, z0, W, D, z1), box(18, -10, z0 + 18, W - 18, D - 12, z1 - 18)), front.key === 'eiche' ? front.color : COLOR.carcass));
        const n = Math.max(1, Math.round((z1 - z0) / 300));
        for (let k = 1; k < n; k++) {
          const z = z0 + ((z1 - z0) * k) / n;
          solids.push(styled(box(18, 0, z - 9, W - 18, D - 12, z + 9), COLOR.carcass));
        }
      } else if (it.type === 'aufsatzschrank') {
        const niche = Math.min(400, (z1 - z0) / 3);
        solids.push(styled(box(0, 0, z0, W, D - ft - 1, z1), COLOR.carcass));
        for (let zz = z0 + 6; zz < z0 + niche - 6; zz += 30) solids.push(styled(box(gap, D - ft, zz, W - gap, D - 4, zz + 26), COLOR.steel));
        doorsAcross(solids, 0, W, z0 + niche, z1, D, 'bottom');
      } else if (it.type === 'regal') {
        solids.push(styled(box(0, 0, z0, W, D, z1), front.key === 'eiche' ? front.color : '#d8c4a3'));
      } else if (it.type === 'spiegelschrank') {
        solids.push(styled(box(0, 0, z0, W, D - 12, z1), COLOR.carcass));
        const n = W >= 800 ? (W >= 1400 ? 3 : 2) : 1;
        for (let k = 0; k < n; k++) solids.push(styled(box((W * k) / n + gap / 2, D - 12, z0 + 30, (W * (k + 1)) / n - gap / 2, D, z1 - gap), '#c5d1d4', 0.1));
        solids.push(styled(box(20, D - 30, z0, W - 20, D - 2, z0 + 28), '#fff6dc'));
      } else if (it.type === 'trockenlift') {
        // Two end bars under the ceiling, rods between.
        solids.push(styled(box(0, 0, z1 - 40, 50, D, z1), COLOR.chrome));
        solids.push(styled(box(W - 50, 0, z1 - 40, W, D, z1), COLOR.chrome));
        for (let k = 0; k < 6; k++) {
          const yy = 40 + ((D - 80) * k) / 5;
          solids.push(styled(box(0, yy - 8, z0, W, yy + 8, z0 + 16), COLOR.chrome));
        }
        for (const xx of [25, W - 25]) solids.push(styled(cylinder(xx, D / 2, z1, 6, room.height - z1), COLOR.chrome));
      } else {
        solids.push(styled(box(0, 0, z0, W, D - ft - 1, z1), COLOR.carcass));
        if (it.type === 'dampfabzug') {
          fronts(solids, 0, W, z0 + 90, z1, D, [1], 'none');
          solids.push(styled(box(gap, 0, z0, W - gap, D + 40, z0 + 90), COLOR.steel));
        } else if (it.type === 'klappober') fronts(solids, 0, W, z0, z1, D, [1, 1], 'bottom');
        else if (it.type === 'liftober') {
          doorsAcross(solids, 0, W, z0, z1, D, 'bottom');
          solids.push(styled(box(40, 40, z0 + 40, 60, D - 40, z1 - 40), COLOR.steel));
          solids.push(styled(box(W - 60, 40, z0 + 40, W - 40, D - 40, z1 - 40), COLOR.steel));
        } else if (it.front === 'schubladen') fronts(solids, 0, W, z0, z1, D, [1, 1, 1], 'bottom');
        else if (it.front === 'blende') fronts(solids, 0, W, z0, z1, D, [1], 'none');
        else doorsAcross(solids, 0, W, z0, z1, D, 'bottom');
      }
      if (s.toCeiling && !['sonder_regal', 'regal', 'spiegelschrank', 'trockenlift'].includes(it.type) && z1 < room.height - 30) {
        solids.push(styled(box(0, 0, z1, W, D, room.height), front.color));
      }
    } else if (it.type === 'insel') {
      // Cabinets on the front side, knee room behind, the worktop over all.
      const cd = 600;
      solids.push(styled(box(0, D - cd + 30, 0, W, D - s.plinthSetback, ph), COLOR.plinth));
      solids.push(styled(box(0, D - cd, ph, W, D - ft - 1, ct), COLOR.carcass));
      const n = Math.max(1, Math.round(W / (s.system === 'SMS' ? 550 : 600)));
      for (let k = 0; k < n; k++) fronts(solids, (W * k) / n, (W * (k + 1)) / n, ph, ct, D, k % 2 ? [1] : [3, 3, 2], 'top');
      solids.push(styled(box(0, 0, ct, W, D, s.worktopHeight), top.color));
      solids.push(styled(box(0, D - cd - 19, ph, W, D - cd, ct), front.color));
    } else if (it.type === 'sitzbank') {
      solids.push(styled(box(0, 0, 0, W, D - 50, 80), COLOR.plinth));
      solids.push(styled(box(0, 0, 80, W, D - ft - 1, z1 - 40), COLOR.carcass));
      const n = Math.max(1, Math.round(W / 550));
      for (let k = 0; k < n; k++) fronts(solids, (W * k) / n, (W * (k + 1)) / n, 80, z1 - 40, D, [1], 'top');
      solids.push(styled(box(0, 0, z1 - 40, W, D, z1), front.key === 'eiche' ? front.color : '#b98c5a'));
      solids.push(styled(box(20, 20, z1, W - 20, D - 20, z1 + 60), '#8c9a86'));
    } else if (it.type === 'blende') {
      solids.push(styled(box(0, 0, z0, W, D, z1), front.color));
    } else if (it.type === 'wc') {
      // Pre-wall element, flush plate, hung ceramic with seat.
      const vw = 200;
      solids.push(styled(box(0, 0, 0, W, vw, z1), COLOR.tile));
      solids.push(styled(box(W / 2 - 120, vw, 980, W / 2 + 120, vw + 12, 1140), '#f8f8f6'));
      solids.push(styled(box(W / 2 - 28, vw + 12, 1040, W / 2 + 28, vw + 16, 1080), COLOR.chrome));
      const cx = W / 2;
      const yb = vw + 530 - 180;
      solids.push(styled(box(cx - 170, vw, 300, cx + 170, yb, 420), COLOR.ceramic));
      solids.push(styled(cylinder(cx, yb, 300, 180, 120), COLOR.ceramic));
      solids.push(styled(box(cx - 175, vw + 30, 420, cx + 175, yb, 440), '#fbfbfa'));
      solids.push(styled(cylinder(cx, yb, 420, 185, 20), '#fbfbfa'));
    } else if (it.type === 'dusche' || it.type === 'dusche_walkin') {
      // Floor-level tray of tiles, a drain channel at the wall, glass, a rain shower.
      solids.push(styled(box(0, 0, -1, W, D, 6), '#d3d6d3'));
      solids.push(styled(box(80, 50, 0, W - 80, 120, 8), COLOR.chrome));
      if (it.type === 'dusche') {
        solids.push(styled(box(0, D - 10, 6, W * 0.45, D, z1), COLOR.pane, 0.75));
        solids.push(styled(box(W * 0.45, D - 10, 6, W, D, z1), COLOR.pane, 0.75));
        solids.push(styled(box(W * 0.45 - 6, D, 1000, W * 0.45 + 6, D + 30, 1300), COLOR.chrome));
      } else solids.push(styled(box(0, D - 10, 6, W - 650, D, z1), COLOR.pane, 0.75));
      const hx = it.type === 'dusche' ? W / 2 : (W - 650) / 2;
      solids.push(styled(box(hx - 12, 0, 900, hx + 12, 30, 2150), COLOR.chrome));
      solids.push(styled(box(hx - 12, 0, 2130, hx + 12, 330, 2150), COLOR.chrome));
      solids.push(styled(cylinder(hx, 330, 2110, 130, 20), COLOR.chrome));
      solids.push(styled(box(hx - 70, 30, 1050, hx + 70, 60, 1130), COLOR.chrome));
    } else if (it.type === 'badewanne') {
      solids.push(styled(diff(box(0, 0, 0, W, D, z1), box(70, 70, 160, W - 70, D - 70, z1 + 10)), COLOR.ceramic));
      solids.push(styled(box(0, D - 20, 0, W, D, z1 - 30), COLOR.tile));
      solids.push(styled(cylinder(W - 180, 40, z1, 20, 180), COLOR.chrome));
      solids.push(styled(box(W - 192, 40, z1 + 150, W - 168, 200, z1 + 175), COLOR.chrome));
    } else if (it.type === 'vorwand') {
      const niche = box(W / 2 - 220, D - 90, 750, W / 2 + 220, D + 10, 1000);
      solids.push(styled(diff(box(0, 0, 0, W, D, z1 - 20), niche), COLOR.tile));
      solids.push(styled(box(0, 0, z1 - 20, W, D + 15, z1), top.color));
    } else if (it.type === 'handtuchradiator') {
      for (const xx of [25, W - 25]) solids.push(styled(cylinder(xx, D / 2, z0, 15, z1 - z0), '#ecedeb'));
      for (let zz = z0 + 40; zz < z1 - 30; zz += 70) solids.push(styled(box(25, D / 2 - 12, zz, W - 25, D / 2 + 12, zz + 22), '#ecedeb'));
    } else if (it.type === 'tisch') {
      const th = 30;
      solids.push(styled(box(0, 0, z1 - th, W, D, z1), '#b98c5a'));
      for (const [x, y] of [[60, 60], [W - 120, 60], [60, D - 120], [W - 120, D - 120]]) solids.push(styled(box(x, y, 0, x + 60, y + 60, z1 - th), '#3c3f3a'));
    }
    if (!solids.length) continue;
    const pl = place(spacePl, it.x, it.y, 0, it.rot);
    const name = it.label || c.label;
    const kind = 'CSG';
    const ref = w.add(c.ifc.entity, `${str(gid('item', it.id))},${history},${str(name)},${str(c.hint)},${str(c.ifc.objectType)},${pl},${shape(solids, kind)},${str(c.short)},.${c.ifc.predefined}.`);
    reg(ref, 'item', it.id, c.ifc.entity, name);
    psetFor(ref, it);
    inSpace.push(ref);
    classify(ref, c.bkp ?? (pk.id === 'kueche' ? pk.bkp : c.ifc.entity === 'IFCSANITARYTERMINAL' ? ['251', 'Allgemeine Sanitärapparate'] : c.ifc.entity === 'IFCELECTRICAPPLIANCE' ? null : pk.bkp));
  }

  // --- Worktops -------------------------------------------------------------------------
  for (const t of worktops(project)) {
    const th = s.worktopThickness;
    let solid = box(0, 0, s.worktopHeight - th, t.length, t.depth, s.worktopHeight);
    for (const c of t.cutouts) {
      const bw = Math.min(c.w - 160, 560);
      const cut =
        c.kind === 'becken'
          ? box(c.s + (c.w - bw) / 2 + 14, 74, s.worktopHeight - th - 10, c.s + (c.w + bw) / 2 - 14, 406, s.worktopHeight + 10)
          : c.kind === 'spuele'
          ? box(c.s + 70, 70, s.worktopHeight - th - 10, c.s + c.w - 70, 470, s.worktopHeight + 10)
          : box(c.s + (c.w - Math.min(c.w - 30, 900)) / 2 + 20, 60, s.worktopHeight - th - 10, c.s + c.w - (c.w - Math.min(c.w - 30, 900)) / 2 - 20, 540, s.worktopHeight + 10);
      solid = diff(solid, cut);
    }
    styled(solid, top.color);
    // A splashback strip along the wall.
    const back = s.splashback
      ? styled(box(0, 0, s.worktopHeight, t.length, 10, s.upperBottom), '#dfe3e0', 0.15)
      : styled(box(0, 0, s.worktopHeight, t.length, 12, s.worktopHeight + (pk.id === 'bad' ? 120 : 80)), top.color);
    const pl = place(spacePl, t.p.x, t.p.y, 0, t.rot);
    const ref = w.add(
      'IFCSYSTEMFURNITUREELEMENT',
      `${str(gid('worktop', t.id))},${history},${str(`Abdeckung ${top.label}`)},${str(`${(t.length / 1000).toFixed(2)} m × ${(t.depth / 10).toFixed(0)} cm`)},$,${pl},${shape([solid, back], t.cutouts.length ? 'CSG' : 'SweptSolid')},$,.WORKSURFACE.`,
    );
    reg(ref, 'worktop', t.id, 'IFCSYSTEMFURNITUREELEMENT', 'Abdeckung');
    const props = [
      w.add('IFCPROPERTYSINGLEVALUE', `'Material',$,IFCLABEL(${str(top.label)}),$`),
      w.add('IFCPROPERTYSINGLEVALUE', `'Laenge',$,IFCLENGTHMEASURE(${num(t.length)}),$`),
      w.add('IFCPROPERTYSINGLEVALUE', `'Tiefe',$,IFCLENGTHMEASURE(${num(t.depth)}),$`),
      w.add('IFCPROPERTYSINGLEVALUE', `'Staerke',$,IFCLENGTHMEASURE(${num(th)}),$`),
      w.add('IFCPROPERTYSINGLEVALUE', `'Ausschnitte',$,IFCINTEGER(${t.cutouts.length}),$`),
    ];
    const pset = w.add('IFCPROPERTYSET', `${str(gid('pset', t.id))},${history},${str(pk.pset)},$,(${props.join(',')})`);
    w.add('IFCRELDEFINESBYPROPERTIES', `${str(gid('relpset', t.id))},${history},$,$,(${ref}),${pset}`);
    inSpace.push(ref);
    classify(ref, pk.bkp);
  }

  if (inSpace.length) w.add('IFCRELCONTAINEDINSPATIALSTRUCTURE', `${str(gidR('rel', 'space-items'))},${history},$,$,(${inSpace.join(',')}),${space}`);
  // Classification after BKP: the room's furniture, sanitary objects 251, what the catalogue names.
  for (const [code, g] of byBkp) w.add('IFCRELASSOCIATESCLASSIFICATION', `${str(gidR('rel', 'bkp', code))},${history},$,$,(${g.refs.join(',')}),${bkpRef(code, g.text)}`);
  }

  w.add('IFCRELAGGREGATES', `${str(gid('rel', 'space'))},${history},$,$,${storey},(${spaces.join(',')})`);
  if (inStorey.length) w.add('IFCRELCONTAINEDINSPATIALSTRUCTURE', `${str(gid('rel', 'storey'))},${history},$,$,(${inStorey.join(',')}),${storey}`);
  void PRICE_LEVEL;
  const timestamp = opts.timestamp ?? new Date().toISOString().replace(/\.\d+Z$/, '');
  return { text: w.text({ name: `${title || 'interiors'}.ifc`, timestamp }), products, counts };
}

/** The polygon grown outwards by t (mitred), for the slab under the walls. */
export function offsetPolygon(pts: Array<{ x: number; y: number }>, t: number) {
  const n = pts.length;
  return pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n];
    const b = pts[(i + 1) % n];
    const u1 = norm2(p.x - a.x, p.y - a.y);
    const u2 = norm2(b.x - p.x, b.y - p.y);
    // Outward normals of a ccw polygon: right of the direction.
    const n1 = { x: u1.y, y: -u1.x };
    const n2 = { x: u2.y, y: -u2.x };
    const m = norm2(n1.x + n2.x, n1.y + n2.y);
    const cos = m.x * n1.x + m.y * n1.y || 1;
    return { x: p.x + (m.x * t) / cos, y: p.y + (m.y * t) / cos };
  });
}
function norm2(x: number, y: number) {
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
}
