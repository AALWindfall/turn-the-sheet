'use strict';
const $ = (id) => document.getElementById(id);
const el = (tag, cls = '', text = '') => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.textContent = text;
  return node;
};
const btn = (label, fn, cls = '') => {
  const n = el('button', cls, label);
  n.type = 'button';
  n.addEventListener('click', fn);
  return n;
};
const text = (id, s) => {
  $(id).textContent = s;
};
const state = {
  zh: /^zh/i.test(navigator.language),
  sample: 0,
  idx: 0,
  trial: 0,
  hist: [],
  custom: false,
  r: null,
};
const l = (en, zh) => (state.zh ? zh : en);
const t = (k) => l(...words[k]);
const show = (id, on) => {
  $(id).hidden = !on;
};
const rated = (element, pressed) => element.setAttribute('aria-pressed', String(pressed));
const request = () => ({
  front: $('front').value,
  back: $('back').value,
  order: $('order').value,
  dots: $('six').checked ? 6 : 8,
});
const current = () => state.r.readings[state.trial];
const num = (m) => textRow([m]);
const pairList = [1, 4, 2, 5, 3, 6, 7, 8];
function initializeLanguage() {
  document.documentElement.lang = state.zh ? 'zh-CN' : 'en';
  document.title = t('title') + ' · ' + t('sub');
  text('lang', l('中文', 'English'));
  $('lang').lang = state.zh ? 'en' : 'zh-CN';
  document.querySelectorAll('[data-t]').forEach((n) => {
    n.textContent = t(n.dataset.t);
  });
  $('prev').setAttribute('aria-label', t('previous'));
  $('next').setAttribute('aria-label', t('next'));
  $('view').setAttribute('aria-label', t('selected'));
  $('instructions').replaceChildren();
  for (const [heading, body] of helpCopy)
    $('instructions').append(el('h3', '', l(...heading)), el('p', '', l(...body)));
  $('examples').replaceChildren();
  lessons.forEach(([k], i) => {
    const b = btn('', () => loadSample(i));
    const no = el('span', 'no', String(i + 1).padStart(2, '0'));
    no.setAttribute('aria-hidden', 'true');
    b.append(no, document.createTextNode(t(k)));
    b.id = 'case' + i;
    $('examples').append(b);
  });
  notes();
}
function loadSample(i) {
  const [, front, back, order, n] = lessons[i];
  $('front').value = front;
  $('back').value = back;
  $('order').value = order;
  $('strict').checked = i === 5;
  $(n === 6 ? 'six' : 'eight').checked = true;
  Object.assign(state, { sample: i, idx: 0, trial: 0, hist: [], custom: false });
  render(true);
}
function render(auto = false) {
  observationReport = null;
  text('restored', '');
  for (const badge of document.querySelectorAll('#sources .used')) badge.remove();
  for (let i = 0; i < lessons.length; i++) rated($('case' + i), state.sample === i && !state.custom);
  const job = request();
  text('direction', t(job.order + 'note'));
  $('target').replaceChildren();
  for (const id of ['back', 'front']) $(id).removeAttribute('aria-invalid');
  try {
    const p = plan(job.front, job.dots);
    for (const k of ['scan', 'punch'])
      $('target').append(el('span', '', t(k + 'Short')), el('code', '', textRow(p[k])));
    state.r = check(job);
  } catch (error) {
    if (!(error instanceof RowError)) throw error;
    state.r = null;
    $(error.field).setAttribute('aria-invalid', 'true');
    $('summary').className = 'bad';
    text('status', t('invalid'));
    text('numbers', '');
    text('outcome', t(error.code === 'width' ? 'notAligned' : 'fix'));
    const pos = error.at ? l(', cell ' + error.at, '第 ' + error.at + ' 方') : '';
    text('description', t(error.field) + pos + l(' — ', '。') + t('bad_' + error.code));
    for (const id of ['choose', 'view', 'lower']) show(id, false);
    if (error.field === 'front') show('expected', false);
    else show('expected', true);
    $('save').disabled = true;
    return;
  }
  $('save').disabled = false;
  for (const id of ['view', 'lower', 'expected']) show(id, true);
  const r = state.r;
  for (const key of cardKeys(saveCheck(job))) $('note-' + key).append(el('span', 'used', t('used')));
  if (r.readings.length === 1) state.trial = 0;
  if (auto) state.idx = (current().changes[0]?.frontCell ?? 1) - 1;
  state.idx = Math.min(r.width - 1, Math.max(0, state.idx));
  const s = current();
  const unknown = r.order === 'unknown';
  if (unknown) {
    prepareReview(job);
    for (const key of ['spots', 'cross', 'drift']) $('note-' + key).append(el('span', 'used', t('used')));
  }
  const sym = s.match && s.fits.length > 1;
  let heading, body, tag, cls;
  if (unknown) {
    const k = { askOrder: 'order', neither: 'neither', either: 'either' }[r.outcome];
    heading = t(k + 'Title');
    body = t(k + 'Text');
    tag = t(r.outcome === 'either' ? 'both' : 'ask');
    cls = 'ask';
  } else if (s.match) {
    const one = textRow(r.read) === '1 0';
    heading = t(sym ? (s.fits.length > 2 ? 'symMany' : 'symTitle') : 'matchTitle');
    body = t(sym ? 'symText' : one ? 'testText' : 'matchText');
    tag = t('good');
    cls = 'good';
  } else {
    heading = t(s.actualCount === s.targetCount ? 'sameTitle' : 'missTitle');
    body = l(
      s.missing + ' missing, ' + s.extra + ' extra. Inspect the marked positions on the back.',
      '少打 ' + s.missing + ' 点，多打 ' + s.extra + ' 点。请查看纸背标出的位置。'
    );
    tag = t('bad');
    cls = 'bad';
  }
  $('summary').className = cls;
  text('status', tag);
  text(
    'numbers',
    l(
      r.width + ' cells · ' + s.targetCount + ' expected / ' + s.actualCount + ' recorded',
      r.width + ' 方 · 应有 ' + s.targetCount + ' 点 / 实录 ' + s.actualCount + ' 点'
    )
  );
  text('outcome', heading);
  text('description', body);
  show('choose', unknown);
  $('modes').replaceChildren();
  if (unknown) {
    for (const [i, x] of r.readings.entries()) {
      const b = btn('', () => {
        state.trial = i;
        state.idx = (current().changes[0]?.frontCell ?? 1) - 1;
        text('warning', t('orderHelp'));
        draw();
        Array.from($('modes').children).forEach((node, j) => rated(node, j === i));
      });
      b.id = 'interpret' + i;
      b.append(
        el('span', '', t(x.order + 'Short')),
        el('b', '', l('Reads as', '还原阅读面')),
        el('code', '', textRow(x.reconstructed)),
        el('em', x.match ? 'good' : '', t(x.match ? 'match' : 'different'))
      );
      rated(b, i === state.trial);
      $('modes').append(b);
    }
    text('warning', t('orderHelp'));
  }
  draw();
}
function focusCell(index, face) {
  if (!state.r) return;
  state.idx = Math.min(Math.max(0, index), state.r.width - 1);
  draw();
  if (face) $(face + state.idx)?.focus({ preventScroll: true });
}
function draw() {
  if (!state.r) return;
  const r = state.r,
    s = current(),
    n = r.width,
    j = n - 1 - state.idx;
  const limit =
    window.innerWidth <= 405
      ? 4
      : window.innerWidth <= 540 || (window.innerWidth > 850 && window.innerWidth < 1040)
        ? 5
        : 6;
  const width = Math.min(n, limit);
  const start = Math.min(n - width, Math.max(0, state.idx - Math.floor(width / 2)));
  const cap = start + width;
  const mark = (m, d) => (m & (2 ** (d - 1))) !== 0;
  const mkCell = (front, i) => {
    const b = n - 1 - i,
      idx = front ? i : b;
    const mask = front ? r.read[i] : s.seen[b],
      expected = front ? mask : r.scan[b];
    const label = front ? t('read') : t('reverse');
    const long = sites(mask).join(', ') || t('blank');
    const wrong = mask !== expected;
    const face = front ? 'front-' : 'back-';
    const cell = btn('', () => focusCell(i, face), 'cell' + (wrong ? ' bad' : ''));
    cell.id = face + i;
    cell.tabIndex = i === state.idx ? 0 : -1;
    rated(cell, i === state.idx);
    const details = front
      ? ''
      : s.changes
          .filter((f) => f.backCell === idx + 1)
          .map((f) => ' · ' + t(f.type) + ' ' + f.backSite)
          .join('');
    cell.setAttribute('aria-label', label + ' ' + (idx + 1) + ' · ' + long + details);
    cell.addEventListener('keydown', (e) => {
      const arrow = {
        ArrowLeft: i + (front ? -1 : 1),
        ArrowRight: i + (front ? 1 : -1),
        Home: front ? 0 : n - 1,
        End: front ? n - 1 : 0,
      };
      if (Object.hasOwn(arrow, e.key)) {
        e.preventDefault();
        focusCell(arrow[e.key], face);
      }
    });
    const box = el('span', 'matrix');
    for (const d of pairList.slice(0, r.dots)) {
      const on = mark(mask, d),
        good = mark(expected, d);
      box.append(el('i', 'pin ' + (on ? (good ? 'on' : 'extra') : good ? 'missing' : '')));
    }
    box.setAttribute('aria-hidden', 'true');
    cell.append(
      el('span', 'no', (front ? 'F' : 'B') + String(idx + 1).padStart(2, '0')),
      box,
      el('span', 'pattern', num(mask))
    );
    return cell;
  };
  $('raised').replaceChildren();
  $('indented').replaceChildren();
  for (let i = start; i < cap; i++) $('raised').append(mkCell(true, i));
  for (let i = cap - 1; i >= start; i--) $('indented').append(mkCell(false, i));
  const route = $('route'),
    dim = route.getBoundingClientRect();
  const center = (id) => {
    const rect = $(id).getBoundingClientRect();
    return ((rect.x + rect.width / 2 - dim.x) * 600) / Math.max(dim.width, 1);
  };
  const x = center('front-' + state.idx),
    y = center('back-' + state.idx);
  const svg = (tag, attrs) => {
    const item = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) item.setAttribute(k, v);
    return item;
  };
  route.replaceChildren(
    svg('path', {
      d: 'M ' + x + ' 2 C ' + x + ' 30 ' + y + ' 22 ' + y + ' 44',
      stroke: '#214891',
      'stroke-width': 2,
      'stroke-dasharray': '5 4',
      fill: 'none',
      'vector-effect': 'non-scaling-stroke',
    }),
    svg('path', {
      d: 'M ' + (y - 6) + ' 38 L ' + y + ' 48 L ' + (y + 6) + ' 38',
      fill: 'none',
      stroke: '#214891',
      'stroke-width': 2,
      'vector-effect': 'non-scaling-stroke',
    })
  );
  $('prev').disabled = state.idx === 0;
  $('next').disabled = state.idx === n - 1;
  text('which', 'F' + (state.idx + 1) + ' / ' + n);
  const inputIndex = s.order === 'scan' ? j : state.idx;
  const prefix = 'F' + (state.idx + 1) + ' ↔ B' + (j + 1);
  const context = r.order === 'unknown' ? t(s.order + 'Short') + ' · ' : '';
  text(
    'mapping',
    context +
      prefix +
      l(
        '  ·  Record cell ' + (inputIndex + 1) + '  ·  Front reconstructed as ',
        '  ·  记录第 ' + (inputIndex + 1) + ' 方  ·  还原阅读面 '
      ) +
      textRow(s.reconstructed)
  );
  text('editor', l('Back cell ', '纸背第 ') + (j + 1) + l('', ' 方'));
  text('corresponding', num(r.read[state.idx]) + ' / ' + num(s.reconstructed[state.idx]));
  text('editHint', t(r.order === 'unknown' ? 'cantEdit' : 'editHelp'));
  $('undo').disabled = !state.hist.length || r.order === 'unknown';
  const positions = $('positions');
  positions.replaceChildren();
  const posNames = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
  for (const d of pairList.slice(0, r.dots)) {
    const has = mark(s.seen[j], d);
    const discrepancy = s.changes.find((v) => v.backCell === j + 1 && v.backSite === d);
    const pick = btn(
      String(d),
      () => {
        if (r.order === 'unknown') return;
        const copy = r.entry.slice();
        copy[inputIndex] ^= 2 ** (d - 1);
        state.hist.push({ value: $('back').value, idx: state.idx });
        if (state.hist.length > 80) state.hist.shift();
        $('back').value = /^[\u2800-\u28ff]+$/u.test($('back').value) ? symbols(copy) : textRow(copy);
        state.custom = true;
        render();
        $('pos' + d).focus({ preventScroll: true });
      },
      discrepancy?.type || ''
    );
    pick.id = 'pos' + d;
    const desc =
      t(posNames[d - 1] + 'Pos') +
      ' · ' +
      d +
      ' · ' +
      t(has ? 'marked' : 'unmarked') +
      (discrepancy ? ' · ' + t(discrepancy.type) : '');
    pick.title = desc;
    pick.setAttribute('aria-label', desc);
    rated(pick, has);
    pick.disabled = r.order === 'unknown';
    positions.append(pick);
  }
  difference(s);
}
function difference(s) {
  const diff = $('diff');
  diff.replaceChildren();
  show('first', s.changes.length > 0);
  const count = s.changes.length;
  show('diffCount', count > 0);
  text('diffCount', '');
  diff.removeAttribute('tabindex');
  if (s.changes.length) {
    const table = el('table'),
      head = el('thead'),
      cols = el('tr'),
      body = el('tbody');
    for (const k of ['type', 'entry', 'site', 'dot']) {
      const th = el('th', '', t(k));
      th.scope = 'col';
      cols.append(th);
    }
    head.append(cols);
    table.append(head);
    for (const x of s.changes) {
      const sel = x.frontCell === state.idx + 1;
      const row = el('tr', sel ? 'selected' : '');
      const p = el('td');
      const jump = btn(
        'B' + x.backCell + ' · ' + x.backSite,
        () => {
          focusCell(x.frontCell - 1);
          $('pos' + x.backSite).disabled ? $('back-' + state.idx).focus() : $('pos' + x.backSite).focus();
        },
        'link'
      );
      p.append(jump);
      row.append(
        el('td', '', t(x.type)),
        el('td', '', String(x.inputCell)),
        p,
        el('td', '', 'F' + x.frontCell + ' · ' + x.frontDot)
      );
      body.append(row);
    }
    table.append(body);
    table.setAttribute('aria-label', t('differences'));
    diff.append(table);
    const tr = body.querySelector('.selected'),
      more = diff.scrollHeight > diff.clientHeight;
    const total = l(
      count + (count === 1 ? ' difference' : ' differences') + ' in back scan order',
      '按纸背从左往右，共 ' + count + ' 处差异'
    );
    text('diffCount', total + (more ? l(' · Scroll for all rows', ' · 滚动查看全部') : ''));
    if (more) {
      diff.tabIndex = 0;
      diff.scrollTop = tr
        ? diff.scrollTop +
          tr.getBoundingClientRect().top -
          diff.getBoundingClientRect().top -
          head.getBoundingClientRect().height
        : 0;
    }
  } else diff.append(el('p', '', t('emptyDiff')));
  const fits = s.fits.length ? t('fit') + l(' — ', '　') + s.fits.map(t).join(l(' / ', '、')) : t('none');
  text('fits', fits);
}
