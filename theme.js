'use strict';

(() => {
  const themes = {
    journal: { label: '贴纸手账', color: '#f4ead6' },
    blocks: { label: '圆角积木', color: '#fff1dc' },
    chalk: { label: '校园黑板', color: '#294b3d' },
  };
  const root = document.documentElement;
  const storageKey = 'echoly:ui-theme';
  let selected = 'journal';
  try {
    const saved = localStorage.getItem(storageKey);
    if (Object.hasOwn(themes, saved)) selected = saved;
  } catch {}
  root.dataset.palette = selected;

  function updateMeta(name) {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = themes[name].color;
  }
  updateMeta(selected);

  function icon(name) {
    const paths = {
      journal: '<path d="M5 3h10l4 4v14H5z"/><path d="M15 3v5h4M8 12h8M8 16h6"/>',
      paper: '<path d="M5 3h10l4 4v14H5z"/><path d="M15 3v5h4M8 12h8M8 16h6"/>',
      blocks: '<rect x="3" y="4" width="7" height="7" rx="2"/><rect x="14" y="4" width="7" height="7" rx="2"/><rect x="3" y="15" width="7" height="5" rx="2"/><rect x="14" y="15" width="7" height="5" rx="2"/>',
      chalk: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4M8 9h8M8 12h5"/>',
      home: '<path d="m3 11 9-8 9 8v10H3z"/><path d="M9 21v-7h6v7"/>',
      tasks: '<path d="M9 4h6v3H9z"/><path d="M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3"/><path d="m9 13 2 2 4-4"/>',
      phonics: '<path d="M4 10v4h3l5 4V6L7 10z"/><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
      review: '<path d="M4 10a8 8 0 1 1 2 7M4 4v6h6"/>',
      practice: '<path d="m4 17 3 3 13-13-3-3z"/><path d="m14 6 3 3M4 20h16"/>',
      spelling: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>',
      sentence: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
      plan: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
      report: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
      rewards: '<circle cx="12" cy="9" r="5"/><path d="m8 13-2 8 6-3 6 3-2-8"/>',
      library: '<path d="M4 5h6a2 2 0 0 1 2 2v14a3 3 0 0 0-3-3H4z"/><path d="M20 5h-6a2 2 0 0 0-2 2v14a3 3 0 0 1 3-3h5z"/>',
      more: '<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>',
      class: '<path d="M4 4h16v16H4z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
      plus: '<path d="M12 5v14M5 12h14"/>',
      compare: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>',
    };
    return `<svg class="ui-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.class}</svg>`;
  }

  function navigationIcon(label) {
    if (label === '今日学习') return icon('home');
    if (label.includes('我的作业')) return icon('tasks');
    if (label.includes('自然拼读')) return icon('phonics');
    if (label.includes('复习')) return icon('review');
    if (label.includes('多题型')) return icon('practice');
    if (label.includes('拼写')) return icon('spelling');
    if (label.includes('连词成句')) return icon('sentence');
    if (label.includes('学习计划')) return icon('plan');
    if (label.includes('今日成长报告')) return icon('report');
    if (label.includes('学习报告')) return icon('report');
    if (label.includes('积分')) return icon('rewards');
    if (label.includes('教材目录')) return icon('library');
    if (label === '更多' || label === '收起') return icon('more');
    if (label.includes('对比')) return icon('compare');
    if (label.includes('新建')) return icon('plus');
    return icon('class');
  }

  function labelFor(button) {
    const full = button.querySelector('.nav-text-full, .study-more-label');
    if (full) return full.textContent.trim();
    const iconElement = button.querySelector('.ui-nav-icon');
    return [...button.childNodes]
      .filter((node) => node !== iconElement)
      .map((node) => node.textContent)
      .join('')
      .trim();
  }

  function decorateNavigation() {
    for (const button of document.querySelectorAll('.rail .nav-button')) {
      if (button.querySelector(':scope > .ui-nav-icon')) continue;
      button.insertAdjacentHTML('afterbegin', navigationIcon(labelFor(button)));
    }
  }

  let syncToggleLabel;

  function applyTheme(name) {
    if (!Object.hasOwn(themes, name)) return;
    selected = name;
    root.dataset.palette = name;
    updateMeta(name);
    try {
      localStorage.setItem(storageKey, name);
    } catch {}
    for (const button of document.querySelectorAll('[data-palette-option]')) {
      button.setAttribute('aria-pressed', String(button.dataset.paletteOption === name));
    }
    syncToggleLabel?.();
  }

  function createSwitch() {
    const header = document.querySelector('.masthead');
    if (!header || header.querySelector('.theme-switch')) return;
    const picker = document.createElement('div');
    picker.className = 'theme-picker';

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'quiet theme-toggle';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', 'echoly-theme-switch');

    syncToggleLabel = () => {
      const current = themes[selected];
      toggle.title = `界面主题：${current.label}`;
      toggle.setAttribute('aria-label', `界面主题，当前为${current.label}`);
      toggle.innerHTML = `${icon(selected)}<span class="theme-toggle-label">主题</span>`;
    };
    syncToggleLabel();

    const group = document.createElement('div');
    group.className = 'theme-switch';
    group.id = 'echoly-theme-switch';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', '界面主题');

    function setOpen(open) {
      picker.dataset.open = String(open);
      toggle.setAttribute('aria-expanded', String(open));
    }

    for (const [name, theme] of Object.entries(themes)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.paletteOption = name;
      button.title = theme.label;
      button.setAttribute('aria-label', theme.label);
      button.setAttribute('aria-pressed', String(name === selected));
      button.innerHTML = `${icon(name)}<span>${theme.label}</span>`;
      button.addEventListener('click', () => {
        applyTheme(name);
        setOpen(false);
      });
      group.append(button);
    }

    toggle.addEventListener('click', () => setOpen(picker.dataset.open !== 'true'));
    document.addEventListener('click', (event) => {
      if (picker.dataset.open === 'true' && !picker.contains(event.target)) setOpen(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && picker.dataset.open === 'true') {
        setOpen(false);
        toggle.focus();
      }
    });

    picker.append(toggle, group);
    header.append(picker);
  }

  function start() {
    createSwitch();
    decorateNavigation();
    const rail = document.querySelector('.rail');
    if (rail) {
      new MutationObserver(decorateNavigation).observe(rail, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
