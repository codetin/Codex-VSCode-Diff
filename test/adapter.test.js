'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { parse } = require('../src/patch');
const { targetId, inspect, apply, withBridge } = require('../src/bridge');
const { createViewer } = require('../src/viewer');

const patch = [
  'diff --git a/a.cs b/a.cs', 'index 111..222 100644', '--- a/a.cs', '+++ b/a.cs',
  '@@ -1,2 +1,2 @@', ' first', '-old', '+new', '@@ -30 +30 @@', '-last', '+next',
  '--- /dev/null', '+++ b/文件 with space.txt', '@@ -0,0 +1 @@', '+added',
  '--- a/gone.txt', '+++ /dev/null', '@@ -1 +0,0 @@', '-deleted', ''
].join('\n');

test('multiple hunks, CRLF, added and deleted files, no final newline', () => {
  const data = parse(patch.replaceAll('\n', '\r\n'));
  assert.equal(data.length, 3);
  assert.equal(data[0].before,'@@ -1,2 +1,2 @@\nfirst\nold\n@@ -30 +30 @@\nlast\n');
  assert.equal(data[1].oldName, null);
  assert.equal(data[1].newName, '文件 with space.txt');
  assert.equal(data[1].after, 'added\n');
  assert.equal(data[2].newName, null);
  assert.equal(parse(patch+'\\ No newline at end of file\n')[2].before, 'deleted');
  assert.equal(parse(patch.replace('b/文件 with space.txt','"b/\\346\\226\\207.txt"'))[1].newName, '文.txt');
});

test('do not partially render binary, truncated or unsupported patches', () => {
  for (const invalid of [null, '', patch.slice(0,-10), patch+'diff --git a/b b/b\nBinary files differ\n',
    patch+'diff --git a/b b/c\nsimilarity index 100%\nrename from b\nrename to c\n']) {
    assert.deepEqual(parse(invalid), []);
  }
});

// Generated test double with the same interface as the Codex panel.
const stub = 'class Panel {async showDiff(a,b){this.diffPanel="Codex Diff";this.showPanel("/diff",{unifiedDiff:a.unifiedDiff,cwd:a.cwd})}async other(){switch(1){case"show-diff":break}}}';
test('bridge falls back to the original panel on unavailable, rejected or throwing adapters', async () => {
  const createPanel = Function('require', withBridge(stub) + ';return new Panel()');
  for (const kind of ['missing', 'decline', 'exception', 'accept']) {
    const api = { openPatch: async text => {
      assert.equal(text, patch);
      if (kind === 'exception') throw Error();
      return kind === 'accept';
    }};
    const extension = { activate: async () => api, exports: api };
    const panel = createPanel(() => ({ extensions: { getExtension: () => kind === 'missing' ? undefined : extension } }));
    let fallback = false;
    panel.showPanel = () => { fallback = true; };
    await panel.showDiff({unifiedDiff:patch});
    assert.equal(fallback, kind !== 'accept');
  }
  assert.equal(withBridge(stub + stub), null);
  assert.equal(withBridge(stub.replace('/diff','/another')), null);
});

test('reversible, idempotent, refuses conflicting changes and read errors', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-diff-case-'));
  t.after(() => fs.rm(root, {recursive:true,force:true}));
  const target = {id:targetId, extensionUri:{scheme:'file'}, extensionPath:root, packageJSON:{main:'./out/extension.js'}};
  await fs.mkdir(path.join(root, 'out'));
  const entry = path.join(root,'out','extension.js');
  await fs.writeFile(entry, stub);
  assert.equal(await apply(target,true), true);
  assert.equal(await apply(target,true), false);
  const info = await inspect(target);
  assert.match(info.current.toString(), /codetin\.codex-vscode-diff/);
  await fs.writeFile(entry, withBridge(stub, 'localtools.codex-vscode-diff', false));
  assert.equal((await inspect(target)).state, 'legacy');
  assert.equal(await apply(target, true), true);
  assert.deepEqual(await fs.readFile(entry), info.patched);
  assert.equal(info.state, 'enabled');
  assert.equal(await fs.readFile(info.backup, 'utf8'), stub);
  assert.equal(await apply(target,false), true);
  assert.equal(await fs.readFile(entry, 'utf8'), stub);
  await fs.appendFile(entry, '/*other local change*/');
  await assert.rejects(apply(target,true), /不匹配/);
  assert.match(await fs.readFile(entry,'utf8'), /other local change/);
  await assert.rejects(apply({...target,packageJSON:{main:'../other.js'}},true));
});

test('native command uses only virtual documents with independent snapshots', async () => {
  let provider;
  const batches = [];
  const disposable = {dispose(){}};
  const mock = {
    workspace:{registerTextDocumentContentProvider(s,p) {provider=p;return disposable;}},
    Uri:{from:o=>({...o,toString:()=>JSON.stringify(o)})},
    commands:{executeCommand:async (cmd,arg)=>{assert.equal(cmd,'_workbench.openMultiDiffEditor');batches.push(arg.resources);}},
    window:{tabGroups:{onDidChangeTabs:()=>disposable}}
  };
  const viewer=createViewer(mock);
  assert(await viewer.open(patch));
  assert(await viewer.open(patch.replace('+new','+newer')));
  const [edit, added, deleted]=batches[0];
  assert.equal(added.originalUri, undefined);
  assert.equal(provider.provideTextDocumentContent(deleted.modifiedUri), '');
  assert.equal(edit.originalUri.scheme, 'codex-vscode-diff');
  assert.match(provider.provideTextDocumentContent(edit.modifiedUri), /new\n/);
  assert.match(provider.provideTextDocumentContent(batches[1][0].modifiedUri), /newer\n/);
  viewer.dispose();
});
