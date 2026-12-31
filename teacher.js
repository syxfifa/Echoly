'use strict';

(() => {
  const main = document.getElementById('classroom');
  const rail = document.getElementById('class-list');
  const signOut = document.getElementById('sign-out');
  const publicUrlKey = 'echoly:teacher-public-url';
  const autoRefreshKey = 'echoly:teacher-auto-refresh';
  let classes = [];
  let selected;
  let serverPublicUrl = '';
  let revision = 0;
  let autoRefreshTimer;
  const viewState = { tab: 'overview', search: '', filter: '', sort: 'default', studentId: '' };

  function readStored(key) {
    try {
      return localStorage.getItem(key) || '';
    } catch {
      return '';
    }
  }

  function writeStored(key, value) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch {}
  }

  function autoRefreshEnabled() {
    return readStored(autoRefreshKey) !== 'off';
  }

  function isPrivateHost(hostname) {
    const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
    if (!host || host === 'localhost' || host === '::1' || host === '0.0.0.0' || host.endsWith('.local') || host.endsWith('.lan')) return true;
    if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host)) return true;
    const match172 = host.match(/^172\.(\d+)\./);
    if (match172 && Number(match172[1]) >= 16 && Number(match172[1]) <= 31) return true;
    return !host.includes('.');
  }

  function studentLink(query) {
    const custom = readStored(publicUrlKey) || serverPublicUrl;
    const base = custom ? (custom.endsWith('/') ? custom : custom + '/') : location.href;
    const url = new URL('learn.html', base);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    return url;
  }

  function formatSyncTime(iso) {
    const date = iso ? new Date(iso) : new Date();
    return Number.isNaN(date.getTime())
      ? ''
      : new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(date);
  }

  function formatDuration(student) {
    const seconds = Number(student.seconds);
    if (Number.isFinite(seconds) && seconds > 0 && seconds < 60) return '<1 分钟';
    return (student.minutes ?? 0) + ' 分钟';
  }

  function csvCell(value) {
    const text = String(value ?? '');
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  function exportClassCsv(item, students) {
    const states = { complete: '已完成', active: '进行中', inactive: '暂无记录' };
    const header = ['学生姓名', '学生码', '今日状态', '累计已学词数', '待复习词数', '首答正确率', '学习时长', '复习次数', '拼写题数', '连词成句题数', '累计打卡天数', '积分'];
    const rows = students.map((student) => [
      student.name,
      student.code || student.id.slice(-6),
      states[student.todayStatus] || '—',
      student.learned.length,
      student.due,
      student.correctRate === null ? '—' : student.correctRate + '%',
      formatDuration(student),
      student.reviews,
      student.spelling,
      student.sentences,
      student.checkIns,
      student.points,
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = make('a');
    link.href = url;
    link.download = `Echoly-${item.name}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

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
    if (limit) input.maxLength = limit;
    input.required = true;
    wrapper.append(input);
    return { wrapper, input };
  }

  function confirmAction({ title, message, confirmLabel = '确认' }) {
    return new Promise((resolve) => {
      const dialog = make('dialog', null, 'classroom-dialog');
      const heading = make('h2', title);
      const copy = make('p', message, 'muted');
      const cancel = button('取消', () => dialog.close('cancel'));
      const confirm = button(confirmLabel, () => dialog.close('confirm'), 'primary classroom-danger-primary');
      const controls = make('div', null, 'study-actions');
      controls.append(confirm, cancel);
      dialog.append(heading, copy, controls);
      dialog.addEventListener('close', () => {
        const accepted = dialog.returnValue === 'confirm';
        dialog.remove();
        resolve(accepted);
      });
      document.body.append(dialog);
      dialog.showModal();
    });
  }

  async function request(path, payload, method = payload ? 'POST' : 'GET') {
    if (!/^https?:$/.test(location.protocol)) throw new Error('请启动 Echoly 服务，再通过浏览器的 HTTP 或 HTTPS 地址打开教师端。');
    const options = { method };
    if (payload !== undefined && payload !== null) {
      options.headers = { 'Content-Type': 'application/json' };
      options.body = JSON.stringify(payload);
    }
    const response = await fetch('api/' + path, options);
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

  function stopAutoRefresh() {
    clearInterval(autoRefreshTimer);
    autoRefreshTimer = null;
  }

  function startAutoRefresh() {
    stopAutoRefresh();
    if (!autoRefreshEnabled()) return;
    autoRefreshTimer = setInterval(() => {
      if (document.hidden || !selected) return;
      if (document.querySelector('dialog[open]')) return;
      if (main.querySelector('details[open]')) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'SELECT' || activeTag === 'TEXTAREA') return;
      render(selected, { silent: true });
    }, 30000);
  }

  function login(message) {
    revision += 1;
    stopAutoRefresh();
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

  function orderedClasses() {
    return [...classes].sort((a, b) => Number(Boolean(a.archived)) - Number(Boolean(b.archived)));
  }

  function drawRail() {
    rail.hidden = false;
    signOut.hidden = false;
    const links = orderedClasses().map((item) => {
      const label = item.archived ? `${item.name}（已归档）` : item.name;
      const link = button(label, () => {
        viewState.search = '';
        viewState.filter = '';
        viewState.sort = 'default';
        viewState.studentId = '';
        render(item);
      }, 'nav-button');
      if (selected?.code === item.code) link.setAttribute('aria-current', 'page');
      return link;
    });
    links.push(button('班级对比', compareClasses, 'nav-button'), button('新建班级', createClass, 'nav-button'));
    rail.replaceChildren(...links);
  }

  function classBookTitle(bookId) {
    return EcholyBooks.getMeta(bookId)?.title || EcholyBooks.getMeta(EcholyBooks.defaultBookId)?.title || '四年级英语上册';
  }

  function classBookShort(bookId) {
    return EcholyBooks.getMeta(bookId)?.shortTitle || '四上';
  }

  function createClass() {
    revision += 1;
    stopAutoRefresh();
    selected = null;
    drawRail();
    const name = field('班级名称', 'name', 'text', 40);
    const bookWrap = make('label', '使用教材', 'study-field');
    const bookSelect = make('select');
    bookSelect.name = 'bookId';
    const readyBooks = EcholyBooks.readyBooks();
    for (const meta of readyBooks) {
      bookSelect.add(new Option(`${meta.title}（${meta.edition}）`, meta.id));
    }
    bookWrap.append(bookSelect);
    const plannedCount = EcholyBooks.list().length - readyBooks.length;
    const bookHint = plannedCount
      ? make('p', `${EcholyBooks.series}共规划 ${EcholyBooks.list().length} 册，目前上线 ${readyBooks.length} 册，其余 ${plannedCount} 册导入真实教材后即可在此选用。`, 'muted study-hint')
      : null;
    const form = make('form', null, 'study-form');
    const submit = make('button', '创建班级', 'primary');
    submit.type = 'submit';
    const message = status();
    form.append(name.wrapper, bookWrap, ...(bookHint ? [bookHint] : []), submit, message);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        const item = await request('classes', { name: name.input.value, bookId: bookSelect.value });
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
    panel.append(make('p', '班级创建后会生成学生加入链接，学生打开链接后自动匹配对应教材。', 'muted'), form);
    main.replaceChildren(title, panel);
    name.input.focus();
  }

  function inviteLink(item) {
    const link = studentLink({ class: item.code });
    const isPrivate = isPrivateHost(link.hostname);
    const { wrapper, input } = field('学生加入链接', 'invite', 'text', 512);
    input.readOnly = true;
    input.value = link.href;
    const message = status();
    const copy = button('复制链接', async () => {
      const copied = await copyEcholyField(input);
      if (!copied) {
        message.textContent = '链接已选中。电脑上按 Ctrl+C 或 ⌘C，手机上长按链接并选择复制。';
        return;
      }
      message.textContent = isPrivate
        ? '链接已复制，但当前为本机或内网地址，校外学生可能无法访问。建议先设置公网访问地址。'
        : '链接已复制。';
    });
    const section = make('section', null, 'glass classroom-panel');
    const toolbar = make('div', null, 'classroom-toolbar');
    toolbar.append(wrapper, copy);
    section.append(toolbar);
    if (isPrivate) {
      section.append(make('p', '当前链接使用的是本机或内网地址，校外或家里的学生可能无法打开。请使用公网域名登录，或在下方设置固定公网地址。', 'classroom-warning'));
    }
    section.append(message);

    const customSetting = make('details', null, 'classroom-public-url');
    customSetting.append(make('summary', readStored(publicUrlKey) ? '已设置自定义公网访问地址' : '设置学生公网访问地址'));
    const urlForm = make('form', null, 'study-form');
    const urlField = field('公网访问地址（含 http:// 或 https://）', 'public-url', 'url', 256);
    urlField.input.required = false;
    urlField.input.placeholder = '例如 https://study.example.com';
    urlField.input.value = readStored(publicUrlKey) || serverPublicUrl;
    const saveUrl = make('button', '保存地址', 'primary');
    saveUrl.type = 'submit';
    const resetUrl = button('恢复默认', () => {
      writeStored(publicUrlKey, '');
      render(item, { silent: true });
    });
    const urlFeedback = status();
    const urlActions = make('div', null, 'study-actions');
    urlActions.append(saveUrl, resetUrl);
    urlForm.append(urlField.wrapper, urlActions, urlFeedback);
    urlForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const raw = urlField.input.value.trim();
      if (!raw) {
        writeStored(publicUrlKey, '');
        render(item, { silent: true });
        return;
      }
      try {
        const parsed = new URL(raw);
        if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error();
        parsed.search = '';
        parsed.hash = '';
        writeStored(publicUrlKey, parsed.href.replace(/\/$/, ''));
        render(item, { silent: true });
      } catch {
        urlFeedback.textContent = '请输入以 http:// 或 https:// 开头的完整公网地址。';
        urlField.input.focus();
      }
    });
    customSetting.append(urlForm);
    section.append(customSetting);
    return section;
  }

  function suggestPromotedName(currentName, currentBookId, nextBookId) {
    const curMeta = EcholyBooks.getMeta(currentBookId);
    const nextMeta = EcholyBooks.getMeta(nextBookId);
    if (!curMeta || !nextMeta) return `${currentName}（新学期）`;
    const gradeZh = { 3: '三', 4: '四', 5: '五', 6: '六' };
    let suggested = currentName;
    if (nextMeta.grade !== curMeta.grade) {
      const fromZh = gradeZh[curMeta.grade];
      const toZh = gradeZh[nextMeta.grade];
      if (fromZh && toZh && suggested.includes(`${fromZh}年级`)) {
        suggested = suggested.replace(`${fromZh}年级`, `${toZh}年级`);
      } else if (fromZh && toZh && suggested.startsWith(fromZh)) {
        suggested = toZh + suggested.slice(fromZh.length);
      }
      suggested = suggested.replace(/（[上下]册）|\([上下]册\)/g, '');
    } else if (nextMeta.term !== curMeta.term) {
      const label = nextMeta.term === 'lower' ? '下册' : '上册';
      if (/（[上下]册）|\([上下]册\)/.test(suggested)) {
        suggested = suggested.replace(/（[上下]册）|\([上下]册\)/, `（${label}）`);
      } else {
        suggested = `${suggested}（${label}）`;
      }
    }
    return suggested === currentName ? `${currentName}（${nextMeta.shortTitle}）` : suggested;
  }

  function manageClassPanel(item, studentCount = 0) {
    const section = make('section', null, 'glass classroom-panel');
    const details = make('details', null, 'classroom-manage');
    details.append(make('summary', '管理班级（升班 / 改名 / 归档 / 删除）'));

    const readyBooks = EcholyBooks.readyBooks();
    const curBookId = item.bookId || EcholyBooks.defaultBookId;
    const curIdx = readyBooks.findIndex((b) => b.id === curBookId);
    const defaultNextBook = (curIdx >= 0 && curIdx + 1 < readyBooks.length ? readyBooks[curIdx + 1] : readyBooks[Math.max(0, curIdx)]) || readyBooks[0];

    let promoteBlock;
    if (item.archived) {
      promoteBlock = make('p', '该班级已归档为只读状态，不可再次升班。如需继续操作请切换到新学期班级，或在下方取消归档。', 'muted study-hint');
    } else {
      const promoteForm = make('form', null, 'study-form');
      promoteForm.append(make('h3', '升班 / 换新学期'));
      promoteForm.append(make('p', '创建新学期班级并切换教材；可一键继承全部学生名单与 8 位学生码（学生点新班链接输入原姓名或学生码即可自动认领，不会重复建档），旧班自动归档保留上学期全部记录。', 'muted study-hint'));
      const nextBookLabel = make('label', '目标教材', 'study-field');
      const nextBookSelect = make('select');
      nextBookSelect.setAttribute('aria-label', '目标教材');
      for (const meta of readyBooks) {
        nextBookSelect.add(new Option(`${meta.shortTitle} · ${meta.title}`, meta.id));
      }
      nextBookSelect.value = defaultNextBook.id;
      nextBookLabel.append(nextBookSelect);

      const sameBookWarn = make('p', '', 'classroom-warning');
      const updateSameBookWarn = () => {
        const same = nextBookSelect.value === curBookId;
        sameBookWarn.hidden = !same;
        if (same) {
          const isLast = curIdx === readyBooks.length - 1;
          sameBookWarn.textContent = isLast
            ? '提示：下一册教材尚未上线，当前目标教材与原班级相同。继续升班将创建一个同教材的新学期班级。'
            : '提示：目标教材与当前班级相同，确认是否需要切换为下一册教材。';
        }
      };
      updateSameBookWarn();

      const promoteNameField = field('新班级名称', 'promote-class-name', 'text', 40);
      promoteNameField.input.value = suggestPromotedName(item.name, curBookId, nextBookSelect.value);
      let nameEdited = false;
      promoteNameField.input.addEventListener('input', () => { nameEdited = true; });
      nextBookSelect.addEventListener('change', () => {
        updateSameBookWarn();
        if (!nameEdited) promoteNameField.input.value = suggestPromotedName(item.name, curBookId, nextBookSelect.value);
      });

      const copyWrap = make('label', '', 'study-check');
      const copyInput = make('input');
      copyInput.type = 'checkbox';
      copyInput.checked = true;
      copyWrap.append(copyInput, make('span', `继承原班全部学生名单与 8 位学生码（共 ${studentCount} 人）`));

      const archiveOldWrap = make('label', '', 'study-check');
      const archiveOldInput = make('input');
      archiveOldInput.type = 'checkbox';
      archiveOldInput.checked = true;
      archiveOldWrap.append(archiveOldInput, make('span', '升班后自动归档当前旧班级（保留上学期全部历史）'));

      const promoteButton = make('button', '一键升班', 'primary');
      promoteButton.type = 'submit';
      const promoteFeedback = status();
      promoteForm.append(nextBookLabel, sameBookWarn, promoteNameField.wrapper, copyWrap, archiveOldWrap,
        make('div', null, 'study-actions'), promoteFeedback);
      promoteForm.querySelector('.study-actions').append(promoteButton);

      promoteForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const targetName = promoteNameField.input.value.trim();
        const targetMeta = EcholyBooks.getMeta(nextBookSelect.value);
        if (!targetName) {
          promoteFeedback.textContent = '请输入新班级名称。';
          return;
        }
        const ok = await confirmAction({
          title: '确认一键升班',
          message: `将从「${item.name}」创建新班级「${targetName}」（教材：${targetMeta?.title || nextBookSelect.value}）`
            + (nextBookSelect.value === curBookId ? '（注意：目标教材与当前班级相同）' : '')
            + (copyInput.checked ? `，并迁移 ${studentCount} 名学生及 8 位学生码` : '')
            + (archiveOldInput.checked ? '，原班级将自动归档留存历史。' : '。'),
          confirmLabel: '确认升班',
        });
        if (!ok) return;
        promoteButton.disabled = true;
        promoteFeedback.textContent = '正在创建新班级并迁移名单…';
        try {
          const created = await request(`classes/${item.code}/promote`, {
            name: targetName,
            bookId: nextBookSelect.value,
            copyStudents: copyInput.checked,
            archiveOld: archiveOldInput.checked,
          }, 'POST');
          if (created.oldArchived) item.archived = true;
          const newItem = { code: created.code, name: created.name, bookId: created.bookId, archived: false };
          classes.push(newItem);
          render(newItem);
        } catch (error) {
          if (error.status === 401) return login(error.message);
          promoteFeedback.textContent = error.message || '暂时无法完成升班。';
          promoteButton.disabled = false;
        }
      });
      promoteBlock = promoteForm;
    }

    const renameForm = make('form', null, 'study-form');
    const nameField = field('修改班级名称', 'class-name', 'text', 40);
    nameField.input.value = item.name;
    const saveName = make('button', '保存名称', 'primary');
    saveName.type = 'submit';
    const feedback = status();
    const actionsRow = make('div', null, 'study-actions');
    const archiveButton = button(item.archived ? '取消归档' : '归档班级', async () => {
      archiveButton.disabled = true;
      try {
        const updated = await request(`classes/${item.code}`, { archived: !item.archived }, 'PATCH');
        Object.assign(item, updated);
        render(item, { silent: true });
      } catch (error) {
        if (error.status === 401) return login(error.message);
        feedback.textContent = error.message || '暂时无法更新班级状态。';
        archiveButton.disabled = false;
      }
    });
    const deleteButton = button('删除班级', async () => {
      const ok = await confirmAction({
        title: '确认删除班级',
        message: `删除「${item.name}」后，该班级的学生记录和作业将一并移除且无法恢复。`,
        confirmLabel: '确认删除',
      });
      if (!ok) return;
      deleteButton.disabled = true;
      try {
        await request(`classes/${item.code}`, null, 'DELETE');
        classes = classes.filter((entry) => entry.code !== item.code);
        const next = orderedClasses()[0];
        if (next) render(next);
        else createClass();
      } catch (error) {
        if (error.status === 401) return login(error.message);
        feedback.textContent = error.message || '暂时无法删除班级。';
        deleteButton.disabled = false;
      }
    }, 'quiet classroom-danger');

    actionsRow.append(saveName, archiveButton, deleteButton);
    renameForm.append(nameField.wrapper, actionsRow, feedback);
    renameForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      saveName.disabled = true;
      try {
        const updated = await request(`classes/${item.code}`, { name: nameField.input.value }, 'PATCH');
        Object.assign(item, updated);
        render(item, { silent: true });
      } catch (error) {
        if (error.status === 401) return login(error.message);
        feedback.textContent = error.message || '暂时无法修改班级名称。';
        saveName.disabled = false;
      }
    });

    details.append(promoteBlock, make('hr'), renameForm);
    section.append(details);
    return section;
  }

  function assignmentPanel(item, received, classBook, onTasksChange) {
    const { quizModes } = EcholyProgress;
    const units = classBook.units;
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
    const hasIllustrations = classBook.entries.some((entry) => Boolean(entry.illustration));
    const imageModes = new Set(['listenImage', 'wordImage', 'imageWord']);
    const typeLabel = make('label', '题型', 'study-field');
    const mode = make('select');
    mode.setAttribute('aria-label', '题型');
    for (const [name, value] of Object.entries(quizModes)) {
      if (!hasIllustrations && imageModes.has(name)) continue;
      mode.add(new Option(value, name));
    }
    typeLabel.append(mode);
    const due = field('截止日期', 'due', 'date', 0);
    due.input.min = received.today;
    due.input.value = received.today;
    const count = field('快速选题数', 'count', 'number', 0);
    count.input.min = '1';
    count.input.value = '5';
    const noteField = field('作业说明（选填，最多 120 字）', 'note', 'text', 120);
    noteField.input.required = false;
    noteField.input.placeholder = '例如：先听示范发音，再独立完成';
    const shuffleWrap = make('label', '', 'study-check');
    const shuffleInput = make('input');
    shuffleInput.type = 'checkbox';
    shuffleInput.name = 'shuffle';
    shuffleWrap.append(shuffleInput, make('span', '随机打乱学生出题顺序'));

    const itemBookId = item.bookId || EcholyBooks.defaultBookId;
    const otherClasses = orderedClasses().filter((entry) =>
      entry.code !== item.code && !entry.archived && (entry.bookId || EcholyBooks.defaultBookId) === itemBookId);
    const crossClassChecks = [];
    let crossClassWrap = null;
    if (otherClasses.length) {
      crossClassWrap = make('div', null, 'classroom-cross-class');
      crossClassWrap.append(make('p', '同时发布到其他班级（选填）', 'muted study-hint'));
      const boxRow = make('div', null, 'study-actions');
      for (const other of otherClasses) {
        const option = make('label', '', 'study-check');
        const box = make('input');
        box.type = 'checkbox';
        box.value = other.code;
        crossClassChecks.push(box);
        option.append(box, make('span', other.name));
        boxRow.append(option);
      }
      crossClassWrap.append(boxRow);
    }

    const pickerWrap = make('div', null, 'classroom-word-picker');
    const pickerSummary = make('p', '', 'muted study-hint');
    const pickerList = make('div', null, 'classroom-word-grid');
    let selectedWordIds = new Set();

    function updatePickerSummary() {
      pickerSummary.textContent = `自定义选词（已选 ${selectedWordIds.size} / 20 词，可勾选或取消具体词条）`;
    }

    function drawWordPicker(applyCountPreset = true) {
      const entries = classBook.entries.filter((entry) => entry.unit === unit.value);
      const maxCount = Math.min(20, entries.length);
      count.input.max = String(maxCount);
      const preset = Math.max(1, Math.min(Number(count.input.value) || 5, maxCount));
      count.input.value = String(preset);
      if (applyCountPreset) selectedWordIds = new Set(entries.slice(0, preset).map((entry) => entry.id));
      pickerList.replaceChildren();
      for (const entry of entries) {
        const option = make('label', '', 'study-check classroom-word-option');
        const box = make('input');
        box.type = 'checkbox';
        box.value = String(entry.id);
        box.checked = selectedWordIds.has(entry.id);
        box.addEventListener('change', () => {
          if (box.checked) {
            if (selectedWordIds.size >= 20) {
              box.checked = false;
              message.textContent = '每份作业最多选择 20 个词。';
              return;
            }
            selectedWordIds.add(entry.id);
          } else {
            selectedWordIds.delete(entry.id);
          }
          message.textContent = '';
          updatePickerSummary();
        });
        option.append(box, make('span', `${entry.english} · ${entry.chinese}`));
        pickerList.append(option);
      }
      updatePickerSummary();
    }

    unit.addEventListener('change', () => drawWordPicker(true));
    count.input.addEventListener('change', () => drawWordPicker(true));
    drawWordPicker(true);
    pickerWrap.append(pickerSummary, pickerList);

    const publish = make('button', '发布作业', 'primary');
    publish.type = 'submit';
    const message = status();
    filters.append(label, typeLabel, count.wrapper, due.wrapper);
    form.append(filters, noteField.wrapper, shuffleWrap, ...(crossClassWrap ? [crossClassWrap] : []), pickerWrap, publish, message);
    create.append(form);
    const list = make('div', null, 'classroom-assignments');
    function draw(tasks) {
      list.replaceChildren();
      if (!tasks.length) list.append(make('p', '还没有布置作业。', 'muted'));
      for (const task of tasks) {
        const row = make('section', null, 'classroom-assignment');
        const unitName = units.find((entry) => entry.id === task.unit)?.titleZh || task.unit;
        const taskUrl = studentLink({ class: item.code, task: task.id });
        const privateLink = isPrivateHost(taskUrl.hostname);
        const { wrapper, input } = field('学生作业链接', 'task-link', 'text', 512);
        input.readOnly = true;
        input.value = taskUrl.href;
        const feedback = status();
        const copy = button('复制作业链接', async () => {
          const copied = await copyEcholyField(input);
          if (!copied) {
            feedback.textContent = '链接已选中，请手动复制。';
            return;
          }
          feedback.textContent = privateLink
            ? '作业链接已复制，但当前为内网地址，校外学生可能无法访问。'
            : '作业链接已复制。';
        });
        const withdraw = button('撤回作业', async () => {
          const ok = await confirmAction({
            title: '确认撤回作业',
            message: `确定撤回「${unitName} · ${quizModes[task.mode]}」吗？撤回后学生端将不再显示这份作业。`,
            confirmLabel: '确认撤回',
          });
          if (!ok) return;
          withdraw.disabled = true;
          try {
            await request(`classes/${item.code}/tasks/${task.id}`, null, 'DELETE');
            received.tasks = received.tasks.filter((entry) => entry.id !== task.id);
            onTasksChange?.(received.tasks);
            draw(received.tasks);
          } catch (error) {
            if (error.status === 401) return login(error.message);
            feedback.textContent = error.message || '暂时无法撤回作业。';
            withdraw.disabled = false;
          }
        }, 'quiet classroom-danger');

        const editDue = make('details');
        editDue.append(make('summary', '修改截止日期'));
        const dueForm = make('form', null, 'study-form');
        const nextDue = field('新截止日期', 'due', 'date', 0);
        nextDue.input.min = task.created;
        nextDue.input.value = task.due;
        const saveDue = make('button', '保存截止日期', 'primary');
        saveDue.type = 'submit';
        dueForm.append(nextDue.wrapper, saveDue);
        dueForm.addEventListener('submit', async (event) => {
          event.preventDefault();
          saveDue.disabled = true;
          try {
            const { task: updated } = await request(`classes/${item.code}/tasks/${task.id}`, { due: nextDue.input.value }, 'PATCH');
            received.tasks = received.tasks.map((entry) => entry.id === task.id ? updated : entry);
            onTasksChange?.(received.tasks);
            draw(received.tasks);
          } catch (error) {
            if (error.status === 401) return login(error.message);
            feedback.textContent = error.message || '暂时无法修改截止日期。';
            saveDue.disabled = false;
          }
        });
        editDue.append(dueForm);

        const detailsBox = make('details', null, 'classroom-task-details');
        detailsBox.append(make('summary', `查看完成明细（已完成 ${task.completed} / ${task.total} 人）`));
        const doneList = task.details?.completedStudents ?? [];
        const pendingList = task.details?.pendingStudents ?? [];
        if (!task.total) {
          detailsBox.append(make('p', '班级暂无学生。', 'muted study-hint'));
        } else {
          const doneLine = doneList.length
            ? doneList.map((entry) => `${entry.name}${entry.code ? '（' + entry.code + '）' : ''}`).join('、')
            : '暂无';
          const pendingLine = pendingList.length
            ? pendingList.map((entry) => `${entry.name}${entry.code ? '（' + entry.code + '）' : ''} ${entry.done}/${entry.total}`).join('、')
            : '全部已完成';
          detailsBox.append(
            make('p', `已完成（${doneList.length}）：${doneLine}`, 'study-hint'),
            make('p', `未完成（${pendingList.length}）：${pendingLine}`, 'study-hint'),
          );
        }

        let copyClassBox = null;
        if (otherClasses.length) {
          copyClassBox = make('details', null, 'classroom-task-copy');
          copyClassBox.append(make('summary', '复制到其他班级'));
          const copyForm = make('form', null, 'study-form');
          const targetsRow = make('div', null, 'study-actions');
          const targetBoxes = [];
          for (const other of otherClasses) {
            const option = make('label', '', 'study-check');
            const box = make('input');
            box.type = 'checkbox';
            box.value = other.code;
            targetBoxes.push(box);
            option.append(box, make('span', other.name));
            targetsRow.append(option);
          }
          const copyBtn = make('button', '复制发布', 'primary');
          copyBtn.type = 'submit';
          copyForm.append(targetsRow, copyBtn);
          copyForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            const targets = targetBoxes.filter((box) => box.checked).map((box) => box.value);
            if (!targets.length) {
              feedback.textContent = '请先勾选至少一个目标班级。';
              return;
            }
            copyBtn.disabled = true;
            try {
              const payload = {
                unit: task.unit,
                mode: task.mode,
                due: task.due < received.today ? received.today : task.due,
                items: task.items,
                ...(task.note && { note: task.note }),
                ...(task.shuffle && { shuffle: true }),
              };
              await Promise.all(targets.map((code) => request(`classes/${code}/tasks`, payload)));
              for (const box of targetBoxes) box.checked = false;
              copyClassBox.open = false;
              feedback.textContent = `已复制发布到 ${targets.length} 个班级。`;
            } catch (error) {
              if (error.status === 401) return login(error.message);
              feedback.textContent = error.message || '复制发布失败。';
            } finally {
              copyBtn.disabled = false;
            }
          });
          copyClassBox.append(copyForm);
        }

        const controls = make('div', null, 'study-actions');
        if (item.archived) {
          controls.append(copy);
        } else {
          controls.append(copy, withdraw);
        }
        row.append(
          make('h3', `${unitName} · ${quizModes[task.mode]}`),
          make('p', `${task.items.length} 题${task.shuffle ? ' · 随机题序' : ''} · 截止 ${task.due} · 已完成 ${task.completed} / ${task.total} 人`, 'study-hint'),
          ...(task.note ? [make('p', `说明：${task.note}`, 'classroom-task-note')] : []),
          wrapper, controls, detailsBox, ...(item.archived ? [] : [editDue]), ...(copyClassBox ? [copyClassBox] : []), feedback,
        );
        list.append(row);
      }
    }
    draw(received.tasks);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!selectedWordIds.size) {
        message.textContent = '请至少勾选 1 个词条再发布作业。';
        return;
      }
      publish.disabled = true;
      try {
        const items = [...selectedWordIds];
        const note = noteField.input.value.trim();
        const payload = {
          unit: unit.value, mode: mode.value, due: due.input.value, items,
          ...(note && { note }),
          ...(shuffleInput.checked && { shuffle: true }),
        };
        const extraTargets = crossClassChecks.filter((box) => box.checked).map((box) => box.value);
        const { task } = await request(`classes/${item.code}/tasks`, payload);
        const pendingStudents = (received.studentList ?? []).map((student) => ({
          id: student.id, name: student.name, code: student.code || null, done: 0, total: task.items.length,
        }));
        received.tasks = [{ ...task, total: received.students, completed: 0, details: { completedStudents: [], pendingStudents } }, ...received.tasks];
        onTasksChange?.(received.tasks);
        draw(received.tasks);
        noteField.input.value = '';
        shuffleInput.checked = false;
        let extraFailed = 0;
        if (extraTargets.length) {
          const settled = await Promise.allSettled(extraTargets.map((code) => request(`classes/${code}/tasks`, payload)));
          extraFailed = settled.filter((r) => r.status === 'rejected').length;
          if (settled.some((r) => r.status === 'rejected' && r.reason?.status === 401)) {
            return login('请重新登录教师账号。');
          }
        }
        for (const box of crossClassChecks) box.checked = false;
        message.textContent = !extraTargets.length
          ? '作业已发布。'
          : extraFailed
            ? `本班作业已发布；同步到其他班级时有 ${extraFailed} / ${extraTargets.length} 个失败，请切换到对应班级检查。`
            : `作业已同步发布到 ${extraTargets.length + 1} 个班级。`;
      } catch (error) {
        if (error.status === 401) return login(error.message);
        message.textContent = error.message;
      } finally { publish.disabled = false; }
    });
    if (item.archived) {
      section.append(make('h2', '班级作业（已归档 · 只读）'), make('p', '已归档班级仅可查看历史作业与完成明细，不可布置或修改作业。', 'muted study-hint'), list);
    } else {
      section.append(make('h2', '班级作业'), create, list);
    }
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
    const totalSeconds = students.reduce((total, student) => total + (Number.isFinite(Number(student.seconds)) ? Number(student.seconds) : (student.minutes || 0) * 60), 0);
    const avgSeconds = students.length ? Math.round(totalSeconds / students.length) : 0;
    const avgDuration = avgSeconds > 0 && avgSeconds < 60 ? '<1 分钟' : Math.round(avgSeconds / 60) + ' 分钟';
    const reviews = students.reduce((total, student) => total + student.reviews, 0);
    const mastered = students.reduce((total, student) => total + student.learned.length, 0);
    const section = make('section', null, 'glass teacher-overview classroom-overview');
    section.setAttribute('aria-label', '班级学习总览');
    section.append(metric('已加入学生', students.length + ' 人', '按独立学习档案统计'),
      metric('首答正确率', attempts ? Math.round(correct / attempts * 100) + '%' : '—', attempts + ' 次首答'),
      metric('待复习', due + ' 词', '班级合计'),
      metric('人均已学', (students.length ? Math.round(mastered / students.length * 10) / 10 : 0) + ' 词', '按班级档案统计'),
      metric('人均学习', avgDuration, '累计学习时间'),
      metric('复习记录', reviews + ' 次', '班级累计'));
    return section;
  }

  function todaySummaryPanel(students, openStudentsTab) {
    const section = make('section', null, 'glass classroom-panel');
    section.append(make('h2', '今日学习状态'));
    const states = { complete: '已完成', active: '进行中', inactive: '暂无记录' };
    const totals = make('div', null, 'classroom-today-counts');
    for (const [state, label] of Object.entries(states)) {
      totals.append(metric(label, students.filter((student) => student.todayStatus === state).length + ' 人'));
    }
    section.append(totals);
    if (students.length) {
      const actionsRow = make('div', null, 'study-actions');
      actionsRow.append(button('查看学生名单与明细', openStudentsTab, 'primary'));
      section.append(actionsRow);
    } else {
      section.append(make('p', '还没有学生加入。把下方班级链接发给学生后，学习记录会自动同步。', 'muted classroom-empty'));
    }
    return section;
  }

  function studentLabel(student) {
    return student.code ? '学生码 ' + student.code : '档案 ' + student.id.slice(-6);
  }

  function studentDetail(student, host, trigger, item, shouldFocus = true) {
    viewState.studentId = student.id;
    const title = make('h2', student.name);
    title.tabIndex = -1;
    const actions = make('div', null, 'study-actions');
    actions.append(title, button('关闭详情', () => {
      viewState.studentId = '';
      host.hidden = true;
      trigger?.focus();
    }));
    const manage = make('details', null, 'classroom-student-manage');
    manage.append(make('summary', '管理学生档案（改名 / 移出班级）'));
    const renameForm = make('form', null, 'study-form');
    const nameField = field('学生姓名或昵称', 'student-name', 'text', 24);
    nameField.input.value = student.name;
    const saveBtn = make('button', '保存姓名', 'primary');
    saveBtn.type = 'submit';
    const feedback = status();
    const removeBtn = button('移出班级', async () => {
      const ok = await confirmAction({
        title: '确认移出学生',
        message: `确定将「${student.name}」（${studentLabel(student)}）移出班级吗？移除后该学生在此班级的学习记录将被删除。`,
        confirmLabel: '确认移出',
      });
      if (!ok) return;
      removeBtn.disabled = true;
      try {
        await request(`classes/${item.code}/students/${student.id}`, null, 'DELETE');
        viewState.studentId = '';
        render(item, { silent: true });
      } catch (error) {
        if (error.status === 401) return login(error.message);
        feedback.textContent = error.message || '暂时无法移出学生。';
        removeBtn.disabled = false;
      }
    }, 'quiet classroom-danger');
    const manageActions = make('div', null, 'study-actions');
    manageActions.append(saveBtn, removeBtn);
    renameForm.append(nameField.wrapper, manageActions, feedback);
    renameForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      saveBtn.disabled = true;
      try {
        await request(`classes/${item.code}/students/${student.id}`, { name: nameField.input.value }, 'PATCH');
        render(item, { silent: true });
      } catch (error) {
        if (error.status === 401) return login(error.message);
        feedback.textContent = error.message || '暂时无法修改学生姓名。';
        saveBtn.disabled = false;
      }
    });
    manage.append(renameForm);

    const units = make('ul', null, 'classroom-units');
    for (const unit of student.units) {
      units.append(make('li', `${unit.id} · ${unit.name}，已学 ${unit.learned} / ${unit.total} 词`));
    }
    const learned = make('ul', null, 'classroom-words');
    for (const word of student.learned) learned.append(make('li', `${word.english} · ${word.chinese}`));
    host.replaceChildren(actions,
      make('p', `${studentLabel(student)} · 首答正确率 ${student.correctRate === null ? '—' : student.correctRate + '%'} · 拼写 ${student.spelling} 题 · 连词成句 ${student.sentences} 题`, 'muted'),
      make('p', `学习 ${formatDuration(student)} · 复习 ${student.reviews} 次 · 打卡 ${student.checkIns} 天 · 积分 ${student.points}`, 'muted'),
      manage,
      make('h3', '单元进度'), units, make('h3', '已学词汇'),
      student.learned.length ? learned : make('p', '暂无已学词汇。', 'muted'));
    host.hidden = false;
    if (shouldFocus) title.focus();
  }

  function sortStudents(list, order) {
    const copy = [...list];
    const secondsOf = (student) => Number.isFinite(Number(student.seconds)) ? Number(student.seconds) : (student.minutes || 0) * 60;
    if (order === 'accuracy-desc') return copy.sort((a, b) => (b.correctRate ?? -1) - (a.correctRate ?? -1));
    if (order === 'accuracy-asc') return copy.sort((a, b) => (a.correctRate ?? 101) - (b.correctRate ?? 101));
    if (order === 'due-desc') return copy.sort((a, b) => b.due - a.due);
    if (order === 'time-desc') return copy.sort((a, b) => secondsOf(b) - secondsOf(a));
    if (order === 'learned-desc') return copy.sort((a, b) => b.learned.length - a.learned.length);
    return copy;
  }

  function roster(students, item) {
    const section = make('section', null, 'glass classroom-panel');
    const headRow = make('div', null, 'classroom-panel-head');
    headRow.append(make('h2', '学生名单与学习情况'));
    if (students.length) {
      headRow.append(button('导出班级 CSV', () => exportClassCsv(item, students)));
    }
    section.append(headRow);
    if (!students.length) {
      section.append(make('p', '还没有学生加入。把班级链接发给学生后，再刷新数据。', 'muted classroom-empty'));
      return section;
    }
    const states = { complete: '已完成', active: '进行中', inactive: '暂无记录' };
    const search = field('搜索学生或学生码', 'student-search', 'search');
    search.input.required = false;
    search.input.value = viewState.search;
    const filterLabel = make('label', '今日状态', 'study-field');
    const filter = make('select');
    for (const [value, label] of [['', '全部学生'], ...Object.entries(states)]) filter.add(new Option(label, value));
    filter.value = viewState.filter;
    filterLabel.append(filter);
    const sortLabel = make('label', '排序方式', 'study-field');
    const sortSelect = make('select');
    sortSelect.name = 'student-sort';
    for (const [value, label] of [
      ['default', '默认顺序'],
      ['accuracy-desc', '正确率从高到低'],
      ['accuracy-asc', '正确率从低到高'],
      ['due-desc', '待复习最多'],
      ['time-desc', '学习时长最多'],
      ['learned-desc', '累计已学最多'],
    ]) sortSelect.add(new Option(label, value));
    sortSelect.value = viewState.sort;
    sortLabel.append(sortSelect);
    const controls = make('div', null, 'study-choice');
    controls.append(search.wrapper, filterLabel, sortLabel);
    const count = status();
    const detail = make('section', null, 'classroom-student study-panel');
    detail.hidden = true;
    const table = make('table', null, 'classroom-table');
    table.setAttribute('aria-label', '学生学习情况');
    const head = table.createTHead().insertRow();
    for (const label of ['学生', '今日状态', '待复习', '正确率', '累计已学']) {
      const th = make('th', label);
      th.scope = 'col';
      head.append(th);
    }
    const body = table.createTBody();
    function draw(restoreOpen = false) {
      viewState.search = search.input.value;
      viewState.filter = filter.value;
      viewState.sort = sortSelect.value;
      const query = search.input.value.trim().toLowerCase();
      const filtered = students.filter((student) => (!filter.value || student.todayStatus === filter.value)
        && (student.name.toLowerCase().includes(query) || (student.code || '').toLowerCase().includes(query)));
      const matches = sortStudents(filtered, sortSelect.value);
      body.replaceChildren();
      detail.hidden = true;
      table.hidden = !matches.length;
      count.textContent = matches.length ? `显示 ${matches.length} / ${students.length} 人` : '没有符合条件的学生。';
      let reopenedTrigger;
      let reopenedStudent;
      for (const student of matches) {
        const row = body.insertRow();
        const detailButton = button(student.name, () => studentDetail(student, detail, detailButton, item, true), 'link');
        if (restoreOpen && viewState.studentId === student.id) {
          reopenedTrigger = detailButton;
          reopenedStudent = student;
        }
        row.insertCell().append(detailButton, make('div', studentLabel(student), 'muted study-hint'));
        row.insertCell().textContent = states[student.todayStatus] || '—';
        row.insertCell().textContent = student.due + ' 词';
        row.insertCell().textContent = student.correctRate === null ? '—' : student.correctRate + '%';
        row.insertCell().textContent = student.learned.length + ' 词';
      }
      if (reopenedStudent) studentDetail(reopenedStudent, detail, reopenedTrigger, item, false);
    }
    search.input.addEventListener('input', () => draw(false));
    filter.addEventListener('change', () => draw(false));
    sortSelect.addEventListener('change', () => draw(false));
    draw(true);
    const tableWrap = make('div', null, 'table-wrap');
    tableWrap.append(table);
    section.append(controls, count, tableWrap, detail);
    return section;
  }

  function mistakesReport(mistakes) {
    const section = make('section', null, 'glass classroom-panel');
    section.append(make('h2', '班级高频错词'));
    if (!mistakes.length) {
      section.append(make('p', '暂无错词记录。学生完成拼读或拼写练习后，这里会汇总高频错词。', 'muted'));
      return section;
    }
    const table = make('table', null, 'classroom-table');
    const head = table.createTHead().insertRow();
    for (const label of ['词汇', '单元', '错答次数', '首答错误率']) {
      const th = make('th', label);
      th.scope = 'col';
      head.append(th);
    }
    const body = table.createTBody();
    for (const entry of mistakes) {
      const row = body.insertRow();
      row.insertCell().append(make('strong', entry.english), make('div', entry.chinese, 'muted study-hint'));
      row.insertCell().textContent = entry.unit;
      row.insertCell().textContent = entry.wrong + ' 次';
      row.insertCell().textContent = entry.errorRate + '%';
    }
    const tableWrap = make('div', null, 'table-wrap');
    tableWrap.append(table);
    section.append(tableWrap);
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
    const tableWrap = make('div', null, 'table-wrap');
    tableWrap.append(table);
    section.append(tableWrap);
    return section;
  }

  async function compareClasses() {
    const ownRevision = ++revision;
    stopAutoRefresh();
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
      message.textContent = comparisons.length
        ? ''
        : classes.length ? '当前班级均已归档，暂无活跃班级可对比。' : '创建班级后可查看对比。';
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

  async function render(item, { silent = false } = {}) {
    const ownRevision = ++revision;
    selected = item;
    drawRail();
    const title = make('div', null, 'classroom-header');
    const titleWrap = make('div', null, 'classroom-title-wrap');
    const label = make('h1', item.name);
    label.tabIndex = -1;
    const titleRow = make('div', null, 'classroom-title-badges');
    titleRow.append(label, make('span', classBookShort(item.bookId), 'classroom-book-badge'));
    if (item.archived) titleRow.append(make('span', '已归档', 'classroom-archived-badge'));
    titleWrap.append(titleRow);
    const syncMeta = make('p', `${classBookTitle(item.bookId)} · 正在读取学习记录…`, 'muted classroom-sync-time');
    syncMeta.setAttribute('role', 'status');
    titleWrap.append(syncMeta);

    const headerActions = make('div', null, 'study-actions classroom-header-actions');
    const autoLabel = make('label', '', 'study-check classroom-auto-refresh');
    const autoCheck = make('input');
    autoCheck.type = 'checkbox';
    autoCheck.checked = autoRefreshEnabled();
    autoCheck.addEventListener('change', () => {
      writeStored(autoRefreshKey, autoCheck.checked ? 'on' : 'off');
      if (autoCheck.checked) startAutoRefresh();
      else stopAutoRefresh();
    });
    autoLabel.append(autoCheck, make('span', '每 30 秒自动刷新'));
    const refresh = button('刷新数据', () => render(item));
    refresh.disabled = true;
    headerActions.append(autoLabel, refresh);
    title.append(titleWrap, headerActions);

    const message = status();
    if (!silent) {
      main.replaceChildren(title, message);
      label.focus({ preventScroll: true });
    }
    try {
      const [classBook, { students, mistakes = [], syncedAt }, assignments] = await Promise.all([
        EcholyBooks.load(item.bookId || EcholyBooks.defaultBookId),
        request(`classes/${item.code}/students`),
        request(`classes/${item.code}/tasks`),
      ]);
      if (ownRevision !== revision) return;
      message.textContent = '';
      syncMeta.textContent = `${classBook.title} · 上次更新 ${formatSyncTime(syncedAt)}`;

      const tabBar = make('div', null, 'study-actions classroom-tabs');
      tabBar.setAttribute('role', 'group');
      tabBar.setAttribute('aria-label', '班级功能视图');
      const tabBody = make('div', null, 'classroom-tab-body');

      const tabDefs = [
        ['overview', '总览'],
        ['students', `学生 (${students.length})`],
        ['tasks', `作业 (${(assignments.tasks || []).length})`],
        ['analytics', '分析'],
      ];

      function drawTab(nextTab) {
        viewState.tab = nextTab;
        for (const btn of tabBar.children) {
          btn.setAttribute('aria-pressed', String(btn.dataset.tab === nextTab));
        }
        if (nextTab === 'overview') {
          const archivedBanner = item.archived
            ? make('p', '该班级已归档为只读状态，保留全部历史学习与作业数据；学生端无法再向此班级提交新记录。', 'classroom-warning')
            : null;
          tabBody.replaceChildren(
            ...(archivedBanner ? [archivedBanner] : []),
            overview(students),
            todaySummaryPanel(students, () => drawTab('students')),
            ...(item.archived ? [] : [inviteLink(item)]),
            manageClassPanel(item, students.length),
          );
        } else if (nextTab === 'students') {
          tabBody.replaceChildren(roster(students, item));
        } else if (nextTab === 'tasks') {
          tabBody.replaceChildren(assignmentPanel(item, { ...assignments, students: students.length, studentList: students }, classBook, (nextTasks) => {
            assignments.tasks = nextTasks;
            const taskTabBtn = [...tabBar.children].find((b) => b.dataset.tab === 'tasks');
            if (taskTabBtn) taskTabBtn.textContent = `作业 (${nextTasks.length})`;
          }));
        } else {
          tabBody.replaceChildren(mistakesReport(mistakes), ranking(students), sentenceReport(students));
        }
      }

      for (const [key, text] of tabDefs) {
        const tabButton = button(text, () => drawTab(key));
        tabButton.dataset.tab = key;
        tabBar.append(tabButton);
      }

      main.replaceChildren(title, tabBar, tabBody);
      drawTab(viewState.tab);
      startAutoRefresh();
    } catch (error) {
      if (ownRevision !== revision) return;
      if (error.status === 401) return login(error.message);
      const errText = error.message || '暂时无法读取学习记录。';
      if (silent) {
        const liveMeta = main.querySelector('.classroom-sync-time');
        if (liveMeta) liveMeta.textContent = `${classBookTitle(item.bookId)} · 自动刷新失败（${errText}）`;
      } else {
        syncMeta.textContent = '同步失败';
        message.textContent = errText;
      }
    } finally {
      refresh.disabled = false;
    }
  }

  async function loadClasses() {
    const payload = await request('classes');
    classes = payload.classes || [];
    serverPublicUrl = payload.publicUrl || '';
    const first = orderedClasses()[0];
    if (first) render(first);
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
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && selected && autoRefreshEnabled() && !document.querySelector('dialog[open]') && !main.querySelector('details[open]')) {
      render(selected, { silent: true });
    }
  });
  loadClasses().catch((error) => {
    if (error.status === 401) return login('');
    const panel = make('section', null, 'glass classroom-panel');
    panel.append(
      make('h1', '暂时无法加载班级'),
      make('p', error.message || '网络连接异常，请稍后重试。', 'muted'),
      make('div', null, 'study-actions'),
    );
    panel.querySelector('.study-actions').append(button('重新加载', () => loadClasses().catch((err) => err.status === 401 && login('')), 'primary'));
    main.replaceChildren(panel);
  });
})();
