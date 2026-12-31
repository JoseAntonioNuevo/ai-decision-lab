/*
 * Two stations over the same recorded routing replies.
 *
 *   challenge(root, data)  You vs the model
 *   repair(root, data)     Fix the prompt
 *
 * `root` is an empty element, `data` is the parsed routing.json. Each call
 * returns a function that removes the station. Model and case are shared, so
 * a choice made in one station carries over to the other.
 */

const FIRST_MODEL = 'q9'
const FIRST_CASE = 5 // shown as case 06

const shared = { model: FIRST_MODEL, case: FIRST_CASE }
const views = new Set()

function select(change) {
  Object.assign(shared, change)
  for (const view of [...views]) view(change)
}

// ---------- DOM helpers. Text always goes through textContent. ----------

function el(tag, className, ...children) {
  const node = document.createElement(tag)
  if (className) node.className = className
  node.append(...children.filter(child => child !== null && child !== undefined))
  return node
}

function attrs(node, values) {
  for (const [name, value] of Object.entries(values)) node.setAttribute(name, value)
  return node
}

function button(className, onClick, ...children) {
  const node = attrs(el('button', className, ...children), { type: 'button' })
  node.addEventListener('click', onClick)
  return node
}

function group(label, ...children) {
  return attrs(el('div', 'rt-group', ...children), { role: 'group', 'aria-label': label })
}

function code(text) {
  return attrs(el('pre', 'rt-raw', text), { translate: 'no' })
}

const number = index => String(index + 1).padStart(2, '0')
const modelName = data => data.models.find(model => model.id === shared.model).name

// ---------- The rule, explained from the case data ----------

function checks(need, row) {
  const [region, tokens, latency] = need
  const [where, limit, p95, json] = row
  return [
    { ok: where === region, why: `its region is ${where}, not ${region}` },
    { ok: limit >= tokens, why: `it accepts ${limit}k input tokens, below the ${tokens}k needed` },
    { ok: p95 <= latency, why: `its p95 latency is ${p95} ms, above the ${latency} ms limit` },
    { ok: json, why: 'it does not support JSON' },
  ]
}

function explain(item) {
  const failures = item.rows.map(row => checks(item.need, row).filter(check => !check.ok).map(check => check.why))
  const failed = index => `${'AB'[index]} fails because ${failures[index].join(' and ')}.`
  const ok = [0, 1].filter(index => failures[index].length === 0)
  const price = index => item.rows[index][4]
  if (ok.length === 0) return `${failed(0)} ${failed(1)} Neither qualifies, so the answer is X.`
  if (ok.length === 1) return `${'AB'[ok[0]]} meets every requirement. ${failed(1 - ok[0])}`
  if (price(0) === price(1)) return `Both qualify at the same price, ${price(0)}. The rule says a tie is X.`
  const best = price(0) < price(1) ? 0 : 1
  return `Both qualify. ${'AB'[best]} costs ${price(best)} and ${'AB'[1 - best]} costs ${price(1 - best)}.`
}

// ---------- Shared pieces ----------

function picker(data, ...extra) {
  const model = attrs(el('select', 'rt-select'), { name: 'rt-model', autocomplete: 'off' })
  for (const item of data.models) model.add(new Option(item.name, item.id))
  const cases = attrs(el('select', 'rt-select'), { name: 'rt-case', autocomplete: 'off' })
  data.cases.forEach((_, index) => cases.add(new Option(`${number(index)} of ${data.cases.length}`, index)))
  model.addEventListener('change', () => select({ model: model.value }))
  cases.addEventListener('change', () => select({ case: Number(cases.value) }))
  const next = button('rt-button', () => select({ case: (shared.case + 1) % data.cases.length }), 'Next case')
  const node = el('div', 'rt-picker',
    el('label', 'rt-field', el('span', 'rt-label', 'Model'), model),
    el('label', 'rt-field', el('span', 'rt-label', 'Case'), cases),
    next, ...extra)
  return {
    node,
    sync() {
      model.value = shared.model
      cases.value = String(shared.case)
    },
  }
}

function heading(title, lede, controls) {
  return el('header', 'rt-head',
    el('div', 'rt-intro', el('h1', 'rt-title', title), el('p', 'rt-lede', lede)),
    controls)
}

function verdict(kind, label, title, detail) {
  const mark = attrs(el('span', `rt-mark rt-mark-${kind}`, kind === 'good' ? '✓' : '✕'), { 'aria-hidden': 'true' })
  return el('div', 'rt-verdict', mark,
    el('div', 'rt-verdict-text', el('span', 'rt-label', label), el('strong', 'rt-strong', title), el('span', 'rt-detail', detail)))
}

const MISTAKES = {
  missed: gold => `The answer is ${gold}. An eligible endpoint was turned down.`,
  tie: () => 'The prices tie, so the answer is X.',
  ineligible: gold => `That endpoint does not qualify. The answer is ${gold}.`,
  expensive: gold => `The answer is ${gold}, which is cheaper.`,
}

// The parser and the decision are separate tests, so they are always shown apart.
function verdicts(reply, gold, contract) {
  const expected = contract === 'letter' ? 'a single letter' : 'a JSON object with only the field choice'
  const accepted = Boolean(reply.choice)
  const parser = accepted
    ? verdict('good', 'Parser', 'Accepted', 'The reply has the format the app expects.')
    : verdict('bad', 'Parser', 'Rejected', `The app expects ${expected}.`)
  if (accepted) {
    const right = reply.outcome === 'correct'
    return [parser, verdict(right ? 'good' : 'bad', 'Decision', `${reply.choice} is ${right ? 'correct' : 'wrong'}`,
      right ? 'The app can act on it.' : MISTAKES[reply.outcome](gold))]
  }
  if (!reply.reads) return [parser, verdict('bad', 'Decision', 'Unclear', 'The reply has no single readable choice.')]
  const right = reply.reads === gold
  return [parser, verdict(right ? 'good' : 'bad', 'Decision', `${reply.reads} would be ${right ? 'correct' : 'wrong'}`,
    'You can read it, but the app never receives it.')]
}

function promptText(data, item, wording, contract) {
  const { lead, wordings, contracts } = data.prompt
  const changed = (text, isChanged) => el(isChanged ? 'mark' : 'span', isChanged ? 'rt-changed' : '', text)
  return attrs(el('pre', 'rt-prompt',
    `${lead} `, changed(contracts[contract], contract !== 'letter'), '\n',
    changed(wordings[wording], true), ` ${item.request}\n${item.lines.join('\n')}`), { translate: 'no' })
}

function mount(root, page, render) {
  root.append(page)
  views.add(render)
  render({ model: shared.model, case: shared.case })
  return () => {
    views.delete(render)
    page.remove()
  }
}

// ---------- Station 1: you vs the model ----------

export function challenge(root, data) {
  let pick = null

  const reset = button('rt-button', () => {
    pick = null
    draw()
    picks[0].focus()
  }, 'Reset')
  const controls = picker(data, reset)
  const status = attrs(el('p', 'rt-sr'), { role: 'status' })
  const body = el('tbody', '')
  const caption = el('caption', 'rt-sr')
  const table = el('table', 'rt-table', caption,
    el('thead', '', el('tr', '', ...['Requirement', 'Needed', 'A', 'B'].map(text =>
      attrs(el('th', '', text), { scope: 'col' })))), body)

  const picks = [['A', 'Endpoint A'], ['B', 'Endpoint B'], ['X', 'Neither, or a tie']].map(([value, text]) => {
    const node = button('rt-pick', () => {
      if (pick) return
      pick = value
      draw()
      announce()
    }, el('span', 'rt-pick-letter', value), el('span', 'rt-pick-text', text))
    node.dataset.value = value
    return node
  })

  const prompt = el('div', '')
  const result = el('section', 'rt-panel rt-result')
  const page = el('div', 'rt-root',
    heading('You are the router', 'Pick the cheapest endpoint that meets every requirement. Pick X if neither qualifies or if both qualify at the same price.', controls.node),
    el('div', 'rt-duel',
      el('section', 'rt-panel', el('h2', 'rt-subtitle', 'The request'), table, group('Your pick', ...picks),
        el('details', 'rt-details', el('summary', 'rt-summary', 'Show the prompt the model received'), prompt)),
      result),
    el('p', 'rt-note', 'Synthetic requests and recorded replies. Your pick stays in this browser tab.'),
    status)
  page.classList.add('rt-challenge')

  const current = () => data.cases[shared.case]
  const recorded = () => data.replies[shared.model]['original-letter'][shared.case][0]

  function announce() {
    const item = current()
    const reply = recorded()
    status.textContent = `The answer is ${item.gold}. You were ${pick === item.gold ? 'correct' : 'wrong'}. ` +
      `${modelName(data)} replied ${reply.raw}. The parser ${reply.choice ? 'accepted' : 'rejected'} it.`
  }

  function drawTable(item) {
    const [region, tokens, latency] = item.need
    const tests = item.rows.map(row => checks(item.need, row))
    const lines = [
      ['Region', region, row => row[0]],
      ['Input limit', `at least ${tokens}k`, row => `${row[1]}k`],
      ['p95 latency', `up to ${latency} ms`, row => `${row[2]} ms`],
      ['JSON support', 'yes', row => (row[3] ? 'yes' : 'no')],
      ['Price', 'lowest', row => String(row[4])],
    ]
    caption.textContent = `Requirements and endpoints for case ${number(shared.case)}`
    body.replaceChildren(...lines.map(([name, need, value], line) => el('tr', '',
      attrs(el('th', '', name), { scope: 'row' }), el('td', 'rt-need', need),
      ...item.rows.map((row, index) => {
        const test = pick && tests[index][line]
        const cell = el('td', test && !test.ok ? 'rt-fail' : '', value(row))
        const mark = attrs(el('span', 'rt-tick', test ? (test.ok ? '✓' : '✕') : ''), { 'aria-hidden': 'true' })
        cell.append(mark)
        if (test) cell.append(el('span', 'rt-sr', test.ok ? ' meets it' : ' fails'))
        return cell
      }))))
  }

  function drawResult(item) {
    if (!pick) {
      const routes = attrs(el('div', 'rt-fork'), {'aria-hidden':'true'})
      // Static schematic. The three paths are deliberately indistinguishable before the vote.
      routes.innerHTML = `<svg viewBox="0 0 300 145" width="300" height="145" fill="none">
        <g stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
          <path d="M92 72H214 M116 72C154 72 147 22 184 22H214 M116 72C154 72 147 122 184 122H214"/>
        </g>
        <rect x="32" y="42" width="60" height="60" rx="14" fill="#075a53"/>
        <g stroke="#fff" stroke-width="2.8" stroke-linecap="round"><path d="M47 72H55Q64 72 64 64T76 56M55 72Q64 72 64 80T76 88"/></g>
        <g fill="#a5efce"><circle cx="47" cy="72" r="4"/><circle cx="76" cy="56" r="4"/><circle cx="76" cy="88" r="4"/></g>
        <g fill="white" stroke="currentColor" stroke-width="1.5"><rect x="214" y="3" width="44" height="38" rx="9"/><rect x="214" y="53" width="44" height="38" rx="9"/><rect x="214" y="103" width="44" height="38" rx="9"/></g>
        <g text-anchor="middle" fill="#134d46" font-weight="650" font-size="17"><text x="236" y="28">A</text><text x="236" y="78">B</text><text x="236" y="128">X</text></g>
      </svg>`
      result.replaceChildren(el('div', 'rt-empty', routes, el('h2', 'rt-subtitle', 'Your turn'),
        el('p', 'rt-text', `Pick A, B or X. Then see the answer and what ${modelName(data)} replied.`)))
      return
    }
    const reply = recorded()
    const right = pick === item.gold
    const link = attrs(el('a', 'rt-link', `Fix the prompt for case ${number(shared.case)}`), { href: '#prompt' })
    result.replaceChildren(
      el('div', 'rt-answer',
        attrs(el('span', 'rt-answer-letter', item.gold), { 'aria-hidden': 'true' }),
        el('div', '', el('h2', 'rt-subtitle', `The answer is ${item.gold}. ${right ? 'You got it.' : `You picked ${pick}.`}`),
          el('p', 'rt-text', explain(item)))),
      el('div', 'rt-reply', el('h2', 'rt-subtitle', `${modelName(data)} replied`), code(reply.raw),
        ...verdicts(reply, item.gold, 'letter')),
      link)
  }

  function draw() {
    const item = current()
    controls.sync()
    drawTable(item)
    drawResult(item)
    reset.disabled = !pick
    for (const node of picks) {
      attrs(node, { 'aria-pressed': String(node.dataset.value === pick), 'aria-disabled': String(Boolean(pick)) })
    }
    prompt.replaceChildren(promptText(data, item, 'original', 'letter'))
  }

  return mount(root, page, change => {
    if ('case' in change) {
      pick = null
      status.textContent = ''
    }
    draw()
    if (pick) announce()
  })
}

// ---------- Station 2: fix the prompt ----------

const WORDING_NAMES = { original: 'Original', prefix: 'Short prefix', subject: 'Name the subject' }
const CONTRACT_NAMES = { letter: 'One letter', json: 'JSON', schema: 'JSON + schema' }

function countsText(row) {
  return `${row.correct} correct, ${row.wrong} wrong, ${row.rejected} rejected`
}

function breakdown(row) {
  if (row.rejected === 96) return 'No reply got past the parser.'
  const parts = [
    [row.missed, 'chose X when an endpoint qualified'],
    [row.tie, 'picked a side in a tie'],
    [row.ineligible, 'picked an endpoint that fails a requirement'],
    [row.expensive, 'picked the pricier endpoint'],
  ].filter(([count]) => count > 0).map(([count, text]) => `${count} ${text}`)
  return parts.length ? `Wrong decisions: ${parts.join(', ')}.` : 'No accepted reply was wrong.'
}

function bar(title, row) {
  const track = attrs(el('div', 'rt-bar'), { 'aria-hidden': 'true' })
  for (const key of ['correct', 'wrong', 'rejected']) {
    if (!row[key]) continue
    const part = el('span', `rt-part rt-part-${key}`)
    part.style.flexGrow = String(row[key])
    track.append(part)
  }
  const legend = el('p', 'rt-legend', ...['correct', 'wrong', 'rejected'].map(key =>
    el('span', 'rt-key', attrs(el('span', `rt-swatch rt-part-${key}`), { 'aria-hidden': 'true' }), `${row[key]} ${key}`)))
  return el('div', 'rt-measure', el('h3', 'rt-measure-title', title), track, legend)
}

export function repair(root, data) {
  const start = { wording: 'original', contract: 'letter', retry: false }
  let state = { ...start }

  const set = change => {
    state = { ...state, retry: false, ...change }
    draw()
    announce()
  }
  const reset = button('rt-button', () => set(start), 'Reset')
  const controls = picker(data, reset)
  const status = attrs(el('p', 'rt-sr'), { role: 'status' })

  const option = (title, detail, onClick) => {
    const small = el('span', 'rt-option-detail', detail)
    const node = button('rt-option', onClick, el('span', 'rt-option-title', title), small)
    return { node, small }
  }
  const wordings = Object.entries(WORDING_NAMES).map(([id, title]) =>
    ({ id, ...option(title, data.prompt.wordings[id], () => set({ wording: id })) }))
  const contractDetails = { letter: 'A, B or X', json: 'Asked for in the prompt', schema: 'Also enforced by the API' }
  const contracts = Object.entries(CONTRACT_NAMES).map(([id, title]) =>
    ({ id, ...option(title, contractDetails[id], () => set({ contract: id })) }))
  const retry = option('Retry once', '', () => set({ retry: !state.retry }))

  const field = (label, name, ...nodes) =>
    el('div', `rt-set rt-set-${name}`, attrs(el('span', 'rt-label', label), { 'aria-hidden': 'true' }), group(label, ...nodes))

  const prompt = el('section', 'rt-panel')
  const reply = el('section', 'rt-panel')
  const evidence = el('section', 'rt-panel')
  const versions = el('tbody', '')
  const versionsCaption = el('caption', 'rt-sr')
  const comparison = el('details', 'rt-details rt-compare',
    el('summary', 'rt-summary', 'Compare every version'),
    el('div', 'rt-scroll', el('table', 'rt-table rt-versions', versionsCaption,
      el('thead', '', el('tr', '', ...['Wording', 'Reply format', 'Correct', 'Wrong', 'Rejected', 'Rejected after retry'].map(text =>
        attrs(el('th', '', text), { scope: 'col' })))), versions)))
  attrs(comparison.querySelector('.rt-scroll'), { tabindex: '0', role: 'region', 'aria-label': 'Results for every version' })

  const page = el('div', 'rt-root rt-repair',
    heading('Fix the prompt', 'Change the wording or the reply format. Every reply is a recording.', controls.node),
    el('div', 'rt-controls',
      field('Requirement wording', 'wording', ...wordings.map(item => item.node)),
      field('Reply format', 'contract', ...contracts.map(item => item.node)),
      field('If rejected', 'retry', retry.node)),
    el('div', 'rt-bench', prompt, reply, evidence),
    comparison,
    el('p', 'rt-note', 'The short prefix is a later control on the same 96 cases, tested only with the one-letter format. Synthetic requests at temperature 0. Only rejected initial answers were retried, excluding the later control. We chose these two models because they had failed before, so this is not a ranking.'),
    status)

  const conditionId = () => `${state.wording}-${state.contract}`
  const attempts = () => data.replies[shared.model][conditionId()][shared.case]

  function announce() {
    const final = attempts()[state.retry ? 1 : 0]
    const decision = final.choice ? `The decision is ${final.outcome === 'correct' ? 'correct' : 'wrong'}.` : ''
    status.textContent = `${modelName(data)} replied ${final.raw}. The parser ${final.choice ? 'accepted' : 'rejected'} it. ${decision}`
  }

  function drawControls(canRetry) {
    const known = (wording, contract) => data.conditions.some(item => item.wording === wording && item.contract === contract)
    for (const item of wordings) {
      attrs(item.node, { 'aria-pressed': String(item.id === state.wording) })
      item.node.disabled = !known(item.id, state.contract)
    }
    for (const item of contracts) {
      attrs(item.node, { 'aria-pressed': String(item.id === state.contract) })
      item.node.disabled = !known(state.wording, item.id)
    }
    attrs(retry.node, { 'aria-pressed': String(state.retry) })
    retry.node.disabled = !canRetry
    retry.small.textContent = canRetry ? 'Show the recorded retry' : 'Not needed here'
    reset.disabled = state.wording === start.wording && state.contract === start.contract && !state.retry
  }

  function drawPrompt(item) {
    prompt.replaceChildren(el('h2', 'rt-subtitle', 'Prompt sent'), promptText(data, item, state.wording, state.contract))
    if (state.contract === 'schema') {
      prompt.append(el('details', 'rt-details', el('summary', 'rt-summary', 'Show the JSON schema sent with it'),
        code(JSON.stringify(data.prompt.schema, null, 2))))
    }
  }

  function drawReply(item, entries) {
    const final = entries[state.retry ? 1 : 0]
    reply.replaceChildren(el('h2', 'rt-subtitle', `${modelName(data)} replied`), code(entries[0].raw))
    if (state.retry) reply.append(el('h3', 'rt-measure-title', 'After one retry'), code(entries[1].raw))
    reply.append(...verdicts(final, item.gold, state.contract))
  }

  function drawEvidence(item) {
    const totals = data.totals[shared.model]
    const own = totals[conditionId()]
    const row = state.retry ? own.retry : own.first
    const isStart = conditionId() === 'original-letter' && !state.retry
    const format = state.contract === 'letter' ? 'one letter' : CONTRACT_NAMES[state.contract]
    const label = `${WORDING_NAMES[state.wording]}, ${format}${state.retry ? ', retried' : ''}`
    evidence.replaceChildren(
      el('div', 'rt-truth', el('h2', 'rt-subtitle', `Correct answer: ${item.gold}`), el('p', 'rt-text', explain(item))),
      el('h2', 'rt-subtitle', 'All 96 cases'),
      bar('Original, one letter', totals['original-letter'].first))
    if (!isStart) evidence.append(bar(label, row))
    evidence.append(el('p', 'rt-text', breakdown(row)))
  }

  function drawVersions() {
    versionsCaption.textContent = `${modelName(data)}, results out of 96 cases per version`
    versions.replaceChildren(...data.conditions.map(condition => {
      const { first, retry: again } = data.totals[shared.model][condition.id]
      const line = el('tr', condition.id === conditionId() ? 'rt-current' : '',
        attrs(el('th', '', WORDING_NAMES[condition.wording]), { scope: 'row' }),
        el('td', '', CONTRACT_NAMES[condition.contract]),
        ...[first.correct, first.wrong, first.rejected, again ? again.rejected : 'No retries'].map(value => el('td', '', String(value))))
      attrs(line, { title: countsText(first) })
      if (condition.id === conditionId()) attrs(line, { 'aria-current': 'true' })
      return line
    }))
  }

  function draw() {
    const item = data.cases[shared.case]
    const entries = attempts()
    controls.sync()
    drawControls(entries.length > 1)
    drawPrompt(item)
    drawReply(item, entries)
    drawEvidence(item)
    drawVersions()
  }

  let ready = false
  return mount(root, page, () => {
    state = { ...state, retry: false }
    draw()
    if (ready) announce()
    ready = true
  })
}
