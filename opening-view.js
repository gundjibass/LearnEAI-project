import { openingGeometry } from './openings.js';

const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const world = (room, point) => [point[0] + room.x, point[1] + room.y];

export function paintFace3D(face, toScreen, { fill, stroke, strokeWidth, fillOpacity = 1 }) {
  const project = ([x, y, z]) => toScreen([x, y], z).join(',');
  const points = face.vertices.map(project).join(' ');
  const edges = face.edges ?? face.vertices.map((p, i) => [p, face.vertices[(i + 1) % face.vertices.length]]);
  const outline = edges.map(([a, b]) => `M${project(a)}L${project(b)}`).join('');
  return `<polygon points="${points}" fill="${fill}" fill-opacity="${fillOpacity}"/>` +
    `<path d="${outline}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>`;
}

export function drawOpenings2D(room, selectedId, toScreen, scale) {
  return room.openings.map(opening => {
    const geometry = openingGeometry(room, opening);
    const { start, end, inward, hinge, closed, leaf } = geometry;
    const screen = point => toScreen(world(room, point));
    const line = (a, b, attrs = '') => `<line x1="${screen(a)[0]}" y1="${screen(a)[1]}" x2="${screen(b)[0]}" y2="${screen(b)[1]}" ${attrs}/>`;
    const color = opening.id === selectedId ? '#214f3c' : '#4d6252';
    const thickness = room.thickness * scale;
    let markup = line(start, end, `stroke="#f4f6ef" stroke-width="${thickness + 2}"`);
    for (const point of [start, end]) {
      const half = room.thickness / 2;
      markup += line(point.map((n, i) => n - inward[i] * half), point.map((n, i) => n + inward[i] * half), `stroke="${color}" stroke-width="2"`);
    }
    if (opening.kind === 'door') {
      const from = screen(closed), to = screen(leaf), h = screen(hinge);
      const cross = (from[0] - h[0]) * (to[1] - h[1]) - (from[1] - h[1]) * (to[0] - h[0]);
      markup += line(hinge, leaf, `stroke="${color}" stroke-width="2"`);
      markup += `<path d="M${from} A${opening.width * scale},${opening.width * scale} 0 0 ${cross > 0 ? 1 : 0} ${to}" fill="none" stroke="${color}" stroke-width="1" stroke-dasharray="4 3"/>`;
    } else {
      for (const side of [-1, 1]) {
        const shift = point => point.map((n, i) => n + inward[i] * room.thickness * .22 * side);
        markup += line(shift(start), shift(end), `stroke="${color}" stroke-width="1.5"`);
      }
    }
    markup += line(start, end, `stroke="transparent" stroke-width="${Math.max(20, thickness + 8)}"`);
    if (opening.id === selectedId) markup += line(start, end, 'stroke="#214f3c" stroke-width="2" stroke-dasharray="3 3" pointer-events="none"');
    return `<g class="opening-shape" data-room="${escape(room.id)}" data-opening="${escape(opening.id)}"><title>${opening.kind === 'door' ? 'Door' : 'Window'} · ${opening.width} × ${opening.height} cm</title>${markup}</g>`;
  }).join('');
}

export function drawOpenings3D(room, index, visibleHeight, faces, depth, toScreen, selectedId) {
  for (const opening of room.openings.filter(o => o.wallId === room.wallIds[index])) {
    const bottom = opening.sill, top = Math.min(visibleHeight, opening.sill + opening.height);
    if (top <= bottom) continue;
    const geometry = openingGeometry(room, opening);
    const [start, end] = (opening.kind === 'door' ? [geometry.hinge, geometry.leaf] : [geometry.start, geometry.end]).map(p => world(room, p));
    const selected = opening.id === selectedId;
    const fill = opening.kind === 'door' ? '#ccb99b' : '#c3dce4';
    const face = { vertices: [[...start, bottom], [...end, bottom], [...end, top], [...start, top]] };
    face.render = fragment => `<g class="opening-shape" data-room="${escape(room.id)}" data-opening="${escape(opening.id)}"><title>${opening.kind === 'door' ? 'Door' : 'Window'} · ${opening.width} × ${opening.height} cm</title>${paintFace3D(fragment, toScreen, { fill, fillOpacity: opening.kind === 'window' ? .6 : 1, stroke: selected ? '#214f3c' : '#52675b', strokeWidth: selected ? 2.5 : 1.5 })}</g>`;
    face.markup = face.render(face);
    faces.push(face);
  }
}
