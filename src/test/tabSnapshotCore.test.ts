import { strict as assert } from 'node:assert';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, it } from 'mocha';
import {
  filterAndDedupeFileUriStrings,
  isPathInRepo,
  normalizeRepoKey
} from '../tabSnapshotCore';

describe('tabSnapshotCore', () => {
  it('filters non-repo and non-file URIs and de-duplicates while preserving order', () => {
    const repoRoot = path.resolve('/tmp/repo');
    const inRepoA = pathToFileURL(path.join(repoRoot, 'src/a.ts')).toString();
    const inRepoB = pathToFileURL(path.join(repoRoot, 'src/b.ts')).toString();
    const duplicateA = pathToFileURL(path.join(repoRoot, 'src/a.ts')).toString();
    const outsideRepo = pathToFileURL('/tmp/other/outside.ts').toString();
    const notFileUri = 'untitled:Untitled-1';

    const result = filterAndDedupeFileUriStrings(
      [inRepoA, inRepoB, duplicateA, outsideRepo, notFileUri],
      repoRoot
    );

    assert.deepEqual(result, [inRepoA, inRepoB]);
  });

  it('correctly detects repo inclusion', () => {
    const repoRoot = path.resolve('/tmp/repo');
    assert.equal(isPathInRepo(path.join(repoRoot, 'a.ts'), repoRoot), true);
    assert.equal(isPathInRepo('/tmp/repo-other/a.ts', repoRoot), false);
  });

  it('normalizes repo key consistently', () => {
    const repoRoot = path.resolve('/tmp/repo/../repo');
    assert.equal(normalizeRepoKey(repoRoot), normalizeRepoKey('/tmp/repo'));
  });
});
