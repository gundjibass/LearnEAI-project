import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LocalProjects } from './project-store.js';
import { presets } from './geometry.js';

class MemoryStorage {
  entries = new Map();
  full = false;
  get length() { return this.entries.size; }
  key(index) { return [...this.entries.keys()][index] ?? null; }
  getItem(key) { return this.entries.get(key) ?? null; }
  setItem(key, value) {
    if (this.full) throw new Error('Storage is full.');
    this.entries.set(key, value);
  }
}

function setup() {
  const storage = new MemoryStorage();
  let pending = Promise.resolve();
  const locks = { request: (_, action) => {
    const result = pending.then(action);
    pending = result.catch(() => {});
    return result;
  } };
  return { storage, store: new LocalProjects(storage, locks), locks };
}
const plan = (name = 'Kitchen') => ({
  version: 1, name,
  rooms: [{ id: 'room', name: 'Room', points: structuredClone(presets.square), x: 0, y: 0, height: 250, thickness: 15, connectedTo: null, appliances: [] }],
});
const recordKey = id => 'roomform.library.v1.project.' + id;

test('first launch migrates the old plan once and remembers the last opened project', async () => {
  const { storage, store } = setup();
  const legacy = JSON.stringify(plan('Existing home'));
  storage.setItem('roomform.project.v1', legacy);
  const [first, second] = await Promise.all([store.initialize(plan()), store.initialize(plan())]);
  assert.equal(first.id, second.id);
  assert.equal(store.list().length, 1);
  assert.deepEqual(first.latest.plan, JSON.parse(legacy));
  assert.equal(storage.getItem('roomform.project.v1'), legacy);
  const another = await store.create(plan('Another home'));
  store.setActive(another.id);
  assert.equal((await store.initialize(plan())).id, another.id);
});

test('independent named projects retain separate edits and recoverable previous saves', async () => {
  const { store } = setup();
  const first = await store.create(plan());
  const second = await store.create(plan('Laundry'));
  const revised = plan('Renamed kitchen');
  revised.rooms[0].x = 50;
  const saved = await store.save(first.id, revised, first.revision);
  assert.equal(store.read(second.id).latest.plan.name, 'Laundry');
  assert.equal(saved.backup.plan.name, 'Kitchen');
  const restored = await store.restore(first.id, saved.revision);
  assert.deepEqual(restored.latest.plan, plan());
  assert.deepEqual(restored.backup.plan, revised);
  const undone = await store.restore(first.id, restored.revision);
  assert.deepEqual(undone.latest.plan, revised);
});

test('concurrent tabs cannot overwrite an unseen revision', async () => {
  const { store, storage, locks } = setup();
  const otherTab = new LocalProjects(storage, locks);
  const initial = await store.create(plan());
  const results = await Promise.allSettled([
    store.save(initial.id, plan('First edit'), initial.revision),
    otherTab.save(initial.id, plan('Other tab edit'), initial.revision),
  ]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.match(results.find(result => result.status === 'rejected').reason.message, /another tab/);
  assert.equal(store.read(initial.id).backup.plan.name, 'Kitchen');
});

test('a failed write leaves the current plan, revision, and backup intact for retry', async () => {
  const { store, storage } = setup();
  const first = await store.create(plan());
  const before = storage.getItem(recordKey(first.id));
  storage.full = true;
  await assert.rejects(store.save(first.id, plan('Next'), first.revision), /full/);
  assert.equal(storage.getItem(recordKey(first.id)), before);
  storage.full = false;
  const saved = await store.save(first.id, plan('Next'), first.revision);
  assert.equal(saved.latest.plan.name, 'Next');
  assert.equal(saved.backup.plan.name, 'Kitchen');
});

test('a damaged latest plan can recover its valid previous save', async () => {
  const { store, storage } = setup();
  const first = await store.create(plan());
  const second = await store.save(first.id, plan('Second'), first.revision);
  const damaged = JSON.parse(storage.getItem(recordKey(first.id)));
  damaged.latest.plan.rooms = [];
  storage.setItem(recordKey(first.id), JSON.stringify(damaged));
  assert.equal(store.read(first.id).latest, null);
  assert.equal((await store.initialize(plan())).backup.plan.name, 'Kitchen');
  const recovered = await store.restore(first.id, second.revision);
  assert.equal(recovered.latest.plan.name, 'Kitchen');
});

test('corrupt legacy data is retained and a new project can still be created', async () => {
  const { store, storage } = setup();
  storage.setItem('roomform.project.v1', '{broken');
  await assert.rejects(store.initialize(plan()));
  assert.equal(storage.getItem('roomform.project.v1'), '{broken');
  const fresh = await store.create(plan('Fresh plan'));
  assert.equal(store.read(fresh.id).latest.plan.name, 'Fresh plan');
});

test('unreadable library entries remain visible and restoring requires the current revision', async () => {
  const { store, storage } = setup();
  storage.setItem(recordKey('broken'), 'unreadable');
  const first = await store.create(plan());
  assert.equal(store.list().length, 2);
  await assert.rejects(store.restore(first.id, first.revision), /no previous save/);
  const latest = await store.save(first.id, plan('Latest'), first.revision);
  await assert.rejects(store.restore(first.id, first.revision), /changed/);
  assert.equal(store.read(first.id).revision, latest.revision);
});
