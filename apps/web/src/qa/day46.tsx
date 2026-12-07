import { createRoot } from 'react-dom/client';
import type { RootState } from '@react-three/fiber';
import type { LayoutResponse, ReplayFrame } from '@warehouse-twin/contracts';
import { WarehouseScene } from '../warehouse/WarehouseScene';
import type { LocationView } from '../warehouse/inventory-view';

const query = new URLSearchParams(location.search);
const slots = Number(query.get('slots') ?? 500), cars = Number(query.get('cars') ?? 5);
if (![100, 500, 2000].includes(slots) || ![1, 5, 10].includes(cars)) throw new Error('Invalid Day46 fixture dimensions');
const quality = query.get('quality') === 'low' ? 'low' : 'standard';
const motion = query.get('motion') !== 'still';
const layout: LayoutResponse = {
  spaceId: 'fixture-space', warehouseId: 'fixture-warehouse',
  layoutVersion: { id: 'fixture-day46', version: 1, width: 60, depth: 45, cellSize: 1, origin: { x: 0, z: 0 } },
  zones: [{ id: 'storage', code: 'storage', kind: 'STORAGE', gridX: 0, gridZ: 0, sizeX: 60, sizeZ: 45 }],
  racks: Array.from({ length: 24 }, (_, i) => ({ id: 'rack-' + i, code: String(i), zoneId: 'storage', gridX: 2 + i * 2,
    gridZ: 42, sizeX: 2, sizeZ: 2, levels: 3, levelHeight: 1.15 })),
  locations: Array.from({ length: slots }, (_, i) => {
    const x = 1 + i % 50, z = 1 + Math.floor(i / 50);
    return { id: 'slot-' + i, code: String(i), kind: 'STORAGE', zoneId: 'storage', rackId: null,
      grid: { x, z, level: 0 }, serviceCell: { x, z }, capacity: 50 };
  }),
  blockedCells: [],
};
const views: LocationView[] = layout.locations.map((location, i) => {
  const n = Number(i % 3 !== 0);
  return { location, hold: 0, balances: [], status: n ? 'AVAILABLE' : 'EMPTY',
    total: { locationId: location.id, code: location.code, capacity: 50, onHand: n, reserved: 0, available: n } };
});
const replay: { robots: ReplayFrame['state']['robots']; closed: never[]; task: string } = {
  robots: Array.from({ length: cars }, (_, i) => ({
    id: 'fixture-' + i, cell: { x: 53, z: 3 + i * 4 }, from: { x: 53, z: 3 + i * 4 },
    battery: 10000, taskId: null, ledgerTaskId: null, phase: 'IDLE', carrying: i % 2 === 1, fault: false, charging: false, waitReason: null,
  })),
  closed: [], task: '',
};
let get: RootState['get'] | undefined;
let active = false;
const capture = (state: RootState) => { get = state.get; };
const round = (v: number) => +v.toFixed(2);
const percentile = (a: number[], p: number) => round([...a].sort((x, y) => x - y)[Math.ceil(a.length * p) - 1]!);
const frame = () => new Promise<number>(requestAnimationFrame);
async function measure() {
  const state = get?.();
  if (!state || active) throw new Error('No available renderer for the benchmark');
  active = true;
  const { gl, camera, scene } = state;
  const draw = (ms: number) => {
    const angle = .53 + (motion ? .27 * Math.sin(2 * Math.PI * ms / 20000) : 0);
    camera.position.set(30 + 61 * Math.sin(angle), 59, 22.5 + 61 * Math.cos(angle));
    camera.lookAt(30, 0, 22.5);
    gl.render(scene, camera);
  };
  try {
    let now = await frame();
    const warm = now;
    while (now - warm < 5000) { draw(now - warm); now = await frame(); }
    const begin = now;
    const intervals = [], cpu = [], calls = [], triangles = [];
    do {
      const previous = now;
      draw(now - begin);
      cpu.push(performance.now() - now); // rAF timestamp to CPU return, not GPU completion
      calls.push(gl.info.render.calls); triangles.push(gl.info.render.triangles);
      now = await frame();
      intervals.push(now - previous);
    } while (now - begin < 60000);
    const debug = gl.getContext().getExtension('WEBGL_debug_renderer_info');
    return { slots, cars, quality, motion, elapsedMs: round(now - begin), frames: intervals.length, rafP95Ms: percentile(intervals, .95),
      cpuP95Ms: percentile(cpu, .95), drawCallsP95: percentile(calls, .95), trianglesP95: percentile(triangles, .95),
      dpr: gl.getPixelRatio(), deviceDpr: devicePixelRatio, pixels: [gl.domElement.width, gl.domElement.height],
      renderer: debug ? gl.getContext().getParameter(debug.UNMASKED_RENDERER_WEBGL) as string : null,
      ua: navigator.userAgent, visibility: document.visibilityState };
  } finally { active = false; }
}
Object.assign(window, { day46: { measure } });
createRoot(document.getElementById('root')!).render(<div style={{ width: 960, height: 680 }}>
  <WarehouseScene snapshot={{ layout }} views={views} replay={replay} showZones={false} showServiceCells={false}
    selectedLocationId={null} zoneFilter="ALL" cameraMode="perspective" cameraRequest={{ locationId: null, sequence: 0 }}
    onSelect={() => {}} heat={null} quality={quality} onCreated={capture} />
</div>);
