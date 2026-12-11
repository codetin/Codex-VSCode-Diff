'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const backupSuffix = '.before-native-diff';
const clickMarker = '/*codex-vscode-diff:selection*/';

// The completed-turn list passes a path to its click handler, then discards it.
// Forward strings only: "view all" and in-progress cards may pass a UI event.
function withSelection(source) {
  if (source.includes(clickMarker)) return null;
  const handler = /([\w$]+)=>\{[^{};]{0,180}\.dispatchMessage\("show-diff",\{(?=unifiedDiff:[\w$]+\.unifiedDiff,)/g;
  let count = 0;
  const result = source.replace(handler, (match, arg) => {
    count++;
    return match + clickMarker + 'nativeDiffPath:typeof ' + arg + '==="string"?' + arg + ':void 0,';
  });
  return count ? result : null;
}

async function findWebview(root, readRegular) {
  const dir = path.join(root, 'webview', 'assets', 'async');
  let listing;
  try {
    listing = await fs.readdir(dir, {withFileTypes:true});
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (await fs.realpath(dir) !== dir) throw Error('Webview 目录路径发生变化。');
  const files = listing.filter(f => f.isFile()).map(f => f.name);
  const backups = files.filter(name => name.endsWith('.js' + backupSuffix));
  const known = files.filter(name => /^722849\.[\w-]+\.js$/.test(name));
  // Look up the already-patched chunk first. Avoid scanning translations on startup.
  const candidates = backups.length ? backups.map(name => name.slice(0, -backupSuffix.length))
    : [...known, ...files.filter(name => name.endsWith('.js') && !known.includes(name))];
  for (const name of candidates) {
    const entry = path.join(dir, name);
    const backup = entry + backupSuffix;
    const hasBackup = files.includes(name + backupSuffix);
    if (!hasBackup && !known.includes(name)) {
      const {size} = await fs.stat(entry);
      if (size < 15000 || size > 3000000) continue;
    }
    const current = await readRegular(entry);
    const original = hasBackup ? await readRegular(backup) : current;
    if (!original.includes('dispatchMessage("show-diff"') || !original.includes('modifiedClick:!0')) continue;
    const adapted = withSelection(original.toString('utf8'));
    if (!adapted || !Buffer.from(original.toString('utf8')).equals(original)) continue;
    const patched = Buffer.from(adapted);
    if (!current.equals(original) && !current.equals(patched)) {
      throw Error('Codex 文件列表与备份不一致，已保留现有修改。');
    }
    return { entry, backup, current, original, patched, hasBackup };
  }
  if (backups.length) throw Error('无法确认原来的文件列表备份，请核对 Codex 安装。');
  return null;
}

module.exports = { withSelection, findWebview };
