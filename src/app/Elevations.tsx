/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Wall elevations: each wall seen from inside the room, with the fronts, the
 * worktop, the openings and a height chain. Black on white, for the joiner.
 */

import type { JSX } from 'preact';
import { CATALOG, bandOf, carcassRange, carcassTop, hasPlinth, wallOf, zRange, type Item, type Project } from '../model.js';
import { onWall } from '../layout.js';

const INK = '#1b1d17';
const FINE = '#55584f';

type Part = { x0: number; x1: number; z0: number; z1: number; kind: 'front' | 'glass' | 'steel' | 'open' | 'plate'; handle?: 'top' | 'bottom' | 'vertical' };

/** The fronts of an element in its own frame (x along the width, z up), as the IFC builds them. */
export function frontsOf(it: Item, p: Project): Part[] {
  const s = p.settings;
  const [z0, z1] = zRange(it, s);
  const ph = s.plinthHeight;
  const ct = carcassTop(s);
  const W = it.w;
  const out: Part[] = [];
  const rows = (x0: number, x1: number, a: number, b: number, rel: number[], handle?: Part['handle'], kind: Part['kind'] = 'front') => {
    const t = rel.reduce((x, y) => x + y, 0);
    let z = a;
    for (const r of rel) {
      const h = ((b - a) * r) / t;
      out.push({ x0, x1, z0: z, z1: z + h, kind, handle });
      z += h;
    }
  };
  const doors = (a: number, b: number, handle?: Part['handle']) => {
    if (W >= 800) {
      rows(0, W / 2, a, b, [1], handle);
      rows(W / 2, W, a, b, [1], handle);
    } else rows(0, W, a, b, [1], handle);
  };
  const [cb, ctop] = carcassRange(it, s);
  switch (it.type) {
    case 'unterschrank':
    case 'spuele':
    case 'ausguss':
      doors(ph, ct, 'top');
      break;
    case 'waschmaschine':
    case 'tumbler': {
      const hgt = Math.min(850, ct - 5);
      out.push({ x0: 0, x1: W, z0: hgt - 110, z1: hgt, kind: 'plate' });
      out.push({ x0: W / 2 - 170, x1: W / 2 + 170, z0: (hgt - 110) / 2 + 40 - 170, z1: (hgt - 110) / 2 + 40 + 170, kind: 'glass' });
      break;
    }
    case 'waschturm': {
      rows(0, W, ph, 380, [1], 'top');
      out.push({ x0: 19, x1: W - 19, z0: 380, z1: Math.min(z1 - 60, 2080), kind: 'open' });
      out.push({ x0: W / 2 - 165, x1: W / 2 + 165, z0: 380 + 425 - 205, z1: 380 + 425 + 125, kind: 'glass' });
      out.push({ x0: W / 2 - 165, x1: W / 2 + 165, z0: 1230 + 425 - 205, z1: 1230 + 425 + 125, kind: 'glass' });
      rows(0, W, Math.min(z1 - 60, 2080), z1, [1], 'bottom');
      break;
    }
    case 'waeschesammler':
      rows(0, W, ph, ct, [1], 'top');
      break;
    case 'buegelstation':
    case 'putzschrank':
      rows(0, W, ph, z1, [1], 'vertical');
      break;
    case 'bad_hoch':
      rows(0, W, z0, z1, [1], 'vertical');
      break;
    case 'waschtisch':
    case 'waschtisch_doppel': {
      const n = CATALOG[it.type].basins ?? 1;
      for (let k = 0; k < n; k++) rows((W * k) / n, (W * (k + 1)) / n, cb, ctop, [1, 1]);
      break;
    }
    case 'bad_unter':
      if (W >= 800) {
        rows(0, W / 2, cb, ctop, [1, 1]);
        rows(W / 2, W, cb, ctop, [1, 1]);
      } else rows(0, W, cb, ctop, [1, 1]);
      break;
    case 'spiegelschrank': {
      const n = W >= 800 ? (W >= 1400 ? 3 : 2) : 1;
      for (let k = 0; k < n; k++) out.push({ x0: (W * k) / n, x1: (W * (k + 1)) / n, z0: z0 + 30, z1, kind: 'glass' });
      out.push({ x0: 20, x1: W - 20, z0, z1: z0 + 28, kind: 'plate' });
      break;
    }
    case 'trockenlift':
      out.push({ x0: 0, x1: W, z0, z1, kind: 'steel' });
      break;
    case 'wc':
      out.push({ x0: W / 2 - 120, x1: W / 2 + 120, z0: 980, z1: 1140, kind: 'plate' });
      out.push({ x0: W / 2 - 180, x1: W / 2 + 180, z0: 300, z1: 440, kind: 'plate' });
      break;
    case 'dusche':
      out.push({ x0: 0, x1: W * 0.45, z0: 6, z1, kind: 'open' });
      out.push({ x0: W * 0.45, x1: W, z0: 6, z1, kind: 'open' });
      break;
    case 'dusche_walkin':
      out.push({ x0: 0, x1: W - 650, z0: 6, z1, kind: 'open' });
      break;
    case 'badewanne':
      out.push({ x0: 0, x1: W, z0: 0, z1: z1 - 30, kind: 'plate' });
      break;
    case 'vorwand':
      out.push({ x0: W / 2 - 220, x1: W / 2 + 220, z0: 750, z1: 1000, kind: 'open' });
      break;
    case 'handtuchradiator':
      for (let zz = z0 + 40; zz < z1 - 30; zz += 140) out.push({ x0: 25, x1: W - 25, z0: zz, z1: zz + 22, kind: 'steel' });
      break;
    case 'schubladen':
    case 'kochfeld':
    case 'kochfeld_unsichtbar':
      rows(0, W, ph, ct, [3, 3, 2], 'top');
      break;
    case 'kochfeld_abzug':
      rows(0, W, ph, ct, [3, 2], 'top');
      break;
    case 'eckschrank':
      if (it.fronts === 1) rows(620, W, ph, ct, [1], 'top');
      else rows(0, W - 620, ph, ct, [1], 'top');
      break;
    case 'geschirrspueler':
      rows(0, W, ph, ct, [1], 'top');
      break;
    case 'backofen':
      rows(0, W, ph, ct - 640, [1], 'top');
      out.push({ x0: 0, x1: W, z0: ct - 640, z1: ct - 140, kind: 'glass' });
      out.push({ x0: 0, x1: W, z0: ct - 140, z1: ct, kind: 'steel' });
      break;
    case 'kuehlschrank':
      rows(0, W, ph, z1, [7, 11], 'vertical');
      break;
    case 'hochschrank':
      rows(0, W, ph, z1, [13, 5], 'vertical');
      break;
    case 'backofen_hoch':
      rows(0, W, ph, 800, [1], 'top');
      out.push({ x0: 0, x1: W, z0: 800, z1: 1310, kind: 'glass' }, { x0: 0, x1: W, z0: 1310, z1: 1400, kind: 'steel' });
      out.push({ x0: 0, x1: W, z0: 1400, z1: 1780, kind: 'glass' }, { x0: 0, x1: W, z0: 1780, z1: 1860, kind: 'steel' });
      rows(0, W, 1860, z1, [1], 'bottom');
      break;
    case 'gs_hoch':
      doors(ph, 800, 'top');
      rows(0, W, 800, 1400, [1], 'top');
      rows(0, W, 1400, z1, [1], 'bottom');
      break;
    case 'geraeteschrank':
      doors(ph, 900, 'top');
      out.push({ x0: 19, x1: W - 19, z0: 900, z1: 1500, kind: 'open' });
      doors(1500, z1, 'bottom');
      break;
    case 'eckvorrat':
      rows(0, W - 600, ph, z1, [1, 1].slice(0, 1), 'vertical');
      break;
    case 'oberschrank':
    case 'liftober':
      doors(z0, z1, 'bottom');
      break;
    case 'klappober':
      rows(0, W, z0, z1, [1, 1], 'bottom');
      break;
    case 'dampfabzug':
      out.push({ x0: 0, x1: W, z0, z1: z0 + 90, kind: 'steel' });
      rows(0, W, z0 + 90, z1, [1]);
      break;
    case 'aufsatzschrank': {
      const niche = Math.min(400, (z1 - z0) / 3);
      out.push({ x0: 0, x1: W, z0, z1: z0 + niche, kind: 'steel' });
      doors(z0 + niche, z1, 'bottom');
      break;
    }
    case 'regal':
      out.push({ x0: 0, x1: W, z0, z1, kind: 'plate' });
      break;
    case 'sonder_regal':
      out.push({ x0: 18, x1: W - 18, z0: z0 + 18, z1: z1 - 18, kind: 'open' });
      break;
    case 'passleiste':
      rows(0, W, ph, ct, [1]);
      break;
    case 'sonder_unter':
    case 'sonder_hoch':
    case 'sonder_ober': {
      const a = bandOf(it) === 'ober' ? z0 : ph;
      const b = bandOf(it) === 'unter' ? ct : z1;
      if (it.front === 'offen') out.push({ x0: 19, x1: W - 19, z0: a + 19, z1: b - 19, kind: 'open' });
      else if (it.front === 'schubladen') rows(0, W, a, b, bandOf(it) === 'hoch' ? [2, 2, 2, 3, 3] : [3, 3, 2], bandOf(it) === 'ober' ? 'bottom' : 'top');
      else if (it.front === 'blende') rows(0, W, a, b, [1]);
      else doors(a, b, bandOf(it) === 'ober' ? 'bottom' : 'top');
      break;
    }
    case 'blende':
      rows(0, W, z0, z1, [1]);
      break;
  }
  return out;
}

export function Elevations({ project, selected, onSelect }: { project: Project; selected: string | null; onSelect: (id: string) => void }) {
  const { room } = project;
  const pages: JSX.Element[] = [];
  for (let i = 0; i < room.pts.length; i++) {
    if (room.open?.includes(i)) continue;
    const wl = wallOf(room, i);
    const its = project.items.map((it) => ({ it, at: onWall(room, i, it, 40) })).filter((x) => x.at);
    const ops = room.openings.filter((o) => o.wall === i);
    if (!its.length) continue;
    pages.push(
      <div class="page elev" key={i}>
        <div class="row spread">
          <h2>Ansicht Wand {i + 1}</h2>
          <span class="muted small mono">{(wl.length / 1000).toFixed(2)} m · {its.length} Elemente · 1:20</span>
        </div>
        <Elevation project={project} wall={i} selected={selected} onSelect={onSelect} />
      </div>,
    );
  }
  return (
    <div class="sheet">
      {pages.length ? pages : <div class="page muted">Noch keine Elemente an einer Wand.</div>}
    </div>
  );
}

function Elevation({ project, wall, selected, onSelect }: { project: Project; wall: number; selected: string | null; onSelect: (id: string) => void }) {
  const { room, settings: s } = project;
  const wl = wallOf(room, wall);
  const L = wl.length;
  const H = room.height;
  const t = room.wallThickness;
  const padL = 900;
  const padR = 300;
  const padT = 250;
  const padB = 700;
  const X = (sAlong: number) => L - sAlong;
  const Y = (z: number) => H - z;
  const els: JSX.Element[] = [];
  const nss = { 'vector-effect': 'non-scaling-stroke' } as Record<string, string>;
  const fs = 70;

  // Wall outline, floor and ceiling in section.
  els.push(<rect key="wall" x={0} y={0} width={L} height={H} fill="#fff" stroke={FINE} stroke-width={0.6} {...nss} />);
  els.push(<rect key="floor" x={-t} y={H} width={L + 2 * t} height={180} fill={INK} />);
  els.push(<rect key="ceil" x={-t} y={-180} width={L + 2 * t} height={180} fill={INK} />);
  els.push(<rect key="wl" x={-t} y={-180} width={t} height={H + 360} fill={INK} />);
  els.push(<rect key="wr" x={L} y={-180} width={t} height={H + 360} fill={INK} />);

  for (const o of room.openings.filter((o) => o.wall === wall)) {
    const x0 = X(o.offset + o.width);
    const g: JSX.Element[] = [<rect x={x0} y={Y(o.sill + o.height)} width={o.width} height={o.height} fill="#fff" stroke={INK} stroke-width={0.9} {...nss} />];
    if (o.kind === 'fenster') {
      g.push(<rect x={x0 + 60} y={Y(o.sill + o.height) + 60} width={o.width - 120} height={o.height - 120} fill="none" stroke={FINE} stroke-width={0.5} {...nss} />);
      if (o.width > 1000) g.push(<line x1={x0 + o.width / 2} y1={Y(o.sill + o.height)} x2={x0 + o.width / 2} y2={Y(o.sill)} stroke={FINE} stroke-width={0.5} {...nss} />);
    } else {
      const hingeRight = o.hinge !== 'a';
      g.push(<polyline points={`${hingeRight ? x0 + o.width : x0},${Y(0)} ${hingeRight ? x0 : x0 + o.width},${Y(o.height / 2)} ${hingeRight ? x0 + o.width : x0},${Y(o.height)}`} fill="none" stroke={FINE} stroke-width={0.5} stroke-dasharray="40 25" {...nss} />);
    }
    els.push(<g key={o.id}>{g}</g>);
  }

  const its = project.items.map((it) => ({ it, at: onWall(room, wall, it, 40) })).filter((x) => x.at) as Array<{ it: Item; at: { s: number } }>;
  const order = (it: Item) => ({ unter: 1, wand: 1, hoch: 2, frei: 3, ober: 4 })[bandOf(it)];
  its.sort((a, b) => order(a.it) - order(b.it));

  // Worktop band: over the base units.
  for (const { it, at } of its) {
    if (bandOf(it) !== 'unter' || it.type === 'passleiste') continue;
    // The worktop over machines and vanities too.
    els.push(<rect key={`wt${it.id}`} x={X(at.s + it.w)} y={Y(s.worktopHeight)} width={it.w} height={s.worktopThickness} fill="#fff" stroke={INK} stroke-width={0.9} {...nss} />);
    if (s.splashback) els.push(<rect key={`sb${it.id}`} x={X(at.s + it.w)} y={Y(s.upperBottom)} width={it.w} height={s.upperBottom - s.worktopHeight} fill="url(#hatch)" stroke="none" />);
  }

  for (const { it, at } of its) {
    const band = bandOf(it);
    const [z0, z1] = zRange(it, s);
    const isSel = it.id === selected;
    const col = isSel ? '#5b6957' : INK;
    const x = (lx: number) => X(at.s + lx);
    const g: JSX.Element[] = [];
    const bottom = band === 'unter' || band === 'hoch' ? carcassRange(it, s)[0] : z0;
    const top = band === 'unter' ? carcassTop(s) : z1;
    if (hasPlinth(it)) {
      // Plinth, set back.
      g.push(<rect x={x(it.w)} y={Y(s.plinthHeight)} width={it.w} height={s.plinthHeight} fill={s.plinthDrawers ? '#fff' : '#ecebe6'} stroke={FINE} stroke-width={0.5} {...nss} />);
    }
    if (band !== 'frei') g.push(<rect x={x(it.w)} y={Y(top)} width={it.w} height={top - bottom} fill={isSel ? 'rgba(91,105,87,0.12)' : '#fff'} stroke={col} stroke-width={isSel ? 1.6 : 0.9} {...nss} />);
    else g.push(<rect x={x(it.w)} y={Y(z1)} width={it.w} height={z1 - z0} fill="#fff" stroke={col} stroke-width={0.9} {...nss} />);
    for (const f of frontsOf(it, project)) {
      const gap = 3;
      const fx = x(f.x1) + gap / 2;
      const fw = f.x1 - f.x0 - gap;
      const fy = Y(f.z1) + gap / 2;
      const fh = f.z1 - f.z0 - gap;
      const fill = f.kind === 'glass' ? '#3a3d39' : f.kind === 'steel' ? '#d4d6d3' : f.kind === 'open' ? 'url(#hatch)' : 'none';
      g.push(<rect x={fx} y={fy} width={fw} height={fh} fill={fill} stroke={col} stroke-width={0.6} {...nss} />);
      // Door opening triangles point to the hinge side: a quiet convention for the joiner.
      if (f.kind === 'front' && fw > 120 && fh > 300 && !['schubladen', 'kochfeld'].includes(it.type) && f.z1 - f.z0 > 400) {
        g.push(<polyline points={`${fx},${fy} ${fx + fw},${fy + fh / 2} ${fx},${fy + fh}`} fill="none" stroke={FINE} stroke-width={0.35} stroke-dasharray="30 20" {...nss} />);
      }
      if (f.handle) {
        const hw = Math.min(400, fw * 0.6);
        const cx = fx + fw / 2;
        if (f.handle === 'vertical') g.push(<line x1={fx + 55} y1={fy + 60} x2={fx + 55} y2={Math.min(fy + fh - 60, fy + 660)} stroke={col} stroke-width={1.6} {...nss} />);
        else {
          const hy = f.handle === 'top' ? fy + 40 : fy + fh - 40;
          g.push(<line x1={cx - hw / 2} y1={hy} x2={cx + hw / 2} y2={hy} stroke={col} stroke-width={1.6} {...nss} />);
        }
      }
    }
    if (s.toCeiling && ((band === 'hoch' && hasPlinth(it)) || (band === 'ober' && !['regal', 'sonder_regal', 'spiegelschrank', 'trockenlift'].includes(it.type))) && z1 < H - 30) {
      g.push(<rect x={x(it.w)} y={Y(H)} width={it.w} height={H - z1} fill="#fff" stroke={FINE} stroke-width={0.6} {...nss} />);
    }
    const label = CATALOG[it.type].short;
    g.push(
      <text x={x(it.w / 2)} y={Y((z0 + z1) / 2) + fs / 3} font-size={fs * 0.9} text-anchor="middle" fill={col} font-family="Plex Mono, ui-monospace, monospace" opacity={0.55}>
        {label}
      </text>,
    );
    els.push(
      <g key={it.id} onClick={() => onSelect(it.id)} style={{ cursor: 'pointer' }}>
        {g}
      </g>,
    );
  }

  // Height chain on the left.
  const hs = [...new Set([0, s.plinthHeight, s.worktopHeight, s.upperBottom, s.upperBottom + s.upperHeight, s.tallHeight, H])].filter((z) => z <= H).sort((a, b) => a - b);
  const hx = -t - 380;
  els.push(<line key="hl" x1={hx} y1={Y(0)} x2={hx} y2={Y(H)} stroke={FINE} stroke-width={0.5} {...nss} />);
  hs.forEach((z, k) => {
    els.push(<line key={`ht${k}`} x1={hx - 30} y1={Y(z) + 30} x2={hx + 30} y2={Y(z) - 30} stroke={INK} stroke-width={1} {...nss} />);
    els.push(<text key={`hv${k}`} x={hx - 60} y={Y(z) + fs / 3} font-size={fs} text-anchor="end" font-family="Plex Mono, ui-monospace, monospace" fill={INK}>{z / 10}</text>);
  });

  // Width chain below.
  const marks = new Set<number>([0, L]);
  for (const { it, at } of its) {
    if (bandOf(it) === 'ober') continue;
    marks.add(X(at.s));
    marks.add(X(at.s + it.w));
  }
  const ms = [...marks].filter((m) => m >= -1 && m <= L + 1).sort((a, b) => a - b);
  const cy = H + 420;
  els.push(<line key="cl" x1={ms[0]} y1={cy} x2={ms[ms.length - 1]} y2={cy} stroke={FINE} stroke-width={0.5} {...nss} />);
  ms.forEach((m, k) => els.push(<line key={`ct${k}`} x1={m - 30} y1={cy + 30} x2={m + 30} y2={cy - 30} stroke={INK} stroke-width={1} {...nss} />));
  for (let k = 0; k < ms.length - 1; k++) {
    const l = ms[k + 1] - ms[k];
    if (l < 150) continue;
    els.push(<text key={`cv${k}`} x={(ms[k] + ms[k + 1]) / 2} y={cy - 40} font-size={fs} text-anchor="middle" font-family="Plex Mono, ui-monospace, monospace" fill={INK}>{Math.round(l) / 10}</text>);
  }
  els.push(<text key="tot" x={L / 2} y={cy + 140} font-size={fs} text-anchor="middle" font-family="Plex Mono, ui-monospace, monospace" fill={INK}>{Math.round(L) / 10}</text>);

  return (
    <svg viewBox={`${-t - padL} ${-padT - 180} ${L + 2 * t + padL + padR} ${H + padT + padB + 360}`} preserveAspectRatio="xMidYMid meet">
      <defs>
        <pattern id="hatch" width="60" height="60" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="60" stroke="#9a9d93" stroke-width="4" />
        </pattern>
      </defs>
      {els}
    </svg>
  );
}
