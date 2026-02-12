import { strict as assert } from 'node:assert';
import { describe, it } from 'mocha';
import {
  SnapshotStore,
  sanitizeStoreData,
  type MementoLike,
  type StoreData
} from '../snapshotStore';

class FakeMemento implements MementoLike {
  private readonly data = new Map<string, unknown>();

  get<T>(key: string): T | undefined {
    return this.data.get(key) as T | undefined;
  }

  async update(key: string, value: unknown): Promise<void> {
    this.data.set(key, value);
  }
}

describe('snapshotStore', () => {
  it('sanitizes out snapshots with unsupported schema version', () => {
    const raw: Record<string, unknown> = {
      '/repo': {
        lastSeenBranch: 'branch:main',
        snapshots: {
          'branch:main': {
            files: ['file:///repo/a.ts'],
            updatedAt: 100,
            version: 2
          },
          'branch:dev': {
            files: ['file:///repo/b.ts'],
            updatedAt: 200,
            version: 1
          }
        }
      }
    };

    const sanitized = sanitizeStoreData(raw);
    assert.deepEqual(Object.keys(sanitized['/repo'].snapshots), ['branch:dev']);
  });

  it('stores and loads repo snapshots', async () => {
    const memento = new FakeMemento();
    const store = new SnapshotStore(memento);

    const repoData: StoreData[string] = {
      lastSeenBranch: 'branch:main',
      snapshots: {
        'branch:main': {
          files: ['file:///repo/a.ts'],
          updatedAt: 100,
          version: 1
        }
      }
    };

    await store.setRepo('/repo', repoData);
    const loaded = store.getRepo('/repo');

    assert.ok(loaded);
    assert.equal(loaded?.lastSeenBranch, 'branch:main');
    assert.deepEqual(loaded?.snapshots['branch:main'].files, ['file:///repo/a.ts']);
  });

  it('clears stored state', async () => {
    const memento = new FakeMemento();
    const store = new SnapshotStore(memento);

    await store.setRepo('/repo', {
      lastSeenBranch: 'branch:main',
      snapshots: {}
    });

    await store.clear();
    assert.deepEqual(store.getAll(), {});
  });
});
