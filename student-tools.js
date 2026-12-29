'use strict';

globalThis.makeEcholyStudentTools = function makeEcholyStudentTools({ node, button, actions, status, page, panel }) {
  const pct = (stats) => stats.attempts ? Math.round(stats.correct / stats.attempts * 100) + '%' : '—';
  const minutes = (seconds) => seconds > 0 && seconds < 60 ? '<1 分钟' : Math.round(seconds / 60) + ' 分钟';

  function statsList(items) {
    const list = node('dl', '', 'report-metrics');
    for (const [label, value] of items) {
      const stat = node('div');
      stat.append(node('dt', label), node('dd', String(value)));
      list.append(stat);
    }
    return list;
  }

  function table(labels, rows) {
    const element = node('table', '', 'report-table');
    const heading = element.createTHead().insertRow();
    for (const label of labels) {
      const th = node('th', label);
      th.scope = 'col';
      heading.append(th);
    }
    const body = element.createTBody();
    for (const row of rows) {
      const tr = body.insertRow();
      for (const item of row) tr.insertCell().textContent = item;
    }
    return element;
  }

  function plan(score, record, today, refresh, saved = false) {
    const form = node('form', '', 'study-form');
    const goalLabel = node('label', '每天学习的新词数（1–20 词）', 'study-field');
    const input = node('input');
    input.type = 'number';
    input.min = '1';
    input.max = '20';
    input.required = true;
    input.value = score.dailyGoal;
    goalLabel.append(input);
    const estimate = node('p', '', 'muted study-hint');
    function updateEstimate() {
      const count = Math.max(1, Math.min(20, Number(input.value) || score.dailyGoal));
      estimate.textContent = `范围 1–20 词，预计每天学习约 ${Math.max(2, Math.round(count * 1.5))}–${Math.max(4, count * 2)} 分钟。`;
    }
    updateEstimate();
    input.addEventListener('input', updateEstimate);
    const reminder = node('label', '', 'study-check');
    const enabled = node('input');
    enabled.type = 'checkbox';
    enabled.checked = record.reminder();
    reminder.append(enabled, node('span', '打开今日学习时提醒我复习'));
    const submit = node('button', '保存计划', 'primary');
    submit.type = 'submit';
    const feedback = status();
    if (saved) feedback.textContent = `学习计划已更新：每天 ${score.dailyGoal} 个新词。`;
    form.append(goalLabel, estimate, reminder, actions(submit), feedback);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      record.setGoal(Number(input.value));
      record.setReminder(enabled.checked);
      refresh();
    });
    const future = Array.from({ length: 7 }, (_, index) => {
      const day = EcholyProgress.addDays(today, index);
      return [index ? day.slice(5) : '今天', index ? score.scheduled.filter((item) => item.day === day).length : score.due.length];
    });
    return [
      page('学习计划', '按掌握情况安排复习，答错会提前再次复习。'),
      panel(form, node('h2', '未来 7 天复习安排'), table(['日期', '待复习词数'], future),
        node('p', '依次复习的间隔为 ' + EcholyProgress.intervals.join('、') + ' 天。', 'muted study-hint')),
    ];
  }

  function report(score, todayOnly, profile, words, pronounce, bookTitle = '四年级英语上册') {
    const current = score.recent.at(-1);
    const newGoal = Math.min(score.dailyGoal, score.totalWords - score.known.length + current.learned);
    const reviewGoal = current.reviews + score.due.length;
    const learnedEnough = newGoal > 0 && current.learned >= newGoal;
    const reviewedEnough = reviewGoal > 0 && current.reviews >= reviewGoal;
    const hasActivity = current.learned || current.reviews || current.practice;
    const allGoalsMet = (learnedEnough || (newGoal === 0 && reviewedEnough)) && !score.due.length;
    const stars = allGoalsMet ? 3 : learnedEnough || reviewedEnough ? 2 : hasActivity ? 1 : 0;
    const titles = ['待启程', '开始练习', '完成一项计划', '今日计划达成'];
    const feedback = [
      newGoal ? '今天还没有学习记录，可以先学一个新词。' : '今天还没有学习记录，可以先做一组练习。',
      newGoal || reviewGoal ? '今天已经留下学习记录。接着完成一项新学或复习计划。' : '今天已经留下学习记录，可以继续巩固本册内容。',
      score.due.length ? '已完成新词目标。复习完今天剩余的词，就能获得第三颗星。'
        : newGoal ? '今天的复习已完成。达到新词目标，就能获得第三颗星。' : '今天的复习已完成。',
      newGoal === 0 ? '本册新词已学完，今天的复习也已完成。'
        : reviewGoal ? '今天的新学与复习都已完成。' : '今天的新词目标已完成，暂时没有待复习的词。',
    ];
    const values = todayOnly ? [
      ['新学进度', newGoal ? `${current.learned} / ${newGoal} 词` : '本册已学完'],
      ['复习进度', reviewGoal ? `${current.reviews} / ${reviewGoal} 词` : '今日无任务'],
      ['练习题数', current.practice + ' 题'], ['首答正确率', pct(current)],
      ['学习时长', minutes(current.seconds)], ['连词成句', current.sentences + ' 句'],
      ['累计打卡', score.checkIns + ' 天'],
    ] : [
      ['累计已学', score.known.length + ' 词'], ['练习正确率', pct(score)],
      ['累计学习', minutes(score.totalSeconds)], ['累计复习', score.reviews + ' 次'],
      ['累计打卡', score.checkIns + ' 天'], ['获得积分', score.points + ' 分'],
    ];
    const title = todayOnly ? '今日成长报告' : '学习报告';
    const content = panel(...(todayOnly ? [node('h2', '今天的学习数据')] : []),
      statsList(values), node('h2', '最近 7 天趋势'),
      table(['日期', '新学', '复习', '首答正确率'], score.recent.map((item) => [
        item.day.slice(5), item.learned, item.reviews, pct(item),
      ])));
    if (todayOnly) {
      const bank = node('div', '', 'study-actions');
      const readStatus = status();
      for (const word of words) bank.append(button(word.english, () => pronounce(word.english, readStatus)));
      content.append(node('h2', '今天学过的词'), words.length ? bank : node('p', '完成新词跟读后，会在这里显示。', 'muted'), readStatus);
      const share = status();
      const message = [profile + ' · Echoly 今日成长报告 · ' + current.day,
        `今日星级 ${stars} / 3 · ${titles[stars]}`, ...values.map(([label, value]) => label + ' ' + value)].join('\n');
      const copy = button('复制报告', async () => {
        try {
          await navigator.clipboard.writeText(message);
          share.textContent = '报告已复制。';
        } catch {
          share.textContent = message;
          share.classList.add('report-share');
        }
      });
      const download = button('下载报告', () => {
        const url = URL.createObjectURL(new Blob([message], { type: 'text/plain;charset=utf-8' }));
        const link = node('a');
        link.href = url;
        link.download = 'Echoly-' + current.day + '.txt';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      });
      const printBtn = button('打印 / 存为 PDF', () => window.print());
      content.append(actions(copy, download, printBtn), share);
    } else {
      const mastered = score.known.length - score.scheduled.length;
      const week = score.recent.reduce((acc, day) => ({
        learned: acc.learned + day.learned,
        reviews: acc.reviews + day.reviews,
        practice: acc.practice + day.practice,
        attempts: acc.attempts + day.attempts,
        correct: acc.correct + day.correct,
        seconds: acc.seconds + day.seconds,
      }), { learned: 0, reviews: 0, practice: 0, attempts: 0, correct: 0, seconds: 0 });
      const weeklyValues = [
        ['本周新学', week.learned + ' 词'],
        ['本周复习', week.reviews + ' 次'],
        ['本周练习', week.practice + ' 题'],
        ['本周正确率', pct(week)],
        ['本周学习', minutes(week.seconds)],
      ];
      const weeklyShare = status();
      const weeklyText = [
        `${profile} · Echoly 本周学习周报（${score.recent[0].day} 至 ${current.day}）`,
        ...weeklyValues.map(([label, value]) => `${label} ${value}`),
        `累计已学 ${score.known.length} / ${score.totalWords} 词 · 累计打卡 ${score.checkIns} 天 · 积分 ${score.points} 分`,
      ].join('\n');
      const copyWeekly = button('复制周报', async () => {
        try {
          await navigator.clipboard.writeText(weeklyText);
          weeklyShare.textContent = '周报已复制。';
        } catch {
          weeklyShare.textContent = weeklyText;
          weeklyShare.classList.add('report-share');
        }
      });
      const printReport = button('打印 / 存为 PDF', () => window.print());
      content.append(
        node('h2', '本周学习总结（近 7 天）'),
        statsList(weeklyValues),
        node('h2', '单词掌握度'),
        statsList([
          ['已掌握', mastered + ' 词'], ['复习中', score.scheduled.length + ' 词'],
          ['未开始', score.totalWords - score.known.length + ' 词'],
        ]),
        actions(copyWeekly, printReport),
        weeklyShare,
      );
    }
    const heading = page(title, todayOnly ? current.day : bookTitle);
    if (!todayOnly) return [heading, content];
    const rating = node('p', '', 'report-rating');
    for (let i = 0; i < 3; i += 1) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(svg.namespaceURI, 'path');
      path.setAttribute('d', 'm12 2.5 2.9 6.2 6.8.9-5 4.7 1.2 6.8-5.9-3.3-5.9 3.3 1.2-6.8-5-4.7 6.8-.9z');
      path.setAttribute('fill', i < stars ? 'currentColor' : 'none');
      svg.append(path);
      rating.append(svg);
    }
    rating.append(node('span', `${stars} / 3 星`));
    const summary = panel(node('p', profile + ' · 今日星级', 'muted'), rating,
      node('h2', titles[stars]), node('p', feedback[stars], 'report-feedback'));
    summary.classList.add('report-summary');
    return [heading, summary, content];
  }

  function rewards(score) {
    const badges = [
      ['初次开口', '完成第一次新词跟读', score.known.length >= 1],
      ['高效学习', '在一天内学习至少 3 个新词', score.biggestDay >= 3],
      ['温故知新', '累计复习 10 次', score.reviews >= 10],
      ['拼写达人', '完成 10 道拼写题', score.spelling >= 10],
      ['句子巧手', '完成 10 道连词成句', score.sentences >= 10],
      ['坚持一周', '连续学习 7 天', score.bestStreak >= 7],
    ];
    const list = node('ul', '', 'study-badges');
    for (const [name, condition, earned] of badges) {
      const badge = node('li');
      const label = node('div');
      label.append(node('strong', name), node('p', condition, 'muted study-hint'));
      badge.append(label, node('span', earned ? '已获得' : '未获得', earned ? 'badge-earned' : 'muted'));
      list.append(badge);
    }
    return [page('积分与勋章', score.points >= 150 ? '当前称号 · 词汇达人' : score.points >= 40 ? '当前称号 · 跟读能手' : '当前称号 · 词汇新手'),
      panel(statsList([['累计积分', score.points + ' 分'], ['连续打卡', score.streak + ' 天'], ['累计打卡', score.checkIns + ' 天']]),
        node('h2', '勋章'), list)];
  }

  return { plan, report, rewards };
};
