import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boxFaces3D, sortFaces3D } from './geometry.js';
import { paintFace3D, drawOpenings3D } from './opening-view.js';

const rectangle = (x, y, width, depth) => [[x, y], [x + width, y], [x + width, y + depth], [x, y + depth]];
const camera = angle => [Math.sin(angle), Math.cos(angle), .48 / .85];
function project([x, y, z], angle) {
  return [x * Math.cos(angle) - y * Math.sin(angle), (x * Math.sin(angle) + y * Math.cos(angle)) * .48 - z * .85];
}
const cameraDepth = (p, angle) => p[0] * Math.sin(angle) + p[1] * Math.cos(angle) + p[2] * .48 / .85;

// An independent per-pixel reference: interpolate true camera depth in projected
// triangles, then compare the painter's last covering face against the nearest.
function depthAt(face, point, angle) {
  const vertices = face.vertices, a = project(vertices[0], angle);
  for (let i = 1; i < vertices.length - 1; i++) {
    const b = project(vertices[i], angle), c = project(vertices[i + 1], angle);
    const denominator = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(denominator) < 1e-8) continue;
    const u = ((b[1] - c[1]) * (point[0] - c[0]) + (c[0] - b[0]) * (point[1] - c[1])) / denominator;
    const v = ((c[1] - a[1]) * (point[0] - c[0]) + (a[0] - c[0]) * (point[1] - c[1])) / denominator;
    const w = 1 - u - v;
    if (Math.min(u, v, w) >= -1e-8) return u * cameraDepth(vertices[0], angle) + v * cameraDepth(vertices[i], angle) + w * cameraDepth(vertices[i + 1], angle);
  }
  return null;
}
function incorrectPixels(original, ordered, angle) {
  const projected = original.flatMap(f => f.vertices.map(p => project(p, angle)));
  const minX = Math.min(...projected.map(p => p[0])), maxX = Math.max(...projected.map(p => p[0]));
  const minY = Math.min(...projected.map(p => p[1])), maxY = Math.max(...projected.map(p => p[1]));
  let errors = 0;
  for (let y = .37; y < 36; y++) for (let x = .61; x < 36; x++) {
    const point = [minX + (maxX - minX) * x / 36, minY + (maxY - minY) * y / 36];
    const depths = original.map(face => depthAt(face, point, angle)).filter(d => d !== null);
    if (!depths.length) continue;
    const expected = Math.max(...depths);
    const visible = ordered.filter(face => depthAt(face, point, angle) !== null).at(-1);
    if (!visible || Math.abs(depthAt(visible, point, angle) - expected) > 1e-5) errors++;
  }
  return errors;
}
function cornerScene(angle, reverse = false, cutaway = true) {
  const direction = camera(angle), faces = [];
  const box = (footprint, h, owner) => {
    const corners = reverse ? [...footprint].reverse() : footprint;
    faces.push(...boxFaces3D(corners, h, 0, direction).map(face => ({ ...face, owner })));
  };
  const room = rectangle(0, 0, 300, 260);
  for (let i = 0; i < room.length; i++) {
    const p = room[i], q = room[(i + 1) % room.length], length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const normal = [(q[1] - p[1]) / length, -(q[0] - p[0]) / length];
    const front = normal[0] * direction[0] + normal[1] * direction[1] > 0;
    const corners = [p.map((n, k) => n - normal[k] * 7.5), q.map((n, k) => n - normal[k] * 7.5), q.map((n, k) => n + normal[k] * 7.5), p.map((n, k) => n + normal[k] * 7.5)];
    box(corners, cutaway && front ? 20 : 250, 'wall-' + i);
  }
  box(rectangle(15, 15, 60, 65), 185, 'fridge');
  box(rectangle(90, 160, 60, 60), 85, 'washer');
  return faces;
}

test('corner appliance regression: average floor-depth sorting disagrees with visible surfaces', () => {
  let errors = 0;
  for (const angle of [-.65, .25, 1.1]) {
    const faces = cornerScene(angle);
    const average = f => f.vertices.reduce((sum, p) => sum + p[0] * Math.sin(angle) + p[1] * Math.cos(angle), 0) / f.vertices.length;
    errors += incorrectPixels(faces, [...faces].sort((a, b) => average(a) - average(b)), angle);
  }
  assert.ok(errors > 10, 'the fixture must expose the original occlusion bug');
});

test('depth-sorted walls and appliances match a per-pixel reference around a full orbit', () => {
  for (const reverse of [false, true]) for (const cutaway of [false, true]) {
    for (let step = 0; step < 12; step++) {
      const angle = step * Math.PI / 6 + .17;
      const faces = cornerScene(angle, reverse, cutaway);
      assert.equal(incorrectPixels(faces, sortFaces3D(faces, camera(angle)), angle), 0,
        `wrong visible surface at angle ${angle}, reversed=${reverse}, cutaway=${cutaway}`);
    }
  }
});

test('spanning faces are split without mutating geometry or drawing artificial seams', () => {
  const faces = [
    { owner: 'horizontal', vertices: [[-2, -2, 0], [2, -2, 0], [2, 2, 0], [-2, 2, 0]] },
    { owner: 'vertical', vertices: [[0, -2, -2], [0, 2, -2], [0, 2, 2], [0, -2, 2]] },
  ];
  const before = structuredClone(faces), ordered = sortFaces3D(faces, [1, 1, 1]);
  assert.deepEqual(faces, before);
  assert.ok(ordered.length > faces.length);
  for (const fragment of ordered) {
    assert.ok(fragment.vertices.every(p => p.every(Number.isFinite)));
    const original = before.find(f => f.owner === fragment.owner);
    for (const [a, b] of fragment.edges) {
      assert.ok(original.vertices.some((p, i) => {
        const q = original.vertices[(i + 1) % original.vertices.length];
        return [a, b].every(point => point.every((n, axis) => n >= Math.min(p[axis], q[axis]) - 1e-7 && n <= Math.max(p[axis], q[axis]) + 1e-7));
      }), 'an outline segment must lie on an original boundary');
    }
  }
});

test('box face culling supports both footprint windings and raised wall lintels', () => {
  const corners = rectangle(0, 0, 100, 40), direction = camera(.25);
  const first = boxFaces3D(corners, 250, 210, direction);
  const second = boxFaces3D([...corners].reverse(), 250, 210, direction);
  assert.equal(first.length, 3);
  assert.equal(second.length, 3);
  const bounds = faces => faces.map(face => face.vertices.map(p => p.join(',')).sort().join(';')).sort();
  assert.deepEqual(bounds(first), bounds(second));
  assert.ok(first.flatMap(face => face.vertices).every(p => p[2] >= 210 && p[2] <= 250));
});

test('opening faces keep selection markup and original outlines after depth sorting', () => {
  const room = { id: 'room', x: 0, y: 0, points: rectangle(0, 0, 300, 200), wallIds: ['a', 'b', 'c', 'd'], openings: [
    { id: 'window', wallId: 'a', kind: 'window', offset: 60, width: 100, height: 100, sill: 90 },
    { id: 'door', wallId: 'b', kind: 'door', offset: 50, width: 80, height: 210, sill: 0, hinge: 'start', swing: 'inward' },
  ] };
  const angle = -.65, toScreen = (p, z = 0) => project([...p, z], angle), faces = [];
  for (let i = 0; i < 4; i++) drawOpenings3D(room, i, 250, faces, () => 0, toScreen, 'window');
  const sorted = sortFaces3D(faces, camera(angle));
  assert.ok(sorted.length >= 2);
  const markup = sorted.map(face => face.render(face)).join('');
  assert.match(markup, /data-opening="window"/);
  assert.match(markup, /data-opening="door"/);
  assert.match(markup, /stroke-width="2.5"/);
  assert.doesNotMatch(markup, /NaN|Infinity|undefined/);
  assert.match(paintFace3D(sorted[0], toScreen, { fill: '#fff', stroke: '#000', strokeWidth: 1 }), /<path/);
});

test('empty and degenerate face batches are safe', () => {
  assert.deepEqual(sortFaces3D([], camera(0)), []);
  assert.deepEqual(sortFaces3D([{ vertices: [[0, 0, 0], [1, 0, 0], [2, 0, 0]] }], camera(0)), []);
});
