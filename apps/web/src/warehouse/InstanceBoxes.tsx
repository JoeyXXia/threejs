import { useLayoutEffect, useMemo, useRef } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { DynamicDrawUsage, type InstancedMesh } from 'three';
import type { LayoutResponse } from '@warehouse-twin/contracts';
import type { LocationView } from './inventory-view';
import { pickedLocation, rackInstances, slotInstances, updateInstances, type BoxInstance } from './instance-data';

function BoxBatch({ items, capacity, color, wireframe = false, castShadow, receiveShadow = false, onSelect }: {
  items: readonly BoxInstance[]; capacity: number; color: string; wireframe?: boolean; castShadow: boolean;
  receiveShadow?: boolean; onSelect?: (id: string) => void;
}) {
  const ref = useRef<InstancedMesh>(null);
  const previous = useRef<{ mesh: InstancedMesh; items: readonly BoxInstance[] } | null>(null);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    const mesh = ref.current!;
    if (previous.current?.mesh !== mesh) {
      const attr = mesh.instanceMatrix;
      attr.setUsage(DynamicDrawUsage).onUpload(() => attr.clearUpdateRanges());
    }
    updateInstances(mesh, items, previous.current?.mesh === mesh ? previous.current.items : undefined, !!onSelect);
    previous.current = { mesh, items };
    invalidate();
  }, [items, onSelect, invalidate]);
  const pick = (event: ThreeEvent<MouseEvent>) => {
    const id = pickedLocation(ref.current!, event.instanceId);
    event.stopPropagation();
    if (id !== undefined && event.delta < 4) onSelect?.(id);
  };
  return <instancedMesh ref={ref} args={[undefined, undefined, Math.max(1, capacity)]} visible={items.length > 0}
    castShadow={castShadow} receiveShadow={receiveShadow} {...(onSelect ? { onClick: pick } : {})}>
    <boxGeometry />
    <meshStandardMaterial color={color} wireframe={wireframe} />
  </instancedMesh>;
}

export function RackInstances({ layout }: { layout: LayoutResponse }) {
  const { posts, shelves } = useMemo(() => rackInstances(layout), [layout]);
  return <group onClick={(event) => event.stopPropagation()}>
    <BoxBatch items={posts} capacity={posts.length} color="#465e70" castShadow />
    <BoxBatch items={shelves} capacity={shelves.length} color="#b3b8b1" castShadow receiveShadow />
  </group>;
}

export function SlotInstances({ layout, views, selectedLocationId, onSelect }: {
  layout: LayoutResponse; views: LocationView[]; selectedLocationId: string | null; onSelect: (id: string) => void;
}) {
  const { stocked, empty, side } = useMemo(() => slotInstances(layout, views), [layout, views]);
  const selected = [...stocked, ...empty].find(({ id }) => id === selectedLocationId);
  const capacity = layout.locations.length;
  return <>
    <BoxBatch items={stocked} capacity={capacity} color="#ffffff" castShadow onSelect={onSelect} />
    <BoxBatch items={empty} capacity={capacity} color="#ffffff" wireframe castShadow={false} onSelect={onSelect} />
    {selected && <mesh name="slot-selection" position={selected.position} raycast={() => undefined}>
      <boxGeometry args={[side + .06, side + .06, side + .06]} />
      <meshBasicMaterial color="#276b7e" wireframe />
    </mesh>}
  </>;
}
