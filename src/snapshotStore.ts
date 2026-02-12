export const STORE_KEY = 'branchMemo.repoSnapshots.v1';

export interface BranchSnapshot {
  files: string[];
  updatedAt: number;
  version: 1;
}

export interface RepoSnapshots {
  lastSeenBranch: string;
  snapshots: Record<string, BranchSnapshot>;
}

export type StoreData = Record<string, RepoSnapshots>;

export interface MementoLike {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): Promise<void> | PromiseLike<void>;
}

export function createRepoSnapshots(lastSeenBranch: string): RepoSnapshots {
  return {
    lastSeenBranch,
    snapshots: {}
  };
}

export function sanitizeBranchSnapshot(value: unknown): BranchSnapshot | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }

  const candidate = value as Partial<BranchSnapshot>;
  if (candidate.version !== 1) {
    return undefined;
  }

  if (!Array.isArray(candidate.files) || !candidate.files.every((f) => typeof f === 'string')) {
    return undefined;
  }

  if (typeof candidate.updatedAt !== 'number' || !Number.isFinite(candidate.updatedAt)) {
    return undefined;
  }

  return {
    files: [...candidate.files],
    updatedAt: candidate.updatedAt,
    version: 1
  };
}

export function sanitizeRepoSnapshots(value: unknown): RepoSnapshots | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }

  const candidate = value as Partial<RepoSnapshots>;
  if (typeof candidate.lastSeenBranch !== 'string') {
    return undefined;
  }

  if (!candidate.snapshots || typeof candidate.snapshots !== 'object') {
    return undefined;
  }

  const snapshots: Record<string, BranchSnapshot> = {};
  for (const [branchId, rawSnapshot] of Object.entries(candidate.snapshots)) {
    const snapshot = sanitizeBranchSnapshot(rawSnapshot);
    if (!snapshot) {
      continue;
    }

    snapshots[branchId] = snapshot;
  }

  return {
    lastSeenBranch: candidate.lastSeenBranch,
    snapshots
  };
}

export function sanitizeStoreData(value: unknown): StoreData {
  if (!value || typeof value !== 'object') {
    return {};
  }

  const candidate = value as Record<string, unknown>;
  const sanitized: StoreData = {};

  for (const [repoKey, rawRepo] of Object.entries(candidate)) {
    const repo = sanitizeRepoSnapshots(rawRepo);
    if (!repo) {
      continue;
    }

    sanitized[repoKey] = repo;
  }

  return sanitized;
}

export class SnapshotStore {
  constructor(private readonly memento: MementoLike, private readonly key = STORE_KEY) {}

  getAll(): StoreData {
    const raw = this.memento.get<unknown>(this.key);
    return sanitizeStoreData(raw);
  }

  getRepo(repoKey: string): RepoSnapshots | undefined {
    return this.getAll()[repoKey];
  }

  async setRepo(repoKey: string, repoSnapshots: RepoSnapshots): Promise<void> {
    const all = this.getAll();
    all[repoKey] = sanitizeRepoSnapshots(repoSnapshots) ?? createRepoSnapshots('unknown');
    await this.memento.update(this.key, all);
  }

  async updateRepo(
    repoKey: string,
    updater: (current: RepoSnapshots | undefined) => RepoSnapshots
  ): Promise<void> {
    const all = this.getAll();
    const next = updater(all[repoKey]);
    all[repoKey] = sanitizeRepoSnapshots(next) ?? createRepoSnapshots('unknown');
    await this.memento.update(this.key, all);
  }

  async clear(): Promise<void> {
    await this.memento.update(this.key, {});
  }
}
