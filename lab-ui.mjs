// SPDX-License-Identifier: Apache-2.0
import { labels, errors, pairQuestions } from './lab-copy.mjs';
import { byId as $, entry, passage, edit, collect } from './lab-editor.mjs';
import { preview, results, orderLine } from './lab-view.mjs';
import { archive } from './lab-archive.mjs';

const assets = JSON.parse($('assets').textContent);
const utf8 = new TextEncoder();
const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const sources = ['windows', 'sheet', 'pair', 'local'];
const isPair = () => state.key === 'pair';
const teacher = () => isPair() && state.teacher;
const imageKey = () => isPair() ? (teacher() ? 'sheet' : 'windows') : state.key;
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
    const unit = imageKey() === 'sheet' ? 'Worksheet' : 'Windows';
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
      ...(answer.scope ? [
        'TWO PACKS | Tools 0.2.5',
        ...answer.scope.checks.map(({ mode, rows, passed }) =>
          (mode === 'visible' ? 'Both packs' : unit + ' only') + ' = ' +
          passed + '/' + rows.length + (passed === rows.length ? ' PASS' : ' HOLD')),
        (2 * author.plan.cases.length) + ' additional searches, ' +
          (3 * author.plan.cases.length) + ' additional receipts.',
        'The included image.v5 is ' + unit + '. Both images use policy.json.',
        'Get the second image ' + (teacher() ? 'windows.v5' : 'files.v5') + ' from the matching project.',
        'From the project root, use the SHA-256 you kept for scope/report.json.',
        'node verify-scope.mjs check APPROVED_SCOPE_SHA256',
        'Or use MCP 0.2.4 over stdio with the same two installations.',
        'node proof.mjs scopes check APPROVED_SCOPE_SHA256',
        'Either command rechecks both reports. Exit 0 means the observations match, including any holds.',
        'Exit 2 means the check could not finish.',
        '',
        unit.toUpperCase() + ' UPGRADE ONLY | Tools 0.2.2 and 0.2.5',
      ] : answer.deferred ? [
        'No scope comparison. The single-pack upgrade needs a working baseline and every new pass.',
        '',
      ] : []),
      'Use your separately approved SHA-256 for run/report.json.',
      'cd check',
      'node ../pin-passages.mjs image.v5 policy.json questions.json --check plan.json',
      'node ../read-window.mjs image.v5 policy.json plan.json ' +
        (report.strict ? '--require-all ' : '') + '--recheck run APPROVED_REPORT_SHA256',
      '',
      'Replace APPROVED_REPORT_SHA256 with your independently saved 64 hex digits.',
      'Exit 0 means the plan passed. Exit 1 means a completed check held the upgrade.',
      'Exit 2 means the check could not finish. Require the full receipt count.',
      'Expected searches = ' + report.searches,
      'Upgrade decision = ' + (report.accepted ? 'pass' : 'hold'),
      ...(report.accepted && report.selected.newPass === author.plan.cases.length ?
        ['', 'Optional from the project root: compare the two orders over MCP. See ORDER.md.',
         ...(answer.scope ? [] : ['Use a trusted second image with the same policy and principal. Replace all OTHER placeholders.']),
         orderLine('APPROVED_REPORT_SHA256', answer.scope?.target),
         'The default order puts the other pack first. Exit 0 passes it, 1 holds it and 2 means incomplete.',
         'See RECEIVE.md to test a separate adapter configuration with PR #4170. Use your own trusted config.'] : []),
      '',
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
      { name: 'image.v5', data: decode(assets[imageKey()].image) },
      { name: 'policy.json', data: decode(assets.policy) },
      { name: 'NOTICE', data: decode(assets.notice) },
      { name: 'LICENSE', data: decode(assets.license) },
    );
    download('search-evidence-' + (answer.scopeDigest ?? answer.digest).slice(0, 12) + '.zip', archive(files));
  } catch {
    showError({ error: 'SAVE' });
  }
}

function prompt() {
  const q = collect(state);
  const valid = [...$('form').querySelectorAll('input[type=number]:enabled')].every((n) => n.validity.valid);
  $('run').textContent = $('runEdits').textContent = finished && !finished.answer.report
    ? t('Run checked plan', '运行已核计划') : isPair() ? t('Compare scopes', '比较检索范围') : t('Run both versions', '运行两版检索');
  const n = q.cases.length, k = q.limits.length;
  $('cost').textContent = valid ? t(
    n + (n === 1 ? ' check' : ' checks') + ' × ' + k + (k === 1 ? ' limit' : ' limits') + ' × 2 versions = ' + total(q) + ' searches',
    n + ' 道题 × ' + k + ' 档 × 2 个版本 = ' + total(q) + ' 次检索') :
    t('Use whole numbers within the limits.', '请在允许范围内填写整数。');
  if (isPair() && valid) $('cost').textContent = t(
    total(q) + ' searches on one pack, then ' + (2 * n) + ' scope checks if every new result passes.',
    '先查单包 ' + total(q) + ' 次。新版每题都通过后，再做 ' + (2 * n) + ' 次范围检查。');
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
    }, saveRun, isLocal(), assets.version, (index) => {
      state.cases[index].query = 'quokka';
      drawEditor();
      clearResult();
      launch(false);
    });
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
    image = decode(assets[imageKey()].image);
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
    const other = isPair() ? decode(assets[teacher() ? 'windows' : 'sheet'].image) : undefined;
    worker.postMessage({
      image, policy, other, questions, expectedPlan, strict: $('strict').checked, inspect, showText: !isLocal(),
    }, other ? [image.buffer, policy.buffer, other.buffer] : [image.buffer, policy.buffer]);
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
  $('taskSwitch').hidden = !isPair();
  if (teacher()) {
    $('taskSwitch').textContent = t('Switch to the Windows task', '切换到 Windows 任务');
    document.querySelector('.hero h1').textContent = t('Will the teacher see the rule?', '老师能看到那条规则吗？');
    document.querySelector('.hero p').textContent = t(
      'A teacher’s assistant reads the first two results. It needs a Braille rule and should leave a Git question unanswered. Both packs stay mounted.',
      '老师的助手只读前两条结果。它需要找到盲文规则，遇到 Git 问题则应留空。两份资料始终挂载。');
  } else if (isPair()) {
    $('taskSwitch').textContent = t('Switch to the teacher’s task', '切换到老师的任务');
    document.querySelector('.hero h1').textContent = t('Which pack answered?', '是哪份资料回答了问题？');
    document.querySelector('.hero p').textContent = t(
      'A Windows assistant can search two packs. It should find two Git instructions and leave a Braille question unanswered.',
      '一个 Windows 助手能读两份资料。它应该找回两条 Git 说明，碰到盲文问题时不应返回结果。');
  }
  $('what').textContent = teacher() ?
    t('Search both packs, then just the worksheet. Keep the questions and limits fixed.',
      '先查两份资料，再只查盲文练习。问题和上限保持不变。') : isPair() ?
    t('Keep both packs mounted. Compare searching both with asking for Windows alone.',
      '保留两个挂载，分别试试检索全部资料和只查 Windows。') : isLocal() ?
    t('Test an approved V5 image. Enter a query and a passage you expect to receive.', '用已审核的 V5 镜像，填写检索问题和要求送达的原文。') :
    state.key === 'windows' ?
    t('Can both versions find the Git rule? Try one hit, then two.', '两版都能找到 Git 换行规则吗？试试取一条和取两条的区别。') :
    t('A teacher needs the rule for checking a Braille worksheet. Try 1,200 bytes, then 1,199.', '老师需要核对盲文练习的规则。先试 1,200 字节，再试 1,199。');
  drawEditor();
  updateView();
  showError(fault);
  progress(pending);
}

function choose(key, useSheet = true) {
  cancel();
  finished = undefined;
  fault = undefined;
  status('');
  state.key = key;
  state.teacher = key === 'pair' && useSheet;
  state.serial = 0;
  for (const name of sources) $(name).setAttribute('aria-pressed', String(name === key));
  $('form').reset();
  $('image').value = $('policy').value = '';
  $('mine').hidden = !isLocal();
  const q = isLocal() ? {
    imageId: 'local', principal: 'box:reader', before: 1, after: 1, limits: [1, 2],
    maxExcerptBytes: 1200, cases: [],
  } : isPair() ? pairQuestions(assets[imageKey()].questions) : structuredClone(assets[imageKey()].questions);
  for (const id of ['imageId', 'principal', 'before', 'after']) $(id).value = q[id];
  $('cap').value = q.maxExcerptBytes;
  $('strict').checked = isPair();
  $('trial').value = q.limits.find((n) => n !== q.before && n !== q.after) || '';
  state.cases = isLocal() ? [entry('Q1')] : q.cases.map((item) => ({
    id: item.id, query: item.query, empty: item.need === 'empty',
    passages: item.need === 'empty' ? [passage()] : item.need.map((p) => ({ ...passage(), ...p })),
  }));
  state.serial = state.cases.length;
  $('editor').open = isLocal();
  language();
  if (isPair() || ['#two-packs', '#two-packs-windows'].includes(location.hash)) {
    const url = isPair() ? (teacher() ? '#two-packs' : '#two-packs-windows') : location.pathname;
    try { history.replaceState(null, '', url); } catch {}
  }
}

for (const name of sources) $(name).addEventListener('click', () => {
  if (state.key !== name) choose(name);
});
$('taskSwitch').onclick = () => {
  choose('pair', !teacher());
  $('run').focus();
  status(t('Switched task. Sample inputs restored.', '已切换任务，恢复示例输入。'));
};
$('language').onclick = () => { chinese = !chinese; language(); };
$('reset').onclick = () => { choose(state.key, teacher()); status(t('Reset.', '已重置。')); };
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
choose(['#two-packs', '#two-packs-windows'].includes(location.hash) ? 'pair' : 'windows',
  location.hash !== '#two-packs-windows');
