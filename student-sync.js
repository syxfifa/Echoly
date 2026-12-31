'use strict';

function echolyScope(classCode, bookId) {
  if (classCode) return encodeURIComponent(classCode);
  return bookId && bookId !== 'grade4-upper' ? 'book:' + encodeURIComponent(bookId) : '';
}

function echolyDeviceKey(classCode, name, bookId) {
  return 'echoly:device:' + echolyScope(classCode, bookId) + ':' + encodeURIComponent(name);
}

function echolyStudentCodeKey(classCode, name, bookId) {
  return 'echoly:student-code:' + echolyScope(classCode, bookId) + ':' + encodeURIComponent(name);
}

function echolyDuplicateNameKey(classCode, name, bookId) {
  return 'echoly:duplicate-name:' + echolyScope(classCode, bookId) + ':' + encodeURIComponent(name);
}

function generateEcholyDeviceKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function normalizeEcholyStudentCode(value) {
  return typeof value === 'string' ? value.trim().toUpperCase().replace(/[-\s]/g, '') : '';
}

function isEcholyStudentCode(value) {
  return /^[2-9A-HJ-NP-Z]{8}$/.test(normalizeEcholyStudentCode(value));
}

globalThis.normalizeEcholyStudentCode = normalizeEcholyStudentCode;
globalThis.isEcholyStudentCode = isEcholyStudentCode;
globalThis.getEcholyStudentCode = (store, classCode, name, bookId) => (name ? store.get(echolyStudentCodeKey(classCode, name, bookId)) || '' : '');
globalThis.hasEcholyDuplicateName = (store, classCode, name, bookId) => Boolean(name && store.get(echolyDuplicateNameKey(classCode, name, bookId)) === '1');

globalThis.restoreEcholyStudent = async function restoreEcholyStudent(store, classCode, name, recoveryCode, progressOrFactory, bookId = 'grade4-upper') {
  const raw = typeof recoveryCode === 'string' ? recoveryCode.trim() : '';
  const studentCode = isEcholyStudentCode(raw) ? normalizeEcholyStudentCode(raw) : '';
  const legacyDeviceKey = !studentCode && /^[0-9a-f]{64}$/i.test(raw) ? raw.toLowerCase() : '';
  if (!studentCode && !legacyDeviceKey) {
    throw new Error('请输入 8 位学生码（不含数字 0、1 和字母 I、O），或旧版 64 位续学码。');
  }
  if (legacyDeviceKey && !name) {
    throw new Error('使用旧版 64 位续学码恢复时，请先填写原来的姓名或昵称。');
  }
  const existingForInput = name ? store.get(echolyDeviceKey(classCode, name, bookId)) : '';
  const deviceKey = legacyDeviceKey || (/^[0-9a-f]{64}$/.test(existingForInput || '') ? existingForInput : generateEcholyDeviceKey());
  const response = await fetch('api/student/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      classCode, name: name || '', deviceKey, bookId,
      ...(studentCode && { studentCode }),
      events: [], resume: true,
    }),
  });
  if (!response.ok) {
    const failure = await response.json().catch(() => ({}));
    if (response.status === 404) {
      throw new Error(studentCode
        ? (failure.error || '学生码无效，请核对班级和学生码后重试。')
        : '续学码与当前档案不匹配，请核对昵称和班级。');
    }
    throw new Error(failure.error || '暂时无法恢复，请检查连接。');
  }
  const { name: serverName, studentCode: confirmedCode, bookId: serverBookId, events = [], goal, duplicateName } = await response.json();
  const resolvedBookId = serverBookId || bookId;
  const resolvedName = serverName || name;
  const progress = typeof progressOrFactory === 'function' ? progressOrFactory(resolvedName, resolvedBookId) : progressOrFactory;
  const keySlot = echolyDeviceKey(classCode, resolvedName, resolvedBookId);
  const codeSlot = echolyStudentCodeKey(classCode, resolvedName, resolvedBookId);
  const storedKey = store.get(keySlot);
  const storedCode = store.get(codeSlot);
  const effectiveCode = confirmedCode || studentCode;
  if (progress.events().length) {
    const codeConflict = Boolean(effectiveCode && storedCode && storedCode !== effectiveCode);
    const keyConflict = studentCode
      ? Boolean(!storedCode && storedKey && storedKey !== deviceKey)
      : Boolean(storedKey && storedKey !== legacyDeviceKey);
    if (codeConflict || keyConflict) {
      throw new Error('此浏览器已用同名档案学习，请在新的浏览器档案中恢复。');
    }
  }
  store.set(keySlot, studentCode ? (storedKey || deviceKey) : legacyDeviceKey);
  if (effectiveCode) store.set(codeSlot, effectiveCode);
  store.set(echolyDuplicateNameKey(classCode, resolvedName, resolvedBookId), duplicateName ? '1' : '');
  progress.merge(events);
  progress.mergeGoal(goal);
  return { name: resolvedName, bookId: resolvedBookId, studentCode: effectiveCode || '', duplicateName: Boolean(duplicateName), progress };
};

globalThis.createEcholyStudentSync = function createEcholyStudentSync({ store, classCode, bookId = 'grade4-upper', name, progress, setStatus, onMerge, onMeta, onBookChange }) {
  const sent = new Set();
  const key = echolyDeviceKey(classCode, name, bookId);
  const codeKey = echolyStudentCodeKey(classCode, name, bookId);
  const duplicateKey = echolyDuplicateNameKey(classCode, name, bookId);
  let deviceKey = store.get(key);
  if (!deviceKey) {
    deviceKey = generateEcholyDeviceKey();
    store.set(key, deviceKey);
  }
  let studentCode = store.get(codeKey) || '';
  let duplicateName = store.get(duplicateKey) === '1';
  let registered = false;
  let className;
  let running = false;
  let stopped = false;
  let timer;
  let delay = 2000;
  let pull = true;
  let sentGoal;
  const controller = new AbortController();

  async function flush() {
    if (stopped || running) return;
    running = true;
    clearTimeout(timer);
    setStatus('正在同步班级进度…');
    try {
      let rejectedTasks = false;
      while (!stopped) {
        const events = progress.events().filter((event) => !sent.has(EcholyProgress.eventKey(event))).slice(0, 150);
        const goal = progress.goalSetting();
        if (registered && !events.length && !pull && goal?.changedAt === sentGoal) break;
        const getEvents = pull;
        pull = false;
        const response = await fetch('api/student/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            classCode, bookId, name, deviceKey,
            ...(studentCode && { studentCode }),
            events, pull: getEvents,
            ...(goal && { goal }),
          }),
          signal: controller.signal,
        });
        if (response.status === 403 || response.status === 404 || response.status === 409) {
          const failure = await response.json().catch(() => ({}));
          setStatus(response.status === 403
            ? (failure.error || '该班级已归档，请联系老师获取新学期链接。')
            : response.status === 409
              ? (failure.error || '班级学习档案与当前昵称不匹配。')
              : `${(failure.error || '班级链接无效').replace(/。$/, '')}，学习记录仍保存在本机。`);
          return;
        }
        if (!response.ok) throw new Error('Could not sync study progress.');
        const result = await response.json();
        if (classCode && result.bookId && result.bookId !== bookId) {
          onBookChange?.(result.bookId);
          return;
        }
        rejectedTasks ||= result.rejectedTasks === true;
        className = result.className;
        registered = true;
        let metaChanged = false;
        if (result.studentCode && result.studentCode !== studentCode) {
          studentCode = result.studentCode;
          store.set(codeKey, studentCode);
          metaChanged = true;
        }
        const nextDuplicate = Boolean(result.duplicateName);
        if (nextDuplicate !== duplicateName) {
          duplicateName = nextDuplicate;
          store.set(duplicateKey, duplicateName ? '1' : '');
          metaChanged = true;
        }
        for (const event of events) sent.add(EcholyProgress.eventKey(event));
        const goalChanged = progress.mergeGoal(result.goal);
        sentGoal = result.goal?.changedAt ?? goal?.changedAt;
        if (result.events) {
          for (const event of result.events) sent.add(EcholyProgress.eventKey(event));
          if (progress.merge(result.events) || goalChanged) onMerge?.();
        }
        if (metaChanged) onMeta?.({ studentCode, duplicateName });
      }
      delay = 2000;
      if (!stopped) setStatus(rejectedTasks ? '学习进度已同步。有作业记录超出截止日期或不属于此任务。'
        : className ? `${className} · 进度已同步` : '进度已同步');
    } catch {
      if (stopped) return;
      pull = true;
      setStatus(store.available ? '已保存在本机，暂未同步。连接恢复后会重试。' : '暂未同步，当前浏览器无法保存进度。');
      timer = setTimeout(flush, delay);
      delay = Math.min(delay * 2, 60000);
    } finally {
      running = false;
    }
  }

  function stop() {
    stopped = true;
    clearTimeout(timer);
    controller.abort();
  }

  return {
    flush, stop, deviceKey,
    studentCode: () => studentCode,
    duplicateName: () => duplicateName,
    registered: () => registered,
    refresh() { pull = true; return flush(); },
  };
};
