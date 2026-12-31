'use strict';

(() => {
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
  let currentTaskId = params.get('task') || '';
  const requestedView = params.get('view');
  const initialView = currentTaskId ? 'assignment'
    : requestedView === 'tasks' ? 'tasks'
      : location.hash === '#selection' ? 'manual' : 'today';
  const requestedBook = params.get('book')?.trim() || '';
  let bookId = EcholyBooks.resolveBookId(requestedBook || (!invited ? EcholyBooks.rememberedBook() : ''));
  let book = EcholyBooks.get(bookId) || globalThis.ECHOLY_GRADE4_UPPER;
  EcholySpeech.useBook(book);
  const profileKey = 'echoly:profile:' + encodeURIComponent(classCode);
  const byId = (id) => document.getElementById(id);
  const main = byId('study');
  const profileButton = byId('profile-button');
  const syncStatus = byId('sync-status');
  const navigation = byId('study-nav');
  const navButtons = [...navigation.querySelectorAll('[data-view]')];
  const moreToggle = byId('study-more-toggle');
  const moreLabel = moreToggle?.querySelector('.study-more-label');
  function updateCatalogLink() {
    const link = byId('study-catalog');
    if (!link) return;
    if (invited) {
      link.hidden = true;
      return;
    }
    link.hidden = false;
    const query = new URLSearchParams();
    if (classCode) query.set('class', classCode);
    if (book.id !== EcholyBooks.defaultBookId) query.set('book', book.id);
    link.href = 'index.html' + (query.toString() ? '?' + query : '');
  }
  updateCatalogLink();
  let sentences = book.sentences.map((entry, index) => ({ ...entry, id: index + 1 }));
  let profile = store.get(profileKey);
  let record = profile ? open(store, book.id, { classCode, name: profile }) : null;
  let practiceUnit;
  const imageQuizModes = new Set(['listenImage', 'wordImage', 'imageWord']);
  const bookHasIllustrations = () => book.entries.some((item) => Boolean(item.illustration));
  let quizMode = 'wordMeaning';
  let activeView = 'today';
  let disposeRecorder;
  let classroomSync;
  let updateRecoveryCode;
  let assignment;
  let loadingTask = false;
  let taskFilter = 'all';
  let planSaved = false;
  let taskList = { loading: false, loaded: false, error: '', className: '', today: '', tasks: [] };
  const personalKey = (name) => 'echoly:personal:' + encodeURIComponent(name);
  const selectionScope = () => (classCode ? classCode : book.id !== EcholyBooks.defaultBookId ? 'book:' + book.id : '');

  async function switchBook(nextBookId) {
    const resolved = EcholyBooks.resolveBookId(nextBookId);
    if (resolved === book.id && EcholyBooks.get(resolved)) return;
    const loaded = await EcholyBooks.load(resolved, { withTiming: true });
    bookId = resolved;
    book = loaded;
    practiceUnit = null;
    if (!bookHasIllustrations() && imageQuizModes.has(quizMode)) quizMode = 'wordMeaning';
    sentences = book.sentences.map((entry, index) => ({ ...entry, id: index + 1 }));
    EcholySpeech.useBook(book);
    if (!invited) EcholyBooks.rememberBook(book.id);
    updateCatalogLink();
    if (profile) record = open(store, book.id, { classCode, name: profile });
  }

  function setMobileNavExpanded(expanded) {
    navigation.dataset.expanded = String(expanded);
    if (moreToggle) {
      moreToggle.setAttribute('aria-expanded', String(expanded));
      if (moreLabel) moreLabel.textContent = expanded ? '收起' : '更多';
    }
  }

  function currentStudentCode() {
    return classroomSync?.studentCode?.() || getEcholyStudentCode(store, classCode, profile, book.id);
  }

  function currentDuplicateName() {
    return classroomSync?.duplicateName?.() || hasEcholyDuplicateName(store, classCode, profile, book.id);
  }

  function syncActive() {
    return Boolean(profile && (invited || (!classCode && store.get(personalKey(profile)) === 'on')));
  }

  function startSync() {
    classroomSync?.stop();
    classroomSync = null;
    syncStatus.textContent = profile ? (store.available ? '进度保存在本机。' : '当前浏览器无法保存进度。') : '';
    if (!syncActive()) return;
    if (!/^https?:$/.test(location.protocol)) {
      syncStatus.textContent = '通过 Echoly 服务打开班级链接即可同步。';
      return;
    }
    classroomSync = createEcholyStudentSync({
      store, classCode, bookId: book.id, name: profile, progress: record,
      setStatus(text) {
        syncStatus.textContent = text;
        updateRecoveryCode?.();
      },
      onMerge() {
        if (['today', 'today-report', 'assignment', 'tasks'].includes(activeView)) show(activeView, false);
      },
      onMeta() {
        updateRecoveryCode?.();
        if (activeView === 'today') show('today', false);
      },
      async onBookChange(serverBookId) {
        if (!serverBookId || serverBookId === book.id) return;
        try {
          await switchBook(serverBookId);
          show(activeView, false);
          startSync();
        } catch {}
      },
    });
    classroomSync.flush();
  }

  function loadTaskList(force = false) {
    if (!invited || taskList.loading || (taskList.loaded && !force)) return;
    if (!/^https?:$/.test(location.protocol)) {
      taskList = { ...taskList, loading: false, error: '请通过 Echoly 服务打开班级链接查看作业。' };
      if (activeView === 'tasks') show('tasks', false);
      return;
    }
    taskList = { ...taskList, loading: true, error: '' };
    if (activeView === 'tasks') show('tasks', false);
    fetch(`api/study-tasks/${classCode}`).then(async (result) => {
      if (!result.ok) {
        throw new Error(result.status === 404 ? '没有找到这个班级的作业，请向老师核对班级链接。' : '暂时无法读取班级作业。');
      }
      const data = await result.json();
      taskList = {
        loading: false, loaded: true, error: '',
        className: data.className || '', today: data.today || dateKey(),
        tasks: Array.isArray(data.tasks) ? data.tasks : [],
      };
      if (currentTaskId && !assignment) {
        assignment = taskList.tasks.find((item) => item.id === currentTaskId) || null;
      }
      if (activeView === 'tasks' || activeView === 'today') show(activeView, false);
    }).catch((error) => {
      taskList = { ...taskList, loading: false, error: error.message || '暂时无法读取班级作业。' };
      if (activeView === 'tasks') show('tasks', false);
    });
  }

  function classifyTask(task, today) {
    const completed = task.items.filter((id) => record.hasTask(task.id, id)).length;
    const total = task.items.length;
    const state = completed >= total ? 'completed' : today > task.due ? 'expired' : 'pending';
    return { completed, total, state };
  }

  function orderedTaskItems(task) {
    if (!task?.shuffle) return task.items;
    const hashOf = (id) => {
      const text = `${task.id}:${profile || ''}:${id}`;
      let hash = 2166136261;
      for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      return hash >>> 0;
    };
    return [...task.items].sort((a, b) => hashOf(a) - hashOf(b));
  }

  function openTask(task) {
    currentTaskId = task.id;
    assignment = task;
    if (params.has('task')) {
      const nextParams = new URLSearchParams(location.search);
      nextParams.set('task', task.id);
      history.replaceState(null, '', 'learn.html?' + nextParams);
    }
    show('assignment');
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

  function duplicateNotice(includeProfileAction = false) {
    if (!profile || !currentDuplicateName()) return null;
    const code = currentStudentCode();
    const box = node('section', null, 'glass study-notice');
    box.setAttribute('role', 'status');
    const text = code
      ? `班级中有同名同学。请记好你的专属学生码 ${code}，换设备时凭学生码恢复，老师也会按学生码区分你们。`
      : '班级中有同名同学。同步完成后会生成你的 8 位专属学生码，换设备时请凭学生码恢复。';
    box.append(node('p', text, 'study-notice-copy'));
    const controls = [];
    let copyFeedback;
    if (code) {
      const hiddenField = node('input');
      hiddenField.readOnly = true;
      hiddenField.value = code;
      hiddenField.className = 'study-code-hidden';
      hiddenField.tabIndex = -1;
      hiddenField.setAttribute('aria-hidden', 'true');
      copyFeedback = status();
      box.append(hiddenField);
      controls.push(button('复制学生码', async () => {
        copyFeedback.textContent = await copyEcholyField(hiddenField)
          ? `学生码 ${code} 已复制。`
          : `请记录学生码：${code}`;
      }));
    }
    if (includeProfileAction) controls.push(button('查看学习档案', () => show('profile')));
    if (controls.length) box.append(actions(...controls));
    if (copyFeedback) box.append(copyFeedback);
    return box;
  }

  function sample(entry) {
    const wrapper = node('div', null, 'word-sample');
    const word = node('p', entry.english, 'word');
    word.lang = 'en';
    wrapper.append(word, node('p', entry.chinese));
    const syllableParts = EcholyPhonics.parts(entry.english, 'syllables');
    const syllableCount = syllableParts.flat().filter((part) => part.sound).length;
    const displayWords = syllableCount > 1
      ? syllableParts
      : EcholyPhonics.parts(entry.english, 'phonics');
    const displayGroups = displayWords
      .map((tokens) => tokens.filter((part) => part.sound).map((part) => part.text).join(' · '))
      .filter(Boolean);
    const fallbackText = entry.phonics?.length ? entry.phonics.join(' · ') : '';
    const splitText = displayGroups.length ? displayGroups.join('   ') : fallbackText;
    if (splitText) {
      const phonics = node('p', splitText, 'phonics');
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
    form.noValidate = true;
    const label = node('label', '姓名或昵称', 'study-field');
    const input = node('input');
    input.name = 'name';
    input.maxLength = 24;
    input.value = profile || '';
    input.placeholder = '例如 王小明';
    label.append(input);
    const submit = node('button', profile ? '保存并继续' : '进入学习', 'primary');
    submit.type = 'submit';
    const message = status();
    const controls = actions(submit);
    if (profile) {
      controls.append(
        button('返回学习', () => show('today')),
        button('切换其他同学', () => {
          classroomSync?.stop();
          classroomSync = null;
          profile = '';
          record = null;
          store.set(profileKey, '');
          syncStatus.textContent = '';
          show('profile');
        }),
      );
    }
    form.append(label);

    let recovery;
    let personalSync;
    const codeShowcase = node('div', null, 'study-code-card');
    codeShowcase.hidden = true;

    if (invited || !classCode) {
      if (!classCode) {
        const personal = node('label', '', 'study-check');
        personalSync = node('input');
        personalSync.type = 'checkbox';
        personalSync.checked = Boolean(profile && store.get(personalKey(profile)) === 'on');
        personal.append(personalSync, node('span', '同步个人学习进度（生成 8 位学生码，方便换设备续学）'));
        form.append(personal);
      }

      const extra = node('details', null, 'study-recovery-details');
      extra.append(node('summary', profile ? '用学生码恢复其他设备档案' : '已有学生码？换设备恢复档案'));
      const recoveryLabel = node('label', '8 位学生码（也兼容旧版 64 位续学码）', 'study-field');
      recovery = node('input');
      recovery.name = 'studentCode';
      recovery.maxLength = 64;
      recovery.autocomplete = 'off';
      recovery.autocapitalize = 'characters';
      recovery.spellcheck = false;
      recovery.placeholder = '例如 K7M4P9X2';
      recoveryLabel.append(recovery);
      extra.append(
        node('p', invited
          ? '换手机、平板或电脑时，在同一班级链接下输入 8 位学生码即可找回档案（姓名可留空）。'
          : '在原设备开启个人同步后会生成 8 位学生码，填入学生码即可找回个人进度。', 'muted study-hint'),
        recoveryLabel,
      );
      form.append(extra);

      updateRecoveryCode = () => {
        codeShowcase.replaceChildren();
        const savedCode = currentStudentCode();
        const duplicate = currentDuplicateName();
        if (!profile || (!savedCode && !syncActive())) {
          codeShowcase.hidden = true;
          return;
        }
        codeShowcase.hidden = false;
        codeShowcase.append(node('h2', '我的学生码'));
        if (duplicate) {
          codeShowcase.append(node('p', '班级中有同名同学，请以这组专属学生码区分和恢复你的学习档案。', 'study-duplicate-tag'));
        }
        if (savedCode) {
          const codeLabel = node('label', '专属 8 位学生码（不含 0、1、I、O）', 'study-field');
          const codeField = node('input');
          codeField.readOnly = true;
          codeField.value = savedCode;
          codeField.className = 'study-code-input';
          codeLabel.append(codeField);
          const copyMessage = status();
          codeShowcase.append(
            codeLabel,
            actions(button('复制我的学生码', async () => {
              copyMessage.textContent = await copyEcholyField(codeField)
                ? '学生码已复制。换设备时填入即可恢复学习记录。'
                : '学生码已选中。电脑上按 Ctrl+C 或 ⌘C，手机和平板上长按并选择复制。';
            })),
            node('p', '请把这 8 位学生码记在课本扉页或发给家长，换设备时输入即可恢复进度。', 'muted study-hint'),
            copyMessage,
          );
        } else {
          codeShowcase.append(node('p', '联网同步完成后会自动生成你的 8 位学生码。', 'muted study-hint'));
        }
      };
      updateRecoveryCode();
    }

    form.append(controls, message);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const typedName = input.value.trim();
      const rawCode = recovery?.value.trim() || '';
      const byStudentCode = isEcholyStudentCode(rawCode);
      if (!typedName && !byStudentCode) {
        message.textContent = rawCode
          ? '请输入 8 位学生码（不含数字 0、1 和字母 I、O），或先填昵称再输入旧版 64 位续学码。'
          : '请输入姓名或昵称；若已有 8 位学生码，也可展开下方直接填入学生码恢复。';
        (rawCode ? recovery : input).focus();
        return;
      }
      let nextName = typedName;
      let nextRecord = nextName ? open(store, book.id, { classCode, name: nextName }) : null;
      if (rawCode) {
        submit.disabled = true;
        try {
          const restored = await restoreEcholyStudent(store, classCode, typedName, rawCode,
            (resolvedName, resolvedBookId) => open(store, resolvedBookId || book.id, { classCode, name: resolvedName }), book.id);
          if (restored.bookId && restored.bookId !== book.id) await switchBook(restored.bookId);
          nextName = restored.name;
          nextRecord = restored.progress;
          input.value = nextName;
        } catch (error) {
          message.textContent = error.message;
          submit.disabled = false;
          recovery.focus();
          return;
        }
      }
      if (nextName !== profile) practiceUnit = null;
      profile = nextName;
      store.set(profileKey, nextName);
      if (invited || !classCode) store.set('echoly:last-class', classCode);
      if (personalSync) store.set(personalKey(nextName), personalSync.checked || Boolean(rawCode) ? 'on' : 'off');
      record = nextRecord;
      show(profile && activeView === 'profile' && !rawCode ? 'today' : initialView);
      startSync();
    });

    const subtitle = invited ? `班级邀请 · ${book.title}` : classCode ? '班级 ' + classCode : book.title;
    const intro = invited ? '填写姓名或昵称后即可加入，系统会为你生成好记的 8 位学生码。'
      : '填写姓名或昵称后即可开始。进度保存在当前浏览器，也可开启个人同步获取 8 位学生码。';
    main.append(page(profile ? '学习档案' : '开始学习', subtitle), panel(codeShowcase, node('p', intro, 'muted'), form));
  }

  function dashboard() {
    if (invited && !taskList.loaded && !taskList.loading && !taskList.error) loadTaskList();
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
    const taskControls = [];
    if (current.due.length && nextView !== 'review') taskControls.push(button('查看复习', () => show('review')));
    if (invited) {
      const todayRef = taskList.today || dateKey();
      const pendingCount = taskList.loaded
        ? taskList.tasks.filter((item) => classifyTask(item, todayRef).state === 'pending').length
        : 0;
      taskControls.push(button(pendingCount ? `我的作业（待完成 ${pendingCount}）` : '我的作业', () => show('tasks')));
    }
    tasks.append(heading, newWords, review, count, ...(taskControls.length ? [actions(...taskControls)] : []));

    const exercises = node('section', null, 'glass activity');
    exercises.append(node('h2', '专项练习'),
      actions(button('多题型练习', () => show('quiz')), button('拼写练习', () => show('spelling')), button('连词成句', () => show('sentence'))),
      node('p', `已完成练习 ${current.practice} 题 · 累计打卡 ${current.checkIns} 天 · 积分 ${current.points}`, 'muted study-hint'),
      actions(button('今日成长报告', () => show('today-report')), button('再练错题', () => show('mistakes'))));
    if (currentTaskId) exercises.append(actions(button('继续当前作业', () => show('assignment'))));
    content.append(focus, tasks, exercises);
    const classLabel = taskList.className || (invited ? '班级学习' : classCode && '班级 ' + classCode);
    main.append(page('今日学习', [classLabel, book.title].filter(Boolean).join(' · ')));
    const notice = duplicateNotice(true);
    if (notice) main.append(notice);
    main.append(content);
  }

  function studyTasksCenter() {
    const subtitle = [taskList.className || (invited ? '班级学习' : '个人学习'), book.title].filter(Boolean).join(' · ');
    main.append(page('我的作业', subtitle));
    if (!invited) {
      const lastClass = store.get('echoly:last-class');
      const hasSavedClass = Boolean(lastClass && /^ec_[A-Za-z0-9_-]{22}$/.test(lastClass));
      const box = panel(node('p', hasSavedClass
        ? '当前打开的是个人学习页。切换到你加入过的班级后，就能查看老师布置的全部作业。'
        : '加入老师创建的班级后，待完成、已完成和已截止的作业都会汇总在这里。请先打开老师发送的班级邀请链接。'));
      const controls = [];
      if (hasSavedClass) {
        controls.push(button('进入我的班级作业', () => {
          location.href = 'learn.html?' + new URLSearchParams({ class: lastClass, view: 'tasks' });
        }, true));
      }
      controls.push(button('回到今日学习', () => show('today'), !hasSavedClass));
      box.append(actions(...controls));
      main.append(box);
      return;
    }

    if (!taskList.loaded && !taskList.loading && !taskList.error) {
      loadTaskList();
      return;
    }

    const todayRef = taskList.today || dateKey();
    const enriched = taskList.tasks.map((task) => ({ task, ...classifyTask(task, todayRef) }));
    const counts = {
      all: enriched.length,
      pending: enriched.filter((item) => item.state === 'pending').length,
      completed: enriched.filter((item) => item.state === 'completed').length,
      expired: enriched.filter((item) => item.state === 'expired').length,
    };
    const filterLabels = {
      all: `全部 (${counts.all})`,
      pending: `待完成 (${counts.pending})`,
      completed: `已完成 (${counts.completed})`,
      expired: `已截止 (${counts.expired})`,
    };

    const toolbar = node('div', null, 'study-tasks-toolbar');
    const filterGroup = node('div', null, 'study-actions');
    filterGroup.setAttribute('role', 'group');
    filterGroup.setAttribute('aria-label', '作业状态筛选');
    for (const [key, text] of Object.entries(filterLabels)) {
      const chip = button(text, () => {
        if (taskFilter === key) return;
        taskFilter = key;
        show('tasks', false);
        main.querySelector(`[data-task-filter="${key}"]`)?.focus({ preventScroll: true });
      });
      chip.dataset.taskFilter = key;
      chip.setAttribute('aria-pressed', String(taskFilter === key));
      filterGroup.append(chip);
    }
    const refreshBtn = button(taskList.loading ? '正在刷新…' : '刷新作业', () => loadTaskList(true));
    refreshBtn.disabled = taskList.loading;
    toolbar.append(filterGroup, refreshBtn);

    const content = panel(toolbar);
    if (taskList.loading && !taskList.loaded) {
      const loadingMsg = status();
      loadingMsg.textContent = '正在读取班级作业…';
      content.append(loadingMsg);
      main.append(content);
      return;
    }
    if (taskList.error) {
      const errorMsg = status();
      errorMsg.textContent = taskList.error;
      content.append(errorMsg, actions(button('重试', () => loadTaskList(true), true)));
      main.append(content);
      return;
    }
    if (!enriched.length) {
      content.append(
        node('p', '老师还没有布置班级作业。可以先完成今日新词或复习任务。', 'muted'),
        actions(button('去今日学习', () => show('today'), true)),
      );
      main.append(content);
      return;
    }

    const orderRank = { pending: 0, completed: 1, expired: 2 };
    const visible = enriched
      .filter((item) => taskFilter === 'all' || item.state === taskFilter)
      .sort((left, right) => {
        if (left.state !== right.state) return orderRank[left.state] - orderRank[right.state];
        if (left.state === 'pending' && left.task.due !== right.task.due) {
          return left.task.due.localeCompare(right.task.due);
        }
        return 0;
      });

    if (!visible.length) {
      const emptyNames = { pending: '待完成', completed: '已完成', expired: '已截止' };
      content.append(node('p', `当前没有${emptyNames[taskFilter] || ''}的作业。`, 'muted'));
      main.append(content);
      return;
    }

    const list = node('ul', null, 'study-task-list');
    const stateLabels = { pending: '待完成', completed: '已完成', expired: '已截止' };
    for (const { task, completed, total, state } of visible) {
      const item = node('li', null, 'study-task-item');
      const unitName = book.units.find((unit) => unit.id === task.unit)?.titleZh || task.unit;
      const modeName = quizModes[task.mode] || task.mode;
      const head = node('div', null, 'study-task-head');
      const badgeState = state === 'pending' && task.due === todayRef ? 'due-today' : state;
      const badge = node('span', badgeState === 'due-today' ? '今日截止' : stateLabels[state], 'study-task-badge');
      badge.dataset.state = badgeState;
      head.append(node('h2', `${task.unit} · ${unitName} · ${modeName}`), badge);
      const meta = node('p', `进度 ${completed} / ${total} 题 · 截止日期 ${task.due}`, 'muted study-hint');
      const actionText = state === 'pending' ? (completed > 0 ? '继续作业' : '开始作业')
        : state === 'completed' ? '查看已完成' : '查看详情';
      item.append(head, meta, ...(task.note ? [node('p', `老师说明：${task.note}`, 'study-task-note')] : []),
        actions(button(actionText, () => openTask(task), state === 'pending')));
      list.append(item);
    }
    content.append(list);
    main.append(content);
  }

  function phonicsLesson(entry, recorderPanel) {
    const { parts, pointClip, fallbackPointClips, sequence, isLongPhrase, wholeRate } = EcholyPhonics;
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
      const track = sequence(entry.id, effectiveMode);
      const bookTimings = globalThis.ECHOLY_SPLIT_TIMINGS_BY_BOOK?.[book.id]
        ?? (book.id === EcholyBooks.defaultBookId ? globalThis.ECHOLY_SPLIT_TIMINGS : null);
      const ends = bookTimings?.[track];
      if (ends) {
        EcholySpeech.play('', playback, track, {
          deviceFallback: false,
          onTime: (time) => {
            const idx = ends.findIndex((end) => time < end);
            highlight(idx === -1 ? 'whole' : sounds[idx], { cumulative: true });
          },
          onStop: () => highlight(),
        });
        return;
      }
      const steps = sounds.map((part) => ({
        clip: pointClip(part.sound),
        fallbackClips: fallbackPointClips(part.sound, part.sounds),
        fallbackPauseMs: 55,
        text: '',
        deviceFallback: false,
        pauseMs: effectiveMode === 'syllables' ? 320 : 260,
        part,
      }));
      steps.push({
        clip: entry.audio,
        text: entry.english,
        rate: wholeRate,
        deviceFallback: true,
        pauseMs: 0,
        part: 'whole',
      });
      EcholySpeech.playSequence(steps, playback, {
        onStep: (_index, step) => highlight(step.part || undefined, { cumulative: true }),
        onStop: () => highlight(),
      });
    }, true);
    const whole = button('整词朗读', () => EcholySpeech.play(entry.english, playback, entry.audio, { rate: wholeRate }));
    const stop = button('停止播放', () => EcholySpeech.stop());
    const defaultCue = '辅音点读带短提示音，最后听整词怎么拼合。';
    const cueNote = node('p', defaultCue, 'muted study-hint');
    content.append(node('p', entry.chinese, 'phonics-meaning'), modes, spelling, soundButtons, cueNote,
      actions(listen, whole, stop), playback, recorderPanel);
    let mode = 'phonics';
    let effectiveMode = 'phonics';
    let sounds = [];
    let activeKey = null;

    function highlight(target, { cumulative = false } = {}) {
      const nextKey = target === 'whole' ? 'whole' : target ? `${cumulative ? 'c:' : 's:'}${sounds.indexOf(target)}` : null;
      if (activeKey === nextKey) return;
      activeKey = nextKey;
      const activeIndex = target === 'whole' ? sounds.length : (target ? sounds.indexOf(target) : -1);
      for (let i = 0; i < sounds.length; i += 1) {
        const item = sounds[i];
        const isCurrent = target && target !== 'whole' && i === activeIndex;
        const isLit = cumulative && (target === 'whole' || (activeIndex >= 0 && i < activeIndex));
        const isDimmed = cumulative && target && target !== 'whole' && activeIndex >= 0 && i > activeIndex;
        for (const el of [item.glyph, item.control]) {
          el.classList.toggle('is-sounding', Boolean(isCurrent));
          el.classList.toggle('is-lit', Boolean(isLit));
          el.classList.toggle('is-dimmed', Boolean(isDimmed));
        }
      }
    }

    function render(nextMode) {
      EcholySpeech.stop();
      playback.textContent = '';
      mode = nextMode;
      const syllableWords = parts(entry.english, 'syllables');
      const syllableCount = syllableWords.flat().filter((item) => item.sound).length;
      const singleSyllableFallback = mode === 'syllables' && syllableCount <= 1;
      effectiveMode = singleSyllableFallback ? 'phonics' : mode;
      cueNote.hidden = mode !== 'phonics' && !singleSyllableFallback;
      cueNote.textContent = singleSyllableFallback
        ? '单音节词无需再切音节，已自动按自然拼读拆分。'
        : defaultCue;
      for (const control of modes.children) control.setAttribute('aria-pressed', String(control.dataset.mode === mode));
      spelling.replaceChildren();
      soundButtons.replaceChildren();
      sounds = [];
      activeKey = null;
      for (const word of parts(entry.english, effectiveMode)) {
        if (!word.some((part) => part.sound)) {
          if (word[0].text.trim()) spelling.append(node('span', word[0].text.trim(), 'phonics-punctuation'));
          continue;
        }
        const line = node('span', null, 'phonics-word');
        line.lang = 'en';
        for (const { text, sound, sounds: subSounds } of word) {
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
            EcholySpeech.playSequence([{
              clip: pointClip(sound),
              fallbackClips: fallbackPointClips(sound, subSounds),
              fallbackPauseMs: 55,
              text: '',
              deviceFallback: false,
              pauseMs: 0,
            }], playback, {
              onStep: () => highlight(part),
              onStop: () => highlight(),
            });
          });
          const part = { glyph, control, sound, sounds: subSounds };
          if (effectiveMode === 'phonics') control.append(node('span', '/' + sound + '/', 'phonics-ipa'));
          control.setAttribute('aria-label', '听 ' + text + (effectiveMode === 'phonics' ? ' /' + sound + '/' : ''));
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
    const selection = manual ? readSelection(store, selectionScope()) : null;
    const entry = isReview ? current.due[0] : manual
      ? book.entries.find((item) => selection.ids.includes(item.id) && !selection.done.includes(item.id)) : current.next;
    const title = isReview ? '复习旧词' : manual ? '自选词跟读' : '自然拼读学新词';
    const returnButton = button('回到今日学习', () => show('today'));
    if (!entry) {
      const message = manual ? (invited ? '选中的词已练完，可回到今日学习。' : '选中的词已练完。可返回教材目录重新选择。') : isReview ? '今天没有待复习的词。'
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
    recorderPanel.append(
      node('h2', '跟读录音'),
      node('p', '录音后提供音量与节奏反馈，可回放对照示范发音。', 'muted study-hint'),
      actions(recordButton, upload), playbackLabel, audio, recorderStatus,
    );

    const message = status();
    let nextView = kind;
    let recorded = isReview;
    let completed = false;
    const recordGateHint = '请先完成录音或选择录音文件，再点击「完成跟读」。';
    const next = button('继续', () => show(nextView), true);
    next.hidden = true;
    function finish(correct) {
      if (!isReview && !recorded) {
        message.textContent = recordGateHint;
        return;
      }
      completed = true;
      complete.disabled = true;
      const today = dateKey();
      const latest = getProgress();
      const eligible = manual || (isReview ? latest.due.some((item) => item.id === entry.id) : latest.next?.id === entry.id);
      if (eligible) {
        if (manual) {
          selection.done.push(entry.id);
          selection.last = { id: entry.id, unit: entry.unit, day: entry.day, date: today };
          saveSelection(store, selectionScope(), selection);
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
    const skipRecord = button('设备无麦克风，跳过录音完成', () => {
      if (completed) return;
      recorded = true;
      complete.disabled = false;
      skipRecord.hidden = true;
      message.textContent = '已跳过录音，点击「完成跟读」即可继续。';
      complete.focus();
    });
    skipRecord.dataset.skipRecord = '';
    skipRecord.hidden = true;
    if (!isReview) {
      complete.disabled = true;
      message.textContent = recordGateHint;
    }
    const longPhrase = EcholyPhonics.isLongPhrase(entry.english);
    const syllableCount = EcholyPhonics.parts(entry.english, 'syllables').flat().filter((part) => part.sound).length;
    const splitMode = syllableCount <= 1 ? 'phonics' : 'syllables';
    const splitLabel = longPhrase ? '慢速整句朗读' : splitMode === 'phonics' ? '逐音素拆读' : '逐音节听';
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
        actions(button(splitLabel, () => {
          if (longPhrase) {
            EcholySpeech.play(entry.english, syllableStatus, entry.audio, { rate: EcholyPhonics.wholeRate });
            return;
          }
          const hasBundledSplit = book.id === EcholyBooks.defaultBookId
            || Boolean(globalThis.ECHOLY_SPLIT_TIMINGS_BY_BOOK?.[book.id]);
          if (hasBundledSplit) {
            EcholySpeech.play('', syllableStatus, EcholyPhonics.sequence(entry.id, splitMode), { deviceFallback: false });
            return;
          }
          const steps = EcholyPhonics.parts(entry.english, splitMode)
            .flat()
            .filter((part) => part.sound)
            .map((part) => ({
              clip: EcholyPhonics.pointClip(part.sound),
              fallbackClips: EcholyPhonics.fallbackPointClips(part.sound, part.sounds),
              fallbackPauseMs: 55,
              text: '',
              deviceFallback: false,
              pauseMs: splitMode === 'syllables' ? 320 : 260,
            }));
          steps.push({
            clip: entry.audio,
            text: entry.english,
            rate: EcholyPhonics.wholeRate,
            deviceFallback: true,
            pauseMs: 0,
          });
          EcholySpeech.playSequence(steps, syllableStatus);
        })),
        syllableStatus, recorderPanel]),
        ...(isReview ? [reviewQuestion] : []), ...(manual ? [writing] : []),
        actions(complete, skipRecord, next, returnButton), message, syncStatus));
    disposeRecorder = mountEcholyRecorder(recorderPanel, entry.english, {
      onReady(ready) {
        if (isReview) return;
        recorded = Boolean(ready);
        if (completed) return;
        complete.disabled = !recorded;
        if (recorded) skipRecord.hidden = true;
        if (recorded && message.textContent === recordGateHint) message.textContent = '';
        else if (!recorded && !message.textContent) message.textContent = recordGateHint;
      },
      onUnavailable() {
        if (isReview || completed || recorded) return;
        skipRecord.hidden = false;
      },
    });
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
    if (assignment && assignment.id === currentTaskId) return practice('quiz', { task: assignment });
    assignment = null;
    const message = status();
    message.textContent = '正在读取班级作业…';
    message.dataset.taskLoading = '';
    const box = panel(message);
    main.append(page('班级作业'), box);
    if (!invited || !/^et_[A-Za-z0-9_-]{22}$/.test(currentTaskId)) {
      message.textContent = invited ? '请选择一份班级作业开始练习。' : '这个作业链接不完整，请向老师核对。';
      box.append(actions(button(invited ? '打开我的作业' : '回到今日学习', () => show(invited ? 'tasks' : 'today'), true)));
      return;
    }
    if (loadingTask) return;
    loadingTask = true;
    const targetTaskId = currentTaskId;
    fetch(`api/study-tasks/${classCode}/${targetTaskId}`).then(async (result) => {
      if (!result.ok) throw new Error(result.status === 404 ? '没有找到这份作业，请向老师核对链接或查看作业列表。' : '暂时无法读取作业。');
      const payload = await result.json();
      if (payload.today && !taskList.today) taskList.today = payload.today;
      if (targetTaskId === currentTaskId) {
        assignment = payload.task;
        if (activeView === 'assignment') show('assignment', false);
      }
    }).catch((error) => {
      const visible = main.querySelector('[data-task-loading]');
      if (activeView === 'assignment' && visible) {
        visible.textContent = error.message;
        visible.after(actions(button('重试', () => show('assignment'), true), button('查看我的作业', () => show('tasks'))));
      }
    }).finally(() => { loadingTask = false; });
  }

  function practice(kind, { retry, task } = {}) {
    const start = Date.now();
    const spelling = kind === 'spelling';
    const quiz = kind === 'quiz';
    const hasIllustrations = bookHasIllustrations();
    if (quiz && !task && !retry && !hasIllustrations && imageQuizModes.has(quizMode)) {
      quizMode = 'wordMeaning';
    }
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
      modes.append(node('legend', `当前题型：${quizModes[quizMode]}（点击分组切换）`));
      for (const [name, types] of [
        ['听音', hasIllustrations ? ['listenWord', 'listenImage', 'listenFill'] : ['listenWord', 'listenFill']],
        [hasIllustrations ? '看词义与图片' : '看词义与分类',
          hasIllustrations ? ['wordMeaning', 'meaningWord', 'wordImage', 'imageWord', 'classify']
            : ['wordMeaning', 'meaningWord', 'classify']],
        ['补全', ['fill']],
        ['配对', ['match', 'memory']],
      ]) {
        const group = node('details', null, 'quiz-mode-group');
        group.open = types.includes(quizMode);
        group.append(node('summary', `${name}（${types.length} 种）`));
        const options = node('div', null, 'quiz-mode-options');
        for (const type of types) {
          const control = button(quizModes[type], () => {
            if (quizMode === type) return;
            quizMode = type;
            show(kind, false);
            main.querySelector('.quiz-mode-options [aria-pressed="true"]')?.focus({ preventScroll: true });
          });
          control.setAttribute('aria-pressed', String(quizMode === type));
          options.append(control);
        }
        group.append(options);
        modes.append(group);
      }
      content.append(modes);
    }
    const unitName = task && book.units.find((item) => item.id === task.unit)?.titleZh;
    main.append(page(title, task ? `${unitName} · ${quizModes[mode]} · 截止 ${task.due}`
      : retry ? (quiz ? quizModes[mode] : spelling ? '拼写练习' : '连词成句') : book.title), content);

    const bank = spelling || quiz ? book.entries : sentences;
    const completed = task ? task.items.filter((id) => record.hasTask(task.id, id)).length : 0;
    if (task) {
      content.append(node('p', `已完成 ${completed} / ${task.items.length} 题`, 'study-stat'));
      if (task.note) content.append(node('p', `老师说明：${task.note}`, 'study-task-note'));
    }
    const todayRef = task ? (taskList.today || dateKey()) : dateKey();
    const expired = task && todayRef > task.due;
    const nextTaskItemId = task && !expired ? orderedTaskItems(task).find((id) => !record.hasTask(task.id, id)) : null;
    const entry = task ? (nextTaskItemId ? bank.find((item) => item.id === nextTaskItemId) : null)
      : retry ? bank.find((item) => item.id === retry.id)
        : bank.find((item) => item.unit === practiceUnit && !record.has(activity, item.id, dateKey()));
    if (!entry) {
      content.append(node('p', task ? completed === task.items.length ? '这份作业已完成。' : '这份作业已截止。'
        : retry ? '找不到这道错题。' : !bank.length ? '本册暂未录入连词成句题库，可先进行词汇与多题型练习。' : '本单元今天的练习已完成。可以选择其他单元。', 'muted'));
      if (task) content.append(actions(button('返回我的作业', () => show('tasks'), true), button('回到今日学习', () => show('today'))));
      else if (retry) content.append(actions(button('回到今日学习', () => show('today'))));
      else content.append(actions(button('再练错题', () => show('mistakes'))));
      return;
    }
    const response = status();
    const next = button('下一题', () => show(task ? 'assignment' : retry ? 'mistakes' : kind), true);
    next.hidden = true;
    function check(answer, silent = false) {
      const day = task ? (taskList.today || dateKey()) : dateKey();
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
      const extraControls = task ? [button('返回我的作业', () => show('tasks'))]
        : !retry ? [button('再练错题', () => show('mistakes'))] : [];
      content.append(actions(next, ...extraControls), response, syncStatus);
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
    setMobileNavExpanded(false);
    const needsProfile = !profile || view === 'profile';
    navigation.hidden = needsProfile;
    profileButton.hidden = needsProfile;
    profileButton.textContent = profile || '学习档案';
    profileButton.setAttribute('aria-label', profile ? '学习档案，当前为 ' + profile : '学习档案');
    const navView = view === 'assignment' ? 'tasks' : view;
    for (const control of navButtons) {
      if (control.dataset.view === navView) control.setAttribute('aria-current', 'page');
      else control.removeAttribute('aria-current');
    }
    if (moreToggle) {
      const currentControl = navButtons.find((control) => control.dataset.view === navView);
      moreToggle.dataset.hasCurrent = String(Boolean(currentControl?.hasAttribute('data-secondary-nav')));
    }
    byId('today').textContent = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' }).format(new Date());
    if (needsProfile) showProfile();
    else if (view === 'today') dashboard();
    else if (view === 'tasks') studyTasksCenter();
    else if (view === 'assignment') studyAssignment();
    else if (view === 'mistakes') mistakes();
    else if (view === 'new' || view === 'review' || view === 'manual') followAlong(view);
    else if (view === 'plan') {
      const showSaved = planSaved;
      planSaved = false;
      main.append(...tools.plan(getProgress(), record, dateKey(), () => {
        planSaved = true;
        classroomSync?.flush();
        show('plan');
      }, showSaved));
    }
    else if (view === 'today-report' || view === 'report') {
      const today = dateKey();
      const wordIds = new Set(record.events().filter((event) => event.kind === 'learn' && event.day === today).map((event) => event.id));
      const report = tools.report(getProgress(), view === 'today-report', profile, book.entries.filter((entry) => wordIds.has(entry.id)),
        (text, message) => EcholySpeech.play(text, message), book.title);
      if (view === 'today-report') report.at(-1).append(actions(button('再练错题', () => show('mistakes'))));
      main.append(...report);
    } else if (view === 'rewards') main.append(...tools.rewards(getProgress()));
    else practice(view);
    if (!needsProfile && !main.contains(syncStatus)) main.append(syncStatus);
    if (!store.available) main.append(node('p', '浏览器暂时无法保存学习进度，请保留当前页面。', 'muted study-status'));
    if (focus) main.querySelector('h1')?.focus();
  }

  for (const control of navButtons) control.addEventListener('click', () => show(control.dataset.view));
  moreToggle?.addEventListener('click', () => setMobileNavExpanded(navigation.dataset.expanded !== 'true'));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && navigation.dataset.expanded === 'true') {
      setMobileNavExpanded(false);
      moreToggle?.focus();
    }
  });
  profileButton.addEventListener('click', () => show('profile'));
  addEventListener('storage', () => { if (profile && activeView === 'today') show('today', false); });
  addEventListener('online', () => classroomSync?.flush());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      classroomSync?.refresh();
      if (invited && activeView === 'tasks') loadTaskList(true);
    }
  });
  addEventListener('storage', () => classroomSync?.flush());
  addEventListener('pagehide', () => {
    EcholySpeech.stop();
    disposeRecorder?.();
  });
  addEventListener('pageshow', (event) => { if (event.persisted) show(activeView, false); });
  async function boot() {
    if (invited && /^https?:$/.test(location.protocol)) {
      try {
        const res = await fetch(`api/study-tasks/${encodeURIComponent(classCode)}`);
        if (res.ok) {
          const info = await res.json();
          taskList = {
            loading: false, loaded: true, error: '',
            className: info.className || '', today: info.today || dateKey(),
            tasks: Array.isArray(info.tasks) ? info.tasks : [],
          };
          if (currentTaskId && !assignment) {
            assignment = taskList.tasks.find((item) => item.id === currentTaskId) || null;
          }
          if (info.bookId) await switchBook(info.bookId);
        }
      } catch {}
    } else if (bookId !== EcholyBooks.defaultBookId) {
      try { await switchBook(bookId); } catch {}
    }
    show(initialView, false);
    startSync();
  }
  boot();
})();
