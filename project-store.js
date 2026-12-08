import { validateProject } from './geometry.js';

const projectPrefix = 'roomform.library.v1.project.';
const activeKey = 'roomform.library.v1.active';
const legacyKey = 'roomform.project.v1';
const lockName = 'roomform.local-projects';

function validSnapshot(snapshot) {
  try {
    validateProject(snapshot.plan);
    return snapshot;
  } catch {
    return null;
  }
}

export class LocalProjects {
  constructor(storage, locks) {
    this.storage = storage;
    this.locks = locks;
  }

  write(action) {
    if (!this.locks) return Promise.reject(new Error('Local saving is unavailable in this browser. Export your plan to keep a copy.'));
    return this.locks.request(lockName, action);
  }

  read(id) {
    const raw = this.storage.getItem(projectPrefix + id);
    if (raw === null) throw new Error('This local project could not be found.');
    const record = JSON.parse(raw);
    if (record.version !== 1 || typeof record.revision !== 'string') throw new Error('This local project has an unsupported format.');
    return { id, revision: record.revision, latest: validSnapshot(record.latest), backup: validSnapshot(record.backup) };
  }

  list() {
    const ids = [];
    for (let i = 0; i < this.storage.length; i++) {
      const key = this.storage.key(i);
      if (key?.startsWith(projectPrefix)) ids.push(key.slice(projectPrefix.length));
    }
    return ids.map(id => {
      try { return this.read(id); }
      catch { return { id, latest: null, backup: null }; }
    }).sort((a, b) => (b.latest?.savedAt ?? b.backup?.savedAt ?? '').localeCompare(a.latest?.savedAt ?? a.backup?.savedAt ?? ''));
  }

  put(id, plan, backup = null) {
    validateProject(plan);
    const record = {
      version: 1,
      revision: crypto.randomUUID(),
      latest: { plan, savedAt: new Date().toISOString() },
      backup,
    };
    // One replacement publishes both the plan and its previous successful save.
    this.storage.setItem(projectPrefix + id, JSON.stringify(record));
    return { id, revision: record.revision, latest: record.latest, backup };
  }

  async initialize(defaultPlan) {
    return this.write(() => {
      const entries = this.list();
      if (!entries.length) {
        const legacy = this.storage.getItem(legacyKey);
        const plan = legacy === null ? defaultPlan : validateProject(JSON.parse(legacy));
        const record = this.put(crypto.randomUUID(), plan);
        this.setActive(record.id);
        return record;
      }
      const active = this.storage.getItem(activeKey);
      const record = entries.find(entry => entry.id === active && (entry.latest || entry.backup)) ??
        entries.find(entry => entry.latest || entry.backup);
      if (!record) throw new Error('The local projects could not be loaded. Import a JSON backup or create a new project.');
      this.setActive(record.id);
      return record;
    });
  }

  setActive(id) {
    // Failure to remember the last open project must not invalidate a saved plan.
    try { this.storage.setItem(activeKey, id); } catch {}
  }

  create(plan) {
    const snapshot = structuredClone(validateProject(plan));
    return this.write(() => this.put(crypto.randomUUID(), snapshot));
  }

  save(id, plan, expectedRevision) {
    const snapshot = structuredClone(validateProject(plan));
    return this.write(() => {
      const current = this.read(id);
      if (current.revision !== expectedRevision) throw new Error('This project changed in another tab. Use Projects → Save current as new to keep your edits.');
      return this.put(id, snapshot, current.latest ?? current.backup);
    });
  }

  restore(id, expectedRevision) {
    return this.write(() => {
      const current = this.read(id);
      if (current.revision !== expectedRevision) throw new Error('This project changed. Reopen Projects to see its latest saves.');
      if (!current.backup) throw new Error('This project has no previous save to restore.');
      return this.put(id, current.backup.plan, current.latest ?? current.backup);
    });
  }
}
