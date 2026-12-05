'use strict';

globalThis.EcholyProgress = (() => {
  const goal = 3;
  const intervals = [1, 2, 4, 7, 15, 30];
  const quizModes = {
    listenWord: '听音选词', wordMeaning: '看词选义', listenImage: '听音选图',
    wordImage: '看词选图', imageWord: '看图选词', meaningWord: '看义选词',
    match: '连连看', memory: '对对碰', classify: '分类归类', listenFill: '听音补全', fill: '看义补全',
  };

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

    const keyFor = (kind, id, day, task) => prefix + eventKey({ kind, id, day, task });

    function add(event, fromServer = false) {
      const { kind, id, day, seconds, correct, task } = event;
      const key = keyFor(kind, id, day, task);
      const current = store.get(key);
      const value = kind.startsWith('attempt-') ? day + '|' + (correct ? '1' : '0')
        : [day, String(seconds || 0), correct === false ? '0' : ''].join('|');
      if (current === value || (current && !fromServer)) return false;
      store.set(key, value);
      return true;
    }

    function goalSetting() {
      const [count, changedAt = 1] = String(store.get(prefix + 'setting-goal') || '').split('|').map(Number);
      return Number.isInteger(count) && count >= 1 && count <= 20 ? { count, changedAt } : null;
    }

    function goalForProfile() { return goalSetting()?.count ?? goal; }

    function mergeGoal(setting) {
      if (!setting || !Number.isInteger(setting.count) || setting.count < 1 || setting.count > 20 ||
          !Number.isSafeInteger(setting.changedAt) || setting.changedAt <= (goalSetting()?.changedAt ?? 0)) return false;
      store.set(prefix + 'setting-goal', `${setting.count}|${setting.changedAt}`);
      return true;
    }

    function setGoal(count) {
      if (count !== goalForProfile()) mergeGoal({ count, changedAt: Math.max(Date.now(), (goalSetting()?.changedAt ?? 0) + 1) });
    }

    function events() {
      return store.records(prefix).flatMap(([key, value]) => {
        if (typeof value !== 'string') return [];
        const [kind, rawId, task] = key.slice(prefix.length).split(':');
        const [day, number, outcome] = value.split('|');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return [];
        const event = { kind, id: Number(rawId), day };
        if (kind === 'assignment') event.task = task;
        if (kind.startsWith('attempt-')) event.correct = number === '1';
        else {
          if (Number(number) > 0) event.seconds = Number(number);
          if (outcome === '0') event.correct = false;
        }
        return [event];
      });
    }

    return {
      complete: (kind, id, day, seconds, correct) => add({ kind, id, day, seconds, correct }),
      attempt: (kind, id, day, correct) => add({ kind: 'attempt-' + kind, id, day, correct }),
      completeTask: (task, id, day) => add({ kind: 'assignment', task, id, day }),
      hasTask: (task, id) => Boolean(store.get(keyFor('assignment', id, '', task))),
      merge: (items) => items.map((event) => add(event, true)).some(Boolean),
      events, goal: goalForProfile, setGoal, goalSetting, mergeGoal,
      reminder: () => store.get(prefix + 'setting-reminder') !== 'off',
      setReminder: (enabled) => store.set(prefix + 'setting-reminder', enabled ? 'on' : 'off'),
      snapshot: (entries, today) => summarize(entries, events(), today, goalForProfile()),
      has: (kind, id, day) => Boolean(store.get(keyFor(kind, id, day))),
    };
  }

  function summarize(entries, events, today, dailyGoal = goal) {
    const learned = new Map();
    const reviewed = new Map();
    let spelling = 0;
    let sentences = 0;
    let attempts = 0;
    let correct = 0;
    let sentenceAttempts = 0;
    let sentenceCorrect = 0;
    let totalSeconds = 0;
    let practice = 0;
    let reviews = 0;
    let points = 0;
    const days = new Map();
    const attemptedExercises = new Set();
    const dayStats = (day) => {
      if (!days.has(day)) days.set(day, { day, learned: 0, reviews: 0, attempts: 0, correct: 0, seconds: 0, sentences: 0, practice: 0 });
      return days.get(day);
    };
    const ordered = [...events].sort((left, right) => left.day.localeCompare(right.day));
    for (const { kind, id, day, correct: right, seconds = 0 } of ordered) {
      if (kind === 'assignment') continue;
      const stats = dayStats(day);
      stats.seconds += seconds;
      totalSeconds += seconds;
      if (kind === 'learn') learned.set(id, day);
      if (kind === 'learn') {
        stats.learned += 1;
        points += 5;
      }
      if (kind === 'review') {
        const stage = reviewed.get(id)?.stage ?? 0;
        reviewed.set(id, { last: day, stage: Math.max(0, stage + (right === false ? -1 : 1)), retry: right === false });
        stats.reviews += 1;
        reviews += 1;
        if (right !== false) points += 3;
      }
      if (kind === 'spelling') spelling += 1;
      if (kind === 'sentence') {
        sentences += 1;
        stats.sentences += 1;
      }
      if (kind === 'spelling' || kind === 'sentence' || kind.startsWith('practice-')) {
        practice += 1;
        points += 2;
      }
      const exercise = kind.replace(/^attempt-/, '');
      if (exercise === 'spelling' || exercise === 'sentence' || exercise.startsWith('practice-')) {
        const key = `${day}:${exercise}:${id}`;
        if (!attemptedExercises.has(key)) {
          attemptedExercises.add(key);
          stats.practice += 1;
        }
      }
      if (kind.startsWith('attempt-')) {
        attempts += 1;
        stats.attempts += 1;
        if (right) correct += 1;
        if (right) stats.correct += 1;
        if (kind === 'attempt-sentence') {
          sentenceAttempts += 1;
          if (right) sentenceCorrect += 1;
        }
      }
    }
    const known = entries.filter((entry) => learned.has(entry.id));
    const todayCount = known.filter((entry) => learned.get(entry.id) === today).length;
    const next = todayCount >= dailyGoal ? null : entries.find((entry) => !learned.has(entry.id)) ?? null;
    const scheduled = known.flatMap((entry) => {
      const history = reviewed.get(entry.id);
      const stage = Math.min(history?.stage ?? 0, intervals.length);
      if (stage === intervals.length && !history?.retry) return [];
      const gap = history?.retry ? 1 : intervals[stage];
      return [{ entry, day: addDays(history?.last || learned.get(entry.id), gap), stage }];
    });
    const due = scheduled.filter((item) => item.day <= today).map((item) => item.entry);
    const checkIns = days.size;
    let bestStreak = 0;
    let biggestDay = 0;
    let previousDay = '';
    let consecutive = 0;
    for (const item of [...days.values()].sort((left, right) => left.day.localeCompare(right.day))) {
      consecutive = previousDay && addDays(previousDay, 1) === item.day ? consecutive + 1 : 1;
      bestStreak = Math.max(bestStreak, consecutive);
      biggestDay = Math.max(biggestDay, item.learned);
      previousDay = item.day;
    }
    let streak = 0;
    let day = days.has(today) ? today : addDays(today, -1);
    while (days.has(day)) {
      streak += 1;
      day = addDays(day, -1);
    }
    const recent = Array.from({ length: 7 }, (_, index) => dayStats(addDays(today, index - 6)));
    return { known, todayCount, next, due, scheduled, dailyGoal, spelling, sentences, attempts, correct,
      sentenceAttempts, sentenceCorrect, totalSeconds, practice, reviews, points,
      checkIns, streak, bestStreak, biggestDay, recent, totalWords: entries.length };
  }

  const normalize = (value) => value.trim().toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ');
  const eventKey = ({ kind, id, day, task }) => kind + ':' + id + (kind === 'assignment' ? ':' + task : kind === 'learn' ? '' : ':' + day);
  const selectionKey = (classCode) => 'echoly:catalog-selection:' + encodeURIComponent(classCode);
  function readSelection(store, classCode) {
    try {
      const value = JSON.parse(store.get(selectionKey(classCode)));
      if (value && Array.isArray(value.ids) && Array.isArray(value.done)) return value;
    } catch {}
    return { ids: [], done: [] };
  }
  function dailyPlan(score) {
    const today = score.recent.at(-1);
    const remaining = Math.max(0, Math.min(score.dailyGoal - score.todayCount, score.totalWords - score.known.length));
    const active = Boolean(today.learned || today.reviews || today.practice);
    return { remaining, status: !active ? 'inactive' : remaining || score.due.length ? 'active' : 'complete' };
  }

  return { dateKey, addDays, eventKey, goal, intervals, quizModes, normalize, open, storageFor, summarize, dailyPlan,
    readSelection, saveSelection: (store, classCode, selection) => store.set(selectionKey(classCode), JSON.stringify(selection)) };
})();
