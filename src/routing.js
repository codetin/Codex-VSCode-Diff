'use strict';

const path = require('node:path');

function preferences(vscode) {
  const config = vscode.workspace.getConfiguration('codexVSCodeDiff');
  return {
    codex: config.get('diffViewer') === 'codex',
    file: config.get('fileClickAction') === 'file'
  };
}

async function openFile(vscode, file, cwd) {
  if (typeof file !== 'string' || !file || file.includes('\0')) return false;
  const { workspace } = vscode;
  const folders = workspace.workspaceFolders ?? [];
  const base = typeof cwd === 'string' && path.isAbsolute(cwd) ? cwd
    : folders.length === 1 ? folders[0].uri.fsPath : undefined;
  if (!path.isAbsolute(file) && !base) return false;
  const name = path.isAbsolute(file) ? path.normalize(file) : path.resolve(base, file);
  const uri = vscode.Uri.file(name);
  // Only open local files in this conversation's directory or a workspace folder.
  const relative = base && path.relative(base, name);
  const inBase = base && !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep);
  if (uri.authority || (!inBase && !workspace.getWorkspaceFolder(uri))) return false;
  try {
    const stat = await workspace.fs.stat(uri);
    if (!(stat.type & vscode.FileType.File)) return false;
    await vscode.commands.executeCommand('vscode.open', uri);
    return true;
  } catch {
    // A deleted file, a stale path or a failed editor still has a useful diff.
    return false;
  }
}

async function routeClick(vscode, viewer, patch, selected, cwd) {
  const settings = preferences(vscode);
  // Only explicit file rows carry an object. Older webviews and the overview
  // send a string (including the single-file overview) or no selection.
  const row = typeof selected?.path === 'string' && selected.path ? selected : undefined;
  if (settings.file && row && await openFile(vscode, row.file, cwd)) return true;
  // Returning false lets the existing Codex handler open its own panel.
  if (settings.codex) return false;
  return viewer.open(patch, row?.path ?? selected, cwd);
}

module.exports = { preferences, routeClick };
