'use strict';

(() => {
  const main = document.getElementById('classroom');
  const rail = document.getElementById('class-list');
  const signOut = document.getElementById('sign-out');
  let classes = [];
  let selected;
  let revision = 0;

  function make(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function button(label, run, className = 'quiet') {
    const item = make('button', label, className);
    item.type = 'button';
    item.addEventListener('click', run);
    return item;
  }

  function status() {
    const element = make('p', null, 'muted study-status');
    element.setAttribute('role', 'status');
    return element;
  }

  function field(label, name, type = 'text', limit = 64) {
    const wrapper = make('label', label, 'study-field');
    const input = make('input');
    input.name = name;
    input.type = type;
    input.maxLength = limit;
    input.required = true;
    wrapper.append(input);
    return { wrapper, input };
  }

  async function request(path, payload) {
    if (!/^https?:$/.test(location.protocol)) throw new Error('请启动 Echoly 服务，再通过浏览器的 HTTP 或 HTTPS 地址打开教师端。');
    const response = await fetch('api/' + path, payload ? {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    } : undefined);
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('此地址未提供教师服务，请从 Echoly 服务打开。');
    }
    const data = await response.json();
    if (!response.ok) {
      const error = new Error(data.error);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function login(message) {
    revision += 1;
    classes = [];
    selected = null;
    rail.hidden = true;
    signOut.hidden = true;
    const username = field('教师账号', 'username');
    username.input.autocomplete = 'username';
    const password = field('密码', 'password', 'password', 256);
    password.input.autocomplete = 'current-password';
    const form = make('form', null, 'study-form');
    const submit = make('button', '登录', 'primary');
    submit.type = 'submit';
    const messageBox = status();
    messageBox.textContent = message || '';
    form.append(username.wrapper, password.wrapper, submit, messageBox);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      submit.disabled = true;
      messageBox.textContent = '正在登录…';
      try {
        await request('teacher/login', { username: username.input.value, password: password.input.value });
        await loadClasses();
      } catch (error) {
        messageBox.textContent = error.message || '无法登录，请检查连接。';
        submit.disabled = false;
      }
    });
    const panel = make('section', null, 'glass study-panel');
    panel.append(form);
    const title = make('div', null, 'classroom-header');
    title.append(make('h1', '教师登录'));
    main.replaceChildren(title, panel);
  }

  function drawRail() {
    rail.hidden = false;
    signOut.hidden = false;
    const links = classes.map((item) => {
      const link = button(item.name, () => render(item), 'nav-button');
      if (selected?.code === item.code) link.setAttribute('aria-current', 'page');
      return link;
    });
    links.push(button('班级对比', compareClasses, 'nav-button'), button('新建班级', createClass, 'nav-button'));
    rail.replaceChildren(...links);
  }

  function createClass() {
    revision += 1;
    selected = null;
    drawRail();
    const name = field('班级名称', 'name', 'text', 40);
    const form = make('form', null, 'study-form');
    const submit = make('button', '创建班级', 'primary');
    submit.type = 'submit';
    const message = status();
    form.append(name.wrapper, submit, message);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        const item = await request('classes', { name: name.input.value });
        classes.push(item);
        render(item);
      } catch (error) {
        if (error.status === 401) return login(error.message);
        message.textContent = error.message || '暂时无法创建班级。';
        submit.disabled = false;
      }
    });
    const panel = make('section', null, 'glass study-panel');
    const title = make('div', null, 'classroom-header');
    title.append(make('h1', '新建班级'));
    panel.append(make('p', '班级创建后会生成学生加入链接。', 'muted'), form);
    main.replaceChildren(title, panel);
    name.input.focus();
  }

  function inviteLink(item) {
    const link = new URL('learn.html', location.href);
    link.searchParams.set('class', item.code);
    const { wrapper, input } = field('学生加入链接', 'invite');
    input.readOnly = true;
    input.value = link.href;
    const message = status();
    const copy = button('复制链接', async () => {
      message.textContent = await copyEcholyField(input)
        ? '链接已复制。'
        : '链接已选中。电脑上按 Ctrl+C 或 ⌘C，手机上长按链接并选择复制。';
    });
    const section = make('section', null, 'glass classroom-panel');
    const toolbar = make('div', null, 'classroom-toolbar');
    toolbar.append(wrapper, copy);
    section.append(toolbar, message);
    return section;
  }

  function assignmentPanel(item, received) {
    const { quizModes } = EcholyProgress;
    const units = ECHOLY_GRADE4_UPPER.units;
    const section = make('section', null, 'glass classroom-panel');
    const create = make('details');
    create.append(make('summary', '布置作业'));
    const form = make('form', null, 'study-form');
    const filters = make('div', null, 'study-choice');
    const label = make('label', '单元', 'study-field');
    const unit = make('select');
    unit.setAttribute('aria-label', '单元');
    for (const entry of units) unit.add(new Option(`${entry.id} · ${entry.titleZh}`, entry.id));
    label.append(unit);
    const typeLabel = make('label', '题型', 'study-field');
    const mode = make('select');
    mode.setAttribute('aria-label', '题型');
    for (const [name, value] of Object.entries(quizModes)) mode.add(new Option(value, name));
    typeLabel.append(mode);
    const due = field('截止日期', 'due', 'date');
    due.input.min = received.today;
    due.input.value = received.today;
    const count = field('题数', 'count', 'number');
    count.input.min = '1';
    count.input.value = '5';
    function setLimit() {
      count.input.max = String(Math.min(20, ECHOLY_GRADE4_UPPER.entries.filter((entry) => entry.unit === unit.value).length));
      count.input.value = String(Math.min(Number(count.input.value) || 1, Number(count.input.max)));
    }
    unit.addEventListener('change', setLimit);
    setLimit();
    const publish = make('button', '发布作业', 'primary');
    publish.type = 'submit';
    const message = status();
    filters.append(label, typeLabel, count.wrapper, due.wrapper);
    form.append(filters, publish, message);
    create.append(form);
    const list = make('div', null, 'classroom-assignments');
    function draw(tasks) {
      list.replaceChildren();
      if (!tasks.length) list.append(make('p', '还没有布置作业。', 'muted'));
      for (const task of tasks) {
        const row = make('section', null, 'classroom-assignment');
        const unitName = units.find((entry) => entry.id === task.unit)?.titleZh || task.unit;
        const { wrapper, input } = field('学生作业链接', 'task-link');
        input.readOnly = true;
        input.value = new URL('learn.html?' + new URLSearchParams({ class: item.code, task: task.id }), location.href).href;
        const feedback = status();
        const copy = button('复制作业链接', async () => {
          feedback.textContent = await copyEcholyField(input) ? '作业链接已复制。' : '链接已选中，请手动复制。';
        });
        row.append(make('h3', `${unitName} · ${quizModes[task.mode]}`),
          make('p', `${task.items.length} 题 · 截止 ${task.due} · 已完成 ${task.completed} / ${task.total} 人`, 'study-hint'),
          wrapper, copy, feedback);
        list.append(row);
      }
    }
    draw(received.tasks);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      publish.disabled = true;
      try {
        const { task } = await request(`classes/${item.code}/tasks`, { unit: unit.value, mode: mode.value, count: Number(count.input.value), due: due.input.value });
        draw([{ ...task, total: received.students, completed: 0 }, ...received.tasks]);
        received.tasks = [{ ...task, total: received.students, completed: 0 }, ...received.tasks];
        message.textContent = '作业已发布。';
      } catch (error) {
        message.textContent = error.message;
      } finally { publish.disabled = false; }
    });
    section.append(make('h2', '班级作业'), create, list);
    return section;
  }

  function metric(label, value, detail) {
    const card = make('div', null, 'metric');
    card.append(make('span', label), make('strong', value), make('small', detail));
    return card;
  }

  function overview(students) {
    const correct = students.reduce((total, student) => total + student.correct, 0);
    const attempts = students.reduce((total, student) => total + student.attempts, 0);
    const due = students.reduce((total, student) => total + student.due, 0);
    const minutes = students.reduce((total, student) => total + student.minutes, 0);
    const reviews = students.reduce((total, student) => total + student.reviews, 0);
    const mastered = students.reduce((total, student) => total + student.learned.length, 0);
    const section = make('section', null, 'glass teacher-overview classroom-overview');
    section.setAttribute('aria-label', '班级学习总览');
    section.append(metric('已加入学生', students.length + ' 人', '按独立学习档案统计'),
      metric('首答正确率', attempts ? Math.round(correct / attempts * 100) + '%' : '—', attempts + ' 次首答'),
      metric('待复习', due + ' 词', '班级合计'),
      metric('人均已学', (students.length ? Math.round(mastered / students.length * 10) / 10 : 0) + ' 词', '按班级档案统计'),
      metric('人均学习', (students.length ? Math.round(minutes / students.length) : 0) + ' 分钟', '累计学习时间'),
      metric('复习记录', reviews + ' 次', '班级累计'));
    return section;
  }

  function studentLabel(student) {
    return student.code ? '学生码 ' + student.code : '档案 ' + student.id.slice(-6);
  }

  function studentDetail(student, host, trigger) {
    const title = make('h2', student.name);
    title.tabIndex = -1;
    const actions = make('div', null, 'study-actions');
    actions.append(title, button('关闭详情', () => {
      host.hidden = true;
      trigger.focus();
    }));
    const units = make('ul', null, 'classroom-units');
    for (const unit of student.units) {
      units.append(make('li', `${unit.id} · ${unit.name}，已学 ${unit.learned} / ${unit.total} 词`));
    }
    const learned = make('ul', null, 'classroom-words');
    for (const word of student.learned) learned.append(make('li', `${word.english} · ${word.chinese}`));
    host.replaceChildren(actions,
      make('p', `${studentLabel(student)} · 首答正确率 ${student.correctRate === null ? '—' : student.correctRate + '%'} · 拼写 ${student.spelling} 题 · 连词成句 ${student.sentences} 题`, 'muted'),
      make('p', `学习 ${student.minutes} 分钟 · 复习 ${student.reviews} 次 · 打卡 ${student.checkIns} 天 · 积分 ${student.points}`, 'muted'),
      make('h3', '单元进度'), units, make('h3', '已学词汇'),
      student.learned.length ? learned : make('p', '暂无已学词汇。', 'muted'));
    host.hidden = false;
    title.focus();
  }

  function roster(students) {
    const section = make('section', null, 'glass classroom-panel');
    const heading = make('h2', '今日学习情况');
    section.append(heading);
    if (!students.length) {
      section.append(make('p', '还没有学生加入。把班级链接发给学生后，再刷新数据。', 'muted classroom-empty'));
      return section;
    }
    const states = { complete: '已完成', active: '进行中', inactive: '暂无记录' };
    const totals = make('div', null, 'classroom-today-counts');
    for (const [state, label] of Object.entries(states)) {
      totals.append(metric(label, students.filter((student) => student.todayStatus === state).length + ' 人'));
    }
    const search = field('搜索学生', 'student-search', 'search');
    search.input.required = false;
    const filterLabel = make('label', '今日状态', 'study-field');
    const filter = make('select');
    for (const [value, label] of [['', '全部学生'], ...Object.entries(states)]) filter.add(new Option(label, value));
    filterLabel.append(filter);
    const controls = make('div', null, 'study-choice');
    controls.append(search.wrapper, filterLabel);
    const count = status();
    const detail = make('section', null, 'classroom-student study-panel');
    detail.hidden = true;
    const table = make('table', null, 'classroom-table');
    table.setAttribute('aria-label', '学生学习情况');
    const head = table.createTHead().insertRow();
    for (const label of ['学生', '今日状态', '待复习', '累计已学']) {
      const th = make('th', label);
      th.scope = 'col';
      head.append(th);
    }
    const body = table.createTBody();
    function draw() {
      const query = search.input.value.trim().toLowerCase();
      const matches = students.filter((student) => (!filter.value || student.todayStatus === filter.value)
        && (student.name.toLowerCase().includes(query) || (student.code || '').toLowerCase().includes(query)));
      body.replaceChildren();
      detail.hidden = true;
      table.hidden = !matches.length;
      count.textContent = matches.length ? `显示 ${matches.length} / ${students.length} 人` : '没有符合条件的学生。';
      for (const student of matches) {
        const row = body.insertRow();
        const detailButton = button(student.name, () => studentDetail(student, detail, detailButton), 'link');
        row.insertCell().append(detailButton, make('div', studentLabel(student), 'muted study-hint'));
        row.insertCell().textContent = states[student.todayStatus] || '—';
        row.insertCell().textContent = student.due + ' 词';
        row.insertCell().textContent = student.learned.length + ' 词';
      }
    }
    search.input.addEventListener('input', draw);
    filter.addEventListener('change', draw);
    draw();
    section.append(totals, controls, count, table, detail);
    return section;
  }

  function ranking(students) {
    const section = make('section', null, 'glass classroom-panel');
    section.append(make('h2', '学习排行'));
    const top = students.filter((student) => student.learned.length)
      .sort((a, b) => b.learned.length - a.learned.length).slice(0, 8);
    if (!top.length) {
      section.append(make('p', '有已学词汇后会生成排行。', 'muted'));
      return section;
    }
    const list = make('ol', null, 'classroom-ranking');
    for (const student of top) {
      const item = make('li');
      item.append(make('span', student.name + ' · ' + (student.code || student.id.slice(-6))),
        make('strong', student.learned.length + ' 词'));
      list.append(item);
    }
    section.append(list);
    return section;
  }

  function sentenceReport(students) {
    const section = make('section', null, 'glass classroom-panel');
    section.append(make('h2', '连词成句专项'));
    const entries = students.filter((student) => student.sentences || student.sentenceAttempts);
    if (!entries.length) {
      section.append(make('p', '暂无连词成句练习记录。', 'muted'));
      return section;
    }
    const table = make('table', null, 'classroom-table');
    const head = table.createTHead().insertRow();
    for (const label of ['学生', '练习题数', '完成题数', '首答正确率']) {
      const th = make('th', label);
      th.scope = 'col';
      head.append(th);
    }
    const body = table.createTBody();
    for (const student of entries.sort((a, b) => b.sentenceAttempts - a.sentenceAttempts)) {
      const row = body.insertRow();
      row.insertCell().append(make('span', student.name), make('div', studentLabel(student), 'muted study-hint'));
      row.insertCell().textContent = student.sentenceAttempts + ' 题';
      row.insertCell().textContent = student.sentences + ' 题';
      row.insertCell().textContent = student.sentenceAttempts ? Math.round(student.sentenceCorrect / student.sentenceAttempts * 100) + '%' : '—';
    }
    section.append(table);
    return section;
  }

  async function compareClasses() {
    const ownRevision = ++revision;
    selected = null;
    drawRail();
    const selectedButton = [...rail.children].find((control) => control.textContent === '班级对比');
    selectedButton?.setAttribute('aria-current', 'page');
    const heading = make('h1', '班级对比');
    heading.tabIndex = -1;
    const head = make('div', null, 'classroom-header');
    head.append(heading);
    const section = make('section', null, 'glass classroom-panel');
    const message = status();
    message.textContent = '正在读取班级数据…';
    section.append(make('h2', '人均已学词数'), message);
    main.replaceChildren(head, section);
    heading.focus();
    try {
      const { classes: comparisons } = await request('classes/compare');
      if (ownRevision !== revision) return;
      const maximum = Math.max(1, ...comparisons.map((item) => item.average || 0));
      message.textContent = comparisons.length ? '' : '创建班级后可查看对比。';
      for (const item of comparisons.sort((a, b) => (b.average ?? -1) - (a.average ?? -1))) {
        const row = make('div', null, 'classroom-compare');
        const progress = make('progress');
        progress.max = maximum;
        progress.value = item.average ?? 0;
        progress.setAttribute('aria-label', item.name + ' 人均已学词数');
        row.append(make('span', `${item.name} · ${item.count} 人`), progress,
          make('strong', item.average === null ? '无数据' : item.average + ' 词'));
        section.append(row);
      }
    } catch (error) {
      if (ownRevision !== revision) return;
      if (error.status === 401) return login(error.message);
      message.textContent = error.message || '暂时无法读取班级数据。';
    }
  }

  async function render(item) {
    const ownRevision = ++revision;
    selected = item;
    drawRail();
    const title = make('div', null, 'classroom-header');
    const label = make('h1', item.name);
    label.tabIndex = -1;
    const refresh = button('刷新数据', () => render(item));
    refresh.disabled = true;
    title.append(label, refresh);
    const message = status();
    const invitation = inviteLink(item);
    message.textContent = '正在读取学习记录…';
    main.replaceChildren(title, invitation, message);
    label.focus({ preventScroll: true });
    try {
      const [{ students }, assignments] = await Promise.all([
        request(`classes/${item.code}/students`), request(`classes/${item.code}/tasks`),
      ]);
      if (ownRevision !== revision) return;
      message.textContent = '';
      const daily = roster(students);
      if (students.length) invitation.before(daily);
      else main.append(daily);
      main.append(assignmentPanel(item, { ...assignments, students: students.length }), overview(students), ranking(students), sentenceReport(students));
    } catch (error) {
      if (ownRevision !== revision) return;
      if (error.status === 401) return login(error.message);
      message.textContent = error.message || '暂时无法读取学习记录。';
    } finally {
      refresh.disabled = false;
    }
  }

  async function loadClasses() {
    ({ classes } = await request('classes'));
    if (classes.length) render(classes[0]);
    else createClass();
  }

  signOut.addEventListener('click', async () => {
    signOut.disabled = true;
    try {
      await request('teacher/logout', {});
      login();
    } catch (error) {
      if (error.status === 401) return login();
      const message = status();
      message.textContent = error.message;
      main.append(message);
    } finally {
      signOut.disabled = false;
    }
  });
  loadClasses().catch((error) => login(error.status === 401 ? '' : error.message));
})();
