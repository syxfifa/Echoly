'use strict';

const strokes = {
  home: '<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-6h6v6"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10"/>',
  book: '<path d="M4 4h6l2 2 2-2h6v15h-6l-2 2-2-2H4zM12 6v15"/>',
  pen: '<path d="m4 20 4-1 11-11-3-3L5 16zm10-13 3 3M12 20h8"/>',
  report: '<path d="M4 4v16h16M8 16v-3m5 3V8m5 8v-6"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2m2-15a3 3 0 0 1 0 6m1 3a4 4 0 0 1 3 4v2"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
};

const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${strokes[name]}</svg>`;

const pages = {
  student: [
    ['today', '今日学习', 'home'], ['phonics', '自然拼读', 'sound'],
    ['practice', '专项练习', 'pen'], ['vocabulary', '词组目录', 'book'],
    ['report', '学习报告', 'report'],
  ],
  teacher: [
    ['today', '班级总览', 'home'], ['roster', '学生记录', 'people'],
    ['comparison', '班级对比', 'report'], ['sentences', '连词成句', 'pen'],
  ],
};

const words = [
  ['raincoat', '/ˈreɪn.koʊt/', '雨衣', 'rain · coat'],
  ['sunshine', '/ˈsʌn.ʃaɪn/', '阳光', 'sun · shine'],
  ['snowflake', '/ˈsnoʊ.fleɪk/', '雪花', 'snow · flake'],
];

const activities = [
  ['连词成句', '把单词排成一句完整的英文', 'sentence'],
  ['背诵与书写', '听读词组，再试着写下来', 'writing'],
  ['词组目录', '按单元选词，集中跟读', 'vocabulary'],
];

const students = [
  { name: '林小满', group: '四年级一班', minutes: 28, words: 18, accuracy: 92, reviews: 11, days: 4 },
  { name: '陈雨桐', group: '四年级二班', minutes: 24, words: 16, accuracy: 88, reviews: 9, days: 3 },
  { name: '周一诺', group: '四年级一班', minutes: 19, words: 12, accuracy: 83, reviews: 6, days: 3 },
  { name: '许子墨', group: '四年级二班', minutes: 16, words: 10, accuracy: 79, reviews: 5, days: 2 },
];

const groups = ['四年级一班', '四年级二班'];
const nav = document.querySelector('#nav');
const main = document.querySelector('#main');
const dialog = document.querySelector('#detail');
const params = new URLSearchParams(location.search);
const state = { role: params.get('role') === 'teacher' ? 'teacher' : 'student', page: 'today', group: '', learned: 1 };

for (const button of document.querySelectorAll('[data-theme-option]')) {
  if (button.dataset.themeOption === params.get('theme')) document.documentElement.dataset.theme = button.dataset.themeOption;
  button.setAttribute('aria-pressed', button.dataset.themeOption === document.documentElement.dataset.theme);
}
document.querySelectorAll('[data-role]').forEach((button) => button.setAttribute('aria-pressed', button.dataset.role === state.role));

function rows(items, activity = false) {
  const actionIcons = { sentence: 'pen', writing: 'pen', vocabulary: 'book', report: 'report', review: 'clock' };
  return items.map(([title, summary, action]) => `
    <button type="button" class="${activity ? 'list-row' : 'task-row'}" data-action="${action}">
      ${icon(actionIcons[action] || 'sound')}
      <span class="row-copy"><strong>${title}</strong><small>${summary}</small></span>
      ${icon('next')}
    </button>`).join('');
}

function title(heading, subtitle) {
  return `<div class="page-title"><div><h1>${heading}</h1><p class="muted">${subtitle}</p></div></div>`;
}

function meter(value, label) {
  return `<div class="meter" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value}">
    <span style="--progress:${value}%"></span></div>`;
}

function studentDashboard() {
  const complete = state.learned === 3;
  const [word, ipa, meaning, phonics] = words[Math.min(state.learned, words.length - 1)];
  return `
    ${title(state.page === 'phonics' ? '自然拼读' : '今日学习', complete ? '今天的新词已完成。' : '还差 ' + (3 - state.learned) + ' 个新词，就能完成今天的目标。')}
    <div class="dashboard">
      <section class="glass focus" aria-labelledby="focus-heading">
        <div class="focus-copy">
          <h2 id="focus-heading">自然拼读</h2>
          <p class="muted">天气与四季 · 第 2 单元</p>
          <p>先听发音，再按音节读一遍。</p>
          <button class="primary" type="button" data-action="listen">${complete ? '回顾新词' : '继续学新词'} ${icon('next')}</button>
        </div>
        <div class="word-sample">
          <p class="word" lang="en">${word}</p>
          <p class="pronunciation muted">${ipa}　${meaning}</p>
          <p class="phonics" lang="en">${phonics}</p>
        </div>
      </section>
      <section class="glass tasks" aria-labelledby="task-heading">
        <h2 id="task-heading">今日任务</h2>
        <p class="progress-copy"><span>新词目标</span><strong class="number">${state.learned} / 3</strong></p>
        ${meter(Math.round(state.learned / 3 * 100), '新词目标完成率')}
        ${rows([['复习旧词', '6 个词待复习', 'review'], ['今日成长报告', complete ? '已达成新词目标' : '完成新词目标后查看', 'report']])}
      </section>
      <section class="glass activity" aria-labelledby="activity-heading">
        <h2 id="activity-heading">专项练习</h2>
        ${rows(activities, true)}
      </section>
    </div>`;
}

function studentPage() {
  switch (state.page) {
    case 'today': return studentDashboard();
    case 'phonics': return studentDashboard();
    case 'practice':
      return title('专项练习', '选择一种练习。') + `<section class="glass subpage">${rows(activities)}</section>`;
    case 'vocabulary': {
      const entries = words.map(([word, ipa, meaning], index) => [word, ipa + ' · ' + meaning, 'word-' + index]);
      return title('词组目录', '天气与四季 · 第 2 单元') + `<section class="glass subpage">${rows(entries)}</section>`;
    }
    case 'report':
      return title('学习报告', '12 月 3 日 · 今日成长') + `
        <section class="glass subpage">
          <p class="progress-copy"><span>新词目标</span><strong>${state.learned} / 3</strong></p>
          ${meter(Math.round(state.learned / 3 * 100), '新词目标完成率')}
          <p>${state.learned === 3 ? '已完成今日新词目标。' : '学完今日新词后，可查看完整的成长报告。'}</p>
        </section>`;
  }
}

function average(entries, key) {
  return Math.round(entries.reduce((total, entry) => total + entry[key], 0) / entries.length);
}

function metric(label, value, footnote) {
  return `<div class="metric"><span>${label}</span><strong>${value}</strong><small>${footnote}</small></div>`;
}

function studentTable(entries) {
  const options = groups.map((group) => `<option${group === state.group ? ' selected' : ''}>${group}</option>`).join('');
  return `
    <section class="glass table-panel" aria-labelledby="student-list-title">
      <div class="table-head">
        <h2 id="student-list-title">学生记录</h2>
        <select id="class-filter" aria-label="按班级筛选"><option value="">全部班级</option>${options}</select>
      </div>
      <div class="table-wrap" tabindex="0" role="region" aria-labelledby="student-list-title">
        <table aria-label="按掌握词数排序的学生记录">
          <thead><tr><th scope="col">学生</th><th scope="col">班级</th><th scope="col" aria-sort="descending">掌握</th>
            <th scope="col">正确率</th><th scope="col">学习时长</th></tr></thead>
          <tbody>${entries.map((entry) => `<tr><td><button class="link" type="button" data-action="student-${students.indexOf(entry)}">${entry.name}</button></td>
            <td>${entry.group}</td><td>${entry.words} 词</td><td>${entry.accuracy}%</td><td>${entry.minutes} 分钟</td></tr>`).join('')}</tbody>
        </table>
      </div>
    </section>`;
}

function comparison() {
  const bars = groups.map((group, index) => {
    const value = average(students.filter((entry) => entry.group === group), 'words');
    return `<div class="bar-row"><span>${index === 0 ? '一班' : '二班'}</span>
      ${meter(value / 20 * 100, group + '人均掌握词数，占图表满刻度比例')}<strong>${value} 词</strong></div>`;
  }).join('');
  return `<section class="glass comparison" aria-labelledby="comparison-title">
    <h2 id="comparison-title">班级对比</h2><p class="muted">人均掌握词数</p>${bars}
  </section>`;
}

function teacherPage() {
  const entries = state.group ? students.filter((entry) => entry.group === state.group) : students;
  switch (state.page) {
    case 'today':
      return title('班级总览', '本周学习情况 · 11 月 30 日至 12 月 3 日') + `
        <div class="teacher-dashboard">
          <section class="glass teacher-overview" aria-label="学习统计">
            ${metric('学习人数', entries.length + ' 人', state.group || '共 2 个班级')}
            ${metric('练习正确率', average(entries, 'accuracy') + '%', '学生正确率均值')}
            ${metric('人均学习时长', average(entries, 'minutes') + ' 分钟', '本周累计')}
          </section>
          ${studentTable(entries)}
          ${comparison()}
        </div>`;
    case 'roster': return title('学生记录', '按班级查看学生进度。') + studentTable(entries);
    case 'comparison': return title('班级对比', '本周各班的平均学习进度。') + comparison();
    case 'sentences':
      return title('连词成句', '本周练习次数与一次答对率。') + `
        <section class="glass table-panel">
          <div class="table-wrap" tabindex="0" role="region" aria-label="连词成句统计">
            <table><thead><tr><th scope="col">学生</th><th scope="col">练习</th><th scope="col">一次答对率</th></tr></thead>
            <tbody><tr><td>林小满</td><td>8 句</td><td>88%</td></tr><tr><td>陈雨桐</td><td>6 句</td><td>83%</td></tr></tbody></table>
          </div>
        </section>`;
  }
}

function render() {
  const isTeacher = state.role === 'teacher';
  document.querySelector('#profile').innerHTML = isTeacher ? '<b>许</b><span>许老师</span>' : '<b>林</b><span>林小满</span>';
  nav.innerHTML = pages[state.role].map(([page, label, symbol]) => `
    <button type="button" class="nav-button" data-page="${page}"${page === state.page ? ' aria-current="page"' : ''}>
      ${icon(symbol)} ${label}
    </button>`).join('');
  main.innerHTML = isTeacher ? teacherPage() : studentPage();
}

function navigate(page) {
  state.page = page;
  render();
  main.focus({ preventScroll: true });
}

function showDialog(heading, content) {
  document.querySelector('#detail-title').textContent = heading;
  document.querySelector('#detail-body').innerHTML = content;
  dialog.showModal();
}

function showWord(index, countsTowardGoal = false) {
  const [word, ipa, meaning, phonics] = words[index];
  showDialog('自然拼读', `<div class="word-sample">
    <p class="word" lang="en">${word}</p><p>${ipa}　${meaning}</p><p class="phonics" lang="en">${phonics}</p>
    </div>
    <button class="quiet" type="button" data-action="speak-${index}">${icon('sound')} 听发音</button>
    ${countsTowardGoal ? '<button class="primary" type="button" data-action="done">完成跟读</button>' : ''}
    <p class="muted" id="audio-status" role="status"></p>`);
}

function speak(index) {
  const status = document.querySelector('#audio-status');
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
    status.textContent = '此浏览器暂无语音播放，可按音节自行跟读。';
    return;
  }
  const utterance = new SpeechSynthesisUtterance(words[index][0]);
  utterance.lang = 'en-US';
  utterance.rate = .85;
  utterance.onerror = (event) => {
    if (event.error !== 'interrupted' && event.error !== 'canceled') {
      status.textContent = '暂时无法播放发音，可按音节自行跟读。';
    }
  };
  status.textContent = '';
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
}

function runAction(action) {
  const [kind, index] = action.split('-');
  switch (kind) {
    case 'listen': showWord(Math.min(state.learned, words.length - 1), state.learned < words.length); break;
    case 'word': showWord(Number(index)); break;
    case 'speak': speak(Number(index)); break;
    case 'done':
      state.learned = Math.min(state.learned + 1, 3);
      dialog.close();
      render();
      main.querySelector('[data-action="listen"]')?.focus({ preventScroll: true });
      break;
    case 'vocabulary': case 'report': navigate(kind); break;
    case 'review':
      showDialog('复习旧词', '<p>从近期学过的天气词组开始。</p><button class="primary" type="button" data-action="reviewWord">复习第一个词</button>');
      break;
    case 'reviewWord': dialog.close(); showWord(0); break;
    case 'sentence':
      showDialog('连词成句', '<p>把三个词排成一句话。</p><p lang="en">sunshine　I　like</p><details><summary>查看答案</summary><p lang="en">I like sunshine.</p></details>');
      break;
    case 'writing':
      showDialog('背诵与书写', '<p>写出“阳光”的英文。</p><details><summary>查看答案</summary><p lang="en">sunshine</p></details>');
      break;
    case 'student': {
      const entry = students[Number(index)];
      showDialog(entry.name, `<p class="muted">${entry.group}</p>
        <p>掌握 ${entry.words} 个词 · 正确率 ${entry.accuracy}%</p>
        <p>学习 ${entry.minutes} 分钟 · 复习 ${entry.reviews} 次 · 打卡 ${entry.days} 天</p>`);
      break;
    }
  }
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const { themeOption, role, page, action } = button.dataset;
  if (themeOption) {
    document.documentElement.dataset.theme = themeOption;
    document.querySelectorAll('[data-theme-option]').forEach((option) => option.setAttribute('aria-pressed', option === button));
  } else if (role && role !== state.role) {
    state.role = role;
    document.querySelectorAll('[data-role]').forEach((option) => option.setAttribute('aria-pressed', option === button));
    navigate('today');
  } else if (page) {
    navigate(page);
  } else if (action) {
    runAction(action);
  }
});

main.addEventListener('change', (event) => {
  if (event.target.id !== 'class-filter') return;
  state.group = event.target.value;
  render();
  document.querySelector('#class-filter').focus({ preventScroll: true });
});

render();
