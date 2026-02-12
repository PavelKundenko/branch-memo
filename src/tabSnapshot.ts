import * as vscode from 'vscode';
import {
  fileUriToFsPath,
  filterAndDedupeFileUriStrings,
  isPathInRepo
} from './tabSnapshotCore';

export interface SaveStats {
  attempted: number;
  saved: number;
  failed: number;
}

export interface RestoreStats {
  restored: number;
  missing: number;
  failed: number;
}

function extractFileUriFromTabInput(input: vscode.TabInputText | vscode.TabInputTextDiff | vscode.TabInputCustom | vscode.TabInputWebview | vscode.TabInputNotebook | vscode.TabInputNotebookDiff | vscode.TabInputTerminal | unknown): vscode.Uri | undefined {
  if (!input || typeof input !== 'object') {
    return undefined;
  }

  const candidate = input as { uri?: vscode.Uri };
  return candidate.uri instanceof vscode.Uri ? candidate.uri : undefined;
}

export function collectRepoOpenFileUriStrings(repoRootUri: vscode.Uri): string[] {
  const rawUris: string[] = [];

  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) {
      const uri = extractFileUriFromTabInput(tab.input);
      if (!uri || uri.scheme !== 'file') {
        continue;
      }

      if (!isPathInRepo(uri.fsPath, repoRootUri.fsPath)) {
        continue;
      }

      rawUris.push(uri.toString());
    }
  }

  return filterAndDedupeFileUriStrings(rawUris, repoRootUri.fsPath);
}

export async function closeRepoTabsForRoot(repoRootUri: vscode.Uri): Promise<number> {
  const tabsToClose: vscode.Tab[] = [];

  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) {
      const uri = extractFileUriFromTabInput(tab.input);
      if (!uri || uri.scheme !== 'file') {
        continue;
      }

      if (!isPathInRepo(uri.fsPath, repoRootUri.fsPath)) {
        continue;
      }

      tabsToClose.push(tab);
    }
  }

  if (tabsToClose.length === 0) {
    return 0;
  }

  await vscode.window.tabGroups.close(tabsToClose, true);
  return tabsToClose.length;
}

export async function saveDirtyRepoDocuments(repoRootUri: vscode.Uri): Promise<SaveStats> {
  let attempted = 0;
  let saved = 0;
  let failed = 0;

  for (const document of vscode.workspace.textDocuments) {
    if (!document.isDirty || document.isUntitled || document.uri.scheme !== 'file') {
      continue;
    }

    if (!isPathInRepo(document.uri.fsPath, repoRootUri.fsPath)) {
      continue;
    }

    attempted += 1;

    try {
      const success = await document.save();
      if (success) {
        saved += 1;
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
    }
  }

  return { attempted, saved, failed };
}

async function fileExists(uri: vscode.Uri): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch {
    return false;
  }
}

export async function restoreFilesFromSnapshot(fileUris: string[]): Promise<RestoreStats> {
  let restored = 0;
  let missing = 0;
  let failed = 0;

  for (const uriString of fileUris) {
    const fsPath = fileUriToFsPath(uriString);
    if (!fsPath) {
      failed += 1;
      continue;
    }

    const uri = vscode.Uri.file(fsPath);
    if (!(await fileExists(uri))) {
      missing += 1;
      continue;
    }

    try {
      const document = await vscode.workspace.openTextDocument(uri);
      await vscode.window.showTextDocument(document, {
        preview: false,
        preserveFocus: true
      });
      restored += 1;
    } catch {
      failed += 1;
    }
  }

  return { restored, missing, failed };
}
