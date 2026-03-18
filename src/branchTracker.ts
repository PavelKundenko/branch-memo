import * as vscode from 'vscode';
import { toBranchId } from './branchIdentity';
import { GitAPI, Repository } from './gitApi';
import { Logger } from './log';
import {
  BranchSnapshot,
  SnapshotStore,
  createRepoSnapshots
} from './snapshotStore';
import {
  closeRepoTabsForRoot,
  collectRepoOpenFileUriStrings,
  restoreFilesFromSnapshot,
  saveDirtyRepoDocuments
} from './tabSnapshot';
import { normalizeRepoKey } from './tabSnapshotCore';

export class BranchTracker implements vscode.Disposable {
  private readonly repoSubscriptions = new Map<string, vscode.Disposable>();
  private readonly pendingRepoKeys = new Set<string>();
  private readonly inFlightRepoKeys = new Set<string>();
  private pollTimer: NodeJS.Timeout | undefined;

  constructor(
    private readonly gitApi: GitAPI,
    private readonly snapshotStore: SnapshotStore,
    private readonly logger: Logger,
    private pollIntervalMs: number
  ) { }

  async start(context: vscode.ExtensionContext): Promise<void> {
    for (const repo of this.gitApi.repositories) {
      await this.initializeRepository(repo);
    }

    if (this.gitApi.onDidOpenRepository) {
      context.subscriptions.push(
        this.gitApi.onDidOpenRepository(async (repo) => {
          await this.initializeRepository(repo);
        })
      );
    }

    if (this.gitApi.onDidCloseRepository) {
      context.subscriptions.push(
        this.gitApi.onDidCloseRepository((repo) => {
          this.disposeRepositorySubscription(repo);
        })
      );
    }

    context.subscriptions.push(
      vscode.window.onDidChangeWindowState((state) => {
        if (state.focused) {
          this.checkAllRepositories('window-focus');
        }
      })
    );

    this.startPollTimer();
    this.logger.info('Branch tracker started.');
  }

  setPollInterval(pollIntervalMs: number): void {
    this.pollIntervalMs = pollIntervalMs;
    this.startPollTimer();
    this.logger.info(`Polling interval updated to ${pollIntervalMs}ms.`);
  }

  async captureCurrentBranch(repo: Repository): Promise<void> {
    const repoKey = normalizeRepoKey(repo.rootUri.fsPath);
    const branchId = toBranchId(repo.state.HEAD);
    const fileUris = collectRepoOpenFileUriStrings(repo.rootUri);

    await this.snapshotStore.updateRepo(repoKey, (current) => {
      const next = current ? { ...current, snapshots: { ...current.snapshots } } : createRepoSnapshots(branchId);
      next.lastSeenBranch = branchId;
      next.snapshots[branchId] = this.createSnapshot(fileUris);
      return next;
    });

    this.logger.info(`Captured ${fileUris.length} file(s) for ${repoKey} @ ${branchId}.`);
  }

  async restoreCurrentBranch(repo: Repository): Promise<void> {
    const repoKey = normalizeRepoKey(repo.rootUri.fsPath);
    const branchId = toBranchId(repo.state.HEAD);
    const repoState = this.snapshotStore.getRepo(repoKey);

    await closeRepoTabsForRoot(repo.rootUri);

    const snapshot = repoState?.snapshots[branchId];
    if (!snapshot) {
      this.logger.info(`No snapshot found for ${repoKey} @ ${branchId}.`);
      return;
    }

    const restoreStats = await restoreFilesFromSnapshot(snapshot.files);
    this.logger.info(
      `Restored ${restoreStats.restored} file(s) for ${repoKey} @ ${branchId} (missing=${restoreStats.missing}, failed=${restoreStats.failed}).`
    );
  }

  async clearState(): Promise<void> {
    await this.snapshotStore.clear();
    this.logger.info('Workspace snapshot state cleared.');
  }

  dispose(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = undefined;
    }

    for (const disposable of this.repoSubscriptions.values()) {
      disposable.dispose();
    }

    this.repoSubscriptions.clear();
    this.pendingRepoKeys.clear();
    this.inFlightRepoKeys.clear();
  }

  private startPollTimer(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
    }

    this.pollTimer = setInterval(() => {
      this.checkAllRepositories('poll');
    }, this.pollIntervalMs);
  }

  private async initializeRepository(repo: Repository): Promise<void> {
    const repoKey = normalizeRepoKey(repo.rootUri.fsPath);

    this.disposeRepositorySubscription(repo);

    this.repoSubscriptions.set(
      repoKey,
      repo.state.onDidChange(() => {
        this.scheduleRepositoryCheck(repo, 'git-state-change');
      })
    );

    const branchId = toBranchId(repo.state.HEAD);
    await this.snapshotStore.updateRepo(repoKey, (current) => {
      if (current) {
        return current;
      }

      return createRepoSnapshots(branchId);
    });

    this.logger.info(`Initialized repository ${repoKey} with branch ${branchId}.`);
  }

  private disposeRepositorySubscription(repo: Repository): void {
    const repoKey = normalizeRepoKey(repo.rootUri.fsPath);
    const existing = this.repoSubscriptions.get(repoKey);
    if (!existing) {
      return;
    }

    existing.dispose();
    this.repoSubscriptions.delete(repoKey);
  }

  private checkAllRepositories(reason: string): void {
    for (const repo of this.gitApi.repositories) {
      this.scheduleRepositoryCheck(repo, reason);
    }
  }

  private scheduleRepositoryCheck(repo: Repository, reason: string): void {
    const repoKey = normalizeRepoKey(repo.rootUri.fsPath);
    if (this.inFlightRepoKeys.has(repoKey)) {
      this.pendingRepoKeys.add(repoKey);
      return;
    }

    void this.runRepositoryCheck(repo, reason);
  }

  private async runRepositoryCheck(repo: Repository, reason: string): Promise<void> {
    const repoKey = normalizeRepoKey(repo.rootUri.fsPath);
    this.inFlightRepoKeys.add(repoKey);

    try {
      await this.checkForBranchSwitch(repo, reason);
    } finally {
      this.inFlightRepoKeys.delete(repoKey);

      if (this.pendingRepoKeys.delete(repoKey)) {
        this.scheduleRepositoryCheck(repo, 'pending');
      }
    }
  }

  private async checkForBranchSwitch(repo: Repository, reason: string): Promise<void> {
    const repoKey = normalizeRepoKey(repo.rootUri.fsPath);
    const currentBranchId = toBranchId(repo.state.HEAD);

    const repoState = this.snapshotStore.getRepo(repoKey) ?? createRepoSnapshots(currentBranchId);
    const previousBranchId = repoState.lastSeenBranch;

    if (currentBranchId === previousBranchId) {
      return;
    }

    this.logger.info(
      `Branch switch detected (${reason}) for ${repoKey}: ${previousBranchId} -> ${currentBranchId}.`
    );

    const saveStats = await saveDirtyRepoDocuments(repo.rootUri);
    if (saveStats.attempted > 0) {
      this.logger.info(
        `Saved dirty documents for ${repoKey}: attempted=${saveStats.attempted}, saved=${saveStats.saved}, failed=${saveStats.failed}.`
      );
    }

    const previousBranchOpenFiles = collectRepoOpenFileUriStrings(repo.rootUri);

    const nextState = {
      ...repoState,
      snapshots: {
        ...repoState.snapshots
      }
    };

    nextState.snapshots[previousBranchId] = this.createSnapshot(previousBranchOpenFiles);
    nextState.lastSeenBranch = currentBranchId;

    await this.snapshotStore.setRepo(repoKey, nextState);

    const snapshotToRestore = nextState.snapshots[currentBranchId];

    if (!snapshotToRestore) {
      this.logger.info(
        `No snapshot to restore for ${repoKey} @ ${currentBranchId}; keeping currently open tabs.`
      );
      return;
    }

    const closedTabs = await closeRepoTabsForRoot(repo.rootUri);
    this.logger.info(`Closed ${closedTabs} tab(s) for ${repoKey}.`);

    const restoreStats = await restoreFilesFromSnapshot(snapshotToRestore.files);
    this.logger.info(
      `Restore finished for ${repoKey} @ ${currentBranchId}: restored=${restoreStats.restored}, missing=${restoreStats.missing}, failed=${restoreStats.failed}.`
    );
  }

  private createSnapshot(files: string[]): BranchSnapshot {
    return {
      files,
      updatedAt: Date.now(),
      version: 1
    };
  }
}
