'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
const { routeClick } = require('../src/routing');
const { withSelection, withFileRows } = require('../src/webview');
const { apply, inspect, targetId } = require('../src/bridge');
const { properties } = require('../package.json').contributes.configuration;

const root = path.resolve('project');
const file = path.join(root, 'src', '新 文件.cs');
const row = { path: 'src/新 文件.cs', file };
function setup(config = {}) {
  const events = [];
  const vscode = {
    Uri: { file: fsPath => ({ fsPath }) },
    FileType: { File: 1 },
    workspace: {
      getConfiguration(section) {
        assert.equal(section, 'codexVSCodeDiff');
        return { get: key => config[key] ?? properties[section + '.' + key].default };
      },
      getWorkspaceFolder: () => undefined,
      fs: { stat: async uri => {
        assert.equal(uri.fsPath, file);
        return { type: 1 };
      }}
    },
    commands: { executeCommand: async (name, uri) => events.push([name, uri.fsPath]) }
  };
  const viewer = { open: async (...args) => { events.push(['native', ...args]); return true; } };
  async function click(selected, cwd = root) {
    if (!await routeClick(vscode, viewer, 'patch', selected, cwd)) events.push(['codex']);
    return events.splice(0);
  }
  return { click, vscode };
}

test('both settings are independent and read again on each click', async () => {
  const config = {};
  const { click } = setup(config);
  const native = [['native', 'patch', row.path, root]];
  assert.deepEqual(await click(row), native);
  for (const diffViewer of ['native', 'codex']) {
    for (const fileClickAction of ['diff', 'file']) {
      Object.assign(config, { diffViewer, fileClickAction });
      const diff = diffViewer === 'native' ? native : [['codex']];
      assert.deepEqual(await click(row), fileClickAction === 'file' ? [['vscode.open', file]] : diff);
      assert.deepEqual(await click(row.path), diff, 'one-file overview');
      assert.deepEqual(await click(undefined), diffViewer === 'native'
        ? [['native', 'patch', undefined, root]] : [['codex']]);
    }
  }
});

test('relative file paths use the conversation root or a single workspace folder', async () => {
  const { click, vscode } = setup({ fileClickAction: 'file' });
  const relative = { path: row.path, file: row.path };
  assert.deepEqual(await click(relative), [['vscode.open', file]]);
  vscode.workspace.workspaceFolders = [{ uri: { fsPath: root } }];
  assert.deepEqual(await click(relative, null), [['vscode.open', file]]);
  vscode.workspace.workspaceFolders.push({ uri: { fsPath: root + '2' } });
  assert.deepEqual(await click(relative, null), [['native', 'patch', row.path, null]]);
});

test('missing files, directories, failed opens and paths outside the workspace fall back to the selected viewer', async () => {
  for (const diffViewer of ['native', 'codex']) {
    const { click, vscode } = setup({ diffViewer, fileClickAction: 'file' });
    const fallback = diffViewer === 'native' ? [['native', 'patch', row.path, root]] : [['codex']];
    let reads = 0;
    vscode.workspace.fs.stat = async () => { reads++; throw Error('missing'); };
    assert.deepEqual(await click({ ...row, file: '../other.cs' }), fallback);
    assert.deepEqual(await click({ ...row, file: null }), fallback);
    assert.equal(reads, 0);
    assert.deepEqual(await click(row), fallback);
    assert.equal(reads, 1);
    vscode.workspace.fs.stat = async () => ({ type: 2 });
    assert.deepEqual(await click(row), fallback);
    vscode.workspace.fs.stat = async () => ({ type: 1 });
    vscode.commands.executeCommand = async () => { throw Error('cannot open'); };
    assert.deepEqual(await click(row), fallback);
  }
});

const web = 'const show=x=>{bus.dispatchMessage("show-diff",{unifiedDiff:item.unifiedDiff,cwd:null})};' +
  'const direct=x=>{open({modifiedClick:!0,openInSidePanel:!0,path:resolve(x)})};' +
  'const click=(p,evt)=>{evt.metaKey||evt.ctrlKey?direct(p):show(p)};';
test('only file rows carry a resolved path, preserving the overview and modifier clicks', () => {
  const events = [];
  const source = withFileRows(withSelection(web));
  const make = Function('bus', 'item', 'resolve', 'open', source + 'return { click, show }');
  const { click, show } = make({dispatchMessage: (_, data) => events.push(data.nativeDiffPath)},
    {}, name => path.join(root, name), data => events.push(data.path));
  click(row.path, {});
  show(row.path);
  show();
  click(row.path, { metaKey: true });
  click(row.path, { ctrlKey: true });
  assert.deepEqual(events, [row, row.path, undefined, file, file]);
  const unsupported = withSelection(web.replace('evt.ctrlKey', 'evt.altKey'));
  assert.equal(withFileRows(unsupported), unsupported);
});

test('upgrades a 1.0.3 file list in place, restores it, and refuses a conflicting edit', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-settings-'));
  t.after(() => fs.rm(dir, {recursive:true, force:true}));
  const target = {extensionPath:dir, id:targetId, extensionUri:{scheme:'file'}, packageJSON:{main:'out/extension.js'}};
  const entry = path.join(dir, 'out/extension.js');
  const asset = path.join(dir, 'webview/assets/async/722849.test.js');
  for (const f of [entry, asset]) await fs.mkdir(path.dirname(f), {recursive:true});
  const host = 'class Panel {send(r){switch(r.type){case"show-diff":{this.showDiff({unifiedDiff:r.unifiedDiff,cwd:r.cwd},null);break}}}async showDiff(a,b){this.diffPanel="Codex Diff";this.showPanel("/diff",{unifiedDiff:a.unifiedDiff,cwd:a.cwd})}async other(){}}';
  await fs.writeFile(entry, host);
  await fs.writeFile(asset, web);
  await apply(target, true);
  await fs.writeFile(asset, withSelection(web));
  const info = await inspect(target);
  assert.equal(info.webview.fileRows, true);
  assert.equal(await apply(target, true), true);
  assert.equal(await apply(target, true), false);
  assert.equal(await fs.readFile(asset, 'utf8'), withFileRows(withSelection(web)));
  await apply(target, false);
  assert.equal(await fs.readFile(asset, 'utf8'), web);
  assert.equal(await fs.readFile(entry, 'utf8'), host);
  await fs.writeFile(asset, withSelection(web) + '// local');
  await assert.rejects(apply(target, true), /备份不一致/);
});
