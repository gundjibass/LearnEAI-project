import { validateOpenings } from './openings.js';

export const DEFAULT_HEIGHT = 250;
export const DEFAULT_THICKNESS = 15;
export const MAX_PLAN_POSITION = 100000;
export const householdPresets = {
  fridge: { name: 'Fridge', width: 60, depth: 65, height: 185, wallSnap: true },
  dishwasher: { name: 'Dishwasher', width: 60, depth: 60, height: 84.5, wallSnap: true },
  oven: { name: 'Oven', width: 60, depth: 60, height: 60, wallSnap: true },
  washer: { name: 'Washing machine', width: 60, depth: 60, height: 85, wallSnap: true },
  table: { name: 'Table', width: 118, depth: 74, height: 74, wallSnap: false },
  chair: { name: 'Chair', width: 41, depth: 47, height: 90, wallSnap: false },
  custom: { name: 'Custom object', width: 60, depth: 60, height: 85, wallSnap: true },
};
// Earlier plans predate this optional setting and retain automatic wall alignment.
export const usesWallSnap = item => item.wallSnap !== false;
export const presets = {
  square: [[0, 0], [100, 0], [100, 100], [0, 100]],
  rectangle: [[0, 0], [200, 0], [200, 100], [0, 100]],
  lshape: [[0, 0], [200, 0], [200, 100], [100, 100], [100, 200], [0, 200]],
};
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const area = points => Math.abs(points.reduce((sum, a, i) => {
  const b = points[(i + 1) % points.length]; return sum + a[0] * b[1] - b[0] * a[1];
}, 0) / 2);
export const bounds = points => ({ minX: Math.min(...points.map(p => p[0])), minY: Math.min(...points.map(p => p[1])), maxX: Math.max(...points.map(p => p[0])), maxY: Math.max(...points.map(p => p[1])) });
export function contains(points, [x, y]) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i], [xj, yj] = points[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const edges = points => points.map((point, i) => [point, points[(i + 1) % points.length]]);
const windingOf = points => Math.sign(edges(points).reduce((sum, [a, b]) => sum + cross([0, 0], a, b), 0));
export const worldPoints = room => room.points.map(([x, y]) => [x + room.x, y + room.y]);
const epsilon = 1e-7;
function crosses(a, b, c, d) {
  const side = (p, q, r) => cross(p, q, r) / distance(p, q);
  const opposite = (x, y) => (x > epsilon && y < -epsilon) || (x < -epsilon && y > epsilon);
  return opposite(side(a, b, c), side(a, b, d)) && opposite(side(c, d, a), side(c, d, b));
}
export function interiorsOverlap(first, second) {
  const a = bounds(first), b = bounds(second);
  if (Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) <= epsilon ||
      Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY) <= epsilon) return false;

  const firstEdges = edges(first), secondEdges = edges(second);
  if (firstEdges.some(([p, q]) => secondEdges.some(([r, s]) => crosses(p, q, r, s)))) return true;

  // With no crossing edges, the order of scanline intersections is constant
  // between vertex heights. Paired intersections bound the interior intervals.
  const heights = [...new Set([...first, ...second].map(([, y]) => y))].sort((x, y) => x - y);
  function intervalsAt(segments, y) {
    const xs = segments.flatMap(([[px, py], [qx, qy]]) =>
      (py > y) !== (qy > y) ? [px + (qx - px) * (y - py) / (qy - py)] : []
    ).sort((x, z) => x - z);
    return xs.filter((_, i) => i % 2 === 0).map((x, i) => [x, xs[2 * i + 1]]);
  }
  return heights.slice(1).some((top, i) => {
    const bottom = heights[i];
    if (top - bottom <= epsilon) return false;
    const y = (top + bottom) / 2;
    const otherIntervals = intervalsAt(secondEdges, y);
    return intervalsAt(firstEdges, y).some(([left, right]) =>
      otherIntervals.some(([otherLeft, otherRight]) => Math.min(right, otherRight) - Math.max(left, otherLeft) > epsilon)
    );
  });
}

function exteriorFaces(room) {
  const winding = windingOf(room.points);
  return edges(room.points).flatMap(([a, b]) => {
    const axis = Math.abs(a[0] - b[0]) <= epsilon ? 0 : Math.abs(a[1] - b[1]) <= epsilon ? 1 : null;
    if (axis === null) return [];
    const along = 1 - axis;
    const side = (axis === 0 ? 1 : -1) * winding * Math.sign(b[along] - a[along]);
    return [{
      axis, side,
      face: a[axis] + side * room.thickness / 2,
      start: Math.min(a[along], b[along]),
      end: Math.max(a[along], b[along]),
    }];
  });
}

export function snapRoomToWalls(room, otherRooms, pointer, gridPosition, maxGap) {
  const raw = [pointer.x, pointer.y], grid = [gridPosition.x, gridPosition.y];
  const movingFaces = exteriorFaces(room);
  let closest = Infinity;
  let best = null;
  for (const other of otherRooms) {
    if (other.id === room.id) continue;
    const offset = [other.x, other.y];
    for (const fixed of exteriorFaces(other)) {
      const { axis } = fixed, along = 1 - axis;
      const face = fixed.face + offset[axis];
      for (const moving of movingFaces) {
        if (moving.axis !== axis || moving.side === fixed.side) continue;
        const coordinate = face - moving.face;
        const gap = Math.abs(coordinate - raw[axis]);
        if (gap > maxGap || gap >= closest || Math.abs(coordinate) > MAX_PLAN_POSITION) continue;
        const start = Math.max(fixed.start + offset[along], moving.start + grid[along]);
        const end = Math.min(fixed.end + offset[along], moving.end + grid[along]);
        if (end - start <= epsilon) continue;

        closest = gap;
        best = axis === 0
          ? { x: coordinate, y: grid[1], contact: [[face, start], [face, end]] }
          : { x: grid[0], y: coordinate, contact: [[start, face], [end, face]] };
      }
    }
  }
  return best;
}
function intersects(a, b, c, d) {
  const on = (p, q, r) => Math.abs(cross(p, q, r)) < 1e-7 && r[0] >= Math.min(p[0], q[0]) - 1e-7 && r[0] <= Math.max(p[0], q[0]) + 1e-7 && r[1] >= Math.min(p[1], q[1]) - 1e-7 && r[1] <= Math.max(p[1], q[1]) + 1e-7;
  return (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) || on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b);
}
export function validPolygon(points) {
  if (!Array.isArray(points) || points.length < 3 || points.length > 40 || points.some(p => !Array.isArray(p) || p.length !== 2 || p.some(n => !Number.isFinite(n) || Math.abs(n) > 100000))) return false;
  if (area(points) < 100 || points.some((p, i) => distance(p, points[(i + 1) % points.length]) < 10)) return false;
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) {
    if (j === i + 1 || (i === 0 && j === points.length - 1)) continue;
    if (intersects(points[i], points[(i + 1) % points.length], points[j], points[(j + 1) % points.length])) return false;
  }
  return true;
}
export function resizeWall(points, index, length) {
  if (!Number.isFinite(length) || length < 10 || length > 20000) throw new Error('Use a wall length between 10 and 20,000 cm.');
  const result = structuredClone(points), a = points[index], j = (index + 1) % points.length, b = points[j];
  const old = distance(a, b), dx = (b[0] - a[0]) / old * (length - old), dy = (b[1] - a[1]) / old * (length - old);
  // Keep axis-aligned rooms orthogonal by moving the matching coordinate group.
  if (Math.abs(a[1] - b[1]) < .01) result.forEach(p => { if (Math.abs(p[0] - b[0]) < .01) p[0] += dx; });
  else if (Math.abs(a[0] - b[0]) < .01) result.forEach(p => { if (Math.abs(p[1] - b[1]) < .01) p[1] += dy; });
  else result[j] = [b[0] + dx, b[1] + dy];
  if (!validPolygon(result)) throw new Error('That length would make the room cross itself or collapse.');
  return result;
}
export function applianceCorners(item) {
  const angle = item.rotation * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y]) => [item.x + x * item.width / 2 * c - y * item.depth / 2 * s, item.y + x * item.width / 2 * s + y * item.depth / 2 * c]);
}
export function fitsAppliance(points, item) {
  const corners = applianceCorners(item);
  if (!corners.every(p => contains(points, p))) return false;
  // Corners alone do not detect a footprint spanning an L-shaped room's notch.
  return !corners.some((a, i) => points.some((b, j) => intersects(a, corners[(i + 1) % 4], b, points[(j + 1) % points.length])));
}
function straightWallRun(points, index) {
  const count = points.length, first = points[index], second = points[(index + 1) % count];
  const segmentLength = distance(first, second);
  const tx = (second[0] - first[0]) / segmentLength, ty = (second[1] - first[1]) / segmentLength;
  const continues = i => {
    const p = points[i], q = points[(i + 1) % count], length = distance(p, q);
    const dx = (q[0] - p[0]) / length, dy = (q[1] - p[1]) / length;
    return Math.abs(tx * dy - ty * dx) <= epsilon && tx * dx + ty * dy > 0;
  };
  let start = index, end = index, included = 1;
  while (included < count && continues((start + count - 1) % count)) {
    start = (start + count - 1) % count;
    included++;
  }
  while (included < count && continues((end + 1) % count)) {
    end = (end + 1) % count;
    included++;
  }
  const a = points[start], b = points[(end + 1) % count];
  return { a, b, tx, ty, length: distance(a, b) };
}

export function alignApplianceToWall(room, item, index) {
  const { points, thickness } = room;
  // Collinear wall segments form one usable span, including across the closing
  // vertex. Keep the polygon and its stable wall IDs intact for attached openings.
  const { a, length, tx, ty } = straightWallRun(points, index);
  const clearance = thickness / 2;
  const winding = windingOf(points);
  const inset = item.width / 2 + clearance;
  if (length < 2 * inset) return null;

  const along = Math.max(inset, Math.min(length - inset, (item.x - a[0]) * tx + (item.y - a[1]) * ty));
  const offset = item.depth / 2 + clearance;
  const rotation = (Math.atan2(ty * winding, tx * winding) * 180 / Math.PI + 360) % 360;
  const placed = { ...item, x: a[0] + along * tx - offset * ty * winding, y: a[1] + along * ty + offset * tx * winding, rotation };
  if (!fitsAppliance(points, placed)) return null;

  const corners = applianceCorners(placed);
  function pointToSegment(p, start, end) {
    const dx = end[0] - start[0], dy = end[1] - start[1];
    const t = Math.max(0, Math.min(1, ((p[0] - start[0]) * dx + (p[1] - start[1]) * dy) / (dx * dx + dy * dy)));
    return distance(p, [start[0] + t * dx, start[1] + t * dy]);
  }
  const hitsWall = points.some((start, i) => {
    const end = points[(i + 1) % points.length];
    return corners.some((p, j) => {
      const q = corners[(j + 1) % corners.length];
      return Math.min(pointToSegment(p, start, end), pointToSegment(start, p, q), pointToSegment(end, p, q)) < clearance - 1e-7;
    });
  });
  return hitsWall ? null : placed;
}

export function nearestApplianceWallPlacement(room, item, maxGap) {
  if (!Number.isFinite(maxGap) || maxGap <= 0) return null;
  const corners = applianceCorners(item), winding = windingOf(room.points);
  let closest = maxGap, best = null;
  room.points.forEach((_, index) => {
    const candidate = alignApplianceToWall(room, item, index);
    if (!candidate) return;
    const { a, tx, ty } = straightWallRun(room.points, index);
    const nx = -ty * winding, ny = tx * winding;
    // Capture the current footprint's nearest edge at the interior wall face.
    // The aligned centre may move farther as width/depth swap during rotation.
    const edgeGap = Math.min(...corners.map(p => (p[0] - a[0]) * nx + (p[1] - a[1]) * ny)) - room.thickness / 2;
    const alongShift = Math.abs((candidate.x - item.x) * tx + (candidate.y - item.y) * ty);
    const gap = Math.hypot(edgeGap, alongShift);
    if (gap <= closest) { closest = gap; best = candidate; }
  });
  return best;
}
export function validateProject(project) {
  if (!project || ![1, 2].includes(project.version) || typeof project.name !== 'string' || project.name.length > 100 || !Array.isArray(project.rooms) || !project.rooms.length || project.rooms.length > 100) throw new Error('This is not a supported Roomform project.');
  const ids = new Set();
  for (const r of project.rooms) {
    if (typeof r.id !== 'string' || ids.has(r.id) || typeof r.name !== 'string' || r.name.length > 100 || !validPolygon(r.points) || ![r.x,r.y].every(n => Number.isFinite(n) && Math.abs(n) <= MAX_PLAN_POSITION) || !Number.isFinite(r.height) || r.height < 100 || r.height > 1000 || !Number.isFinite(r.thickness) || r.thickness < 5 || r.thickness > 100 || !Array.isArray(r.appliances) || r.appliances.length > 200) throw new Error('A room has invalid measurements.');
    ids.add(r.id);
    if (project.version === 2) validateOpenings(r);
    const itemIds = new Set();
    for (const a of r.appliances) {
      if (a.wallSnap !== undefined && typeof a.wallSnap !== 'boolean') throw new Error('An object has an invalid wall alignment setting.');
      if (typeof a.id !== 'string' || itemIds.has(a.id) || typeof a.name !== 'string' || a.name.length > 100 || typeof a.description !== 'string' || a.description.length > 2000 || typeof a.link !== 'string' || a.link.length > 2000 || ![a.width,a.depth,a.height].every(n => Number.isFinite(n) && n >= 5 && n <= 2000) || ![a.x,a.y,a.rotation].every(n => Number.isFinite(n) && Math.abs(n) <= 100000)) throw new Error('An appliance has invalid measurements.');
      itemIds.add(a.id);
    }
  }
  for (const r of project.rooms) if (r.connectedTo !== null && (!ids.has(r.connectedTo) || r.connectedTo === r.id)) throw new Error('A room connection is invalid.');
  return project;
}

// Upgrade a copy so opening an older plan never changes its saved backup in place.
// Deterministic, room-local IDs also survive repeated reads before the first edit.
export function upgradeProject(project) {
  validateProject(project);
  const upgraded = structuredClone(project);
  if (upgraded.version === 1) {
    for (const room of upgraded.rooms) {
      room.wallIds = room.points.map((_, index) => `wall-${index}`);
      room.openings = [];
    }
    upgraded.version = 2;
  }
  return validateProject(upgraded);
}

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const subtract3 = (a, b) => a.map((n, i) => n - b[i]);
const planeEpsilon = 1e-6;
function facePlane(vertices) {
  for (let i = 1; i < vertices.length - 1; i++) {
    const a = subtract3(vertices[i], vertices[0]), b = subtract3(vertices[i + 1], vertices[0]);
    const normal = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const length = Math.hypot(...normal);
    if (length > planeEpsilon) {
      const unit = normal.map(n => n / length);
      return { normal: unit, offset: dot3(unit, vertices[0]) };
    }
  }
  return null;
}
const planeDistance = (plane, point) => dot3(plane.normal, point) - plane.offset;
function classifyFace(face, plane) {
  let front = false, back = false;
  for (const vertex of face.vertices) {
    const distance = planeDistance(plane, vertex);
    if (distance > planeEpsilon) front = true;
    if (distance < -planeEpsilon) back = true;
  }
  return front ? (back ? 'split' : 'front') : (back ? 'back' : 'coplanar');
}
function clipFace(face, plane, side) {
  const inside = point => planeDistance(plane, point) * side >= -planeEpsilon;
  const intersection = (a, b) => {
    const start = planeDistance(plane, a), end = planeDistance(plane, b);
    const t = start / (start - end);
    return a.map((n, i) => n + (b[i] - n) * t);
  };
  const vertices = [];
  for (let i = 0; i < face.vertices.length; i++) {
    const a = face.vertices[i], b = face.vertices[(i + 1) % face.vertices.length];
    const aInside = inside(a), bInside = inside(b);
    if (aInside) vertices.push(a);
    if (aInside !== bInside) vertices.push(intersection(a, b));
  }
  const unique = vertices.filter((p, i) => Math.hypot(...subtract3(p, vertices[(i + vertices.length - 1) % vertices.length])) > planeEpsilon);
  if (unique.length < 3 || !facePlane(unique)) return null;
  // Keep only real boundary edges. A BSP cut is not a seam in the object.
  const edges = face.edges.flatMap(([a, b]) => {
    const aInside = inside(a), bInside = inside(b);
    if (aInside && bInside) return [[a, b]];
    if (!aInside && !bInside) return [];
    const cut = intersection(a, b);
    return aInside ? [[a, cut]] : [[cut, b]];
  });
  return { ...face, vertices: unique, edges };
}

// Orthographic painter ordering by planes, rather than face-centre estimates.
// Splitting spanning faces resolves overlapping projections and cyclic orders.
// Iterative construction/traversal avoids a call-stack limit on larger plans.
export function sortFaces3D(input, cameraDirection) {
  const faces = input.filter(face => facePlane(face.vertices)).map(face => ({
    ...face, edges: face.edges ?? face.vertices.map((p, i) => [p, face.vertices[(i + 1) % face.vertices.length]]),
  }));
  if (!faces.length) return [];
  const root = {}, pending = [{ node: root, faces }];
  while (pending.length) {
    const { node, faces: batch } = pending.pop();
    let best = null, bestScore = Infinity;
    const count = Math.min(9, batch.length);
    for (let i = 0; i < count; i++) {
      const plane = facePlane(batch[Math.floor(i * batch.length / count)].vertices);
      let front = 0, back = 0, splits = 0;
      for (const face of batch) {
        const type = classifyFace(face, plane);
        if (type === 'front') front++;
        else if (type === 'back') back++;
        else if (type === 'split') splits++;
      }
      const score = splits * 4 + Math.abs(front - back);
      if (score < bestScore) { best = plane; bestScore = score; }
      if (!score) break;
    }
    node.plane = best;
    node.faces = [];
    const front = [], back = [];
    for (const face of batch) {
      const type = classifyFace(face, best);
      if (type === 'coplanar') node.faces.push(face);
      else if (type === 'front') front.push(face);
      else if (type === 'back') back.push(face);
      else {
        const a = clipFace(face, best, 1), b = clipFace(face, best, -1);
        if (a) front.push(a);
        if (b) back.push(b);
      }
    }
    if (front.length) { node.front = {}; pending.push({ node: node.front, faces: front }); }
    if (back.length) { node.back = {}; pending.push({ node: node.back, faces: back }); }
  }
  const sorted = [], stack = [{ node: root }];
  while (stack.length) {
    const entry = stack.pop();
    if (entry.faces) { sorted.push(...entry.faces); continue; }
    const node = entry.node, fromFront = dot3(node.plane.normal, cameraDirection) >= 0;
    const far = fromFront ? node.back : node.front, near = fromFront ? node.front : node.back;
    if (near) stack.push({ node: near });
    stack.push({ faces: node.faces });
    if (far) stack.push({ node: far });
  }
  return sorted;
}

export function boxFaces3D(corners, height, base, cameraDirection) {
  const winding = Math.sign(corners.reduce((sum, p, i) => {
    const q = corners[(i + 1) % corners.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0));
  const faces = [];
  corners.forEach((p, i) => {
    const q = corners[(i + 1) % corners.length];
    const outward = [(q[1] - p[1]) * winding, (p[0] - q[0]) * winding, 0];
    if (dot3(outward, cameraDirection) <= planeEpsilon) return;
    faces.push({ shade: i % 2, vertices: [[...p, base], [...q, base], [...q, height], [...p, height]] });
  });
  faces.push({ shade: 2, vertices: corners.map(p => [...p, height]) });
  return faces;
}
