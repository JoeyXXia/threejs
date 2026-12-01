import { Color, DynamicDrawUsage, InstancedMesh, Matrix4 } from 'three';
import type { LayoutResponse } from '@warehouse-twin/contracts';
import { cellCenter, rectangle } from './coordinates';
import { inventoryAppearance, type LocationView } from './inventory-view';

type Vector = [number, number, number];
export type BoxInstance = { id: string; position: Vector; size: Vector; color?: string };

export function rackInstances(layout: LayoutResponse) {
  const posts: BoxInstance[] = [], shelves: BoxInstance[] = [];
  for (const rack of layout.racks) {
    const rect = rectangle(layout.layoutVersion, rack.gridX, rack.gridZ, rack.sizeX, rack.sizeZ);
    const [x, , z] = rect.position;
    const height = rack.levels * rack.levelHeight;
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
      posts.push({ id: `${rack.id}:${dx}:${dz}`,
        position: [x + dx * (rect.width / 2 - .05), height / 2, z + dz * (rect.depth / 2 - .05)],
        size: [.08, height, .08] });
    }
    for (let level = 0; level <= rack.levels; level++) {
      shelves.push({ id: `${rack.id}:${level}`, position: [x, level * rack.levelHeight + .09, z],
        size: [rect.width, .12, rect.depth] });
    }
  }
  return { posts, shelves };
}

export function slotInstances(layout: LayoutResponse, views: readonly LocationView[]) {
  const heights = new Map(layout.racks.map((rack) => [rack.id, rack.levelHeight]));
  const stocked: BoxInstance[] = [], empty: BoxInstance[] = [];
  const grid = layout.layoutVersion, side = grid.cellSize * .64;
  for (const { location, total, status } of views) {
    const [x, , z] = cellCenter(grid, location.grid.x, location.grid.z);
    const y = location.grid.level * (heights.get(location.rackId ?? '') ?? 0) + .14 + side / 2;
    const target = total.onHand > 0 ? stocked : empty;
    target.push({ id: location.id, position: [x, y, z], size: [side, side, side], color: inventoryAppearance[status].color });
  }
  return { stocked, empty, side };
}

const same = (a: Vector, b: Vector) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

export function updateInstances(mesh: InstancedMesh, items: readonly BoxInstance[], previous: readonly BoxInstance[] | undefined, pickable: boolean) {
  const matrix = new Matrix4(), color = new Color();
  let transforms = false, colors = false;
  const countChanged = mesh.count !== items.length;
  for (const [i, item] of items.entries()) {
    const before = previous?.[i];
    if (!before || !same(before.position, item.position) || !same(before.size, item.size)) {
      matrix.makeScale(...item.size).setPosition(...item.position);
      mesh.setMatrixAt(i, matrix);
      if (previous) mesh.instanceMatrix.addUpdateRange(i * 16, 16);
      transforms = true;
    }
    if (item.color !== undefined && item.color !== before?.color) {
      const current = mesh.instanceColor;
      mesh.setColorAt(i, color.set(item.color));
      if (current && previous) current.addUpdateRange(i * 3, 3);
      if (!current) {
        const attr = mesh.instanceColor!;
        attr.setUsage(DynamicDrawUsage).onUpload(() => attr.clearUpdateRanges());
      }
      colors = true;
    }
  }
  mesh.count = items.length;
  if (transforms) mesh.instanceMatrix.needsUpdate = true;
  if (colors) mesh.instanceColor!.needsUpdate = true;
  if (transforms || countChanged) {
    // Frustum culling and InstancedMesh.raycast cache the aggregate sphere.
    mesh.boundingSphere = null;
    mesh.boundingBox = null;
  }
  if (pickable) mesh.userData.locationIds = items.map((item) => item.id);
}

export function pickedLocation(mesh: InstancedMesh, index: number | undefined): string | undefined {
  return index === undefined || index < 0 || index >= mesh.count ? undefined : mesh.userData.locationIds?.[index];
}
