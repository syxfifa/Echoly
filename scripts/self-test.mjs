import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { Script, runInNewContext } from 'node:vm';
import { checkClassroom } from './classroom-self-test.mjs';
import { checkAutoHttps } from './auto-https-self-test.mjs';
import { importBook } from './import-book.mjs';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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
assert.match(catalogHtml, /src="theme\.js"/);
assert.match(catalogHtml, /href="playful\.css"/);
assert.ok(readFileSync(new URL('../catalog.css', import.meta.url), 'utf8').length > 0);
new Script(readFileSync(new URL('../catalog.js', import.meta.url), 'utf8'), { filename: 'catalog.js' });
const playfulCss = readFileSync(new URL('../playful.css', import.meta.url), 'utf8');
for (const theme of ['journal', 'blocks', 'chalk']) {
  assert.match(playfulCss, new RegExp(`data-palette="${theme}"`), `Missing ${theme} theme styles.`);
}
assert.match(playfulCss, /\.theme-switch/);
assert.match(playfulCss, /\.theme-picker/);
assert.match(playfulCss, /\.theme-toggle/);
assert.match(playfulCss, /\.study-more-toggle/);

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
const pronunciationIndex = JSON.parse(readFileSync(new URL('../data/pronunciation.json', import.meta.url), 'utf8'));
const pronunciationPack = readFileSync(new URL('../data/pronunciation.pack', import.meta.url));
const requiredClips = new Set([...entries, ...sentences].map((entry) => entry.audio));
entries.forEach((entry) => requiredClips.add(`slow-${entry.audio}`));
runInNewContext(readFileSync(new URL('../data/phonics.js', import.meta.url), 'utf8'), context);
runInNewContext(readFileSync(new URL('../data/pronunciation-timing.js', import.meta.url), 'utf8'), context);
const { parts, clip, pointClip, sequence, isLongPhrase, interval, splitRate, wholeRate } = context.EcholyPhonics;
assert.equal(splitRate, .55);
assert.equal(wholeRate, .9);
assert.equal(interval, .76);
const timedClips = new Set();
for (const entry of entries) {
  for (const mode of ['phonics', 'syllables']) {
    const words = parts(entry.english, mode);
    assert.equal(words.flat().map(({ text }) => text).join(''), entry.english);
    for (const word of words) {
      if (/[a-z0-9]/i.test(word.map(({ text }) => text).join(''))) {
        assert.ok(word.some(({ sound }) => sound), `Missing pronunciation in ${entry.english}`);
      }
    }
    const segments = words.flat().filter(({ sound }) => sound);
    for (const { sound } of segments) {
      requiredClips.add(clip(sound));
      requiredClips.add(pointClip(sound));
    }
    const track = sequence(entry.id, mode);
    requiredClips.add(track);
    if (!isLongPhrase(entry.english) && segments.length > 1) {
      const ends = context.ECHOLY_SPLIT_TIMINGS[track];
      assert.equal(ends?.length, segments.length);
      assert.ok(ends.every((end, index) => Math.round((end - (ends[index - 1] ?? 0)) * 1000) >= interval * 1000));
      timedClips.add(track);
    }
  }
}
const examplePhonics = parts('play football', 'phonics').flat().map(({ sound }) => sound).filter(Boolean);
assert.equal(examplePhonics.join(' '), 'pl eɪ f ʊ t b ɔl');
assert.deepEqual(new Set(Object.keys(pronunciationIndex)), requiredClips);
assert.deepEqual(new Set(Object.keys(context.ECHOLY_SPLIT_TIMINGS)), timedClips);
let audioOffset = 0;
for (const [offset, length] of Object.values(pronunciationIndex)) {
  assert.equal(offset, audioOffset);
  assert.ok(Number.isInteger(length) && length > 256 && offset + length <= pronunciationPack.length);
  assert.equal(pronunciationPack[offset], 0xff, 'Each bundled clip must start with an MP3 frame.');
  assert.equal(pronunciationPack[offset + 1] & 0xe0, 0xe0);
  audioOffset += length;
}
assert.equal(audioOffset, pronunciationPack.length);
function bundledClip(name) {
  const [offset, length] = pronunciationIndex[name];
  return pronunciationPack.subarray(offset, offset + length);
}
const longPhrase = entries.find(({ english }) => english === 'sweep the floor');
assert.equal(isLongPhrase(longPhrase.english), true);
assert.deepEqual(bundledClip(sequence(longPhrase.id, 'syllables')), bundledClip(longPhrase.audio));
assert.deepEqual(bundledClip(`slow-${longPhrase.audio}`), bundledClip(longPhrase.audio));
const shortPhrase = entries.find(({ english }) => english === 'play football');
assert.equal(isLongPhrase(shortPhrase.english), false);
assert.ok(bundledClip(sequence(shortPhrase.id, 'syllables')).length > bundledClip(shortPhrase.audio).length);
assert.deepEqual(bundledClip(`slow-${shortPhrase.audio}`), bundledClip(sequence(shortPhrase.id, 'syllables')));

const learnHtml = readFileSync(new URL('../learn.html', import.meta.url), 'utf8');
assert.match(learnHtml, /href="learn\.css"/);
assert.match(learnHtml, /src="theme\.js"/);
assert.match(learnHtml, /href="playful\.css"/);
assert.match(learnHtml, /data-view="tasks"/);
assert.match(learnHtml, /id="study-more-toggle"/);
assert.match(learnHtml, /href="teacher\.html"/);
assert.ok(readFileSync(new URL('../learn.css', import.meta.url), 'utf8').length > 0);
new Script(readFileSync(new URL('../theme.js', import.meta.url), 'utf8'), { filename: 'theme.js' });
assert.ok(playfulCss.length > 0);
for (const name of ['data/phonics.js', 'data/pronunciation-timing.js', 'progress.js', 'speech.js', 'recorder.js', 'student-sync.js', 'practice.js', 'student-tools.js', 'clipboard.js', 'learn.js', 'pwa.js']) {
  assert.ok(learnHtml.includes(`src="${name}" defer`));
  new Script(readFileSync(new URL('../' + name, import.meta.url), 'utf8'), { filename: name });
}
assert.match(catalogHtml, /src="speech\.js" defer/);
runInNewContext(readFileSync(new URL('../progress.js', import.meta.url), 'utf8'), context);
const { goal, open, storageFor, dateKey, normalize } = context.EcholyProgress;
assert.equal(dateKey(new Date(2026, 11, 3)), '2026-12-03');
assert.equal(normalize('  Let’s  go! '), "let's go!");
const reportDay = '2026-12-03';
const dailyStats = context.EcholyProgress.summarize(entries, [
  { kind: 'attempt-sentence', id: 1, day: reportDay, correct: false },
  { kind: 'sentence', id: 1, day: reportDay },
  { kind: 'spelling', id: 1, day: reportDay },
], reportDay).recent.at(-1);
assert.equal(dailyStats.practice, 2, 'Count each exercise once, including earlier records with only a completion.');
assert.equal(dailyStats.sentences, 1);
assert.equal(dailyStats.attempts, 1);
assert.equal(dailyStats.correct, 0);

const values = new Map();
const fakeBrowser = {
  localStorage: {
    get length() { return values.size; },
    key(index) { return [...values.keys()][index] ?? null; },
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, value); },
  },
};
const profile = { name: '测试学生', classCode: '四一' };
const createProgress = (learner = profile) => open(storageFor(fakeBrowser), 'grade4-upper', learner);
const progress = createProgress();
assert.equal(progress.snapshot(entries, '2026-12-03').next.id, 1);
for (let id = 1; id <= goal; id += 1) assert.equal(progress.complete('learn', id, '2026-12-03'), true);
assert.equal(progress.complete('learn', 1, '2026-12-03'), false);
assert.equal(progress.complete('learn', 1, '2026-12-04'), false);
assert.equal(createProgress().snapshot(entries, '2026-12-03').next, null, 'Daily limit survives reload.');
assert.equal(createProgress().snapshot(entries, '2026-12-04').next.id, goal + 1);
assert.deepEqual(Array.from(progress.snapshot(entries, '2026-12-04').due, (entry) => entry.id), [1, 2, 3]);
assert.equal(progress.complete('review', 1, '2026-12-04'), true);
assert.equal(progress.complete('review', 1, '2026-12-04'), false);
assert.equal(progress.snapshot(entries, '2026-12-05').due.some((entry) => entry.id === 1), false);
assert.equal(progress.snapshot(entries, '2026-12-06').due.some((entry) => entry.id === 1), true);
assert.equal(progress.complete('review', 1, '2026-12-06', 45, false), true);
assert.equal(progress.snapshot(entries, '2026-12-06').due.some((entry) => entry.id === 1), false);
assert.equal(progress.snapshot(entries, '2026-12-07').due.some((entry) => entry.id === 1), true);
assert.equal(progress.snapshot(entries, '2026-12-07').totalSeconds, 45);
progress.setGoal(5);
assert.equal(createProgress().snapshot(entries, '2026-12-03').dailyGoal, 5);
assert.equal(createProgress().snapshot(entries, '2026-12-03').next.id, 4);
progress.setReminder(false);
assert.equal(createProgress().reminder(), false);
const restored = createProgress({ ...profile, classCode: '另一设备' });
assert.equal(restored.mergeGoal(progress.goalSetting()), true);
assert.equal(restored.goal(), 5);
assert.equal(restored.mergeGoal({ count: 2, changedAt: 1 }), false);
assert.equal(restored.merge(progress.events()), true);
assert.equal(restored.merge(progress.events()), false);
assert.equal(restored.snapshot(entries, '2026-12-07').totalSeconds, 45);
const taskId = 'et_abcdefghijklmnopqrstuv';
assert.ok(restored.completeTask(taskId, 1, '2026-12-07'));
assert.ok(restored.hasTask(taskId, 1));
assert.equal(restored.completeTask(taskId, 1, '2026-12-08'), false);
for (const kind of ['spelling', 'sentence']) {
  assert.equal(progress.complete(kind, 1, '2026-12-04'), true);
  assert.equal(progress.complete(kind, 1, '2026-12-04'), false);
  assert.equal(createProgress().has(kind, 1, '2026-12-04'), true);
}
assert.equal(createProgress({ ...profile, classCode: '四二' }).snapshot(entries, '2026-12-04').known.length, 0);
const blocked = storageFor({ get localStorage() { throw new Error('Storage blocked'); } });
assert.equal(open(blocked, 'grade4-upper', profile).complete('learn', 1, '2026-12-03'), true);
assert.equal(blocked.available, false);
assert.equal(open(blocked, 'grade4-upper', profile).snapshot(entries, '2026-12-03').known.length, 1);
assert.equal(progress.attempt('spelling', 1, '2026-12-04', false), true);
assert.equal(progress.attempt('spelling', 1, '2026-12-04', true), false);
assert.equal(progress.snapshot(entries, '2026-12-04').attempts, 1);
assert.equal(progress.snapshot(entries, '2026-12-04').correct, 0);
const teacherHtml = readFileSync(new URL('../teacher.html', import.meta.url), 'utf8');
assert.match(teacherHtml, /src="clipboard\.js" defer/);
assert.match(teacherHtml, /src="teacher\.js" defer/);
assert.match(teacherHtml, /href="teacher\.css"/);
assert.match(teacherHtml, /src="theme\.js"/);
assert.match(teacherHtml, /href="playful\.css"/);
assert.ok(readFileSync(new URL('../teacher.css', import.meta.url), 'utf8').length > 0);
new Script(readFileSync(new URL('../teacher.js', import.meta.url), 'utf8'), { filename: 'teacher.js' });
const clipboardActions = [];
const copyContext = {
  navigator: {},
  document: { execCommand(command) { clipboardActions.push(command); return true; } },
};
runInNewContext(readFileSync(new URL('../clipboard.js', import.meta.url), 'utf8'), copyContext);
const copyField = {
  value: 'a'.repeat(64),
  focus() {},
  select() {},
  setSelectionRange(start, end) { clipboardActions.push([start, end]); },
};
assert.equal(await copyContext.copyEcholyField(copyField), true);
assert.deepEqual(clipboardActions.splice(0), [[0, 64], 'copy']);
copyContext.navigator.clipboard = { async writeText(value) { clipboardActions.push(value); } };
assert.equal(await copyContext.copyEcholyField(copyField), true);
assert.deepEqual(clipboardActions.splice(0), [copyField.value]);
copyContext.navigator.clipboard = { async writeText() { throw new Error('Clipboard denied'); } };
copyContext.document.execCommand = () => false;
assert.equal(await copyContext.copyEcholyField(copyField), false);
assert.deepEqual(clipboardActions, [[0, 64]]);
runInNewContext(readFileSync(new URL('../practice.js', import.meta.url), 'utf8'), context);
const { clue, missing } = context.EcholyQuiz.blanks('run fast');
assert.equal(clue, '_u_ f_s_');
assert.equal(missing, 'rnat');
assert.ok(context.EcholyQuiz.choices(entries[0], entries, 'english').some((item) => item.id === entries[0].id));
const noImageEntries = [
  { id: 1, english: 'welcome', chinese: '欢迎', illustration: '' },
  { id: 2, english: 'to', chinese: '向，朝', illustration: '' },
  { id: 3, english: 'school', chinese: '学校', illustration: '' },
  { id: 4, english: 'hi', chinese: '嗨', illustration: '' },
];
assert.equal(context.EcholyQuiz.choices(noImageEntries[0], noImageEntries, 'illustration').length, 4);
runInNewContext(readFileSync(new URL('../recorder.js', import.meta.url), 'utf8'), context);
assert.equal(context.scoreEcholyRecording(new Float32Array(8000), 8000, 'run fast').stars, 1);
const voiced = Float32Array.from({ length: 8000 }, (_, index) => index < 2000 || index >= 4000 && index < 6500 ? 0.3 : 0);
assert.equal(context.scoreEcholyRecording(voiced, 8000, 'run fast').stars, 3);
const worker = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
new Script(worker, { filename: 'sw.js' });
assert.ok(worker.includes(`echoly-shell-${versionLine}`));
assert.match(worker, /data\/books\.js/);
assert.match(worker, /theme\.js/);
assert.match(worker, /playful\.css/);

const booksContext = {};
runInNewContext(readFileSync(new URL('../data/books.js', import.meta.url), 'utf8'), booksContext);
assert.equal(booksContext.ECHOLY_BOOKS.defaultBookId, 'grade4-upper');
assert.equal(booksContext.ECHOLY_BOOKS.catalog.length, 8);
assert.equal(booksContext.EcholyBooks.readyBooks().length, 7);
assert.equal(booksContext.EcholyBooks.resolveBookId('grade3-upper'), 'grade3-upper');
assert.equal(booksContext.EcholyBooks.resolveBookId('grade3-lower'), 'grade3-lower');
assert.equal(booksContext.EcholyBooks.resolveBookId('grade4-lower'), 'grade4-lower');
assert.equal(booksContext.EcholyBooks.resolveBookId('grade5-upper'), 'grade5-upper');
assert.equal(booksContext.EcholyBooks.resolveBookId('grade5-lower'), 'grade5-lower');
assert.equal(booksContext.EcholyBooks.resolveBookId('grade6-upper'), 'grade6-upper');
assert.equal(booksContext.EcholyBooks.resolveBookId('grade6-lower'), 'grade4-upper');
runInNewContext(readFileSync(new URL('../data/books/grade3-upper.js', import.meta.url), 'utf8'), booksContext);
runInNewContext(readFileSync(new URL('../data/books/grade3-lower.js', import.meta.url), 'utf8'), booksContext);
runInNewContext(readFileSync(new URL('../data/books/grade4-lower.js', import.meta.url), 'utf8'), booksContext);
runInNewContext(readFileSync(new URL('../data/books/grade5-upper.js', import.meta.url), 'utf8'), booksContext);
runInNewContext(readFileSync(new URL('../data/books/grade5-lower.js', import.meta.url), 'utf8'), booksContext);
runInNewContext(readFileSync(new URL('../data/books/grade6-upper.js', import.meta.url), 'utf8'), booksContext);
const g3u = booksContext.EcholyBooks.get('grade3-upper');
assert.equal(g3u.units.length, 7);
assert.equal(g3u.entries.length, 208);
const g3l = booksContext.EcholyBooks.get('grade3-lower');
assert.equal(g3l.units.length, 6);
assert.equal(g3l.entries.length, 200);
const g4l = booksContext.EcholyBooks.get('grade4-lower');
assert.equal(g4l.units.length, 6);
assert.equal(g4l.entries.length, 111);
const g5u = booksContext.EcholyBooks.get('grade5-upper');
assert.equal(g5u.units.length, 6);
assert.equal(g5u.entries.length, 113);
const g5l = booksContext.EcholyBooks.get('grade5-lower');
assert.equal(g5l.units.length, 6);
assert.equal(g5l.entries.length, 107);
const g6u = booksContext.EcholyBooks.get('grade6-upper');
assert.equal(g6u.units.length, 6);
assert.equal(g6u.entries.length, 79);
for (const targetBook of [g3u, g3l, g4l, g5u, g5l, g6u]) {
  assert.ok(targetBook.sentences.length >= 60, `Expected sentences for ${targetBook.id}`);
  for (const entry of targetBook.entries) {
    for (const word of entry.english.split(/[\s-]+/)) {
      const cleaned = word.toLowerCase().replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
      if (!cleaned) continue;
      const parsed = context.EcholyPhonics.parts(cleaned, 'phonics')[0] || [];
      assert.ok(parsed.some((part) => part.sound), `Missing phonics for ${targetBook.id} word: ${cleaned}`);
    }
    for (const mode of ['phonics', 'syllables']) {
      for (const part of context.EcholyPhonics.parts(entry.english, mode).flat()) {
        if (!part.sound) continue;
        const primary = context.EcholyPhonics.pointClip(part.sound);
        if (Object.hasOwn(pronunciationIndex, primary)) continue;
        const fallbacks = context.EcholyPhonics.fallbackPointClips(part.sound, part.sounds);
        assert.ok(fallbacks.length > 0, `Missing fallback clips for ${targetBook.id} ${entry.english} (${mode}:${part.sound})`);
        for (const fb of fallbacks) {
          assert.ok(Object.hasOwn(pronunciationIndex, fb), `Missing atomic clip ${fb} for ${targetBook.id} ${entry.english} (${mode}:${part.sound})`);
        }
      }
    }
    if (entry.illustration && entry.illustration.startsWith('illustrations/')) {
      assert.ok(existsSync(new URL(`../data/${entry.illustration}`, import.meta.url)),
        `Missing local illustration ${entry.illustration} for ${targetBook.id} ${entry.english}`);
    }
  }
  if (targetBook.id !== 'grade4-upper') {
    assert.ok(targetBook.entries.every((e) => Boolean(e.illustration)),
      `${targetBook.id} must have local illustrations for all entries`);
  }
}
const importDir = mkdtempSync(join(tmpdir(), 'echoly-import-'));
try {
  const sampleCsv = join(importDir, 'sample.csv');
  const sampleOut = join(importDir, 'grade4-lower.js');
  writeFileSync(sampleCsv, [
    'unit,unitTitle,unitTitleZh,day,kind,english,chinese,syllables,keyword',
    'U1,Sample Unit,示例单元,1,word,run,跑,run,',
    'U1,Sample Unit,示例单元,1,phrase,run fast,跑得快,run-fast,',
    'U1,Sample Unit,示例单元,1,sentence,I can run fast.,我能跑得快。,,run fast',
  ].join('\n'), 'utf8');
  const imported = await importBook({ bookId: 'grade4-lower', inputPath: sampleCsv, outPath: sampleOut, source: '测试样本' });
  assert.equal(imported.units, 1);
  assert.equal(imported.entries, 2);
  assert.equal(imported.sentences, 1);
  assert.deepEqual(imported.missingPhonics, []);
  runInNewContext(readFileSync(sampleOut, 'utf8'), booksContext);
  assert.equal(booksContext.EcholyBooks.get('grade4-upper'), null);
} finally {
  rmSync(importDir, { recursive: true, force: true });
}
const manifest = JSON.parse(readFileSync(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
for (const icon of manifest.icons) assert.equal(readFileSync(new URL('../' + icon.src, import.meta.url))[0], 0x89);
const compose = readFileSync(new URL('../compose.yaml', import.meta.url), 'utf8');
const imageCompose = readFileSync(new URL('../compose.image.yaml', import.meta.url), 'utf8');
const directCompose = readFileSync(new URL('../compose.direct.yaml', import.meta.url), 'utf8');
const cloudflareCompose = readFileSync(new URL('../compose.cloudflare.yaml', import.meta.url), 'utf8');
const dockerfile = readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8');
assert.ok(compose.includes(`image: echoly:${versionLine}`));
assert.match(imageCompose, /image: "\$\{ECHOLY_IMAGE:\?[^}]+\}"/);
assert.equal(imageCompose.replace(/^    image: .*\r?\n/m, '').replace(/\r\n/g, '\n'),
  compose.replace(/^    image: .*\r?\n    build: .*\r?\n/m, '').replace(/\r\n/g, '\n'),
  'Source and image deployments must use the same runtime settings.');
assert.ok(dockerfile.includes(`org.opencontainers.image.version="${versionLine}"`));
assert.match(compose, /echoly-data:\/var\/lib\/echoly/);
assert.match(dockerfile, /HEALTHCHECK.*scripts\/healthcheck\.mjs/);
assert.match(dockerfile, /ENTRYPOINT.*scripts\/container-entrypoint\.sh/);
assert.match(directCompose, /image: ghcr\.io\/syxfifa\/echoly:latest/);
assert.match(directCompose, /\.\/echoly-data:\/var\/lib\/echoly/);
assert.ok(!directCompose.includes('${'), 'The direct deployment must resolve without an .env file.');
assert.match(cloudflareCompose, /"6565:6565"/);
assert.match(cloudflareCompose, /PORT: "6565"/);
assert.match(cloudflareCompose, /image: ghcr\.io\/syxfifa\/echoly-certbot:latest/);
assert.match(cloudflareCompose, /\.\/echoly-data:\/var\/lib\/echoly/);
assert.match(cloudflareCompose, /\.\/certbot-account:\/etc\/letsencrypt/);
assert.match(cloudflareCompose, /\.\/echoly-certs:\/run\/echoly-certs:ro/);
assert.match(cloudflareCompose, /\.\/echoly-certs:\/run\/echoly-certs\r?\n$/);
assert.ok(!cloudflareCompose.includes('${'), 'The Cloudflare deployment must resolve without an .env file.');
await checkClassroom();
await checkAutoHttps();

console.log(`Self-test passed (VERSION ${versionLine}).`);
