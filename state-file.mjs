import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function bookIdValid(value) {
  return value === undefined || (typeof value === 'string' && /^[a-z0-9-]{2,32}$/.test(value));
}

function student(value) {
  return object(value) && typeof value.id === 'string' && typeof value.name === 'string'
    && typeof value.identity === 'string' && /^[a-f0-9]{64}$/.test(value.identity)
    && (value.code === undefined || (typeof value.code === 'string' && /^[2-9A-HJ-NP-Z]{8}$/.test(value.code)))
    && bookIdValid(value.bookId)
    && object(value.events) && Object.values(value.events).every((event) =>
      object(event) && typeof event.kind === 'string' && Number.isInteger(event.id)
      && typeof event.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(event.day)
      && !Number.isNaN(Date.parse(event.day + 'T00:00:00Z')));
}

function task(value) {
  return object(value) && /^et_[A-Za-z0-9_-]{22}$/.test(value.id) && typeof value.unit === 'string'
    && typeof value.mode === 'string' && typeof value.created === 'string' && typeof value.due === 'string'
    && (value.note === undefined || typeof value.note === 'string')
    && (value.shuffle === undefined || typeof value.shuffle === 'boolean')
    && Array.isArray(value.items) && value.items.length > 0 && value.items.every(Number.isSafeInteger);
}

export function emptyState() {
  return { schemaVersion: 1, classes: [], personal: [] };
}

export function parseState(text) {
  const data = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (!object(data) || (data.schemaVersion !== undefined && data.schemaVersion !== 1)
    || !Array.isArray(data.classes) || !data.classes.every((item) =>
      object(item) && typeof item.code === 'string' && /^ec_[A-Za-z0-9_-]{22}$/.test(item.code)
      && typeof item.name === 'string' && typeof item.owner === 'string'
      && bookIdValid(item.bookId)
      && (item.archived === undefined || typeof item.archived === 'boolean')
      && Array.isArray(item.students) && item.students.every(student)
      && (item.tasks === undefined || (Array.isArray(item.tasks) && item.tasks.every(task))))
    || (data.personal !== undefined && (!Array.isArray(data.personal) || !data.personal.every(student)))) {
    throw new Error('备份或数据文件的结构不符合 Echoly 格式。');
  }
  return { schemaVersion: 1, classes: data.classes, personal: data.personal ?? [] };
}

export async function readState(path) {
  return parseState(await readFile(path, 'utf8'));
}

export async function replaceState(path, data) {
  await mkdir(dirname(path), { recursive: true });
  const temp = path + '.' + randomBytes(8).toString('hex') + '.tmp';
  try {
    await writeFile(temp, JSON.stringify(data) + '\n', { flag: 'wx', mode: 0o600, flush: true });
    await rename(temp, path);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}
