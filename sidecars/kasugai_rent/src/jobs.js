import { randomUUID } from 'node:crypto';

export class JobStore {
  constructor() {
    this.jobs = new Map();
  }

  create(type, input) {
    const now = new Date().toISOString();
    const job = {
      id: randomUUID(),
      type,
      status: 'queued',
      progress: 0,
      input,
      result: null,
      error: null,
      createdAt: now,
      updatedAt: now
    };
    this.jobs.set(job.id, job);
    return job;
  }

  update(id, patch) {
    const job = this.jobs.get(id);
    if (!job) return null;
    Object.assign(job, patch, { updatedAt: new Date().toISOString() });
    return job;
  }

  get(id) {
    return this.jobs.get(id) || null;
  }

  list() {
    return [...this.jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}
