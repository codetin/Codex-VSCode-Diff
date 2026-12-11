'use strict';

const { createHash } = require('node:crypto');
const { parse } = require('./patch');
const { selectedIndex } = require('./selection');
const scheme = 'codex-vscode-diff';

function createViewer(vscode) {
  const snapshots = new Map();
  const provider = vscode.workspace.registerTextDocumentContentProvider(scheme, {
    provideTextDocumentContent(uri) {
      const snapshot = snapshots.get(uri.query.split('-')[0]);
      const value = snapshot?.documents.get(uri.toString());
      if (value === undefined) throw Error('请从 Codex 对话重新打开这轮修改。');
      return value;
    }
  });

  function trimClosedTabs() {
    const active = new Set();
    function remember(uri) {
      if (uri?.scheme === scheme) active.add(uri.query.split('-')[0]);
    }
    for (const group of vscode.window.tabGroups.all) {
      for (const tab of group.tabs) {
        const input = tab.input;
        remember(input?.uri);
        for (const item of input?.textDiffs ?? [input]) {
          remember(item?.original);
          remember(item?.modified);
        }
      }
    }
    for (const [id, snapshot] of snapshots) {
      if (!snapshot.opening && !active.has(id)) snapshots.delete(id);
    }
  }
  let timer;
  const listener = vscode.window.tabGroups.onDidChangeTabs(event => {
    if (event.closed.length) {
      clearTimeout(timer);
      timer = setTimeout(trimClosedTabs, 1500);
    }
  });

  function buildSnapshot(id, files) {
    const documents = new Map();
    let size = 0;
    function side(name, text, key) {
      if (!name) return undefined;
      const uri = vscode.Uri.from({scheme, path: '/' + name.replace(/^\/+/,''),
        query: id + '-' + key});
      documents.set(uri.toString(), text);
      size += text.length;
      return uri;
    }
    const resources = files.map((file, index) => ({
      originalUri: side(file.oldName, file.before, index + 'a'),
      // VS Code reveals by modifiedUri, even for a removed file.
      modifiedUri: side(file.newName ?? file.oldName, file.after, index + 'b')
    }));
    const names = files.map(({ oldName, newName }) => ({ oldName, newName }));
    const source = vscode.Uri.from({ scheme: 'codex-vscode-diff-list', path: '/' + id });
    return { documents, resources, names, source, size, opening: 0 };
  }

  async function open(patch, selected, cwd) {
    if (typeof patch !== 'string' || !patch || patch.length > 12 * 1024 * 1024) return false;
    const id = createHash('sha256').update(patch).digest('hex').slice(0, 24);
    let snapshot = snapshots.get(id);
    if (!snapshot) {
      const files = parse(patch);
      if (!files.length) return false;
      snapshot = buildSnapshot(id, files);
      let size = snapshot.size, count = snapshot.documents.size;
      for (const cached of snapshots.values()) {
        size += cached.size;
        count += cached.documents.size;
      }
      if (size > 24 * 1024 * 1024 || count > 5000) return false;
      snapshots.set(id, snapshot);
    }
    snapshot.opening++;
    try {
      const index = selectedIndex(snapshot.names, selected, cwd);
      const resource = snapshot.resources[index];
      await vscode.commands.executeCommand('_workbench.openMultiDiffEditor', {
        multiDiffSourceUri: snapshot.source,
        reveal: resource ? { modifiedUri: resource.modifiedUri } : undefined,
        title: 'Codex · 本轮修改（补丁片段）', resources: snapshot.resources
      });
      return true;
    } finally {
      snapshot.opening--;
    }
  }
  return {
    open,
    dispose() {
      clearTimeout(timer);
      listener.dispose();
      provider.dispose();
      snapshots.clear();
    }
  };
}
module.exports = { createViewer };
