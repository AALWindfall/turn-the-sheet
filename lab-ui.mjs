// SPDX-License-Identifier: Apache-2.0
import { labels, errors } from './lab-copy.mjs';
import { byId as $, entry, passage, edit, collect } from './lab-editor.mjs';
import { preview, results } from './lab-view.mjs';
import { archive } from './lab-archive.mjs';

const assets = JSON.parse($('assets').textContent);
const utf8 = new TextEncoder();
const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const sources = ['windows', 'sheet', 'local'];
const state = { cases: [], key: '', serial: 0 };
const t = (en, zh) => chinese ? zh : en;
let chinese = /^zh\b/i.test(navigator.language);
let pending, finished, fault, workerUrl;
const total = (q) => q.limits.length * 2 * q.cases.length;
const isLocal = () => state.key === 'local';
const status = (s) => { $('status').textContent = s; };

function download(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.hidden = true;
  document.body.append(a);
  try {
    a.click();
  } finally {
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

function saveRun() {
  if (!finished?.answer.report) return;
  try {
    const { answer, questions } = finished;
    const { saved, exports, author, report } = answer;
    const readme = [
      'Turn the Sheet ' + assets.version + ' | Local search lab',
      'https://github.com/AALWindfall/turn-the-sheet',
      'Private. Includes questions, quoted text, principal and policy.',
      'Keep a separately approved report SHA-256, plan, image and policy.',
      'A digest in the same archive cannot establish its origin.',
      'Use the matching project revision and locked root and study dependencies.',
      'Extract to a new check directory under that project.',
      isLocal() ? 'Add the original inputs as image.v5 and policy.json. They were not copied.' :
        'The original public image and policy are included.',
      '',
      'cd check',
      'node ../pin-passages.mjs image.v5 policy.json questions.json --check plan.json',
      'node ../read-window.mjs image.v5 policy.json plan.json ' +
        (report.strict ? '--require-all ' : '') + '--recheck run APPROVED_REPORT_SHA256',
      '',
      'Replace APPROVED_REPORT_SHA256 with your independently saved 64 hex digits.',
      'Exit 0 means the plan passed. Exit 1 means a completed check held the upgrade.',
      'Exit 2 means the check could not finish. Require the full receipt count.',
      'Expected searches = ' + report.searches,
      'Recorded decision = ' + (report.accepted ? 'pass' : 'hold'),
      'See LAB.md for the optional adapter review after rechecking.', '',
      'Reader files at build time (SHA-256)',
      ...Object.entries(assets.readers).map(([path, digest]) => digest + '  ' + path), '',
    ].join('\n');
    const files = [
      { name: 'README.txt', data: utf8.encode(readme) },
      { name: 'questions.json', data: utf8.encode(JSON.stringify(questions, null, 2) + '\n') },
      { name: 'plan.json', data: author.raw },
      { name: 'run/report.json', data: saved },
      ...exports,
    ];
    if (!isLocal()) files.push(
      { name: 'image.v5', data: decode(assets[state.key].image) },
      { name: 'policy.json', data: decode(assets.policy) },
      { name: 'NOTICE', data: decode(assets.notice) },
      { name: 'LICENSE', data: decode(assets.license) },
    );
    download('search-evidence-' + answer.digest.slice(0, 12) + '.zip', archive(files));
  } catch {
    showError({ error: 'SAVE' });
  }
}

function prompt() {
  const q = collect(state);
  const valid = [...$('form').querySelectorAll('input[type=number]:enabled')].every((n) => n.validity.valid);
  $('run').textContent = $('runEdits').textContent = finished && !finished.answer.report
    ? t('Run checked plan', '运行已核计划') : t('Run both versions', '运行两版检索');
  const n = q.cases.length, k = q.limits.length;
  $('cost').textContent = valid ? t(
    n + (n === 1 ? ' check' : ' checks') + ' × ' + k + (k === 1 ? ' limit' : ' limits') + ' × 2 versions = ' + total(q) + ' searches',
    n + ' 道题 × ' + k + ' 档 × 2 个版本 = ' + total(q) + ' 次检索') :
    t('Use whole numbers within the limits.', '请在允许范围内填写整数。');
  $('criterion').textContent = $('strict').checked ?
    t('Require a working baseline and every new result, including controls.', '旧版须有有效基准，新版含空白对照在内全部达标。') :
    t('Keep every old pass. A gain cannot offset a loss.', '每道原本通过的题都要保住。新增通过不能抵消丢失。');
  return valid;
}

function updateView() {
  prompt();
  if (finished?.answer.report) {
    results(t, finished.answer, finished.elapsed, (amount) => {
      const former = Number($('after').value);
      const before = Number($('before').value);
      const extra = Number($('trial').value);
      $('after').value = String(amount);
      $('trial').value = [former, extra].find((v) => v && v !== before && v !== amount) || '';
      clearResult();
      launch(false);
    }, saveRun, isLocal(), assets.version);
  } else {
    preview(t, collect(state), finished?.answer, () => {
      if (finished) download('plan.json', new Blob([finished.answer.author.raw], { type: 'application/json' }));
    });
  }
}

function showError(issue) {
  fault = issue;
  const box = $('error');
  box.hidden = !issue;
  if (!issue) {
    box.textContent = '';
    return;
  }
  let prefix = issue.caseNumber ? t('Question ', '问题 ') + issue.caseNumber + ' · ' : '';
  if (issue.passage) prefix += t('Passage ', '原文 ') + issue.passage + ' · ';
  if (issue.version) prefix += 'Tools ' + issue.version + t(' · top ', ' · 前 ') + issue.limit + t(' · ', ' 条 · ');
  box.textContent = prefix + t(...(Object.hasOwn(errors, issue.error) ? errors[issue.error] : errors.WORKER));
}

function progress(job) {
  $('meter').hidden = !job;
  $('stop').hidden = !job;
  $('run').hidden = $('inspect').hidden = !!job;
  $('runEdits').disabled = $('inspectEdits').disabled = !!job;
  if (!job) return;
  const p = job.progress;
  $('working').textContent = p ? t('Verified ', '已核验 ') + p.done + ' / ' + p.total +
    ' · Tools ' + p.version + t(' · top ', ' · 前 ') + p.limit + t('', ' 条') :
    t('Checking files, access and passages…', '正在检查文件、权限和原文…');
  $('progress').max = p?.total || 1;
  $('progress').value = p?.done || 0;
}

function cancel(completed = false) {
  if (!pending) return;
  const { worker, clock } = pending;
  pending = undefined;
  clearTimeout(clock);
  if (worker && !completed) {
    // Disconnect the UI now. Let a normal cancellation finish the current
    // search and discard the evidence, with a fallback for blocked work.
    const cleanup = setTimeout(() => worker.terminate(), 3000);
    worker.onmessage = ({ data }) => {
      if (data.cancelled || data.answer) clearTimeout(cleanup);
    };
    worker.onerror = (event) => { event.preventDefault(); clearTimeout(cleanup); };
    worker.onmessageerror = null;
    worker.postMessage({ cancel: true });
  }
  progress(null);
}

function clearResult() {
  const stale = pending || finished;
  cancel();
  finished = undefined;
  showError(null);
  if (stale) status(t('Inputs changed. Run again for a current result.', '输入有变化，已清除上次结果，请重新运行。'));
  updateView();
}

function complete(job, answer) {
  if (pending !== job) return;
  if (answer.error === 'TIME' || answer.error === 'WORKER') job.worker?.terminate();
  cancel(true);
  if (answer.error) {
    showError(answer);
    if (answer.caseNumber && !answer.version) $('editor').open = true;
    $('error').focus();
    return;
  }
  $('editor').open = false;
  finished = { answer, elapsed: performance.now() - job.start, questions: job.questions };
  updateView();
  status($('outhead').textContent);
  $('answer').focus({ preventScroll: true });
  const box = $('answer').getBoundingClientRect();
  if (box.top < 0 || box.top > innerHeight * .47) $('answer').scrollIntoView({ block: 'start' });
}

async function launch(inspect) {
  if (pending) return;
  // If the reviewer inspected a plan, bind the run to its exact bytes.
  // An input event clears this choice before the next run.
  const expectedPlan = !inspect && finished && !finished.answer.report
    ? finished.answer.author.planHash : undefined;
  clearResult();
  if (!prompt()) {
    showError({ error: 'FORMAT' });
    $('error').focus();
    return;
  }
  const questions = collect(state);
  const job = { questions, start: performance.now() };
  pending = job;
  progress(job);
  status($('working').textContent);
  $('stop').focus({ preventScroll: true });
  const stopAt = $('stop').getBoundingClientRect();
  if (stopAt.top < 0 || stopAt.bottom > innerHeight) $('stop').scrollIntoView({ block: 'center' });
  job.clock = setTimeout(() => complete(job, { error: 'TIME' }), 120000);
  let image, policy;
  if (isLocal()) {
    const a = $('image').files[0], b = $('policy').files[0];
    if (!a || !b || !a.size || !b.size || a.size > 2 * 1024 * 1024 || b.size > 65536) {
      complete(job, { error: 'FILES' });
      return;
    }
    try {
      [image, policy] = await Promise.all([a, b].map(async (f) => new Uint8Array(await f.arrayBuffer())));
    } catch {
      complete(job, { error: 'FILES' });
      return;
    }
  } else {
    image = decode(assets[state.key].image);
    policy = decode(assets.policy);
  }
  if (pending !== job) return;
  try {
    workerUrl ??= URL.createObjectURL(new Blob([decode(assets.worker)], { type: 'text/javascript' }));
    const worker = job.worker = new Worker(workerUrl);
    worker.onmessage = ({ data }) => {
      if (pending !== job) return;
      if (data.progress) {
        job.progress = data.progress;
        progress(job);
      } else complete(job, data.answer);
    };
    worker.onerror = (e) => {
      e.preventDefault();
      complete(job, { error: 'WORKER' });
    };
    worker.onmessageerror = () => complete(job, { error: 'WORKER' });
    worker.postMessage({
      image, policy, questions, expectedPlan, strict: $('strict').checked, inspect, showText: !isLocal(),
    }, [image.buffer, policy.buffer]);
  } catch {
    complete(job, { error: 'WORKER' });
  }
}

function drawEditor() {
  edit(state, t, drawEditor, clearResult);
}
function language() {
  document.documentElement.lang = chinese ? 'zh-Hans' : 'en';
  document.title = 'Turn the Sheet · ' + t(...labels.lab);
  for (const element of document.querySelectorAll('[data-t]')) {
    element.textContent = t(...labels[element.dataset.t]);
  }
  $('language').textContent = t('中文', 'English');
  $('language').lang = t('zh-Hans', 'en');
  $('reset').textContent = isLocal() ? t('Clear my files', '清空我的文件') : t(...labels.reset);
  $('what').textContent = isLocal() ?
    t('Test an approved V5 image. Enter a query and a passage you expect to receive.', '用已审核的 V5 镜像，填写检索问题和要求送达的原文。') :
    state.key === 'windows' ?
    t('Can both versions find the Git rule? Try one hit, then two.', '两版都能找到 Git 换行规则吗？试试取一条和取两条的区别。') :
    t('A teacher needs the rule for checking a Braille worksheet. Try 1,200 bytes, then 1,199.', '老师需要核对盲文练习的规则。先试 1,200 字节，再试 1,199。');
  drawEditor();
  updateView();
  showError(fault);
  progress(pending);
}

function choose(key) {
  cancel();
  finished = undefined;
  fault = undefined;
  status('');
  state.key = key;
  state.serial = 0;
  for (const name of sources) $(name).setAttribute('aria-pressed', String(name === key));
  $('form').reset();
  $('image').value = $('policy').value = '';
  $('mine').hidden = !isLocal();
  const q = isLocal() ? {
    imageId: 'local', principal: 'box:reader', before: 1, after: 1, limits: [1, 2],
    maxExcerptBytes: 1200, cases: [],
  } : assets[key].questions;
  for (const id of ['imageId', 'principal', 'before', 'after']) $(id).value = q[id];
  $('cap').value = q.maxExcerptBytes;
  $('strict').checked = false;
  $('trial').value = q.limits.find((n) => n !== q.before && n !== q.after) || '';
  state.cases = isLocal() ? [entry('Q1')] : q.cases.map((item) => ({
    id: item.id, query: item.query, empty: item.need === 'empty',
    passages: item.need === 'empty' ? [passage()] : item.need.map((p) => ({ ...passage(), ...p })),
  }));
  state.serial = state.cases.length;
  $('editor').open = isLocal();
  language();
}

for (const name of sources) $(name).addEventListener('click', () => {
  if (state.key !== name) choose(name);
});
$('language').onclick = () => { chinese = !chinese; language(); };
$('reset').onclick = () => { choose(state.key); status(t('Reset.', '已重置。')); };
$('form').oninput = clearResult;
$('form').addEventListener('change', (event) => {
  if (event.target.type === 'file') clearResult();
});
$('form').onsubmit = (e) => e.preventDefault();
$('add').onclick = () => {
  if (state.cases.length >= 6) return;
  state.cases.push(entry('Q' + (++state.serial)));
  clearResult();
  drawEditor();
  $('query-' + (state.cases.length - 1)).focus();
};
$('run').onclick = $('runEdits').onclick = () => launch(false);
$('inspect').onclick = $('inspectEdits').onclick = () => launch(true);
$('stop').onclick = () => {
  clearResult();
  status(t('Cancelled. No report was issued.', '已取消，未出具报告。'));
  $('run').focus();
};
window.addEventListener('pagehide', () => {
  cancel();
  if (workerUrl) URL.revokeObjectURL(workerUrl);
  workerUrl = undefined;
  if (isLocal()) choose('local');
});
choose('windows');
