'use strict';

(() => {
  const book = globalThis.ECHOLY_GRADE4_UPPER;
  const { dateKey, normalize, open, storageFor, quizModes, readSelection, saveSelection } = EcholyProgress;
  const store = storageFor(window);
  const params = new URLSearchParams(location.search);
  if (params.get('app') === '1' && !params.has('class')) {
    const last = store.get('echoly:last-class');
    if (last && /^ec_[A-Za-z0-9_-]{22}$/.test(last)) {
      location.replace('learn.html?' + new URLSearchParams({ class: last }));
      return;
    }
  }
  const classCode = params.get('class')?.trim().slice(0, 32) || '';
  const invited = /^ec_[A-Za-z0-9_-]{22}$/.test(classCode);
  const taskId = params.get('task');
  const initialView = taskId ? 'assignment' : location.hash === '#selection' ? 'manual' : 'today';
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
  let quizMode = 'wordMeaning';
  let activeView = 'today';
  let disposeRecorder;
  let classroomSync;
  let updateRecoveryCode;
  let assignment;
  let loadingTask = false;
  const personalKey = (name) => 'echoly:personal:' + encodeURIComponent(name);

  function startSync() {
    classroomSync?.stop();
    classroomSync = null;
    syncStatus.textContent = profile ? (store.available ? '进度保存在本机。' : '当前浏览器无法保存进度。') : '';
    if (!profile || (!invited && (classCode || store.get(personalKey(profile)) !== 'on'))) return;
    if (!/^https?:$/.test(location.protocol)) {
      syncStatus.textContent = '通过 Echoly 服务打开班级链接即可同步。';
      return;
    }
    classroomSync = createEcholyStudentSync({
      store, classCode, name: profile, progress: record,
      setStatus(text) {
        syncStatus.textContent = text;
        updateRecoveryCode?.();
      },
      onMerge() { if (['today', 'today-report', 'assignment'].includes(activeView)) show(activeView, false); },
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

  const tools = makeEcholyStudentTools({ node, button, actions, status, page, panel });
  const elapsed = (start) => Math.min(300, Math.round((Date.now() - start) / 1000));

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
    let recovery;
    let personalSync;
    if (invited || !classCode) {
      const extra = node('details');
      extra.append(node('summary', '换设备续学'));
      extra.open = Boolean(profile && (invited || store.get(personalKey(profile)) === 'on'));
      if (!classCode) {
        const personal = node('label', '', 'study-check');
        personalSync = node('input');
        personalSync.type = 'checkbox';
        personalSync.checked = Boolean(profile && store.get(personalKey(profile)) === 'on');
        personal.append(personalSync, node('span', '同步个人学习进度'));
        extra.append(personal);
      }
      const recoveryLabel = node('label', '原设备的续学码', 'study-field');
      recovery = node('input');
      recovery.maxLength = 64;
      recovery.autocomplete = 'off';
      recovery.spellcheck = false;
      recoveryLabel.append(recovery);
      extra.append(node('p', invited ? '使用同一班级链接和原来的昵称，再填入续学码。'
        : '启用个人同步后可获得续学码，换设备时填入原昵称和续学码。', 'muted study-hint'), recoveryLabel);
      form.insertBefore(extra, controls);
      const codeArea = node('div', null, 'study-form');
      extra.append(codeArea);
      updateRecoveryCode = () => {
        if (!classroomSync?.registered() || codeArea.children.length) return;
        const codeLabel = node('label', '本档案的续学码', 'study-field');
        const code = node('input');
        code.readOnly = true;
        code.value = classroomSync.deviceKey;
        codeLabel.append(code);
        const copyMessage = status();
        codeArea.append(codeLabel, button('复制我的续学码', async () => {
          copyMessage.textContent = await copyEcholyField(code)
            ? '续学码已复制。'
            : '续学码已选中。电脑上按 Ctrl+C 或 ⌘C，手机和平板上长按续学码并选择复制。';
        }), copyMessage);
      };
      updateRecoveryCode();
    }
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const name = input.value.trim();
      if (!name) {
        message.textContent = '请输入姓名或昵称。';
        input.focus();
        return;
      }
      const nextRecord = open(store, book.id, { classCode, name });
      const code = recovery?.value.trim().toLowerCase();
      if (code) {
        if (!/^[0-9a-f]{64}$/.test(code)) {
          message.textContent = '请输入完整的 64 位续学码。';
          recovery.focus();
          return;
        }
        submit.disabled = true;
        try {
          await restoreEcholyStudent(store, classCode, name, code, nextRecord);
        } catch (error) {
          message.textContent = error.message;
          submit.disabled = false;
          return;
        }
      }
      if (name !== profile) practiceUnit = null;
      profile = name;
      store.set(profileKey, name);
      if (invited || !classCode) store.set('echoly:last-class', classCode);
      if (personalSync) store.set(personalKey(name), personalSync.checked || code ? 'on' : 'off');
      record = nextRecord;
      show(initialView);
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
    const reviewFirst = current.due.length && (record.reminder() || !current.next);
    const plan = EcholyProgress.dailyPlan(current);
    const nextView = reviewFirst ? 'review' : current.next ? 'new' : 'today-report';
    const summary = reviewFirst ? `还有 ${current.due.length} 个词待复习。`
      : plan.remaining ? `今天还要学 ${plan.remaining} 个新词。`
        : plan.status === 'complete' ? '今天的新学与复习任务已完成。' : '今天暂无待完成的新学和复习任务。';
    const nextLabel = reviewFirst ? '开始今日复习'
      : current.next ? (current.todayCount ? `继续学第 ${current.todayCount + 1} 个词` : '开始今日学习') : '查看今日成长报告';
    intro.append(node('h2', '接下来'), node('p', summary), button(nextLabel, () => show(nextView), true));
    focus.append(intro);
    if (nextView === 'new') focus.append(sample(current.next));

    const tasks = node('section', null, 'glass tasks');
    const heading = node('h2', '学习进度');
    const newWords = node('p', `今日新词 ${current.todayCount} / ${current.dailyGoal}`, 'study-stat number');
    const review = node('p', `待复习 ${current.due.length} 个词`, 'study-stat number');
    const count = node('p', `本册已学 ${current.known.length} / ${book.entries.length}`, 'study-stat number');
    tasks.append(heading, newWords, review, count, button('查看复习', () => show('review')));

    const exercises = node('section', null, 'glass activity');
    exercises.append(node('h2', '专项练习'),
      actions(button('多题型练习', () => show('quiz')), button('拼写练习', () => show('spelling')), button('连词成句', () => show('sentence'))),
      node('p', `已完成练习 ${current.practice} 题 · 累计打卡 ${current.checkIns} 天 · 积分 ${current.points}`, 'muted study-hint'),
      actions(button('今日成长报告', () => show('today-report')), button('再练错题', () => show('mistakes'))));
    if (taskId) exercises.append(actions(button('返回班级作业', () => show('assignment'))));
    content.append(focus, tasks, exercises);
    const classLabel = invited ? '班级学习' : classCode && '班级 ' + classCode;
    main.append(page('今日学习', [classLabel, book.title].filter(Boolean).join(' · ')));
    main.append(content);
  }

  function phonicsLesson(entry, recorderPanel) {
    const { parts, pointClip, sequence, isLongPhrase, wholeRate } = EcholyPhonics;
    const longPhrase = isLongPhrase(entry.english);
    const content = node('section', null, 'phonics-lesson');
    content.setAttribute('aria-label', '拼读练习');
    const spelling = node('div', null, 'phonics-spelling');
    const soundButtons = actions();
    const playback = status();
    const modes = actions();
    const listen = button(longPhrase ? '慢速整句朗读' : '拆读跟一遍', () => {
      if (longPhrase) {
        EcholySpeech.play(entry.english, playback, entry.audio, { rate: wholeRate });
        return;
      }
      const track = sequence(entry.id, mode);
      const ends = globalThis.ECHOLY_SPLIT_TIMINGS?.[track];
      EcholySpeech.play('', playback, track, {
        deviceFallback: false,
        onTime: (time) => highlight(sounds[ends?.findIndex((end) => time < end)]),
        onStop: () => highlight(),
      });
    }, true);
    const whole = button('整词朗读', () => EcholySpeech.play(entry.english, playback, entry.audio, { rate: wholeRate }));
    const stop = button('停止播放', () => EcholySpeech.stop());
    const cueNote = node('p', '辅音点读带短提示音，最后听整词怎么拼合。', 'muted study-hint');
    content.append(node('p', entry.chinese, 'phonics-meaning'), modes, spelling, soundButtons, cueNote,
      actions(listen, whole, stop), playback, recorderPanel);
    let mode = 'phonics';
    let sounds = [];
    let selected;

    function highlight(part) {
      if (selected === part) return;
      selected?.glyph.classList.remove('is-sounding');
      selected?.control.classList.remove('is-sounding');
      selected = part;
      selected?.glyph.classList.add('is-sounding');
      selected?.control.classList.add('is-sounding');
    }

    function render(nextMode) {
      EcholySpeech.stop();
      playback.textContent = '';
      mode = nextMode;
      cueNote.hidden = mode !== 'phonics';
      for (const control of modes.children) control.setAttribute('aria-pressed', String(control.dataset.mode === mode));
      spelling.replaceChildren();
      soundButtons.replaceChildren();
      sounds = [];
      for (const word of parts(entry.english, mode)) {
        if (!word.some((part) => part.sound)) {
          if (word[0].text.trim()) spelling.append(node('span', word[0].text.trim(), 'phonics-punctuation'));
          continue;
        }
        const line = node('span', null, 'phonics-word');
        line.lang = 'en';
        for (const { text, sound } of word) {
          const glyph = node('span', text, 'phonics-glyph');
          line.append(glyph);
          if (!sound) {
            if (/[a-z]/i.test(text)) {
              glyph.classList.add('phonics-silent');
              soundButtons.append(node('span', text + ' 不发音', 'phonics-note'));
            }
            continue;
          }
          const control = button(text, () => {
            EcholySpeech.play('', playback, pointClip(sound), {
              deviceFallback: false,
              onTime: () => highlight(part),
              onStop: () => highlight(),
            });
          });
          const part = { glyph, control };
          if (mode === 'phonics') control.append(node('span', '/' + sound + '/', 'phonics-ipa'));
          control.setAttribute('aria-label', '听 ' + text + (mode === 'phonics' ? ' /' + sound + '/' : ''));
          glyph.dataset.tone = control.dataset.tone = String(sounds.length % 3);
          soundButtons.append(control);
          sounds.push(part);
        }
        spelling.append(line);
      }
    }

    for (const [value, label] of [['phonics', '自然拼读'], ['syllables', '音节拆分']]) {
      const control = button(label, () => render(value));
      control.dataset.mode = value;
      modes.append(control);
    }
    render(mode);
    return content;
  }

  function followAlong(kind) {
    const start = Date.now();
    const current = getProgress();
    const isReview = kind === 'review';
    const manual = kind === 'manual';
    const selection = manual ? readSelection(store, classCode) : null;
    const entry = isReview ? current.due[0] : manual
      ? book.entries.find((item) => selection.ids.includes(item.id) && !selection.done.includes(item.id)) : current.next;
    const title = isReview ? '复习旧词' : manual ? '自选词跟读' : '自然拼读学新词';
    const returnButton = button('回到今日学习', () => show('today'));
    if (!entry) {
      const message = manual ? '选中的词已练完。可返回教材目录重新选择。' : isReview ? '今天没有待复习的词。'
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
    const playbackLabel = node('p', '听自己的录音', 'study-hint');
    playbackLabel.hidden = true;
    playbackLabel.dataset.recordPlayback = '';
    const recorderStatus = status();
    recorderStatus.dataset.recordStatus = '';
    recorderPanel.append(node('h2', '跟读录音'), actions(recordButton, upload), playbackLabel, audio, recorderStatus);

    const message = status();
    let nextView = kind;
    const next = button('继续', () => show(nextView), true);
    next.hidden = true;
    function finish(correct) {
      complete.disabled = true;
      const today = dateKey();
      const latest = getProgress();
      const eligible = manual || (isReview ? latest.due.some((item) => item.id === entry.id) : latest.next?.id === entry.id);
      if (eligible) {
        if (manual) {
          selection.done.push(entry.id);
          selection.last = { id: entry.id, unit: entry.unit, day: entry.day, date: today };
          saveSelection(store, classCode, selection);
          if (!latest.known.some((item) => item.id === entry.id)) record.complete('learn', entry.id, today, elapsed(start));
          else if (latest.due.some((item) => item.id === entry.id)) record.complete('review', entry.id, today, elapsed(start), true);
        } else record.complete(kind === 'new' ? 'learn' : kind, entry.id, today, elapsed(start), correct);
        classroomSync?.flush();
      }
      message.textContent = correct ? '进度已更新，可以继续。' : '已记录，明天再复习这个词。';
      if (!store.available) message.textContent = '浏览器无法保存进度，本次记录仅在当前页面有效。';
      next.hidden = false;
      if (!manual) {
        const updated = getProgress();
        if (kind === 'new' && !updated.next) nextView = updated.due.length ? 'review' : 'today-report';
        if (kind === 'review' && !updated.due.length) nextView = updated.next ? 'new' : 'today-report';
        next.textContent = nextView === kind ? '继续' : { new: '继续学新词', review: '开始复习', 'today-report': '查看今日成长报告' }[nextView];
      }
      next.focus();
    }
    const complete = button(isReview ? '已掌握' : '完成跟读', () => finish(true), true);
    complete.dataset.completeStudy = '';
    const longPhrase = EcholyPhonics.isLongPhrase(entry.english);
    const syllableStatus = status();
    const word = sample(entry);
    const reviewQuestion = node('div', '', 'quiz-body');
    if (isReview) {
      const translation = word.querySelector('p:nth-child(2)');
      translation.hidden = true;
      const choices = node('div', '', 'quiz-board');
      for (const option of EcholyQuiz.choices(entry, book.entries.filter((item) => item.unit === entry.unit), 'chinese')) {
        choices.append(button(option.chinese, () => {
          for (const control of choices.children) control.disabled = true;
          translation.hidden = false;
          finish(option.id === entry.id);
        }));
      }
      reviewQuestion.append(node('h2', '选出对应的中文'), choices);
      complete.hidden = true;
    }
    const writing = node('details');
    if (manual) {
      writing.append(node('summary', '背诵与书写'));
      const hide = button('遮住英文', () => {
        const english = word.querySelector('[lang=en]');
        english.hidden = !english.hidden;
        const phonics = word.querySelector('.phonics');
        if (phonics) phonics.hidden = english.hidden;
        hide.textContent = english.hidden ? '显示英文' : '遮住英文';
      });
      const form = node('form', '', 'study-form');
      const label = node('label', '写出完整的英文词汇', 'study-field');
      const input = node('input');
      input.required = true;
      input.autocomplete = 'off';
      input.spellcheck = false;
      const submit = node('button', '检查拼写', 'primary');
      submit.type = 'submit';
      const feedback = status();
      label.append(input);
      form.append(label, actions(submit), feedback);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const correct = normalize(input.value) === normalize(entry.english);
        const day = dateKey();
        record.attempt('spelling', entry.id, day, correct);
        if (correct) record.complete('spelling', entry.id, day, elapsed(start));
        classroomSync?.flush();
        feedback.textContent = correct ? '拼写正确。' : '还有字母需要调整，再试一次。';
      });
      writing.append(actions(hide), form);
    }
    main.append(page(title, `${unit.id} · ${unit.titleZh} · 任务单第 ${entry.day} 天`),
      panel(...(kind === 'new' ? [phonicsLesson(entry, recorderPanel)] : [word, ...speechControls(entry.english),
        actions(button(longPhrase ? '慢速整句朗读' : '逐音节听', () => {
          if (longPhrase) EcholySpeech.play(entry.english, syllableStatus, entry.audio, { rate: EcholyPhonics.wholeRate });
          else EcholySpeech.play('', syllableStatus, EcholyPhonics.sequence(entry.id, 'syllables'), { deviceFallback: false });
        })),
        syllableStatus, recorderPanel]),
        ...(isReview ? [reviewQuestion] : []), ...(manual ? [writing] : []),
        actions(complete, next, returnButton), message, syncStatus));
    disposeRecorder = mountEcholyRecorder(recorderPanel, entry.english);
  }

  function retryKey({ kind, day, id }) {
    return `${profileKey}:retry:${encodeURIComponent(profile)}:${day}:${kind}:${id}`;
  }

  function mistakes() {
    const today = dateKey();
    const pending = record.events().find((event) => event.day === today && event.correct === false
      && event.kind.startsWith('attempt-') && !store.get(retryKey(event)));
    if (pending) {
      const activity = pending.kind.slice('attempt-'.length);
      return practice(activity.startsWith('practice-') ? 'quiz' : activity, { retry: pending });
    }
    main.append(page('再练错题'), panel(node('p', '今天没有需要重练的错题。'),
      actions(button('回到今日学习', () => show('today'), true))));
  }

  function studyAssignment() {
    if (assignment) return practice('quiz', { task: assignment });
    const message = status();
    message.textContent = '正在读取班级作业…';
    message.dataset.taskLoading = '';
    main.append(page('班级作业'), panel(message));
    if (!invited || !/^et_[A-Za-z0-9_-]{22}$/.test(taskId)) {
      message.textContent = '这个作业链接不完整，请向老师核对。';
      return;
    }
    if (loadingTask) return;
    loadingTask = true;
    fetch(`api/study-tasks/${classCode}/${taskId}`).then(async (result) => {
      if (!result.ok) throw new Error(result.status === 404 ? '没有找到这份作业，请向老师核对链接。' : '暂时无法读取作业。');
      assignment = (await result.json()).task;
      if (activeView === 'assignment') show('assignment', false);
    }).catch((error) => {
      const visible = main.querySelector('[data-task-loading]');
      if (activeView === 'assignment' && visible) {
        visible.textContent = error.message;
        visible.after(actions(button('重试', () => show('assignment'))));
      }
    }).finally(() => { loadingTask = false; });
  }

  function practice(kind, { retry, task } = {}) {
    const start = Date.now();
    const spelling = kind === 'spelling';
    const quiz = kind === 'quiz';
    const mode = task?.mode ?? (retry && quiz ? retry.kind.slice('attempt-practice-'.length) : quizMode);
    const activity = quiz ? 'practice-' + mode : kind;
    const title = task ? '班级作业' : retry ? '再练错题' : quiz ? '多题型练习' : spelling ? '拼写练习' : '连词成句';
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
    const content = task || retry ? panel() : panel(choice);
    if (quiz && !task && !retry) {
      const modes = node('fieldset', null, 'quiz-modes');
      modes.append(node('legend', '题型'));
      for (const [name, types] of [
        ['听音', ['listenWord', 'listenImage', 'listenFill']],
        ['看词义与图片', ['wordMeaning', 'meaningWord', 'wordImage', 'imageWord', 'classify']],
        ['补全', ['fill']],
        ['配对', ['match', 'memory']],
      ]) {
        const group = node('div');
        const options = node('div', null, 'quiz-mode-options');
        for (const type of types) {
          const control = button(quizModes[type], () => {
            if (quizMode === type) return;
            quizMode = type;
            show(kind, false);
            main.querySelector('.quiz-mode-options [aria-pressed="true"]').focus({ preventScroll: true });
          });
          control.setAttribute('aria-pressed', String(quizMode === type));
          options.append(control);
        }
        group.append(node('p', name, 'muted study-hint'), options);
        modes.append(group);
      }
      content.append(modes);
    }
    const unitName = task && book.units.find((item) => item.id === task.unit)?.titleZh;
    main.append(page(title, task ? `${unitName} · ${quizModes[mode]} · 截止 ${task.due}`
      : retry ? (quiz ? quizModes[mode] : spelling ? '拼写练习' : '连词成句') : book.title), content);

    const bank = spelling || quiz ? book.entries : sentences;
    const completed = task ? task.items.filter((id) => record.hasTask(task.id, id)).length : 0;
    if (task) content.append(node('p', `已完成 ${completed} / ${task.items.length} 题`, 'study-stat'));
    const expired = task && dateKey() > task.due;
    const entry = task ? bank.find((item) => !expired && task.items.includes(item.id) && !record.hasTask(task.id, item.id))
      : retry ? bank.find((item) => item.id === retry.id)
        : bank.find((item) => item.unit === practiceUnit && !record.has(activity, item.id, dateKey()));
    if (!entry) {
      content.append(node('p', task ? completed === task.items.length ? '这份作业已完成。' : '这份作业已截止。'
        : retry ? '找不到这道错题。' : '本单元今天的练习已完成。可以选择其他单元。', 'muted'));
      if (task || retry) content.append(actions(button('回到今日学习', () => show('today'))));
      else content.append(actions(button('再练错题', () => show('mistakes'))));
      return;
    }
    const response = status();
    const next = button('下一题', () => show(task ? 'assignment' : retry ? 'mistakes' : kind), true);
    next.hidden = true;
    function check(answer, silent = false) {
      const day = dateKey();
      if (task && day > task.due) {
        response.textContent = '这份作业已截止，当前答案不再计入作业。';
        return false;
      }
      const correct = quiz ? answer === true : normalize(answer) === normalize(entry.english);
      const firstAttempt = !retry && record.attempt(activity, entry.id, day, correct);
      if (!correct) {
        if (firstAttempt) classroomSync?.flush();
        response.textContent = silent ? '这两张不配对，再试一次。' : '答案还不完全正确，再试一次。';
        return false;
      }
      if (retry) store.set(retryKey(retry), 'done');
      else {
        record.complete(activity, entry.id, day, elapsed(start));
        if (task) record.completeTask(task.id, entry.id, day);
        classroomSync?.flush();
      }
      response.textContent = store.available ? '答对了！' : '答对了！本次记录仅在当前页面有效。';
      next.hidden = false;
      next.focus();
      return true;
    }

    if (quiz) {
      const matching = bank.filter((item) => item.unit === entry.unit);
      EcholyQuiz.render(content, { mode, entry, entries: matching, units: book.units,
        node, button, actions, speechControls, check });
      content.append(actions(next, ...(!task && !retry ? [button('再练错题', () => show('mistakes'))] : [])), response, syncStatus);
      return;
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
      content.append(node('h2', entry.chinese), ...speechControls(entry.english), form, syncStatus);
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
    updateRecoveryCode = undefined;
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
    else if (view === 'assignment') studyAssignment();
    else if (view === 'mistakes') mistakes();
    else if (view === 'new' || view === 'review' || view === 'manual') followAlong(view);
    else if (view === 'plan') main.append(...tools.plan(getProgress(), record, dateKey(), () => {
      classroomSync?.flush();
      show('plan');
    }));
    else if (view === 'today-report' || view === 'report') {
      const today = dateKey();
      const wordIds = new Set(record.events().filter((event) => event.kind === 'learn' && event.day === today).map((event) => event.id));
      const report = tools.report(getProgress(), view === 'today-report', profile, book.entries.filter((entry) => wordIds.has(entry.id)),
        (text, message) => EcholySpeech.play(text, message));
      if (view === 'today-report') report.at(-1).append(actions(button('再练错题', () => show('mistakes'))));
      main.append(...report);
    } else if (view === 'rewards') main.append(...tools.rewards(getProgress()));
    else practice(view);
    if (!needsProfile && !main.contains(syncStatus)) main.append(syncStatus);
    if (!store.available) main.append(node('p', '浏览器暂时无法保存学习进度，请保留当前页面。', 'muted study-status'));
    if (focus) main.querySelector('h1').focus();
  }

  for (const control of navButtons) control.addEventListener('click', () => show(control.dataset.view));
  profileButton.addEventListener('click', () => show('profile'));
  addEventListener('storage', () => { if (profile && activeView === 'today') show('today', false); });
  addEventListener('online', () => classroomSync?.flush());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) classroomSync?.refresh(); });
  addEventListener('storage', () => classroomSync?.flush());
  addEventListener('pagehide', () => {
    EcholySpeech.stop();
    disposeRecorder?.();
  });
  addEventListener('pageshow', (event) => { if (event.persisted) show(activeView, false); });
  show(initialView, false);
  startSync();
})();
