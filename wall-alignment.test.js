import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alignApplianceToWall, nearestApplianceWallPlacement, applianceCorners, fitsAppliance, householdPresets } from './geometry.js';

const videoRoom = () => ({ points: [[-20, -20], [370, -20], [370, 80], [370, 180], [180, 180], [-20, 180]], thickness: 15 });
const videoTable = () => ({ ...householdPresets.table, width: 117.9, wallSnap: true, x: 296.4, y: 74.5, rotation: 0 });
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} should equal ${expected}`);

test('recorded regression: a 118 cm table aligns across the join between two 100 cm segments', () => {
  const room = videoRoom(), table = videoTable();
  for (const index of [1, 2]) {
    const placed = alignApplianceToWall(room, table, index);
    assert.ok(placed, 'collinear segments must form a single usable span');
    close(placed.x, 325.5); close(placed.y, 74.5);
    assert.equal(placed.rotation, 90);
    assert.ok(fitsAppliance(room.points, placed));
    close(Math.max(...applianceCorners(placed).map(p => p[0])), 370 - room.thickness / 2);
  }
});

test('capture distance follows the footprint edge when width and depth swap', () => {
  const room = videoRoom(), table = videoTable(), maxGap = 18 / 1.45;
  const candidate = nearestApplianceWallPlacement(room, table, maxGap);
  assert.ok(candidate);
  assert.ok(Math.abs(candidate.x - table.x) > maxGap, 'the old centre-distance test would reject this snap');
  close(candidate.x, 325.5);
  assert.equal(candidate.rotation, 90);
  const near = { ...table, x: 300 };
  assert.ok(nearestApplianceWallPlacement(room, near, 3.6));
  assert.equal(nearestApplianceWallPlacement(room, near, 3.5), null);
});

test('equivalent segmented and unsplit walls produce the same snap', () => {
  const segmented = videoRoom(), plain = { ...segmented, points: [[-20, -20], [370, -20], [370, 180], [-20, 180]] };
  assert.deepEqual(nearestApplianceWallPlacement(segmented, videoTable(), 15), nearestApplianceWallPlacement(plain, videoTable(), 15));
});

test('a collinear wall run spans the closing vertex and works in both windings', () => {
  const points = [[0, 100], [0, 0], [300, 0], [300, 200], [0, 200]];
  const table = { ...videoTable(), x: 66.45, y: 100 };
  for (const outline of [points, [...points].reverse()]) {
    const room = { points: outline, thickness: 15 };
    const candidate = nearestApplianceWallPlacement(room, table, 1);
    assert.ok(candidate);
    close(candidate.x, 44.5); close(candidate.y, 100);
    assert.ok(fitsAppliance(outline, candidate));
  }
});

test('angled collinear runs align flush without merging geometry or stable wall IDs', () => {
  const angle = .37, rotate = ([x, y]) => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];
  const source = videoRoom(), table = videoTable(), position = rotate([table.x, table.y]);
  const room = { ...source, points: source.points.map(rotate), wallIds: ['a', 'b', 'c', 'd', 'e', 'f'], openings: [{ wallId: 'b', offset: 10, width: 80 }] };
  const before = structuredClone(room);
  const placed = nearestApplianceWallPlacement(room, { ...table, x: position[0], y: position[1], rotation: angle * 180 / Math.PI }, 15);
  assert.ok(placed);
  const expected = rotate([325.5, 74.5]);
  close(placed.x, expected[0]); close(placed.y, expected[1]);
  assert.ok(fitsAppliance(room.points, placed));
  assert.deepEqual(room, before);
});

test('true corners and concave notches are not treated as one straight wall', () => {
  const room = { points: [[0, 0], [300, 0], [300, 100], [200, 100], [200, 200], [0, 200]], thickness: 15 };
  const table = { ...videoTable(), x: 240, y: 75 };
  assert.equal(alignApplianceToWall(room, table, 1), null);
  assert.equal(alignApplianceToWall(room, table, 2), null);
  assert.equal(alignApplianceToWall(room, table, 3), null);
});

test('capture remains local and rejects oversized objects or invalid tolerances', () => {
  assert.equal(nearestApplianceWallPlacement(videoRoom(), { ...videoTable(), x: 170, y: 80 }, 12), null);
  assert.equal(nearestApplianceWallPlacement(videoRoom(), { ...videoTable(), width: 200 }, 15), null);
  for (const gap of [0, -1, NaN, Infinity]) assert.equal(nearestApplianceWallPlacement(videoRoom(), videoTable(), gap), null);
});

test('an already aligned object stays flush when dragged along a segmented wall', () => {
  const room = videoRoom(), original = nearestApplianceWallPlacement(room, videoTable(), 15);
  for (const y of [55, 75, 100, 110]) {
    const placed = nearestApplianceWallPlacement(room, { ...original, y }, 1);
    assert.ok(placed);
    close(placed.x, 325.5); close(placed.y, y);
    assert.equal(placed.rotation, 90);
  }
});
