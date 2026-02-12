export interface GitHeadLike {
  name?: string;
  commit?: string;
}

export function toBranchId(head: GitHeadLike | undefined): string {
  const name = head?.name?.trim();
  if (name) {
    return `branch:${name}`;
  }

  const commit = head?.commit?.trim();
  if (commit) {
    return `detached:${commit}`;
  }

  return 'unknown';
}
