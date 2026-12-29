'use strict';

const byId = (id) => document.getElementById(id);
const shelf = byId('book-shelf');
const units = byId('units');
const results = byId('results');
const dayFilter = byId('day-filter');
const search = byId('catalog-search');
const detail = byId('detail-content');
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const urlParams = new URLSearchParams(location.search);
const classCode = urlParams.get('class')?.trim().slice(0, 32) || '';
const requestedBook = urlParams.get('book')?.trim() || '';
let currentBookId = EcholyBooks.resolveBookId(requestedBook || (!classCode ? EcholyBooks.rememberedBook() : ''));
let book = EcholyBooks.get(currentBookId) || globalThis.ECHOLY_GRADE4_UPPER;
const selectionStore = EcholyProgress.storageFor(window);
const selectionKeyScope = () => (classCode ? classCode : currentBookId !== EcholyBooks.defaultBookId ? 'book:' + currentBookId : '');
let selection = EcholyProgress.readSelection(selectionStore, selectionKeyScope());
const chosen = new Set(selection.ids);
let visibleEntries = [];
const practiceSelected = byId('practice-selected');

function updateEntryLinks() {
  const query = new URLSearchParams();
  if (classCode) query.set('class', classCode);
  if (currentBookId !== EcholyBooks.defaultBookId) query.set('book', currentBookId);
  const href = 'learn.html' + (query.toString() ? '?' + query : '');
  byId('catalog-start').href = href;
  practiceSelected.href = href + '#selection';
}
updateEntryLinks();

function saveSelection(reset = false) {
  selection = { ...selection, ids: [...chosen], done: reset ? [] : selection.done };
  EcholyProgress.saveSelection(selectionStore, selectionKeyScope(), selection);
}
function selectionStatus() {
  const checkbox = byId('select-results');
  const count = visibleEntries.filter((entry) => chosen.has(entry.id)).length;
  checkbox.checked = visibleEntries.length > 0 && count === visibleEntries.length;
  checkbox.indeterminate = count > 0 && count < visibleEntries.length;
  checkbox.disabled = !visibleEntries.length;
  practiceSelected.hidden = chosen.size === 0;
  byId('selection-count').textContent = '已勾选 ' + chosen.size + ' 词';
}
byId('select-results').addEventListener('change', (event) => {
  for (const entry of visibleEntries) {
    if (event.target.checked) chosen.add(entry.id);
    else chosen.delete(entry.id);
  }
  saveSelection(true);
  renderResults();
});
practiceSelected.addEventListener('click', () => saveSelection(true));
const suggested = byId('suggest-next');
const past = selection.last;
if (past?.date < EcholyProgress.dateKey()) {
  const nextEntry = book.entries.find((entry) => entry.id > past.id && (entry.unit !== past.unit || entry.day > past.day));
  if (nextEntry) {
    suggested.hidden = false;
    suggested.addEventListener('click', () => {
      const target = book.units.find((item) => item.id === nextEntry.unit);
      mode = 'words';
      modeButtons.forEach((control) => control.setAttribute('aria-pressed', String(control.dataset.mode === mode)));
      byId('search-label').textContent = '搜索词汇';
      search.value = '';
      setUnit(target);
      dayFilter.value = String(nextEntry.day);
      chosen.clear();
      book.entries.filter((entry) => entry.unit === target.id && entry.day === nextEntry.day).forEach((entry) => chosen.add(entry.id));
      selection.autoDate = EcholyProgress.dateKey();
      saveSelection(true);
      renderResults();
    });
  }
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(label, className, click) {
  const node = element('button', label, className);
  node.type = 'button';
  node.addEventListener('click', click);
  return node;
}

let unit = book.units[0];
let mode = 'words';
let selected = null;

function renderDetail(entry) {
  EcholySpeech.stop();
  detail.replaceChildren();
  byId('detail-label').textContent = mode === 'words' ? '词条详情' : '句子详情';
  if (!entry) {
    detail.append(element('p', '列表有匹配项时，可选择一条查看。', 'muted'));
    return;
  }

  const sample = element('div', '', 'word-sample');
  const english = element('p', entry.english, mode === 'sentences' ? 'word example-line' : 'word');
  english.lang = 'en';
  sample.append(english, element('p', entry.chinese));
  if (entry.syllables) sample.append(element('p', entry.syllables, 'phonics'));
  detail.append(sample);

  if (entry.phonics?.length) {
    const phonics = element('section', '', 'catalog-example');
    const sounds = element('p', entry.phonics.join(' · '));
    sounds.lang = 'en';
    phonics.append(element('h3', '自然拼读'), sounds);
    detail.append(phonics);
  }
  const example = entry.example || (mode === 'words' && book.sentences.find(
    (sentence) => sentence.unit === entry.unit && sentence.day === entry.day && sentence.keyword === entry.english,
  ));
  if (example) {
    const examples = element('section', '', 'catalog-example');
    const line = element('p', typeof example === 'string' ? example : example.english);
    line.lang = 'en';
    examples.append(element('h3', '例句'), line);
    if (example.chinese) examples.append(element('p', example.chinese, 'muted'));
    detail.append(examples);
  }

  const controls = element('div', '', 'catalog-controls');
  const status = element('p', '', 'muted catalog-audio-status');
  status.setAttribute('role', 'status');
  controls.append(button('听发音', 'primary', () => EcholySpeech.play(entry.english, status)));
  if (entry.illustration) {
    controls.append(button('查看配图', 'quiet', (event) => {
      const trigger = event.currentTarget;
      const photo = element('img', '', 'catalog-photo');
      photo.alt = entry.english + ' 的教材配图';
      trigger.disabled = true;
      photo.addEventListener('error', () => {
        photo.remove();
        trigger.disabled = false;
        status.textContent = '原版配图暂不可用。';
      }, { once: true });
      photo.src = entry.illustration;
      controls.after(photo);
    }));
  }
  detail.append(controls, status);
}

function renderResults() {
  const query = search.value.trim().toLowerCase();
  const entries = (mode === 'words' ? book.entries : book.sentences).filter((entry) =>
    entry.unit === unit.id && (!dayFilter.value || entry.day === Number(dayFilter.value))
    && (entry.english.toLowerCase().includes(query) || entry.chinese.includes(query)),
  );
  if (!entries.includes(selected)) selected = entries[0] ?? null;
  const label = mode === 'words' ? '词条' : '句子';
  visibleEntries = mode === 'words' ? entries : [];
  document.querySelector('.catalog-selection').hidden = mode !== 'words';
  selectionStatus();
  byId('results-count').textContent = entries.length ? `${entries.length} 条${label}` : '没有匹配项，请调整任务天次或搜索词。';

  const rows = entries.map((entry) => {
    const li = element('li');
    if (mode === 'words') {
      li.className = 'catalog-selectable';
      const checkbox = element('input');
      checkbox.type = 'checkbox';
      checkbox.checked = chosen.has(entry.id);
      checkbox.setAttribute('aria-label', '勾选 ' + entry.english);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) chosen.add(entry.id);
        else chosen.delete(entry.id);
        saveSelection(true);
        selectionStatus();
      });
      li.append(checkbox);
    }
    const control = button('', 'catalog-item', () => {
      selected = entry;
      results.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
      control.setAttribute('aria-pressed', 'true');
      renderDetail(entry);
      if (matchMedia('(max-width: 760px)').matches) byId('detail-label').focus();
    });
    control.setAttribute('aria-pressed', String(entry === selected));
    const copy = element('span', '', 'catalog-entry');
    const english = element('strong', entry.english);
    english.lang = 'en';
    copy.append(english, element('small', entry.chinese));
    control.append(copy, element('span', `第 ${entry.day} 天`, 'catalog-day'));
    li.append(control);
    return li;
  });
  results.replaceChildren(...rows);
  renderDetail(selected);
}

function setUnit(next) {
  unit = next;
  units.querySelectorAll('button').forEach((control) => {
    if (control.value === unit.id) control.setAttribute('aria-current', 'true');
    else control.removeAttribute('aria-current');
  });
  byId('unit-title').textContent = `${unit.id} · ${unit.titleZh}`;
  const options = [new Option('全部天次', '')];
  for (let day = unit.firstDay; day <= unit.lastDay; day += 1) options.push(new Option(`第 ${day} 天`, day));
  dayFilter.replaceChildren(...options);
  renderResults();
}

function buildUnits() {
  units.replaceChildren();
  for (const item of book.units) {
    const control = button('', 'nav-button', () => setUnit(item));
    control.value = item.id;
    control.append(element('span', item.id, 'unit-code'), element('span', item.titleZh));
    units.append(control);
  }
}

function renderShelf() {
  if (!shelf) return;
  const heading = element('div', '', 'catalog-shelf-head');
  heading.append(
    element('span', EcholyBooks.series, 'catalog-shelf-title'),
    element('span', `已上线 ${EcholyBooks.readyBooks().length} / ${EcholyBooks.list().length} 册`, 'muted catalog-shelf-count'),
  );
  const list = element('div', '', 'catalog-shelf-list');
  const note = element('p', '', 'muted catalog-shelf-note');
  note.setAttribute('role', 'status');
  for (const meta of EcholyBooks.list()) {
    const isReady = meta.status === 'ready';
    const isActive = meta.id === currentBookId;
    const chip = button('', 'catalog-book-chip', async () => {
      if (!isReady) {
        note.textContent = `${meta.title}（${meta.edition} · ${meta.structure}）待录入真实教材词表后开放。`;
        return;
      }
      if (meta.id === currentBookId) {
        note.textContent = '';
        return;
      }
      note.textContent = `正在切换至 ${meta.title}…`;
      try {
        await applyBook(meta.id, true);
        note.textContent = '';
      } catch {
        note.textContent = `暂时无法加载 ${meta.title}。`;
      }
    });
    chip.setAttribute('aria-pressed', String(isActive));
    chip.dataset.status = meta.status;
    chip.append(
      element('strong', meta.shortTitle),
      element('small', isReady ? meta.edition : '待录入'),
    );
    list.append(chip);
  }
  shelf.replaceChildren(heading, list, note);
}

async function applyBook(bookId, updateUrl = false) {
  const resolved = EcholyBooks.resolveBookId(bookId);
  const loaded = await EcholyBooks.load(resolved);
  currentBookId = resolved;
  book = loaded;
  EcholyBooks.rememberBook(resolved);
  EcholySpeech.useBook(book);
  if (updateUrl) {
    const nextUrl = new URL(location.href);
    if (resolved === EcholyBooks.defaultBookId) nextUrl.searchParams.delete('book');
    else nextUrl.searchParams.set('book', resolved);
    history.replaceState(null, '', nextUrl);
  }
  selection = EcholyProgress.readSelection(selectionStore, selectionKeyScope());
  chosen.clear();
  for (const id of selection.ids) chosen.add(id);
  updateEntryLinks();
  byId('book-title').textContent = book.title;
  byId('book-summary').textContent = `${book.units.length} 个单元 · ${book.entries.length} 条词汇 · ${book.sentences.length} 条句子`;
  byId('source').textContent = `教材词包源自《${book.source}》`;
  buildUnits();
  renderShelf();
  setUnit(book.units[0]);
}

for (const control of modeButtons) {
  control.addEventListener('click', () => {
    mode = control.dataset.mode;
    for (const peer of modeButtons) peer.setAttribute('aria-pressed', String(peer === control));
    byId('search-label').textContent = mode === 'words' ? '搜索词汇' : '搜索句子';
    renderResults();
  });
}
dayFilter.addEventListener('change', renderResults);
search.addEventListener('input', renderResults);
document.querySelector('.catalog-back').addEventListener('click', (event) => {
  event.preventDefault();
  (results.querySelector('[aria-pressed="true"]') ?? search).focus();
});
applyBook(currentBookId, false).then(() => {
  if (!suggested.hidden && selection.autoDate !== EcholyProgress.dateKey()) suggested.click();
});
