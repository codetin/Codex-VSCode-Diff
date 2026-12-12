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

// The single-file card has no separate row. Its header and the review button
// both pass the same optional path, but only the header acts as the file name.
function patchHeader(before, after, handler, rowCall) {
  const header = /onClick:\(\)=>\{([\w$]+)\(([\w$]+)\?\.path\)\}/.exec(after.slice(0, 600));
  if (!header || header[1] !== handler) return after;
  const single = header[2];
  const definitions = before.matchAll(/(?:^|[^\w$])([\w$]+)=1===[\w$]+\?[\w$]+\.files\[0\]:void 0/g);
  if (![...definitions].some(match => match[1] === single)) return after;
  const original = handler + '(' + single + '?.path)';
  if (!after.slice(header.index, header.index + 4000).includes('.stopPropagation(),' + original)) return after;
  const updated = 'onClick:nativeDiffEvent=>{' + single + '?.path&&!nativeDiffEvent?.metaKey&&!nativeDiffEvent?.ctrlKey?' +
    rowCall(single + '.path') + ':' + original + '}';
  return after.slice(0, header.index) + updated + after.slice(header.index + header[0].length);
}

// Reuse the resolver Codex uses for Ctrl/Cmd-click. The old row-only
// transformation is also needed to verify an existing 1.1.0 installation.
function withFileRows(source, includeHeader = true) {
  const dispatch = /nativeDiffPath:typeof ([\w$]+)==="string"\?\1:void 0,unifiedDiff:/g;
  for (const match of source.matchAll(dispatch)) {
    const start = match.index;
    const tail = source.slice(start, start + 1000);
    const resolver = /modifiedClick:!0,openInSidePanel:!0,path:([\w$]+)\([\w$]+\)/.exec(tail);
    if (!resolver || tail.slice(0, resolver.index).includes('dispatchMessage(')) continue;
    const row = /\(([\w$]+),([\w$]+)\)=>\{\2\.metaKey\|\|\2\.ctrlKey\?[\w$]+\(\1\):([\w$]+)\(\1\)\}/.exec(tail);
    if (!row || row.index < resolver.index) continue;
    const [, file, , handler] = row;
    const value = match[0].replace(':void 0,', ':' + match[1] + '?.nativeDiffRow,');
    // A resolver failure must leave the normal diff action available.
    function rowCall(name) {
      const resolve = '(()=>{try{return ' + resolver[1] + '(' + name + ')}catch{return null}})()';
      return handler + '({nativeDiffRow:{path:' + name + ',file:' + resolve + '}})';
    }
    const updated = row[0].replace(':' + handler + '(' + file + ')', () => ':' + rowCall(file));
    const after = source.slice(start + row.index + row[0].length);
    const before = source.slice(Math.max(0, start - 6000), start);
    return source.slice(0, start) + value + tail.slice(match[0].length, row.index)
      + updated + (includeHeader ? patchHeader(before, after, handler, rowCall) : after);
  }
  return source;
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
    const rows = withFileRows(adapted);
    const patched = Buffer.from(rows);
    // Accept only exact prior patches generated from the verified backup.
    if (!current.equals(original) && !current.equals(patched) && !current.equals(Buffer.from(adapted)) &&
        !current.equals(Buffer.from(withFileRows(adapted, false)))) {
      throw Error('Codex 文件列表与备份不一致，已保留现有修改。');
    }
    return { entry, backup, current, original, patched, hasBackup, fileRows: rows !== adapted };
  }
  if (backups.length) throw Error('无法确认原来的文件列表备份，请核对 Codex 安装。');
  return null;
}

module.exports = { withSelection, withFileRows, findWebview };
