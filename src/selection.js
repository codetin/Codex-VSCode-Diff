'use strict';

const path = require('node:path');

// Preserve a repository-relative path. Never access the file system for a click.
function normalize(value) {
  if (typeof value !== 'string' || !value) return '';
  return path.posix.normalize(value.replaceAll('\\', '/')).normalize('NFC');
}

function selectedIndex(files, selected, cwd) {
  const file = normalize(selected);
  if (!file) return -1;
  const root = normalize(cwd).replace(/\/$/, '');
  const names = files.map(f => [f.newName, f.oldName].filter(Boolean).map(normalize));
  const exact = new Set([file]);
  if (root && file.startsWith(root + '/')) exact.add(file.slice(root.length + 1));
  if (root && !/^(?:\/|[a-z]:\/)/i.test(file)) exact.add(root + '/' + file);
  const unique = predicate => {
    const matches = [];
    names.forEach((pair, index) => { if (pair.some(predicate)) matches.push(index); });
    return matches.length > 1 ? -2 : matches[0] ?? -1;
  };
  // Both sides of a rename are valid. A bare basename must be unique.
  const next = unique(name => exact.has(name));
  if (next !== -1) return next;
  const suffix = unique(name => file.endsWith('/' + name) || name.endsWith('/' + file));
  if (suffix !== -1) return suffix;
  if (/^[a-z]:\//i.test(file) || process.platform === 'win32') {
    const lower = [...exact].map(x => x.toLowerCase());
    return unique(name => lower.includes(name.toLowerCase()));
  }
  return -1;
}

module.exports = { selectedIndex };
