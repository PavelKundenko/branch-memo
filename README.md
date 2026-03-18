# Branch Memo

Branch Memo is a VS Code extension that remembers open files per Git branch and restores them when you switch branches.

## What it does

When Branch Memo detects a branch change for a repository:

1. Best-effort saves dirty files in that repository.
2. Saves currently open repository files as the snapshot for the previous branch.
3. If the new branch has a saved snapshot, closes open tabs that belong to that repository.
4. Reopens files previously saved for the new branch.

The state is stored per workspace and per repository root.

## Scope and defaults

- Scope: per repository (supports multi-root workspaces)
- Detection:
  - Git repository state-change event (when available)
  - Polling (default every `3000ms`)
  - On VS Code window focus
- Restore policy:
  - Known branch (snapshot exists): close repository tabs, then reopen saved files
  - New branch (no snapshot yet): keep currently open tabs
- Snapshot payload: file paths only (no cursor/scroll/editor group layout restore)

## How to test manually

Example flow:

1. On `branch-1`, open files `A`, `B`, `C`.
2. Checkout `branch-2`.
3. Wait up to polling interval or refocus the window.
4. Open files `X`, `Y` on `branch-2`.
5. Checkout back to `branch-1`.

Expected result: files `A`, `B`, `C` reopen, and branch-2 files close for that repository.

## Commands

- `Branch Memo: Capture Current Branch`
  - Manually captures current open files for the active repository and current branch.
- `Branch Memo: Restore Current Branch`
  - Closes repository tabs and restores files saved for the current branch.
- `Branch Memo: Clear Workspace State`
  - Removes all Branch Memo snapshots stored in current workspace state.

## Settings

- `branchMemo.pollIntervalMs` (number, default `3000`, min `1000`)
  - Polling interval for branch change detection.
- `branchMemo.enableOutputLog` (boolean, default `true`)
  - Enables Branch Memo output logging.

## Current limitations

- "Save before checkout" is best effort for any checkout; strict pre-checkout guarantees are not possible when switching branches outside extension control.
- Only file tabs are tracked (`file:` URIs). Untitled, diff/review, and other non-file tabs are ignored.
- Missing files during restore are skipped.
- Editor layout, groups, cursor, and scroll position are not restored.
