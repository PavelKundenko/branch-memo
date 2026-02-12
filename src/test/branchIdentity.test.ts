import { strict as assert } from 'node:assert';
import { describe, it } from 'mocha';
import { toBranchId } from '../branchIdentity';

describe('toBranchId', () => {
  it('returns named branch id when HEAD has name', () => {
    assert.equal(toBranchId({ name: 'feature/my-branch', commit: 'abc123' }), 'branch:feature/my-branch');
  });

  it('returns detached id when HEAD has no name but has commit', () => {
    assert.equal(toBranchId({ commit: 'abc123' }), 'detached:abc123');
  });

  it('returns unknown when HEAD is missing', () => {
    assert.equal(toBranchId(undefined), 'unknown');
  });
});
