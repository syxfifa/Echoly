import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Script, runInNewContext } from 'node:vm';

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

const previewHtml = readFileSync(new URL('../design/index.html', import.meta.url), 'utf8');
assert.match(previewHtml, /href="preview\.css"/, 'The UI preview must load its stylesheet.');
assert.match(previewHtml, /src="preview\.js"/, 'The UI preview must load its script.');
assert.ok(readFileSync(new URL('../design/preview.css', import.meta.url), 'utf8').length > 0);
new Script(readFileSync(new URL('../design/preview.js', import.meta.url), 'utf8'), { filename: 'design/preview.js' });

const catalogHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
assert.match(catalogHtml, /src="data\/grade4-upper\.js" defer[\s\S]*src="catalog\.js" defer/);
assert.match(catalogHtml, /href="catalog\.css"/);
assert.ok(readFileSync(new URL('../catalog.css', import.meta.url), 'utf8').length > 0);
new Script(readFileSync(new URL('../catalog.js', import.meta.url), 'utf8'), { filename: 'catalog.js' });

const context = {};
runInNewContext(readFileSync(new URL('../data/grade4-upper.js', import.meta.url), 'utf8'), context);
const { units, entries, sentences } = context.ECHOLY_GRADE4_UPPER;
const expectedCounts = [23, 33, 33, 24, 45, 35];
assert.equal(units.length, expectedCounts.length);
assert.equal(entries.length, 193);
assert.equal(sentences.length, 208);
const unitById = new Map(units.map((unit, index) => {
  assert.equal(unit.id, `U${index + 1}`);
  assert.equal(entries.filter((entry) => entry.unit === unit.id).length, expectedCounts[index]);
  return [unit.id, unit];
}));

entries.forEach((entry, index) => {
  assert.equal(entry.id, index + 1, 'Preserve source order and unique word IDs.');
  assert.ok(entry.syllables && entry.phonics.length > 0);
  assert.match(entry.illustration, /^https:\/\/workbuddy-space-static\.codebuddy\.work\/image\//);
});
for (const entry of [...entries, ...sentences]) {
  const unit = unitById.get(entry.unit);
  assert.ok(unit && Number.isInteger(entry.day) && entry.day >= unit.firstDay && entry.day <= unit.lastDay);
  assert.ok(entry.english && entry.chinese);
  assert.match(entry.audio, /^[\w.-]+\.mp3$/i);
}

console.log(`Self-test passed (VERSION ${versionLine}).`);
