import * as vscode from 'vscode';
import { GitHeadLike } from './branchIdentity';

export interface RepositoryState {
  HEAD?: GitHeadLike;
  onDidChange: vscode.Event<void>;
}

export interface Repository {
  rootUri: vscode.Uri;
  state: RepositoryState;
}

export interface GitAPI {
  repositories: Repository[];
  onDidOpenRepository?: vscode.Event<Repository>;
  onDidCloseRepository?: vscode.Event<Repository>;
}

interface GitExtensionExports {
  enabled: boolean;
  getAPI(version: number): GitAPI;
}

export async function getGitApi(): Promise<GitAPI | undefined> {
  const gitExtension = vscode.extensions.getExtension<GitExtensionExports>('vscode.git');
  if (!gitExtension) {
    return undefined;
  }

  const exports = gitExtension.isActive ? gitExtension.exports : await gitExtension.activate();
  if (!exports?.enabled) {
    return undefined;
  }

  return exports.getAPI(1);
}
