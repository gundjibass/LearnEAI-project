import { DEFAULT_HEIGHT, DEFAULT_THICKNESS, presets, distance, area, bounds, validPolygon, resizeWall, applianceCorners, fitsAppliance, validateProject } from './geometry.js';

const $ = id => document.getElementById(id);
const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => crypto.randomUUID();
const clone = value => structuredClone(value);
const storageKey = 'roomform.project.v1';
const makeRoom = (name, shape = 'square', connectedTo = null) => ({ id: uid(), name, points: clone(presets[shape]), x: 0, y: 0, height: DEFAULT_HEIGHT, thickness: DEFAULT_THICKNESS, connectedTo, appliances: [] });
let project = { version: 1, name: 'My first home', rooms: [makeRoom('My first room')] };
let loadError = '', storageAvailable = true;
try { const saved = localStorage.getItem(storageKey); if (saved) project = validateProject(JSON.parse(saved)); } catch { loadError = 'The saved plan could not be loaded. Import a backup to recover it. Your saved copy has not been overwritten.'; storageAvailable = false; }
let roomId = project.rooms[0].id, selectedWall = 0, itemId = null, view = '2d', zoom = 1, cameraAngle = -.65, cutaway = true;
let drawing = false, draft = [], drag = null, past = [], future = [], map = null, toastTimer;
const room = () => project.rooms.find(r => r.id === roomId) || project.rooms[0];
let snapStep = 10;
let cornerSelection = null;
const activeCorner = () => cornerSelection?.roomId === roomId && room().points[cornerSelection.index] ? cornerSelection.index : null;
const item = () => room().appliances.find(a => a.id === itemId);
const format = (number, decimals = 0) => Number(number.toFixed(decimals)).toLocaleString('en-GB', { maximumFractionDigits: decimals });
const metricArea = points => (area(points) / 10000).toFixed(2);
function toast(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 5000); }
function save() {
  if (!storageAvailable) { $('save-status').textContent = 'Export to save a copy'; return; }
  try { localStorage.setItem(storageKey, JSON.stringify(project)); $('save-status').textContent = 'Saved on this device'; }
  catch { $('save-status').textContent = 'Export to save a copy'; toast('Browser storage is unavailable or full. Export your project to save a copy.'); }
}
function remember(before = project) { past.push(clone(before)); if (past.length > 60) past.shift(); future = []; }
function commit(mutate) { const before = clone(project); try { mutate(); validateProject(project); remember(before); save(); render(); } catch (error) { project = before; render(); toast(error.message); } }
function syncSelection() { if (!project.rooms.some(r => r.id === roomId)) roomId = project.rooms[0].id; if (!item()) itemId = null; selectedWall = Math.min(Math.max(0, selectedWall ?? 0), room().points.length - 1); }
function undo(redo = false) { const from = redo ? future : past, to = redo ? past : future; if (!from.length) return; to.push(clone(project)); project = from.pop(); syncSelection(); draft = []; drawing = false; save(); render(); }
function selectRoom(id) { roomId = id; selectedWall = 0; itemId = null; cornerSelection = null; render(); }
function render() {
  syncSelection();
  $('project-name').value = project.name;
  $('save-status').textContent = storageAvailable ? 'Saved on this device' : 'Export to save a copy';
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
  $('hint').textContent = drawing ? 'Click to place corners. Hold Shift to align with the previous corner.' : view === '3d' ? 'Drag the background to orbit. Select an appliance to edit its dimensions.' : 'Select a wall or corner. Use arrow keys to nudge. Hold Shift while dragging a corner to lock its axis.';
  $('scale-note').textContent = view === '3d' ? (cutaway ? '3D · front walls cut away for visibility' : '3D · full wall height') : 'All measurements in cm';
  renderInspector(); renderScene();
}
const numeric = (id, label, value, min, max, step = 1) => `<label>${label}<div class="unit-input"><input type="number" id="${id}" min="${min}" max="${max}" step="${step}" value="${Number(value.toFixed(1))}" required><span>cm</span></div></label>`;
function safeLink(link) { try { const url = new URL(link); return ['http:','https:'].includes(url.protocol) ? url.href : ''; } catch { return ''; } }
function connectionOptions(value, includeSelf = false) { return `<option value="">Independent room</option>` + project.rooms.filter(r=>includeSelf || r.id!==roomId).map(r=>`<option value="${escape(r.id)}" ${r.id === value ? 'selected' : ''}>${escape(r.name)}</option>`).join(''); }
function renderInspector() {
  const r = room(), a = item(), wall = selectedWall ?? 0, wallLength = distance(r.points[wall], r.points[(wall+1)%r.points.length]);
  if (a) {
    const fits = fitsAppliance(r.points, a), href = safeLink(a.link);
    $('inspector').innerHTML = `<div><span class="eyebrow">APPLIANCE DETAILS</span><h2>Your next addition.</h2><p class="intro">A placeholder sized to your appliance.<br>Dimensions are width × depth × height.</p><label>Name<input id="item-name" maxlength="100" value="${escape(a.name)}"></label><div class="field-row">${numeric('item-width','Width',a.width,5,2000)}${numeric('item-depth','Depth',a.depth,5,2000)}</div>${numeric('item-height','Height',a.height,5,2000)}<label>Rotation<select id="item-rotation">${[0,90,180,270].map(v=>`<option value="${v}" ${a.rotation===v?'selected':''}>${v}°</option>`).join('')}</select></label>${!fits ? '<p class="warning">This footprint extends outside the room. Resize the room or move the appliance.</p>' : ''}${a.height>r.height?'<p class="warning">This appliance is taller than the room.</p>':''}</div><div class="inspector-section"><h3>Place it precisely</h3><div class="field-row">${numeric('item-x','Centre X',a.x,-100000,100000)}${numeric('item-y','Centre Y',a.y,-100000,100000)}</div><p class="small muted">Relative to this room’s original starting point. Drag the footprint in 2D to reposition.</p></div><div class="inspector-section"><h3>Reference</h3><label>Catalog or product link<input id="item-link" type="url" maxlength="2000" placeholder="https://…" value="${escape(a.link)}"></label>${href?`<a class="source-link" href="${escape(href)}" target="_blank" rel="noopener noreferrer">Open product reference ↗</a>`:''}<label>Description<textarea id="item-description" maxlength="2000" placeholder="Brand, model, finish, or a quick description…">${escape(a.description)}</textarea></label><p class="small muted">References stay attached to this placeholder. Dimensions are entered manually.</p><button id="remove-item" class="danger">Remove appliance</button><button id="back-to-room" class="outline full">← Room properties</button></div>`;
    ['name','width','depth','height','rotation','x','y','link','description'].forEach(key => bindChange(`item-${key}`, value => {
      const text = ['name','link','description'].includes(key); let next = text ? value.trim() : Number(value);
      if (key === 'name' && !next) throw new Error('Give the appliance a name.');
      if (key === 'link' && next && !safeLink(next)) throw new Error('Use a full http:// or https:// product link.');
      a[key] = next;
    }));
    $('remove-item').onclick = () => commit(() => { r.appliances = r.appliances.filter(i=>i.id!==itemId); itemId = null; });
    $('back-to-room').onclick = () => { itemId = null; render(); };
    return;
  }
  const perimeter = r.points.reduce((s,p,i)=>s+distance(p,r.points[(i+1)%r.points.length]),0);
  $('inspector').innerHTML = `<div><span class="eyebrow">ROOM PROPERTIES</span><h2>A space of your own.</h2><p class="intro">A few measurements.<br>Endless possibilities.</p><label>Room name<input id="room-name" maxlength="100" value="${escape(r.name)}"></label><div class="metrics"><div><span>Floor area</span><strong>${metricArea(r.points)} <small>m²</small></strong></div><div><span>Perimeter</span><strong>${format(perimeter/100,2)} <small>m</small></strong></div></div></div><div class="inspector-section"><h3>Wall measurements</h3><div class="wall-list">${r.points.map((p,i)=>`<button class="wall-row ${i===selectedWall?'active':''}" data-wall="${i}" aria-pressed="${i===selectedWall}"><span><b>${String.fromCharCode(65+i)}</b>Wall ${String.fromCharCode(65+i)}</span><span>${format(distance(p,r.points[(i+1)%r.points.length]),1)} cm</span></button>`).join('')}</div><div style="margin-top:15px">${numeric('wall-length',`Wall ${String.fromCharCode(65+wall)} length`,wallLength,10,20000,.1)}</div><div class="field-row">${numeric('wall-height','Height',r.height,100,1000)}${numeric('wall-thickness','Thickness',r.thickness,5,100)}</div><p class="small muted">Height and thickness apply to every wall in this room. Dimensions follow wall centre lines.</p></div><div class="inspector-section"><h3>Part of the bigger picture</h3><label>Connected to<select id="room-connection">${connectionOptions(r.connectedTo)}</select></label><div class="field-row">${numeric('room-x','Plan position X',r.x,-100000,100000)}${numeric('room-y','Plan position Y',r.y,-100000,100000)}</div><p class="small muted">Connections describe which rooms adjoin. Position rooms together using the plan coordinates.</p>${view==='3d'?`<label>Wall display<select id="cutaway"><option value="yes" ${cutaway?'selected':''}>Cutaway · see inside</option><option value="no" ${!cutaway?'selected':''}>Full wall height</option></select></label>`:''}<button id="add-item-inspector" class="outline full">＋ Add appliance</button><button id="add-room-inspector" class="outline full">＋ Add connected room</button>${project.rooms.length>1?'<button id="remove-room" class="danger">Delete this room</button>':''}</div><div class="help-card"><strong>Made to measure.</strong>${selectedWall!==null?`Wall ${String.fromCharCode(65+wall)} is selected. `:''}Drag its edge in 2D or enter an exact length above. Connected corners move together.</div>`;
  bindChange('room-name', value => { if (!value.trim()) throw new Error('Give the room a name.'); r.name = value.trim(); });
  bindChange('wall-length', value => { r.points = resizeWall(r.points, wall, Number(value)); });
  bindChange('wall-height', value => r.height = Number(value)); bindChange('wall-thickness', value => r.thickness = Number(value));
  bindChange('room-x', value => r.x = Number(value)); bindChange('room-y', value => r.y = Number(value));
  bindChange('room-connection', value => r.connectedTo = value || null);
  $('inspector').querySelectorAll('[data-wall]').forEach(button=>button.onclick=()=>{
    selectedWall=Number(button.dataset.wall);
    cornerSelection=null;
    render();
    if(view==='2d') $('scene').focus({preventScroll:true});
  });
  if ($('cutaway')) $('cutaway').onchange = event => { cutaway=event.target.value==='yes'; render(); };
  $('add-item-inspector').onclick = () => addAppliance('custom'); $('add-room-inspector').onclick = openRoomDialog;
  if ($('remove-room')) $('remove-room').onclick = () => {
    if (!confirm(`Delete “${r.name}” and its appliances? You can undo this.`)) return;
    commit(()=>{ project.rooms = project.rooms.filter(other=>other.id!==r.id); project.rooms.forEach(other=>{ if(other.connectedTo===r.id) other.connectedTo=null; }); roomId=project.rooms[0].id; itemId=null; });
  };
}
function bindChange(id, callback) { $(id).onchange = event => { const el = event.target; if (!el.checkValidity() || el.value === '' && el.type === 'number') { toast('Enter a value within the shown measurement limits.'); render(); return; } commit(()=>callback(el.value)); }; }
function worldPoints(r) { return r.points.map(([x,y])=>[x+r.x,y+r.y]); }
function transformPoint([x,y], z = 0) {
  if(view==='2d') return [x,y];
  const c=Math.cos(cameraAngle),s=Math.sin(cameraAngle),u=x*c-y*s,v=x*s+y*c;
  return [u, v*.48-z*.85];
}
function depth([x,y]) { return x*Math.sin(cameraAngle)+y*Math.cos(cameraAngle); }
function renderScene() {
  const svg=$('scene'), width=svg.clientWidth || 700, height=svg.clientHeight || 600;
  const all=project.rooms.flatMap(r=>worldPoints(r).flatMap(p=>view==='3d'?[transformPoint(p),transformPoint(p,r.height)]:[p]));
  if(drawing) all.push(...draft);
  const b=bounds(all), spanX=Math.max(180,b.maxX-b.minX),spanY=Math.max(180,b.maxY-b.minY);
  const scale=Math.min(Math.max(100,width-170)/spanX,Math.max(120,height-170)/spanY)*zoom;
  const cx=(b.minX+b.maxX)/2,cy=(b.minY+b.maxY)/2;
  // Keep the coordinate mapping steady while editing, avoiding jumps under the pointer.
  if(!drag && !drawing || !map || map.view!==view || map.width!==width || map.height!==height) map={ scale,cx,cy,width,height,view };
  const s=map.scale, ox=width/2-map.cx*s, oy=height/2-map.cy*s;
  const toScreen=(p,z=0)=>{const q=transformPoint(p,z);return [q[0]*s+ox,q[1]*s+oy];};
  const pointsText=(points,z=0)=>points.map(p=>toScreen(p,z).join(',')).join(' ');
  const textAt=(p,text,opts='')=>{const [x,y]=toScreen(p);return `<text x="${x}" y="${y}" ${opts}>${text}</text>`;};
  svg.setAttribute('viewBox',`0 0 ${width} ${height}`); svg.setAttribute('aria-label',view==='2d'?'Interactive 2D room floor plan':'Interactive 3D cutaway room model');
  let content=`<defs><pattern id="dots" width="${Math.max(4,10*s)}" height="${Math.max(4,10*s)}" patternUnits="userSpaceOnUse" x="${ox}" y="${oy}"><circle cx="1" cy="1" r=".65" fill="#cbd5c1"/></pattern><filter id="floor-shadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="7" stdDeviation="8" flood-color="#63734f" flood-opacity=".12"/></filter></defs><rect width="${width}" height="${height}" fill="url(#dots)" opacity="${view==='3d'?.35:.65}"/>`;
  if(view==='2d') {
    const ordered=[...project.rooms.filter(r=>r.id!==roomId),room()];
    for(const r of ordered) {
      const active=r.id===roomId, pts=worldPoints(r), rb=bounds(pts);
      content+=`<polygon class="room-floor" data-room="${escape(r.id)}" points="${pointsText(pts)}" fill="${active?'#e8eddb':'#edf0e6'}" stroke="${active?'#788b62':'#b2bda3'}" stroke-width="${r.thickness*s}" stroke-linejoin="miter" filter="url(#floor-shadow)"/>`;
      content+=`<polygon points="${pointsText(pts)}" fill="none" stroke="${active?'#596f44':'#a6b298'}" stroke-width="1" pointer-events="none"/>`;
      const labelPoint=findInterior(pts), labelY=labelPoint[1]-8/s;
      content+=textAt([labelPoint[0],labelY],escape(r.name),`class="scene-label room-label" text-anchor="middle" fill="${active?'#53663f':'#8b9880'}" font-size="13" font-weight="550"`);
      content+=textAt([labelPoint[0],labelY+20/s],`${metricArea(r.points)} m²`,`class="scene-label" text-anchor="middle" fill="#94a180" font-size="10"`);
      for(const a of r.appliances) {
        const corners=applianceCorners(a).map(([x,y])=>[x+r.x,y+r.y]), fits=fitsAppliance(r.points,a), sel=active&&a.id===itemId;
        content+=`<g class="appliance-shape" data-room="${escape(r.id)}" data-item="${escape(a.id)}"><polygon points="${pointsText(corners)}" fill="${fits?'#d5dfd2':'#efd9c7'}" stroke="${sel?'#315b44':fits?'#93a68d':'#bc8962'}" stroke-width="${sel?2:1.5}"/><path d="M${toScreen(corners[0]).join(',')} L${toScreen(corners[1]).join(',')}" stroke="#6d8065" stroke-width="4"/><text x="${toScreen([a.x+r.x,a.y+r.y])[0]}" y="${toScreen([a.x+r.x,a.y+r.y])[1]}" text-anchor="middle" dominant-baseline="middle" fill="#617559" font-size="${Math.max(7,Math.min(11,a.width*s/8))}" class="scene-label">${escape(a.name.slice(0,22))}</text></g>`;
      }
      if(active&&!drawing) {
        pts.forEach((p,i)=>{
          const q=pts[(i+1)%pts.length], isSelected=i===selectedWall&&!itemId&&activeCorner()===null;
          content+=`<line class="wall-hit" data-wall="${i}" x1="${toScreen(p)[0]}" y1="${toScreen(p)[1]}" x2="${toScreen(q)[0]}" y2="${toScreen(q)[1]}" stroke="transparent" stroke-width="${Math.max(12,r.thickness*s+4)}"/>`;
          if(isSelected)content+=`<line x1="${toScreen(p)[0]}" y1="${toScreen(p)[1]}" x2="${toScreen(q)[0]}" y2="${toScreen(q)[1]}" stroke="#d6b979" stroke-width="3" pointer-events="none"/>`;
          const dx=q[0]-p[0],dy=q[1]-p[1],len=distance(p,q),signed=r.points.reduce((sum,v,j)=>{const w=r.points[(j+1)%r.points.length];return sum+v[0]*w[1]-w[0]*v[1];},0),sign=signed>=0?1:-1;
          const nx=dy/len*sign,ny=-dx/len*sign,offset=r.thickness/2+22/s;
          const mid=[(p[0]+q[0])/2+nx*offset,(p[1]+q[1])/2+ny*offset],screen=toScreen(mid),label=`${String.fromCharCode(65+i)} · ${format(len,1)} cm`,labelWidth=label.length*5.6+16;
          content+=`<g class="wall-label" data-wall="${i}"><rect x="${screen[0]-labelWidth/2}" y="${screen[1]-10}" width="${labelWidth}" height="20" rx="4" fill="${isSelected?'#f3ebda':'#f4f6ef'}"/><text x="${screen[0]}" y="${screen[1]+3.5}" text-anchor="middle" fill="${isSelected?'#9a7b3e':'#889578'}" font-size="10" class="scene-label">${label}</text></g>`;
        });
        pts.forEach((p,i)=>{
          const [x,y]=toScreen(p), selected=i===activeCorner();
          content+=`<g class="corner" data-corner="${i}"><title>Corner ${i+1}</title><circle cx="${x}" cy="${y}" r="12" fill="transparent"/><circle cx="${x}" cy="${y}" r="${selected?7:5}" fill="${selected?'#355e48':'#fff'}" stroke="${selected?'#fff':'#63814e'}" stroke-width="2"/></g>`;
        });
      }
      // Show logical room links without pretending to have openings or shared-wall geometry.
      if(r.connectedTo) {
        const other=project.rooms.find(other=>other.id===r.connectedTo),otherLabel=findInterior(worldPoints(other)),here=findInterior(pts);
        content+=`<line x1="${toScreen(here)[0]}" y1="${toScreen(here)[1]}" x2="${toScreen(otherLabel)[0]}" y2="${toScreen(otherLabel)[1]}" stroke="#79956e" stroke-width="1" stroke-dasharray="4 5" opacity=".35" pointer-events="none"/>`;
      }
    }
  } else {
    const faces=[];
    for(const r of project.rooms) {
      const pts=worldPoints(r), active=r.id===roomId;
      content+=`<polygon data-room="${escape(r.id)}" class="room-floor" points="${pointsText(pts)}" fill="${active?'#e1e9d3':'#e9eddf'}" stroke="#9caf87" stroke-width="1" filter="url(#floor-shadow)"/>`;
      const winding=r.points.reduce((sum,p,i)=>{const q=r.points[(i+1)%r.points.length];return sum+p[0]*q[1]-q[0]*p[1];},0)>=0?1:-1;
      pts.forEach((p,i)=>{
        const q=pts[(i+1)%pts.length],len=distance(p,q),nx=(q[1]-p[1])/len*winding,ny=-(q[0]-p[0])/len*winding;
        const front=(nx*Math.sin(cameraAngle)+ny*Math.cos(cameraAngle))>0;
        const h=cutaway&&front?Math.min(20,r.height):r.height;
        const corners=[[p[0]-nx*r.thickness/2,p[1]-ny*r.thickness/2],[q[0]-nx*r.thickness/2,q[1]-ny*r.thickness/2],[q[0]+nx*r.thickness/2,q[1]+ny*r.thickness/2],[p[0]+nx*r.thickness/2,p[1]+ny*r.thickness/2]];
        addBoxFaces(faces,corners,h,{room:r.id,wall:i},active?'wall':'inactive',pointsText,toScreen);
      });
      for(const a of r.appliances) {
        const corners=applianceCorners(a).map(([x,y])=>[x+r.x,y+r.y]);
        addBoxFaces(faces,corners,a.height,{room:r.id,item:a.id},a.id===itemId?'selected':fitsAppliance(r.points,a)?'appliance':'warning',pointsText,toScreen);
      }
    }
    faces.sort((a,b)=>a.order-b.order).forEach(face=>content+=face.markup);
  }
  if(drawing) {
    content+=`<polyline points="${draft.map(p=>toScreen(p).join(',')).join(' ')}" fill="${draft.length>2?'#dce8cb80':'none'}" stroke="#75935f" stroke-width="2" stroke-dasharray="6 4" pointer-events="none"/>`;
    draft.forEach((p,i)=>{const [x,y]=toScreen(p);content+=`<circle cx="${x}" cy="${y}" r="${i===0?7:4}" fill="${i===0?'#456e3c':'#a2b98a'}" stroke="#fff" stroke-width="2" pointer-events="none"/>`;});
  }
  svg.innerHTML=content; $('zoom-level').textContent=`${Math.round(zoom*100)}%`;
}
function addBoxFaces(faces,corners,h,data,kind,pointsText,toScreen) {
  const attr=Object.entries(data).map(([key,value])=>`data-${key}="${escape(value)}"`).join(' ');
  const palette={wall:['#d9e2cb','#c5d1b6','#edf1e3'],inactive:['#e1e6d8','#d1d9c5','#f0f3e9'],appliance:['#b5c7b9','#9fb4a4','#d4e0d5'],selected:['#89a38e','#6d8e76','#b3cbb5'],warning:['#d7b798','#c79e7c','#eddbc5']}[kind];
  corners.forEach((p,i)=>{
    const q=corners[(i+1)%corners.length],out=[q[1]-p[1],-(q[0]-p[0])];
    // Footprints are clockwise in screen-space coordinates. Only camera-facing faces are visible.
    if(out[0]*Math.sin(cameraAngle)+out[1]*Math.cos(cameraAngle)<0) return;
    const points=[toScreen(p),toScreen(q),toScreen(q,h),toScreen(p,h)].map(p=>p.join(',')).join(' ');
    faces.push({order:(depth(p)+depth(q))/2,markup:`<polygon ${attr} points="${points}" fill="${i%2?palette[0]:palette[1]}" stroke="#849775" stroke-width=".65"/>`});
  });
  const order=corners.reduce((s,p)=>s+depth(p),0)/4;
  faces.push({order:order+.01,markup:`<polygon ${attr} points="${pointsText(corners,h)}" fill="${palette[2]}" stroke="#869a78" stroke-width=".75"/>`});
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
const snap = n => snapStep ? Math.round(n / snapStep) * snapStep : n;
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
  const target=event.target.closest('[data-room],[data-item],[data-wall],[data-corner]');
  if(target?.dataset.room&&target.dataset.room!==roomId){roomId=target.dataset.room;itemId=null;selectedWall=0;}
  if(target?.dataset.item){itemId=target.dataset.item;}
  else if(target?.dataset.wall!==undefined){selectedWall=Number(target.dataset.wall);itemId=null;}
  else if(target?.dataset.corner!==undefined)itemId=null;
  else if(target?.dataset.room)itemId=null;
  cornerSelection = target?.dataset.corner === undefined ? null : {roomId,index:Number(target.dataset.corner)};
  const start=screenToWorld(event),r=room();
  let type=view==='3d'?(target?'select':'orbit'):target?.dataset.item?'item':target?.dataset.corner!==undefined?'corner':target?.dataset.wall!==undefined?'wall':'select';
  if(event.target.closest('.wall-label'))type='select';
  if(type!=='select') {
    drag={type,start,clientX:event.clientX,room:r.id,wall:selectedWall,corner:Number(target?.dataset.corner),before:clone(project),points:clone(r.points),appliance:item()?clone(item()):null,angle:cameraAngle,moved:false};
    $('scene').setPointerCapture(event.pointerId);
  }
  render();
});
$('scene').addEventListener('pointermove',event=>{
  if(!drag)return;
  const now=screenToWorld(event),dx=now[0]-drag.start[0],dy=now[1]-drag.start[1],r=room();
  if(Math.abs(event.clientX-drag.clientX)>2||Math.abs(dx)+Math.abs(dy)>2)drag.moved=true;
  if(drag.type==='orbit'){cameraAngle=drag.angle+(event.clientX-drag.clientX)*.008;renderScene();return;}
  if(drag.type==='item'){const a=item();a.x=snap(drag.appliance.x+dx);a.y=snap(drag.appliance.y+dy);}
  if(drag.type==='corner' || drag.type==='wall') {
    const isCorner=drag.type==='corner';
    const [mx,my]=lockAxis(dx,dy,isCorner && event.shiftKey);
    const next=moveOutline(drag.points,isCorner?drag.corner:drag.wall,mx,my,isCorner,snap);
    if(next)r.points=next;
  }
  renderScene();
});
function finishDrag(cancel = false) {
  if(!drag)return;const previous=drag;drag=null;
  if(previous.type!=='orbit'){
    if(cancel)project=previous.before;
    else if(JSON.stringify(previous.before)!==JSON.stringify(project)){remember(previous.before);save();}
  }
  render();
}
$('scene').addEventListener('pointerup',()=>finishDrag());
$('scene').addEventListener('pointercancel',()=>finishDrag(true));
$('scene').addEventListener('lostpointercapture',()=>finishDrag());
function startDrawing() { view='2d';drawing=true;draft=[];itemId=null;cornerSelection=null;map=null;render(); }
function finishDrawing() {
  if(!validPolygon(draft)){toast('Draw at least 3 corners without crossing walls. Walls must be at least 10 cm long.');return;}
  const b=bounds(draft),points=draft.map(([x,y])=>[x-b.minX,y-b.minY]);
  commit(()=>{const r=makeRoom(`Room ${project.rooms.length+1}`);r.points=points;r.x=b.minX;r.y=b.minY;project.rooms.push(r);roomId=r.id;selectedWall=0;drawing=false;draft=[];});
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
  commit(()=>{const r=makeRoom(name,shape,connection);placeBeside(r,project.rooms.find(other=>other.id===connection)||room());project.rooms.push(r);roomId=r.id;itemId=null;selectedWall=0;zoom=1;map=null;});
  $('room-dialog').close();
};
function addAppliance(kind) {
  const catalog={fridge:['Fridge',60,65,185],oven:['Oven',60,60,60],washer:['Washing machine',60,60,85],custom:['Custom appliance',60,60,85]};
  const [name,width,depth,height]=catalog[kind],r=room(),b=bounds(r.points);
  const a={id:uid(),name,width,depth,height,x:(b.minX+b.maxX)/2,y:(b.minY+b.maxY)/2,rotation:0,link:'',description:''};
  if(!fitsAppliance(r.points,a)){
    let found=false;
    const stepX=Math.max(10,(b.maxX-b.minX)/40),stepY=Math.max(10,(b.maxY-b.minY)/40);
    for(let y=b.minY+depth/2+1;y<=b.maxY-depth/2&&!found;y+=stepY)for(let x=b.minX+width/2+1;x<=b.maxX-width/2;x+=stepX){a.x=x;a.y=y;if(fitsAppliance(r.points,a)){found=true;break;}}
    if(!found){const p=findInterior(r.points);a.x=p[0];a.y=p[1];}
  }
  commit(()=>{r.appliances.push(a);itemId=a.id;});
  toast('Placeholder added. Enter dimensions and attach a product link or description.');
}
['add-room','add-room-secondary'].forEach(id=>$(id).onclick=openRoomDialog);
$('close-dialog').onclick=()=>$('room-dialog').close();
$('room-list').onclick=event=>{const button=event.target.closest('[data-room]');if(button)selectRoom(button.dataset.room);};
$('appliance-list').onclick=event=>{const button=event.target.closest('[data-item]');if(button){itemId=button.dataset.item;render();}};
document.querySelectorAll('[data-catalog]').forEach(button=>button.onclick=()=>addAppliance(button.dataset.catalog));
$('project-name').onchange=event=>{const name=event.target.value.trim();if(!name){render();return;}commit(()=>project.name=name);};
$('draw-tool').onclick=startDrawing;$('finish-draw').onclick=finishDrawing;
function cancelDrawing(){drawing=false;draft=[];map=null;render();}
$('cancel-draw').onclick=cancelDrawing;$('select-tool').onclick=cancelDrawing;
$('view-2d').onclick=()=>{view='2d';map=null;render();};$('view-3d').onclick=()=>{view='3d';drawing=false;draft=[];map=null;render();};
$('undo').onclick=()=>undo();$('redo').onclick=()=>undo(true);
function changeZoom(factor){zoom=Math.max(.25,Math.min(4,zoom*factor));map=null;renderScene();}
$('zoom-in').onclick=()=>changeZoom(1.2);$('zoom-out').onclick=()=>changeZoom(1/1.2);$('fit').onclick=()=>{zoom=1;map=null;renderScene();};
$('orbit-left').onclick=()=>{cameraAngle-=Math.PI/8;map=null;renderScene();};$('orbit-right').onclick=()=>{cameraAngle+=Math.PI/8;map=null;renderScene();};
$('export').onclick=()=>{
  const blob=new Blob([JSON.stringify(project,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=`${project.name.replace(/[^a-z0-9_-]/gi,'-')||'roomform'}.json`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Project exported. Import this file to restore your plan.');
};
$('import').onclick=()=>$('import-file').click();
$('import-file').onchange=async event=>{
  const file=event.target.files[0];if(!file)return;
  try{
    if(file.size>2*1024*1024)throw new Error('Choose a project smaller than 2 MB.');
    const loaded=validateProject(JSON.parse(await file.text()));
    if(!confirm('Replace the current plan with this file? You can undo this.'))return;
    storageAvailable=true;commit(()=>{project=loaded;roomId=project.rooms[0].id;itemId=null;selectedWall=0;drawing=false;draft=[];zoom=1;map=null;});toast('Project imported.');
  }catch(error){toast(error instanceof SyntaxError?'That file is not valid JSON.':error.message);}finally{event.target.value='';}
};
document.addEventListener('keydown',event=>{
  const typing=['INPUT','TEXTAREA','SELECT'].includes(event.target.tagName);
  if(event.key==='Escape'){if(drag)finishDrag(true);else if(drawing)cancelDrawing();else{itemId=null;render();}}
  if(typing||$('room-dialog').open)return;
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'){event.preventDefault();undo(event.shiftKey);}
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='y'){event.preventDefault();undo(true);}
  if(drawing&&event.key==='Enter')finishDrawing();
  if(drawing&&event.key==='Backspace'){event.preventDefault();draft.pop();renderScene();}
});
$('scene').addEventListener('keydown', event => {
  if(view!=='2d' || drawing || drag || itemId || event.ctrlKey || event.metaKey || event.altKey) return;
  const directions = new Map([['ArrowLeft',[-1,0]],['ArrowRight',[1,0]],['ArrowUp',[0,-1]],['ArrowDown',[0,1]]]);
  const direction = directions.get(event.key);
  if (!direction) return;
  event.preventDefault();
  const step = event.shiftKey ? 1 : snapStep || 1;
  const r = room(), corner = activeCorner();
  const next = moveOutline(r.points,corner ?? selectedWall,direction[0]*step,direction[1]*step,corner!==null);
  if (!next) { toast('That move would make the room cross itself or collapse.'); return; }
  if (next.every((point,i)=>distance(point,r.points[i])<1e-8)) return;
  commit(()=>{ r.points=next; });
});
new ResizeObserver(()=>{map=null;renderScene();}).observe($('canvas-area'));
render();if(loadError)toast(loadError);
