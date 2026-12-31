import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { emptyState, readState, replaceState } from './state-file.mjs';
import { createAcmeServer, validateAcmeDomain, watchCertificate } from './auto-https.mjs';

const version = (await readFile(new URL('VERSION', import.meta.url), 'utf8')).trim();

const context = {};
for (const file of ['data/books.js', 'progress.js']) {
  runInNewContext(await readFile(new URL(file, import.meta.url), 'utf8'), context);
}
const bookCatalog = context.ECHOLY_BOOKS;
const defaultBookId = bookCatalog.defaultBookId;
const booksById = new Map();
const audioPacks = new Map();
const bookFiles = [];

for (const meta of bookCatalog.catalog) {
  if (meta.status !== 'ready') continue;
  runInNewContext(await readFile(new URL(meta.script, import.meta.url), 'utf8'), context);
  const loadedBook = context.EcholyBooks.get(meta.id);
  if (!loadedBook) throw new Error(`Book ${meta.id} failed to register from ${meta.script}`);
  booksById.set(meta.id, loadedBook);
  bookFiles.push(meta.script);
  if (meta.timingScript) {
    try {
      await readFile(new URL(meta.timingScript, import.meta.url));
      bookFiles.push(meta.timingScript);
    } catch (error) {
      if (meta.id === defaultBookId || error.code !== 'ENOENT') throw error;
    }
  }
  if (meta.audioIndex && meta.audioPack) {
    try {
      const index = JSON.parse(await readFile(new URL(meta.audioIndex, import.meta.url), 'utf8'));
      const pack = await readFile(new URL(meta.audioPack, import.meta.url));
      audioPacks.set(meta.id, { index, pack });
    } catch (error) {
      if (meta.id === defaultBookId || error.code !== 'ENOENT') throw error;
    }
  }
}
const defaultBook = booksById.get(defaultBookId);
const { dateKey, summarize, eventKey, quizModes, dailyPlan } = context.EcholyProgress;
const bookForId = (bookId) => booksById.get(bookId) ?? defaultBook;
const classBookId = (classroom) => (classroom?.bookId && booksById.has(classroom.bookId) ? classroom.bookId : defaultBookId);
const fileTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.webmanifest': 'application/manifest+json',
};
const files = new Set([
  'index.html', 'learn.html', 'teacher.html', 'catalog.css', 'learn.css', 'teacher.css', 'playful.css', 'theme.js',
  'catalog.js', 'learn.js', 'teacher.js', 'progress.js', 'speech.js', 'recorder.js', 'student-sync.js',
  'practice.js', 'student-tools.js', 'clipboard.js', 'pwa.js', 'sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'data/books.js', 'data/phonics.js', 'design/preview.css',
  ...bookFiles,
]);

function servePronunciation(request, response, rawPath) {
  if (!['GET', 'HEAD'].includes(request.method)) {
    throw new RequestError(404, '找不到请求的发音。');
  }
  let targetBookId = defaultBookId;
  let filename = rawPath;
  const slash = rawPath.indexOf('/');
  if (slash !== -1) {
    targetBookId = rawPath.slice(0, slash);
    filename = rawPath.slice(slash + 1);
  }
  let packEntry = audioPacks.get(targetBookId);
  const bookScopedTrack = /^(?:break-(?:phonics|syllables)-\d+\.mp3|slow-)/.test(filename);
  if ((!packEntry || !Object.hasOwn(packEntry.index, filename)) && !bookScopedTrack) {
    packEntry = audioPacks.get(defaultBookId);
  }
  if (!packEntry || !Object.hasOwn(packEntry.index, filename)) {
    throw new RequestError(404, '找不到请求的发音。');
  }

  const [offset, length] = packEntry.index[filename];
  const headers = { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  let start = 0;
  let end = length - 1;
  if (request.headers.range) {
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range);
    if (range && (range[1] || range[2])) {
      if (range[1]) {
        start = Number(range[1]);
        if (range[2]) end = Math.min(end, Number(range[2]));
      } else {
        start = Math.max(0, length - Number(range[2]));
      }
    }
    if (!range || !(range[1] || range[2]) || start > end) {
      response.writeHead(416, { ...headers, 'Content-Range': `bytes */${length}` }).end();
      return;
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${length}`;
  }
  headers['Content-Length'] = end - start + 1;
  response.writeHead(request.headers.range ? 206 : 200, headers);
  response.end(request.method === 'HEAD' ? undefined : packEntry.pack.subarray(offset + start, offset + end + 1));
}

async function serveIllustration(request, response, rawPath) {
  if (!['GET', 'HEAD'].includes(request.method) || !/^[a-z0-9-]+\/[a-z0-9-]+\.webp$/.test(rawPath)) {
    throw new RequestError(404, '找不到请求的配图。');
  }
  try {
    const contents = await readFile(new URL(`data/illustrations/${rawPath}`, import.meta.url));
    response.writeHead(200, {
      'Content-Type': 'image/webp',
      'Content-Length': contents.length,
      'Cache-Control': 'public, max-age=86400',
    });
    response.end(request.method === 'HEAD' ? undefined : contents);
  } catch (error) {
    if (error?.code === 'ENOENT') throw new RequestError(404, '找不到请求的配图。');
    throw error;
  }
}
const kinds = new Set(['learn', 'review', 'spelling', 'sentence', 'attempt-spelling', 'attempt-sentence', 'assignment']);
for (const mode of Object.keys(quizModes)) {
  kinds.add('practice-' + mode);
  kinds.add('attempt-practice-' + mode);
}
const sessionAge = 8 * 60 * 60 * 1000;
const classPattern = /^ec_[A-Za-z0-9_-]{22}$/;
const taskPattern = /^et_[A-Za-z0-9_-]{22}$/;
const studentCodePattern = /^[2-9A-HJ-NP-Z]{8}$/;
const studentCodeAlphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const digest = (value) => createHash('sha256').update(value).digest('hex');
const token = (bytes) => randomBytes(bytes).toString('base64url');
const clean = (value, max) => typeof value === 'string' && value.trim().length <= max ? value.trim() : '';
const normalizeStudentCode = (value) => typeof value === 'string' ? value.trim().toUpperCase().replace(/[-\s]/g, '') : '';

function newStudentCode() {
  let code = '';
  for (const byte of randomBytes(8)) code += studentCodeAlphabet[byte & 31];
  return code;
}

function uniqueStudentCode(state) {
  const used = new Set([...state.classes.flatMap((item) => item.students), ...state.personal].map((item) => item.code).filter(Boolean));
  for (;;) {
    const code = newStudentCode();
    if (!used.has(code)) return code;
  }
}

class RequestError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function json(response, code, value, headers = {}) {
  response.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  response.end(JSON.stringify(value));
}

async function body(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] || '')) {
    throw new RequestError(415, '请发送 JSON 数据。');
  }
  let total = 0;
  const chunks = [];
  for await (const chunk of request) {
    total += chunk.length;
    if (total > 128 * 1024) throw new RequestError(413, '请求数据过大。');
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch {}
  throw new RequestError(400, '请求数据格式错误。');
}

function validEvent(event, targetBook = defaultBook) {
  if (!event || !kinds.has(event.kind) || !Number.isSafeInteger(event.id) || event.id < 1) return false;
  const maximum = event.kind.endsWith('sentence') ? targetBook.sentences.length : targetBook.entries.length;
  if (event.id > maximum || typeof event.day !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(event.day)) return false;
  const date = new Date(event.day + 'T00:00:00Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== event.day) return false;
  if (event.seconds !== undefined && (!Number.isInteger(event.seconds) || event.seconds < 0 || event.seconds > 300)) return false;
  if (event.kind === 'assignment') return typeof event.task === 'string' && taskPattern.test(event.task);
  return !event.kind.startsWith('attempt-') || typeof event.correct === 'boolean';
}

async function createStore(dataPath) {
  let current = emptyState();
  if (dataPath) {
    try {
      current = await readState(dataPath);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await replaceState(dataPath, current);
    }
  }
  let queue = Promise.resolve();

  function change(update) {
    const result = queue.then(async () => {
      const next = structuredClone(current);
      const value = update(next);
      if (dataPath) await replaceState(dataPath, next);
      current = next;
      return value;
    });
    queue = result.catch(() => {});
    return result;
  }
  return { read: () => current, change };
}

function studentReport(student, today, targetBook = defaultBook) {
  const score = summarize(targetBook.entries, Object.values(student.events), today, student.goal?.count);
  const unitTotals = targetBook.units.map(({ id, titleZh }) => ({
    id, name: titleZh,
    total: targetBook.entries.filter((entry) => entry.unit === id).length,
    learned: score.known.filter((entry) => entry.unit === id).length,
  }));
  return {
    id: student.id, name: student.name, code: student.code || null, updatedAt: student.updatedAt,
    todayStatus: dailyPlan(score).status,
    learned: score.known.map(({ id, unit, english, chinese }) => ({ id, unit, english, chinese })),
    due: score.due.length, correct: score.correct, attempts: score.attempts,
    correctRate: score.attempts ? Math.round(score.correct / score.attempts * 100) : null,
    spelling: score.spelling, sentences: score.sentences, units: unitTotals,
    reviews: score.reviews, points: score.points, minutes: Math.round(score.totalSeconds / 60),
    seconds: score.totalSeconds,
    checkIns: score.checkIns, sentenceAttempts: score.sentenceAttempts, sentenceCorrect: score.sentenceCorrect,
  };
}

function classMistakes(classroom, targetBook = defaultBook) {
  const byId = new Map();
  for (const student of classroom.students) {
    for (const event of Object.values(student.events)) {
      if (!event.kind.startsWith('attempt-') || event.kind === 'attempt-sentence') continue;
      const stats = byId.get(event.id) ?? { attempts: 0, wrong: 0 };
      stats.attempts += 1;
      if (event.correct === false) stats.wrong += 1;
      byId.set(event.id, stats);
    }
  }
  const entryMap = new Map(targetBook.entries.map((entry) => [entry.id, entry]));
  return [...byId.entries()]
    .filter(([, stats]) => stats.wrong > 0)
    .map(([id, stats]) => {
      const entry = entryMap.get(id);
      if (!entry) return null;
      return {
        id, unit: entry.unit, english: entry.english, chinese: entry.chinese,
        wrong: stats.wrong, attempts: stats.attempts,
        errorRate: Math.round(stats.wrong / stats.attempts * 100),
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.wrong - a.wrong || b.errorRate - a.errorRate)
    .slice(0, 20);
}

function normalizePublicUrl(value) {
  if (!value) return '';
  if (typeof value !== 'string') throw new Error('ECHOLY_PUBLIC_URL must be an http or https URL.');
  const trimmed = value.trim();
  if (!trimmed) return '';
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('ECHOLY_PUBLIC_URL must be a valid http or https URL.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('ECHOLY_PUBLIC_URL must use http or https.');
  }
  parsed.search = '';
  parsed.hash = '';
  return parsed.href.replace(/\/$/, '');
}

function taskSummary(classroom, task) {
  const completedStudents = [];
  const pendingStudents = [];
  for (const student of classroom.students) {
    const done = task.items.filter((item) =>
      Object.hasOwn(student.events, eventKey({ kind: 'assignment', id: item, task: task.id }))).length;
    const entry = { id: student.id, name: student.name, code: student.code || null, done, total: task.items.length };
    if (done >= task.items.length) completedStudents.push(entry);
    else pendingStudents.push(entry);
  }
  return {
    ...task,
    total: classroom.students.length,
    completed: completedStudents.length,
    details: { completedStudents, pendingStudents },
  };
}

export async function createApp({ teachers = {}, dataPath, tls, secureCookies = false, publicUrl = '', now = () => new Date() } = {}) {
  if (!teachers || Array.isArray(teachers) || typeof teachers !== 'object') throw new Error('Teacher configuration must be an object.');
  const normalizedPublicUrl = normalizePublicUrl(publicUrl);
  const data = await createStore(dataPath);
  const salt = randomBytes(16);
  const accounts = new Map();
  for (const [username, password] of Object.entries(teachers)) {
    if (!username || username !== clean(username, 64) || typeof password !== 'string' || password.length < 8 || password.length > 256) {
      throw new Error('Teacher accounts require a name and a password of 8–256 characters.');
    }
    accounts.set(username, scryptSync(password, salt, 32));
  }
  const emptyHash = randomBytes(32);
  const sessions = new Map();
  const failures = new Map();

  function session(request) {
    const id = request.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith('echoly_teacher='))?.slice(15);
    const active = id && sessions.get(id);
    if (!active || active.expires <= now().getTime()) return null;
    return { id, ...active };
  }

  function cookie(request, value, age) {
    return `echoly_teacher=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secureCookies || request.socket.encrypted ? '; Secure' : ''}`;
  }

  async function login(request, response) {
    if (!accounts.size) throw new RequestError(503, '部署者尚未配置教师账号。');
    const remote = request.socket.remoteAddress;
    const when = now().getTime();
    for (const [address, entry] of failures) if (entry.until <= when) failures.delete(address);
    for (const [id, value] of sessions) if (value.expires <= when) sessions.delete(id);
    const attempts = failures.get(remote) ?? { count: 0, until: when + 60000 };
    if (attempts.count >= 8) throw new RequestError(429, '尝试次数过多，请稍后再试。');
    const input = await body(request);
    const username = clean(input.username, 64);
    const password = typeof input.password === 'string' && input.password.length <= 256 ? input.password : '';
    const expected = accounts.get(username);
    const match = timingSafeEqual(scryptSync(password, salt, 32), expected ?? emptyHash);
    if (!match || !expected) {
      attempts.count += 1;
      failures.set(remote, attempts);
      throw new RequestError(401, '教师账号或密码不正确。');
    }
    failures.delete(remote);
    const previous = session(request);
    if (previous) sessions.delete(previous.id);
    const id = token(32);
    sessions.set(id, { username, expires: when + sessionAge });
    json(response, 200, { username }, { 'Set-Cookie': cookie(request, id, sessionAge / 1000) });
  }

  async function sync(request, response) {
    const input = await body(request);
    const name = clean(input.name, 24);
    const { classCode, deviceKey, events, goal } = input;
    const requestedBookId = typeof input.bookId === 'string' && input.bookId.trim() ? input.bookId.trim() : defaultBookId;
    if (!booksById.has(requestedBookId)) {
      throw new RequestError(400, '所选教材暂未上线。');
    }
    const studentCode = typeof input.studentCode === 'string' ? normalizeStudentCode(input.studentCode) : '';
    const resumingByCode = input.resume === true && Boolean(studentCode);
    if ((!name && !resumingByCode) || (input.studentCode !== undefined && typeof input.studentCode !== 'string')
      || (studentCode && !studentCodePattern.test(studentCode))
      || typeof classCode !== 'string' || (classCode !== '' && !classPattern.test(classCode))
      || typeof deviceKey !== 'string' || !/^[0-9a-f]{64}$/.test(deviceKey)
      || !Array.isArray(events) || events.length > 150) {
      throw new RequestError(400, '班级或学习记录格式无效。');
    }
    if (goal !== undefined && (!goal || !Number.isInteger(goal.count) || goal.count < 1 || goal.count > 20 ||
        !Number.isSafeInteger(goal.changedAt) || goal.changedAt <= 0)) {
      throw new RequestError(400, '学习目标格式无效。');
    }
    const identity = digest(deviceKey);
    const studentBookId = (entry) => entry.bookId || defaultBookId;
    const containerFor = (state) => classCode
      ? state.classes.find((item) => item.code === classCode)
      : { name: '个人档案', bookId: requestedBookId, students: state.personal };
    const duplicateName = (classroom, student) => classroom.students.some((entry) =>
      entry !== student && entry.name === student.name && (classCode || studentBookId(entry) === studentBookId(student)));
    if (input.resume === true) {
      const result = await data.change((state) => {
        const classroom = containerFor(state);
        if (!classroom) throw new RequestError(404, '班级链接无效。');
        const resolvedBookId = classCode ? classBookId(classroom) : requestedBookId;
        const student = studentCode
          ? classroom.students.find((entry) => entry.code === studentCode)
          : classroom.students.find((entry) => entry.identity === identity && entry.name === name && (classCode || studentBookId(entry) === resolvedBookId));
        if (!student) throw new RequestError(404, studentCode ? '学生码无效，请核对后重试。' : '续学码或昵称不匹配。');
        if (!student.code) student.code = uniqueStudentCode(state);
        const actualBookId = classCode ? resolvedBookId : studentBookId(student);
        return {
          className: classroom.name, bookId: actualBookId, name: student.name, studentCode: student.code,
          events: Object.values(student.events), ...(student.goal && { goal: student.goal }),
          duplicateName: duplicateName(classroom, student),
        };
      });
      return json(response, 200, result);
    }
    const result = await data.change((state) => {
      const classroom = containerFor(state);
      if (!classroom) throw new RequestError(404, '班级链接无效。');
      if (classroom.archived) {
        throw new RequestError(403, '该班级已归档，无法继续提交新学习记录。请联系老师获取新学期班级链接。');
      }
      const resolvedBookId = classCode ? classBookId(classroom) : requestedBookId;
      const targetBook = bookForId(resolvedBookId);
      if (!events.every((event) => validEvent(event, targetBook))) {
        throw new RequestError(400, '班级或学习记录格式无效。');
      }
      let student;
      if (studentCode) {
        student = classroom.students.find((entry) => entry.code === studentCode);
        if (!student) throw new RequestError(404, '学生码无效，请核对后重试。');
        if (student.migrated) {
          student.identity = identity;
          delete student.migrated;
        }
      } else {
        student = classroom.students.find((entry) => entry.identity === identity && (classCode || studentBookId(entry) === resolvedBookId));
        if (!student && classCode && name) {
          const migratedMatches = classroom.students.filter((entry) => entry.migrated && entry.name === name);
          if (migratedMatches.length === 1) {
            student = migratedMatches[0];
            student.identity = identity;
            delete student.migrated;
          }
        }
      }
      if (!student) {
        student = {
          id: token(12), identity, name, code: uniqueStudentCode(state), updatedAt: now().toISOString(), events: {},
          ...(!classCode && resolvedBookId !== defaultBookId ? { bookId: resolvedBookId } : {}),
        };
        classroom.students.push(student);
      }
      if (!studentCode && student.name !== name) throw new RequestError(409, '班级学习档案与当前昵称不匹配。');
      if (!student.code) student.code = uniqueStudentCode(state);
      let changed = false;
      let rejectedTasks = false;
      if (goal && goal.changedAt > (student.goal?.changedAt ?? 0)) {
        student.goal = { count: goal.count, changedAt: goal.changedAt };
        changed = true;
      }
      for (const event of events) {
        if (event.kind === 'assignment') {
          const task = classroom.tasks?.find((item) => item.id === event.task);
          if (!task || !task.items.includes(event.id) || event.day < task.created || event.day > task.due || event.day > dateKey(now())) {
            rejectedTasks = true;
            continue;
          }
        }
        const key = eventKey(event);
        if (Object.hasOwn(student.events, key)) continue;
        const { kind, id, day, correct, seconds, task } = event;
        student.events[key] = { kind, id, day,
          ...(kind === 'assignment' ? { task } : {}),
          ...(kind.startsWith('attempt-') || kind === 'review' ? { correct } : {}),
          ...(seconds ? { seconds } : {}),
        };
        changed = true;
      }
      if (changed) student.updatedAt = now().toISOString();
      const confirmed = input.pull === true ? Object.values(student.events) : events.map((event) => student.events[eventKey(event)]).filter(Boolean);
      return {
        className: classroom.name, bookId: classCode ? resolvedBookId : studentBookId(student),
        name: student.name, studentCode: student.code,
        events: confirmed, ...(student.goal && { goal: student.goal }),
        ...(duplicateName(classroom, student) && { duplicateName: true }),
        ...(rejectedTasks && { rejectedTasks }),
      };
    });
    json(response, 200, result);
  }

  async function api(request, response, path) {
    const method = request.method;
    if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(method) && request.headers['sec-fetch-site'] === 'cross-site') {
      throw new RequestError(403, '请从 Echoly 页面提交请求。');
    }
    if (path === '/api/books' && method === 'GET') {
      return json(response, 200, {
        defaultBookId,
        series: bookCatalog.series,
        books: bookCatalog.catalog.map(({ id, grade, term, shortTitle, title, edition, structure, status }) => ({
          id, grade, term, shortTitle, title, edition, structure, status,
        })),
      });
    }
    if (path === '/api/teacher/login' && method === 'POST') return login(request, response);
    if (path === '/api/student/sync' && method === 'POST') return sync(request, response);
    const studyTaskList = path.match(/^\/api\/study-tasks\/(ec_[A-Za-z0-9_-]{22})$/);
    if (studyTaskList && method === 'GET') {
      const classroom = data.read().classes.find(({ code }) => code === studyTaskList[1]);
      if (!classroom) throw new RequestError(404, '没有找到这个班级的作业。');
      return json(response, 200, {
        className: classroom.name, bookId: classBookId(classroom),
        archived: Boolean(classroom.archived),
        today: dateKey(now()), tasks: classroom.tasks ?? [],
      });
    }
    const studyTask = path.match(/^\/api\/study-tasks\/(ec_[A-Za-z0-9_-]{22})\/(et_[A-Za-z0-9_-]{22})$/);
    if (studyTask && method === 'GET') {
      const classroom = data.read().classes.find(({ code }) => code === studyTask[1]);
      const task = classroom?.tasks?.find(({ id }) => id === studyTask[2]);
      if (!task) throw new RequestError(404, '没有找到这份班级作业。');
      return json(response, 200, { task, bookId: classBookId(classroom), today: dateKey(now()) });
    }

    const authenticated = session(request);
    if (!authenticated) throw new RequestError(401, '请先登录教师账号。');
    const { id, username } = authenticated;
    if (path === '/api/teacher/session' && method === 'GET') {
      return json(response, 200, { username, ...(normalizedPublicUrl && { publicUrl: normalizedPublicUrl }) });
    }
    if (path === '/api/teacher/logout' && method === 'POST') {
      sessions.delete(id);
      return json(response, 200, {}, { 'Set-Cookie': cookie(request, '', 0) });
    }

    const owned = data.read().classes.filter((item) => item.owner === username);
    if (path === '/api/classes' && method === 'GET') {
      return json(response, 200, {
        classes: owned.map((item) => ({
          code: item.code, name: item.name, bookId: classBookId(item), archived: Boolean(item.archived),
        })),
        ...(normalizedPublicUrl && { publicUrl: normalizedPublicUrl }),
      });
    }
    if (path === '/api/classes/compare' && method === 'GET') {
      return json(response, 200, { classes: owned.filter((item) => !item.archived).map((item) => {
        const count = item.students.length;
        const learned = item.students.reduce((total, student) => total
          + Object.values(student.events).filter((event) => event.kind === 'learn').length, 0);
        return { name: item.name, bookId: classBookId(item), count, average: count ? Math.round(learned / count * 10) / 10 : null };
      }) });
    }
    if (path === '/api/classes' && method === 'POST') {
      const input = await body(request);
      const name = clean(input.name, 40);
      if (!name) throw new RequestError(400, '请输入班级名称，最多 40 个字符。');
      const requestedBookId = input.bookId === undefined ? defaultBookId : clean(input.bookId, 32);
      if (!booksById.has(requestedBookId)) {
        throw new RequestError(400, '请选择已上线的教材版本。');
      }
      const code = 'ec_' + token(16);
      await data.change(({ classes }) => {
        if (classes.some((item) => item.owner === username && item.name === name)) {
          throw new RequestError(409, '你已经创建了这个班级。');
        }
        classes.push({
          code, owner: username, name, students: [],
          ...(requestedBookId !== defaultBookId ? { bookId: requestedBookId } : {}),
        });
      });
      return json(response, 201, { code, name, bookId: requestedBookId, archived: false });
    }
    const classItemRoute = path.match(/^\/api\/classes\/(ec_[A-Za-z0-9_-]{22})$/);
    if (classItemRoute && (method === 'PATCH' || method === 'DELETE')) {
      const targetCode = classItemRoute[1];
      if (method === 'DELETE') {
        await data.change(({ classes }) => {
          const index = classes.findIndex((item) => item.code === targetCode && item.owner === username);
          if (index === -1) throw new RequestError(404, '没有找到可管理的班级。');
          classes.splice(index, 1);
        });
        return json(response, 200, { deleted: true, code: targetCode });
      }
      const input = await body(request);
      if (input.name === undefined && input.archived === undefined) {
        throw new RequestError(400, '请提供要更新的班级名称或归档状态。');
      }
      let nextName;
      if (input.name !== undefined) {
        nextName = clean(input.name, 40);
        if (!nextName) throw new RequestError(400, '请输入班级名称，最多 40 个字符。');
      }
      if (input.archived !== undefined && typeof input.archived !== 'boolean') {
        throw new RequestError(400, '归档状态格式无效。');
      }
      const updated = await data.change(({ classes }) => {
        const classroom = classes.find((item) => item.code === targetCode && item.owner === username);
        if (!classroom) throw new RequestError(404, '没有找到可管理的班级。');
        if (nextName !== undefined) {
          if (classes.some((item) => item !== classroom && item.owner === username && item.name === nextName)) {
            throw new RequestError(409, '你已经有同名的班级了。');
          }
          classroom.name = nextName;
        }
        if (input.archived !== undefined) {
          if (input.archived) classroom.archived = true;
          else delete classroom.archived;
        }
        return { code: classroom.code, name: classroom.name, bookId: classBookId(classroom), archived: Boolean(classroom.archived) };
      });
      return json(response, 200, updated);
    }
    const promoteRoute = path.match(/^\/api\/classes\/(ec_[A-Za-z0-9_-]{22})\/promote$/);
    if (promoteRoute && method === 'POST') {
      const sourceCode = promoteRoute[1];
      const input = await body(request);
      const nextName = clean(input.name, 40);
      if (!nextName) throw new RequestError(400, '请输入新班级名称，最多 40 个字符。');
      const targetBookId = clean(input.bookId, 32);
      if (!booksById.has(targetBookId)) {
        throw new RequestError(400, '请选择已上线的目标教材版本。');
      }
      const copyStudents = input.copyStudents !== false;
      const archiveOld = input.archiveOld !== false;
      const nextCode = 'ec_' + token(16);
      const nowIso = now().toISOString();
      const promoted = await data.change((state) => {
        const source = state.classes.find((item) => item.code === sourceCode && item.owner === username);
        if (!source) throw new RequestError(404, '没有找到可升班的班级。');
        if (source.archived) throw new RequestError(400, '该班级已归档，请在新班级中操作升班。');
        if (state.classes.some((item) => item.owner === username && item.name === nextName)) {
          throw new RequestError(409, '你已经有同名的班级了，请换一个新班级名称。');
        }
        const nextStudents = [];
        if (copyStudents) {
          for (const student of source.students) {
            if (!student.code) student.code = uniqueStudentCode(state);
            nextStudents.push({
              id: student.id,
              name: student.name,
              code: student.code,
              ...(student.identity ? { identity: student.identity } : {}),
              migrated: true,
              events: {},
              updatedAt: nowIso,
              ...(student.goal ? { goal: structuredClone(student.goal) } : {}),
            });
          }
        }
        if (archiveOld) source.archived = true;
        const nextClass = {
          code: nextCode,
          owner: username,
          name: nextName,
          students: nextStudents,
          ...(targetBookId !== defaultBookId ? { bookId: targetBookId } : {}),
        };
        state.classes.push(nextClass);
        return {
          code: nextCode,
          name: nextName,
          bookId: targetBookId,
          archived: false,
          promotedFrom: sourceCode,
          copiedStudents: nextStudents.length,
          oldArchived: Boolean(source.archived),
        };
      });
      return json(response, 201, promoted);
    }
    const taskItemRoute = path.match(/^\/api\/classes\/(ec_[A-Za-z0-9_-]{22})\/tasks\/(et_[A-Za-z0-9_-]{22})$/);
    if (taskItemRoute && (method === 'PATCH' || method === 'DELETE')) {
      const [, targetCode, targetTaskId] = taskItemRoute;
      if (method === 'DELETE') {
        await data.change(({ classes }) => {
          const classroom = classes.find((item) => item.code === targetCode && item.owner === username);
          if (!classroom) throw new RequestError(404, '没有找到可管理的班级。');
          if (classroom.archived) throw new RequestError(400, '已归档班级为只读状态，无法撤回作业。');
          const index = (classroom.tasks ?? []).findIndex((item) => item.id === targetTaskId);
          if (index === -1) throw new RequestError(404, '没有找到这份班级作业。');
          classroom.tasks.splice(index, 1);
        });
        return json(response, 200, { deleted: true, id: targetTaskId });
      }
      const { due } = await body(request);
      const deadline = typeof due === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(due) ? new Date(due + 'T00:00:00Z') : null;
      if (!deadline || !Number.isFinite(deadline.getTime()) || deadline.toISOString().slice(0, 10) !== due) {
        throw new RequestError(400, '请输入有效的截止日期。');
      }
      const updated = await data.change(({ classes }) => {
        const classroom = classes.find((item) => item.code === targetCode && item.owner === username);
        if (!classroom) throw new RequestError(404, '没有找到可管理的班级。');
        if (classroom.archived) throw new RequestError(400, '已归档班级为只读状态，无法修改截止日期。');
        const task = (classroom.tasks ?? []).find((item) => item.id === targetTaskId);
        if (!task) throw new RequestError(404, '没有找到这份班级作业。');
        if (due < task.created) throw new RequestError(400, '截止日期不能早于作业发布日期。');
        task.due = due;
        return taskSummary(classroom, task);
      });
      return json(response, 200, { task: updated });
    }
    const studentItemRoute = path.match(/^\/api\/classes\/(ec_[A-Za-z0-9_-]{22})\/students\/([A-Za-z0-9_-]{1,64})$/);
    if (studentItemRoute && (method === 'PATCH' || method === 'DELETE')) {
      const [, targetCode, targetStudentId] = studentItemRoute;
      if (method === 'DELETE') {
        await data.change(({ classes }) => {
          const classroom = classes.find((item) => item.code === targetCode && item.owner === username);
          if (!classroom) throw new RequestError(404, '没有找到可管理的班级。');
          const index = classroom.students.findIndex((item) => item.id === targetStudentId);
          if (index === -1) throw new RequestError(404, '没有找到该学生档案。');
          classroom.students.splice(index, 1);
        });
        return json(response, 200, { deleted: true, id: targetStudentId });
      }
      const nextName = clean((await body(request)).name, 24);
      if (!nextName) throw new RequestError(400, '请输入学生姓名或昵称，最多 24 个字符。');
      const today = dateKey(now());
      const updated = await data.change(({ classes }) => {
        const classroom = classes.find((item) => item.code === targetCode && item.owner === username);
        if (!classroom) throw new RequestError(404, '没有找到可管理的班级。');
        const student = classroom.students.find((item) => item.id === targetStudentId);
        if (!student) throw new RequestError(404, '没有找到该学生档案。');
        student.name = nextName;
        student.updatedAt = now().toISOString();
        return studentReport(student, today, bookForId(classBookId(classroom)));
      });
      return json(response, 200, { student: updated });
    }
    const taskRoute = path.match(/^\/api\/classes\/(ec_[A-Za-z0-9_-]{22})\/tasks$/);
    if (taskRoute && (method === 'GET' || method === 'POST')) {
      const classroom = owned.find(({ code }) => code === taskRoute[1]);
      if (!classroom) throw new RequestError(404, '没有找到可查看的班级。');
      const targetBookId = classBookId(classroom);
      const targetBook = bookForId(targetBookId);
      const today = dateKey(now());
      if (method === 'GET') {
        const tasks = (classroom.tasks ?? []).map((task) => taskSummary(classroom, task));
        return json(response, 200, { today, bookId: targetBookId, tasks });
      }
      const { unit, mode, due, count, items: customItems, note, shuffle } = await body(request);
      const unitEntries = targetBook.entries.filter((item) => item.unit === unit);
      const validIds = new Set(unitEntries.map((item) => item.id));
      const deadline = typeof due === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(due) ? new Date(due + 'T00:00:00Z') : null;
      if (note !== undefined && (typeof note !== 'string' || note.trim().length > 120)) {
        throw new RequestError(400, '作业说明最多 120 个字符。');
      }
      if (shuffle !== undefined && typeof shuffle !== 'boolean') {
        throw new RequestError(400, '随机顺序参数格式无效。');
      }
      const cleanNote = typeof note === 'string' ? note.trim() : '';
      let selectedIds;
      if (customItems !== undefined) {
        if (!Array.isArray(customItems) || customItems.length < 1 || customItems.length > 20
          || !customItems.every((id) => Number.isSafeInteger(id) && validIds.has(id))) {
          throw new RequestError(400, '请选择当前单元内 1 到 20 个有效词条。');
        }
        selectedIds = [...new Set(customItems)];
      } else {
        if (!Number.isInteger(count) || count < 1 || count > Math.min(20, unitEntries.length)) {
          throw new RequestError(400, '请检查单元、题型、题数和截止日期。');
        }
        selectedIds = unitEntries.slice(0, count).map((item) => item.id);
      }
      if (typeof mode !== 'string' || !Object.hasOwn(quizModes, mode) || !deadline || !Number.isFinite(deadline.getTime())
          || deadline.toISOString().slice(0, 10) !== due || due < today) {
        throw new RequestError(400, '请检查单元、题型、题数和截止日期。');
      }
      const task = {
        id: 'et_' + token(16), unit, mode, created: today, due, items: selectedIds,
        ...(cleanNote && { note: cleanNote }),
        ...(shuffle === true && { shuffle: true }),
      };
      await data.change(({ classes }) => {
        const selected = classes.find(({ code }) => code === classroom.code);
        if (selected.archived) throw new RequestError(400, '已归档班级为只读状态，无法布置新作业。');
        (selected.tasks ??= []).unshift(task);
      });
      return json(response, 201, { task });
    }
    const match = path.match(/^\/api\/classes\/(ec_[A-Za-z0-9_-]{22})\/students$/);
    if (match && method === 'GET') {
      const classroom = owned.find((item) => item.code === match[1]);
      if (!classroom) throw new RequestError(404, '没有找到可查看的班级。');
      const targetBookId = classBookId(classroom);
      const targetBook = bookForId(targetBookId);
      const today = dateKey(now());
      const students = classroom.students.map((entry) => studentReport(entry, today, targetBook));
      return json(response, 200, { bookId: targetBookId, students, mistakes: classMistakes(classroom, targetBook), syncedAt: now().toISOString() });
    }
    throw new RequestError(404, '找不到请求的页面。');
  }

  async function handle(request, response) {
    try {
      response.setHeader('X-Content-Type-Options', 'nosniff');
      const path = new URL(request.url, 'http://localhost').pathname;
      if (path === '/healthz' && request.method === 'GET') return json(response, 200, { status: 'ok', version });
      if (path.startsWith('/api/')) return await api(request, response, path);
      if (path.startsWith('/pronunciation/')) return servePronunciation(request, response, path.slice('/pronunciation/'.length));
  if (path.startsWith('/illustrations/')) return await serveIllustration(request, response, path.slice('/illustrations/'.length));
      const file = path === '/' ? 'index.html' : path.slice(1);
      if (!files.has(file) || !['HEAD', 'GET'].includes(request.method)) throw new RequestError(404, '找不到请求的页面。');
      const contents = await readFile(new URL(file, import.meta.url));
      response.writeHead(200, { 'Cache-Control': 'no-cache', 'Content-Type': fileTypes[file.slice(file.lastIndexOf('.'))] });
      response.end(request.method === 'HEAD' ? undefined : contents);
    } catch (error) {
      if (!(error instanceof RequestError)) console.error(error);
      if (!response.headersSent) json(response, error instanceof RequestError ? error.code : 500,
        { error: error instanceof RequestError ? error.message : '服务暂时不可用，请稍后重试。' });
      else response.end();
    }
  }
  return tls ? createHttpsServer({ minVersion: 'TLSv1.2', ...tls }, handle) : createHttpServer(handle);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const host = process.env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || 8080);
  const { ECHOLY_TEACHERS_FILE: accountFile, ECHOLY_TLS_CERT: certFile, ECHOLY_TLS_KEY: keyFile } = process.env;
  const { ECHOLY_ACME_DOMAIN: domain, ECHOLY_ACME_PEM: pem, ECHOLY_ACME_WEBROOT: webroot } = process.env;
  const automaticTls = Boolean(domain || pem || webroot);
  if (automaticTls && (!domain || !pem || certFile || keyFile)) throw new Error('Automatic HTTPS requires a domain and PEM path and cannot be combined with manual TLS.');
  if (automaticTls && !webroot) validateAcmeDomain(domain);
  if (Boolean(certFile) !== Boolean(keyFile)) throw new Error('Set both ECHOLY_TLS_CERT and ECHOLY_TLS_KEY.');
  if (accountFile && process.env.ECHOLY_TEACHERS) throw new Error('Set only one teacher account source.');
  const accountJson = accountFile ? await readFile(accountFile, 'utf8') : process.env.ECHOLY_TEACHERS || '{}';
  const teachers = JSON.parse(accountJson.replace(/^\uFEFF/, ''));
  const tls = automaticTls ? {} : (certFile ? { cert: await readFile(certFile), key: await readFile(keyFile) } : undefined);
  const dataPath = resolve(process.env.ECHOLY_DATA || '.echoly/state.json');
  const server = await createApp({
    teachers, dataPath, tls,
    secureCookies: process.env.ECHOLY_SECURE_COOKIES === 'true',
    publicUrl: process.env.ECHOLY_PUBLIC_URL || '',
  });
  const listen = () => server.listen(port, host, () => console.log(`Echoly ${version} listening at ${tls ? 'https' : 'http'}://${host}:${server.address().port}`));
  const redirect = webroot ? createAcmeServer({ domain, webroot, ready: () => server.listening }) : undefined;
  redirect?.listen(Number(process.env.ECHOLY_ACME_HTTP_PORT || 8081), host);
  const stopWatching = automaticTls ? watchCertificate(server, pem, domain, listen) : undefined;
  if (!automaticTls) listen();
  const shutdown = () => {
    stopWatching?.();
    redirect?.close();
    if (server.listening) server.close();
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
