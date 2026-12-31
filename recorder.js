'use strict';

globalThis.scoreEcholyRecording = function scoreEcholyRecording(samples, sampleRate, phrase) {
  const expected = phrase.toLowerCase().split(/\s+/).reduce((total, word) => {
    const plain = word.replace(/[^a-z]/g, '');
    return total + Math.max(1, (plain.replace(/e$/, '').match(/[aeiouy]+/g) || []).length);
  }, 0);
  const frames = [];
  const frameSize = Math.max(1, Math.floor(sampleRate * 0.02));
  let peak = 0;
  for (let start = 0; start + frameSize <= samples.length; start += frameSize) {
    let max = 0;
    for (let i = start; i < start + frameSize; i += 1) max = Math.max(max, Math.abs(samples[i]));
    peak = Math.max(peak, max);
    frames.push(max);
  }
  const threshold = Math.max(0.04, peak * 0.2);
  let voiced = 0;
  let quiet = 10;
  let groups = 0;
  for (const max of frames) {
    if (max < threshold) quiet += 1;
    else {
      voiced += 1;
      if (quiet >= 9) groups += 1;
      quiet = 0;
    }
  }
  const seconds = samples.length / sampleRate;
  const audible = seconds >= 0.35 && voiced >= Math.max(3, frames.length * 0.15);
  const stars = !audible ? 1 : peak >= 0.06 && Math.abs(groups - expected) <= 1 ? 3 : 2;
  const hint = peak < .008 ? '没有检测到声音，请确认麦克风已开启后重录。'
    : seconds < .35 ? '录音太短，请把完整词句读完再结束。'
      : !audible ? '声音偏小，试着靠近麦克风再读一次。'
        : Math.abs(groups - expected) > 1 ? '可以放慢一点，读清每个音节。' : '录音音量合适，可以回放对照。';
  return { stars, seconds, groups, expected, hint };
};

globalThis.mountEcholyRecorder = function mountEcholyRecorder(panel, phrase, { onReady, onUnavailable } = {}) {
  const start = panel.querySelector('[data-record]');
  const file = panel.querySelector('[type="file"]');
  const playbackLabel = panel.querySelector('[data-record-playback]');
  const audio = panel.querySelector('audio');
  const status = panel.querySelector('[data-record-status]');
  const canRecord = window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.MediaRecorder;
  let recorder;
  let stream;
  let url;
  let timer;
  let disposed = false;
  let generation = 0;
  let audioRevision = 0;

  function release() {
    clearTimeout(timer);
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    recorder = null;
  }

  function clearAudio() {
    if (playbackLabel) playbackLabel.hidden = true;
    audioRevision += 1;
    audio.pause();
    audio.removeAttribute('src');
    if (url) URL.revokeObjectURL(url);
    url = null;
    audio.hidden = true;
    onReady?.(false);
  }

  function showAudio(blob) {
    clearAudio();
    url = URL.createObjectURL(blob);
    audio.src = url;
    audio.hidden = false;
    if (playbackLabel) playbackLabel.hidden = false;
    status.textContent = '可以播放录音。';
    onReady?.(true);
    score(blob);
  }

  async function score(blob) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext || !phrase) return;
    const revision = audioRevision;
    let context;
    try {
      context = new AudioContext();
      const data = await context.decodeAudioData(await blob.arrayBuffer());
      if (disposed || revision !== audioRevision) return;
      const score = scoreEcholyRecording(data.getChannelData(0), data.sampleRate, phrase);
      status.textContent = `${score.hint} 录音 ${score.seconds.toFixed(1)} 秒。反馈基于时长、音量和节奏。`;
    } catch {
      if (!disposed && revision === audioRevision && url) status.textContent = '此录音无法分析，仍可尝试回放。';
    } finally {
      if (context) context.close().catch(() => {});
    }
  }

  function resetButton() {
    start.disabled = !canRecord;
    start.textContent = '开始录音';
  }

  start.disabled = !canRecord;
  onReady?.(false);
  if (!window.isSecureContext) {
    status.textContent = '当前地址无法调用麦克风。可用 HTTPS 打开，或选择已有录音。';
    onUnavailable?.('insecure');
  } else if (!canRecord) {
    status.textContent = '当前浏览器不支持网页录音。可以选择已有录音。';
    onUnavailable?.('unsupported');
  }

  async function toggleRecording() {
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
      start.disabled = true;
      return;
    }

    const request = ++generation;
    globalThis.EcholySpeech?.stop();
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
    } catch (error) {
      if (disposed || request !== generation) return;
      release();
      resetButton();
      file.disabled = false;
      if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
        status.textContent = '麦克风未授权。请在浏览器的站点权限中允许麦克风，再试一次。';
      } else if (error.name === 'NotFoundError' || error.name === 'NotReadableError') {
        status.textContent = '麦克风不可用。请检查设备或关闭占用麦克风的应用，也可以选择录音文件。';
        onUnavailable?.('no-mic');
      } else {
        status.textContent = '录音未能开始，可以重试或选择录音文件。';
      }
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
  audio.addEventListener('play', () => {
    globalThis.EcholySpeech?.stop();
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
