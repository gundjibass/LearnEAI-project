export const DEFAULT_HEIGHT = 250;
export const DEFAULT_THICKNESS = 15;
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
export function validateProject(project) {
  if (!project || project.version !== 1 || typeof project.name !== 'string' || project.name.length > 100 || !Array.isArray(project.rooms) || !project.rooms.length || project.rooms.length > 100) throw new Error('This is not a supported Roomform project.');
  const ids = new Set();
  for (const r of project.rooms) {
    if (typeof r.id !== 'string' || ids.has(r.id) || typeof r.name !== 'string' || r.name.length > 100 || !validPolygon(r.points) || ![r.x,r.y].every(n => Number.isFinite(n) && Math.abs(n) <= 100000) || !Number.isFinite(r.height) || r.height < 100 || r.height > 1000 || !Number.isFinite(r.thickness) || r.thickness < 5 || r.thickness > 100 || !Array.isArray(r.appliances) || r.appliances.length > 200) throw new Error('A room has invalid measurements.');
    ids.add(r.id);
    const itemIds = new Set();
    for (const a of r.appliances) {
      if (typeof a.id !== 'string' || itemIds.has(a.id) || typeof a.name !== 'string' || a.name.length > 100 || typeof a.description !== 'string' || a.description.length > 2000 || typeof a.link !== 'string' || a.link.length > 2000 || ![a.width,a.depth,a.height].every(n => Number.isFinite(n) && n >= 5 && n <= 2000) || ![a.x,a.y,a.rotation].every(n => Number.isFinite(n) && Math.abs(n) <= 100000)) throw new Error('An appliance has invalid measurements.');
      itemIds.add(a.id);
    }
  }
  for (const r of project.rooms) if (r.connectedTo !== null && (!ids.has(r.connectedTo) || r.connectedTo === r.id)) throw new Error('A room connection is invalid.');
  return project;
}
