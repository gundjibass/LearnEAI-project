import { test } from 'node:test';
import assert from 'node:assert/strict';
import { presets, area, distance, validPolygon, resizeWall, fitsAppliance, interiorsOverlap, snapRoomToWalls, validateProject, householdPresets, usesWallSnap } from './geometry.js';

test('preset floor areas and minimum default segment lengths', () => {
  assert.equal(area(presets.square), 10000);
  assert.equal(area(presets.lshape), 30000);
  for (const points of Object.values(presets)) {
    assert.ok(validPolygon(points));
    assert.ok(points.every((p,i)=>distance(p,points[(i+1)%points.length])>=100));
  }
});

test('wall alignment survives JSON and preserves the default for older saved objects', () => {
  const legacy = { id: 'old', name: 'Old appliance', width: 60, depth: 60, height: 85, x: 50, y: 50, rotation: 0, description: '', link: '' };
  const project = { version: 1, name: 'Compatibility', rooms: [{ id: 'room', name: 'Room', points: presets.square, x: 0, y: 0, height: 250, thickness: 15, connectedTo: null, appliances: [
    legacy,
    ...Object.entries(householdPresets).map(([id, preset]) => ({ ...legacy, ...preset, id })),
  ] }] };
  const restored = validateProject(JSON.parse(JSON.stringify(project)));
  const objects = restored.rooms[0].appliances;
  assert.equal(usesWallSnap(objects[0]), true);
  assert.equal(usesWallSnap(objects.find(a => a.id === 'table')), false);
  assert.equal(usesWallSnap(objects.find(a => a.id === 'chair')), false);
  assert.equal(usesWallSnap(objects.find(a => a.id === 'dishwasher')), true);
  objects[1].wallSnap = 'false';
  assert.throws(() => validateProject(restored), /alignment setting/);
});
test('resizing any side of a square preserves a closed orthogonal rectangle', () => {
  for (let i=0;i<4;i++) {
    const points=resizeWall(presets.square,i,450);
    assert.equal(distance(points[i],points[(i+1)%4]),450);
    assert.equal(area(points),45000);
    assert.ok(validPolygon(points));
    assert.ok(points.every((p,j)=>p[0]===points[(j+1)%4][0]||p[1]===points[(j+1)%4][1]));
  }
  assert.deepEqual(presets.square, [[0,0],[100,0],[100,100],[0,100]]);
});
test('L-shaped resize rejects a collapsed or crossed outline', () => {
  assert.throws(()=>resizeWall(presets.lshape,0,100));
  const larger=resizeWall(presets.lshape,0,300);
  assert.ok(validPolygon(larger));
  assert.equal(distance(larger[0],larger[1]),300);
});
test('custom polygons reject crossing, touching, nonfinite and undersized edges', () => {
  assert.equal(validPolygon([[0,0],[100,100],[0,100],[100,0]]),false);
  assert.equal(validPolygon([[0,0],[100,0],[100,100],[50,0],[0,100]]),false);
  assert.equal(validPolygon([[0,0],[Infinity,0],[100,100],[0,100]]),false);
  assert.equal(validPolygon([[0,0],[5,0],[100,100],[0,100]]),false);
  assert.equal(validPolygon([[0,0],[150,25],[175,100],[0,140]]),true);
});
test('appliance footprint considers rotation and concave room notches', () => {
  const item={x:50,y:50,width:60,depth:65,rotation:0};
  assert.equal(fitsAppliance(presets.square,item),true);
  assert.equal(fitsAppliance(presets.square,{...item,x:85}),false);
  assert.equal(fitsAppliance(presets.square,{...item,width:95,rotation:45}),false);
  assert.equal(fitsAppliance(presets.lshape,{...item,x:150,y:150}),false);
  const narrowNotch=[[0,0],[200,0],[200,200],[110,200],[110,80],[90,80],[90,200],[0,200]];
  assert.equal(fitsAppliance(narrowNotch,{x:100,y:100,width:160,depth:60,rotation:0}),false);
});
test('project import validation rejects broken references and malicious or malformed values', () => {
  const project={version:1,name:'Test',rooms:[{id:'one',name:'Room',points:presets.square,x:0,y:0,height:250,thickness:15,connectedTo:null,appliances:[]}]};
  assert.equal(validateProject(project),project);
  const invalid=structuredClone(project);invalid.rooms[0].connectedTo='missing';
  assert.throws(()=>validateProject(invalid));
  const duplicate=structuredClone(project);duplicate.rooms.push(structuredClone(project.rooms[0]));
  assert.throws(()=>validateProject(duplicate));
  const malformed=structuredClone(project);malformed.rooms[0].height=-5;
  assert.throws(()=>validateProject(malformed));
});

test('room snapping aligns exterior faces of different thicknesses along a partial wall', () => {
  const fixed = { id: 'fixed', points: [[0, 0], [150, 0], [150, 260], [0, 260]], x: 12, y: -30, thickness: 25 };
  const moving = { id: 'moving', points: [...presets.square].reverse(), x: 240, y: 0, thickness: 10 };
  const position = { x: 185, y: 57 };
  assert.deepEqual(snapRoomToWalls(moving, [fixed], position, { x: 190, y: 60 }, 10), {
    x: 179.5, y: 60, contact: [[174.5, 60], [174.5, 160]],
  });
  assert.equal(snapRoomToWalls(moving, [fixed], position, position, 5), null);
  assert.equal(snapRoomToWalls(moving, [fixed], { x: 185, y: 230 }, { x: 190, y: 230 }, 10), null);
});

test('room snapping chooses the nearest opposing wall, including horizontal walls', () => {
  const moving = { id: 'moving', points: presets.square, x: 0, y: 200, thickness: 10 };
  const above = { ...moving, id: 'above', y: 0 };
  const right = { ...moving, id: 'right', x: 114, y: 100 };
  const position = { x: 2, y: 109 };
  assert.deepEqual(snapRoomToWalls(moving, [right, above], position, { x: 0, y: 110 }, 10), {
    x: 0, y: 110, contact: [[0, 105], [100, 105]],
  });
});

test('room overlap detects shared interior without treating wall or corner contact as overlap', () => {
  const squareAt = (x, y) => presets.square.map(([px, py]) => [px + x, py + y]);
  assert.equal(interiorsOverlap(presets.square, squareAt(100, 0)), false);
  assert.equal(interiorsOverlap(presets.square, squareAt(100, 100)), false);
  assert.equal(interiorsOverlap(presets.square, squareAt(99.5, 0)), true);
  assert.equal(interiorsOverlap(presets.square, squareAt(0, 0)), true);
  assert.equal(interiorsOverlap(presets.square, [[20, 20], [80, 20], [40, 60]]), true);
  assert.equal(interiorsOverlap([[0, 0], [100, 0], [0, 100]], [[100, 0], [100, 100], [0, 100]]), false);
  assert.equal(interiorsOverlap(presets.square, [[-25, 135], [-25, 95], [50, 130]]), false);
});

test('overlap respects a concave notch and catches a crossing through it', () => {
  const square = [[100, 100], [200, 100], [200, 200], [100, 200]];
  assert.equal(interiorsOverlap(presets.lshape, square), false);
  assert.equal(interiorsOverlap(presets.lshape, square.map(([x, y]) => [x - 5, y])), true);
  const across = [[110, 110], [210, 20], [220, 110]];
  assert.equal(interiorsOverlap(presets.lshape, across), true);
});
