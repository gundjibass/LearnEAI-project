// Wall-local measurements keep openings attached as a room moves or changes shape.
const tolerance = 1e-7;
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

export function wallFrame(room, wallId, points = room.points) {
  const index = room.wallIds.indexOf(wallId);
  if (index < 0) throw new Error('Choose a wall in this room.');
  const a = points[index], b = points[(index + 1) % points.length];
  const length = distance(a, b);
  const tangent = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const winding = Math.sign(points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0));
  return { index, a, b, length, tangent, inward: [-tangent[1] * winding, tangent[0] * winding] };
}

export function validateOpenings(room, points = room.points) {
  if (!Array.isArray(room.wallIds) || room.wallIds.length !== points.length ||
      room.wallIds.some(id => typeof id !== 'string' || !id.length || id.length > 100) ||
      new Set(room.wallIds).size !== points.length) throw new Error('A room has invalid wall IDs.');
  if (!Array.isArray(room.openings) || room.openings.length > 200) throw new Error('A room has invalid doors or windows.');
  const ids = new Set();
  for (const opening of room.openings) {
    if (typeof opening.id !== 'string' || !opening.id.length || opening.id.length > 100 || ids.has(opening.id) ||
        !['door', 'window'].includes(opening.kind)) throw new Error('A door or window is invalid.');
    ids.add(opening.id);
    const { length, index } = wallFrame(room, opening.wallId, points);
    if (![opening.offset, opening.width, opening.height, opening.sill].every(Number.isFinite) ||
        opening.width < 10 || opening.height < 10 || opening.offset < 0 || opening.sill < 0 ||
        opening.offset + opening.width > length + tolerance || opening.sill + opening.height > room.height + tolerance) {
      throw new Error(`A door or window no longer fits Wall ${String.fromCharCode(65 + index)}. Adjust the opening before shortening its wall or lowering the room.`);
    }
    if (opening.kind === 'door' && (opening.sill !== 0 || !['start', 'end'].includes(opening.hinge) ||
        !['inward', 'outward'].includes(opening.swing))) throw new Error('A door has an invalid hinge or swing.');
  }
  for (let i = 0; i < room.openings.length; i++) {
    const a = room.openings[i];
    for (const b of room.openings.slice(i + 1)) {
      if (a.wallId === b.wallId &&
          Math.min(a.offset + a.width, b.offset + b.width) - Math.max(a.offset, b.offset) > tolerance &&
          Math.min(a.sill + a.height, b.sill + b.height) - Math.max(a.sill, b.sill) > tolerance) {
        throw new Error('Doors and windows cannot overlap on the same wall. Move or resize one of them.');
      }
    }
  }
  return room;
}

export function openingsFit(room, points = room.points) {
  try { validateOpenings(room, points); return true; }
  catch { return false; }
}

export function openingGeometry(room, opening) {
  const frame = wallFrame(room, opening.wallId);
  const at = offset => frame.a.map((n, axis) => n + frame.tangent[axis] * offset);
  const start = at(opening.offset), end = at(opening.offset + opening.width);
  const hinge = opening.hinge === 'end' ? end : start;
  const closed = opening.hinge === 'end' ? start : end;
  const side = opening.swing === 'outward' ? -1 : 1;
  const leaf = hinge.map((n, axis) => n + frame.inward[axis] * opening.width * side);
  return { ...frame, start, end, hinge, closed, leaf };
}

export function createOpening(room, wallId, kind, id) {
  if (!['door', 'window'].includes(kind)) throw new Error('Choose a door or window.');
  const { length } = wallFrame(room, wallId);
  const sill = kind === 'window' ? Math.min(90, room.height - 20) : 0;
  const height = Math.min(kind === 'door' ? 210 : 100, room.height - sill);
  const blocked = room.openings.filter(o => o.wallId === wallId && o.sill < sill + height && o.sill + o.height > sill)
    .map(o => [o.offset, o.offset + o.width]).sort((a, b) => a[0] - b[0]);
  const gaps = [];
  let cursor = 5;
  for (const [start, end] of blocked) {
    if (start - 5 > cursor) gaps.push([cursor, start - 5]);
    cursor = Math.max(cursor, end + 5);
  }
  if (length - 5 > cursor) gaps.push([cursor, length - 5]);
  const gap = gaps.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0];
  if (!gap || gap[1] - gap[0] < 30) throw new Error('There is no room for another opening on this wall. Choose a different wall or resize an existing opening.');
  const width = Math.min(kind === 'door' ? 80 : 120, gap[1] - gap[0]);
  return { id, kind, wallId, offset: (gap[0] + gap[1] - width) / 2, width, height, sill,
    ...(kind === 'door' ? { hinge: 'start', swing: 'inward' } : {}) };
}

// Partition a wall into solid rectangles. Door/window voids are never drawn as walls.
// This shared representation is suitable for the later perspective renderer, too.
export function wallSections(room, index, visibleHeight = room.height) {
  const wallId = room.wallIds[index], { length } = wallFrame(room, wallId);
  const height = Math.min(visibleHeight, room.height);
  const openings = room.openings.filter(o => o.wallId === wallId);
  const cuts = [...new Set([0, length, ...openings.flatMap(o => [o.offset, o.offset + o.width])])].sort((a, b) => a - b);
  const sections = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const start = cuts[i], end = cuts[i + 1], middle = (start + end) / 2;
    const voids = openings.filter(o => o.offset < middle && o.offset + o.width > middle)
      .map(o => [Math.min(height, o.sill), Math.min(height, o.sill + o.height)]).sort((a, b) => a[0] - b[0]);
    let bottom = 0;
    for (const [low, high] of [...voids, [height, height]]) {
      if (low - bottom > tolerance) sections.push({ start, end, bottom, top: low });
      bottom = Math.max(bottom, high);
    }
  }
  return sections;
}
