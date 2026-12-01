import { describe, expect, it } from 'vitest';
import { BoxGeometry, Color, InstancedMesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { pickedLocation, updateInstances, type BoxInstance } from './instance-data';

const slot = (id: string, x: number, color = '#398572'): BoxInstance => ({ id, position: [x, 0, 0], size: [1, 1, 1], color });
const ray = (x: number) => new Raycaster(new Vector3(x, 4, 0), new Vector3(0, -1, 0));

describe('warehouse instance identity and uploads', () => {
  const testMesh = () => new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 4);
  const target = (mesh: InstancedMesh, x: number) => pickedLocation(mesh, ray(x).intersectObject(mesh)[0]?.instanceId);
  it('keeps business ids after filter, sort, and mesh reconstruction', () => {
    const a = slot('aisle-A', 0), b = slot('aisle-B', 4), c = slot('aisle-C', 7);
    const mesh = testMesh();
    updateInstances(mesh, [a, b, c], undefined, true);
    expect(target(mesh, 4)).toBe(b.id);
    updateInstances(mesh, [c, b], [a, b, c], true);
    expect(target(mesh, 4)).toBe(b.id);
    expect(target(mesh, 0)).toBeUndefined();
    updateInstances(mesh, [b, c], [c, b], true);
    expect(target(mesh, 7)).toBe(c.id);
    expect(pickedLocation(mesh, 2)).toBeUndefined();
    const rebuilt = testMesh();
    updateInstances(rebuilt, [slot(c.id, 10)], undefined, true);
    expect(target(rebuilt, 10)).toBe(c.id);
    expect(target(rebuilt, 7)).toBeUndefined();
    updateInstances(rebuilt, [], [slot(c.id, 10)], true);
    expect(target(rebuilt, 10)).toBeUndefined();
  });

  it('uploads only changed channels and invalidates bounds for relocation', () => {
    const a = slot('A', 0), b = slot('B', 4), mesh = testMesh();
    updateInstances(mesh, [a, b], undefined, true);
    expect(target(mesh, 4)).toBe('B');
    const version = mesh.instanceMatrix.version;
    const recolored = slot('B', 4, '#3e77b0');
    updateInstances(mesh, [a, recolored], [a, b], true);
    expect(mesh.instanceMatrix.version).toBe(version);
    expect(mesh.instanceColor?.updateRanges).toEqual([{ start: 3, count: 3 }]);
    const color = new Color();
    mesh.getColorAt(1, color);
    expect(color.getHexString()).toBe('3e77b0');
    const moved = slot('B', 50, '#3e77b0');
    updateInstances(mesh, [a, moved], [a, recolored], true);
    expect(mesh.instanceMatrix.updateRanges).toEqual([{ start: 16, count: 16 }]);
    expect(target(mesh, 50)).toBe('B');
    expect(target(mesh, 4)).toBeUndefined();
  });
});
