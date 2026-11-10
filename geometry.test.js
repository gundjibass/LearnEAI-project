import { test } from 'node:test';
import assert from 'node:assert/strict';
import { presets, area, distance, validPolygon, resizeWall, fitsAppliance, validateProject } from './geometry.js';

test('preset floor areas and minimum default segment lengths', () => {
  assert.equal(area(presets.square), 10000);
  assert.equal(area(presets.lshape), 30000);
  for (const points of Object.values(presets)) {
    assert.ok(validPolygon(points));
    assert.ok(points.every((p,i)=>distance(p,points[(i+1)%points.length])>=100));
  }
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
