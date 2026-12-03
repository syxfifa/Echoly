'use strict';

(() => {
  const book = globalThis.ECHOLY_GRADE4_UPPER;
  const { dateKey, goal, normalize, open, storageFor } = EcholyProgress;
  const store = storageFor(window);
  const classCode = new URLSearchParams(location.search).get('class')?.trim().slice(0, 32) || '';
  const invited = /^ec_[A-Za-z0-9_-]{22}$/.test(classCode);
  const profileKey = 'echoly:profile:' + encodeURIComponent(classCode);
  const byId = (id) => document.getElementById(id);
  const main = byId('study');
  const profileButton = byId('profile-button');
  const syncStatus = byId('sync-status');
  const navigation = byId('study-nav');
  const navButtons = [...navigation.querySelectorAll('[data-view]')];
  if (classCode) byId('study-catalog').href = 'index.html?' + new URLSearchParams({ class: classCode });
  const sentences = book.sentences.map((entry, index) => ({ ...entry, id: index + 1 }));
  let profile = store.get(profileKey);
  let record = profile ? open(store, book.id, { classCode, name: profile }) : null;
  let practiceUnit;
  let activeView = 'today';
  let disposeRecorder;
  let classroomSync;

  function startSync() {
    classroomSync?.stop();
    classroomSync = null;
    syncStatus.textContent = '';
    if (!profile || !invited) return;
    if (!/^https?:$/.test(location.protocol)) {
      syncStatus.textContent = '通过 Echoly 服务打开班级链接即可同步。';
      return;
    }
    classroomSync = createEcholyStudentSync({
      store, classCode, name: profile, progress: record,
      setStatus(text) { syncStatus.textContent = text; },
    });
    classroomSync.flush();
  }

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function button(text, run, primary = false) {
    const element = node('button', text, primary ? 'primary' : 'quiet');
    element.type = 'button';
    element.addEventListener('click', run);
    return element;
  }

  function actions(...children) {
    const content = node('div', null, 'study-actions');
    content.append(...children);
    return content;
  }

  function status() {
    const message = node('p', null, 'muted study-status');
    message.setAttribute('role', 'status');
    return message;
  }

  function page(title, subtitle) {
    const header = node('div', null, 'page-title');
    const copy = node('div');
    const heading = node('h1', title);
    heading.tabIndex = -1;
    copy.append(heading);
    if (subtitle) copy.append(node('p', subtitle, 'muted'));
    header.append(copy);
    return header;
  }

  function panel(...children) {
    const section = node('section', null, 'glass study-panel');
    section.append(...children);
    return section;
  }

  function sample(entry) {
    const wrapper = node('div', null, 'word-sample');
    const word = node('p', entry.english, 'word');
    word.lang = 'en';
    wrapper.append(word, node('p', entry.chinese));
    if (entry.phonics?.length) {
      const phonics = node('p', entry.phonics.join(' · '), 'phonics');
      phonics.lang = 'en';
      wrapper.append(phonics);
    }
    return wrapper;
  }

  function speechControls(text) {
    const message = status();
    const controls = actions(button('听示范发音', () => EcholySpeech.play(text, message)));
    return [controls, message];
  }

  function getProgress() {
    return record.snapshot(book.entries, dateKey());
  }

  function showProfile() {
    const form = node('form', null, 'study-form');
    const label = node('label', '姓名或昵称', 'study-field');
    const input = node('input');
    input.name = 'name';
    input.maxLength = 24;
    input.required = true;
    input.value = profile || '';
    label.append(input);
    const submit = node('button', '进入学习', 'primary');
    submit.type = 'submit';
    const message = status();
    const controls = actions(submit);
    if (profile) controls.append(button('返回', () => show('today')));
    form.append(label, controls, message);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const name = input.value.trim();
      if (!name) {
        message.textContent = '请输入姓名或昵称。';
        input.focus();
        return;
      }
      if (name !== profile) practiceUnit = null;
      profile = name;
      store.set(profileKey, name);
      record = open(store, book.id, { classCode, name });
      show('today');
      startSync();
    });
    main.append(page('开始学习', invited ? '班级邀请 · 四年级英语上册' : classCode ? '班级 ' + classCode : '四年级英语上册'),
      panel(node('p', invited ? '填写姓名或昵称后即可加入。学习进度会同步给老师。'
        : '填写姓名或昵称后即可开始。进度保存在当前浏览器。', 'muted'), form));
  }

  function dashboard() {
    const current = getProgress();
    const content = node('div', null, 'dashboard study-layout');
    const focus = node('section', null, 'glass focus');
    const intro = node('div', null, 'focus-copy');
    const today = current.next ? `还差 ${goal - current.todayCount} 个新词，完成今日目标。`
      : current.known.length === book.entries.length ? '本册新词已全部学完。' : '今日新词目标已完成。';
    intro.append(node('h2', '跟读新词'), node('p', today),
      button('继续学新词', () => show('new'), true));
    if (!current.next) intro.lastElementChild.disabled = true;
    focus.append(intro);
    if (current.next) focus.append(sample(current.next));

    const tasks = node('section', null, 'glass tasks');
    const heading = node('h2', '学习进度');
    const newWords = node('p', `今日新词 ${current.todayCount} / ${goal}`, 'study-stat number');
    const review = node('p', `待复习 ${current.due.length} 个词`, 'study-stat number');
    const count = node('p', `本册已学 ${current.known.length} / ${book.entries.length}`, 'study-stat number');
    tasks.append(heading, newWords, review, count, button('查看复习', () => show('review')));

    const exercises = node('section', null, 'glass activity');
    exercises.append(node('h2', '专项练习'),
      actions(button('拼写练习', () => show('spelling')), button('连词成句', () => show('sentence'))),
      node('p', `已完成拼写 ${current.spelling} 题 · 连词成句 ${current.sentences} 题`, 'muted study-hint'));
    content.append(focus, tasks, exercises);
    const classLabel = invited ? '班级学习' : classCode && '班级 ' + classCode;
    main.append(page('今日学习', [classLabel, book.title].filter(Boolean).join(' · ')), content);
  }

  function followAlong(kind) {
    const current = getProgress();
    const isReview = kind === 'review';
    const entry = isReview ? current.due[0] : current.next;
    const title = isReview ? '复习旧词' : '跟读新词';
    const returnButton = button('回到今日学习', () => show('today'));
    if (!entry) {
      const message = isReview ? '今天没有待复习的词。'
        : current.known.length === book.entries.length ? '本册新词已全部学完。' : '今天的新词目标已完成。';
      main.append(page(title), panel(node('p', message), actions(returnButton)));
      return;
    }
    const unit = book.units.find((item) => item.id === entry.unit);
    const recorderPanel = node('div', null, 'study-recorder');
    const recordButton = node('button', '开始录音', 'quiet');
    recordButton.type = 'button';
    recordButton.dataset.record = '';
    const upload = node('label', '选择录音文件', 'quiet study-file');
    const file = node('input');
    file.type = 'file';
    file.accept = 'audio/*,.m4a,.mp3,.wav,.ogg,.webm';
    upload.append(file);
    const audio = node('audio');
    audio.controls = true;
    audio.hidden = true;
    audio.setAttribute('aria-label', '跟读录音回放');
    const recorderStatus = status();
    recorderStatus.dataset.recordStatus = '';
    recorderPanel.append(actions(recordButton, upload), audio, recorderStatus);

    const message = status();
    const next = button('继续', () => show(kind), true);
    next.hidden = true;
    const complete = button(isReview ? '完成复习' : '完成跟读', () => {
      complete.disabled = true;
      const today = dateKey();
      const latest = getProgress();
      const eligible = isReview ? latest.due.some((item) => item.id === entry.id) : latest.next?.id === entry.id;
      if (eligible) {
        record.complete(kind === 'new' ? 'learn' : kind, entry.id, today);
        classroomSync?.flush();
      }
      message.textContent = '进度已更新，可以继续。';
      if (!store.available) message.textContent = '浏览器无法保存进度，本次记录仅在当前页面有效。';
      next.hidden = false;
      next.focus();
    }, true);
    main.append(page(title, `${unit.id} · ${unit.titleZh} · 任务单第 ${entry.day} 天`),
      panel(sample(entry), ...speechControls(entry.english), recorderPanel, actions(complete, next, returnButton), message));
    disposeRecorder = mountEcholyRecorder(recorderPanel);
  }

  function practice(kind) {
    const spelling = kind === 'spelling';
    const title = spelling ? '拼写练习' : '连词成句';
    const current = getProgress();
    practiceUnit ??= current.next?.unit || current.known.at(-1)?.unit || book.units[0].id;
    const label = node('label', '选择单元', 'study-field');
    const select = node('select');
    for (const unit of book.units) select.add(new Option(unit.id + ' · ' + unit.titleZh, unit.id));
    select.value = practiceUnit;
    select.addEventListener('change', () => {
      practiceUnit = select.value;
      show(kind, false);
      main.querySelector('select').focus();
    });
    label.append(select);
    const choice = node('div', null, 'study-choice');
    choice.append(label);
    const content = panel(choice);
    main.append(page(title, book.title), content);

    const bank = spelling ? book.entries : sentences;
    const entry = bank.find((item) => item.unit === practiceUnit && !record.has(kind, item.id, dateKey()));
    if (!entry) {
      content.append(node('p', '本单元今天的练习已完成。可以选择其他单元。', 'muted'));
      return;
    }
    const response = status();
    const next = button('下一题', () => show(kind), true);
    next.hidden = true;
    function check(answer) {
      const day = dateKey();
      const correct = normalize(answer) === normalize(entry.english);
      const firstAttempt = record.attempt(kind, entry.id, day, correct);
      if (!correct) {
        if (firstAttempt) classroomSync?.flush();
        response.textContent = '答案还不完全正确，再试一次。';
        return false;
      }
      record.complete(kind, entry.id, day);
      classroomSync?.flush();
      response.textContent = store.available ? '答对了！' : '答对了！本次记录仅在当前页面有效。';
      next.hidden = false;
      next.focus();
      return true;
    }

    if (spelling) {
      const form = node('form', null, 'study-form');
      const field = node('label', '根据中文提示写出英文，也可以先听发音。', 'study-field');
      const input = node('input');
      input.required = true;
      input.autocomplete = 'off';
      input.autocapitalize = 'off';
      input.spellcheck = false;
      input.lang = 'en';
      field.append(input);
      const submit = node('button', '检查答案', 'primary');
      submit.type = 'submit';
      form.append(field, actions(submit, next), response);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        if (check(input.value)) {
          submit.disabled = true;
          input.readOnly = true;
        }
      });
      content.append(node('h2', entry.chinese), ...speechControls(entry.english), form);
      return;
    }

    const ordered = entry.english.trim().split(/\s+/);
    const tokens = [...ordered.slice(1), ordered[0]];
    const chosen = [];
    const answer = node('p', '依次点选下方的单词', 'study-answer');
    answer.setAttribute('aria-live', 'polite');
    const tray = node('div', null, 'study-word-bank');
    const undo = button('撤回一词', () => {
      const chip = chosen.pop();
      chip.disabled = false;
      updateAnswer();
      if (!chosen.length) chip.focus();
    });
    const submit = button('检查答案', () => {
      if (check(chosen.map((chip) => chip.textContent).join(' '))) {
        undo.disabled = true;
        submit.disabled = true;
      }
    }, true);
    function updateAnswer() {
      answer.textContent = chosen.map((chip) => chip.textContent).join(' ') || '依次点选下方的单词';
      answer.lang = chosen.length ? 'en' : 'zh-CN';
      undo.disabled = !chosen.length;
      submit.disabled = chosen.length !== tokens.length;
      response.textContent = '';
    }
    for (const token of tokens) {
      const chip = button(token, () => {
        chip.disabled = true;
        chosen.push(chip);
        updateAnswer();
        (tray.querySelector('button:not(:disabled)') ?? submit).focus();
      });
      chip.lang = 'en';
      tray.append(chip);
    }
    updateAnswer();
    content.append(node('h2', entry.chinese), answer, tray, actions(undo, submit, next), response);
  }

  function show(view, focus = true) {
    disposeRecorder?.();
    disposeRecorder = null;
    EcholySpeech.stop();
    main.replaceChildren();
    activeView = view;
    const needsProfile = !profile || view === 'profile';
    navigation.hidden = needsProfile;
    profileButton.hidden = needsProfile;
    profileButton.textContent = profile || '学习档案';
    profileButton.setAttribute('aria-label', profile ? '切换学习档案，当前为 ' + profile : '学习档案');
    for (const control of navButtons) {
      if (control.dataset.view === view) control.setAttribute('aria-current', 'page');
      else control.removeAttribute('aria-current');
    }
    byId('today').textContent = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' }).format(new Date());
    if (needsProfile) showProfile();
    else if (view === 'today') dashboard();
    else if (view === 'new' || view === 'review') followAlong(view);
    else practice(view);
    if (!store.available) main.append(node('p', '浏览器暂时无法保存学习进度，请保留当前页面。', 'muted study-status'));
    if (focus) main.querySelector('h1').focus();
  }

  for (const control of navButtons) control.addEventListener('click', () => show(control.dataset.view));
  profileButton.addEventListener('click', () => show('profile'));
  addEventListener('storage', () => { if (profile && activeView === 'today') show('today', false); });
  addEventListener('online', () => classroomSync?.flush());
  addEventListener('storage', () => classroomSync?.flush());
  addEventListener('pagehide', () => disposeRecorder?.());
  addEventListener('pageshow', (event) => { if (event.persisted) show(activeView, false); });
  show('today', false);
  startSync();
})();
