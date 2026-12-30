'use strict';

(() => {
  const DEFAULT_BOOK_ID = 'grade4-upper';
  const SERIES_TITLE = '外研版小学英语（三年级起点）';
  const catalog = [
    {
      id: 'grade3-upper',
      grade: 3,
      term: 'upper',
      shortTitle: '三上',
      title: '三年级英语上册',
      edition: '2024 新课标版',
      structure: 'Unit 1–6',
      status: 'ready',
      script: 'data/books/grade3-upper.js',
      timingScript: 'data/audio/grade3-upper-timing.js',
      audioPack: 'data/audio/grade3-upper.pack',
      audioIndex: 'data/audio/grade3-upper.json',
    },
    {
      id: 'grade3-lower',
      grade: 3,
      term: 'lower',
      shortTitle: '三下',
      title: '三年级英语下册',
      edition: '2024 新课标版',
      structure: 'Unit 1–6',
      status: 'ready',
      script: 'data/books/grade3-lower.js',
      timingScript: 'data/audio/grade3-lower-timing.js',
      audioPack: 'data/audio/grade3-lower.pack',
      audioIndex: 'data/audio/grade3-lower.json',
    },
    {
      id: 'grade4-upper',
      grade: 4,
      term: 'upper',
      shortTitle: '四上',
      title: '四年级英语上册',
      edition: '2024 新课标版',
      structure: 'Unit 1–6',
      status: 'ready',
      script: 'data/grade4-upper.js',
      timingScript: 'data/pronunciation-timing.js',
      globalKey: 'ECHOLY_GRADE4_UPPER',
      audioPack: 'data/pronunciation.pack',
      audioIndex: 'data/pronunciation.json',
    },
    {
      id: 'grade4-lower',
      grade: 4,
      term: 'lower',
      shortTitle: '四下',
      title: '四年级英语下册',
      edition: '2024 新课标版',
      structure: 'Unit 1–6',
      status: 'ready',
      script: 'data/books/grade4-lower.js',
      timingScript: 'data/audio/grade4-lower-timing.js',
      audioPack: 'data/audio/grade4-lower.pack',
      audioIndex: 'data/audio/grade4-lower.json',
    },
    {
      id: 'grade5-upper',
      grade: 5,
      term: 'upper',
      shortTitle: '五上',
      title: '五年级英语上册',
      edition: '2024 新课标版',
      structure: 'Unit 1–6',
      status: 'ready',
      script: 'data/books/grade5-upper.js',
      timingScript: 'data/audio/grade5-upper-timing.js',
      audioPack: 'data/audio/grade5-upper.pack',
      audioIndex: 'data/audio/grade5-upper.json',
    },
    {
      id: 'grade5-lower',
      grade: 5,
      term: 'lower',
      shortTitle: '五下',
      title: '五年级英语下册',
      edition: '2024 新课标版',
      structure: 'Unit 1–6',
      status: 'ready',
      script: 'data/books/grade5-lower.js',
      timingScript: 'data/audio/grade5-lower-timing.js',
      audioPack: 'data/audio/grade5-lower.pack',
      audioIndex: 'data/audio/grade5-lower.json',
    },
    {
      id: 'grade6-upper',
      grade: 6,
      term: 'upper',
      shortTitle: '六上',
      title: '六年级英语上册',
      edition: '2024 新课标版',
      structure: 'Unit 1–6',
      status: 'ready',
      script: 'data/books/grade6-upper.js',
      timingScript: 'data/audio/grade6-upper-timing.js',
      audioPack: 'data/audio/grade6-upper.pack',
      audioIndex: 'data/audio/grade6-upper.json',
    },
    {
      id: 'grade6-lower',
      grade: 6,
      term: 'lower',
      shortTitle: '六下',
      title: '六年级英语下册',
      edition: '现行版',
      structure: 'Module 1–10',
      status: 'planned',
      script: 'data/books/grade6-lower.js',
      timingScript: 'data/audio/grade6-lower-timing.js',
      audioPack: 'data/audio/grade6-lower.pack',
      audioIndex: 'data/audio/grade6-lower.json',
    },
  ];

  const byId = new Map(catalog.map((item) => [item.id, item]));
  const loaded = new Map();
  const pending = new Map();

  function register(bookData) {
    if (!bookData || typeof bookData.id !== 'string') return bookData;
    loaded.set(bookData.id, bookData);
    return bookData;
  }

  function syncLegacyGlobals() {
    for (const meta of catalog) {
      if (meta.globalKey && globalThis[meta.globalKey] && !loaded.has(meta.id)) {
        loaded.set(meta.id, globalThis[meta.globalKey]);
      }
    }
  }

  function getMeta(bookId) {
    return byId.get(bookId) ?? null;
  }

  function readyBooks() {
    return catalog.filter((item) => item.status === 'ready');
  }

  function resolveBookId(requested) {
    if (typeof requested === 'string') {
      const meta = byId.get(requested.trim());
      if (meta && meta.status === 'ready') return meta.id;
    }
    return DEFAULT_BOOK_ID;
  }

  function get(bookId = DEFAULT_BOOK_ID) {
    syncLegacyGlobals();
    return loaded.get(resolveBookId(bookId)) ?? null;
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (typeof document === 'undefined') {
        reject(new Error('Script loading requires a browser document.'));
        return;
      }
      const existing = [...document.scripts].find((script) => script.getAttribute('src') === src);
      if (existing) {
        if (existing.dataset.loaded === 'true') {
          resolve();
          return;
        }
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error('Failed to load ' + src)), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = src;
      script.async = false;
      script.addEventListener('load', () => {
        script.dataset.loaded = 'true';
        resolve();
      }, { once: true });
      script.addEventListener('error', () => reject(new Error('Failed to load ' + src)), { once: true });
      document.head.append(script);
    });
  }

  async function load(bookId = DEFAULT_BOOK_ID, { withTiming = false } = {}) {
    syncLegacyGlobals();
    const resolved = resolveBookId(bookId);
    const meta = byId.get(resolved);
    if (!meta) throw new Error('Unknown book: ' + bookId);

    const key = resolved + (withTiming ? ':timing' : '');
    const hasTimingLoaded = !withTiming || !meta.timingScript
      || (meta.id === DEFAULT_BOOK_ID ? Boolean(globalThis.ECHOLY_SPLIT_TIMINGS) : Boolean(globalThis.ECHOLY_SPLIT_TIMINGS_BY_BOOK?.[meta.id]));
    if (loaded.has(resolved) && hasTimingLoaded) {
      return loaded.get(resolved);
    }
    if (pending.has(key)) return pending.get(key);

    const task = (async () => {
      if (!loaded.has(resolved)) {
        await loadScript(meta.script);
        syncLegacyGlobals();
      }
      if (withTiming && meta.timingScript) {
        try {
          await loadScript(meta.timingScript);
        } catch {
          // Optional timing script: audio playback still works without split highlight timings.
        }
      }
      const book = loaded.get(resolved);
      if (!book) throw new Error('Book data not registered: ' + resolved);
      return book;
    })();
    pending.set(key, task);
    try {
      return await task;
    } finally {
      pending.delete(key);
    }
  }

  function rememberBook(bookId) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem('echoly:selected-book', resolveBookId(bookId));
    } catch {}
  }

  function rememberedBook() {
    try {
      if (typeof localStorage !== 'undefined') return resolveBookId(localStorage.getItem('echoly:selected-book'));
    } catch {}
    return DEFAULT_BOOK_ID;
  }

  syncLegacyGlobals();

  globalThis.ECHOLY_BOOKS = {
    defaultBookId: DEFAULT_BOOK_ID,
    series: SERIES_TITLE,
    catalog,
  };
  globalThis.EcholyBooks = {
    defaultBookId: DEFAULT_BOOK_ID,
    series: SERIES_TITLE,
    list: () => catalog.map((item) => ({ ...item })),
    readyBooks: () => readyBooks().map((item) => ({ ...item })),
    getMeta,
    resolveBookId,
    register,
    get,
    load,
    rememberBook,
    rememberedBook,
  };
})();
