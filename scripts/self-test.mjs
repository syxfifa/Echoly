import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function parseVersion(version) {
  assert.match(version, /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/,
    'VERSION must use major.minor.patch with no leading zeroes.');
  return version.split('.').map((part) => BigInt(part));
}

const version = readFileSync(new URL('../VERSION', import.meta.url), 'utf8');
assert.match(version, /^[^\r\n]+\r?\n$/, 'VERSION must contain one line.');
const versionLine = version.replace(/\r?\n$/, '');
const currentVersion = parseVersion(versionLine);
const args = process.argv.slice(2);

if (args.length > 0) {
  assert.equal(args.length, 2);
  assert.equal(args[0], '--previous-version');
  const previousVersion = parseVersion(args[1]);
  const changed = currentVersion.findIndex((part, index) => part !== previousVersion[index]);
  assert.ok(changed !== -1 && currentVersion[changed] > previousVersion[changed],
    'Increment VERSION and stage the change before committing.');
}

console.log(`Self-test passed (VERSION ${versionLine}).`);
