'use strict';

const vscode = require('vscode');
const { targetId, inspect, apply } = require('./bridge');
const { createViewer } = require('./viewer');

const title = 'Codex VSCode Diff';
const stateKey = 'manageLocalCodex';
const reload = '重新加载窗口';
const enableLabel = '启用原生 Diff';
const target = () => vscode.extensions.getExtension(targetId);

function activate(context) {
  const viewer = createViewer(vscode);
  const state = context.globalState;
  const message = (text, ...actions) => vscode.window.showInformationMessage(title + ' · ' + text, ...actions);
  let operations = Promise.resolve();
  let lastTarget;
  let pendingReload = false;

  async function promptReload(text) {
    if (await message(text, reload) === reload) {
      await vscode.commands.executeCommand('workbench.action.reloadWindow');
    }
  }

  function manage(action) {
    operations = operations.then(() => runAction(action));
    return operations;
  }

  async function runAction(action) {
    try {
      if (vscode.env.remoteName || !vscode.workspace.isTrusted) {
        if (action !== 'startup') void message('请在本机受信任的 VS Code 窗口中操作。');
        return;
      }
      const codex = target();
      if (!codex && action === 'startup') return;
      const preference = state.get(stateKey);
      if (action === 'startup') {
        if (preference === false || codex.extensionPath === lastTarget) return;
        lastTarget = codex.extensionPath;
      }
      const info = await inspect(codex);
      const version = codex.packageJSON.version;
      if (action === 'status') {
        const labels = { original: '原版入口', enabled: '已接入原生 Diff', legacy: '旧版手工补丁' };
        const jump = info.state === 'enabled' && info.webview?.current.equals(info.webview.patched);
        const status = labels[info.state] + (jump ? '，支持点击文件定位' : '') + (preference === false ? '（本机已停用）' : '');
        if (pendingReload) void promptReload('Codex ' + version + ' · ' + status + '，等待重载。');
        else void message('Codex ' + version + ' · ' + status);
        return;
      }

      const enable = action !== 'restore';
      if (action === 'startup' && preference === undefined && info.state !== 'enabled') {
        void message(
          '是否备份并修改本机 Codex 的 Diff 入口与文件点击事件？启用后会自动适配兼容更新，可用“恢复 Codex 原版 Diff”撤销。',
          enableLabel, '暂不启用').then(async response => {
          if (state.get(stateKey) !== undefined) return;
          if (response === enableLabel) await manage('enable');
          if (response === '暂不启用') await state.update(stateKey, false);
        });
        return;
      }

      if (target()?.extensionPath !== codex.extensionPath) throw Error('Codex 已更新，请重新运行启用命令。');
      const changed = await apply(codex, enable, info);
      if (preference !== enable) await state.update(stateKey, enable);
      if (changed) pendingReload = true;
      const status = !enable ? '已恢复 Codex 原版 Diff，自动接入已关闭。'
        : info.selection ? '已接入原生 Diff，点击文件名可定位。'
        : '已接入原生 Diff。当前 Codex 版本仅支持打开列表。';
      if (pendingReload) void promptReload(status + '请重新加载窗口以生效。');
      else if (changed || action !== 'startup') void message(status);
    } catch (err) {
      void vscode.window.showWarningMessage(title + ' · ' + err.message);
    }
  }

  context.subscriptions.push(viewer);
  for (const action of ['enable', 'restore', 'status']) {
    context.subscriptions.push(vscode.commands.registerCommand(
      'codexVSCodeDiff.' + action, () => manage(action)));
  }
  context.subscriptions.push(vscode.extensions.onDidChange(() => void manage('startup')));
  void manage('startup');
  return {
    async openPatch(patch, selected, cwd) {
      if (state.get(stateKey) === false || vscode.env.remoteName || !vscode.workspace.isTrusted) return false;
      try {
        return await viewer.open(patch, selected, cwd);
      } catch {
        return false;
      }
    }
  };
}

module.exports = { activate };
