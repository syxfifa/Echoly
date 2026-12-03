'use strict';

globalThis.EcholySpeech = {
  stop() {
    window.speechSynthesis?.cancel();
  },
  play(text, status) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      status.textContent = '当前浏览器无法朗读。';
      return;
    }
    this.stop();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = 0.85;
    utterance.onend = () => { status.textContent = ''; };
    utterance.onerror = (event) => {
      if (event.error !== 'canceled' && event.error !== 'interrupted') status.textContent = '当前设备无法播放发音。';
    };
    status.textContent = '正在用设备朗读。';
    window.speechSynthesis.speak(utterance);
  },
};
