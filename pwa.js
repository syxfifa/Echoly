'use strict';

if (window.isSecureContext && /^https?:$/.test(location.protocol) && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    const install = document.createElement('button');
    install.type = 'button';
    install.className = 'quiet';
    install.textContent = '安装 Echoly';
    install.addEventListener('click', async () => {
      install.disabled = true;
      try {
        await event.prompt();
      } finally {
        install.remove();
      }
    }, { once: true });
    document.querySelector('.app').append(install);
  }, { once: true });
}
