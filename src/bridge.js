'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

const { findWebview } = require('./webview');
const targetId = 'openai.chatgpt';
const manifest = require('../package.json');
const extensionId = manifest.publisher + '.' + manifest.name;
const previousId = 'localtools.codex-vscode-diff';
const legacyHash = 'fd2bddfc9e0ac88e97f178db49df5656952417bd9abdbd652059b09a784d39b6';
const legacyOriginal = 'd2214bfcfe5f313cc175500079e67f7d0b930d5b41d74c48779c3dcbc5fd28bb';
const marker = '/*codex-vscode-diff:v1*/';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

// Only bridge the known Codex panel entry. Leave the original method body in place.
function withBridge(source, id = extensionId, selection = true) {
  const matches = [...source.matchAll(/async showDiff\(([\w$]+),[\w$]+\)\{/g)];
  if (matches.length !== 1 || source.includes(marker)) return null;
  const match = matches[0];
  const start = match.index + match[0].length;
  const arg = match[1];
  const body = source.slice(start, start + 500).split('}async ')[0];
  if (!body.startsWith('this.diffPanel') || !body.includes('"Codex Diff"') ||
      !body.includes('this.showPanel("/diff",{unifiedDiff:' + arg + '.unifiedDiff,') ||
      !source.includes('case"show-diff":') || !/^[a-zA-Z_$][\w$]*$/.test(arg) ||
      ['require', 'nativeBridge', 'nativePatch'].includes(arg)) return null;

  // The export is resolved on each click. Disabled/missing/failed adapter -> stock panel.
  const hook = marker + 'try{' +
    'const nativePatch=' + arg + '.unifiedDiff;' +
    'const nativeBridge=require("vscode").extensions.getExtension("' + id + '");' +
    'if(nativeBridge&&(await nativeBridge.activate())?.openPatch&&' +
    'await nativeBridge.exports.openPatch(nativePatch' +
    (selection ? ',' + arg + '.nativeDiffPath,' + arg + '.cwd' : '') + '))return;' +
    '}catch{}';
  const result = source.slice(0, start) + hook + source.slice(start);
  if (!selection) return result;
  return result.replace(/(case"show-diff":\{this\.showDiff\(\{)(?=unifiedDiff:([\w$]+)\.unifiedDiff,)/,
    '$1nativeDiffPath:$2.nativeDiffPath,');
}

async function readRegular(file) {
  const info = await fs.lstat(file);
  if (!info.isFile() || info.size > 32 * 1024 * 1024) throw Error('入口或备份文件类型、大小异常');
  return fs.readFile(file);
}

async function inspect(target) {
  if (!target || target.id.toLowerCase() !== targetId || target.extensionUri.scheme !== 'file') {
    throw Error('请先在本机安装并启用 OpenAI 的 Codex 扩展。');
  }
  const root = await fs.realpath(target.extensionPath);
  const entry = path.join(root, 'out', 'extension.js');
  if (path.resolve(root, target.packageJSON.main || '') !== entry ||
      await fs.realpath(entry) !== entry) throw Error('Codex 入口位置不受支持，已跳过。');

  const backup = entry + '.before-native-diff';
  const current = await readRegular(entry);
  let original;
  try {
    original = await readRegular(backup);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const hasBackup = !!original;
  original ??= current;
  const source = original.toString('utf8');
  const adapted = withBridge(source);
  if (!adapted || !Buffer.from(source).equals(original)) {
    throw Error('未识别这个 Codex 版本的 Diff 入口，保留现有文件。');
  }
  const patched = Buffer.from(adapted);
  let state;
  if (current.equals(original)) state = 'original';
  else if (current.equals(patched)) state = 'enabled';
  else if (hasBackup && [previousId, extensionId].some(id =>
    current.equals(Buffer.from(withBridge(source, id, false))))) state = 'legacy';
  else if (digest(current) === legacyHash && digest(original) === legacyOriginal) state = 'legacy';
  else throw Error('入口与备份不匹配，已停止以保护其他修改。');
  const webview = await findWebview(root, readRegular);
  const selection = !!webview && adapted.includes('this.showDiff({nativeDiffPath:');
  return { entry, backup, current, original, patched, state, hasBackup, webview, selection };
}

async function writeChange(info, enable) {
  const { entry, backup, original, current, patched } = info;
  const desired = enable ? patched : original;
  if (current.equals(desired)) return false;
  const { mode } = await fs.stat(entry);
  if (!info.hasBackup) {
    await fs.writeFile(backup, original, { flag: 'wx', mode: mode & 0o777 });
  }
  const temp = entry + '.' + randomUUID() + '.tmp';
  try {
    await fs.writeFile(temp, desired, { flag: 'wx', mode: mode & 0o777 });
    if (!(await readRegular(backup)).equals(original) || !(await readRegular(entry)).equals(current)) {
      throw Error('接入期间文件发生变化，请重新检查状态。');
    }
    await fs.rename(temp, entry);
  } finally {
    await fs.unlink(temp).catch(() => {});
  }
  return true;
}

async function apply(target, enable, info) {
  info ??= await inspect(target);
  const chunk = info.webview;
  const changeWebview = chunk && (!enable || info.selection);
  const changed = await writeChange(info, enable);
  try {
    const webChanged = changeWebview && await writeChange(chunk, enable);
    return Boolean(changed || webChanged);
  } catch (error) {
    // Preserve the exact previous bridge, including an older installed version.
    if (changed) {
      const current = enable ? info.patched : info.original;
      await writeChange({ ...info, current, patched:info.current, hasBackup:true }, true);
    }
    throw error;
  }
}

module.exports = { targetId, withBridge, inspect, apply };
