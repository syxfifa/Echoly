'use strict';

(() => {
  let activeBook = globalThis.EcholyBooks?.get() || globalThis.ECHOLY_GRADE4_UPPER;
  let clips = new Map();
  function useBook(nextBook) {
    if (!nextBook) return;
    activeBook = nextBook;
    clips = new Map([...(nextBook.entries || []), ...(nextBook.sentences || [])].map((entry) => [entry.english, entry.audio]));
  }
  useBook(activeBook);
  const failure = '当前无法播放发音。请检查设备音量，或联网后重试。';
  let active;

  function removeAudio(playback) {
    const audio = playback.audio;
    if (!audio) return;
    playback.audio = null;
    audio.pause();
    audio.remove();
  }

  function stop() {
    const playback = active;
    active = null;
    if (!playback) return;
    clearTimeout(playback.timer);
    removeAudio(playback);
    if (playback.utterance) window.speechSynthesis.cancel();
    playback.status.textContent = '';
    playback.onStop?.();
  }

  function finish(playback, message = '') {
    if (active !== playback) return;
    stop();
    playback.status.textContent = message;
  }

  function deviceSpeech(playback, text) {
    if (active !== playback || playback.utterance) return;
    removeAudio(playback);
    clearTimeout(playback.timer);
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      finish(playback, failure);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    playback.utterance = utterance;
    utterance.lang = 'en-US';
    utterance.rate = 0.85;
    utterance.onstart = () => {
      if (active !== playback) return;
      clearTimeout(playback.timer);
      playback.status.textContent = '正在用设备朗读。';
      playback.timer = setTimeout(() => finish(playback, failure), 30000);
    };
    utterance.onend = () => finish(playback);
    utterance.onerror = () => finish(playback, failure);
    playback.status.textContent = '正在尝试设备朗读…';
    playback.timer = setTimeout(() => finish(playback, failure), 5000);
    window.speechSynthesis.speak(utterance);
  }

  function play(text, status, clip = clips.get(text), { deviceFallback = true, rate = 1, onTime, onStop } = {}) {
    stop();
    const playback = { status, onStop };
    active = playback;
    if (!clip) {
      deviceSpeech(playback, text);
      return;
    }

    const audio = new Audio();
    audio.hidden = true;
    audio.preservesPitch = true;
    audio.defaultPlaybackRate = rate;
    audio.playbackRate = rate;
    playback.audio = audio;
    const fallback = () => deviceFallback ? deviceSpeech(playback, text) : finish(playback, failure);
    audio.onplaying = () => {
      if (active !== playback || playback.audio !== audio) return;
      clearTimeout(playback.timer);
      status.textContent = '正在播放示范发音。';
      onTime?.(audio.currentTime);
    };
    if (onTime) audio.ontimeupdate = () => {
      if (active === playback) onTime(audio.currentTime);
    };
    audio.onended = () => { if (playback.audio === audio) finish(playback); };
    audio.onerror = fallback;
    status.textContent = '正在加载示范发音…';
    playback.timer = setTimeout(fallback, 8000);
    document.body.append(audio);
    const bookPrefix = activeBook?.id && activeBook.id !== 'grade4-upper'
      ? `${encodeURIComponent(activeBook.id)}/` : '';
    audio.src = `pronunciation/${bookPrefix}${encodeURIComponent(clip)}`;
    audio.play().catch(fallback);
  }

  globalThis.EcholySpeech = { stop, play, useBook };
})();
