// SPDX-License-Identifier: Apache-2.0
// All variable content is written as text. No query participates in a
// selector, file name, URL, command or HTML fragment.
export const byId = (id) => document.getElementById(id);
export const node = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
};
export function button(label, fn, cls = '') {
  const el = node('button', cls, label);
  el.type = 'button';
  el.addEventListener('click', fn);
  return el;
}
export function makeDetails(label, cls = '') {
  const el = node('details', cls);
  el.append(node('summary', '', label));
  return el;
}
export const passage = () => ({ quote: '', prefix: '', suffix: '', byRank: '', whole: false, crlf: false });
export const entry = (id) => ({ id, query: '', empty: false, passages: [passage()] });

export function edit(state, t, refresh, change) {
  const cases = byId('cases');
  const focus = (id) => {
    change();
    refresh();
    byId(id).focus();
  };
  cases.replaceChildren();
  function field(parent, obj, key, label, id, type = 'textarea') {
    const wrap = node('label');
    const input = node(type === 'textarea' ? 'textarea' : 'input');
    input.id = id;
    if (type === 'textarea') {
      input.rows = key === 'quote' ? 3 : 2;
    } else input.type = type;
    if (type === 'checkbox') {
      wrap.className = 'check';
      input.checked = !!obj[key];
      wrap.append(input, node('span', '', label));
    } else {
      if (type === 'number') {
        input.min = '1';
        input.max = '8';
        input.step = '1';
      } else {
        input.dir = 'auto';
        input.spellcheck = false;
        input.autocomplete = 'off';
      }
      input.value = obj[key] ?? '';
      wrap.append(node('span', '', label), input);
    }
    input.addEventListener('input', () => {
      obj[key] = type === 'checkbox' ? input.checked : input.value;
    });
    parent.append(wrap);
    return input;
  }
  state.cases.forEach((q, i) => {
    const group = node('fieldset');
    group.id = 'q-' + i;
    group.append(node('legend', '', t('Question ', '问题 ') + (i + 1)));
    field(group, q, 'query', t('Search query', '检索问题'), 'query-' + i);
    const silent = field(group, q, 'empty', t('Expect no hits', '预期无命中'), 'empty-' + i, 'checkbox');
    const targets = node('div');
    targets.hidden = q.empty;
    function toggleTargets() {
      targets.hidden = q.empty;
      for (const control of targets.querySelectorAll('input, textarea, button')) control.disabled = q.empty;
    }
    silent.addEventListener('input', toggleTargets);
    q.passages.forEach((piece, j) => {
      const part = node('div', 'passage');
      const suffix = i + '-' + j;
      field(part, piece, 'quote', t('Exact quote ', '指定原文 ') + (j + 1), 'quote-' + suffix);
      field(part, piece, 'whole', t('Require the entire chunk', '要求整个片段'), 'whole-' + suffix, 'checkbox');
      field(part, piece, 'byRank', t('Latest rank (optional)', '最迟名次（可留空）'), 'rank-' + suffix, 'number');
      const more = makeDetails(t('Repeated text or line breaks', '重复文字或换行'));
      more.open = !!(piece.prefix || piece.suffix || piece.crlf);
      field(more, piece, 'prefix', t('Immediately before', '紧邻前文'), 'prefix-' + suffix);
      field(more, piece, 'suffix', t('Immediately after', '紧邻后文'), 'suffix-' + suffix);
      field(more, piece, 'crlf', t('Use CRLF for all three fields', '三处文字均用 CRLF 换行'), 'crlf-' + suffix, 'checkbox');
      part.append(more);
      if (q.passages.length > 1) part.append(button(t('Remove passage ', '移除原文 ') + (j + 1), () => {
        q.passages.splice(j, 1);
        focus('query-' + i);
      }, 'quiet'));
      targets.append(part);
    });
    if (q.passages.length < 4) targets.append(button(t('+ Require one more passage', '＋ 再指定一处原文'), () => {
      q.passages.push(passage());
      focus('quote-' + i + '-' + (q.passages.length - 1));
    }));
    toggleTargets();
    group.append(targets);
    if (state.cases.length > 1) {
      const actions = node('div', 'actions');
      actions.append(button(t('Remove question ', '移除问题 ') + (i + 1), () => {
        state.cases.splice(i, 1);
        focus('query-' + Math.min(state.cases.length - 1, i));
      }, 'quiet'));
      group.append(actions);
    }
    cases.append(group);
  });
  byId('add').hidden = state.cases.length >= 6;
}

export function collect(state) {
  const number = (id) => byId(id).valueAsNumber;
  const limits = [number('before'), number('after')];
  if (byId('trial').value !== '') limits.push(number('trial'));
  return {
    version: 1, imageId: byId('imageId').value, principal: byId('principal').value,
    maxExcerptBytes: number('cap'),
    limits: [...new Set(limits)].sort((a, b) => a - b),
    before: limits[0], after: limits[1],
    cases: state.cases.map(({ id, query, empty, passages }) => ({
      id, query,
      need: empty ? 'empty' : passages.map((p) => {
        const exact = (v) => p.crlf ? v.replaceAll('\n', '\r\n') : v;
        return {
          quote: exact(p.quote),
          ...(p.prefix && { prefix: exact(p.prefix) }),
          ...(p.suffix && { suffix: exact(p.suffix) }),
          ...(p.whole && { whole: true }),
          ...(p.byRank !== '' && { byRank: Number(p.byRank) }),
        };
      }),
    })),
  };
}
