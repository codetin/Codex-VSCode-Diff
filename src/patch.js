'use strict';

function filename(raw, prefix) {
  let name = raw.split('\t')[0];
  if (name.startsWith('"')) {
    // Git quotes non-ASCII paths as octal UTF-8 bytes.
    name = JSON.parse(name.replace(/(?:\\[0-3][0-7]{2})+/g, seq =>
      JSON.stringify(Buffer.from(seq.match(/[0-3][0-7]{2}/g).map(x => parseInt(x, 8))).toString('utf8')).slice(1,-1)));
  }
  if (name === '/dev/null') return null;
  if (name.startsWith(prefix)) name = name.slice(2);
  if (!name || name.includes('\\') || /[\0\r\n]/.test(name) || name.split('/').includes('..')) throw Error('invalid path');
  return name;
}
function parse(patch) {
  if (typeof patch !== 'string' || !patch || patch.length > 12 * 1024 * 1024) return [];
  // Avoid huge line arrays in the shared extension host.
  let lineCount = 0;
  for (let i = 0; i < patch.length; i++) {
    if (patch.charCodeAt(i) === 10 && ++lineCount > 150000) return [];
  }
  const lines = patch.replace(/\r\n/g,'\n').split('\n');
  const files = [];
  let i = 0, pending = false;
  while (i < lines.length) {
    const line = lines[i++];
    if (line.startsWith('diff --git ')) {
      if (pending) return [];
      pending = true;
      continue;
    }
    if (!line || /^(index |new file mode |deleted file mode |similarity index |rename (from|to) )/.test(line)) continue;
    if (!line.startsWith('--- ') || !lines[i]?.startsWith('+++ ')) return [];
    const oldName = filename(line.slice(4),'a/');
    const newName = filename(lines[i++].slice(4),'b/');
    if (!oldName && !newName) return [];
    pending = false;
    const before = [], after = [];
    let count = 0;
    while (lines[i]?.startsWith('@@ ')) {
      const header = lines[i++];
      const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(header);
      if (!m) return [];
      let a = Number(m[2] ?? 1), b = Number(m[4] ?? 1);
      if (!a && !b) return [];
      if (oldName && newName) {
        before.push(header+'\n');
        after.push(header+'\n');
      }
      count++;
      let sign;
      while (a || b) {
        const row = lines[i++];
        if (!row || ![' ','+','-'].includes(row[0])) return [];
        sign = row[0];
        const body = row.slice(1)+'\n';
        if (sign !== '+') { if (--a < 0) return []; before.push(body); }
        if (sign !== '-') { if (--b < 0) return []; after.push(body); }
        if (lines[i] === '\\ No newline at end of file') {
          i++;
          if (sign !== '+') before[before.length-1] = row.slice(1);
          if (sign !== '-') after[after.length-1] = row.slice(1);
        }
      }
    }
    if (!count || files.length >= 1000 || (!oldName && before.length) || (!newName && after.length)) return [];
    files.push({oldName,newName,before:before.join(''),after:after.join('')});
  }
  return pending ? [] : files;
}
module.exports = { parse };
