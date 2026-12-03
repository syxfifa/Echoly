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
    const result = [entry];
    const used = new Set([entry[field]]);
    for (const candidate of shuffle(entries)) {
      if (!candidate[field] || used.has(candidate[field])) continue;
      used.add(candidate[field]);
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
      const label = node('span', describe);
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
      } else label.textContent = item.chinese;
      if (describe) label.className = 'quiz-a11y';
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
      const deck = shuffle(pool.flatMap((word) => [{ word, side: 'english' }, { word, side: 'chinese' }]));
      const board = node('div', '', 'quiz-board');
      let first;
      let locked = false;
      let matched = 0;
      progress.textContent = `已配对 0 / ${pool.length}`;
      exercise.append(node('p', memory ? '翻开两张卡，找到互相对应的英文和中文。' : '依次选择对应的英文和中文。'), board);
      deck.forEach((card, index) => {
        const label = card.word[card.side];
        const concealed = '第 ' + (index + 1) + ' 张';
        const control = button(memory ? concealed : label, () => {
          if (locked || first?.control === control) return;
          control.textContent = label;
          control.setAttribute('aria-pressed', 'true');
          if (!first) {
            first = { card, control, concealed };
            return;
          }
          const previous = first;
          first = null;
          if (previous.card.word.id === card.word.id && previous.card.side !== card.side) {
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
            for (const [item, hiddenLabel] of [[previous.control, previous.concealed], [control, concealed]]) {
              item.setAttribute('aria-pressed', 'false');
              if (memory) item.textContent = hiddenLabel;
            }
            locked = false;
          }, 650);
        });
        control.setAttribute('aria-pressed', 'false');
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
