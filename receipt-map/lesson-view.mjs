// SPDX-License-Identifier: Apache-2.0
import { compare } from './map.mjs';
import { readWorksheet, practice, passage, required } from './lesson.mjs';
import { worksheet, reading } from './targets.mjs';
import { say } from './render.mjs';
import { referenceCode } from './reference.mjs';

const id = name => document.getElementById(name);
const put = (name, text) => { id(name).textContent = text; };
const el = (tag, text) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
};
const budget = document.querySelector('.budget');
const isLesson = data => data?.companion === 'slate' && data.query === worksheet;

export function lessonView(data, mode, top) {
  if (!isLesson(data) || mode === 'first') return null;
  const run = mode === 'only' ? data.only : data.full;
  const display = { ...run.paired, rows: run.paired.rows.slice(0, top) };
  const delivery = compare(run.reference, display, top);
  if (!delivery.ok) return null;
  return { display, delivery };
}

function showCells(pair, marks) {
  const cells = id('cells');
  cells.replaceChildren();
  for (let index = 1; index <= practice.back.split(' ').length; index++) {
    const side = pair ? [pair.left, pair.right].indexOf(index) : -1;
    const cell = el('div'), dots = el('div');
    cell.className = side < 0 ? 'cell' : 'cell selected';
    dots.className = 'dots';
    for (let n = 1; n <= practice.dots; n++) {
      const dot = el('i');
      if (side >= 0 && pair.site === n) {
        dot.className = 'ask';
        if (marks) dot.dataset.mark = marks[side];
      }
      dots.append(dot);
    }
    cell.append(dots, el('span', index));
    cells.append(cell);
  }
}

function lineUp(run, top, rank) {
  const queue = id('lineup');
  queue.replaceChildren();
  for (const [i, hit] of run.reference.response.hits.entries()) {
    const seen = i < top, rule = i + 1 === rank;
    const item = el('li');
    item.dataset.seen = String(seen);
    item.dataset.rule = String(rule);
    const source = hit.imageId === 'slate' ? say('Sheet', '练习') : 'Windows';
    item.append(el('b', '#' + (i + 1)), el('span', rule ? say('Rule', '规则') : source),
      el('small', seen ? say('Read', '已读') : say('Skipped', '未读')));
    queue.append(item);
  }
}

const outcomes = {
  scan: ['Fits a left-to-right scan.', '与从左到右的抄录一致。'],
  punch: ['Fits a right-to-left punch log.', '与从右到左的压写顺序一致。'],
  conflict: ['Neither order fits. Check the paper again.', '两种顺序都不符，请重新核对。'],
  wait: ['One site is unclear. Wait for another look.', '还有一处看不清，暂缓判断。'],
};

// The example command contains only the generated folder name, digest and
// row count. Never put a query, filename supplied by a user or JSON in it.
export function readerFolder(top, digest) {
  if (!Number.isSafeInteger(top) || top < 1 || !/^[a-f0-9]{64}$/.test(digest)) throw Error();
  return 'sheet-reader-' + top + '-' + digest.slice(0, 10);
}

export function lessonStatus(active, pending = false) {
  id('intro').hidden = active;
  id('lesson').hidden = !active;
  id('lesson').setAttribute('aria-busy', String(pending));
  if (active && budget.parentNode !== id('lesson-budget')) id('lesson-budget').append(budget);
  if (!active && budget.parentNode !== id('reader')) id('reader').prepend(budget);
  if (!active) {
    put('read-label', say('Read first N raw hits', '读取原始结果前几条'));
    document.title = say('Turn the Sheet · Which receipt covers this hit?', '翻面核点 · 这张回执对应哪几条？');
  }
  if (!active || pending) {
    id('takeaway').open = false;
    id('save-view').disabled = true;
    put('lesson-digest', '');
    put('lesson-command', '');
    put('lesson-key', '');
    put('zip-command', '');
    put('copied', '');
    put('compact-result', '');
    put('simulated', '');
    if (pending) {
      put('instruction', say('Searching both packs…', '正在检索两份资料…'));
      put('meaning', '');
      put('teacher', practice.back);
      id('next-test').setAttribute('aria-disabled', 'true');
      put('lesson-proof', '');
      put('met', '');
      id('lineup').replaceChildren();
      id('exercise').hidden = true;
      showCells();
    }
  }
}

export function lesson(data, mode, limit, marks) {
  const active = isLesson(data);
  lessonStatus(active);
  if (!active) return;
  put('read-label', say('Hit limit', '读取前几条'));
  document.title = say('Turn the Sheet · Which two spots should I check?', '翻面核点 · 该核对纸上的哪两处？');
  const top = Number(id('cut').value);
  const run = mode === 'only' ? data.only : data.full;
  const view = lessonView(data, mode, top);
  const { state, bytes, pair, simulated } = view ? readWorksheet(view.display.rows, marks) : { state: 'ids' };
  // Diagnostic rank comes from the complete search. The request sees only the displayed rows.
  const { rank } = reading(passage, run.reference.response.hits);
  id('lesson').dataset.state = state;
  put('copied', '');
  put('teacher', practice.back);
  for (const button of document.querySelectorAll('[data-first]')) {
    const active = mode !== 'only' && (button.dataset.first === 'windows') === data.windowsFirst;
    button.setAttribute('aria-pressed', active);
  }
  for (const button of document.querySelectorAll('[data-limit]'))
    button.setAttribute('aria-pressed', Number(button.dataset.limit) === limit);
  lineUp(run, view ? top : 0, rank);
  id('lesson-budget').hidden = !view;
  id('takeaway').hidden = !view;
  id('save-view').disabled = !view;
  id('exercise').hidden = !pair;
  for (const button of id('marks').children) {
    const values = button.dataset.marks.split('').map(m => m === '1' ? say('dent', '有凹痕') :
      m === '0' ? say('no dent', '无凹痕') : say('unclear', '看不清'));
    button.setAttribute('aria-pressed', button.dataset.marks === marks);
    button.setAttribute('aria-label', button.textContent + ' · ' + values.join(say(' then ', '、')));
  }
  id('marks').setAttribute('aria-label', say('Simulated observation, left to right', '模拟观察，从左到右'));
  id('next-test').removeAttribute('aria-disabled');
  showCells(pair, marks);
  put('simulated', simulated ? say(...outcomes[simulated]) : '');
  const next = (action, en, zh) => {
    const button = id('next-test');
    button.dataset.action = action;
    if (action === 'more') button.dataset.rank = String(rank);
    else delete button.dataset.rank;
    put('next-test', say(en, zh));
    if (document.activeElement === button) button.scrollIntoView({ block: 'nearest' });
  };
  if (!view) {
    put('lesson-digest', '');
    put('lesson-command', '');
    put('lesson-key', '');
    put('zip-command', '');
    put('compact-result', say('Wait · the reader needs the text', '暂缓核对 · 读取器需要原文'));
    put('lesson-proof', say('No paired text in this view', '当前展示没有配对的原文'));
    put('instruction', say('The host sent IDs only', '宿主只发了编号'));
    put('meaning', say('Give the reader text with its own receipt for each source.',
      '请把每份资料的命中原文和相应回执一起交给读取器。'));
    next('pair', 'Pair both receipts', '附上两张回执');
    return;
  }
  const n = view.delivery.matched, count = view.delivery.sources.length;
  put('lesson-proof', say((count === 1 ? '1 receipt verified' : count + ' receipts verified') + ' · ' + n + '/' + n + ' rows matched',
    count + ' 张回执验证通过 · ' + n + '/' + n + ' 条交付匹配'));
  put('lesson-digest', run.digest);
  const folder = readerFolder(top, run.digest);
  const key = referenceCode(run.digest, top, true);
  put('lesson-key', key);
  put('zip-command', 'node review.mjs ' + folder + '.zip ' + key);
  put('lesson-command', 'node review.mjs ' + folder + ' ' + run.digest + ' --top ' + top + ' --worksheet');
  const complete = state === 'ask';
  put('compact-result', complete ? say('Ask about cells ' + pair.left + ' and ' + pair.right,
    '可以提问 · 核对第 ' + pair.left + ' 格和第 ' + pair.right + ' 格') :
    state === 'missed' ? say('Wait · rule at #' + rank + ', reader stops at #' + top,
      '暂缓核对 · 规则在第 ' + rank + ' 条，只读到第 ' + top + ' 条') :
    state === 'short' ? say('Wait · one byte short', '暂缓核对 · 规则还差一个字节') :
      say('Wait · unreadable rule', '暂缓核对 · 规则无法解析'));
  put('met', bytes === undefined ? say('Invalid rule', '规则无效') :
    say(bytes + '/' + required + ' rule bytes', '规则 ' + bytes + '/' + required + ' 字节'));
  id('met').className = complete ? 'pass' : 'fail';
  if (state === 'missed') {
    put('instruction', say('The reader missed the rule', '读取器没看到规则'));
    put('meaning', say('The rule is hit #' + rank + '. The reader stops at #' + top + '. The assistant waits.',
      '规则在第 ' + rank + ' 条，读取器只看前 ' + top + ' 条。暂停发送核对请求。'));
    if (data.windowsFirst && mode === 'paired') next('order', 'Put the worksheet first', '把练习放在前面');
    else next('more', 'Read through hit #' + rank, '读到第 ' + rank + ' 条');
  } else if (state === 'short') {
    put('instruction', say('One byte short', '只差一个字节'));
    put('meaning', say('Hit #' + rank + ' closes the inner table. The final } is missing, so the reader waits.',
      '第 ' + rank + ' 条末尾的 } 只封闭了内层表格，规则还差最后一个 }。暂缓核对。'));
    next('full', 'Search with 1,200 bytes', '按 1,200 字节重新检索');
  } else if (complete) {
    put('instruction', say('Check cells ' + pair.left + ' and ' + pair.right, '请核对第 ' + pair.left + ' 格和第 ' + pair.right + ' 格'));
    put('meaning', say('Back facing you, top edge up. Count from the left. Is there a dent at the upper left of each marked cell?',
      '纸背朝向你，顶边朝上，从左数。请依次查看两格的左上角，各有没有凹痕？'));
    next('short', 'Try one byte less', '试试少一个字节');
  } else {
    put('instruction', say('Rule unreadable', '规则无法解析'));
    put('meaning', say('Check the original result before proceeding.', '请先核对原文。'));
    next('full', 'Search again', '重新检索');
  }
}
