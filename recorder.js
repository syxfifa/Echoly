'use strict';

globalThis.mountEcholyRecorder = function mountEcholyRecorder(panel) {
  const start = panel.querySelector('[data-record]');
  const file = panel.querySelector('[type="file"]');
  const audio = panel.querySelector('audio');
  const status = panel.querySelector('[data-record-status]');
  const canRecord = window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.MediaRecorder;
  let recorder;
  let stream;
  let url;
  let timer;
  let disposed = false;
  let generation = 0;

  function release() {
    clearTimeout(timer);
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    recorder = null;
  }

  function clearAudio() {
    audio.pause();
    audio.removeAttribute('src');
    if (url) URL.revokeObjectURL(url);
    url = null;
    audio.hidden = true;
  }

  function showAudio(blob) {
    clearAudio();
    url = URL.createObjectURL(blob);
    audio.src = url;
    audio.hidden = false;
    status.textContent = '可以播放录音。';
  }

  function resetButton() {
    start.disabled = !canRecord;
    start.textContent = '开始录音';
  }

  start.disabled = !canRecord;
  if (!window.isSecureContext) status.textContent = '当前地址无法调用麦克风。可用 HTTPS 打开，或选择已有录音。';
  else if (!canRecord) status.textContent = '当前浏览器不支持网页录音。可以选择已有录音。';

  async function toggleRecording() {
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
      start.disabled = true;
      return;
    }

    const request = ++generation;
    start.disabled = true;
    status.textContent = '等待麦克风授权…';
    try {
      const input = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (disposed || request !== generation) {
        input.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = input;
      const types = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
      const mimeType = types.find((type) => MediaRecorder.isTypeSupported?.(type));
      try {
        recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }
      const active = recorder;
      const chunks = [];
      active.addEventListener('dataavailable', (event) => {
        if (event.data.size) chunks.push(event.data);
      });
      active.addEventListener('stop', () => {
        if (disposed || request !== generation) return;
        release();
        resetButton();
        file.disabled = false;
        if (chunks.length) showAudio(new Blob(chunks, { type: active.mimeType || chunks[0].type }));
        else status.textContent = '没有录到声音，可以重试或选择已有录音。';
      }, { once: true });
      active.addEventListener('error', () => {
        if (disposed || request !== generation) return;
        generation += 1;
        release();
        resetButton();
        file.disabled = false;
        status.textContent = '录音中断，可以重试或选择已有录音。';
      }, { once: true });
      active.start();
      file.disabled = true;
      clearAudio();
      start.textContent = '结束录音';
      start.disabled = false;
      status.textContent = '正在录音，最长 30 秒。';
      timer = setTimeout(() => {
        if (active.state !== 'inactive') {
          start.disabled = true;
          active.stop();
        }
      }, 30000);
    } catch {
      if (disposed || request !== generation) return;
      release();
      resetButton();
      file.disabled = false;
      status.textContent = '麦克风未授权或不可用，可以重试或选择已有录音。';
    }
  }

  start.addEventListener('click', toggleRecording);
  file.addEventListener('change', () => {
    const selected = file.files[0];
    file.value = '';
    if (!selected) return;
    if (!selected.type.startsWith('audio/') && !/\.(m4a|mp3|aac|wav|ogg|opus|webm|mp4)$/i.test(selected.name)) {
      status.textContent = '请选择可播放的音频文件。';
      return;
    }
    if (!selected.size || selected.size > 20 * 1024 * 1024) {
      status.textContent = '请选择不超过 20 MB 的有效录音。';
      return;
    }
    generation += 1;
    resetButton();
    showAudio(selected);
  });
  audio.addEventListener('error', () => {
    if (!url) return;
    clearAudio();
    status.textContent = '当前浏览器无法播放这段录音，请重新录制或更换文件。';
  });

  return () => {
    disposed = true;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    release();
    clearAudio();
  };
};
