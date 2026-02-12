import * as vscode from 'vscode';
import { BranchTracker } from './branchTracker';
import { getGitApi, Repository } from './gitApi';
import { Logger } from './log';
import { SnapshotStore } from './snapshotStore';
import { isPathInRepo } from './tabSnapshotCore';

const CONFIG_NAMESPACE = 'branchMemo';

function getPollIntervalMs(): number {
  const configuredValue = vscode.workspace
    .getConfiguration(CONFIG_NAMESPACE)
    .get<number>('pollIntervalMs', 3000);
  return Math.max(1000, configuredValue);
}

function isOutputLogEnabled(): boolean {
  return vscode.workspace
    .getConfiguration(CONFIG_NAMESPACE)
    .get<boolean>('enableOutputLog', true);
}

function resolveRepositoryForCommand(repositories: Repository[]): Repository | undefined {
  const activeUri = vscode.window.activeTextEditor?.document.uri;
  if (activeUri?.scheme === 'file') {
    const candidates = repositories
      .filter((repo) => isPathInRepo(activeUri.fsPath, repo.rootUri.fsPath))
      .sort((a, b) => b.rootUri.fsPath.length - a.rootUri.fsPath.length);

    if (candidates.length > 0) {
      return candidates[0];
    }
  }

  if (repositories.length === 1) {
    return repositories[0];
  }

  return undefined;
}

function registerCommand(
  context: vscode.ExtensionContext,
  commandId: string,
  handler: () => Promise<void>
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(commandId, async () => {
      try {
        await handler();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        void vscode.window.showErrorMessage(`Branch Memo error: ${message}`);
      }
    })
  );
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const logger = new Logger(() => isOutputLogEnabled());
  context.subscriptions.push(logger);

  const snapshotStore = new SnapshotStore(context.workspaceState);
  const gitApi = await getGitApi();

  let tracker: BranchTracker | undefined;

  if (!gitApi) {
    logger.warn('Git extension API is unavailable. Branch tracking is disabled.');
  } else {
    tracker = new BranchTracker(gitApi, snapshotStore, logger, getPollIntervalMs());
    context.subscriptions.push(tracker);
    await tracker.start(context);
  }

  registerCommand(context, 'branchMemo.captureCurrentBranch', async () => {
    if (!gitApi || !tracker) {
      void vscode.window.showWarningMessage('Branch Memo: Git API is unavailable in this window.');
      return;
    }

    const targetRepo = resolveRepositoryForCommand(gitApi.repositories);
    if (!targetRepo) {
      void vscode.window.showWarningMessage(
        'Branch Memo: Could not determine repository. Focus a file in the target repo and try again.'
      );
      return;
    }

    await tracker.captureCurrentBranch(targetRepo);
    void vscode.window.showInformationMessage('Branch Memo: Current branch snapshot captured.');
  });

  registerCommand(context, 'branchMemo.restoreCurrentBranch', async () => {
    if (!gitApi || !tracker) {
      void vscode.window.showWarningMessage('Branch Memo: Git API is unavailable in this window.');
      return;
    }

    const targetRepo = resolveRepositoryForCommand(gitApi.repositories);
    if (!targetRepo) {
      void vscode.window.showWarningMessage(
        'Branch Memo: Could not determine repository. Focus a file in the target repo and try again.'
      );
      return;
    }

    await tracker.restoreCurrentBranch(targetRepo);
    void vscode.window.showInformationMessage('Branch Memo: Current branch restored from snapshot.');
  });

  registerCommand(context, 'branchMemo.clearWorkspaceState', async () => {
    if (!tracker) {
      await snapshotStore.clear();
    } else {
      await tracker.clearState();
    }

    void vscode.window.showInformationMessage('Branch Memo: Workspace state cleared.');
  });

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(`${CONFIG_NAMESPACE}.pollIntervalMs`) && tracker) {
        tracker.setPollInterval(getPollIntervalMs());
      }
    })
  );
}

export function deactivate(): void {
  // No-op; VS Code disposes subscriptions automatically.
}
