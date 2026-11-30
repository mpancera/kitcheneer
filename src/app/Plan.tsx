/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The floor plan: black walls, fine lines, wall units dashed overhead, the
 * dimensions outside. Colour only where it means something: the selection,
 * and red or amber where a check fails.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import {
  CATALOG, add, bandOf, center, corners, dirOf, dot, left, mul, newItem, sub, wallOf, zRange,
  type Item, type ItemType, type Project, type Pt,
} from '../model.js';
import { doorZone, onWall, snapItem, worktops } from '../layout.js';
import { triangle, worst, type Finding } from '../checks.js';
import type { Store } from '../store.js';

export type Mode = 'moebel' | 'raum';

/** The type being dragged from the library, readable during dragover. */
export const dragging: { type: ItemType | null } = { type: null };

interface View {
  k: number;
  ox: number;
  oy: number;
}

interface Props {
  store: Store;
  selected: string | null;
  onSelect: (id: string | null) => void;
  mode: Mode;
  findings: Finding[];
  focus: Finding | null;
  layers: { dims: boolean; labels: boolean; triangle: boolean; upper: boolean };
  fitKey: string;
}

const INK = '#1b1d17';
const FINE = '#3d4038';
const SEL = '#5b6957';
const BAD = '#c0392b';
const WARN = '#b7791f';
const OK = '#2e7d4f';

export function Plan({ store, selected, onSelect, mode, findings, focus, layers, fitKey }: Props) {
  const { project, set, commit } = store;
  const { room, items, settings } = project;
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<View>({ k: 0.1, ox: 50, oy: 550 });
  const [ghost, setGhost] = useState<Item | null>(null);
  const [hoverWall, setHoverWall] = useState<number | null>(null);
  const drag = useRef<
    | { kind: 'item'; id: string; off: Pt; moved: boolean }
    | { kind: 'pan'; x: number; y: number; moved: boolean }
    | { kind: 'corner'; i: number }
    | { kind: 'wall'; i: number; start: Pt; pts: Pt[] }
    | { kind: 'opening'; id: string }
    | null
  >(null);

  useLayoutEffect(() => {
    const el = host.current!;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.max(100, r.width), h: Math.max(100, r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Fit the room into the view when the room changes shape or the panel size changes a lot.
  const fit = () => {
    const xs = room.pts.map((p) => p.x);
    const ys = room.pts.map((p) => p.y);
    const pad = 1300;
    const x0 = Math.min(...xs) - pad;
    const x1 = Math.max(...xs) + pad;
    const y0 = Math.min(...ys) - pad;
    const y1 = Math.max(...ys) + pad;
    const k = Math.min(size.w / (x1 - x0), (size.h - 30) / (y1 - y0));
    setView({ k, ox: (size.w - (x1 - x0) * k) / 2 - x0 * k, oy: (size.h - 30 - (y1 - y0) * k) / 2 + y1 * k });
  };
  useEffect(fit, [fitKey, size.w, size.h]);

  const S = (p: Pt) => ({ x: p.x * view.k + view.ox, y: -p.y * view.k + view.oy });
  const W = (x: number, y: number): Pt => ({ x: (x - view.ox) / view.k, y: -(y - view.oy) / view.k });
  const pts = (ps: Pt[]) => ps.map((p) => {
    const q = S(p);
    return `${q.x.toFixed(1)},${q.y.toFixed(1)}`;
  }).join(' ');
  const local = (e: { clientX: number; clientY: number }) => {
    const r = host.current!.getBoundingClientRect();
    return W(e.clientX - r.left, e.clientY - r.top);
  };

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const tops = useMemo(() => worktops(project), [project]);
  const tri = useMemo(() => (layers.triangle ? triangle(project) : null), [project, layers.triangle]);

  // --- Interaction ----------------------------------------------------------------------
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    const t = (e.target as Element).closest('[data-h]') as SVGElement | null;
    const h = t?.dataset.h ?? '';
    const p = local(e);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    if (e.button === 0 && mode === 'moebel' && h.startsWith('item:')) {
      const id = h.slice(5);
      const it = byId.get(id)!;
      onSelect(id);
      drag.current = { kind: 'item', id, off: sub(center(it), p), moved: false };
      return;
    }
    if (e.button === 0 && mode === 'raum') {
      if (h.startsWith('corner:')) {
        drag.current = { kind: 'corner', i: Number(h.slice(7)) };
        return;
      }
      if (h.startsWith('wall:')) {
        drag.current = { kind: 'wall', i: Number(h.slice(5)), start: p, pts: room.pts.map((q) => ({ ...q })) };
        return;
      }
      if (h.startsWith('open:')) {
        drag.current = { kind: 'opening', id: h.slice(5) };
        return;
      }
    }
    if (mode === 'moebel' && !h) onSelect(null);
    drag.current = { kind: 'pan', x: e.clientX, y: e.clientY, moved: false };
  };

  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (mode === 'raum' && !d) {
      const t = (e.target as Element).closest('[data-h]') as SVGElement | null;
      const h = t?.dataset.h ?? '';
      setHoverWall(h.startsWith('wall:') ? Number(h.slice(5)) : null);
    }
    if (!d) return;
    const p = local(e);
    if (d.kind === 'pan') {
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      d.x = e.clientX;
      d.y = e.clientY;
      d.moved = true;
      setView((v) => ({ ...v, ox: v.ox + dx, oy: v.oy + dy }));
    } else if (d.kind === 'item') {
      const it = byId.get(d.id);
      if (!it) return;
      d.moved = true;
      const next = snapItem(project, it, add(p, d.off), e.altKey);
      set((pr) => ({ ...pr, items: pr.items.map((x) => (x.id === it.id ? next : x)) }), { transient: true });
    } else if (d.kind === 'corner') {
      const n = room.pts.length;
      const prev = room.pts[(d.i - 1 + n) % n];
      const next = room.pts[(d.i + 1) % n];
      let x = Math.round(p.x / 50) * 50;
      let y = Math.round(p.y / 50) * 50;
      for (const q of [prev, next]) {
        if (Math.abs(q.x - p.x) < 150) x = q.x;
        if (Math.abs(q.y - p.y) < 150) y = q.y;
      }
      set((pr) => ({ ...pr, room: { ...pr.room, pts: pr.room.pts.map((q, k) => (k === d.i ? { x, y } : q)) } }), { transient: true });
    } else if (d.kind === 'wall') {
      const n = d.pts.length;
      const a = d.pts[d.i];
      const b = d.pts[(d.i + 1) % n];
      const u = { x: b.x - a.x, y: b.y - a.y };
      const l = Math.hypot(u.x, u.y) || 1;
      const nn = left({ x: u.x / l, y: u.y / l });
      const delta = Math.round(dot(sub(p, d.start), nn) / 10) * 10;
      set(
        (pr) => ({
          ...pr,
          room: { ...pr.room, pts: d.pts.map((q, k) => (k === d.i || k === (d.i + 1) % n ? { x: Math.round(q.x + nn.x * delta), y: Math.round(q.y + nn.y * delta) } : q)) },
        }),
        { transient: true },
      );
    } else if (d.kind === 'opening') {
      const op = room.openings.find((o) => o.id === d.id);
      if (!op) return;
      const wl = wallOf(room, op.wall);
      const s = Math.round((dot(sub(p, wl.a), wl.u) - op.width / 2) / 10) * 10;
      const offset = Math.max(0, Math.min(wl.length - op.width, s));
      set((pr) => ({ ...pr, room: { ...pr.room, openings: pr.room.openings.map((o) => (o.id === op.id ? { ...o, offset } : o)) } }), { transient: true });
    }
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d && d.kind !== 'pan') commit();
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const r = host.current!.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    const f = Math.exp(-e.deltaY * 0.0015);
    setView((v) => {
      const k = Math.max(0.01, Math.min(2, v.k * f));
      const g = k / v.k;
      return { k, ox: mx - (mx - v.ox) * g, oy: my - (my - v.oy) * g };
    });
  };
  useEffect(() => {
    const el = host.current!;
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  const onDblClick = (e: MouseEvent) => {
    if (mode !== 'raum') return;
    const t = (e.target as Element).closest('[data-h]') as SVGElement | null;
    const h = t?.dataset.h ?? '';
    if (!h.startsWith('wall:')) return;
    const i = Number(h.slice(5));
    const wl = wallOf(room, i);
    const p = local(e);
    const s = Math.round(dot(sub(p, wl.a), wl.u) / 50) * 50;
    if (s < 200 || s > wl.length - 200) return;
    const q = add(wl.a, mul(wl.u, s));
    const pts2 = [...room.pts];
    pts2.splice(i + 1, 0, { x: Math.round(q.x), y: Math.round(q.y) });
    const openings = room.openings.map((o) => {
      if (o.wall > i) return { ...o, wall: o.wall + 1 };
      if (o.wall === i && o.offset >= s) return { ...o, wall: i + 1, offset: o.offset - s };
      return o;
    });
    set((pr) => ({ ...pr, room: { ...pr.room, pts: pts2, openings } }));
  };

  // Library drag and drop.
  const onDragOver = (e: DragEvent) => {
    if (!dragging.type) return;
    e.preventDefault();
    const p = local(e);
    const it = newItem(dragging.type, settings);
    setGhost(snapItem(project, it, p));
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const type = dragging.type;
    dragging.type = null;
    setGhost(null);
    if (!type) return;
    const it = snapItem(project, newItem(type, settings), local(e));
    set((pr) => ({ ...pr, items: [...pr.items, it] }));
    onSelect(it.id);
  };

  // --- Drawing --------------------------------------------------------------------------
  const k = view.k;
  const t = room.wallThickness;
  const els: JSX.Element[] = [];

  // Floor.
  els.push(<polygon key="floor" points={pts(room.pts)} fill="#fff" stroke="none" />);

  // Door sweeps (under the furniture).
  for (const op of room.openings) {
    if (op.kind !== 'tuer') continue;
    const wl = wallOf(room, op.wall);
    const a = add(wl.a, mul(wl.u, op.offset));
    const b = add(wl.a, mul(wl.u, op.offset + op.width));
    const hinge = op.hinge === 'a' ? a : b;
    const other = op.hinge === 'a' ? b : a;
    const dir = op.inward === false ? mul(wl.n, -1) : wl.n;
    const leafEnd = add(hinge, mul(dir, op.width));
    const H = S(hinge);
    const L = S(leafEnd);
    const O = S(other);
    const r = op.width * k;
    const sweep = cross2(sub(other, hinge), dir) > 0 ? 0 : 1;
    els.push(
      <g key={`sw-${op.id}`} fill="none" stroke={FINE} stroke-width={0.6}>
        <line x1={H.x} y1={H.y} x2={L.x} y2={L.y} stroke-width={1.1} />
        <path d={`M ${L.x} ${L.y} A ${r} ${r} 0 0 ${sweep} ${O.x} ${O.y}`} stroke-dasharray="3 3" />
      </g>,
    );
  }

  // Worktops.
  for (const top of tops) {
    const c = corners({ x: top.p.x, y: top.p.y, rot: top.rot, w: top.length, d: top.depth });
    els.push(<polygon key={top.id} points={pts(c)} fill="#fff" stroke={INK} stroke-width={0.9} />);
  }

  // Elements: base and tall first, then free ones, wall units dashed on top.
  const order = (it: Item) => ({ unter: 1, wand: 1, hoch: 2, frei: 3, ober: 4 })[bandOf(it)];
  const sorted = [...items].sort((a, b) => order(a) - order(b));
  for (const it of sorted) {
    const band = bandOf(it);
    if (band === 'ober' && !layers.upper) continue;
    const c = it.type === 'eckvorrat' ? eckOutline(it) : corners(it);
    const sev = worst(findings, it.id);
    const isSel = it.id === selected;
    const inFocus = focus?.items.includes(it.id);
    const stroke = isSel ? SEL : sev === 'bad' ? BAD : inFocus ? WARN : sev === 'warn' && focus ? WARN : INK;
    const fill = isSel ? 'rgba(91,105,87,0.16)' : sev === 'bad' ? 'rgba(192,57,43,0.10)' : inFocus ? 'rgba(183,121,31,0.12)' : band === 'ober' ? 'none' : '#fff';
    const sw = isSel ? 1.8 : band === 'hoch' ? 1 : 0.8;
    const g: JSX.Element[] = [];
    g.push(<polygon points={pts(c)} fill={fill} stroke={stroke} stroke-width={sw} stroke-dasharray={band === 'ober' ? '6 3' : undefined} />);
    const u = dirOf(it.rot);
    const n = left(u);
    const P = (sx: number, sy: number) => add(add({ x: it.x, y: it.y }, mul(u, sx)), mul(n, sy));
    const line = (a: Pt, b: Pt, extra: Record<string, string | number> = {}) => {
      const A = S(a);
      const B = S(b);
      return <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={stroke} stroke-width={0.6} {...extra} />;
    };
    /** An ellipse in the element's frame, as a polygon. */
    const ell = (cx: number, cy: number, rx: number, ry: number, extra: Record<string, string | number> = {}) => {
      const q: Pt[] = [];
      for (let k = 0; k < 32; k++) q.push(P(cx + rx * Math.cos((k / 32) * 2 * Math.PI), cy + ry * Math.sin((k / 32) * 2 * Math.PI)));
      return <polygon points={pts(q)} fill="none" stroke={stroke} stroke-width={0.7} {...extra} />;
    };
    const rect = (x0: number, y0: number, x1: number, y1: number, extra: Record<string, string | number> = {}) => (
      <polygon points={pts([P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)])} fill="none" stroke={stroke} stroke-width={0.6} {...extra} />
    );
    switch (it.type) {
      case 'waschmaschine':
      case 'tumbler':
        g.push(ell(it.w / 2, it.d / 2 + 20, 190, 190, it.type === 'tumbler' ? { 'stroke-dasharray': '4 2' } : {}));
        break;
      case 'waschturm':
        g.push(line(c[0], c[2]));
        g.push(line(c[1], c[3]));
        g.push(ell(it.w / 2, it.d / 2, 190, 190));
        break;
      case 'putzschrank':
      case 'buegelstation':
      case 'bad_hoch':
        g.push(line(c[0], c[2]));
        g.push(line(c[1], c[3]));
        break;
      case 'waeschesammler':
        for (let k = 0; k < 3; k++) g.push(ell((it.w * (k + 0.5)) / 3, it.d / 2, it.w / 7, it.w / 7));
        break;
      case 'trockenlift':
        for (let k = 0; k < 6; k++) g.push(line(P(0, 40 + ((it.d - 80) * k) / 5), P(it.w, 40 + ((it.d - 80) * k) / 5), { 'stroke-dasharray': '6 3' }));
        break;
      case 'ausguss': {
        g.push(rect(70, 70, it.w - 70, 470));
        const tp = S(P(it.w / 2, 40));
        g.push(<circle cx={tp.x} cy={tp.y} r={Math.max(1, 22 * k)} fill={stroke} />);
        break;
      }
      case 'waschtisch':
      case 'waschtisch_doppel': {
        const n = CATALOG[it.type].basins ?? 1;
        for (let j = 0; j < n; j++) {
          const cx = (it.w * (j + 0.5)) / n;
          const bw = Math.min(it.w / n - 160, 560);
          g.push(ell(cx, 240, bw / 2, 170));
          const tp = S(P(cx, 30));
          g.push(<circle cx={tp.x} cy={tp.y} r={Math.max(1, 20 * k)} fill={stroke} />);
        }
        break;
      }
      case 'wc': {
        g.push(line(P(0, 200), P(it.w, 200)));
        g.push(ell(it.w / 2, 200 + 270, 180, 260));
        g.push(ell(it.w / 2, 200 + 290, 120, 190));
        break;
      }
      case 'dusche':
      case 'dusche_walkin': {
        g.push(line(c[0], c[2], { 'stroke-dasharray': '2 3' }));
        g.push(line(c[1], c[3], { 'stroke-dasharray': '2 3' }));
        g.push(rect(80, 50, it.w - 80, 120));
        const glassTo = it.type === 'dusche' ? it.w : it.w - 650;
        g.push(line(P(0, it.d - 5), P(glassTo, it.d - 5), { 'stroke-width': 2 }));
        break;
      }
      case 'badewanne': {
        const q: Pt[] = [];
        const rx = (it.w - 140) / 2;
        const ry = (it.d - 140) / 2;
        for (let j = 0; j < 40; j++) {
          const a = (j / 40) * 2 * Math.PI;
          const cx = Math.cos(a);
          const cy = Math.sin(a);
          // A rounded rectangle: a superellipse.
          q.push(P(it.w / 2 + rx * Math.sign(cx) * Math.abs(cx) ** 0.35, it.d / 2 + ry * Math.sign(cy) * Math.abs(cy) ** 0.35));
        }
        g.push(<polygon points={pts(q)} fill="none" stroke={stroke} stroke-width={0.7} />);
        const dr = S(P(it.w - 200, it.d / 2));
        g.push(<circle cx={dr.x} cy={dr.y} r={Math.max(1, 25 * k)} fill="none" stroke={stroke} stroke-width={0.6} />);
        break;
      }
      case 'vorwand':
        g.push(line(P(it.w / 2 - 220, it.d - 90), P(it.w / 2 + 220, it.d - 90), { 'stroke-dasharray': '3 2' }));
        break;
      case 'spiegelschrank':
        g.push(line(P(0, it.d - 10), P(it.w, it.d - 10), { 'stroke-dasharray': '6 3' }));
        break;
      case 'kuehlschrank':
      case 'hochschrank':
      case 'backofen_hoch':
        g.push(line(c[0], c[2]));
        g.push(line(c[1], c[3]));
        break;
      case 'spuele': {
        const bw = it.w - 140;
        const r = [P((it.w - bw) / 2, 70), P((it.w + bw) / 2, 70), P((it.w + bw) / 2, 470), P((it.w - bw) / 2, 470)];
        g.push(<polygon points={pts(r)} fill="none" stroke={stroke} stroke-width={0.7} stroke-linejoin="round" />);
        const dc = S(P(it.w / 2, 300));
        g.push(<circle cx={dc.x} cy={dc.y} r={Math.max(1.2, 25 * k)} fill="none" stroke={stroke} stroke-width={0.6} />);
        const tp = S(P(it.w / 2, 40));
        g.push(<circle cx={tp.x} cy={tp.y} r={Math.max(1, 22 * k)} fill={stroke} />);
        break;
      }
      case 'kochfeld':
      case 'backofen': {
        const pw = Math.min(it.w - 30, 900);
        const x0 = (it.w - pw) / 2;
        const spots = pw > 700 ? [[0.2, 0.3], [0.2, 0.72], [0.5, 0.5], [0.8, 0.3], [0.8, 0.72]] : [[0.28, 0.3], [0.28, 0.72], [0.72, 0.3], [0.72, 0.72]];
        spots.forEach(([fx, fy], j) => {
          const q = S(P(x0 + fx * pw, 40 + fy * 520));
          g.push(<circle cx={q.x} cy={q.y} r={(j % 2 ? 85 : 105) * k} fill="none" stroke={stroke} stroke-width={0.6} />);
        });
        break;
      }
      case 'geschirrspueler':
        g.push(line(P(0, it.d - 40), P(it.w, it.d - 40), { 'stroke-dasharray': '2 2' }));
        break;
      case 'eckschrank': {
        const bx = it.fronts === 1 ? 620 : it.w - 620;
        g.push(line(P(bx, 0), P(bx, it.d), { 'stroke-dasharray': '2 3' }));
        break;
      }
      case 'dampfabzug':
        g.push(line(c[0], c[2], { 'stroke-dasharray': '6 3' }));
        g.push(line(c[1], c[3], { 'stroke-dasharray': '6 3' }));
        break;
      case 'insel': {
        g.push(line(P(0, it.d - 600), P(it.w, it.d - 600), { 'stroke-dasharray': '2 3' }));
        break;
      }
      case 'tisch': {
        // Chairs: one each side every 60 cm.
        const nChairs = Math.max(1, Math.floor(it.w / 600));
        for (let j = 0; j < nChairs; j++) {
          const cx = (it.w / nChairs) * (j + 0.5);
          for (const [y0, y1] of [[-450, -50], [it.d + 50, it.d + 450]]) {
            const r = [P(cx - 200, y0), P(cx + 200, y0), P(cx + 200, y1), P(cx - 200, y1)];
            g.push(<polygon points={pts(r)} fill="none" stroke={FINE} stroke-width={0.5} />);
          }
        }
        break;
      }
    }
    if (layers.labels && it.type !== 'passleiste') {
      const cc = S(add(add({ x: it.x, y: it.y }, mul(u, it.w / 2)), mul(n, band === 'ober' ? it.d * 0.28 : band === 'unter' && it.d >= 500 ? it.d * 0.68 : it.d / 2)));
      const fs = Math.max(7, Math.min(11, 120 * k));
      if (it.w * k > 18) {
        g.push(
          <text x={cc.x} y={cc.y + fs * 0.35} font-size={fs} text-anchor="middle" fill={stroke} font-family="Plex Mono, ui-monospace, monospace" style={{ pointerEvents: 'none' }}>
            {CATALOG[it.type].short}
          </text>,
        );
      }
    }
    els.push(
      <g key={it.id} data-h={`item:${it.id}`} style={{ cursor: mode === 'moebel' ? 'move' : 'default', pointerEvents: mode === 'moebel' ? 'all' : 'none' }}>
        {g}
      </g>,
    );
  }

  // Walls: black poché, openings cut out.
  for (let i = 0; i < room.pts.length; i++) {
    const wl = wallOf(room, i);
    const out = mul(wl.n, -t);
    if (room.open?.includes(i)) {
      const A = S(wl.a);
      const B = S(wl.b);
      els.push(<line key={`ow${i}`} x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={FINE} stroke-width={0.6} stroke-dasharray="8 4 2 4" />);
      continue;
    }
    // Corners: extend into the neighbours so the poché closes (mitre by extending t both ways).
    const ops = room.openings.filter((o) => o.wall === i).sort((a, b) => a.offset - b.offset);
    let s = -t;
    const segs: Array<[number, number]> = [];
    for (const o of ops) {
      segs.push([s, o.offset]);
      s = o.offset + o.width;
    }
    segs.push([s, wl.length + t]);
    for (const [s0, s1] of segs) {
      if (s1 - s0 <= 0) continue;
      const q = [add(wl.a, mul(wl.u, s0)), add(wl.a, mul(wl.u, s1)), add(add(wl.a, mul(wl.u, s1)), out), add(add(wl.a, mul(wl.u, s0)), out)];
      els.push(<polygon key={`w${i}-${s0}`} points={pts(q)} fill={INK} stroke={INK} stroke-width={0.5} />);
    }
    for (const o of ops) {
      const a = add(wl.a, mul(wl.u, o.offset));
      const b = add(wl.a, mul(wl.u, o.offset + o.width));
      const g: JSX.Element[] = [];
      const ln = (p: Pt, q: Pt, w = 0.6) => {
        const P1 = S(p);
        const P2 = S(q);
        return <line x1={P1.x} y1={P1.y} x2={P2.x} y2={P2.y} stroke={INK} stroke-width={w} />;
      };
      if (o.kind === 'fenster') {
        g.push(ln(a, b, 0.6), ln(add(a, out), add(b, out), 0.6));
        g.push(ln(add(a, mul(out, 0.5)), add(b, mul(out, 0.5)), 0.9));
        g.push(ln(a, add(a, out), 0.6), ln(b, add(b, out), 0.6));
        if (o.sill < 300) g.push(ln(add(a, mul(wl.n, 30)), add(b, mul(wl.n, 30)), 0.4));
      } else {
        g.push(ln(a, add(a, out), 0.6), ln(b, add(b, out), 0.6));
      }
      const zone = [add(a, mul(wl.n, 60)), add(b, mul(wl.n, 60)), add(b, out), add(a, out)];
      g.push(<polygon points={pts(zone)} fill="transparent" stroke="none" />);
      els.push(
        <g key={`op-${o.id}`} data-h={`open:${o.id}`} style={{ cursor: mode === 'raum' ? 'ew-resize' : 'default' }}>
          {g}
        </g>,
      );
    }
  }

  // Room editing: wall and corner handles.
  if (mode === 'raum') {
    for (let i = 0; i < room.pts.length; i++) {
      const wl = wallOf(room, i);
      const band = [wl.a, wl.b, add(wl.b, mul(wl.n, -t)), add(wl.a, mul(wl.n, -t))];
      const m = S(add(add(wl.a, mul(wl.u, wl.length / 2)), mul(wl.n, 260)));
      els.push(
        <g key={`wh${i}`} data-h={`wall:${i}`} style={{ cursor: Math.abs(wl.u.x) > Math.abs(wl.u.y) ? 'ns-resize' : 'ew-resize' }}>
          <polygon points={pts(band)} fill={hoverWall === i ? 'rgba(91,105,87,0.55)' : 'transparent'} stroke="none" />
          <rect x={m.x - 26} y={m.y - 9} width={52} height={18} rx={3} fill="#fff" stroke={SEL} stroke-width={0.8} />
          <text x={m.x} y={m.y + 3.5} font-size={10} text-anchor="middle" fill={SEL} font-family="Plex Mono, ui-monospace, monospace">
            {Math.round(wl.length) / 10}
          </text>
        </g>,
      );
    }
    room.pts.forEach((p, i) => {
      const q = S(p);
      els.push(
        <g key={`c${i}`} data-h={`corner:${i}`} style={{ cursor: 'move' }}>
          <circle cx={q.x} cy={q.y} r={10} fill="transparent" />
          <circle cx={q.x} cy={q.y} r={5} fill="#fff" stroke={SEL} stroke-width={1.6} />
        </g>,
      );
    });
  }

  // Dimensions outside the walls: a chain of edges and the overall length.
  if (layers.dims) {
    for (let i = 0; i < room.pts.length; i++) {
      if (room.open?.includes(i)) continue;
      const wl = wallOf(room, i);
      const marks = new Set<number>([0, Math.round(wl.length)]);
      for (const it of items) {
        if (bandOf(it) !== 'unter' && bandOf(it) !== 'hoch') continue;
        const at = onWall(room, i, it);
        if (at) {
          marks.add(Math.round(at.s));
          marks.add(Math.round(at.s + it.w));
        }
      }
      for (const o of room.openings.filter((o) => o.wall === i)) {
        marks.add(o.offset);
        marks.add(o.offset + o.width);
      }
      const ms = [...marks].filter((x) => x >= 0 && x <= wl.length + 0.5).sort((a, b) => a - b);
      const chain = (offs: number, list: number[], key: string) => {
        const base = (s: number) => add(add(wl.a, mul(wl.u, s)), mul(wl.n, -(t + offs)));
        const A = S(base(list[0]));
        const B = S(base(list[list.length - 1]));
        const g: JSX.Element[] = [<line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={FINE} stroke-width={0.5} />];
        const tick = 4;
        const ux = (B.x - A.x) / (Math.hypot(B.x - A.x, B.y - A.y) || 1);
        const uy = (B.y - A.y) / (Math.hypot(B.x - A.x, B.y - A.y) || 1);
        // 45° ticks.
        const tx = (ux - uy) * 0.7071;
        const ty = (uy + ux) * 0.7071;
        list.forEach((s) => {
          const q = S(base(s));
          g.push(<line x1={q.x - tx * tick} y1={q.y - ty * tick} x2={q.x + tx * tick} y2={q.y + ty * tick} stroke={INK} stroke-width={0.9} />);
        });
        for (let j = 0; j < list.length - 1; j++) {
          const l = list[j + 1] - list[j];
          if (l * k < 20) continue;
          const mPt = base((list[j] + list[j + 1]) / 2);
          const q = S(add(mPt, mul(wl.n, -80 / Math.max(0.4, k * 10))));
          let ang = (Math.atan2(uy, ux) * 180) / Math.PI;
          if (ang > 90 || ang < -90) ang += 180;
          g.push(
            <text x={q.x} y={q.y} font-size={9.5} text-anchor="middle" fill={INK} font-family="Plex Mono, ui-monospace, monospace" transform={`rotate(${ang} ${q.x} ${q.y})`} dy={-2}>
              {Math.round(l) / 10}
            </text>,
          );
        }
        return <g key={key}>{g}</g>;
      };
      els.push(chain(300, ms, `d1-${i}`));
      els.push(chain(650, [0, Math.round(wl.length)], `d2-${i}`));
    }
  }

  // The working triangle and clearance lines of the focused check.
  if (tri) {
    const bad = findings.some((f) => f.rule === 'Arbeitsdreieck' && f.severity === 'warn');
    const col = bad ? WARN : OK;
    els.push(<polygon key="tri" points={pts([tri.sink, tri.hob, tri.fridge])} fill={bad ? 'rgba(183,121,31,0.06)' : 'rgba(46,125,79,0.06)'} stroke={col} stroke-width={1} stroke-dasharray="5 3" style={{ pointerEvents: 'none' }} />);
    for (const q of [tri.sink, tri.hob, tri.fridge]) {
      const Q = S(q);
      els.push(<circle key={`tp${q.x},${q.y}`} cx={Q.x} cy={Q.y} r={3} fill={col} style={{ pointerEvents: 'none' }} />);
    }
  }
  for (const f of findings) {
    if (!f.line || f.rule === 'Arbeitsdreieck') continue;
    if (focus && f !== focus) continue;
    const A = S(f.line[0]);
    const B = S(f.line[1]);
    const col = f.severity === 'bad' ? BAD : WARN;
    els.push(
      <g key={`fl-${f.id}`} style={{ pointerEvents: 'none' }}>
        <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke={col} stroke-width={1.2} marker-start="url(#arr)" marker-end="url(#arr)" />
        <text x={(A.x + B.x) / 2 + 5} y={(A.y + B.y) / 2} font-size={10} fill={col} font-family="Plex Mono, ui-monospace, monospace">
          {(Math.hypot(f.line[1].x - f.line[0].x, f.line[1].y - f.line[0].y) / 1000).toFixed(2)}
        </text>
      </g>,
    );
  }
  if (focus?.rule === 'Tür' || focus?.rule === 'Bewegungsfläche') {
    for (const op of room.openings.filter((o) => o.kind === 'tuer')) {
      els.push(<polygon key={`dz-${op.id}`} points={pts(doorZone(room, op))} fill="rgba(192,57,43,0.08)" stroke={BAD} stroke-width={0.6} stroke-dasharray="3 2" style={{ pointerEvents: 'none' }} />);
    }
  }

  // Ghost while dropping from the library.
  if (ghost) els.push(<polygon key="ghost" points={pts(corners(ghost))} fill="rgba(91,105,87,0.2)" stroke={SEL} stroke-width={1.4} stroke-dasharray="4 2" />);

  // North arrow and scale bar.
  const bar = niceBar(k);
  els.push(
    <g key="scale" transform={`translate(16 ${size.h - 44})`} style={{ pointerEvents: 'none' }}>
      <rect x={0} y={0} width={bar.px / 2} height={4} fill={INK} />
      <rect x={bar.px / 2} y={0} width={bar.px / 2} height={4} fill="#fff" stroke={INK} stroke-width={0.6} />
      <text x={0} y={16} font-size={9.5} font-family="Plex Mono, ui-monospace, monospace" fill={INK}>0</text>
      <text x={bar.px} y={16} font-size={9.5} font-family="Plex Mono, ui-monospace, monospace" fill={INK} text-anchor="end">{bar.label}</text>
    </g>,
  );

  const sel = selected ? byId.get(selected) : null;
  const [z0, z1] = sel ? zRange(sel, settings) : [0, 0];

  return (
    <div
      ref={host}
      class="paper"
      onDragOver={onDragOver as never}
      onDragLeave={() => setGhost(null)}
      onDrop={onDrop as never}
    >
      <svg onPointerDown={onDown as never} onPointerMove={onMove as never} onPointerUp={onUp} onPointerCancel={onUp} onDblClick={onDblClick as never} style={{ cursor: drag.current?.kind === 'pan' ? 'grabbing' : 'default' }}>
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 2 L 5 5 L 0 8" fill="none" stroke={BAD} stroke-width="1.4" />
          </marker>
        </defs>
        {els}
      </svg>
      <div class="statusbar">
        <span>1:{Math.round(1 / (k * 0.2646)) /* px are 0.2646 mm on a 96 dpi screen */}</span>
        {sel ? (
          <span>
            {CATALOG[sel.type].label} · {sel.w / 10} × {sel.d / 10} × {Math.round(z1 - z0) / 10} cm{z0 > 0 ? ` · UK ${z0 / 10}` : ''}
          </span>
        ) : (
          <span>{mode === 'raum' ? 'Ecken und Wände ziehen · Doppelklick auf eine Wand setzt einen Knick · Fenster und Türen entlang der Wand ziehen' : 'Ziehen dockt an Wände und Nachbarn an · Alt: frei · Mausrad: Zoom'}</span>
        )}
      </div>
    </div>
  );
}

/** Footprint of the corner pantry: a square with a diagonal front. */
function eckOutline(it: Item): Pt[] {
  const u = dirOf(it.rot);
  const n = left(u);
  const flip = it.fronts === 1;
  const P = (x: number, y: number) => add(add({ x: it.x, y: it.y }, mul(u, flip ? it.w - x : x)), mul(n, y));
  return [P(0, 0), P(it.w, 0), P(it.w, it.d), P(it.w - 600, it.d), P(0, 600)];
}

function cross2(a: Pt, b: Pt) {
  return a.x * b.y - a.y * b.x;
}

function niceBar(k: number): { px: number; label: string } {
  const target = 110 / k;
  const steps = [500, 1000, 2000, 5000, 10000];
  const mm = steps.find((s) => s >= target * 0.6) ?? 10000;
  return { px: mm * k, label: `${mm / 1000} m` };
}
