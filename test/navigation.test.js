'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { withSelection } = require('../src/webview');
const { inspect, apply, withBridge, targetId } = require('../src/bridge');
const { createViewer } = require('../src/viewer');
const { selectedIndex } = require('../src/selection');
const stub = 'class Panel {click(r){switch(r.type){case"show-diff":{this.showDiff({unifiedDiff:r.unifiedDiff,conversationId:r.conversationId,cwd:r.cwd??null},null);break}}}async showDiff(a,b){this.diffPanel="Codex Diff";this.showPanel("/diff",{unifiedDiff:a.unifiedDiff,cwd:a.cwd})}async other(){}}';
const web = 'const mod={modifiedClick:!0};const click=x=>{reset(),bus.dispatchMessage("show-diff",{unifiedDiff:item.unifiedDiff,conversationId:id,cwd:root??null})}';
const patch = [
  '--- a/src/a.cs','+++ b/src/a.cs','@@ -1 +1 @@','-old','+new',
  '--- /dev/null','+++ b/src/新 文件.cs','@@ -0,0 +1 @@','+hello',
  '--- a/test/a.cs','+++ /dev/null','@@ -1 +0,0 @@','-gone',''
].join('\n');

test('Webview click keeps path through show-diff message and host method', async () => {
  const sent = [];
  const api = { openPatch(...args) { sent.push(args); return true; } };
  const vs = {extensions:{getExtension:()=>({activate:async()=>api,exports:api})}};
  const panel = Function('require', withBridge(stub)+';return new Panel()')(()=>vs);
  const click = Function('item','id','root','reset','bus',withSelection(web)+';return click')(
    {unifiedDiff:patch},'thread','/project',()=>{}, {dispatchMessage:(type,data)=>panel.click({type,...data})});
  click('test/a.cs');
  click({type:'click'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(sent,[[patch,'test/a.cs','/project'],[patch,undefined,'/project']]);
});

test('reuse a diff tab, reveal added, deleted and modified files, no selection on overview', async () => {
  const calls=[];
  const off={dispose(){}};
  const vs={
    workspace:{registerTextDocumentContentProvider:()=>off},
    Uri:{from:obj=>({...obj,toString:()=>JSON.stringify(obj)})},
    window:{tabGroups:{onDidChangeTabs:()=>off}},
    commands:{executeCommand:async (name,opts)=>calls.push(opts)}
  };
  const viewer=createViewer(vs);
  for (const name of ['/work/src/新 文件.cs','test/a.cs','src/a.cs',undefined,'a.cs']) {
    assert(await viewer.open(patch,name,'/work'));
  }
  assert.equal(new Set(calls.map(c=>c.multiDiffSourceUri.toString())).size,1);
  assert.deepEqual(calls.map(c=>c.reveal?.modifiedUri.path),['/src/新 文件.cs','/test/a.cs','/src/a.cs',undefined,undefined]);
  assert(calls.every(c=>c.resources.length===3));
  viewer.dispose();
});

test('Windows, renamed and ambiguous file paths', () => {
  const files=[{oldName:'foo/a.cs',newName:'x/a.cs'},{newName:'test/a.cs'}];
  assert.equal(selectedIndex(files,'C:\\work\\test\\a.cs','C:\\work'),1);
  assert.equal(selectedIndex(files,'foo/a.cs'),0);
  assert.equal(selectedIndex(files,'./x/a.cs'),0);
  assert(selectedIndex(files,'a.cs')<0);
});

test('upgrade v1.0.1, back up both files, restore and roll back on concurrent edits', async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'diff-selection-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const target={extensionPath:root,id:targetId,packageJSON:{main:'out/extension.js'},extensionUri:{scheme:'file'}};
  const host=path.join(root,'out','extension.js'), chunk=path.join(root,'webview/assets/async/722849.abc.js');
  for (const file of [host,chunk]) await fs.mkdir(path.dirname(file),{recursive:true});
  await fs.writeFile(host,withBridge(stub,'codetin.codex-vscode-diff',false));
  await fs.writeFile(host+'.before-native-diff',stub);
  await fs.writeFile(chunk,web);
  assert.equal((await inspect(target)).state,'legacy');
  assert(await apply(target,true));
  assert.equal(await fs.readFile(chunk,'utf8'),withSelection(web));
  assert.equal(await apply(target,true),false);
  assert(await apply(target,false));
  assert.equal(await fs.readFile(host,'utf8'),stub);
  assert.equal(await fs.readFile(chunk,'utf8'),web);
  const info=await inspect(target);
  await fs.appendFile(chunk,'// changed');
  await assert.rejects(apply(target,true,info));
  assert.equal(await fs.readFile(host,'utf8'),stub);
  assert.equal(await fs.readFile(chunk,'utf8'),web+'// changed');
});
