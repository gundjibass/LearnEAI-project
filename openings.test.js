import { test } from 'node:test';
import assert from 'node:assert/strict';
import { presets, resizeWall, upgradeProject, validateProject } from './geometry.js';
import { wallFrame, openingGeometry, createOpening, validateOpenings, openingsFit, wallSections } from './openings.js';
import { drawOpenings2D, drawOpenings3D } from './opening-view.js';
import { LocalProjects } from './project-store.js';

const legacy = () => ({ version: 1, name: 'Existing home', rooms: [{
  id: 'kitchen', name: 'Kitchen', points: [[0, 0], [500, 0], [500, 400], [0, 400]],
  x: 20, y: -15, height: 250, thickness: 15, connectedTo: null, appliances: [],
}] });
const room = () => upgradeProject(legacy()).rooms[0];
const door = (r, id = 'door') => createOpening(r, r.wallIds[0], 'door', id);
const window = (r, id = 'window') => createOpening(r, r.wallIds[0], 'window', id);

test('v1 upgrades without changing the original or regenerating IDs on repeated reads', () => {
  const original = legacy(), snapshot = structuredClone(original);
  const upgraded = upgradeProject(original);
  assert.equal(upgraded.version, 2);
  assert.deepEqual(original, snapshot);
  assert.equal(upgraded.rooms[0].wallIds.length, 4);
  assert.deepEqual(upgradeProject(original), upgraded);
  assert.deepEqual(upgradeProject(upgraded), upgraded);
  upgraded.rooms[0].points[0][0] = 10;
  assert.equal(original.rooms[0].points[0][0], 0);
});

test('stable attachments survive room translation, shape changes, JSON, and v2 validation', () => {
  const project = upgradeProject(legacy()), r = project.rooms[0];
  r.openings.push(door(r));
  const attachment = structuredClone(r.openings[0]), wallIds = [...r.wallIds];
  const before = openingGeometry(r, r.openings[0]);
  r.x += 170; r.y -= 120;
  assert.deepEqual(openingGeometry(r, r.openings[0]).start, before.start);
  r.points = resizeWall(r.points, 0, 600);
  assert.deepEqual(r.wallIds, wallIds);
  assert.deepEqual(r.openings[0], attachment);
  assert.deepEqual(upgradeProject(JSON.parse(JSON.stringify(project))), project);
});

test('invalid opening references, duplicate IDs, dimensions, and door settings are rejected', () => {
  const project = upgradeProject(legacy()), r = project.rooms[0];
  r.openings.push(door(r));
  for (const change of [
    o => o.wallId = 'missing', o => o.offset = -1, o => o.width = 900,
    o => o.height = Infinity, o => o.sill = 1, o => o.kind = 'arch',
    o => o.hinge = 'middle', o => o.swing = 'sideways', o => o.id = '',
  ]) {
    const bad = structuredClone(project); change(bad.rooms[0].openings[0]);
    assert.throws(() => validateProject(bad));
  }
  const duplicate = structuredClone(project); duplicate.rooms[0].openings.push({ ...r.openings[0] });
  assert.throws(() => validateProject(duplicate), /invalid/);
  const wallIds = structuredClone(project); wallIds.rooms[0].wallIds[1] = wallIds.rooms[0].wallIds[0];
  assert.throws(() => validateProject(wallIds), /wall IDs/);
});

test('overlap uses both horizontal and vertical extents; touching and transoms are valid', () => {
  const r = room();
  r.openings = [{ ...door(r), offset: 50, width: 80 }];
  const candidate = { ...window(r), offset: 50, width: 80 };
  r.openings.push(candidate);
  assert.throws(() => validateOpenings(r), /overlap/);
  candidate.offset = 130;
  assert.doesNotThrow(() => validateOpenings(r));
  candidate.offset = 50; candidate.sill = 210; candidate.height = 40;
  assert.doesNotThrow(() => validateOpenings(r));
  candidate.sill = 211;
  assert.throws(() => validateOpenings(r), /no longer fits/);
});

test('shortening attached walls and lowering rooms cannot silently invalidate openings', () => {
  const r = room(); r.openings.push(door(r));
  assert.equal(openingsFit(r), true);
  assert.equal(openingsFit(r, resizeWall(r.points, 0, 250)), false);
  assert.equal(openingsFit({ ...r, height: 200 }), false);
  assert.deepEqual(r.points, legacy().rooms[0].points);
});

test('new openings choose free wall space, and a full wall fails without modifying it', () => {
  const r = room();
  r.openings.push(door(r)); r.openings.push(window(r));
  assert.doesNotThrow(() => validateOpenings(r));
  assert.ok(Math.abs(r.openings[0].offset - r.openings[1].offset) >= 80);
  const small = { ...room(), points: structuredClone(presets.square) };
  small.openings.push(door(small));
  const before = structuredClone(small);
  assert.throws(() => createOpening(small, small.wallIds[0], 'window', 'more'), /no room/);
  assert.deepEqual(small, before);
});

test('wall-local coordinates support angled walls and both polygon windings', () => {
  for (const points of [ [[0, 0], [300, 400], [0, 600]], [[0, 600], [300, 400], [0, 0]] ]) {
    const r = { ...room(), points, wallIds: ['a', 'b', 'c'] };
    const frame = wallFrame(r, 'a');
    const o = { ...createOpening(r, 'a', 'door', 'angle'), offset: 50 };
    const g = openingGeometry(r, o);
    assert.ok(Math.abs(Math.hypot(...frame.tangent) - 1) < 1e-9);
    assert.ok(Math.abs(Math.hypot(g.end[0] - g.start[0], g.end[1] - g.start[1]) - o.width) < 1e-9);
    assert.ok(Math.abs((g.leaf[0] - g.hinge[0]) * frame.tangent[0] + (g.leaf[1] - g.hinge[1]) * frame.tangent[1]) < 1e-9);
    const reversed = openingGeometry(r, { ...o, hinge: 'end', swing: 'outward' });
    assert.deepEqual(reversed.hinge, g.end);
    assert.doesNotThrow(() => validateOpenings({ ...r, openings: [o] }));
  }
});

test('solid wall partition removes exact door and window areas at full and cutaway heights', () => {
  const r = room();
  r.openings = [{ ...door(r), offset: 30 }, { ...window(r), offset: 200 }];
  const solidArea = sections => sections.reduce((sum, s) => sum + (s.end - s.start) * (s.top - s.bottom), 0);
  assert.equal(solidArea(wallSections(r, 0)), 500 * 250 - 80 * 210 - 120 * 100);
  assert.equal(solidArea(wallSections(r, 0, 20)), 500 * 20 - 80 * 20);
  for (const section of wallSections(r, 0)) {
    assert.ok(section.top > section.bottom);
    for (const o of r.openings) {
      const overlaps = Math.min(section.end, o.offset + o.width) > Math.max(section.start, o.offset) &&
        Math.min(section.top, o.sill + o.height) > Math.max(section.bottom, o.sill);
      assert.equal(overlaps, false);
    }
  }
});

test('rendering uses attached opening geometry in 2D and full-height 3D', () => {
  const r = room(); r.openings = [door(r), window(r)];
  r.openings[1].offset = 20;
  const projected = (p, z = 0) => [p[0], p[1] - z];
  const markup = drawOpenings2D(r, r.openings[0].id, projected, 1);
  assert.match(markup, /data-opening="door"/);
  assert.match(markup, /data-opening="window"/);
  assert.match(markup, /<path/);
  const faces = [];
  drawOpenings3D(r, 0, 250, faces, p => p[1], projected, 'door');
  assert.equal(faces.length, 2);
  const cutaway = [];
  drawOpenings3D(r, 0, 20, cutaway, p => p[1], projected, null);
  assert.equal(cutaway.length, 1);
});

test('v2 local saving and restore retain attachments while the previous v1 plan stays intact', async () => {
  const entries = new Map();
  const storage = { get length() { return entries.size; }, key: i => [...entries.keys()][i],
    getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) };
  const store = new LocalProjects(storage, { request: async (_, action) => action() });
  const initial = await store.create(legacy());
  const next = upgradeProject(initial.latest.plan);
  next.rooms[0].openings.push(door(next.rooms[0]));
  const saved = await store.save(initial.id, next, initial.revision);
  assert.deepEqual(store.read(initial.id).latest.plan, next);
  assert.deepEqual(saved.backup.plan, legacy());
  const restored = await store.restore(initial.id, saved.revision);
  assert.deepEqual(restored.latest.plan, legacy());
  assert.deepEqual(restored.backup.plan, next);
  const recovered = await store.restore(initial.id, restored.revision);
  assert.deepEqual(recovered.latest.plan, next);
});
