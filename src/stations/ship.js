// Would You Ship It? Cost simulator over recorded routing outcomes.
// ship(root, data) renders into an empty section. compare() is the pure cost model.
// Costs are held as whole hundredths so that ties are exact.

const POLICIES = [
  { id: 'initial', name: 'First answer', calls: 1, note: 'Act on the model’s A or B. 1 call.' },
  { id: 'eligibility', name: 'Eligibility check', calls: 1, note: 'Code blocks a provider that breaks a requirement. 1 call.' },
  { id: 'reverse', name: 'Order check', calls: 2, note: 'Act only if swapping the option order gives the same provider. 2 calls.' },
  { id: 'full', name: 'Four-way agreement', calls: 4, note: 'Act only if all 4 permutations agree. 4 calls.' },
];
const MANUAL = { id: 'manual', name: 'Manual review', calls: 0, note: 'A person decides every case. No model.' };
const RULES = { id: 'rules', name: 'Exact rules', calls: 0, note: 'Code compares the structured fields. No model. Reference only.' };

const PRESETS = [
  { name: 'Easy to undo', wrong: '1', review: '2', floor: '0' },
  { name: 'Balanced', wrong: '10', review: '5', floor: '0' },
  { name: 'Costly slip', wrong: '50', review: '5', floor: '0' },
  { name: 'High stakes', wrong: '500', review: '5', floor: '0' },
  { name: 'Coverage goal', wrong: '10', review: '5', floor: '70' },
];
const START = PRESETS[1];
const MAX_COST = 1000000;

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const money = (cents) => new Intl.NumberFormat('en-US', {
  minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2,
}).format(cents / 100);
const plural = (n, one, many = `${one}s`) => `${number.format(n)} ${n === 1 ? one : many}`;
const list = (names) => new Intl.ListFormat('en', { type: 'conjunction' }).format(names);

/** wrong and review are whole hundredths of a cost unit; floor is a whole percentage. */
export function compare(output, { wrong, review, floor }, total = 96) {
  const priced = (policy, counts) => {
    const automatic = total - counts.review;
    return {
      ...policy, counts, automatic,
      coverage: automatic / total * 100,
      cost: counts.wrong * wrong + counts.review * review,
      passes: automatic * 100 >= floor * total,
    };
  };
  const rows = POLICIES.map((p) => priced(p, output[p.id]));
  const manual = priced(MANUAL, { correct: 0, wrong: 0, review: total });
  const rules = priced(RULES, output.rules);
  // Equal cost: prefer fewer wrong choices, then fewer reviews, then fewer calls.
  const order = (a, b) => a.cost - b.cost || a.counts.wrong - b.counts.wrong
    || a.counts.review - b.counts.review || a.calls - b.calls;
  const passing = rows.filter((r) => r.passes).sort(order);
  const best = passing[0] || null;
  const ties = best ? passing.filter((r) => r !== best && r.cost === best.cost) : [];
  const verdict = !best ? 'none' : best.cost < manual.cost ? 'ship' : best.cost === manual.cost ? 'even' : 'manual';
  const unrestricted = [...rows].sort(order)[0];
  return { rows, manual, rules, best, ties, verdict, unrestricted, flips: flips([...passing, manual]) };
}

/** Lowest-cost option for each ratio of wrong cost to review cost, from 0 upwards. */
function flips(options) {
  const lines = [];
  for (const o of options) {
    const same = lines.find((l) => l.wrong === o.counts.wrong && l.review === o.counts.review);
    if (same) same.options.push(o);
    else lines.push({ wrong: o.counts.wrong, review: o.counts.review, options: [o] });
  }
  let line = [...lines].sort((a, b) => a.review - b.review || a.wrong - b.wrong)[0];
  let from = 0;
  const ranges = [];
  while (line) {
    const next = lines.filter((l) => l.wrong < line.wrong)
      .map((l) => ({ l, at: (l.review - line.review) / (line.wrong - l.wrong) }))
      .sort((a, b) => a.at - b.at || a.l.wrong - b.l.wrong)[0];
    const to = next ? next.at : Infinity;
    if (to > from || to === Infinity) ranges.push({ from, to, options: line.options });
    from = to;
    line = next && next.l;
  }
  return ranges;
}

function parseCost(text) {
  const s = text.trim();
  if (!s) return { error: 'Enter a number, 0 or more.' };
  if (/^[-−]/.test(s)) return { error: 'Use 0 or more. A cost can’t be negative.' };
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return { error: 'Use digits and up to 2 decimals, like 2.50.' };
  if (Number(s) > MAX_COST) return { error: 'Use 1,000,000 or less.' };
  return { value: Math.round(Number(s) * 100) };
}

function parseFloor(text) {
  const s = text.trim();
  if (!/^\d+$/.test(s) || Number(s) > 100) return { error: 'Use a whole number from 0 to 100.' };
  return { value: Number(s) };
}

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

// Explicit roles keep table semantics when the rows stack on narrow screens.
function table(label, kind, headers, rows) {
  return el('table', { class: `sh-table sh-table-${kind}`, role: 'table', 'aria-label': label },
    el('thead', { role: 'rowgroup' }, el('tr', { role: 'row' },
      headers.map((h) => el('th', { role: 'columnheader', scope: 'col' }, h)))),
    el('tbody', { role: 'rowgroup' }, rows.map(({ cells, state }) => el('tr', { role: 'row', class: state },
      cells.map((c, i) => i
        ? el('td', { role: 'cell' }, el('span', { class: 'sh-cell-label', 'aria-hidden': 'true' }, headers[i]), el('div', {}, c))
        : el('th', { role: 'rowheader', scope: 'row' }, c))))));
}

let instances = 0;

export function ship(root, data) {
  const uid = `sh-${++instances}`;
  const total = data.presentations;
  const { unique, tie, none } = data.truth;
  const ceiling = number.format(Math.round(unique / total * 1000) / 10);
  const state = { model: data.models[0].id, output: 'json', wrong: 0, review: 0, floor: 0 };
  let announceTimer;

  const field = (key, label, hint, parse, attrs) => {
    const id = `${uid}-${key}`;
    const input = el('input', {
      id, name: `sh-${key}`, type: 'text', autocomplete: 'off', spellcheck: 'false', class: 'sh-input',
      'aria-describedby': `${id}-hint ${id}-error`, ...attrs,
    });
    const error = el('p', { id: `${id}-error`, class: 'sh-error', role: 'alert' });
    return {
      key, input, error, parse,
      label: el('label', { for: id }, label), hint: el('p', { id: `${id}-hint`, class: 'sh-hint' }, hint),
    };
  };

  const fields = {
    wrong: field('wrong', 'Cost of a wrong choice', 'Refunds, rework, lost trust', parseCost, { inputmode: 'decimal' }),
    review: field('review', 'Cost of one review', 'A person’s time for one case', parseCost, { inputmode: 'decimal' }),
    floor: field('floor', 'Minimum coverage, %', 'Cases decided automatically', parseFloor, { inputmode: 'numeric' }),
  };
  const slider = el('input', {
    type: 'range', min: '0', max: '100', step: '1', class: 'sh-range', autocomplete: 'off',
    'aria-label': 'Minimum coverage slider, percent',
    oninput: () => { fields.floor.input.value = slider.value; read(fields.floor); render(); },
  });

  // An invalid entry leaves the last valid value in use, and the message says so.
  function read(f) {
    const result = f.parse(f.input.value);
    if (result.error) {
      const kept = f.key === 'floor' ? `${state.floor}%` : money(state[f.key]);
      f.error.textContent = `${result.error} Results still use ${kept}.`;
      f.input.setAttribute('aria-invalid', 'true');
      return;
    }
    f.error.textContent = '';
    f.input.removeAttribute('aria-invalid');
    state[f.key] = result.value;
    if (f.key === 'floor') slider.value = result.value;
  }
  for (const f of Object.values(fields)) f.input.addEventListener('input', () => { read(f); render(); });

  const presetButtons = PRESETS.map((p) => el('button', {
    type: 'button', class: 'sh-preset', onclick: () => { apply(p); render(); },
  }, p.name));
  function apply(p) {
    for (const f of Object.values(fields)) { f.input.value = p[f.key]; read(f); }
  }

  const model = el('select', {
    id: `${uid}-model`, name: 'sh-model', class: 'sh-input', autocomplete: 'off',
    onchange: () => { state.model = model.value; render(); },
  }, data.models.map((m) => el('option', { value: m.id }, m.name)));
  const formats = [['json', 'JSON schema'], ['text', 'Single letter']].map(([value, label]) => {
    const radio = el('input', {
      type: 'radio', name: `${uid}-output`, value, autocomplete: 'off',
      onchange: () => { state.output = value; render(); },
    });
    radio.checked = value === state.output;
    return el('label', { class: 'sh-choice' }, radio, el('span', {}, label));
  });

  const verdict = el('section', { class: 'sh-verdict', 'aria-label': 'Result' });
  const results = el('div');
  const tipping = el('div');
  const reasons = el('div');
  const status = el('p', { class: 'sh-sr', role: 'status' });

  function verdictCopy(r) {
    const { best, manual, verdict: v } = r;
    const gap = best && money(Math.abs(manual.cost - best.cost));
    const lines = [];
    let title;
    if (v === 'none') {
      const top = [...r.rows].sort((a, b) => b.automatic - a.automatic)[0];
      title = `No. Nothing reaches ${state.floor}% coverage`;
      lines.push(`${top.name} gets closest, at ${percent(top.coverage)}. Reviewing everything costs ${money(manual.cost)}.`);
    } else if (v === 'manual') {
      title = 'No. Keep manual review';
      lines.push(`It costs ${money(manual.cost)}. ${best.name}, the cheapest policy ${state.floor ? 'that meets your coverage floor' : 'that uses the model'}, costs ${gap} more.`);
    } else if (v === 'even') {
      title = 'Toss-up with manual review';
      lines.push(`${best.name} and reviewing everything both cost ${money(best.cost)}.`);
    } else {
      title = `Compared with manual review, use ${best.name.toLowerCase()}`;
      lines.push(`It costs ${money(best.cost)}, which is ${gap} less than reviewing everything. It made ${best.counts.wrong ? plural(best.counts.wrong, 'wrong choice') : 'no wrong choices'} and sent ${plural(best.counts.review, 'case')} to a person.`);
    }
    if (r.ties.length) lines.push(`${list(r.ties.map((t) => t.name))} ${r.ties.length === 1 ? 'costs' : 'cost'} the same. ${tieReason(best, r.ties)}`);
    if (best && state.floor && r.unrestricted.cost < best.cost) {
      lines.push(`Your coverage floor adds ${money(best.cost - r.unrestricted.cost)}: without it, ${r.unrestricted.name.toLowerCase()} would be cheaper.`);
    }
    if (state.floor * total > unique * 100) {
      lines.push(`Only ${unique} of ${total} cases have one right provider. Any floor above ${ceiling}% can only be met by making wrong choices.`);
    }
    return { title, lines };
  }

  function tieReason(best, ties) {
    if (ties.some((t) => t.counts.wrong > best.counts.wrong)) return `${best.name} is listed first because no tied policy makes fewer wrong choices.`;
    if (ties.some((t) => t.counts.review > best.counts.review)) return `${best.name} is listed first because no tied policy needs fewer reviews.`;
    return `${best.name} is listed first because it is the simplest to run.`;
  }

  function outcome(c) {
    const parts = [['right', c.correct], ['wrong', c.wrong], ['review', c.review]];
    return el('div', { class: 'sh-outcome' },
      el('div', { class: 'sh-bar', 'aria-hidden': 'true' }, parts.filter(([, n]) => n).map(([k, n]) => {
        const part = el('span', { class: `sh-${k}` });
        part.style.flexGrow = n;
        return part;
      })),
      el('ul', { class: 'sh-counts' }, parts.map(([k, n]) => el('li', {}, el('i', { class: `sh-${k}`, 'aria-hidden': 'true' }), `${n} ${k}`))));
  }

  const named = (r, badge) => [
    el('span', { class: 'sh-name' }, r.name, badge && el('span', { class: 'sh-badge' }, badge)),
    el('span', { class: 'sh-note' }, r.note),
  ];

  function resultRow(r, all) {
    const difference = r.cost - all.manual.cost;
    const modelled = all.rows.includes(r);
    const lowest = all.best && modelled && r.passes && r.cost === all.best.cost;
    const badge = modelled && !r.passes ? 'Below floor' : lowest ? (all.ties.length ? 'Model cost tie' : 'Lowest model cost') : null;
    return {
      state: [lowest && 'sh-row-best', modelled && !r.passes && 'sh-row-out', !modelled && 'sh-row-reference'].filter(Boolean).join(' '),
      cells: [
        named(r, badge), outcome(r.counts), percent(r.coverage),
        el('strong', {}, money(r.cost)),
        r === all.manual ? 'Baseline' : difference ? `${money(Math.abs(difference))} ${difference < 0 ? 'less' : 'more'}` : 'Same',
      ],
    };
  }

  function renderFlips(r) {
    if (!r.best) return [el('p', {}, `No policy meets your ${state.floor}% floor at any cost. Lower the floor to see where the answer flips.`)];
    if (!state.review) {
      return [el('p', {}, state.wrong
        ? 'Reviews are free here, so any wrong choice makes a policy lose to manual review.'
        : 'Both costs are 0, so cost can’t separate the options.')];
    }
    const ratio = state.wrong / state.review;
    return [
      el('p', {}, 'A wrong choice costs you ', el('strong', {}, `${ratio > 0 && ratio < 0.01 ? 'under 0.01' : number.format(ratio)}×`), ' the cost of a review.'),
      el('ol', { class: 'sh-flips' }, r.flips.map((f) => {
        const here = ratio >= f.from && ratio <= f.to;
        const range = f.to === Infinity
          ? (f.from ? `Above ${number.format(f.from)}×` : 'Any ratio')
          : f.from ? `${number.format(f.from)}× to ${number.format(f.to)}×` : `Below ${number.format(f.to)}×`;
        return el('li', { class: here && 'sh-here' }, el('span', {}, range),
          el('strong', {}, list(f.options.map((o) => o.name))), here && el('span', { class: 'sh-badge' }, 'You are here'));
      })),
      state.floor ? el('p', { class: 'sh-hint' }, `Model policies under your ${state.floor}% floor are left out. Manual review stays in as the baseline.`) : null,
    ];
  }

  function renderReasons(r) {
    const wrong = (c) => {
      const split = [[c.ineligible, 'broke a requirement'], [c.tie, 'picked a side in a price tie'], [c.overpriced, 'chose the dearer option']]
        .filter(([n]) => n).map(([n, text]) => `${n} ${text}`);
      return split.length ? `${list(split)}. From ${plural(c.wrong_scenarios, 'scenario')}.` : 'None';
    };
    return table('Reasons for wrong choices and reviews, by policy', 'reasons',
      ['Policy', 'Wrong choices', 'X, correctly', 'X, provider missed', 'Invalid output', 'Stopped by the check'],
      r.rows.map((row) => {
        const c = row.counts;
        const stopped = c.stopped_wrong + c.stopped_right;
        return { cells: [el('span', { class: 'sh-name' }, row.name), wrong(c), String(c.x_right), String(c.x_missed), String(c.invalid),
          stopped ? `${c.stopped_wrong} wrong, ${c.stopped_right} right` : row.id === 'initial' ? 'No check' : 'None'] };
      }));
  }

  function render() {
    const picked = data.models.find((m) => m.id === state.model);
    const r = compare(picked.outputs[state.output], state, total);
    const copy = verdictCopy(r);
    verdict.dataset.result = r.verdict;
    verdict.replaceChildren(el('h2', {}, copy.title), ...copy.lines.map((t) => el('p', {}, t)));
    results.replaceChildren(table(`Policy costs for ${picked.name}, ${total} recorded cases`, 'results',
      ['Policy', `Outcome of ${total} cases`, 'Automatic', 'Total cost', 'Against manual'],
      [...r.rows, r.manual, r.rules].map((row) => resultRow(row, r))));
    tipping.replaceChildren(...renderFlips(r).filter(Boolean));
    reasons.replaceChildren(renderReasons(r));
    slider.setAttribute('aria-valuetext', `${slider.value}%`);
    const clean = Object.values(fields).every((f) => !f.input.hasAttribute('aria-invalid'));
    presetButtons.forEach((b, i) => b.setAttribute('aria-pressed',
      String(clean && Object.values(fields).every((f) => f.parse(PRESETS[i][f.key]).value === state[f.key]))));
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => { status.textContent = `${copy.title}. ${copy.lines[0]}`; }, 500);
  }

  const row = (f, extra) => el('div', { class: 'sh-field' },
    el('div', { class: 'sh-field-text' }, f.label, f.hint), f.input, extra, f.error);

  const controls = el('form', { class: 'sh-panel sh-controls', 'aria-label': 'Your assumptions', onsubmit: (e) => e.preventDefault() },
    el('div', { class: 'sh-model' }, el('label', { for: model.id }, 'Recorded model'), model),
    el('fieldset', { class: 'sh-group' }, el('legend', {}, 'Answer format it was asked for'), el('div', { class: 'sh-choices' }, formats)),
    el('fieldset', { class: 'sh-group' }, el('legend', {}, 'Hypothetical costs'), el('div', { class: 'sh-presets' }, presetButtons)),
    row(fields.wrong), row(fields.review), row(fields.floor, slider),
    el('p', { class: 'sh-hint' }, 'Use one unit for both costs: dollars, euros or minutes. Nothing you enter is saved or sent.'));

  const follow = data.followup;
  const followModel = data.models.find((m) => m.id === follow.model);
  const followHere = followModel.outputs[follow.output].initial.wrong;

  root.classList.add('sh-app');
  root.replaceChildren(
    el('header', { class: 'sh-head' },
      el('h1', {}, 'Would You Ship It?'),
      el('p', {}, 'A model picks the cheapest provider that meets every requirement. Set what mistakes and reviews cost you, then see which policy you would ship.')),
    el('div', { class: 'sh-main' }, controls,
      el('div', { class: 'sh-output' }, verdict, el('div', { class: 'sh-panel sh-results' }, results), status)),
    el('div', { class: 'sh-pair' },
      el('section', { class: 'sh-panel' }, el('h2', {}, 'When the answer flips'), tipping),
      el('section', { class: 'sh-panel' }, el('h2', {}, 'What X and invalid mean'),
        el('p', {}, el('strong', {}, 'X'), ` means no single provider is right. That is the correct answer in ${tie + none} of ${total} cases: ${none} where neither provider qualifies and ${tie} where two qualify at the same price. Choosing either side of a tie counts as wrong because the instructions asked for X.`),
        el('p', {}, el('strong', {}, 'Invalid'), ' means the output was not an accepted answer in the requested format. Every X and every invalid output goes to a person and costs one review.'))),
    el('section', { class: 'sh-panel' }, el('h2', {}, 'Where mistakes and reviews come from'),
      el('p', {}, 'For each policy, the last four counts add up to its reviews. Every choice a check stops costs one review, including the right ones.'), reasons),
    el('section', { class: 'sh-panel' }, el('h2', {}, 'Before you use these numbers'),
      el('ul', { class: 'sh-limits' },
        el('li', {}, el('strong', {}, `${data.scenarios} scenarios, not ${total} independent samples.`), ` Each synthetic scenario appears in ${data.permutations} permutations: two option orders and two label assignments. One hard scenario can produce ${data.permutations} mistakes.`),
        el('li', {}, el('strong', {}, 'The policies share outputs.'), ' Each one replays the same recorded answers. They were not run as separate trials.'),
        el('li', {}, el('strong', {}, 'The cost model is simple.'), ' It assumes reviewers are always right, all wrong choices cost the same and a right automatic choice costs 0. Model calls, retries, delay and building the check are not priced.'),
        el('li', {}, el('strong', {}, 'Code can solve this task.'), ' Exact rules read the structured fields and compare them, so they are right by construction. The eligibility check needs those same fields.'),
        el('li', {}, el('strong', {}, 'Rates move.'), ` In a separate test with ${follow.scenarios} different scenarios and other wording, the first answer from ${followModel.name} with a JSON schema was wrong ${follow.wrong} times. Here it is wrong ${followHere} times. Test your own cases before you ship.`),
        el('li', {}, el('strong', {}, 'Formats are not a clean comparison.'), ' The instruction and the output constraint changed together, and one model also changed host. This is not a model ranking.'))));
  apply(START);
  render();
}

function percent(value) {
  return `${number.format(Math.round(value * 10) / 10)}%`;
}
