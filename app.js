import { DEFAULT_HEIGHT, DEFAULT_THICKNESS, MAX_PLAN_POSITION, householdPresets, usesWallSnap, presets, distance, area, bounds, worldPoints, validPolygon, resizeWall, applianceCorners, fitsAppliance, snapRoomToWalls, interiorsOverlap, validateProject } from './geometry.js';
import { LocalProjects } from './project-store.js';
import { upgradeProject, sortFaces3D, boxFaces3D, nearestApplianceWallPlacement } from './geometry.js';
import { wallFrame, openingsFit, createOpening, wallSections } from './openings.js';
import { drawOpenings2D, drawOpenings3D, paintFace3D } from './opening-view.js';

const $ = id => document.getElementById(id);
const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => crypto.randomUUID();
const clone = value => structuredClone(value);
const makeRoom = (name, shape = 'square', connectedTo = null) => ({ id: uid(), name, points: clone(presets[shape]), wallIds: presets[shape].map(() => uid()), openings: [], x: 0, y: 0, height: DEFAULT_HEIGHT, thickness: DEFAULT_THICKNESS, connectedTo, appliances: [] });
let project = { version: 2, name: 'My first home', rooms: [makeRoom('My first room')] };
let loadError = '', library, projectId = null, projectRevision = null;
try {
  library = new LocalProjects(localStorage, navigator.locks);
  const initial = await library.initialize(project);
  projectId = initial.id;
  projectRevision = initial.revision;
  project = upgradeProject((initial.latest ?? initial.backup).plan);
  if (!initial.latest) loadError = 'The latest save could not be loaded. Opened the previous valid save. Export a copy to keep it.';
} catch (error) { loadError = `The saved plan could not be loaded. ${error.message} Use Projects to create a new plan or import a JSON backup.`; }
let saveQueue = Promise.resolve(true), pendingSaves = 0, saveError = '';
let savedPlan = JSON.stringify(project);
let roomId = project.rooms[0].id, selectedWall = null, itemId = null, view = '2d', zoom = 1, cameraAngle = -.65, cutaway = true;
let openingId = null;
let drawing = false, draft = [], drag = null, past = [], future = [], map = null, toastTimer;
let sceneFrame = null;
const room = () => project.rooms.find(r => r.id === roomId) || project.rooms[0];
let snapStep = 0;
let cornerSelection = null;
const activeCorner = () => cornerSelection?.roomId === roomId && room().points[cornerSelection.index] ? cornerSelection.index : null;
const item = () => room().appliances.find(a => a.id === itemId);
const opening = () => room().openings.find(o => o.id === openingId);
const format = (number, decimals = 0) => Number(number.toFixed(decimals)).toLocaleString('en-GB', { maximumFractionDigits: decimals });
const metricArea = points => (area(points) / 10000).toFixed(2);
function toast(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 5000); }
function updateSaveStatus() {
  $('save-status').textContent = pendingSaves ? 'Saving…' : saveError || !projectId ? 'Export to save a copy' : 'Saved on this device';
}
function save() {
  if (!projectId) { updateSaveStatus(); return Promise.resolve(false); }
  const snapshot = clone(project), id = projectId;
  pendingSaves++;
  updateSaveStatus();
  saveQueue = saveQueue.then(async () => {
    try {
      const record = await library.save(id, snapshot, projectRevision);
      projectRevision = record.revision;
      savedPlan = JSON.stringify(snapshot);
      saveError = '';
      return true;
    } catch (error) {
      saveError = error.message;
      toast(`Could not save this edit. ${error.message}`);
      return false;
    } finally {
      pendingSaves--;
      updateSaveStatus();
    }
  });
  return saveQueue;
}
function remember(before = project) { past.push(clone(before)); if (past.length > 60) past.shift(); future = []; }
function commit(mutate, keepMap = false) { cancelRoomDrag(); const before = clone(project); try { mutate(); validateProject(project); remember(before); save(); render(keepMap); } catch (error) { project = before; render(); toast(error.message); } }
function selectRoom(id = roomId) { roomId = id; selectedWall = null; itemId = null; openingId = null; cornerSelection = null; }
function syncSelection() {
  if (!project.rooms.some(r => r.id === roomId)) selectRoom(project.rooms[0].id);
  if (!item()) itemId = null;
  if (!opening()) openingId = null;
  if (selectedWall !== null) selectedWall = Math.min(selectedWall, room().points.length - 1);
  if (activeCorner() === null) cornerSelection = null;
}
function undo(redo = false) { const from = redo ? future : past, to = redo ? past : future; if (!from.length) return; cancelRoomDrag(); to.push(clone(project)); project = from.pop(); syncSelection(); draft = []; drawing = false; save(); render(); }
function render(keepMap = false) {
  syncSelection();
  $('project-name').value = project.name;
  updateSaveStatus();
  $('room-list').innerHTML = project.rooms.map(r => {
    const b = bounds(r.points), pad = r.thickness;
    return `<button class="room-card ${r.id === roomId ? 'active' : ''}" data-room="${escape(r.id)}" aria-pressed="${r.id === roomId}"><svg class="room-thumbnail" viewBox="${b.minX-pad} ${b.minY-pad} ${b.maxX-b.minX+pad*2} ${b.maxY-b.minY+pad*2}" aria-hidden="true"><polygon points="${r.points.map(p=>p.join(',')).join(' ')}" vector-effect="non-scaling-stroke"/></svg><span><strong>${escape(r.name)}</strong><small>${metricArea(r.points)} m² · ${r.connectedTo ? 'Connected' : 'Room'}</small></span>${r.id === roomId ? '<span class="room-dot">•</span>' : ''}</button>`;
  }).join('');
  $('appliance-list').innerHTML = room().appliances.map(a => `<button data-item="${escape(a.id)}" class="${a.id === itemId ? 'active' : ''}"><span>${escape(a.name)}</span><small>${format(a.width)} × ${format(a.depth)}</small></button>`).join('');
  $('total-area').textContent = `${(project.rooms.reduce((s,r)=>s+area(r.points),0)/10000).toFixed(2)} m² total`;
  $('undo').disabled = !past.length; $('redo').disabled = !future.length;
  $('view-2d').classList.toggle('active', view === '2d'); $('view-3d').classList.toggle('active', view === '3d');
  $('view-2d').setAttribute('aria-pressed', view === '2d'); $('view-3d').setAttribute('aria-pressed', view === '3d');
  $('draw-banner').hidden = !drawing; $('orbit-control').hidden = view !== '3d';
  $('select-tool').classList.toggle('active', !drawing); $('draw-tool').classList.toggle('active', drawing);
  $('snap-step').closest('.snap-control').hidden = view !== '2d';
  $('hint').textContent = item() && view === '2d' ? 'Drag to move. Arrow keys nudge; Shift + arrow keys move 1 mm. Hold Alt to bypass wall alignment.' : opening() ? (view === '2d' ? 'Drag the opening along its wall, or use arrow keys. Hold Shift for 1 mm steps.' : 'Select a door or window to edit it. Drag the background to orbit.') : drawing ? 'Click to place corners. Hold Shift to align with the previous corner.' : view === '3d' ? 'Drag the background to orbit. Select an object to edit its dimensions.' : drag?.type === 'room' ? 'Hold Alt to bypass wall snapping. Press Escape to cancel.' : 'Drag the floor to move the room. Select a wall or corner to resize or nudge it.';
  $('scale-note').textContent = view === '3d' ? (cutaway ? '3D · front walls cut away for visibility' : '3D · full wall height') : 'All measurements in cm';
  renderInspector(); renderScene(keepMap);
}
// Round the readout to millimetres; keep full precision in the plan until edited.
const numeric = (id, label, value, min, max, step = 'any') => `<label>${label}<div class="unit-input"><input type="number" id="${id}" min="${min}" max="${max}" step="${step}" value="${Number(value.toFixed(1))}" required><span>cm</span></div></label>`;
function safeLink(link) { try { const url = new URL(link); return ['http:','https:'].includes(url.protocol) ? url.href : ''; } catch { return ''; } }
function connectionOptions(value, includeSelf = false) { return `<option value="">Independent room</option>` + project.rooms.filter(r=>includeSelf || r.id!==roomId).map(r=>`<option value="${escape(r.id)}" ${r.id === value ? 'selected' : ''}>${escape(r.name)}</option>`).join(''); }
const openingName = o => o.kind === 'door' ? 'Door' : 'Window';
function wallOptions(r, selectedId) {
  return r.wallIds.map((id, i) => `<option value="${escape(id)}" ${id === selectedId ? 'selected' : ''}>Wall ${String.fromCharCode(65 + i)} · ${format(distance(r.points[i], r.points[(i + 1) % r.points.length]), 1)} cm</option>`).join('');
}
function wallDisplayControl() {
  return view === '3d' ? `<label>Wall display<select id="cutaway"><option value="yes" ${cutaway ? 'selected' : ''}>Cutaway · see inside</option><option value="no" ${!cutaway ? 'selected' : ''}>Full wall height</option></select></label>` : '';
}
function openingControls(r) {
  return `<div class="inspector-section"><h3>Doors and windows</h3><label>Wall<select id="opening-wall">${wallOptions(r, r.wallIds[selectedWall ?? 0])}</select></label><div class="opening-actions"><button class="outline" id="add-door">Add door</button><button class="outline" id="add-window">Add window</button></div><p class="small muted opening-note">Openings stay attached when you move or resize the room.</p><div class="opening-list">${r.openings.map(o => `<button data-select-opening="${escape(o.id)}"><span>${openingName(o)} · Wall ${String.fromCharCode(65 + r.wallIds.indexOf(o.wallId))}</span><small>${format(o.width, 1)} × ${format(o.height, 1)} cm</small></button>`).join('')}</div></div>`;
}
function bindOpeningControls(r) {
  $('opening-wall').onchange = event => { selectRoom(); selectedWall = r.wallIds.indexOf(event.target.value); render(); };
  for (const kind of ['door', 'window']) $(kind === 'door' ? 'add-door' : 'add-window').onclick = () => {
    const wallId = r.wallIds[selectedWall ?? 0];
    commit(() => { const added = createOpening(r, wallId, kind, uid()); r.openings.push(added); selectRoom(); openingId = added.id; });
  };
  $('inspector').querySelectorAll('[data-select-opening]').forEach(button => button.onclick = () => {
    selectRoom(); openingId = button.dataset.selectOpening; render();
  });
}
function renderOpeningInspector(r, o) {
  const frame = wallFrame(r, o.wallId);
  $('inspector').innerHTML = `<div><h2>${openingName(o)} properties</h2><label>Wall<select id="opening-wall-id">${wallOptions(r, o.wallId)}</select></label><div class="field-row">${numeric('opening-width', 'Width', o.width, 10, frame.length - o.offset, 'any')}${numeric('opening-height', 'Height', o.height, 10, r.height - o.sill, 'any')}</div>${numeric('opening-offset', 'Offset from wall start', o.offset, 0, frame.length - o.width, 'any')}<p class="small muted">Measured along Wall ${String.fromCharCode(65 + frame.index)} from corner ${frame.index + 1}. Drag the opening in 2D to move it along the wall.</p>${o.kind === 'window' ? numeric('opening-sill', 'Sill above floor', o.sill, 0, r.height - o.height, 'any') : `<div class="field-row"><label>Hinge<select id="opening-hinge"><option value="start" ${o.hinge === 'start' ? 'selected' : ''}>Near wall start</option><option value="end" ${o.hinge === 'end' ? 'selected' : ''}>Near wall end</option></select></label><label>Swing<select id="opening-swing"><option value="inward" ${o.swing === 'inward' ? 'selected' : ''}>Inward</option><option value="outward" ${o.swing === 'outward' ? 'selected' : ''}>Outward</option></select></label></div>`}</div><div class="inspector-section">${wallDisplayControl()}<p class="small muted">Openings cut through this room’s wall. Adjoining rooms need their own matching opening; walls are not merged.</p><button id="back-from-opening" class="outline full">Room properties</button><button id="remove-opening" class="danger">Delete ${o.kind}</button></div>`;
  for (const key of ['width', 'height', 'offset', ...(o.kind === 'window' ? ['sill'] : ['hinge', 'swing'])]) {
    bindChange(`opening-${key}`, value => { o[key] = ['hinge', 'swing'].includes(key) ? value : Number(value); });
  }
  bindChange('opening-wall-id', value => {
    const next = wallFrame(r, value);
    o.wallId = value;
    o.offset = Math.max(0, Math.min(o.offset, next.length - o.width));
  });
  $('back-from-opening').onclick = () => { selectRoom(); render(); };
  $('remove-opening').onclick = deleteSelectedOpening;
  if ($('cutaway')) $('cutaway').onchange = event => { cutaway = event.target.value === 'yes'; render(); };
}
function renderInspector() {
  const r = room(), a = item(), corner = activeCorner(), wall = selectedWall;
  if (opening()) { renderOpeningInspector(r, opening()); return; }
  if (a) {
    const fits = fitsAppliance(r.points, a), href = safeLink(a.link);
    $('inspector').innerHTML = `<div><h2>Object properties</h2><button id="remove-item" class="danger" aria-keyshortcuts="Delete">Delete object</button><p class="intro">Placeholder dimensions in cm.</p><label>Name<input id="item-name" maxlength="100" value="${escape(a.name)}"></label><div class="field-row">${numeric('item-width','Width',a.width,5,2000,'any')}${numeric('item-depth','Depth',a.depth,5,2000,'any')}</div>${numeric('item-height','Height',a.height,5,2000,'any')}<label>Rotation<select id="item-rotation">${[...new Set([0,90,180,270,a.rotation])].map(v=>`<option value="${v}" ${a.rotation===v?'selected':''}>${format(v,2)}°</option>`).join('')}</select></label>${!fits ? '<p class="warning">This footprint extends outside the room. Resize the room or move the object.</p>' : ''}${a.height>r.height?'<p class="warning">This object is taller than the room.</p>':''}</div><div class="inspector-section"><h3>Position</h3><div class="field-row">${numeric('item-x','Centre X',a.x,-100000,100000)}${numeric('item-y','Centre Y',a.y,-100000,100000)}</div><label>Automatic wall alignment<select id="item-wall-snap"><option value="yes" ${usesWallSnap(a)?'selected':''}>On</option><option value="no" ${!usesWallSnap(a)?'selected':''}>Off</option></select></label><p class="small muted">${usesWallSnap(a) ? 'Drag near a wall in 2D to align the object flush. Hold Alt to bypass wall alignment.' : 'Drag freely in 2D using the current grid setting.'} Coordinates are relative to the room’s origin.</p></div><div class="inspector-section"><h3>Reference</h3><label>Catalog or product link<input id="item-link" type="url" maxlength="2000" placeholder="https://…" value="${escape(a.link)}"></label>${href?`<a class="source-link" href="${escape(href)}" target="_blank" rel="noopener noreferrer">Open product reference</a>`:''}<label>Description<textarea id="item-description" maxlength="2000" placeholder="Brand, model, finish, or a quick description…">${escape(a.description)}</textarea></label><p class="small muted">References stay attached to this placeholder. Dimensions are entered manually.</p><button id="back-to-room" class="outline full">Room properties</button></div>`;
    ['name','width','depth','height','rotation','x','y','link','description'].forEach(key => bindChange(`item-${key}`, value => {
      const text = ['name','link','description'].includes(key); let next = text ? value.trim() : Number(value);
      if (key === 'name' && !next) throw new Error('Give the appliance a name.');
      if (key === 'link' && next && !safeLink(next)) throw new Error('Use a full http:// or https:// product link.');
      a[key] = next;
    }));
    $('remove-item').onclick = deleteSelectedAppliance;
    bindChange('item-wall-snap', value => { a.wallSnap = value === 'yes'; });
    $('back-to-room').onclick = () => { selectRoom(); render(); };
    return;
  }
  const perimeter = r.points.reduce((s,p,i)=>s+distance(p,r.points[(i+1)%r.points.length]),0);
  const wallLengthInput = wall === null ? '' : `<div style="margin-top:15px">${numeric(
    'wall-length', `Wall ${String.fromCharCode(65 + wall)} length`,
    distance(r.points[wall], r.points[(wall + 1) % r.points.length]), 10, 20000, 'any'
  )}</div>`;
  const selectionHint = corner !== null ? 'Drag the corner or use the arrow keys to move it. Hold Shift while dragging to lock its axis.'
    : wall !== null ? 'Drag the wall, nudge it with the arrow keys, or enter its exact length above.'
    : 'Select a wall or corner to resize the room.';
  $('inspector').innerHTML = `<div><h2>${corner !== null ? `Corner ${corner + 1}` : wall !== null ? `Wall ${String.fromCharCode(65 + wall)}` : 'Room properties'}</h2><label>Room name<input id="room-name" maxlength="100" value="${escape(r.name)}"></label><div class="metrics"><div><span>Floor area</span><strong>${metricArea(r.points)} <small>m²</small></strong></div><div><span>Perimeter</span><strong>${format(perimeter/100,2)} <small>m</small></strong></div></div></div>${openingControls(r)}<div class="inspector-section"><h3>Wall measurements</h3><div class="wall-list">${r.points.map((p,i)=>`<button class="wall-row ${i===selectedWall?'active':''}" data-wall="${i}" aria-pressed="${i===selectedWall}"><span>Wall ${String.fromCharCode(65+i)}</span><span>${format(distance(p,r.points[(i+1)%r.points.length]),1)} cm</span></button>`).join('')}</div>${wallLengthInput}<div class="field-row">${numeric('wall-height','Height',r.height,100,1000)}${numeric('wall-thickness','Thickness',r.thickness,5,100)}</div><p class="small muted">Height and thickness apply to every wall in this room. Dimensions follow wall centre lines.</p></div><div class="inspector-section"><h3>Position and connections</h3><label>Connected to<select id="room-connection">${connectionOptions(r.connectedTo)}</select></label><div class="field-row">${numeric('room-x','Plan position X',r.x,-100000,100000,'any')}${numeric('room-y','Plan position Y',r.y,-100000,100000,'any')}</div><p class="small muted">Connections describe which rooms adjoin. Drag the floor in 2D or enter its plan position here.</p>${view==='3d'?`<label>Wall display<select id="cutaway"><option value="yes" ${cutaway?'selected':''}>Cutaway · see inside</option><option value="no" ${!cutaway?'selected':''}>Full wall height</option></select></label>`:''}<button id="add-item-inspector" class="outline full">Add object</button><button id="add-room-inspector" class="outline full">Add connected room</button>${project.rooms.length>1?'<button id="remove-room" class="danger">Delete this room</button>':''}</div><p class="selection-help">${selectionHint}</p>`;
  bindOpeningControls(r);
  bindChange('room-name', value => { if (!value.trim()) throw new Error('Give the room a name.'); r.name = value.trim(); });
  if (wall !== null) bindChange('wall-length', value => { r.points = resizeWall(r.points, wall, Number(value)); });
  bindChange('wall-height', value => r.height = Number(value)); bindChange('wall-thickness', value => r.thickness = Number(value));
  bindChange('room-x', value => r.x = Number(value)); bindChange('room-y', value => r.y = Number(value));
  bindChange('room-connection', value => r.connectedTo = value || null);
  $('inspector').querySelectorAll('[data-wall]').forEach(button=>button.onclick=()=>{
    cancelRoomDrag();
    selectRoom();
    selectedWall=Number(button.dataset.wall);
    render();
    if(view==='2d') $('scene').focus({preventScroll:true});
  });
  if ($('cutaway')) $('cutaway').onchange = event => { cutaway=event.target.value==='yes'; render(); };
  $('add-item-inspector').onclick = () => $('object-dialog').showModal(); $('add-room-inspector').onclick = openRoomDialog;
  if ($('remove-room')) $('remove-room').onclick = () => {
    if (!confirm(`Delete “${r.name}” and its appliances? You can undo this.`)) return;
    commit(()=>{ project.rooms = project.rooms.filter(other=>other.id!==r.id); project.rooms.forEach(other=>{ if(other.connectedTo===r.id) other.connectedTo=null; }); selectRoom(project.rooms[0].id); });
  };
}
function bindChange(id, callback) { $(id).onchange = event => { const el = event.target; if (!el.checkValidity() || el.value === '' && el.type === 'number') { toast('Enter a value within the shown measurement limits.'); render(); return; } commit(()=>callback(el.value)); }; }
function transformPoint([x,y], z = 0) {
  if(view==='2d') return [x,y];
  const c=Math.cos(cameraAngle),s=Math.sin(cameraAngle),u=x*c-y*s,v=x*s+y*c;
  return [u, v*.48-z*.85];
}
function depth([x,y]) { return x*Math.sin(cameraAngle)+y*Math.cos(cameraAngle); }
function queueSceneRender() {
  if (sceneFrame !== null) return;
  sceneFrame = requestAnimationFrame(() => { sceneFrame = null; renderScene(); });
}
function renderScene(keepMap = false) {
  if (sceneFrame !== null) { cancelAnimationFrame(sceneFrame); sceneFrame = null; }
  const svg=$('scene'), width=svg.clientWidth || 700, height=svg.clientHeight || 600;
  const preview = view === '2d' && drag?.type === 'room' ? drag.preview : null;
  const feedback = $('room-placement');
  const message = preview?.overlap ? 'Rooms overlap. You can drop here and adjust the position.' : preview?.contact ? 'Exterior walls aligned.' : '';
  feedback.hidden = !message;
  feedback.classList.toggle('overlap', Boolean(preview?.overlap));
  if (feedback.textContent !== message) feedback.textContent = message;
  const all=project.rooms.flatMap(r=>worldPoints(r).flatMap(p=>view==='3d'?[transformPoint(p),transformPoint(p,r.height)]:[p]));
  if(drawing) all.push(...draft);
  const b=bounds(all), spanX=Math.max(180,b.maxX-b.minX),spanY=Math.max(180,b.maxY-b.minY);
  const scale=Math.min(Math.max(100,width-170)/spanX,Math.max(120,height-170)/spanY)*zoom;
  const cx=(b.minX+b.maxX)/2,cy=(b.minY+b.maxY)/2;
  // Keep the coordinate mapping steady while editing, avoiding jumps under the pointer.
  if((!drag && !drawing && !keepMap) || !map || map.view!==view || map.width!==width || map.height!==height) map={ scale,cx,cy,width,height,view };
  const s=map.scale, ox=width/2-map.cx*s, oy=height/2-map.cy*s;
  const toScreen=(p,z=0)=>{const q=transformPoint(p,z);return [q[0]*s+ox,q[1]*s+oy];};
  const pointsText=(points,z=0)=>points.map(p=>toScreen(p,z).join(',')).join(' ');
  const textAt=(p,text,opts='')=>{const [x,y]=toScreen(p);return `<text x="${x}" y="${y}" ${opts}>${text}</text>`;};
  svg.setAttribute('viewBox',`0 0 ${width} ${height}`); svg.setAttribute('aria-label',view==='2d'?'Interactive 2D room floor plan':'Interactive 3D cutaway room model');
  let content=`<defs><pattern id="dots" width="${Math.max(4,10*s)}" height="${Math.max(4,10*s)}" patternUnits="userSpaceOnUse" x="${ox}" y="${oy}"><circle cx="1" cy="1" r=".65" fill="#cbd5c1"/></pattern></defs><rect width="${width}" height="${height}" fill="url(#dots)" opacity="${view==='3d'?.35:.65}"/>`;
  if(view==='2d') {
    svg.classList.toggle('moving-room', drag?.type === 'room');
    let ghost = '';
    const ordered=[...project.rooms.filter(r=>r.id!==roomId),room()];
    for(const r of ordered) {
      const active=r.id===roomId, pts=worldPoints(r);
      const floorSelected = active && selectedWall === null && activeCorner() === null && itemId === null && openingId === null;
      const moving = preview && drag.room === r.id;
      let roomMarkup = `<polygon class="room-floor draggable-floor" data-room="${escape(r.id)}" points="${pointsText(pts)}" fill="${active?'#e8eddb':'#edf0e6'}" stroke="${active?'#788b62':'#b2bda3'}" stroke-width="${r.thickness*s}" stroke-linejoin="miter" />`;
      roomMarkup+=`<polygon points="${pointsText(pts)}" fill="none" stroke="${floorSelected?'#355e48':active?'#596f44':'#a6b298'}" stroke-width="${floorSelected ? 2 : 1}" pointer-events="none"/>`;
      const labelPoint=findInterior(pts), labelY=labelPoint[1]-8/s;
      roomMarkup+=textAt([labelPoint[0],labelY],escape(r.name),`class="scene-label room-label" text-anchor="middle" fill="${active?'#35472d':'#526344'}" font-size="13" font-weight="550"`);
      roomMarkup+=textAt([labelPoint[0],labelY+20/s],`${metricArea(r.points)} m²`,`class="scene-label" text-anchor="middle" fill="#526344" font-size="12"`);
      for(const a of r.appliances) {
        const corners=applianceCorners(a).map(([x,y])=>[x+r.x,y+r.y]), fits=fitsAppliance(r.points,a), sel=active&&a.id===itemId;
        roomMarkup+=`<g class="appliance-shape" data-room="${escape(r.id)}" data-item="${escape(a.id)}"><polygon points="${pointsText(corners)}" fill="${fits?'#d5dfd2':'#efd9c7'}" stroke="${sel?'#315b44':fits?'#93a68d':'#bc8962'}" stroke-width="${sel?2:1.5}"/><path d="M${toScreen(corners[2]).join(',')} L${toScreen(corners[3]).join(',')}" stroke="#6d8065" stroke-width="4"/><text x="${toScreen([a.x+r.x,a.y+r.y])[0]}" y="${toScreen([a.x+r.x,a.y+r.y])[1]}" text-anchor="middle" dominant-baseline="middle" fill="#344c36" font-size="${Math.max(7,Math.min(11,a.width*s/8))}" class="scene-label">${escape(a.name.slice(0,22))}</text></g>`;
      }
      const openingMarkup = drawOpenings2D(r, active ? openingId : null, toScreen, s);
      if (moving) {
        roomMarkup += openingMarkup;
        const { x, y } = preview;
        content += `<g class="room-drag-origin">${roomMarkup}</g>`;
        const outline = preview.overlap ? `<polygon class="room-overlap-outline" points="${pointsText(pts)}"/>` : '';
        ghost = `<g class="room-drag-ghost" aria-hidden="true" transform="translate(${(x - r.x) * s} ${(y - r.y) * s})">${roomMarkup}${outline}</g>`;
      } else content += roomMarkup;
      if(active&&!drawing&&!moving) {
        pts.forEach((p,i)=>{
          const q=pts[(i+1)%pts.length], isSelected=i===selectedWall;
          content+=`<line class="wall-hit" data-wall="${i}" x1="${toScreen(p)[0]}" y1="${toScreen(p)[1]}" x2="${toScreen(q)[0]}" y2="${toScreen(q)[1]}" stroke="transparent" stroke-width="${Math.max(12,r.thickness*s+4)}"/>`;
          if(isSelected)content+=`<line x1="${toScreen(p)[0]}" y1="${toScreen(p)[1]}" x2="${toScreen(q)[0]}" y2="${toScreen(q)[1]}" stroke="#d6b979" stroke-width="3" pointer-events="none"/>`;
          const dx=q[0]-p[0],dy=q[1]-p[1],len=distance(p,q),signed=r.points.reduce((sum,v,j)=>{const w=r.points[(j+1)%r.points.length];return sum+v[0]*w[1]-w[0]*v[1];},0),sign=signed>=0?1:-1;
          const nx=dy/len*sign,ny=-dx/len*sign,offset=r.thickness/2+22/s;
          const mid=[(p[0]+q[0])/2+nx*offset,(p[1]+q[1])/2+ny*offset],screen=toScreen(mid),label=`${String.fromCharCode(65+i)} · ${format(len,1)} cm`,labelWidth=label.length*6.5+16;
          let labelAngle = Math.atan2(dy, dx) * 180 / Math.PI;
          if (labelAngle >= 90) labelAngle -= 180;
          if (labelAngle < -90) labelAngle += 180;
          content+=`<g class="wall-label" data-wall="${i}" transform="rotate(${labelAngle} ${screen[0]} ${screen[1]})"><rect x="${screen[0]-labelWidth/2}" y="${screen[1]-10}" width="${labelWidth}" height="20" rx="4" fill="${isSelected?'#f3ebda':'#f4f6ef'}"/><text x="${screen[0]}" y="${screen[1]+3.5}" text-anchor="middle" fill="${isSelected?'#73551e':'#526344'}" font-size="12" class="scene-label">${label}</text></g>`;
        });
        pts.forEach((p,i)=>{
          const [x,y]=toScreen(p), selected=i===activeCorner();
          content+=`<g class="corner" data-corner="${i}"><title>Corner ${i+1}</title><circle cx="${x}" cy="${y}" r="12" fill="transparent"/><circle cx="${x}" cy="${y}" r="${selected?7:5}" fill="${selected?'#355e48':'#fff'}" stroke="${selected?'#fff':'#63814e'}" stroke-width="2"/></g>`;
        });
      }
      if (!moving) content += openingMarkup;
      // Connections remain metadata; openings are independently attached to each room.
      if(r.connectedTo) {
        const other=project.rooms.find(other=>other.id===r.connectedTo),otherLabel=findInterior(worldPoints(other)),here=findInterior(pts);
        content+=`<line x1="${toScreen(here)[0]}" y1="${toScreen(here)[1]}" x2="${toScreen(otherLabel)[0]}" y2="${toScreen(otherLabel)[1]}" stroke="#79956e" stroke-width="1" stroke-dasharray="4 5" opacity=".35" pointer-events="none"/>`;
      }
    }
    content += ghost;
    if (preview?.contact) {
      const seam = pointsText(preview.contact);
      content += `<polyline class="room-snap-edge-halo" points="${seam}"/><polyline class="room-snap-edge" points="${seam}"/>`;
    }
  } else {
    svg.classList.remove('moving-room');
    const faces=[];
    for(const r of project.rooms) {
      const pts=worldPoints(r), active=r.id===roomId;
      content+=`<polygon data-room="${escape(r.id)}" class="room-floor" points="${pointsText(pts)}" fill="${active?'#e1e9d3':'#e9eddf'}" stroke="#9caf87" stroke-width="1" />`;
      const winding=r.points.reduce((sum,p,i)=>{const q=r.points[(i+1)%r.points.length];return sum+p[0]*q[1]-q[0]*p[1];},0)>=0?1:-1;
      pts.forEach((p,i)=>{
        const q=pts[(i+1)%pts.length],len=distance(p,q),nx=(q[1]-p[1])/len*winding,ny=-(q[0]-p[0])/len*winding;
        const front=(nx*Math.sin(cameraAngle)+ny*Math.cos(cameraAngle))>0;
        const h=cutaway&&front?Math.min(20,r.height):r.height;
        for (const section of wallSections(r, i, h)) {
          const start = [p[0] + (q[0] - p[0]) * section.start / len, p[1] + (q[1] - p[1]) * section.start / len];
          const end = [p[0] + (q[0] - p[0]) * section.end / len, p[1] + (q[1] - p[1]) * section.end / len];
          const corners = [[start[0]-nx*r.thickness/2,start[1]-ny*r.thickness/2],[end[0]-nx*r.thickness/2,end[1]-ny*r.thickness/2],[end[0]+nx*r.thickness/2,end[1]+ny*r.thickness/2],[start[0]+nx*r.thickness/2,start[1]+ny*r.thickness/2]];
          addBoxFaces(faces,corners,section.top,{room:r.id,wall:i},active?'wall':'inactive',pointsText,toScreen,section.bottom);
        }
        drawOpenings3D(r, i, h, faces, depth, toScreen, active ? openingId : null);
      });
      for(const a of r.appliances) {
        const corners=applianceCorners(a).map(([x,y])=>[x+r.x,y+r.y]);
        addBoxFaces(faces,corners,a.height,{room:r.id,item:a.id},a.id===itemId?'selected':fitsAppliance(r.points,a)?'appliance':'warning',pointsText,toScreen);
      }
    }
    const cameraDirection = [Math.sin(cameraAngle), Math.cos(cameraAngle), .48 / .85];
    sortFaces3D(faces, cameraDirection).forEach(face => { content += face.render(face); });
  }
  if(drawing) {
    content+=`<polyline points="${draft.map(p=>toScreen(p).join(',')).join(' ')}" fill="${draft.length>2?'#dce8cb80':'none'}" stroke="#75935f" stroke-width="2" stroke-dasharray="6 4" pointer-events="none"/>`;
    draft.forEach((p,i)=>{const [x,y]=toScreen(p);content+=`<circle cx="${x}" cy="${y}" r="${i===0?7:4}" fill="${i===0?'#456e3c':'#a2b98a'}" stroke="#fff" stroke-width="2" pointer-events="none"/>`;});
  }
  svg.innerHTML=content; $('zoom-level').textContent=`${Math.round(zoom*100)}%`;
}
function addBoxFaces(faces,corners,h,data,kind,pointsText,toScreen,base = 0) {
  const attr=Object.entries(data).map(([key,value])=>`data-${key}="${escape(value)}"`).join(' ');
  const palette={wall:['#d9e2cb','#c5d1b6','#edf1e3'],inactive:['#e1e6d8','#d1d9c5','#f0f3e9'],appliance:['#b5c7b9','#9fb4a4','#d4e0d5'],selected:['#89a38e','#6d8e76','#b3cbb5'],warning:['#d7b798','#c79e7c','#eddbc5']}[kind];
  const cameraDirection = [Math.sin(cameraAngle), Math.cos(cameraAngle), .48 / .85];
  for (const face of boxFaces3D(corners, h, base, cameraDirection)) {
    face.render = fragment => `<g ${attr}>${paintFace3D(fragment, toScreen, {
      fill: palette[face.shade], stroke: face.shade === 2 ? '#869a78' : '#849775', strokeWidth: face.shade === 2 ? .75 : .65,
    })}</g>`;
    faces.push(face);
  }
}
function findInterior(points) {
  const b=bounds(points),center=[(b.minX+b.maxX)/2,(b.minY+b.maxY)/2];
  const inside = p => {let yes=false;for(let i=0,j=points.length-1;i<points.length;j=i++){const a=points[i],b=points[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;};
  if(inside(center))return center;
  let best=points[0],clearance=-1;
  for(let y=1;y<20;y++)for(let x=1;x<20;x++){
    const p=[b.minX+(b.maxX-b.minX)*x/20,b.minY+(b.maxY-b.minY)*y/20];if(!inside(p))continue;
    const nearest=Math.min(...points.map((a,i)=>{const q=points[(i+1)%points.length],dx=q[0]-a[0],dy=q[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy)));return distance(p,[a[0]+t*dx,a[1]+t*dy]);}));
    if(nearest>clearance){best=p;clearance=nearest;}
  }
  return best;
}
function screenToWorld(event) { const rect=$('scene').getBoundingClientRect(); return [(event.clientX-rect.left-map.width/2)/map.scale+map.cx,(event.clientY-rect.top-map.height/2)/map.scale+map.cy]; }
const snap = n => snapStep ? Number((Math.round(n / snapStep) * snapStep).toFixed(10)) : n;
const clampPosition = n => Math.max(-MAX_PLAN_POSITION, Math.min(MAX_PLAN_POSITION, n));
function previewRoomMove(altKey) {
  const r = room(), [dx, dy] = drag.delta;
  const pointer = { x: r.x + dx, y: r.y + dy };
  const gridPosition = { x: clampPosition(r.x + snap(dx)), y: clampPosition(r.y + snap(dy)) };
  const otherRooms = project.rooms.filter(other => other.id !== r.id);
  const placement = (altKey ? null : snapRoomToWalls(r, otherRooms, pointer, gridPosition, Math.min(25, 18 / map.scale))) ?? gridPosition;
  const points = worldPoints({ ...r, x: placement.x, y: placement.y });
  drag.preview = {
    ...placement,
    overlap: otherRooms.some(other => interiorsOverlap(points, worldPoints(other))),
  };
  queueSceneRender();
}
function lockAxis(dx, dy, locked) {
  if (!locked) return [dx, dy];
  return Math.abs(dx) >= Math.abs(dy) ? [dx, 0] : [0, dy];
}
function moveOutline(points, index, dx, dy, isCorner, quantize = n => n) {
  const next = clone(points);
  const [x,y] = points[index];
  if (isCorner) {
    next[index] = [x + quantize(dx), y + quantize(dy)];
  } else {
    const end = (index + 1) % points.length;
    const [ex,ey] = points[end];
    const length = distance(points[index], points[end]);
    const nx = (y - ey) / length, ny = (ex - x) / length;
    const offset = quantize(dx * nx + dy * ny);
    next[index] = [x + nx * offset, y + ny * offset];
    next[end] = [ex + nx * offset, ey + ny * offset];
  }
  return validPolygon(next) ? next : null;
}
$('snap-step').onchange = event => { snapStep = Number(event.target.value); };
$('scene').addEventListener('pointerdown',event=>{
  if(event.button!==0 || drag)return;
  $('scene').focus({preventScroll:true});
  if(drawing){
    const raw=screenToWorld(event);
    if(draft.length>=3&&distance(raw,draft[0])*map.scale<12){finishDrawing();return;}
    const last=draft.at(-1);
    let p=raw.map(snap);
    if(last && event.shiftKey) {
      const [dx,dy]=lockAxis(raw[0]-last[0],raw[1]-last[1],true);
      p=[dx ? snap(raw[0]) : last[0],dy ? snap(raw[1]) : last[1]];
    }
    if(!last||distance(p,last)>=10){draft.push(p);renderScene();}
    return;
  }
  const target=event.target.closest('[data-room],[data-item],[data-opening],[data-wall],[data-corner]');
  if (target) {
    selectRoom(target.dataset.room ?? roomId);
    if (target.dataset.opening !== undefined) openingId = target.dataset.opening;
    else if (target.dataset.item !== undefined) itemId = target.dataset.item;
    else if (target.dataset.wall !== undefined) selectedWall = Number(target.dataset.wall);
    else if (target.dataset.corner !== undefined) cornerSelection = {roomId,index:Number(target.dataset.corner)};
  } else selectRoom();
  const start=screenToWorld(event),r=room();
  if (view === '2d' && target?.classList.contains('draggable-floor')) {
    drag = { type: 'room', pointerId: event.pointerId, start, room: r.id, preview: null, delta: null };
  } else {
    const type = view === '3d' ? (target ? 'select' : 'orbit')
      : openingId !== null ? 'opening' : itemId !== null ? 'item' : cornerSelection ? 'corner' : selectedWall !== null && !target.closest('.wall-label') ? 'wall' : 'select';
    if (type !== 'select') drag = {type,pointerId:event.pointerId,start,clientX:event.clientX,wall:selectedWall,corner:activeCorner(),before:clone(project),points:clone(r.points),appliance:item()?clone(item()):null,opening:opening()?clone(opening()):null,angle:cameraAngle,moved:false};
  }
  if(drag) {
    $('scene').setPointerCapture(event.pointerId);
  }
  render();
});
function updateDrag(event) {
  if(drag?.pointerId !== event.pointerId)return;
  const now=screenToWorld(event),dx=now[0]-drag.start[0],dy=now[1]-drag.start[1],r=room();
  if (drag.type === 'room') {
    if (!drag.delta && Math.hypot(dx, dy) * map.scale < .5) return;
    drag.delta = [dx, dy];
    previewRoomMove(event.altKey);
    return;
  }
  if (Math.hypot(dx, dy) * map.scale >= .5) drag.moved = true;
  if(drag.type==='orbit'){cameraAngle=drag.angle+(event.clientX-drag.clientX)*.008;queueSceneRender();return;}
  if(drag.type==='item') {
    if (!drag.moved) return;
    const original = drag.appliance;
    const pointerPlacement = { ...original, x: original.x + dx, y: original.y + dy };
    const snapped = event.altKey || !usesWallSnap(original) ? null : nearestWallPlacement(r, pointerPlacement);
    Object.assign(item(), snapped ?? {
      x: original.x + snap(dx),
      y: original.y + snap(dy),
      rotation: original.rotation,
    });
  }
  if (drag.type === 'opening') {
    const original = drag.opening, frame = wallFrame(r, original.wallId);
    const offset = Math.max(0, Math.min(frame.length - original.width, original.offset + snap(dx * frame.tangent[0] + dy * frame.tangent[1])));
    const candidate = { ...original, offset };
    if (openingsFit({ ...r, openings: r.openings.map(o => o.id === original.id ? candidate : o) })) opening().offset = offset;
  }
  if(drag.type==='corner' || drag.type==='wall') {
    const isCorner=drag.type==='corner';
    const [mx,my]=lockAxis(dx,dy,isCorner && event.shiftKey);
    const next=moveOutline(drag.points,isCorner?drag.corner:drag.wall,mx,my,isCorner,snap);
    if(next && openingsFit(r,next))r.points=next;
  }
  queueSceneRender();
}
$('scene').addEventListener('pointermove', updateDrag);
function nearestWallPlacement(room, placement) {
  // Capture within 18 screen pixels of the object's edge, capped at low zoom.
  return nearestApplianceWallPlacement(room, placement, Math.min(25, 18 / map.scale));
}
function clearDrag() {
  const previous = drag;
  drag = null;
  const scene = $('scene');
  if (scene.hasPointerCapture(previous.pointerId)) scene.releasePointerCapture(previous.pointerId);
  return previous;
}
function cancelRoomDrag() {
  if (drag?.type === 'room') clearDrag();
}
function finishDrag(cancel = false) {
  if (!drag) return;
  const previous = clearDrag();
  if (previous.type === 'room') {
    const r = room(), preview = previous.preview;
    if (cancel || !preview || (r.x === preview.x && r.y === preview.y)) {
      render(true);
      return;
    }
    commit(() => { r.x = preview.x; r.y = preview.y; }, true);
    if (preview.overlap) toast('Room placed with overlapping floor area. Drag it again or edit its plan position to adjust.');
    return;
  }
  if(previous.type!=='orbit'){
    if(cancel)project=previous.before;
    else if(JSON.stringify(previous.before)!==JSON.stringify(project)){remember(previous.before);save();}
  }
  render();
}
$('scene').addEventListener('pointerup',event=>{ if (drag?.pointerId === event.pointerId) { updateDrag(event); finishDrag(); } });
$('scene').addEventListener('pointercancel',event=>{ if (drag?.pointerId === event.pointerId) finishDrag(true); });
$('scene').addEventListener('lostpointercapture',event=>{ if (drag?.pointerId === event.pointerId) finishDrag(drag.type === 'room'); });
function startDrawing() { cancelRoomDrag(); view='2d';drawing=true;draft=[];selectRoom();map=null;render(); }
function finishDrawing() {
  if(!validPolygon(draft)){toast('Draw at least 3 corners without crossing walls. Walls must be at least 10 cm long.');return;}
  const b=bounds(draft),points=draft.map(([x,y])=>[x-b.minX,y-b.minY]);
  commit(()=>{const r=makeRoom(`Room ${project.rooms.length+1}`);r.points=points;r.wallIds=points.map(()=>uid());r.x=b.minX;r.y=b.minY;project.rooms.push(r);selectRoom(r.id);drawing=false;draft=[];});
  toast('Custom room created. Adjust the measurements in the side panel.');
}
function openRoomDialog() { $('new-room-name').value=project.rooms.length===1?'Living room':`Room ${project.rooms.length+1}`;$('new-room-connection').innerHTML=connectionOptions(roomId,true);$('room-dialog').showModal(); }
function placeBeside(r,other) {
  const b=bounds(worldPoints(other)), own=bounds(r.points);
  // Wall dimensions follow centre lines; the offset makes exterior wall surfaces meet.
  r.x=b.maxX+(other.thickness+r.thickness)/2-own.minX;r.y=b.minY-own.minY;
}
$('room-form').onsubmit=event=>{
  event.preventDefault();const name=$('new-room-name').value.trim();if(!name){toast('Give the room a name.');return;}
  const shape=new FormData(event.target).get('shape'),connection=$('new-room-connection').value||null;
  commit(()=>{const r=makeRoom(name,shape,connection);placeBeside(r,project.rooms.find(other=>other.id===connection)||room());project.rooms.push(r);selectRoom(r.id);zoom=1;map=null;});
  $('room-dialog').close();
};
function addAppliance(kind) {
  const preset = householdPresets[kind], r = room(), b = bounds(r.points);
  const { depth, width } = preset;
  const a = { ...preset, id: uid(), x: (b.minX+b.maxX)/2, y: (b.minY+b.maxY)/2, rotation: 0, link: '', description: '' };
  if(!fitsAppliance(r.points,a)){
    let found=false;
    const stepX=Math.max(10,(b.maxX-b.minX)/40),stepY=Math.max(10,(b.maxY-b.minY)/40);
    for(let y=b.minY+depth/2+1;y<=b.maxY-depth/2&&!found;y+=stepY)for(let x=b.minX+width/2+1;x<=b.maxX-width/2;x+=stepX){a.x=x;a.y=y;if(fitsAppliance(r.points,a)){found=true;break;}}
    if(!found){const p=findInterior(r.points);a.x=p[0];a.y=p[1];}
  }
  commit(()=>{r.appliances.push(a);selectRoom();itemId=a.id;});
  toast('Placeholder added. Enter dimensions and attach a product link or description.');
}
['add-room','add-room-secondary'].forEach(id=>$(id).onclick=openRoomDialog);
$('close-dialog').onclick=()=>$('room-dialog').close();
$('room-list').onclick=event=>{const button=event.target.closest('[data-room]');if(button){cancelRoomDrag();selectRoom(button.dataset.room);render();}};
$('appliance-list').onclick=event=>{const button=event.target.closest('[data-item]');if(button){cancelRoomDrag();selectRoom();itemId=button.dataset.item;render();}};
const catalogMarkup = Object.entries(householdPresets).map(([kind, preset]) =>
  `<button data-catalog="${kind}"><span>${escape(preset.name)}</span><small>${preset.width} × ${preset.depth} × ${preset.height} cm</small><small class="catalog-placement">${preset.wallSnap ? 'Wall alignment' : 'Free placement'}</small></button>`
).join('');
for (const id of ['household-catalog', 'dialog-catalog']) {
  $(id).innerHTML = catalogMarkup;
  $(id).onclick = event => {
    const button = event.target.closest('[data-catalog]');
    if (!button) return;
    addAppliance(button.dataset.catalog);
    $('object-dialog').close();
  };
}
$('close-object-dialog').onclick = () => $('object-dialog').close();
$('project-name').onchange=event=>{const name=event.target.value.trim();if(!name){render();return;}commit(()=>project.name=name);};
$('draw-tool').onclick=startDrawing;$('finish-draw').onclick=finishDrawing;
function cancelDrawing(){cancelRoomDrag();drawing=false;draft=[];map=null;render();}
$('cancel-draw').onclick=cancelDrawing;$('select-tool').onclick=cancelDrawing;
$('view-2d').onclick=()=>{cancelRoomDrag();view='2d';map=null;render();};$('view-3d').onclick=()=>{cancelRoomDrag();if(activeCorner()!==null)selectRoom();view='3d';drawing=false;draft=[];map=null;render();};
$('undo').onclick=()=>undo();$('redo').onclick=()=>undo(true);
function changeZoom(factor){if(drag)return;zoom=Math.max(.25,Math.min(4,zoom*factor));map=null;renderScene();}
$('zoom-in').onclick=()=>changeZoom(1.2);$('zoom-out').onclick=()=>changeZoom(1/1.2);$('fit').onclick=()=>{if(drag)return;zoom=1;map=null;renderScene();};
$('orbit-left').onclick=()=>{cameraAngle-=Math.PI/8;map=null;renderScene();};$('orbit-right').onclick=()=>{cameraAngle+=Math.PI/8;map=null;renderScene();};
function activateProject(record) {
  project = upgradeProject((record.latest ?? record.backup).plan);
  projectId = record.id;
  projectRevision = record.revision;
  savedPlan = JSON.stringify(project);
  saveError = '';
  past = [];
  future = [];
  drawing = false;
  draft = [];
  zoom = 1;
  map = null;
  selectRoom(project.rooms[0].id);
  library.setActive(record.id);
  render();
}
let libraryBusy = false;
function renderProjects() {
  const entries = library.list();
  $('local-project-list').innerHTML = entries.map(entry => {
    const snapshot = entry.latest ?? entry.backup;
    const name = snapshot?.plan.name || 'Unreadable project';
    const savedAt = snapshot ? new Date(snapshot.savedAt).toLocaleString() : '';
    const backupAt = entry.backup ? new Date(entry.backup.savedAt).toLocaleString() : '';
    return `<article class="local-project"><div><strong>${escape(name)}</strong>${entry.id === projectId ? '<span class="current-project">Current</span>' : ''}<small>${snapshot ? `Saved ${escape(savedAt)}` : 'Import a JSON backup to recover a copy.'}</small>${entry.backup ? `<small>Previous save ${escape(backupAt)}</small>` : ''}</div><div class="project-actions"><button class="outline" data-open-project="${escape(entry.id)}" ${snapshot ? '' : 'disabled'}>Open</button><button class="quiet" data-restore-project="${escape(entry.id)}" data-revision="${escape(entry.revision ?? '')}" ${entry.backup ? '' : 'disabled'}>Restore previous save</button></div></article>`;
  }).join('');
}
async function libraryAction(action, preserveCurrent = true) {
  if (libraryBusy) return;
  libraryBusy = true;
  $('project-library-status').textContent = 'Saving and opening project…';
  try {
    await saveQueue;
    if (preserveCurrent && JSON.stringify(project) !== savedPlan) throw new Error('The current edits could not be saved. Use Save current as new or Export project to keep them before opening another plan.');
    const record = await action();
    activateProject(record);
    $('projects-dialog').close();
  } catch (error) {
    $('project-library-status').textContent = error.message;
  } finally { libraryBusy = false; }
}
$('projects').onclick = async () => {
  if (drag) finishDrag(true);
  $('project-library-status').textContent = '';
  $('new-project-name').value = `${project.name} copy`.slice(0, 100);
  $('projects-dialog').showModal();
  await saveQueue;
  try { renderProjects(); }
  catch (error) { $('project-library-status').textContent = `Could not read local projects. ${error.message}`; }
};
$('close-projects').onclick = () => { if (!libraryBusy) $('projects-dialog').close(); };
$('projects-dialog').addEventListener('cancel', event => { if (libraryBusy) event.preventDefault(); });
$('local-project-list').onclick = event => {
  const open = event.target.closest('[data-open-project]');
  const restore = event.target.closest('[data-restore-project]');
  if (open) libraryAction(() => library.read(open.dataset.openProject));
  if (restore) libraryAction(() => library.restore(restore.dataset.restoreProject, restore.dataset.revision));
};
function createLocalProject(copyCurrent) {
  const input = $('new-project-name'), name = input.value.trim();
  if (!name || !input.checkValidity()) { $('project-library-status').textContent = 'Enter a project name of up to 100 characters.'; return; }
  const next = copyCurrent ? clone(project) : { version: 2, rooms: [makeRoom('My first room')] };
  next.name = name;
  libraryAction(() => library.create(next), !copyCurrent);
}
$('new-project-form').onsubmit = event => { event.preventDefault(); createLocalProject(false); };
$('copy-project').onclick = () => createLocalProject(true);
window.addEventListener('beforeunload', event => {
  if (!pendingSaves && JSON.stringify(project) === savedPlan) return;
  event.preventDefault();
  event.returnValue = '';
});
$('export').onclick=()=>{
  const blob=new Blob([JSON.stringify(project,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=`${project.name.replace(/[^a-z0-9_-]/gi,'-')||'roomform'}.json`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Project exported. Import this file to restore your plan.');
};
$('import').onclick=()=>$('import-file').click();
$('import-file').onchange=async event=>{
  const file=event.target.files[0];if(!file)return;
  try{
    if(file.size>2*1024*1024)throw new Error('Choose a project smaller than 2 MB.');
    const loaded=upgradeProject(JSON.parse(await file.text()));
    if(!confirm('Replace the current plan with this file? You can undo this.'))return;
    if (projectId) {
      commit(()=>{project=loaded;selectRoom(project.rooms[0].id);drawing=false;draft=[];zoom=1;map=null;});
    } else {
      activateProject(await library.create(loaded));
    }
    toast('Project imported.');
  }catch(error){toast(error instanceof SyntaxError?'That file is not valid JSON.':error.message);}finally{event.target.value='';}
};
function deleteSelectedAppliance() {
  const selected = item();
  if (!selected || drag || drawing) return;
  commit(() => {
    const r = room();
    r.appliances = r.appliances.filter(appliance => appliance.id !== selected.id);
    itemId = null;
  });
  toast('Object deleted. Use Undo to restore it.');
}

function deleteSelectedOpening() {
  const selected = opening();
  if (!selected || drag || drawing) return;
  commit(() => {
    const r = room();
    r.openings = r.openings.filter(o => o.id !== selected.id);
    openingId = null;
  });
  toast('Opening deleted. Use Undo to restore it.');
}

document.addEventListener('keydown',event=>{
  if (event.key === 'Alt' && drag?.type === 'room') {
    event.preventDefault();
    if (drag.delta && !event.repeat) previewRoomMove(true);
    return;
  }
  const typing=['INPUT','TEXTAREA','SELECT'].includes(event.target.tagName);
  if(event.key==='Escape'){if(drag)finishDrag(true);else if(drawing)cancelDrawing();else{selectRoom();render();}}
  if(typing||$('room-dialog').open||$('object-dialog').open||$('projects-dialog').open)return;
  if(event.key==='Delete' && !event.target.isContentEditable && !event.repeat && (item() || opening()) && !drag && !drawing) {
    event.preventDefault();
    if (opening()) deleteSelectedOpening(); else deleteSelectedAppliance();
    return;
  }
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'){event.preventDefault();undo(event.shiftKey);}
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='y'){event.preventDefault();undo(true);}
  if(drawing&&event.key==='Enter')finishDrawing();
  if(drawing&&event.key==='Backspace'){event.preventDefault();draft.pop();renderScene();}
});
document.addEventListener('keyup', event => {
  if (event.key === 'Alt' && drag?.type === 'room' && drag.delta) previewRoomMove(event.altKey);
});
$('scene').addEventListener('keydown', event => {
  if(view!=='2d' || drawing || drag || event.ctrlKey || event.metaKey || event.altKey) return;
  const directions = new Map([['ArrowLeft',[-1,0]],['ArrowRight',[1,0]],['ArrowUp',[0,-1]],['ArrowDown',[0,1]]]);
  const direction = directions.get(event.key);
  if (direction && item()) {
    event.preventDefault();
    const selected = item(), step = event.shiftKey ? .1 : snapStep || 1;
    commit(() => { selected.x += direction[0] * step; selected.y += direction[1] * step; });
    return;
  }
  if (direction && opening()) {
    event.preventDefault();
    const r = room(), o = opening(), frame = wallFrame(r, o.wallId);
    const step = event.shiftKey ? .1 : snapStep || 1;
    const along = direction[0] * frame.tangent[0] + direction[1] * frame.tangent[1];
    if (Math.abs(along) > 1e-7) commit(() => { o.offset = Math.max(0, Math.min(frame.length - o.width, o.offset + along * step)); });
    return;
  }
  const corner = activeCorner(), index = corner ?? selectedWall;
  if (!direction || index === null) return;
  event.preventDefault();
  const step = event.shiftKey ? .1 : snapStep || 1;
  const r = room();
  const next = moveOutline(r.points,index,direction[0]*step,direction[1]*step,corner!==null);
  if (!next) { toast('That move would make the room cross itself or collapse.'); return; }
  if (next.every((point,i)=>distance(point,r.points[i])<1e-8)) return;
  commit(()=>{ r.points=next; });
});
new ResizeObserver(()=>{map=null;renderScene();}).observe($('canvas-area'));
render();if(loadError)toast(loadError);
