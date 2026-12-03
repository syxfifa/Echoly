'use strict';

globalThis.EcholyProgress = (() => {
  const goal = 3;
  const intervals = [1, 3, 7, 14];

  function dateKey(date = new Date()) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  function addDays(key, days) {
    const date = new Date(key + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  function storageFor(browser) {
    const memory = new Map();
    let available = true;

    function get(key) {
      try {
        if (available) {
          const value = browser.localStorage.getItem(key);
          if (value === null) memory.delete(key);
          else memory.set(key, value);
          return value;
        }
      } catch {
        available = false;
      }
      return memory.get(key) ?? null;
    }

    function set(key, value) {
      memory.set(key, value);
      try {
        if (available) browser.localStorage.setItem(key, value);
      } catch {
        available = false;
      }
    }

    function records(prefix) {
      const result = new Map(memory);
      try {
        if (available) {
          const local = browser.localStorage;
          for (let index = 0; index < local.length; index += 1) {
            const key = local.key(index);
            if (key?.startsWith(prefix)) {
              const value = local.getItem(key);
              result.set(key, value);
              memory.set(key, value);
            }
          }
        }
      } catch {
        available = false;
      }
      return [...result].filter(([key]) => key.startsWith(prefix));
    }

    return { get, set, records, get available() { return available; } };
  }

  function open(store, bookId, profile) {
    const prefix = 'echoly:v1:' + [bookId, profile.classCode, profile.name].map(encodeURIComponent).join(':') + ':';

    const keyFor = (kind, id, day) => prefix + kind + ':' + id + (kind === 'learn' ? '' : ':' + day);

    function complete(kind, id, day) {
      const key = keyFor(kind, id, day);
      if (store.get(key)) return false;
      store.set(key, day);
      return true;
    }

    function attempt(kind, id, day, correct) {
      const key = keyFor('attempt-' + kind, id, day);
      if (store.get(key)) return false;
      store.set(key, day + '|' + (correct ? '1' : '0'));
      return true;
    }

    function events() {
      return store.records(prefix).flatMap(([key, value]) => {
        if (typeof value !== 'string') return [];
        const [kind, rawId] = key.slice(prefix.length).split(':');
        const [day, correct] = value.split('|');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return [];
        const event = { kind, id: Number(rawId), day };
        if (correct !== undefined) event.correct = correct === '1';
        return [event];
      });
    }

    return { complete, attempt, events, snapshot: (entries, today) => summarize(entries, events(), today),
      has: (kind, id, day) => Boolean(store.get(keyFor(kind, id, day))) };
  }

  function summarize(entries, events, today) {
    const learned = new Map();
    const reviewed = new Map();
    let spelling = 0;
    let sentences = 0;
    let attempts = 0;
    let correct = 0;
    for (const { kind, id, day, correct: right } of events) {
      if (kind === 'learn') learned.set(id, day);
      if (kind === 'review') {
        const current = reviewed.get(id) ?? { last: '', count: 0 };
        reviewed.set(id, { last: current.last > day ? current.last : day, count: current.count + 1 });
      }
      if (kind === 'spelling') spelling += 1;
      if (kind === 'sentence') sentences += 1;
      if (kind.startsWith('attempt-')) {
        attempts += 1;
        if (right) correct += 1;
      }
    }
    const known = entries.filter((entry) => learned.has(entry.id));
    const todayCount = known.filter((entry) => learned.get(entry.id) === today).length;
    const next = todayCount >= goal ? null : entries.find((entry) => !learned.has(entry.id)) ?? null;
    const due = known.filter((entry) => {
      const history = reviewed.get(entry.id);
      const interval = intervals[Math.min(history?.count ?? 0, intervals.length - 1)];
      return addDays(history?.last || learned.get(entry.id), interval) <= today;
    });
    return { known, todayCount, next, due, spelling, sentences, attempts, correct };
  }

  const normalize = (value) => value.trim().toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ');
  const eventKey = ({ kind, id, day }) => kind + ':' + id + (kind === 'learn' ? '' : ':' + day);
  return { dateKey, eventKey, goal, normalize, open, storageFor, summarize };
})();
