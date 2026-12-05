'use strict';

function echolyDeviceKey(classCode, name) {
  return 'echoly:device:' + encodeURIComponent(classCode) + ':' + encodeURIComponent(name);
}

globalThis.restoreEcholyStudent = async function restoreEcholyStudent(store, classCode, name, deviceKey, progress) {
  const response = await fetch('api/student/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ classCode, name, deviceKey, events: [], resume: true }),
  });
  if (!response.ok) throw new Error(response.status === 404 ? '续学码与当前档案不匹配，请核对昵称和班级。' : '暂时无法恢复，请检查连接。');
  const { events, goal } = await response.json();
  const key = echolyDeviceKey(classCode, name);
  const storedKey = store.get(key);
  if (storedKey && storedKey !== deviceKey && progress.events().length) {
    throw new Error('此浏览器已用同名档案学习，请在新的浏览器档案中恢复。');
  }
  store.set(key, deviceKey);
  progress.merge(events);
  progress.mergeGoal(goal);
};

globalThis.createEcholyStudentSync = function createEcholyStudentSync({ store, classCode, name, progress, setStatus, onMerge }) {
  const sent = new Set();
  const key = echolyDeviceKey(classCode, name);
  let deviceKey = store.get(key);
  if (!deviceKey) {
    deviceKey = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');
    store.set(key, deviceKey);
  }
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
          body: JSON.stringify({ classCode, name, deviceKey, events, pull: getEvents, ...(goal && { goal }) }),
          signal: controller.signal,
        });
        if (response.status === 404) {
          setStatus('班级链接无效，学习记录仍保存在本机。');
          return;
        }
        if (!response.ok) throw new Error('Could not sync study progress.');
        const result = await response.json();
        rejectedTasks ||= result.rejectedTasks === true;
        className = result.className;
        registered = true;
        for (const event of events) sent.add(EcholyProgress.eventKey(event));
        const goalChanged = progress.mergeGoal(result.goal);
        sentGoal = result.goal?.changedAt ?? goal?.changedAt;
        if (result.events) {
          for (const event of result.events) sent.add(EcholyProgress.eventKey(event));
          if (progress.merge(result.events) || goalChanged) onMerge?.();
        }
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

  return { flush, stop, deviceKey, registered: () => registered, refresh() { pull = true; return flush(); } };
};
