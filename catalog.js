'use strict';

const book = globalThis.ECHOLY_GRADE4_UPPER;
const byId = (id) => document.getElementById(id);
const units = byId('units');
const results = byId('results');
const dayFilter = byId('day-filter');
const search = byId('catalog-search');
const detail = byId('detail-content');
const modeButtons = [...document.querySelectorAll('[data-mode]')];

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

function speak(text, status) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
    status.textContent = '暂时无法播放发音。';
    return;
  }
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  utterance.rate = 0.85;
  utterance.onerror = (event) => {
    if (event.error !== 'canceled' && event.error !== 'interrupted') status.textContent = '当前设备无法播放发音。';
  };
  status.textContent = '正在用设备朗读。';
  utterance.onend = () => { status.textContent = ''; };
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

function renderDetail(entry) {
  window.speechSynthesis?.cancel();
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
  controls.append(button('听发音', 'primary', () => speak(entry.english, status)));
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
  byId('results-count').textContent = entries.length ? `${entries.length} 条${label}` : '没有匹配项，请调整任务天次或搜索词。';

  const rows = entries.map((entry) => {
    const li = element('li');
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

for (const item of book.units) {
  const control = button('', 'nav-button', () => setUnit(item));
  control.value = item.id;
  control.append(element('span', item.id, 'unit-code'), element('span', item.titleZh));
  units.append(control);
}
for (const control of modeButtons) {
  control.addEventListener('click', () => {
    mode = control.dataset.mode;
    for (const peer of modeButtons) peer.setAttribute('aria-pressed', String(peer === control));
    byId('search-label').textContent = mode === 'words' ? '搜索词汇' : '搜索句子';
    renderResults();
  });
}
byId('book-summary').textContent = `${book.units.length} 个单元 · ${book.entries.length} 条词汇 · ${book.sentences.length} 条句子`;
byId('source').textContent = `教材词包源自《${book.source}》`;
dayFilter.addEventListener('change', renderResults);
search.addEventListener('input', renderResults);
document.querySelector('.catalog-back').addEventListener('click', (event) => {
  event.preventDefault();
  (results.querySelector('[aria-pressed="true"]') ?? search).focus();
});
setUnit(unit);
