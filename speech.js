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

  function playSequence(steps, status, { onStep, onStop } = {}) {
    stop();
    if (!Array.isArray(steps) || !steps.length) return;
    let cancelled = false;
    let playedAny = false;
    let stepTimer = null;
    const controller = {
      status,
      onStop() {
        cancelled = true;
        clearTimeout(stepTimer);
        onStop?.();
      },
    };
    active = controller;

    function playSingleClip(clipName, rate, onDone) {
      if (cancelled) return;
      const audio = new Audio();
      audio.hidden = true;
      audio.preservesPitch = true;
      audio.defaultPlaybackRate = rate;
      audio.playbackRate = rate;
      controller.audio = audio;
      let settled = false;
      const finishClip = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(controller.timer);
        if (controller.audio === audio) {
          controller.audio = null;
          audio.pause();
          audio.remove();
        }
        if (ok) playedAny = true;
        onDone(ok);
      };
      audio.onplaying = () => {
        if (cancelled) return;
        clearTimeout(controller.timer);
        status.textContent = '正在播放示范发音。';
      };
      audio.onended = () => finishClip(true);
      audio.onerror = () => finishClip(false);
      status.textContent = '正在加载示范发音…';
      controller.timer = setTimeout(() => finishClip(false), 5000);
      document.body.append(audio);
      const bookPrefix = activeBook?.id && activeBook.id !== 'grade4-upper'
        ? `${encodeURIComponent(activeBook.id)}/` : '';
      audio.src = `pronunciation/${bookPrefix}${encodeURIComponent(clipName)}`;
      audio.play().catch(() => finishClip(false));
    }

    function runStep(index) {
      if (cancelled) return;
      if (index >= steps.length) {
        if (active === controller) {
          active = null;
          status.textContent = playedAny ? '' : failure;
          onStop?.();
        }
        return;
      }
      const step = steps[index];
      onStep?.(index, step);
      const next = () => {
        if (cancelled) return;
        const pause = step.pauseMs ?? 240;
        if (pause > 0 && index + 1 < steps.length) {
          stepTimer = setTimeout(() => runStep(index + 1), pause);
        } else {
          runStep(index + 1);
        }
      };

      const finishStep = (fallbackSpeech) => {
        if (cancelled) return;
        if (fallbackSpeech && step.text && window.speechSynthesis && window.SpeechSynthesisUtterance) {
          const utterance = new SpeechSynthesisUtterance(step.text);
          controller.utterance = utterance;
          utterance.lang = 'en-US';
          utterance.rate = step.rate ?? 0.85;
          status.textContent = '正在用设备朗读。';
          utterance.onstart = () => { playedAny = true; };
          utterance.onend = () => { playedAny = true; controller.utterance = null; next(); };
          utterance.onerror = () => { controller.utterance = null; next(); };
          window.speechSynthesis.speak(utterance);
          return;
        }
        next();
      };

      const runFallbackClips = (clipsList, clipIdx = 0) => {
        if (cancelled) return;
        if (clipIdx >= clipsList.length) {
          finishStep(false);
          return;
        }
        playSingleClip(clipsList[clipIdx], step.rate ?? 1, () => {
          if (cancelled) return;
          const gap = step.fallbackPauseMs ?? 55;
          if (gap > 0 && clipIdx + 1 < clipsList.length) {
            stepTimer = setTimeout(() => runFallbackClips(clipsList, clipIdx + 1), gap);
          } else {
            runFallbackClips(clipsList, clipIdx + 1);
          }
        });
      };

      if (!step.clip) {
        if (step.fallbackClips?.length) runFallbackClips(step.fallbackClips, 0);
        else finishStep(step.deviceFallback !== false);
        return;
      }
      playSingleClip(step.clip, step.rate ?? 1, (ok) => {
        if (cancelled) return;
        if (ok) {
          next();
          return;
        }
        if (step.fallbackClips?.length) {
          runFallbackClips(step.fallbackClips, 0);
          return;
        }
        finishStep(step.deviceFallback !== false);
      });
    }

    runStep(0);
  }

  globalThis.EcholySpeech = { stop, play, playSequence, useBook };
})();
