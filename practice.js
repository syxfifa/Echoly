'use strict';

globalThis.EcholyQuiz = (() => {
  function shuffle(list) {
    const items = [...list];
    for (let index = items.length - 1; index > 0; index -= 1) {
      const other = Math.floor(Math.random() * (index + 1));
      [items[index], items[other]] = [items[other], items[index]];
    }
    return items;
  }

  function choices(entry, entries, field) {
    const keyField = field === 'illustration' && !entry.illustration ? 'chinese' : field;
    const result = [entry];
    const used = new Set([entry[keyField]]);
    for (const candidate of shuffle(entries)) {
      if (!candidate[keyField] || used.has(candidate[keyField])) continue;
      used.add(candidate[keyField]);
      result.push(candidate);
      if (result.length === 4) break;
    }
    return shuffle(result);
  }

  function blanks(text) {
    let count = 0;
    let missing = '';
    const clue = text.replace(/[a-z]/gi, (letter) => {
      if (count++ % 2) return letter;
      missing += letter;
      return '_';
    });
    return { clue, missing };
  }

  function render(host, options) {
    const { mode, entry, entries, units, node, button, actions, speechControls, check } = options;
    const progress = node('p', '', 'muted study-status');
    progress.setAttribute('role', 'status');
    const reply = (correct) => {
      check(correct);
      if (correct) for (const control of exercise.querySelectorAll('button,input')) control.disabled = true;
    };
    const exercise = node('div', '', 'quiz-body');
    host.append(exercise, progress);

    function picture(item, describe) {
      const wrapper = node('div', '', 'quiz-picture');
      const hideCaption = Boolean(item.illustration);
      const label = node('span', describe || (hideCaption ? '教材配图' : item.chinese));
      if (item.illustration) {
        const image = node('img');
        image.alt = describe || '教材配图';
        image.loading = 'lazy';
        image.addEventListener('error', () => {
          image.remove();
          label.textContent = item.chinese;
          label.classList.remove('quiz-a11y');
        }, { once: true });
        image.src = item.illustration;
        wrapper.append(image);
        label.className = 'quiz-a11y';
      } else {
        label.textContent = item.chinese;
      }
      wrapper.append(label);
      return wrapper;
    }

    if (mode === 'fill' || mode === 'listenFill') {
      const { clue, missing } = blanks(entry.english);
      exercise.append(node('p', mode === 'fill' ? entry.chinese : '听发音，补上缺少的字母。'));
      if (mode === 'listenFill') exercise.append(...speechControls(entry.english));
      const mask = node('p', clue, 'study-answer quiz-mask');
      mask.lang = 'en';
      const form = node('form', null, 'study-form');
      const label = node('label', '填入缺少的字母，也可以填写完整答案', 'study-field');
      const input = node('input');
      input.required = true;
      input.autocomplete = 'off';
      input.autocapitalize = 'off';
      input.spellcheck = false;
      const submit = node('button', '检查答案', 'primary');
      submit.type = 'submit';
      label.append(input);
      form.append(label, actions(submit));
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const answer = EcholyProgress.normalize(input.value);
        reply(answer === EcholyProgress.normalize(entry.english) || answer.replace(/\s+/g, '') === missing.toLowerCase());
      });
      exercise.append(mask, form);
      return;
    }

    if (mode === 'match' || mode === 'memory') {
      const pool = [entry];
      for (const item of shuffle(entries)) {
        if (pool.some((word) => word.english === item.english || word.chinese === item.chinese)) continue;
        pool.push(item);
        if (pool.length === 3) break;
      }
      const memory = mode === 'memory';
      const sides = ['chinese', 'english'];
      const columns = sides.map((side) => shuffle(pool).map((word, row) => ({ word, side, row })));
      const deck = memory ? shuffle(columns.flat()) : columns.flat();
      const board = node('div', '', `quiz-board ${memory ? 'quiz-memory' : 'quiz-connect'}`);
      board.style.setProperty('--quiz-pairs', pool.length);
      const svgNamespace = 'http://www.w3.org/2000/svg';
      const lines = memory ? null : document.createElementNS(svgNamespace, 'svg');
      if (lines) {
        lines.setAttribute('viewBox', `0 0 100 ${pool.length * 100}`);
        lines.setAttribute('preserveAspectRatio', 'none');
        lines.setAttribute('aria-hidden', 'true');
        board.append(lines);
      }
      function connect(a, b, correct) {
        if (!lines) return;
        const [left, right] = a.side === 'chinese' ? [a, b] : [b, a];
        const path = document.createElementNS(svgNamespace, 'path');
        const y1 = 50 + left.row * 100;
        const y2 = 50 + right.row * 100;
        path.setAttribute('d', `M 0 ${y1} C 45 ${y1}, 55 ${y2}, 100 ${y2}`);
        path.setAttribute('vector-effect', 'non-scaling-stroke');
        path.setAttribute('class', correct ? 'quiz-line-correct' : 'quiz-line-wrong');
        lines.append(path);
        return path;
      }
      let first;
      let locked = false;
      let matched = 0;
      progress.textContent = `已配对 0 / ${pool.length}`;
      exercise.append(node('p', memory ? '翻开两张卡，找到互相对应的英文和中文。' : '从两列各选一项，连起对应的中文和英文。'));
      if (!memory) {
        const headings = node('div', '', 'quiz-connect-headings');
        headings.append(node('span', '中文'), node('span', '英文'));
        exercise.append(headings);
      }
      exercise.append(board);
      deck.forEach((card, index) => {
        const label = card.word[card.side];
        const concealed = '第 ' + (index + 1) + ' 张';
        const control = button(memory ? concealed : label, () => {
          if (locked) return;
          if (!memory && first?.card.side === card.side) {
            const same = first.control === control;
            first.control.setAttribute('aria-pressed', 'false');
            first = null;
            if (same) return;
          }
          if (first?.control === control) return;
          control.textContent = label;
          control.setAttribute('aria-pressed', 'true');
          if (!first) {
            first = { card, control, concealed };
            return;
          }
          const previous = first;
          first = null;
          const correct = previous.card.word.id === card.word.id && previous.card.side !== card.side;
          const line = connect(previous.card, card, correct);
          if (correct) {
            previous.control.disabled = true;
            control.disabled = true;
            matched += 1;
            progress.textContent = `已配对 ${matched} / ${pool.length}`;
            if (matched === pool.length) reply(true);
            else board.querySelector('button:not(:disabled)')?.focus();
            return;
          }
          check(false, true);
          locked = true;
          setTimeout(() => {
            line?.remove();
            for (const [item, hiddenLabel] of [[previous.control, previous.concealed], [control, concealed]]) {
              item.setAttribute('aria-pressed', 'false');
              if (memory) item.textContent = hiddenLabel;
            }
            locked = false;
          }, 650);
        });
        control.setAttribute('aria-pressed', 'false');
        if (!memory) {
          control.lang = card.side === 'english' ? 'en' : 'zh-CN';
          control.style.gridColumn = card.side === 'chinese' ? '1' : '3';
          control.style.gridRow = card.row + 1;
        }
        board.append(control);
      });
      return;
    }

    const sound = mode === 'listenWord' || mode === 'listenImage';
    const images = mode === 'wordImage' || mode === 'listenImage';
    const prompt = {
      wordMeaning: '选出对应的中文', listenWord: '听发音，选出英文',
      listenImage: '听发音，选出配图', wordImage: '选出对应的配图',
      imageWord: '看图选出英文', meaningWord: '选出对应的英文',
      classify: '选出词汇所属的主题',
    };
    exercise.append(node('p', prompt[mode]));
    if (sound) exercise.append(...speechControls(entry.english));
    else if (mode === 'imageWord') exercise.append(picture(entry, ''));
    else exercise.append(node('p', mode === 'meaningWord' ? entry.chinese : entry.english, 'study-answer'));
    const board = node('div', '', 'quiz-board');
    if (mode === 'classify') {
      for (const unit of units) board.append(button(unit.titleZh, () => reply(unit.id === entry.unit)));
    } else {
      const field = mode === 'wordMeaning' ? 'chinese' : images ? 'illustration' : 'english';
      for (const item of choices(entry, entries, field)) {
        const option = button(images ? '' : item[field], () => reply(item.id === entry.id));
        if (images) {
          option.classList.add('quiz-image-choice');
          option.append(picture(item, item.chinese));
        }
        board.append(option);
      }
    }
    exercise.append(board);
  }

  return { choices, blanks, render };
})();
