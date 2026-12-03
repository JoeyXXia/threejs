import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DirectionalLight, Mesh, Vector3 } from 'three';
import type { RootState } from '@react-three/fiber';
import type { LayoutResponse } from '@warehouse-twin/contracts';
import { cellCenter } from '../warehouse/coordinates';
import type { LocationView } from '../warehouse/inventory-view';
import { WarehouseScene } from '../warehouse/WarehouseScene';
import type { SceneQuality } from '../warehouse/scene-quality';

type Mode = 'all' | 'filtered' | 'reordered' | 'rebuilt' | 'recolored';
const modes = ['all', 'filtered', 'reordered', 'rebuilt', 'recolored'] as const;
const layout: LayoutResponse = {
  spaceId: 'fixture-space', warehouseId: 'fixture-warehouse',
  layoutVersion: { id: 'fixture-layout', version: 1, width: 44, depth: 29, cellSize: 1, origin: { x: 0, z: 0 } },
  zones: [{ id: 'floor-zone', code: 'fixture', kind: 'STORAGE', gridX: 0, gridZ: 0, sizeX: 44, sizeZ: 29 }],
  racks: Array.from({ length: 24 }, (_, n) => ({
    id: 'rack-' + n, code: String(n), zoneId: 'floor-zone', gridX: 1 + 3 * (n % 6), gridZ: 2 + 6 * Math.floor(n / 6),
    sizeX: 2, sizeZ: 4, levels: 3, levelHeight: 1.15,
  })),
  locations: Array.from({ length: 400 }, (_, n) => {
    const x = 22 + n % 20, z = 4 + Math.floor(n / 20);
    return { id: 'slot-' + n, code: String(n), kind: n % 2 ? 'STORAGE' : 'QC', zoneId: 'floor-zone', rackId: null,
      grid: { x, z, level: 0 }, capacity: 50, serviceCell: { x, z } };
  }),
  blockedCells: [],
};
const all: LocationView[] = layout.locations.map((location, n) => {
  const stock = n % 3 !== 0;
  return { location, balances: [], hold: 0, status: stock ? 'AVAILABLE' : 'EMPTY',
    total: { locationId: location.id, code: location.code, capacity: 50, onHand: stock ? 1 : 0, reserved: 0, available: stock ? 1 : 0 } };
});
const rebuilt = { ...layout, layoutVersion: { ...layout.layoutVersion, id: 'fixture-rebuilt' } };
const request = { locationId: null, sequence: 0 };
let getState: RootState['get'] | undefined;
const capture = (state: RootState) => { getState = state.get; };
function Fixture() {
  const [mode, setMode] = useState<Mode>('all');
  const [selection, select] = useState<string | null>(null);
  const [quality, setQuality] = useState<SceneQuality>('standard');
  const [mounted, mount] = useState(true);
  const filtered = all.filter(({ location }) => location.kind === 'STORAGE');
  const views = mode === 'filtered' ? filtered : mode === 'reordered' ? filtered.reverse() : mode === 'recolored'
    ? all.map((view) => view.location.id === 'slot-21'
      ? { ...view, status: 'RESERVED' as const, total: { ...view.total, onHand: 1, reserved: 1, available: 0 } } : view) : all;
  return <>
    <div>{modes.map((value) => <button key={value} onClick={() => { select(null); setMode(value); }}>{value}</button>)}
      <output data-testid="picked">{selection ?? 'none'}</output>
      <label>Fixture quality<select value={quality} onChange={(e) => setQuality(e.target.value as SceneQuality)}>
        <option value="low">Low</option><option value="standard">Standard</option><option value="high">High</option>
      </select></label>
      <button onClick={() => { if (mounted) getState = undefined; mount(!mounted); }}>{mounted ? 'Unmount' : 'Mount'}</button></div>
    <div style={{ width: 960, height: 680 }}>
      {mounted && <WarehouseScene snapshot={{ layout: mode === 'rebuilt' ? rebuilt : layout }} views={views}
        showZones={false} showServiceCells={false} selectedLocationId={selection} zoneFilter="ALL"
        cameraMode="top" cameraRequest={request} onSelect={select} heat={null} onCreated={capture} quality={quality} />}
    </div>
  </>;
}
function current() {
  const state = getState?.();
  if (!state) throw new Error('Scene renderer is not available');
  return state;
}
function point(id: string) {
  const loc = layout.locations.find((location) => location.id === id)!;
  const [x, , z] = cellCenter(layout.layoutVersion, loc.grid.x, loc.grid.z);
  const { camera, gl } = current();
  const p = new Vector3(x, .79, z).project(camera), rect = gl.domElement.getBoundingClientRect();
  return { x: rect.left + (p.x + 1) * rect.width / 2, y: rect.top + (1 - p.y) * rect.height / 2 };
}
function inspect(id: string) {
  let highlight = false, color: string | undefined;
  current().scene.traverse((object) => {
    const mesh = object as import('three').InstancedMesh;
    const ids: string[] | undefined = mesh.userData.locationIds;
    const i = ids?.indexOf(id) ?? -1;
    if (i >= 0 && mesh.instanceColor)
      color = [mesh.instanceColor.getX(i), mesh.instanceColor.getY(i), mesh.instanceColor.getZ(i)].map((n) => n.toFixed(5)).join(',');
    if (mesh.name === 'slot-selection') highlight = true;
  });
  return { highlight, color };
}
const quantile = (sample: number[], q: number) => [...sample].sort((a, b) => a - b)[Math.ceil(sample.length * q) - 1];
async function measure() {
  const { camera, gl, scene } = current();
  const render: number[] = [], frame: number[] = [], counts: [number, number][] = [];
  let previous = 0;
  for (let i = 0; i < 65; i++) {
    const now = await new Promise<number>(requestAnimationFrame);
    const start = performance.now();
    gl.render(scene, camera);
    if (i >= 20) {
      render.push(performance.now() - start);
      frame.push(now - previous);
      counts.push([gl.info.render.calls, gl.info.render.triangles]);
    }
    previous = now;
  }
  if (!counts.every(([calls, tris]) => calls === counts[0]![0] && tris === counts[0]![1])) throw new Error('Unstable draw counts');
  const debug = gl.getContext().getExtension('WEBGL_debug_renderer_info');
  return { slots: layout.locations.length, racks: layout.racks.length, samples: render.length,
    pixels: [gl.domElement.width, gl.domElement.height], dpr: gl.getPixelRatio(),
    camera: { position: camera.position.toArray(), quaternion: camera.quaternion.toArray(), zoom: camera.zoom },
    renderer: debug ? gl.getContext().getParameter(debug.UNMASKED_RENDERER_WEBGL) as string : null,
    calls: counts[0]![0], triangles: counts[0]![1], cpuMs: { p50: quantile(render, .5), p95: quantile(render, .95) },
    frameMs: { p50: quantile(frame, .5), p95: quantile(frame, .95) } };
}
const live = { geometries: 0, shadowTargets: 0, contexts: 0 };
const observed = new WeakSet<object>();
function observe() {
  const { camera, gl, scene } = current();
  gl.render(scene, camera);
  const canvas = gl.domElement;
  if (!observed.has(canvas)) {
    observed.add(canvas); live.contexts++;
    canvas.addEventListener('webglcontextlost', () => { live.contexts--; }, { once: true });
  }
  scene.traverse((object) => {
    if (object instanceof Mesh && !observed.has(object.geometry)) {
      const geometry = object.geometry;
      observed.add(geometry); live.geometries++;
      const release = () => { live.geometries--; geometry.removeEventListener('dispose', release); };
      geometry.addEventListener('dispose', release);
    }
    if (object instanceof DirectionalLight && object.shadow.map && !observed.has(object.shadow.map)) {
      const target = object.shadow.map;
      observed.add(target); live.shadowTargets++;
      const release = () => { live.shadowTargets--; target.removeEventListener('dispose', release); };
      target.addEventListener('dispose', release);
    }
  });
  return { ...gl.info.memory, dpr: gl.getPixelRatio(), shadows: gl.shadowMap.enabled,
    labels: document.querySelectorAll('.scene-slot-label').length, live: { ...live } };
}
Object.assign(window, { day43: { point, measure, inspect, observe, live: () => ({ ...live }) } });
createRoot(document.getElementById('root')!).render(<Fixture />);
