import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseState, readState, replaceState } from '../state-file.mjs';

export async function backup(dataPath, file) {
  const state = await readState(dataPath);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(state) + '\n', { flag: 'wx', mode: 0o600, flush: true });
}

export async function restore(dataPath, file, input = process.stdin) {
  let state;
  if (file === '-') {
    const chunks = [];
    for await (const chunk of input) chunks.push(Buffer.from(chunk));
    state = parseState(Buffer.concat(chunks).toString('utf8'));
  } else {
    if (resolve(dataPath) === resolve(file)) throw new Error('请选择独立于在用数据库的备份文件。');
    state = await readState(file);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  let previous = dataPath + '.before-' + stamp;
  try {
    await copyFile(dataPath, previous, constants.COPYFILE_EXCL);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    previous = null;
  }
  await replaceState(dataPath, state);
  return previous;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [command, filename, ...extra] = process.argv.slice(2);
  if (!filename || extra.length || !['backup', 'restore'].includes(command)) {
    console.error('用法：node scripts/data.mjs backup|restore <文件路径>');
    process.exitCode = 2;
  } else {
    try {
      const file = command === 'restore' && filename === '-' ? '-' : resolve(filename);
      const dataPath = resolve(process.env.ECHOLY_DATA || '.echoly/state.json');
      if (command === 'backup') {
        await backup(dataPath, file);
        console.log('备份已写入 ' + file);
      } else {
        const previous = await restore(dataPath, file);
        console.log('备份已恢复。' + (previous ? '恢复前的数据保存在 ' + previous : ''));
      }
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
