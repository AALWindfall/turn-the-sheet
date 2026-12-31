// SPDX-License-Identifier: Apache-2.0
import { lesson, lessonStatus, lessonView, readerFolder } from './lesson-view.mjs';
import { inspection } from './inspection.mjs';
import { referenceCode } from './reference.mjs';
import { archive } from '../lab-archive.mjs';
import { compare, question } from './map.mjs';
import { parse, encode, evidenceFiles } from './files.mjs';
import { say, show, showOrder, describe, reader } from './render.mjs';
import { worksheet, fixtures, gitQuestion } from './targets.mjs';

const id = k => document.getElementById(k);
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const kit = JSON.parse(id('data').textContent);
const data = { images: Object.fromEntries(Object.entries(kit.images).map(([k, v]) => [k, bytes(v)])),
  policy: bytes(kit.policy) };
const workerURL = URL.createObjectURL(new Blob([bytes(kit.worker)], { type: 'text/javascript' }));
const samples = {
  crlf: ['CRLF fixtures', 'trialatlas', false],
  git: [gitQuestion, 'trialatlas', false],
  none: ['quokka', 'trialatlas', false],
  alias: ['CRLF fixtures', 'mirror', false],
  slate: [worksheet, 'slate', true],
};
const translations = Array.from(document.querySelectorAll('[data-zh]')).map(e => [e, e.textContent]);
let current, mode, example = 'crlf', companion, windowsFirst, scope;
let message, exerciseReport;
let draft = false, byteLimit = 1200, marks, focusLesson = false;

function job(timeout) {
  let worker, timer;
  const cancel = () => {
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
  };
  function start(input, finish) {
    cancel();
    try {
      const active = worker = new Worker(workerURL);
      const complete = (result, issue) => {
        if (worker !== active) return;
        cancel();
        finish(result, issue);
      };
      worker.onmessage = e => complete(e.data.result, e.data.issue);
      worker.onerror = () => complete(null);
      timer = setTimeout(() => complete(null, { code: 'timeout' }), timeout);
      worker.postMessage(input);
    } catch {
      cancel();
      finish(null);
    }
  }
  return { start, cancel };
}
const searches = job(20000), audit = inspection(job(45000));
const warning = words => {
  message = words;
  id('warning').textContent = words ? say(...words) : '';
  id('warning').hidden = !words;
};
const status = (key, r) => {
  exerciseReport = r;
  id(key).textContent = r ? describe(r) : '';
  id(key).className = r ? r.ok ? 'pass' : 'fail' : '';
};
function selected() { return mode === 'only' ? current.only : current.full; }
function fill() {
  id('view').value = JSON.stringify(selected().paired, null, 2);
  id('damage').disabled = !selected().paired.rows.length;
  status('verdict');
}
function choose(next) {
  if (!current) return;
  mode = next;
  marks = undefined;
  show(current, mode);
  lesson(current, mode, byteLimit);
  fill();
}
function setSample(key, start = key === 'slate' ? 'paired' : 'first') {
  byteLimit = 1200;
  example = key;
  scope = key === 'slate' ? 'slate' : 'skills';
  id('cut').value = '2';
  [id('query').value, companion, windowsFirst] = samples[key];
  execute(start);
}
function mark() {
  for (const button of id('examples').children)
    button.setAttribute('aria-pressed', example === button.dataset.case);
}
function invalidate(keepLesson = false) {
  lessonStatus(keepLesson, keepLesson);
  marks = undefined;
  searches.cancel();
  current = undefined;
  id('results').hidden = true;
  id('view').value = '';
  id('proof').textContent = '';
  warning('');
}
function execute(start = 'first') {
  invalidate(companion === 'slate' && question(id('query').value) === worksheet);
  mark();
  draft = false;
  showOrder(companion, windowsFirst);
  const query = question(id('query').value);
  if (!query) {
    warning(['Enter a question of 1 to 4,096 UTF-8 bytes.', '请填写 1 到 4096 字节的有效问题。']);
    return;
  }
  id('query').value = query;
  id('proof').textContent = say('Searching and verifying…', '正在检索并验证…');
  if (companion === 'slate' && [worksheet, fixtures].includes(query)) scope = query === worksheet ? 'slate' : 'skills';
  searches.start({ kind: 'live', data, query, companion, windowsFirst, scope, byteLimit: query === worksheet && companion === 'slate' ? byteLimit : 1200 }, answer => {
    id('proof').textContent = '';
    if (!answer) {
      lessonStatus(false);
      focusLesson = false;
      warning(['Search stopped. Use a current browser and include a searchable word, such as fixtures.',
        '检索未完成。请使用新版浏览器，并输入有效检索词，例如 fixtures。']);
      return;
    }
    current = answer;
    choose(start);
    id('results').hidden = false;
    if (focusLesson && !id('lesson').hidden) {
      id('lesson-title').focus({ preventScroll: true });
      id('lesson').scrollIntoView({ block: 'start' });
    }
    focusLesson = false;
  });
}

id('examples').onclick = e => {
  if (!e.target.dataset.case) return;
  focusLesson = e.target.dataset.case === 'slate';
  setSample(e.target.dataset.case);
};
const initialMode = () => companion === 'slate' && question(id('query').value) === worksheet ? 'paired' : 'first';
id('search').onsubmit = e => { e.preventDefault(); execute(initialMode()); };
id('query').oninput = () => {
  invalidate();
  example = '';
  draft = true;
  mark();
  id('proof').textContent = say('Run the edited question', '请重新检索');
  focusLesson = false;
};
id('swap').onclick = () => { windowsFirst = !windowsFirst; execute(initialMode()); };
id('cut').onchange = () => {
  if (!current) return;
  marks = undefined;
  reader(current, mode);
  lesson(current, mode, byteLimit);
};
id('lesson').onclick = event => {
  if (!current || id('lesson').hidden) return;
  const button = event.target.closest('button');
  if (!button) return;
  const { first, limit, action } = button.dataset;
  if (button.dataset.marks) {
    marks = marks === button.dataset.marks ? undefined : button.dataset.marks;
    lesson(current, mode, byteLimit, marks);
  } else if (action === 'more') {
    id('cut').value = button.dataset.rank;
    id('cut').onchange();
  } else if (action === 'pair') {
    choose('paired');
  } else if (first || action === 'order') {
    if (first && mode === 'paired' && windowsFirst === (first === 'windows')) return;
    windowsFirst = first === 'windows';
    execute('paired');
  } else if (limit || action === 'short' || action === 'full') {
    if (limit && Number(limit) === byteLimit && mode !== 'first') return;
    byteLimit = limit ? Number(limit) : action === 'short' ? 1199 : 1200;
    execute(mode === 'only' ? 'only' : 'paired');
  }
};
id('other').onclick = () => {
  id('query').value = current.query === worksheet ? fixtures : worksheet;
  focusLesson = id('query').value === worksheet;
  execute(initialMode());
  if (!focusLesson) id('query').focus();
};
id('modes').onclick = e => {
  const button = e.target.closest('button');
  if (button && button.dataset.mode !== mode) choose(button.dataset.mode);
};
id('switch').onclick = () => {
  const next = id('switch').dataset.next;
  if (next === 'git') {
    setSample('git', 'paired');
    id('examples').querySelector('[data-case="git"]').focus({ preventScroll: true });
  } else choose(next);
};
// Move keyboard focus without replacing a shareable worksheet URL with #hits.
id('evidence').onclick = event => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.button) return;
  const first = id('hits').querySelector('.hit summary');
  if (!first) return;
  event.preventDefault();
  first.focus({ preventScroll: true });
  first.scrollIntoView({ block: 'center' });
};
id('locate').onclick = () => {
  const target = id('hits').querySelector('mark');
  if (!target) return;
  const row = target.closest('details');
  row.open = true;
  row.querySelector('summary').focus({ preventScroll: true });
  target.scrollIntoView({ block: 'center' });
};
id('restore').onclick = fill;
id('view').oninput = () => status('verdict');
function judge() {
  try {
    status('verdict', compare(selected().reference, parse(id('view').value)));
  } catch {
    exerciseReport = 'invalid';
    id('verdict').textContent = say('Use valid JSON with unique keys and integer offsets.', '请检查 JSON 格式、重复键和整数偏移量。');
    id('verdict').className = 'fail';
  }
}
id('judge').onclick = judge;
function demonstrate(change) {
  const view = structuredClone(selected().paired);
  change(view);
  id('view').value = JSON.stringify(view, null, 2);
  judge();
}
id('damage').onclick = () => demonstrate(view => { view.rows[0].excerpt += '!'; });
id('omit').onclick = () => demonstrate(view => { view.sources.pop(); });

const utf8 = new TextEncoder();
// Save the original search hit, even when the simulated view omitted a receipt.
// Never take a row from the editable host JSON or from a private file check.
id('hits').onclick = event => {
  const rank = Number(event.target.dataset.hit);
  if (!current || !Number.isSafeInteger(rank) || rank < 1) return;
  const run = selected();
  const { hits, receipts } = run.reference.response;
  const hit = hits[rank - 1];
  if (!hit) return;
  const pair = run.pairs[receipts.findIndex(r => r.receiptId === hit.receiptId)];
  if (!pair) return;
  const files = [
    { name: 'stdout.json', data: encode(hit) },
    { name: 'image.v5', data: pair.image },
    { name: 'receipt.json', data: pair.bundle },
    { name: 'LICENSE', data: bytes(kit.LICENSE) },
    { name: 'NOTICE', data: bytes(kit.NOTICE) },
    { name: 'README.txt', data: utf8.encode(
      'Turn the Sheet / One search hit\nKeep this local. The export includes your query.\n' +
      'stdout.json is the unedited hit from Receipt map, serialized as JSON.\n' +
      'Use Check my files in Quote-check.html or a trusted review.mjs from Turn the Sheet.\n' +
      'For the original ZIP use node review.mjs --quote HIT.zip (version 1.13+).\n' +
      'From Node.js 22.13+ run the following with DIR set to your extracted folder.\n' +
      'node review.mjs --quote DIR/stdout.json DIR/image.v5 DIR/receipt.json\n' +
      'Use the full capture and its separately kept digest to check order or omissions.\n') },
  ];
  download(archive(files, 'hit'), 'sheet-hit-' + rank + '-' + run.digest.slice(0, 10) + '.zip');
};

id('download').onclick = () => saveSearch();
id('save-view').onclick = () => saveSearch(Number(id('cut').value));
function saveSearch(top) {
  if (!current) return;
  const run = selected();
  const display = top ? lessonView(current, mode, top)?.display : mode === 'first' ? run.initial : run.paired;
  if (!display) return;
  const files = evidenceFiles(run.reference, run.pairs);
  for (const [name, view] of [['display', display],
    ['first', run.initial], ['paired', run.paired]]) files.push({ name: name + '.json', data: encode(view) });
  for (const name of ['LICENSE', 'NOTICE']) files.push({ name, data: bytes(kit[name]) });
  files.push({ name: 'README.txt', data: utf8.encode(
    'Turn the Sheet / Receipt map\nPrivate search data. Retain the original capture digest separately.\n' +
    'Use a trusted review.mjs from Turn the Sheet 1.12.0 or later with Node.js 22.13+.\n' +
    'https://github.com/AALWindfall/turn-the-sheet\n' +
    'For an original ZIP use Receipt-map.html or node review.mjs FILE.zip REFERENCE (version 1.13+).\n' +
    'Use the reference you saved independently. The following examples assume extraction.\n' +
    (top ? 'Worksheet exercise. The reader got only the prefix in display.json.\n' +
      'Recheck the independently chosen row budget and the separately saved digest.\n' +
      'node review.mjs DIRECTORY CAPTURE_SHA256 --top ' + top + ' --worksheet\n' +
      'Remove --worksheet to check delivery alone. No simulated observations are included.\n' :
      'Use Check my files on Receipt-map.html or run node review.mjs DIRECTORY CAPTURE_SHA256\n' +
      'First-only ID lists are incomplete. Try paired.json as display.json.\n') +
    'The capture and the exported files cannot establish their own origin.\n') });
  const name = top ? readerFolder(top, run.digest) : 'sheet-' + mode + '-' + run.digest.slice(0, 10);
  download(archive(files, 'map'), name + '.zip');
}
function download(blob, name) {
  const a = document.createElement('a');
  a.download = name;
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 15000);
}

// The reference comes from the search, never from the downloaded bytes.
id('check-all').onclick = () => {
  if (current) audit.open(referenceCode(selected().digest));
};
function keyForView() {
  if (!current || id('lesson').hidden || mode === 'first') return;
  return referenceCode(selected().digest, Number(id('cut').value), true);
}
id('check-view').onclick = () => {
  const key = keyForView();
  if (key) audit.open(key);
};
id('copy-key').onclick = async () => {
  const key = keyForView();
  if (!key) return;
  const feedback = id('copied');
  try {
    await navigator.clipboard.writeText(key);
    if (keyForView() === key) feedback.textContent = say('Copied', '已复制');
  } catch {
    if (keyForView() !== key) return;
    const shown = id('lesson-key');
    shown.focus();
    const range = document.createRange();
    range.selectNodeContents(shown);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    feedback.textContent = say('Copy the selected reference.', '请手动复制选中的核对码。');
  }
};

function language(zh) {
  document.documentElement.lang = zh ? 'zh-Hans' : 'en';
  for (const [e, en] of translations) e.textContent = say(en, e.dataset.zh);
  id('lang').lang = zh ? 'en' : 'zh-Hans';
  id('lang').textContent = zh ? 'English' : '中文';
  id('quote').hash = zh ? 'files-zh' : 'files-en';
  document.title = say('Turn the Sheet · Which receipt covers this hit?', '翻面核点 · 这张回执对应哪几条？');
  audit.refresh();
  if (message) warning(message);
  if (current) {
    if (exerciseReport === 'invalid') judge();
    else status('verdict', exerciseReport);
    show(current, mode);
    lesson(current, mode, byteLimit, marks);
  } else if (companion) {
    showOrder(companion, windowsFirst);
    if (draft) id('proof').textContent = say('Run the edited question', '请重新检索');
  }
}
id('lang').onclick = () => language(document.documentElement.lang === 'en');
const worksheetHash = () => /^#worksheet(?:-(?:zh|en))?$/.test(location.hash);
const auditHash = () => /^#audit(?:-(?:zh|en))?$/.test(location.hash);
language(/^#(?:(?:worksheet|audit)-)?zh$/.test(location.hash) ||
  (!/^#(?:(?:worksheet|audit)-)?en$/.test(location.hash) && /^zh/i.test(navigator.language)));
if (auditHash()) {
  // Keep a direct reader link stationary as public examples finish below it.
  history.scrollRestoration = 'manual';
  id('main').prepend(id('audit'));
  audit.open();
}
setSample(worksheetHash() ? 'slate' : 'crlf');
window.addEventListener('hashchange', () => {
  if (!auditHash() && !worksheetHash()) return;
  if (location.hash.endsWith('-zh') || location.hash.endsWith('-en')) language(location.hash.endsWith('-zh'));
  if (auditHash()) return audit.open();
  if (id('lesson').hidden) {
    focusLesson = true;
    setSample('slate');
  } else {
    id('lesson-title').focus({ preventScroll: true });
    id('lesson').scrollIntoView({ block: 'start' });
  }
});
