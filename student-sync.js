'use strict';

globalThis.createEcholyStudentSync = function createEcholyStudentSync({ store, classCode, name, progress, setStatus }) {
  const sent = new Set();
  const key = 'echoly:device:' + encodeURIComponent(classCode) + ':' + encodeURIComponent(name);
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
  const controller = new AbortController();

  async function flush() {
    if (stopped || running) return;
    running = true;
    clearTimeout(timer);
    setStatus('正在同步班级进度…');
    try {
      while (!stopped) {
        const events = progress.events().filter((event) => !sent.has(EcholyProgress.eventKey(event))).slice(0, 150);
        if (registered && !events.length) break;
        const response = await fetch('api/student/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ classCode, name, deviceKey, events }),
          signal: controller.signal,
        });
        if (response.status === 404) {
          setStatus('班级链接无效，学习记录仍保存在本机。');
          return;
        }
        if (!response.ok) throw new Error('Could not sync study progress.');
        ({ className } = await response.json());
        registered = true;
        for (const event of events) sent.add(EcholyProgress.eventKey(event));
      }
      delay = 2000;
      if (!stopped) setStatus(className ? `${className} · 进度已同步` : '班级进度已同步');
    } catch {
      if (stopped) return;
      setStatus('暂未同步，连接恢复后会重试。');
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

  return { flush, stop };
};
