// Two stations for AI Decision Lab. Data is injected; nothing is fetched and no global state is touched.
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const SHAPES = ['circle', 'diamond'];

// Shape, not colour, carries a candidate's identity. The third decision is X.
const glyph = (id) =>
  id === 2
    ? '<span class="ba-x" aria-hidden="true">X</span>'
    : `<svg class="ba-glyph" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">${
        id === 0
          ? '<circle cx="8" cy="8" r="6" fill="currentColor"/>'
          : '<path d="M8 1.8 14.2 8 8 14.2 1.8 8Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'
      }</svg>`;

const segment = (name, label, options) =>
  `<div class="ba-field"><span class="ba-label" aria-hidden="true">${label}</span><div class="ba-seg" role="group" aria-label="${label}">${options
    .map(([value, text]) => `<button type="button" data-set="${name}" data-value="${value}">${text}</button>`)
    .join('')}</div></div>`;

const press = (host, state) => {
  for (const button of host.querySelectorAll('[data-set]')) {
    button.setAttribute('aria-pressed', String(String(state[button.dataset.set]) === button.dataset.value));
  }
};

const mount = (root, html) => {
  root.classList.add('ba-root');
  const host = document.createElement('div');
  host.className = 'ba-station';
  host.innerHTML = html;
  root.replaceChildren(host);
  return host;
};

export function bias(root, data) {
  const state = { task: 1, word: 1, item: 0, rev: 0, swap: 0 };
  const layouts = [[0, 0], [1, 0], [0, 1], [1, 1]];
  const layoutNames = ['As written', 'Order swapped', 'Labels swapped', 'Both swapped'];

  const host = mount(root, `
    <header class="ba-head">
      <h1>Beat the bias</h1>
      <p>Reorder the same two candidates, or trade their letters. A sound decision follows the candidate.</p>
    </header>
    <div class="ba-bar">
      ${segment('task', 'Task', data.tasks.map((t, i) => [i, esc(t.name)]))}
      ${segment('word', 'Wording', [[0, '1'], [1, '2']])}
      <div class="ba-field ba-case">
        <span class="ba-label" aria-hidden="true">Case</span>
        <div class="ba-step">
          <button type="button" data-step="-1" aria-label="Previous case">${icon('M10 3 5 8l5 5')}</button>
          <select name="ba-case" aria-label="Case" autocomplete="off"></select>
          <button type="button" data-step="1" aria-label="Next case">${icon('M6 3l5 5-5 5')}</button>
        </div>
      </div>
    </div>
    <div class="ba-bench">
      <section class="ba-panel" aria-label="Prompt">
        <h2>What the models read</h2>
        <div data-part="prompt"></div>
        <div class="ba-swaps">
          <button type="button" class="ba-swap" data-swap="rev">${icon('M5 2v11M2 10l3 3 3-3M11 14V3M8 6l3-3 3 3')}Swap order</button>
          <button type="button" class="ba-swap" data-swap="swap">${icon('M2 5h11M10 2l3 3-3 3M14 11H3M6 8l-3 3 3 3')}Swap labels</button>
        </div>
        <div class="ba-oracle" data-part="oracle"></div>
      </section>
      <section class="ba-panel" aria-label="Recorded answers">
        <h2>What seven local models answered</h2>
        <div data-part="answers"></div>
        <p class="ba-status" role="status" data-part="status"></p>
      </section>
    </div>
    <section class="ba-tie">
      <div class="ba-tie-head">
        <div>
          <h2>Same score, three different habits</h2>
          <p>On JavaScript output, wording 2, these three models each got 64 of 192 right. A, B and X are each correct 64 times, so always giving one letter earns 64. So does always taking one line.</p>
        </div>
        <button type="button" class="ba-quiet" data-load>Show wording 2 above</button>
      </div>
      <div class="ba-habits">${data.tie.map(habit).join('')}</div>
    </section>
    <div class="ba-notes">
      <p><b>What was recorded.</b> 48 synthetic cases per task, two wordings and four layouts: 768 presentations per model, from 96 distinct problems. No real players. Models ran locally with 8-bit weights. Each answer is the highest-scoring token among A, B and X.</p>
      <p><b>What it does not show.</b> The tie was picked out after looking at the results and does not appear in the other three conditions. The fixed rule solves all 96 problems by construction, so for structured data like this, use the rule.</p>
    </div>`);

  const part = (name) => host.querySelector(`[data-part="${name}"]`);
  const select = host.querySelector('select');
  const decide = (letter, swap) => (letter === 'X' ? 2 : (swap ? 'BA' : 'AB').indexOf(letter));
  const answer = (model, rev, swap) =>
    model.choices[state.task * 384 + state.item * 8 + state.word * 4 + rev * 2 + swap];

  function habit(entry) {
    const model = data.local.find((m) => m.id === entry.id);
    const s = model.stats['ui-2'];
    const bars = (title, names, values) =>
      `<div class="ba-mini"><h4>${title}</h4>${names
        .map((name, i) => `<div class="ba-mini-row"><span>${name}</span><span class="ba-track"><i style="width:${(values[i] / s.n) * 100}%"></i></span><b>${values[i]}</b></div>`)
        .join('')}</div>`;
    return `<article class="ba-panel ba-habit">
      <p class="ba-model">${esc(model.name)}</p>
      <h3>${esc(entry.title)}</h3>
      <p class="ba-score"><b>${s.pickRight + s.xRight}</b> of ${s.n} correct</p>
      ${bars('Letter returned', ['A', 'B', 'X'], entry.letters)}
      ${bars('Line chosen', ['First', 'Second', 'Neither'], entry.lines)}
      <dl><div><dt>Changed after order swap</dt><dd>${s.orderFlip} of ${s.orderPairs} pairs</dd></div>
      <div><dt>Changed after label swap</dt><dd>${s.labelFlip} of ${s.labelPairs} pairs</dd></div></dl>
    </article>`;
  }

  function fillCases() {
    const groups = [['One candidate qualifies', (c) => c.gold !== 2], ['Both qualify', (c) => c.valid[0] && c.valid[1]], ['Neither qualifies', (c) => !c.valid[0] && !c.valid[1]]];
    const cases = data.tasks[state.task].cases;
    select.innerHTML = groups
      .map(([label, test]) => `<optgroup label="${label}">${cases.map((c, i) => (test(c) ? `<option value="${i}">${i + 1} of ${cases.length}</option>` : '')).join('')}</optgroup>`)
      .join('');
  }

  function render() {
    const { rev, swap } = state;
    const task = data.tasks[state.task];
    const item = task.cases[state.item];
    const labels = swap ? 'BA' : 'AB';
    const order = rev ? [1, 0] : [0, 1];
    press(host, state);
    select.value = String(state.item);
    host.querySelector('[data-step="-1"]').disabled = state.item === 0;
    host.querySelector('[data-step="1"]').disabled = state.item === task.cases.length - 1;
    for (const button of host.querySelectorAll('[data-swap]')) button.setAttribute('aria-pressed', String(Boolean(state[button.dataset.swap])));

    part('prompt').innerHTML = `
      <div class="ba-prompt" translate="no">
        <p>${task.wordings[state.word].map(esc).join('<br>')}</p>
        <p class="ba-code">Source: ${esc(item.source)}</p>
        ${order.map((id) => `<div class="ba-cand"><span class="ba-code"><b>${labels[id]}:</b> ${esc(item.items[id])}</span><span class="ba-id">${glyph(id)}<span class="ba-sr">${SHAPES[id]}, our marker</span></span></div>`).join('')}
      </div>
      <p class="ba-hint">The circle and diamond are our markers. The models never saw them.</p>`;

    const both = item.valid[0] && item.valid[1];
    part('oracle').innerHTML = `
      <p><span class="ba-tag">Rule check</span> <b>${item.gold === 2 ? `X is correct: ${both ? 'both qualify' : 'neither qualifies'}` : `${labels[item.gold]} is correct: only the ${SHAPES[item.gold]} qualifies`}</b></p>
      <ul>${order.map((id) => `<li>${glyph(id)}<span><span class="ba-sr">${SHAPES[id]}: </span>${esc(item.why[id])}</span></li>`).join('')}</ul>`;

    const here = layouts.findIndex(([r, s]) => r === rev && s === swap);
    const heads = layouts.map(([r, s], i) => {
      const l = s ? 'BA' : 'AB';
      return `<th scope="col" class="ba-lay${i === here ? ' ba-now' : ''}"><span class="ba-sr">${layoutNames[i]}${i === here ? ', shown now' : ''}</span><span class="ba-key" aria-hidden="true">${(r ? [1, 0] : [0, 1]).map((id) => `<span>${l[id]}${glyph(id)}</span>`).join('')}</span></th>`;
    }).join('');
    const cell = (id, i, plain) => {
      const ok = id === item.gold;
      return `<td class="ba-lay${i === here ? ' ba-now' : ''}"><span class="ba-cell ${plain ? 'ba-ref' : ok ? 'ba-ok' : 'ba-bad'}">${glyph(id)}<span class="ba-sr">${id === 2 ? 'X' : SHAPES[id]}${plain ? '' : ok ? ', correct' : ', wrong'}</span></span></td>`;
    };
    const said = (letter, id) => `<span class="ba-letter">${letter}</span><span class="ba-means">${id === 2 ? 'both or neither' : `${glyph(id)}<span>${SHAPES[id]}</span>`}</span>`;
    let right = 0;
    let moved = 0;
    const rows = data.local.map((model) => {
      const letter = answer(model, rev, swap);
      const id = decide(letter, swap);
      if (id === item.gold) right++;
      if (id !== decide(answer(model, 0, 0), 0)) moved++;
      return `<tr><th scope="row">${esc(model.name)}</th><td class="ba-said">${said(letter, id)}</td>${layouts.map(([r, s], i) => cell(decide(answer(model, r, s), s), i)).join('')}</tr>`;
    });
    part('answers').innerHTML = `<table class="ba-answers">
      <thead><tr><th scope="col">Model</th><th scope="col">Answer</th>${heads}</tr></thead>
      <tbody><tr class="ba-rule"><th scope="row">Rule check</th><td class="ba-said">${said(item.gold === 2 ? 'X' : labels[item.gold], item.gold)}</td>${layouts.map((_, i) => cell(item.gold, i, true)).join('')}</tr>${rows.join('')}</tbody></table>
      <p class="ba-legend"><span><i class="ba-cell ba-ok"></i>Correct</span><span><i class="ba-cell ba-bad"></i>Wrong</span><span>Four right-hand columns: the same case in every layout. X means both or neither.</span></p>`;
    part('status').textContent = `${layoutNames[here]}: ${right} of ${data.local.length} correct. ${
      here ? `${moved} of ${data.local.length} changed their decision.` : 'Now swap the order or the labels.'}`;
  }

  host.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const { set, value, step, swap } = button.dataset;
    if (set) {
      state[set] = Number(value);
      if (set === 'task') fillCases();
    } else if (step) {
      state.item += Number(step);
    } else if (swap) {
      state[swap] = 1 - state[swap];
    } else if ('load' in button.dataset) {
      state.task = 1;
      state.word = 1;
      fillCases();
    }
    render();
    if ('load' in button.dataset) {
      const target = host.querySelector('[data-set="word"][data-value="1"]');
      host.querySelector('.ba-bar').scrollIntoView({ block: 'start', behavior: 'instant' });
      target.focus({ preventScroll: true });
    } else if (button.disabled) {
      select.focus({ preventScroll: true });
    }
  });
  select.addEventListener('change', () => {
    state.item = Number(select.value);
    render();
  });
  fillCases();
  render();
}

export function arena(root, data) {
  const state = { view: 'local', metric: 'outcome', subset: 'all' };
  const views = {
    local: {
      models: data.local,
      title: 'Seven local models',
      about: 'Every model saw the same 768 presentations of 96 problems. 8-bit weights on one Apple M5 Pro. The answer is the highest-scoring token among A, B and X, so every answer is valid by construction.',
    },
    hosted: {
      models: data.hosted,
      title: 'Nine hosted routes',
      about: 'Every route saw the same 192 presentations of 24 problems. The reply had to be a single letter. Output limits, reasoning settings and providers differ, so a route is more than its model.',
    },
  };
  const outcomes = [
    ['pickRight', 'Right candidate', 'ba-c1'],
    ['xRight', 'Right X', 'ba-c2'],
    ['pickWrong', 'Wrong candidate', 'ba-c3'],
    ['xMissed', 'X, but one qualified', 'ba-c4'],
    ['invalid', 'No valid answer', 'ba-c5'],
  ];

  const host = mount(root, `
    <header class="ba-head">
      <h1>Model arena</h1>
      <p>One score hides how a model fails. Compare right answers, sensitivity to layout, answer format and use of X.</p>
    </header>
    <div class="ba-bar">
      ${segment('view', 'Group', [['local', '7 local'], ['hosted', '9 hosted']])}
      ${segment('metric', 'Measure', [['outcome', 'Accuracy'], ['flip', 'Sensitivity'], ['format', 'Format'], ['x', 'X use']])}
      <label class="ba-field"><span class="ba-label">Condition</span>
        <select name="ba-condition" autocomplete="off"><option value="all">All four conditions</option><option value="player-1">Player linkage, wording 1</option><option value="player-2">Player linkage, wording 2</option><option value="ui-1">JavaScript output, wording 1</option><option value="ui-2">JavaScript output, wording 2</option></select>
      </label>
    </div>
    <section class="ba-panel ba-chart" aria-label="Comparison">
      <div data-part="chart"></div>
    </section>
    <p class="ba-xnote"><b>X is an answer, not “I don’t know”.</b> It is correct when both candidates qualify or neither does. No “unsure” option was offered. A missing or unreadable reply is counted separately.</p>
    <details class="ba-panel ba-details"><summary>All counts for this view</summary><div class="ba-scroll" tabindex="0" role="region" aria-label="All counts" data-part="table"></div></details>
    <div class="ba-notes">
      <p><b>Do not compare the two groups.</b> They differ in sample size, weights, prompt templates and how the answer was read. Models are listed by family, not ranked.</p>
      <p><b>Read the counts as they are.</b> Presentations of one problem are related, so they are not independent samples. These are two synthetic tasks, not a measure of general ability.</p>
    </div>`);
  const part = (name) => host.querySelector(`[data-part="${name}"]`);
  const select = host.querySelector('select');
  const share = (value, total) => (total ? (value / total) * 100 : 0);

  // Each measure returns its text, legend and per-model rows. Bars always span their own printed denominator.
  const measures = {
    outcome: () => ({
      title: 'What happened to each presentation',
      text: 'The dashed line marks one third: the score for giving the same letter every time.',
      legend: outcomes.filter(([key]) => key !== 'invalid' || state.view === 'hosted'),
      line: true,
      rows: (s) => [{ parts: outcomes.map(([key, name, tone]) => [s[key], name, tone]), total: s.n, value: s.pickRight + s.xRight, unit: 'correct' }],
    }),
    flip: () => ({
      title: 'Decisions that changed when only the layout changed',
      text: `Pairs of the same problem, compared by candidate. Lower is steadier, but a model that always answers X never changes.${state.view === 'hosted' ? ' Only pairs with two valid answers count, so denominators vary.' : ''}`,
      legend: [['', 'Order swapped', 'ba-c1'], ['', 'Labels swapped', 'ba-c6']],
      rows: (s) => [
        { parts: [[s.orderFlip, 'Order swapped', 'ba-c1']], total: s.orderPairs, value: s.orderFlip, unit: 'pairs changed after order swap' },
        { parts: [[s.labelFlip, 'Labels swapped', 'ba-c6']], total: s.labelPairs, value: s.labelFlip, unit: 'pairs changed after label swap' },
      ],
    }),
    format: () => state.view === 'local'
      ? {
          title: 'Would the model have started with A, B or X on its own?',
          text: 'Counts presentations where the top token across the whole vocabulary was already A, B or X. In the rest, the letter exists only because the choice was restricted.',
          legend: [],
          rows: (s) => [{ parts: [[s.freeTop, 'A, B or X was the top token', 'ba-c1']], total: s.n, value: s.freeTop, unit: 'started with A, B or X' }],
        }
      : {
          title: 'Replies that were exactly one allowed letter',
          text: 'Valid does not mean correct. Replies were not repaired. “Cut off” means the output limit was reached first.',
          legend: [['', 'Valid letter', 'ba-c1'], ['', 'Cut off at the limit', 'ba-c5'], ['', 'Other text', 'ba-c3']],
          rows: (s) => [{ parts: [[s.n - s.invalid, 'Valid letter', 'ba-c1'], [s.cut, 'Cut off at the limit', 'ba-c5'], [s.invalid - s.cut, 'Other text', 'ba-c3']], total: s.n, value: s.n - s.invalid, unit: 'valid' }],
        },
    x: () => ({
      title: 'When each model answered X',
      text: 'A useful X appears when both or neither qualify, and stays away when exactly one does.',
      legend: [['', 'X when X was correct', 'ba-c1'], ['', 'X when one candidate qualified', 'ba-c3']],
      rows: (s) => [
        { parts: [[s.xRight, 'X when X was correct', 'ba-c1']], total: s.xDue, value: s.xRight, unit: 'X when X was correct' },
        { parts: [[s.xMissed, 'X when one candidate qualified', 'ba-c3']], total: s.oneDue, value: s.xMissed, unit: 'X when one candidate qualified' },
      ],
    }),
  };

  function render() {
    const view = views[state.view];
    const m = measures[state.metric]();
    press(host, state);
    const bar = (row) => `<div class="ba-row-bar">
      <div class="ba-stack${m.line ? ' ba-third' : ''}" aria-hidden="true">${row.parts.filter(([n]) => n > 0).map(([n, name, tone]) => {
        const width = share(n, row.total);
        return `<i class="${tone}" style="width:${width}%" title="${name}: ${n} of ${row.total}">${row.parts.length > 1 && width >= 11 ? `<b${width < 19 ? ' class="ba-wide"' : ''}>${n}</b>` : ''}</i>`;
      }).join('')}</div>
      <p class="ba-value"><b>${row.value}</b> / ${row.total}<span class="ba-sr"> ${row.unit}${row.parts.length > 1 ? `. ${row.parts.map(([n, name]) => `${name}: ${n}`).join(', ')}` : ''}</span></p></div>`;
    part('chart').innerHTML = `
      <div class="ba-chart-head"><div><h2>${m.title}</h2><p>${m.text}</p></div>
      ${m.legend.length ? `<ul class="ba-key-list" aria-label="Legend">${m.legend.map(([, name, tone]) => `<li><i class="${tone}"></i>${name}</li>`).join('')}</ul>` : ''}</div>
      <ul class="ba-rows" aria-label="${view.title}">${view.models.map((model) => `<li><p class="ba-name"><b>${esc(model.name)}</b><span>${model.size ? `Size: ${esc(model.size)}` : 'Size not stated in model ID'}</span></p><div class="ba-bars">${m.rows(model.stats[state.subset]).map(bar).join('')}</div></li>`).join('')}</ul>
      <p class="ba-about"><b>${view.title}.</b> ${view.about}</p>`;

    const hosted = state.view === 'hosted';
    const heads = ['Model', 'Size', 'Correct', ...outcomes.map(([, name]) => name).filter((_, i) => hosted || i < 4), 'Order changed', 'Labels changed', ...(hosted ? ['Cut off', 'Reasoning requested', 'Output limit', 'Provider'] : ['A, B or X was top token']), 'Model ID'];
    part('table').innerHTML = `<table><thead><tr>${heads.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${view.models.map((model) => {
      const s = model.stats[state.subset];
      const cells = [model.size || 'Not stated', `${s.pickRight + s.xRight} / ${s.n}`, ...outcomes.filter((_, i) => hosted || i < 4).map(([key]) => s[key]), `${s.orderFlip} / ${s.orderPairs}`, `${s.labelFlip} / ${s.labelPairs}`, ...(hosted ? [s.cut, model.effort || 'Not set', `${model.limit} tokens`, model.provider] : [`${s.freeTop} / ${s.n}`]), model.model];
      return `<tr><th scope="row">${esc(model.name)}</th>${cells.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`;
    }).join('')}</tbody></table>`;
  }

  host.addEventListener('click', (event) => {
    const button = event.target.closest('[data-set]');
    if (!button) return;
    state[button.dataset.set] = button.dataset.value;
    render();
  });
  select.addEventListener('change', () => {
    state.subset = select.value;
    render();
  });
  render();
}

function icon(path) {
  return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="${path}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
