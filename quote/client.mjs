// SPDX-License-Identifier: Apache-2.0
// The two demonstrations use only the fixed public recording. Checking a
// reader's three files starts a separate, short-lived worker.
const id = k => document.getElementById(k);
const fields = ['stdout', 'image', 'bundle'].map(id);
const labels = Array.from(document.querySelectorAll('[data-zh]'), el => [el, el.textContent]);
const orders = Array.from(document.querySelectorAll('[data-case]'));
const hash = location.hash;
let zh = /^(#zh|#files-zh)$/.test(hash) || (!/^(#en|#files-en)$/.test(hash) && /^zh/i.test(navigator.language));
let order = 'windows-first', edited = false, other = true, demo, blob;
let cancel = null, report = null, loadFailed = false;
const say = (en, cn) => zh ? cn : en;
const node = (tag, text) => {
  const el = document.createElement(tag);
  el.textContent = text;
  if (tag === 'pre') el.tabIndex = 0;
  return el;
};

function start(job, done) {
  const url = URL.createObjectURL(blob);
  let worker, stopped = false;
  const timer = setTimeout(() => finish({ failed: 'timeout' }), 25000);
  function release() {
    stopped = true;
    clearTimeout(timer);
    worker?.terminate();
    URL.revokeObjectURL(url);
  }
  function finish(value) {
    if (stopped) return;
    release();
    done(value);
  }
  try {
    worker = new Worker(url);
    worker.onmessage = e => finish(e.data);
    worker.onerror = e => { e.preventDefault(); finish({ failed: 'worker' }); };
    worker.onmessageerror = () => finish({ failed: 'worker' });
    worker.postMessage(job);
  } catch {
    queueMicrotask(() => finish({ failed: 'worker' }));
  }
  return release;
}

function card(target, brief, row) {
  const panel = id(target);
  const small = id(brief);
  const find = s => panel.querySelector(s);
  const check = edited ? row.changed : row.original;
  const good = check.matched, empty = check.issue === 'empty-receipt';
  const flag = good ? 'yes' : 'no';
  panel.dataset.match = small.dataset.match = flag;
  const result = good ? say('55 bytes match', '55 字节一致') :
    empty ? say('0 hits', '零命中') : say('Text differs', '文字不同');
  small.querySelector('b').textContent = (good ? '✓ ' : '× ') + result;
  find('.badge').textContent = good ? say('✓ Matches', '✓ 匹配') :
    empty ? say('× Wrong receipt', '× 选错回执') : say('× Text differs', '× 文字不同');
  find('.source span').textContent = row.source === 'skills' ? say('Windows guide', 'Windows 资料') : say('Refund policy', '退款政策');
  find('.valid').textContent = say('✓ Verified', '✓ 通过');
  find('.hits').textContent = empty ? say('0 hits', '0 条') : say('1 hit · [0, 55)', '1 条 · [0, 55)');
  find('.hits').classList.toggle('none', empty);
  find('.overlap').textContent = good ? result : empty ? say('No matching range', '没有对应原文') :
    say('First difference at byte ', '首个差异位于字节 ') + check.difference.offset;
  const evidence = find('.evidence');
  evidence.replaceChildren();
  for (const [title, text] of [
    [say('Printed receipt ID', '程序打印的回执编号'), row.shown.receiptId],
    [say('Original stdout', '原始程序输出'), row.stdout],
    [say('Matching export, caller redacted', '对应的导出文件，已移除调用者'), row.exportText],
    [say('Bundle SHA-256', '回执文件的 SHA-256'), row.sha],
  ]) evidence.append(node('b', title), node('pre', text));
  return check;
}

function compare() {
  if (!demo) return;
  const first = demo.rows[order + '/main'];
  const second = demo.rows[order + '/pr4512'];
  for (const b of orders) b.setAttribute('aria-pressed', String(b.dataset.case === order));
  const quote = edited ? first.shown.quoteCheck.editedQuote : first.shown.excerpt;
  const selected = edited ? '14 days' : '30 days';
  const [a, b] = quote.split(selected);
  id('sentence').classList.toggle('changed', edited);
  id('sentence').replaceChildren(a, node('mark', selected), b);
  id('origin').textContent = edited ? say('Edited control · Quote differs', '改写对照 · 文字不同') :
    say('Session two · Exact quote', '第二个会话 · 逐字核对通过');
  id('translation').textContent = edited ? say('The edit is also 55 bytes long.', '改成 14 天，两段英文仍是 55 字节。') :
    say('The original passage is 55 bytes long.', '年度企业方案可在 30 天内申请退款。');
  id('edit').textContent = edited ? say('Restore 30 days', '还原为 30 天') : say('Try 14 days', '试着改成 14 天');
  const original = card('maincard', 'original-short', first);
  card('prcard', 'proposed-short', second);
  id('lesson').textContent = edited ?
    say('Both versions are 55 bytes long. The policy says 30 days. The first change is at byte offset ' +
      second.changed.difference.offset + ', counting from zero.',
      '两段英文都是 55 字节。原文写的是 30 天。按零起算，首个差异位于字节 ' + second.changed.difference.offset + '。') :
    !original.matched ?
      say('The example prints the first receipt. With Windows first, that receipt records zero hits. #4512 uses the ID on the refund hit to select its receipt.',
        '原示例直接附上第一张回执，恰好是 Windows 的零命中记录。#4512 按退款条目上的回执编号，选中记录这段原文的那一张。') :
    order === 'policy-only' ?
      say('With one source both versions work. Put Windows first to see what happens with two.',
        '只有一份资料时，两种做法都能选对。把 Windows 放在前面，就能看出差别。') :
      say('The first receipt happens to cover the quote. Put Windows first to see why the choice matters.',
        '退款政策恰好排在第一位，两种做法都能选对。再试着把 Windows 放在前面。');
}

function swap() {
  if (!demo) return;
  const fixed = demo.rows['windows-first/pr4512'];
  const choice = other ? demo.rows['policy-only/main'] : fixed;
  const checked = other ? demo.swapped : fixed.original;
  id('printed').textContent = fixed.shown.receiptId;
  id('attached').textContent = choice.shown.receiptId;
  id('swap').closest('.identity').dataset.match = checked.matched ? 'yes' : 'no';
  id('pair-result').textContent = checked.matched ?
    say('✓ Printed ID and all 55 bytes match.', '✓ 回执编号相同，55 字节原文完全一致。') :
    say('× Valid receipt from another run. The IDs differ.', '× 回执有效，但来自另一次检索，编号不同。');
  id('swap').textContent = other ? say('Attach the printed receipt', '换成程序打印的回执') : say('Try the other run', '换成另一次检索的回执');
}

function reason(r) {
  if (r.issue === 'different-text' && r.difference) {
    const { returnedBytes, printedBytes, offset } = r.difference;
    return say('First difference at byte offset ' + offset + ' (zero-based). The returned excerpt has ' +
      returnedBytes + ' bytes. The host printed ' + printedBytes + '.',
      '首个差异位于字节 ' + offset + '（按零起算）。返回原文共 ' + returnedBytes + ' 字节，宿主打印了 ' + printedBytes + ' 字节。');
  }
  return ({
    'different-receipt': say('The printed receipt ID differs from the export. Check the exact run.', '打印的编号与导出回执不同。请核对是否来自同一次检索。'),
    'different-source': say('The mount name differs.', '资料挂载名不同。'),
    'different-state': say('The state root differs. Check the image version.', '状态根不同。请核对资料版本。'),
    'different-plan': say('The query plan root differs.', '查询计划根不同。'),
    'different-result': say('The result root differs.', '结果根不同。'),
    'different-mode': say('The search match mode differs.', '检索匹配模式不同。'),
    'empty-receipt': say('This receipt records zero hits. It contains no excerpt to quote.', '这张回执记录了零条命中，没有可对应的引文。'),
    'different-object': say('The printed object is missing from this receipt.', '回执中没有打印的对象。'),
    'different-range': say('The byte range differs. Check the exclusive end offset.', '字节区间不同。请核对不包含在内的结束偏移量。'),
    'different-text': say('No returned excerpt matches all the printed bytes.', '没有一条返回原文与这段引文完全一致。'),
    ambiguous: say('More than one excerpt matches. Supply the original objectId.', '多条原文完全相同。请提供原始 objectId。'),
  })[r.issue];
}

function explain() {
  const box = id('answer');
  box.replaceChildren();
  if (!report) return;
  const { failed, value } = report;
  box.dataset.match = value?.matched || report.pending ? 'yes' : 'no';
  if (report.pending) {
    box.textContent = say('Checking on this device…', '正在本机核验…');
    return;
  }
  let title, detail;
  if (failed) {
    title = say('Could not check these files', '无法核验这组文件');
    detail = ({
      files: say('Choose three files. The image limit is 16 MiB. Each JSON limit is 4 MiB.', '请选择三份文件。知识包最大 16 MiB，每份 JSON 最大 4 MiB。'),
      stdout: say('Use one UTF-8 JSON object with excerpt and receiptId. Check for duplicate keys or missing offsets.', '请使用一个 UTF-8 JSON 对象，包含 excerpt 和 receiptId。键名不可重复，起止偏移须成对提供。'),
      encoding: say('Save the host output as UTF-8 JSON. UTF-16 is unsupported.', '请把宿主输出保存为 UTF-8 JSON。这里不支持 UTF-16。'),
      multiple: say('Choose one original hit from the list. Leave out the surrounding MCP response.', '请从列表里取出一条原始命中记录，去掉外层 MCP 响应。'),
      receipt: say('Check the V5 and exported query receipt. Use receipt export with --redact.', '请检查 V5 知识包和查询回执。请用 receipt export 加 --redact 导出。'),
      timeout: say('The check timed out. Use the local CLI.', '核验超时，请使用本地命令行。'),
    })[failed] || say('This browser could not run the local worker. Try the CLI.', '浏览器无法运行本地核验进程，请改用命令行。');
  } else if (!value.matched) {
    title = say('Receipt verified · Pair does not match', '回执校验通过 · 引文配对未通过');
    detail = reason(value);
  } else {
    title = say('Receipt verified · ' + value.bytes + ' bytes match', '回执校验通过 · ' + value.bytes + ' 字节完全一致');
    detail = say('Printed ID and excerpt match hit ' + value.within + ' of ' + value.hits + ' in this receipt. ',
      '编号和原文对应这张回执内的第 ' + value.within + ' 条命中，共 ' + value.hits + ' 条。') +
      (value.location === 'complete' ? say('All five location fields match.', '五个定位字段全部一致。') :
      value.location === 'partial' ? say('Only the supplied location fields were checked.', '只核对了已提供的定位字段。') :
        say('The host supplied no location fields.', '宿主未附定位字段。'));
  }
  box.replaceChildren(node('b', title), node('span', detail));
}

function reset(clear = false) {
  cancel?.();
  report = cancel = null;
  id('inspect').disabled = !demo;
  if (clear) for (const field of fields) field.value = '';
  explain();
}

function finishCheck(next, startY) {
  report = next;
  explain();
  // A short phone viewport can fit the button and none of its feedback.
  // Keep the reader's position if they have moved on during verification.
  const button = id('inspect').getBoundingClientRect();
  if (!id('files').open || Math.abs(scrollY - startY) > 2 || button.bottom < 0 || button.top >= innerHeight) return;
  const box = id('answer');
  const { top, bottom } = box.getBoundingClientRect();
  if (top < 0 || bottom > innerHeight) box.scrollIntoView({ block: 'nearest' });
}

function openFiles() {
  id('files').open = true;
  id('open-files').focus({ preventScroll: true });
  id('files').scrollIntoView();
}
function render() {
  document.documentElement.lang = say('en', 'zh-Hans');
  document.title = say('Turn the Sheet · Right quote. Right receipt?', '翻面核点 · 引文对了，回执呢？');
  id('lang').textContent = say('中文', 'English');
  id('lang').lang = say('zh-Hans', 'en');
  for (const [el, en] of labels) el.textContent = say(en, el.dataset.zh);
  for (const link of document.querySelectorAll('a.map')) link.hash = say('en', 'zh');
  document.querySelector('.quotation').setAttribute('aria-label', say('Quote', '引文'));
  id('check').textContent = loadFailed ?
    say('Local verification failed. Reopen the original page.', '本地复验未通过，请重新获取原始页面。') :
    say('Checking ten receipts on this device…', '正在本机复核十张回执…');
  compare();
  swap();
  explain();
}

for (const button of orders) button.onclick = () => { order = button.dataset.case; compare(); };
id('edit').onclick = () => { edited = !edited; compare(); };
id('swap').onclick = () => { other = !other; swap(); };
id('lang').onclick = () => { zh = !zh; render(); };
id('jump').onclick = openFiles;
for (const field of fields) field.onchange = () => reset();
id('clear').onclick = () => { reset(true); id('stdout').focus(); };
id('inspect').onclick = () => {
  if (!demo) return;
  reset();
  const startY = scrollY;
  const inputs = fields.map(f => f.files[0]);
  if (inputs.some(x => !x)) {
    return finishCheck({ failed: 'files' }, startY);
  }
  id('inspect').disabled = true;
  report = { pending: true };
  explain();
  cancel = start({ kind: 'files', inputs }, value => {
    cancel = null;
    id('inspect').disabled = false;
    finishCheck(value, startY);
  });
};
id('save').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(demo.zip);
  a.download = 'sheet-quote-' + demo.sha.slice(0, 10) + '.zip';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 15000);
};

async function load() {
  const raw = id('data').textContent;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  const sha = Array.from(new Uint8Array(bytes), v => v.toString(16).padStart(2, '0')).join('');
  if (sha !== '__INPUT_DIGEST__') throw Error();
  const { inputs, worker, zipHash } = JSON.parse(raw);
  blob = new Blob([Uint8Array.from(atob(worker), c => c.charCodeAt(0))], { type: 'text/javascript' });
  const { value } = await new Promise(done => start({ kind: 'demo', inputs }, done));
  if (!value || value.sha !== zipHash) throw Error();
  demo = value;
  id('digest').textContent = demo.sha;
  render();
  id('demo').hidden = id('more').hidden = false;
  id('check').hidden = true;
  id('inspect').disabled = false;
  if (['#files', '#files-zh', '#files-en'].includes(hash)) openFiles();
}

reset(true);
render();
load().catch(() => {
  loadFailed = true;
  demo = null;
  id('demo').hidden = id('more').hidden = id('files').hidden = true;
  id('check').hidden = false;
  id('check').className = 'fail';
  render();
});
