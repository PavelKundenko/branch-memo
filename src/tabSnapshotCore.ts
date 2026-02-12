import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

function normalizePathForCompare(inputPath: string): string {
  const resolved = path.resolve(inputPath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

export function normalizeRepoKey(repoRootFsPath: string): string {
  return normalizePathForCompare(repoRootFsPath);
}

export function isPathInRepo(fileFsPath: string, repoRootFsPath: string): boolean {
  const file = normalizePathForCompare(fileFsPath);
  const repoRoot = normalizePathForCompare(repoRootFsPath);

  const relativePath = path.relative(repoRoot, file);
  if (!relativePath || relativePath === '.') {
    return false;
  }

  return !relativePath.startsWith('..') && !path.isAbsolute(relativePath);
}

export function fileUriToFsPath(uriString: string): string | undefined {
  try {
    const parsed = new URL(uriString);
    if (parsed.protocol !== 'file:') {
      return undefined;
    }

    return fileURLToPath(parsed);
  } catch {
    return undefined;
  }
}

export function fsPathToFileUriString(fsPath: string): string {
  return pathToFileURL(path.resolve(fsPath)).toString();
}

export function filterAndDedupeFileUriStrings(fileUris: string[], repoRootFsPath: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const uriString of fileUris) {
    const fsPath = fileUriToFsPath(uriString);
    if (!fsPath || !isPathInRepo(fsPath, repoRootFsPath)) {
      continue;
    }

    const canonicalUri = fsPathToFileUriString(fsPath);
    if (seen.has(canonicalUri)) {
      continue;
    }

    seen.add(canonicalUri);
    result.push(canonicalUri);
  }

  return result;
}
