import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { runInNewContext } from 'node:vm';
import { createApp } from '../server.mjs';
import { backup, restore } from './data.mjs';

export async function checkClassroom() {
  const folder = await mkdtemp(join(tmpdir(), 'echoly-classroom-'));
  const dataPath = join(folder, 'state.json');
  const backupPath = join(folder, 'backup.json');
  const invalidPath = join(folder, 'invalid.json');
  let priorStatePath;
  const teachers = { alpha: 'test-alpha-123', beta: 'test-beta-123' };
  const now = () => new Date(2026, 11, 4, 12);
  let server;
  let origin;
  async function start() {
    server = await createApp({ teachers, dataPath, now, publicUrl: 'https://study.example.com/' });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
  }
  async function stop() {
    if (!server?.listening) return;
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
  async function request(path, { payload, method, cookie, status = 200 } = {}) {
    const headers = {};
    if (payload !== undefined) headers['Content-Type'] = 'application/json';
    if (cookie) headers.Cookie = cookie;
    const response = await fetch(origin + path, {
      method: method || (payload !== undefined ? 'POST' : 'GET'),
      headers,
      body: payload !== undefined ? JSON.stringify(payload) : undefined,
    });
    const content = await response.json();
    assert.equal(response.status, status, `${path}: ${JSON.stringify(content)}`);
    return { content, cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }
  async function login(username) {
    const { cookie } = await request('/api/teacher/login', { payload: { username, password: teachers[username] } });
    assert.match(cookie, /^echoly_teacher=/);
    return cookie;
  }
  try {
    await start();
    const health = (await request('/healthz')).content;
    assert.equal(health.status, 'ok');
    assert.equal(health.version, (await readFile(new URL('../VERSION', import.meta.url), 'utf8')).trim());
    const page = await fetch(origin + '/teacher.html');
    assert.equal(page.status, 200);
    await page.text();
    const audioUrl = origin + '/pronunciation/run-fast-7a58d7.mp3';
    const phonicsScript = await fetch(origin + '/data/phonics.js');
    assert.equal(phonicsScript.status, 200);
    await phonicsScript.text();
    const timingScript = await fetch(origin + '/data/pronunciation-timing.js');
    assert.equal(timingScript.status, 200);
    assert.match(await timingScript.text(), /ECHOLY_SPLIT_TIMINGS/);
    for (const clip of ['sound-28a.mp3', 'break-phonics-5.mp3', 'break-syllables-5.mp3']) {
      const response = await fetch(origin + '/pronunciation/' + clip, { method: 'HEAD' });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'audio/mpeg');
    }
    const audio = await fetch(audioUrl);
    assert.equal(audio.headers.get('content-type'), 'audio/mpeg');
    const bytes = new Uint8Array(await audio.arrayBuffer());
    assert.ok(bytes.length > 256);
    const sample = await fetch(audioUrl, { headers: { Range: 'bytes=0-1' } });
    assert.equal(sample.status, 206);
    assert.equal(sample.headers.get('content-range'), `bytes 0-1/${bytes.length}`);
    assert.deepEqual(new Uint8Array(await sample.arrayBuffer()), bytes.slice(0, 2));
    const head = await fetch(audioUrl, { method: 'HEAD' });
    assert.equal(head.headers.get('content-length'), String(bytes.length));
    const invalidRange = await fetch(audioUrl, { headers: { Range: 'bytes=99999999-' } });
    assert.equal(invalidRange.status, 416);
    assert.equal((await fetch(origin + '/pronunciation/pronunciation.pack')).status, 404);
    await request('/server.mjs', { status: 404 });
    await request('/api/classes', { status: 401 });
    await request('/api/teacher/login', { payload: { username: 'alpha', password: 'wrong-pass' }, status: 401 });
    let alpha = await login('alpha');
    const beta = await login('beta');
    const { content: classroom } = await request('/api/classes', { payload: { name: '四年级一班' }, cookie: alpha, status: 201 });
    const listing = `/api/classes/${classroom.code}/students`;
    const tasksPath = `/api/classes/${classroom.code}/tasks`;
    assert.equal((await request('/api/classes', { cookie: beta })).content.classes.length, 0);
    await request(listing, { cookie: beta, status: 404 });
    const guest = { classCode: classroom.code, deviceKey: 'a'.repeat(64), name: '同名学生' };
    const events = [
      { kind: 'learn', id: 1, day: '2026-12-03', seconds: 120 },
      { kind: 'learn', id: 2, day: '2026-12-03' },
      { kind: 'review', id: 1, day: '2026-12-04' },
      { kind: 'attempt-spelling', id: 1, day: '2026-12-03', correct: false },
      { kind: 'spelling', id: 1, day: '2026-12-03' },
      { kind: 'attempt-sentence', id: 1, day: '2026-12-04', correct: true },
      { kind: 'sentence', id: 1, day: '2026-12-04' },
    ];
    await request('/api/student/sync', { payload: { ...guest, events: [...events, { ...events[0], id: -1 }] }, status: 400 });
    const send = (deviceKey, updates) => request('/api/student/sync', { payload: { ...guest, deviceKey, events: updates } });
    await Promise.all([send(guest.deviceKey, events), send(guest.deviceKey, events), send('b'.repeat(64), [])]);
    let result = (await request(listing, { cookie: alpha })).content.students;
    assert.equal(result.length, 2);
    assert.equal(new Set(result.map((student) => student.id)).size, 2);
    const first = result.find((entry) => entry.learned.length);
    assert.equal(first.todayStatus, 'active');
    assert.equal(result.find((entry) => entry.learned.length === 0).todayStatus, 'inactive');
    assert.equal(first.name, '同名学生');
    assert.equal(first.learned.length, 2);
    assert.equal(first.units[0].learned, 2);
    assert.equal(first.due, 1);
    assert.equal(first.correctRate, 50);
    assert.equal(first.spelling, 1);
    assert.equal(first.sentences, 1);
    assert.equal(first.minutes, 2);
    assert.equal(first.sentenceAttempts, 1);
    assert.equal(first.sentenceCorrect, 1);
    assert.equal(first.reviews, 1);
    assert.equal('identity' in first, false);
    assert.match(first.code, /^[2-9A-HJ-NP-Z]{8}$/);
    assert.equal(new Set(result.map((student) => student.code)).size, 2);
    assert.equal((await request('/api/student/sync', { payload: { ...guest, events: [], resume: true } })).content.duplicateName, true);
    const resumedByCode = await request('/api/student/sync', {
      payload: { classCode: classroom.code, deviceKey: 'e'.repeat(64), studentCode: first.code, events: [], resume: true },
    });
    assert.equal(resumedByCode.content.name, first.name);
    assert.equal(resumedByCode.content.studentCode, first.code);
    assert.equal(resumedByCode.content.events.length, events.length);
    await request('/api/student/sync', {
      payload: { classCode: classroom.code, deviceKey: 'e'.repeat(64), studentCode: 'invalid', events: [], resume: true },
      status: 400,
    });
    await request('/api/student/sync', {
      payload: { classCode: classroom.code, deviceKey: 'e'.repeat(64), studentCode: 'ZZZZZZZZ', events: [], resume: true },
      status: 404,
    });
    await request('/api/student/sync', { payload: { ...guest, deviceKey: 'c'.repeat(64), events: [], resume: true }, status: 404 });
    const pulled = (await request('/api/student/sync', { payload: { ...guest, events: [], resume: true } })).content.events;
    assert.equal(pulled.length, events.length);
    assert.equal(pulled.find((event) => event.kind === 'learn').seconds, 120);
    const continuedByCode = await request('/api/student/sync', {
      payload: { ...guest, deviceKey: 'e'.repeat(64), studentCode: first.code, events: [] },
    });
    assert.equal(continuedByCode.content.studentCode, first.code);
    assert.equal((await request(listing, { cookie: alpha })).content.students.length, 2);
    assert.deepEqual((await request('/api/classes/compare', { cookie: alpha })).content.classes,
      [{ name: '四年级一班', bookId: 'grade4-upper', count: 2, average: 1 }]);
    assert.deepEqual((await request('/api/classes/compare', { cookie: beta })).content.classes, []);
    const personal = { ...guest, classCode: '', deviceKey: 'd'.repeat(64) };
    await request('/api/student/sync', { payload: { ...personal, events } });
    const privateEvents = (await request('/api/student/sync', { payload: { ...personal, events: [], resume: true } })).content.events;
    assert.equal(privateEvents.length, events.length);
    assert.equal((await request(listing, { cookie: alpha })).content.students.length, 2);
    await request('/api/student/sync', { payload: { ...personal, classCode: classroom.code, events: [], resume: true }, status: 404 });
    await backup(dataPath, backupPath);
    await assert.rejects(() => backup(dataPath, backupPath), { code: 'EEXIST' });
    await request('/api/classes', { payload: { name: '备份以后建立的班级' }, cookie: alpha, status: 201 });
    await request('/api/teacher/logout', { payload: {}, cookie: alpha });
    await request(listing, { cookie: alpha, status: 401 });
    await stop();
    await writeFile(invalidPath, JSON.stringify({ classes: null }));
    await assert.rejects(() => restore(dataPath, invalidPath), /Echoly/);
    assert.match(await readFile(dataPath, 'utf8'), /备份以后建立的班级/);
    priorStatePath = await restore(dataPath, '-', Readable.from([await readFile(backupPath)]));
    assert.match(await readFile(priorStatePath, 'utf8'), /备份以后建立的班级/);
    await start();
    alpha = await login('alpha');
    assert.equal((await request('/api/classes', { cookie: alpha })).content.classes.length, 1);
    result = (await request(listing, { cookie: alpha })).content.students;
    assert.deepEqual(result.find((entry) => entry.id === first.id), first, 'Persist class records across restarts.');
    const second = { ...guest, deviceKey: 'b'.repeat(64) };
    const goal = { count: 1, changedAt: 10 };
    await request('/api/student/sync', { payload: { ...second, goal, events: [{ kind: 'learn', id: 1, day: '2026-12-04' }] } });
    const staleGoal = { count: 5, changedAt: 5 };
    assert.deepEqual((await request('/api/student/sync', { payload: { ...second, events: [], goal: staleGoal } })).content.goal, goal);
    assert.deepEqual((await request('/api/student/sync', { payload: { ...second, events: [], resume: true } })).content.goal, goal);
    result = (await request(listing, { cookie: alpha })).content.students;
    assert.equal(result.find((entry) => entry.id !== first.id).todayStatus, 'complete');
    const spec = { unit: 'U1', mode: 'wordMeaning', count: 2, due: '2026-12-05' };
    await request(tasksPath, { cookie: beta, status: 401 });
    await request(tasksPath, { cookie: alpha, payload: { ...spec, mode: ['wordMeaning'] }, status: 400 });
    const { content: { task } } = await request(tasksPath, { cookie: alpha, payload: spec, status: 201 });
    const publicPath = `/api/study-tasks/${classroom.code}/${task.id}`;
    assert.deepEqual((await request(publicPath)).content.task, task);
    const taskList = await request(`/api/study-tasks/${classroom.code}`);
    assert.equal(taskList.content.className, '四年级一班');
    assert.deepEqual(taskList.content.tasks, [task]);
    await request('/api/study-tasks/ec_zzzzzzzzzzzzzzzzzzzzzz', { status: 404 });
    const taskEvents = task.items.map((id) => ({ kind: 'assignment', task: task.id, id, day: '2026-12-04' }));
    const rejected = await request('/api/student/sync', { payload: { ...guest, events: [{ ...taskEvents[0], day: '2026-12-06' }] } });
    assert.equal(rejected.content.rejectedTasks, true);
    assert.equal(rejected.content.events.length, 0);
    await send(guest.deviceKey, taskEvents);
    await send(guest.deviceKey, taskEvents);
    const report = (await request(tasksPath, { cookie: alpha })).content.tasks[0];
    assert.equal(report.completed, 1);
    assert.equal(report.total, 2);
    await stop();
    await start();
    assert.deepEqual((await request(publicPath)).content.task, task, 'Persist assignments through restart.');

    const clientContext = {
      crypto: webcrypto,
      fetch: (url, options) => fetch(origin + '/' + String(url).replace(/^\/+/, ''), options),
      setTimeout,
      clearTimeout,
      AbortController,
    };
    runInNewContext(await readFile(new URL('../progress.js', import.meta.url), 'utf8'), clientContext);
    runInNewContext(await readFile(new URL('../student-sync.js', import.meta.url), 'utf8'), clientContext);
    assert.equal(clientContext.normalizeEcholyStudentCode(' abcd-2345 '), 'ABCD2345');
    assert.equal(clientContext.isEcholyStudentCode('abcd-2345'), true);
    assert.equal(clientContext.isEcholyStudentCode('01IOABCD'), false);
    const makeStore = () => {
      const map = new Map();
      return clientContext.EcholyProgress.storageFor({
        localStorage: {
          get length() { return map.size; },
          key: (index) => [...map.keys()][index] ?? null,
          getItem: (key) => map.get(key) ?? null,
          setItem: (key, value) => map.set(key, value),
        },
      });
    };
    const newDeviceStore = makeStore();
    const formattedCode = `${first.code.slice(0, 4).toLowerCase()}-${first.code.slice(4).toLowerCase()}`;
    const restoredClient = await clientContext.restoreEcholyStudent(
      newDeviceStore, classroom.code, '', formattedCode,
      (resolvedName) => clientContext.EcholyProgress.open(newDeviceStore, 'grade4-upper', { classCode: classroom.code, name: resolvedName }),
    );
    assert.equal(restoredClient.name, first.name);
    assert.equal(restoredClient.studentCode, first.code);
    assert.equal(restoredClient.duplicateName, true);
    assert.equal(restoredClient.progress.hasTask(task.id, task.items[0]), true);
    assert.equal(clientContext.getEcholyStudentCode(newDeviceStore, classroom.code, restoredClient.name), first.code);
    assert.equal(clientContext.hasEcholyDuplicateName(newDeviceStore, classroom.code, restoredClient.name), true);
    let latestStatus = '';
    const clientSync = clientContext.createEcholyStudentSync({
      store: newDeviceStore, classCode: classroom.code, name: restoredClient.name, progress: restoredClient.progress,
      setStatus(text) { latestStatus = text; },
    });
    restoredClient.progress.complete('learn', 3, '2026-12-04', 35);
    await clientSync.flush();
    clientSync.stop();
    assert.match(latestStatus, /进度已同步/);
    alpha = await login('alpha');
    const afterClientSyncPayload = (await request(listing, { cookie: alpha })).content;
    const afterClientSync = afterClientSyncPayload.students;
    assert.equal(afterClientSync.length, 2, 'Syncing from a restored device must not create a duplicate student.');
    assert.equal(afterClientSync.find((entry) => entry.id === first.id).learned.length, 3);
    assert.equal(afterClientSync.find((entry) => entry.id === first.id).seconds, 155);
    assert.equal(afterClientSyncPayload.mistakes[0]?.id, 1);
    assert.equal(afterClientSyncPayload.mistakes[0]?.wrong, 1);
    assert.equal(afterClientSyncPayload.mistakes[0]?.errorRate, 100);

    await request(tasksPath, {
      cookie: alpha,
      payload: { unit: 'U1', mode: 'wordMeaning', due: '2026-12-06', items: [1, 999] },
      status: 400,
    });
    const customTask = (await request(tasksPath, {
      cookie: alpha,
      payload: { unit: 'U1', mode: 'wordMeaning', due: '2026-12-06', items: [2, 3], note: '先跟读再做题', shuffle: true },
      status: 201,
    })).content.task;
    assert.deepEqual(customTask.items, [2, 3]);
    assert.equal(customTask.note, '先跟读再做题');
    assert.equal(customTask.shuffle, true);
    const taskDetailsList = (await request(tasksPath, { cookie: alpha })).content.tasks;
    const customSummary = taskDetailsList.find((entry) => entry.id === customTask.id);
    assert.equal(customSummary.details.completedStudents.length, 0);
    assert.equal(customSummary.details.pendingStudents.length, 2);
    await request(`/api/classes/${classroom.code}/tasks/${customTask.id}`, { method: 'DELETE', cookie: alpha });

    const sessionInfo = (await request('/api/teacher/session', { cookie: alpha })).content;
    assert.equal(sessionInfo.publicUrl, 'https://study.example.com');
    const classList = (await request('/api/classes', { cookie: alpha })).content;
    assert.equal(classList.publicUrl, 'https://study.example.com');

    const betaSession = await login('beta');
    await request(`/api/classes/${classroom.code}`, { method: 'PATCH', payload: { name: '越权改名' }, cookie: betaSession, status: 404 });
    const renamedClass = (await request(`/api/classes/${classroom.code}`, {
      method: 'PATCH', payload: { name: '四年级实验班', archived: true }, cookie: alpha,
    })).content;
    assert.equal(renamedClass.name, '四年级实验班');
    assert.equal(renamedClass.archived, true);
    assert.deepEqual((await request('/api/classes/compare', { cookie: alpha })).content.classes, []);
    await request(`/api/classes/${classroom.code}`, { method: 'PATCH', payload: { archived: false }, cookie: alpha });
    assert.equal((await request('/api/classes/compare', { cookie: alpha })).content.classes.length, 1);

    await request(`/api/classes/${classroom.code}/students/${first.id}`, {
      method: 'PATCH', payload: { name: '越权学生' }, cookie: betaSession, status: 404,
    });
    const renamedStudent = (await request(`/api/classes/${classroom.code}/students/${first.id}`, {
      method: 'PATCH', payload: { name: '王小明（1号）' }, cookie: alpha,
    })).content.student;
    assert.equal(renamedStudent.name, '王小明（1号）');
    const syncAfterRename = (await request('/api/student/sync', {
      payload: { ...guest, deviceKey: 'e'.repeat(64), studentCode: first.code, events: [] },
    })).content;
    assert.equal(syncAfterRename.name, '王小明（1号）');

    await request(`/api/classes/${classroom.code}/tasks/${task.id}`, {
      method: 'PATCH', payload: { due: '2026-12-01' }, cookie: alpha, status: 400,
    });
    const updatedTask = (await request(`/api/classes/${classroom.code}/tasks/${task.id}`, {
      method: 'PATCH', payload: { due: '2026-12-10' }, cookie: alpha,
    })).content.task;
    assert.equal(updatedTask.due, '2026-12-10');
    await request(`/api/classes/${classroom.code}/tasks/${task.id}`, { method: 'DELETE', cookie: alpha });
    assert.equal((await request(`/api/study-tasks/${classroom.code}`)).content.tasks.length, 0);
    await request(publicPath, { status: 404 });

    const secondStudent = afterClientSync.find((entry) => entry.id !== first.id);
    await request(`/api/classes/${classroom.code}/students/${secondStudent.id}`, { method: 'DELETE', cookie: alpha });
    assert.equal((await request(listing, { cookie: alpha })).content.students.length, 1);

    const booksResp = await request('/api/books');
    assert.equal(booksResp.content.defaultBookId, 'grade4-upper');
    assert.equal(booksResp.content.books.length, 8);
    assert.equal(booksResp.content.books.filter((b) => b.status === 'ready').length, 7);
    const scopedAudio = await fetch(`${origin}/pronunciation/grade4-upper/run-fast-7a58d7.mp3`);
    assert.equal(scopedAudio.status, 200);
    assert.ok((await scopedAudio.arrayBuffer()).byteLength > 256);
    const g4Break1 = await fetch(`${origin}/pronunciation/grade4-upper/break-phonics-1.mp3`);
    assert.equal(g4Break1.status, 200);
    const g4BreakBytes = new Uint8Array(await g4Break1.arrayBuffer());
    for (const bid of ['grade3-upper', 'grade3-lower', 'grade4-lower', 'grade5-upper', 'grade5-lower', 'grade6-upper']) {
      const rPhonics = await fetch(`${origin}/pronunciation/${bid}/break-phonics-1.mp3`);
      assert.equal(rPhonics.status, 200, `${bid} break-phonics-1.mp3 must exist`);
      const bytes = new Uint8Array(await rPhonics.arrayBuffer());
      assert.ok(bytes.byteLength > 256);
      assert.notDeepEqual(bytes, g4BreakBytes, `${bid} break-phonics-1.mp3 must not bleed from grade4-upper`);
      assert.equal((await fetch(`${origin}/pronunciation/${bid}/break-syllables-1.mp3`)).status, 200);
    }
    const g3uIllust = await fetch(`${origin}/illustrations/grade3-upper/001-welcome.webp`);
    assert.equal(g3uIllust.status, 200);
    assert.equal(g3uIllust.headers.get('content-type'), 'image/webp');
    assert.ok((await g3uIllust.arrayBuffer()).byteLength > 256);
    assert.equal((await fetch(`${origin}/illustrations/grade6-upper/001-save.webp`)).status, 200);
    assert.equal((await fetch(`${origin}/illustrations/../books.js`)).status, 404);
    assert.equal((await fetch(`${origin}/illustrations/grade3-upper/nonexistent.webp`)).status, 404);
    assert.equal((await fetch(`${origin}/pronunciation/grade6-lower/break-phonics-1.mp3`)).status, 404);
    assert.equal((await fetch(`${origin}/pronunciation/grade3-upper/slow-run-fast-7a58d7.mp3`)).status, 404);
    assert.equal((await fetch(`${origin}/pronunciation/grade3-upper/point-sound-77.mp3`)).status, 200);

    await request('/api/classes', { payload: { name: '未上线教材班', bookId: 'grade6-lower' }, cookie: alpha, status: 400 });
    const { content: tempClass } = await request('/api/classes', { payload: { name: '三年级一班', bookId: 'grade3-upper' }, cookie: alpha, status: 201 });
    assert.equal(tempClass.bookId, 'grade3-upper');
    const { content: tempSync } = await request('/api/student/sync', {
      payload: {
        classCode: tempClass.code, deviceKey: '9'.repeat(64), name: '升班同学',
        events: [{ kind: 'learn', id: 1, day: '2026-12-03', seconds: 30 }],
      },
    });
    assert.match(tempSync.studentCode, /^[2-9A-HJ-NP-Z]{8}$/);
    const { content: promoted } = await request(`/api/classes/${tempClass.code}/promote`, {
      payload: { name: '三年级一班（下册）', bookId: 'grade3-lower', copyStudents: true, archiveOld: true },
      cookie: alpha, status: 201,
    });
    assert.equal(promoted.bookId, 'grade3-lower');
    assert.equal(promoted.copiedStudents, 1);
    assert.equal(promoted.oldArchived, true);
    const { content: recoveredPromoted } = await request('/api/student/sync', {
      payload: { classCode: promoted.code, deviceKey: '8'.repeat(64), studentCode: tempSync.studentCode, events: [], resume: true },
    });
    assert.equal(recoveredPromoted.name, '升班同学');
    assert.equal(recoveredPromoted.studentCode, tempSync.studentCode);
    assert.equal(recoveredPromoted.events.length, 0);
    const { content: oldClassReport } = await request(`/api/classes/${tempClass.code}/students`, { cookie: alpha });
    assert.equal(oldClassReport.students[0].learned.length, 1);
    assert.equal(oldClassReport.students[0].code, tempSync.studentCode, 'Archived class must preserve student code');
    // Archived class must block new syncs, task creation, and re-promotion
    await request('/api/student/sync', {
      payload: { classCode: tempClass.code, deviceKey: '7'.repeat(64), name: '新生', events: [] },
      status: 403,
    });
    await request(`/api/classes/${tempClass.code}/tasks`, {
      payload: { unit: 'U1', mode: 'wordMeaning', due: '2026-12-31', count: 3 },
      cookie: alpha, status: 400,
    });
    await request(`/api/classes/${tempClass.code}/promote`, {
      payload: { name: '重复升班', bookId: 'grade3-lower' },
      cookie: alpha, status: 400,
    });
    // Promoted student joining new class by name on new device must auto-claim without duplicating
    const { content: claimedByName } = await request('/api/student/sync', {
      payload: { classCode: promoted.code, deviceKey: '6'.repeat(64), name: '升班同学', events: [] },
    });
    assert.equal(claimedByName.studentCode, tempSync.studentCode);
    const { content: promotedReport } = await request(`/api/classes/${promoted.code}/students`, { cookie: alpha });
    assert.equal(promotedReport.students.length, 1, 'Auto-claiming migrated student must not create duplicate');
    const { content: allClassesAfterPromote } = await request('/api/classes', { cookie: alpha });
    assert.equal(allClassesAfterPromote.classes.find((c) => c.code === tempClass.code)?.archived, true);
    await request(`/api/classes/${promoted.code}`, { method: 'DELETE', cookie: alpha });
    await request(`/api/classes/${tempClass.code}`, { method: 'DELETE', cookie: betaSession, status: 404 });
    await request(`/api/classes/${tempClass.code}`, { method: 'DELETE', cookie: alpha });
    assert.equal((await request('/api/classes', { cookie: alpha })).content.classes.length, 1);
  } finally {
    await stop();
    for (const file of [dataPath, backupPath, invalidPath, priorStatePath]) {
      if (file) await rm(file, { force: true });
    }
    await rmdir(folder);
  }
}
