import { useCallback, useEffect, useState } from 'react';
import { Canvas, useThree, type RootState } from '@react-three/fiber';
import { Grid, Html } from '@react-three/drei';
import type { FleetResponse, ReplayFrame, RobotSnapshot, WarehouseSnapshot } from '@warehouse-twin/contracts';
import { cellCenter, rectangle } from './coordinates';
import { zoneAppearance } from './zone-palette';
import { RackInstances, SlotInstances } from './InstanceBoxes';
import type { LocationView, ZoneFilter } from './inventory-view';
import type { CameraMode } from './scene-store';
import { CameraRig } from './CameraRig';
import { FleetModels } from './FleetModels';
import { RobotModel } from './RobotModel';
import type { PoseBuffer } from './pose-buffer';
import { heatColor, type HeatCell, type HeatMode } from './operations';
import { labelLocations, sceneQuality, type SceneQuality } from './scene-quality';

function ContextWatch({ onLost }: { onLost: () => void }) {
  const canvas = useThree((state) => state.gl.domElement);
  useEffect(() => {
    const handle = (event: Event) => { event.preventDefault(); onLost(); };
    canvas.addEventListener('webglcontextlost', handle);
    return () => canvas.removeEventListener('webglcontextlost', handle);
  }, [canvas, onLost]);
  return null;
}

type Props = { snapshot: Pick<WarehouseSnapshot, 'layout'>; fleet?: FleetResponse | null; robot?: RobotSnapshot | null; views: LocationView[]; showZones: boolean; showServiceCells: boolean; selectedLocationId: string | null;
  zoneFilter: ZoneFilter; cameraMode: CameraMode; cameraRequest: { locationId: string | null; sequence: number }; onSelect: (id: string | null) => void;
  heat: { mode: Exclude<HeatMode, 'off'>; cells: HeatCell[] } | null;
  replay?: { robots: ReplayFrame['state']['robots']; closed: { x: number; z: number }[]; task: string };
  visual?: { poses: PoseBuffer; watermark: number; epoch: number };
  onCreated?: (state: RootState) => void;
  quality?: SceneQuality;
};

export function WarehouseScene({ snapshot, fleet, robot, views, showZones, showServiceCells, selectedLocationId, zoneFilter, cameraMode, cameraRequest, onSelect, heat, replay, visual, onCreated, quality = 'standard' }: Props) {
  const [lost, setLost] = useState(false);
  const onLost = useCallback(() => setLost(true), []);
  const preset = sceneQuality[quality];
  const { layout } = snapshot;
  const grid = layout.layoutVersion;
  const floor = rectangle(grid, 0, 0, grid.width, grid.depth);
  const [cx, , cz] = floor.position;
  const size = Math.max(floor.width, floor.depth);
  const services = [...new Map(views.map(({ location }) => [`${location.serviceCell.x},${location.serviceCell.z}`, location.serviceCell])).values()];
  if (lost) return <p role="alert" className="scene-fallback">WebGL 上下文已丢失，请重新载入场景。</p>;
  return <Canvas key={grid.id} shadows={preset.shadows ? 'percentage' : false} dpr={preset.dpr} frameloop="demand" {...(onCreated ? { onCreated } : {})}
      onPointerMissed={() => onSelect(null)}
      camera={{ position: [cx + size * .65, size * .8, cz + size * .9], fov: 42, near: .1, far: size * 10 }}
      fallback={<p role="alert">当前设备不支持 WebGL，API 汇总仍可查看。</p>}>
      <ContextWatch onLost={onLost} />
      <color attach="background" args={['#edf2ef']} />
      <ambientLight intensity={1.1} />
      <hemisphereLight args={['#ffffff', '#a7b5a7', 1.2]} />
      <directionalLight key={String(preset.shadows)} castShadow={preset.shadows} position={[cx + 8, size, cz - 6]} intensity={2.2}
        shadow-mapSize={[1024, 1024]} shadow-camera-left={-size} shadow-camera-right={size}
        shadow-camera-top={size} shadow-camera-bottom={-size} shadow-camera-far={size * 4} shadow-bias={-.001} />
      <mesh position={[cx, -.09, cz]} receiveShadow onClick={(event) => { event.stopPropagation(); if (event.delta < 4) onSelect(null); }}><boxGeometry args={[floor.width, .16, floor.depth]} /><meshStandardMaterial color="#d7dfd9" /></mesh>
      <Grid position={[cx, .003, cz]} args={[floor.width, floor.depth]} cellSize={grid.cellSize} sectionSize={grid.cellSize * 5}
        cellColor="#b6c3ba" sectionColor="#92a89b" fadeDistance={size * 4} />
      {showZones && preset.zoneFill && layout.zones.filter((zone) => zoneFilter === 'ALL' || zone.kind === zoneFilter).map((zone) => {
        const rect = rectangle(grid, zone.gridX, zone.gridZ, zone.sizeX, zone.sizeZ);
        return <mesh key={zone.id} position={[rect.position[0], .018, rect.position[2]]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[rect.width, rect.depth]} /><meshStandardMaterial color={zoneAppearance[zone.kind].color} transparent opacity={.32} depthWrite={false} />
        </mesh>;
      })}
      {heat && heat.cells.map((cell) => {
        const [x, , z] = cellCenter(grid, cell.x, cell.z);
        return <mesh key={`${cell.x}:${cell.z}`} position={[x, .028, z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2} raycast={() => undefined}>
          <planeGeometry args={[grid.cellSize * .9, grid.cellSize * .9]} />
          <meshBasicMaterial color={heatColor(heat.mode, cell.value)} transparent opacity={.78} depthWrite={false}
            depthTest={heat.mode === 'wait'} />
        </mesh>;
      })}
      <RackInstances layout={layout} />
      <SlotInstances layout={layout} views={views} selectedLocationId={selectedLocationId} onSelect={onSelect} />
      {labelLocations(views, selectedLocationId, preset.labels).map(({ location }) => {
        const [x, , z] = cellCenter(grid, location.grid.x, location.grid.z);
        const levelHeight = layout.racks.find((rack) => rack.id === location.rackId)?.levelHeight ?? 0;
        return <Html key={location.id} center position={[x, location.grid.level * levelHeight + .2 + grid.cellSize, z]}
          zIndexRange={[1, 0]} style={{ pointerEvents: 'none' }}>
          <span className="scene-slot-label" aria-hidden="true">{location.code}</span>
        </Html>;
      })}
      {showServiceCells && services.map((cell) => {
        const [x, , z] = cellCenter(grid, cell.x, cell.z);
        return <mesh key={`${cell.x},${cell.z}`} position={[x, .05, z]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[grid.cellSize * .2, grid.cellSize * .28, 24]} /><meshBasicMaterial color="#376f85" />
        </mesh>;
      })}
      <CameraRig layout={layout} mode={cameraMode} request={cameraRequest} />
      {replay && <>
        {replay.closed.map((c) => {
          const [x, , z] = cellCenter(grid, c.x, c.z);
          return <mesh key={`${c.x}:${c.z}`} position={[x, .04, z]}><boxGeometry args={[grid.cellSize * .9, .08, grid.cellSize * .9]} />
            <meshStandardMaterial color="#c43832" wireframe /></mesh>;
        })}
        {replay.robots.map((r) => {
          const [x, , z] = cellCenter(grid, r.cell.x, r.cell.z);
          const highlighted = replay.task && r.taskId === replay.task;
          return <group key={r.id} position={[x, .24, z]}>
            <mesh><boxGeometry args={[grid.cellSize * .6, .35, grid.cellSize * .7]} />
              <meshStandardMaterial color={highlighted ? '#f0a923' : r.fault ? '#ac3e38' : '#246c9d'} /></mesh>
            {r.carrying && <mesh position={[0, .33, 0]}><boxGeometry args={[.35, .3, .35]} /><meshStandardMaterial color="#b17f46" /></mesh>}
          </group>;
        })}
      </>}
      {!replay && fleet && fleet.layoutId === grid.id && fleet.layoutVersion === grid.version && <FleetModels fleet={fleet} grid={grid} poses={visual?.poses} />}
      {!replay && !fleet && robot && robot.layoutId === grid.id && robot.layoutVersion === grid.version && <RobotModel key={robot.taskId} snapshot={robot} grid={grid} visual={visual} />}
    </Canvas>;
}
