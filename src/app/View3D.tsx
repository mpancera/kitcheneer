/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * The kitchen in 3D, as the IFC file says it: the plan is written to IFC,
 * ifc-lite reads it back into meshes (with its own boolean engine for the
 * cut-outs and the wall openings), three.js draws them. Clicking an element
 * selects it in the plan.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import type { MeshData } from '../geometry.js';
import { meshes as toMeshes } from '../geometry.js';
import type { IfcResult } from '../ifc.js';

interface Props {
  ifc: IfcResult | null;
  selected: string | null;
  onSelect: (id: string | null) => void;
  compact?: boolean;
}

type Three = typeof import('three');

export function View3D({ ifc, selected, onSelect, compact }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<Scene | null>(null);
  const [status, setStatus] = useState('ifc-lite lädt …');
  const [busy, setBusy] = useState(false);
  const [walls, setWalls] = useState(true);
  const [upper, setUpper] = useState(true);
  const [edges, setEdges] = useState(true);
  const [cut, setCut] = useState(true);
  const latest = useRef({ selected, walls, upper, edges, cut });
  latest.current = { selected, walls, upper, edges, cut };

  useEffect(() => {
    let disposed = false;
    (async () => {
      const s = await createScene(host.current!, (id) => onSelect(id));
      if (disposed) return s.dispose();
      api.current = s;
    })();
    return () => {
      disposed = true;
      api.current?.dispose();
      api.current = null;
    };
  }, []);

  useEffect(() => {
    if (!ifc) return;
    let cancelled = false;
    const h = setTimeout(async () => {
      setBusy(true);
      const t0 = performance.now();
      try {
        const ms = await toMeshes(new TextEncoder().encode(ifc.text));
        if (cancelled) return;
        // Wait for the scene on the first run.
        for (let i = 0; i < 50 && !api.current; i++) await new Promise((r) => setTimeout(r, 40));
        api.current?.load(ms, ifc.products);
        api.current?.apply(latest.current);
        const n = new Set(ms.map((m) => m.expressId)).size;
        setStatus(`ifc-lite · ${n} Elemente · ${ms.length} Netze · ${Math.round(performance.now() - t0)} ms`);
      } catch (err) {
        setStatus(`ifc-lite: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        if (!cancelled) setBusy(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(h);
    };
  }, [ifc]);

  useEffect(() => api.current?.apply({ selected, walls, upper, edges, cut }), [selected, walls, upper, edges, cut]);

  return (
    <div class="viewer3d" ref={host}>
      <div class="overlay">
        <div class="seg">
          <button class={walls ? 'on' : ''} onClick={() => setWalls(!walls)} title="Wände, Fenster und Türen">Wände</button>
          <button class={upper ? 'on' : ''} onClick={() => setUpper(!upper)} title="Oberbau ein- und ausblenden">Oberbau</button>
          <button class={edges ? 'on' : ''} onClick={() => setEdges(!edges)} title="Kanten als Linien">Linien</button>
          {<button class={cut ? 'on' : ''} onClick={() => setCut(!cut)} title="Wände zur Kamera hin ausblenden">Puppenhaus</button>}
        </div>
        <button onClick={() => api.current?.home()} title="Ansicht zurücksetzen">⌂</button>
      </div>
      {busy && <div class="busy">rechnet …</div>}
      <div class="statusbar">
        <span>{status}</span>
        {!compact && <span>Ziehen: drehen · Rechts/Shift: schieben · Rad: Zoom · Klick: wählen</span>}
      </div>
    </div>
  );
}

interface Scene {
  load(meshes: MeshData[], products: IfcResult['products']): void;
  apply(o: { selected: string | null; walls: boolean; upper: boolean; edges: boolean; cut: boolean }): void;
  home(): void;
  dispose(): void;
}

async function createScene(host: HTMLElement, onPick: (id: string | null) => void): Promise<Scene> {
  const THREE: Three = await import('three');
  const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.setClearColor(0xf4f4f1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';
  host.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb8b4aa, 1.9));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(-4, 9, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.01;
  scene.add(sun);
  scene.add(sun.target);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 200);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.495;
  const root = new THREE.Group();
  scene.add(root);
  type Mesh = InstanceType<Three['Mesh']>;
  type Lines = InstanceType<Three['LineSegments']>;
  const parts: Array<{ mesh: Mesh; lines: Lines; role: string; id: string; band: string; normal: [number, number] | null }> = [];
  let fitted = false;
  let state = { selected: null as string | null, walls: true, upper: true, edges: true, cut: false };
  let box = new THREE.Box3();

  const resize = () => {
    const r = host.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / Math.max(1, r.height);
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  const lineMat = new THREE.LineBasicMaterial({ color: 0x1b1d17, transparent: true, opacity: 0.55 });
  const selMat = new THREE.MeshStandardMaterial({ color: 0x8fa38a, roughness: 0.6, emissive: 0x1f2a1c });

  const home = () => {
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const s = Math.max(size.x, size.z);
    controls.target.set(c.x, 0.9, c.z);
    camera.position.set(c.x + s * 0.55, s * 0.95, c.z + s * 1.15);
    camera.near = 0.05;
    camera.far = s * 30;
    camera.updateProjectionMatrix();
  };

  let raf = 0;
  const loop = () => {
    controls.update();
    if (state.cut) applyCut();
    renderer.render(scene, camera);
    raf = requestAnimationFrame(loop);
  };
  loop();

  function applyCut() {
    const dir = new THREE.Vector3().subVectors(controls.target, camera.position);
    for (const p of parts) {
      if (p.role !== 'wall' && p.role !== 'window' && p.role !== 'door') continue;
      let vis = state.walls;
      if (vis && p.normal) vis = p.normal[0] * dir.x + p.normal[1] * dir.z > 0.05 ? true : false;
      p.mesh.visible = vis;
      p.lines.visible = vis && state.edges;
    }
  }

  const pick = new THREE.Raycaster();
  let down: { x: number; y: number } | null = null;
  renderer.domElement.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
    const r = renderer.domElement.getBoundingClientRect();
    pick.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hits = pick.intersectObjects(parts.filter((p) => p.mesh.visible && p.role !== 'space').map((p) => p.mesh), false);
    const hit = hits[0]?.object as Mesh | undefined;
    const part = parts.find((p) => p.mesh === hit);
    onPick(part && part.role === 'item' ? part.id : null);
  });

  return {
    load(meshes, products) {
      for (const p of parts) {
        root.remove(p.mesh, p.lines);
        p.mesh.geometry.dispose();
        (p.mesh.material as InstanceType<Three['Material']>).dispose();
        p.lines.geometry.dispose();
      }
      parts.length = 0;
      // Wall normals for the doll's house view: from the room's centre outwards.
      const roomBox = new THREE.Box3();
      for (const m of meshes) {
        const info = products.get(m.expressId);
        if (info?.role !== 'space') continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
        g.computeBoundingBox();
        const b = g.boundingBox!.clone();
        if (m.origin) b.translate(new THREE.Vector3(...m.origin));
        roomBox.union(b);
        g.dispose();
      }
      const rc = roomBox.isEmpty() ? new THREE.Vector3() : roomBox.getCenter(new THREE.Vector3());
      for (const m of meshes) {
        const info = products.get(m.expressId);
        if (!info) continue; // openings and anything the writer did not register
        const role = info.role;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
        g.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
        g.setIndex(new THREE.BufferAttribute(m.indices, 1));
        let [r, gr, b, a] = m.color;
        // Frames and glass of windows and doors in quiet tones, whatever the engine's defaults.
        if (role === 'window') [r, gr, b] = a < 0.99 ? [0.66, 0.77, 0.83] : [0.91, 0.91, 0.89];
        if (role === 'door') [r, gr, b, a] = [0.86, 0.85, 0.82, 1];
        const transparent = a < 0.99 || role === 'space';
        const mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color().setRGB(r, gr, b, THREE.SRGBColorSpace),
          roughness: role === 'window' && a < 1 ? 0.1 : 0.75,
          metalness: Math.abs(r - 0.725) < 0.02 && Math.abs(b - 0.75) < 0.02 ? 0.6 : 0,
          transparent,
          opacity: role === 'space' ? 0 : a,
          depthWrite: !transparent,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1,
        });
        const mesh = new THREE.Mesh(g, mat);
        if (m.origin) mesh.position.set(m.origin[0], m.origin[1], m.origin[2]);
        mesh.castShadow = role !== 'space' && !(role === 'window' && a < 1);
        mesh.receiveShadow = true;
        const lines = new THREE.LineSegments(new THREE.EdgesGeometry(g, 28), lineMat);
        lines.position.copy(mesh.position);
        root.add(mesh, lines);
        if (role === 'space') {
          mesh.visible = false;
          lines.visible = false;
        }
        let normal: [number, number] | null = null;
        if (role === 'wall' || role === 'window' || role === 'door') {
          g.computeBoundingBox();
          const c = g.boundingBox!.getCenter(new THREE.Vector3()).add(mesh.position);
          const d = new THREE.Vector2(c.x - rc.x, c.z - rc.z);
          const sx = roomBox.max.x - roomBox.min.x;
          const sz = roomBox.max.z - roomBox.min.z;
          // Snap to the main axis the wall lies on.
          normal = Math.abs(d.x) / (sx || 1) > Math.abs(d.y) / (sz || 1) ? [Math.sign(d.x), 0] : [0, Math.sign(d.y)];
        }
        const band = info?.cls === 'IFCFURNITURE' || info?.cls === 'IFCELECTRICAPPLIANCE' ? '' : '';
        parts.push({ mesh, lines, role, id: info?.id ?? '', band, normal });
      }
      box = new THREE.Box3();
      for (const p of parts) if (p.role !== 'space') box.expandByObject(p.mesh);
      if (!box.isEmpty()) {
        const c = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3()).length();
        sun.position.set(c.x - size * 0.4, size * 1.2, c.z + size * 0.6);
        sun.target.position.copy(c);
        const cam = sun.shadow.camera;
        cam.left = cam.bottom = -size;
        cam.right = cam.top = size;
        cam.near = 0.1;
        cam.far = size * 4;
        cam.updateProjectionMatrix();
      }
      if (!fitted && !box.isEmpty()) {
        home();
        fitted = true;
      }
    },
    apply(o) {
      state = o;
      for (const p of parts) {
        if (p.role === 'space') continue;
        let vis = true;
        if (p.role === 'wall' || p.role === 'window' || p.role === 'door') vis = o.walls;
        if (p.role === 'item' && !o.upper) {
          p.mesh.geometry.computeBoundingBox();
          const minY = p.mesh.geometry.boundingBox!.min.y + p.mesh.position.y;
          if (minY > 1.2) vis = false;
        }
        p.mesh.visible = vis;
        p.lines.visible = vis && o.edges;
        const isSel = !!o.selected && p.id === o.selected;
        const m = p.mesh.material as InstanceType<Three['MeshStandardMaterial']>;
        m.emissive.setHex(isSel ? 0x2c3a28 : 0x000000);
        void selMat;
      }
      lineMat.opacity = 0.55;
    },
    home,
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      for (const p of parts) {
        p.mesh.geometry.dispose();
        (p.mesh.material as InstanceType<Three['Material']>).dispose();
        p.lines.geometry.dispose();
      }
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
