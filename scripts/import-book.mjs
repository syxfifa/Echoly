import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const clean = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some(Boolean)) rows.push(row);
  if (rows.length < 2) throw new Error('CSV 至少需要表头和一条教材数据。');
  const headers = rows[0];
  return rows.slice(1).map((cols, index) => {
    const record = {};
    headers.forEach((header, idx) => { record[header] = cols[idx] ?? ''; });
    record._line = index + 2;
    return record;
  });
}

function audioFilename(english) {
  const slug = english.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'item';
  const hash = createHash('sha256').update(english).digest('hex').slice(0, 6);
  return `${slug}-${hash}.mp3`;
}

async function loadRegistryAndPhonics(root = repoRoot) {
  const context = {};
  runInNewContext(await readFile(resolve(root, 'data/books.js'), 'utf8'), context);
  runInNewContext(await readFile(resolve(root, 'data/phonics.js'), 'utf8'), context);
  return { books: context.EcholyBooks, phonics: context.EcholyPhonics };
}

export async function importBook({
  bookId,
  inputPath,
  source = '',
  outPath,
  dryRun = false,
  activate = false,
  root = repoRoot,
}) {
  const { books, phonics } = await loadRegistryAndPhonics(root);
  const meta = books.getMeta(bookId);
  if (!meta) throw new Error(`未知教材 ID：${bookId}。请在 data/books.js 中选择已规划的三年级起点册次。`);

  const rawText = await readFile(resolve(inputPath), 'utf8');
  const isJson = inputPath.toLowerCase().endsWith('.json');
  const records = isJson ? JSON.parse(rawText.replace(/^\uFEFF/, '')) : parseCsv(rawText);
  if (!Array.isArray(records) || !records.length) throw new Error('导入文件不包含任何词条记录。');

  const unitMap = new Map();
  const entries = [];
  const sentences = [];
  const missingPhonics = new Set();

  for (const row of records) {
    const where = row._line ? `第 ${row._line} 行` : '某条记录';
    const unitId = String(row.unit || '').trim();
    const unitTitle = String(row.unitTitle || unitId).trim();
    const unitTitleZh = String(row.unitTitleZh || unitTitle).trim();
    const day = Number(row.day || 1);
    const kind = String(row.kind || 'word').trim().toLowerCase();
    const english = String(row.english || '').trim();
    const chinese = String(row.chinese || '').trim();
    const syllables = String(row.syllables || '').trim();
    const keyword = String(row.keyword || '').trim();
    const illustration = String(row.illustration || '').trim();

    if (!unitId) throw new Error(`${where}缺少 unit 编号。`);
    if (!Number.isInteger(day) || day < 1) throw new Error(`${where}的 day 必须为正整数。`);
    if (!english || !chinese) throw new Error(`${where}缺少 english 或 chinese。`);
    if (!['word', 'phrase', 'sentence'].includes(kind)) {
      throw new Error(`${where}的 kind 必须为 word、phrase 或 sentence。`);
    }

    let unitInfo = unitMap.get(unitId);
    if (!unitInfo) {
      unitInfo = { id: unitId, group: unitId, firstDay: day, lastDay: day, title: unitTitle, titleZh: unitTitleZh };
      unitMap.set(unitId, unitInfo);
    } else {
      unitInfo.firstDay = Math.min(unitInfo.firstDay, day);
      unitInfo.lastDay = Math.max(unitInfo.lastDay, day);
      if (unitTitle && unitInfo.title === unitId) unitInfo.title = unitTitle;
      if (unitTitleZh && unitInfo.titleZh === unitInfo.title) unitInfo.titleZh = unitTitleZh;
    }

    if (kind === 'sentence') {
      sentences.push({
        unit: unitId, day, english, chinese,
        ...(keyword ? { keyword } : {}),
        audio: audioFilename(english),
      });
    } else {
      const isPhrase = kind === 'phrase' || /\s/.test(english);
      const tokenParts = phonics.parts(english, 'phonics');
      const flatPhonics = tokenParts.flat().map((part) => part.text).filter(Boolean);
      for (const word of english.split(/\s+/)) {
        const cleaned = word.toLowerCase().replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
        if (!cleaned) continue;
        const parsed = phonics.parts(cleaned, 'phonics')[0] || [];
        if (!parsed.some((part) => part.sound)) missingPhonics.add(cleaned);
      }
      entries.push({
        id: entries.length + 1,
        unit: unitId,
        day,
        english,
        chinese,
        syllables: syllables || english.replace(/\s+/g, '-'),
        isPhrase,
        example: '',
        phonics: flatPhonics,
        related: [],
        audio: audioFilename(english),
        ...(illustration ? { illustration } : {}),
      });
    }
  }

  if (!entries.length) throw new Error('教材至少需要包含 1 条词汇（word 或 phrase）。');
  const bookData = {
    id: meta.id,
    title: meta.title,
    edition: meta.edition,
    source: source || `${meta.title}（${meta.edition}）`,
    units: [...unitMap.values()],
    entries,
    sentences,
  };

  const scriptText = `'use strict';\n\nglobalThis.EcholyBooks?.register(${JSON.stringify(bookData, null, 2)});\n`;
  const targetOut = resolve(root, outPath || meta.script);
  if (!dryRun) {
    await mkdir(dirname(targetOut), { recursive: true });
    await writeFile(targetOut, scriptText, 'utf8');
    if (activate) {
      const registryPath = resolve(root, 'data/books.js');
      const registryText = await readFile(registryPath, 'utf8');
      const pattern = new RegExp(`(id:\\s*'${meta.id}'[\\s\\S]*?status:\\s*)'planned'`);
      if (pattern.test(registryText)) {
        await writeFile(registryPath, registryText.replace(pattern, "$1'ready'"), 'utf8');
      }
    }
  }

  return {
    bookId: meta.id,
    outPath: targetOut,
    units: bookData.units.length,
    entries: bookData.entries.length,
    sentences: bookData.sentences.length,
    missingPhonics: [...missingPhonics].sort(),
  };
}

function parseArgs(argv) {
  const args = { dryRun: false, activate: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--book') args.bookId = argv[++i];
    else if (token === '--input') args.inputPath = argv[++i];
    else if (token === '--source') args.source = argv[++i];
    else if (token === '--out') args.outPath = argv[++i];
    else if (token === '--dry-run') args.dryRun = true;
    else if (token === '--activate') args.activate = true;
    else throw new Error(`未知参数：${token}`);
  }
  return args;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (!args.bookId || !args.inputPath) {
      console.error('用法：node scripts/import-book.mjs --book <bookId> --input <csv或json路径> [--source <来源说明>] [--out <输出路径>] [--dry-run] [--activate]');
      process.exitCode = 2;
    } else {
      const result = await importBook(args);
      console.log(`${args.dryRun ? '[校验通过]' : '[导入完成]'} ${result.bookId}: ${result.units} 个单元 · ${result.entries} 条词汇 · ${result.sentences} 条句子`);
      if (!args.dryRun) console.log('输出文件：' + result.outPath);
      if (result.missingPhonics.length) {
        console.log(`待补充 data/phonics.js 的词条（${result.missingPhonics.length} 个）：${result.missingPhonics.join(', ')}`);
      } else {
        console.log('自然拼读词典已 100% 覆盖本册词汇。');
      }
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
