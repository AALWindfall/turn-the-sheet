// SPDX-License-Identifier: Apache-2.0
// The two demonstrations use only the fixed public recording. Checking a
// reader's files or single-hit ZIP starts a separate, short-lived worker.
const id = k => document.getElementById(k);
const fields = ['stdout', 'image', 'bundle'].map(id);
const zip = id('zip');
const reviewed = id('reviewed');
const variants = Array.from(document.querySelectorAll('[data-variant]'));
const keptLink = /^#kept(?:-(?:en|zh))?$/;
const usingZip = () => !zip.disabled;
const comparing = () => !reviewed.disabled;
const labels = Array.from(document.querySelectorAll('[data-zh]'), el => [el, el.textContent]);
const orders = Array.from(document.querySelectorAll('[data-case]'));
const hostLink = /^#(js|python)(?:-(?:zh|en))?$/;
let host = hostLink.exec(location.hash)?.[1] ?? 'js', recordings;
const hosts = Array.from(document.querySelectorAll('[data-host]'));
const originalLink = id('host-original').href, proposedLink = id('host-proposed').href;
const paths = id('practice-paths').textContent;
const fileLink = /^#(files|zip|compare)(-zh|-en)?$/;
const archiveLink = /^#(zip|compare)(-zh|-en)?$/;
const compareLink = /^#compare(-zh|-en)?$/;
const language = fallback => /^#((files|zip|compare|js|python|kept)-)?zh$/.test(location.hash) ||
  (!/^#((files|zip|compare|js|python|kept)-)?en$/.test(location.hash) && fallback);
let zh = language(/^zh/i.test(navigator.language));
let order = 'windows-first', edited = false, other = true, demo, blob;
let variant = 'both';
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
    [say('Export for the printed ID, caller redacted', '按打印编号导出的回执，已移除调用者'), row.exportText],
    [say('Bundle SHA-256', '回执文件的 SHA-256'), row.sha],
  ]) evidence.append(node('b', title), node('pre', text));
  return check;
}

function compare() {
  if (!demo) return;
  const first = demo.rows[order + '/main'];
  const second = demo.rows[order + '/' + demo.proposal];
  for (const b of orders) b.setAttribute('aria-pressed', String(b.dataset.case === order));
  const quote = edited ? first.shown.excerpt.replace('30 days', '14 days') : first.shown.excerpt;
  const selected = edited ? '14 days' : '30 days';
  const [a, b] = quote.split(selected);
  id('sentence').classList.toggle('changed', edited);
  id('sentence').replaceChildren(a, node('mark', selected), b);
  id('origin').textContent = edited ? say('Edited control · Quote differs', '改写对照 · 文字不同') :
    host === 'js' ? say('Session two · Exact quote', '第二个会话 · 逐字核对通过') :
      say('Host output · verified: true', '程序输出 · verified: true');
  id('translation').textContent = edited ? say('The edit is also 55 bytes long.', '改成 14 天，两段英文仍是 55 字节。') :
    say('The original passage is 55 bytes long.', '年度企业方案可在 30 天内申请退款。');
  id('edit').textContent = edited ? say('Restore 30 days', '还原为 30 天') : say('Try 14 days', '试着改成 14 天');
  const original = card('maincard', 'original-short', first);
  card('prcard', 'proposed-short', second);
  const change = '#' + demo.proposal.slice(2);
  id('lesson').textContent = edited ?
    say('Both versions are 55 bytes long. The policy says 30 days. The first change is at byte offset ' +
      second.changed.difference.offset + ', counting from zero.',
      '两段英文都是 55 字节。原文写的是 30 天。按零起算，首个差异位于字节 ' + second.changed.difference.offset + '。') :
    !original.matched ?
      say('The example prints the first receipt. With Windows first, that receipt records zero hits. ' + change + ' uses the ID on the refund hit to select its receipt.',
        '原示例直接附上第一张回执，恰好是 Windows 的零命中记录。' + change + ' 按退款条目上的回执编号，选中记录这段原文的那一张。') :
    order === 'policy-only' ?
      say('With one source both versions work. Put Windows first to see what happens with two.',
        '只有一份资料时，两种做法都能选对。把 Windows 放在前面，就能看出差别。') :
      say('The first receipt happens to cover the quote. Put Windows first to see why the choice matters.',
        '退款政策恰好排在第一位，两种做法都能选对。再试着把 Windows 放在前面。');
}

function swap() {
  if (!demo) return;
  const fixed = demo.rows['windows-first/' + demo.proposal];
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

const keptName = which => 'sheet-pair-' + host + '-' + which + '.zip';

function originals() {
  if (!demo) return;
  for (const button of variants) button.setAttribute('aria-pressed', String(button.dataset.variant === variant));
  const result = demo.cases[variant];
  const { sameOutput, sameImage, sameReceipt } = result.reviewed;
  const same = sameOutput && sameImage && sameReceipt;
  const example = host === 'python' ? 'Microsoft Agent Framework Python' : 'OpenAI Agents JS';
  id('review-context').textContent = say(
    'Keep A from ' + example + ' (#' + demo.proposal.slice(2) + ', Windows first). B comes from the original, policy only. Both returned the same 55 bytes. Try replacing both files.',
    '先留存 ' + example + ' 的 A 组（#' + demo.proposal.slice(2) + '，Windows 在前）。B 组来自只查政策的原示例。两组都找到了同样的 55 字节。试试把输出和回执一起换掉。');
  const line = (key, match, text) => {
    id(key).parentElement.dataset.match = match ? 'yes' : 'no';
    id(key).textContent = (match ? '✓ ' : '× ') + text;
  };
  line('quote-verdict', result.matched, result.matched ? say('55 bytes match', '55 字节匹配') : say('IDs differ', '编号不同'));
  line('file-verdict', same, same ? say('All three match', '三份都相同') :
    !sameOutput && !sameReceipt ? say('Two files differ', '两份不同') : say('One file differs', '一份不同'));
  const ending = demo.crlf ? 'CRLF → LF' : 'LF → CRLF';
  id('difference').textContent = ({
    saved: say('The output, the image and the receipt are identical to the files saved from A.',
      '程序输出、知识包和回执与 A 的三份原件逐字节相同。'),
    receipt: say('B’s receipt verifies, but its ID differs from the one in A’s output. The image is unchanged.',
      'B 的回执可以验证，但编号与 A 的程序输出不同。知识包没有变化。'),
    both: say('B’s quote matches its own receipt. The output and receipt are different from A’s. Only the image is identical.',
      'B 的引文与自己的回执匹配。程序输出和回执都与 A 不同。只有知识包相同。'),
    ending: say('Only the end of the output file changed (' + ending + '). The JSON still means the same thing. The receipt and image are unchanged.',
      '只变动了输出文件末尾的换行符（' + ending + '）。JSON 内容含义相同。回执和知识包都没变。'),
  })[variant];
  const command = 'node review.mjs --quote ' + keptName('B');
  id('against-command').textContent = command + '\n' + command + ' --against ' + keptName('A');
}

function showOriginals() {
  id('kept').open = true;
  id('kept-title').focus({ preventScroll: true });
  id('kept').scrollIntoView({ block: 'start' });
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
  id('forget').hidden = !comparing() || !reviewed.files.length;
  box.replaceChildren();
  if (!report) {
    delete box.dataset.match;
    return;
  }
  const { failed, value } = report;
  box.dataset.match = (value?.ok ?? value?.matched) || report.pending ? 'yes' : 'no';
  if (report.pending) {
    box.textContent = say('Checking on this device…', '正在本机核验…');
    return;
  }
  if (failed === 'redact') {
    // Only the fixed template is selectable here. Never insert values from the export.
    const command = node('code', 'knolo receipt export PRINTED_ID --config knolo-mcp.json --redact --out receipt.json');
    command.tabIndex = 0;
    command.onfocus = () => window.getSelection()?.selectAllChildren(command);
    box.append(
      node('b', say('Caller redaction is missing', '请先移除回执中的调用者信息')),
      node('span', say('Ask the sender to replace PRINTED_ID with the original ID and export again.',
        '请发送者用原始编号替换 PRINTED_ID，重新导出回执。')),
      command,
      node('span', say('The query, principal and policy may still be visible.', '导出后，问题、主体和策略可能仍然可见。')),
    );
    return;
  }
  let title, detail;
  if (failed) {
    title = say('Could not check these files', '无法核验这组文件');
    detail = ({
      files: say('Choose three files. The image limit is 16 MiB. Each JSON limit is 4 MiB.', '请选择三份文件。知识包最大 16 MiB，每份 JSON 最大 4 MiB。'),
      archive: say('Choose an original sheet-hit ZIP or sheet-pair ZIP. Open a full search in Receipt map. For the six-run evidence ZIP, extract it and use Three files.', '请选择原始 sheet-hit ZIP 或 sheet-pair ZIP。完整检索请用回执核对页打开。六次运行的复查包请解压后选“三份文件”。'),
      received: say('Choose the received sheet-hit ZIP or sheet-pair ZIP first.', '请先选择本次收到的 sheet-hit ZIP 或 sheet-pair ZIP。'),
      missing: say('Select your previously reviewed ZIP. For a quote check without that copy, choose One ZIP.',
        '请选择先前独立留存的 ZIP。若只核验本次引文，请选择“单条 ZIP”。'),
      reviewed: say('Check the previously reviewed ZIP. Choose a valid original with caller redaction. No comparison was completed.',
        '请检查先前留存的 ZIP，选择有效且已移除调用者的原始导出。本次未完成对照。'),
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
  if (value && usingZip() && !value.reviewed) {
    box.append(node('span', say(' No saved copy was compared.', ' 本次未对照留存原件。')));
  }
  if (value?.reviewed) {
    const { sameOutput, sameImage, sameReceipt, pairMatched } = value.reviewed;
    const changed = [];
    if (!sameOutput) changed.push(say('output', '程序输出'));
    if (!sameImage) changed.push(say('image', '知识包'));
    if (!sameReceipt) changed.push(say('receipt', '回执'));
    const files = changed.length ? say('Different from saved copy · ' + changed.join(', '),
      '与留存原件不同 · ' + changed.join('、')) : say('All three files match the saved copy.', '三份文件与留存原件完全相同。');
    const quoteBox = node('div');
    quoteBox.className = 'verdict';
    quoteBox.dataset.match = value.matched ? 'yes' : 'no';
    quoteBox.append(...box.children);
    const summary = node('div');
    summary.className = 'retained';
    summary.dataset.match = changed.length || !pairMatched ? 'no' : 'yes';
    summary.append(node('b', files));
    if (!pairMatched) summary.append(node('span', say('The saved pair itself does not match.', '留存的引文与回执本身就不匹配。')));
    box.append(quoteBox, summary);
  }
}

function reset(clear = false) {
  cancel?.();
  report = cancel = null;
  id('inspect').disabled = !demo;
  if (clear) for (const field of [...fields, zip, reviewed]) field.value = '';
  explain();
}

function setMode(archive, both = false) {
  // Switching between ZIP checks can keep the received file, but a hidden
  // saved copy must never affect the single-ZIP result.
  const keep = usingZip() && archive;
  if (!both) reviewed.value = '';
  id('one-zip').hidden = zip.disabled = !archive;
  id('prior-file').hidden = reviewed.disabled = !both;
  id('one-zip').classList.toggle('single', !both);
  reset(!keep);
  id('practice-pair').hidden = true;
  id('still-selected').hidden = true;
  id('choose-zip').setAttribute('aria-pressed', String(archive && !both));
  id('choose-both').setAttribute('aria-pressed', String(both));
  id('choose-files').setAttribute('aria-pressed', String(!archive));
  id('three-files').hidden = id('practice').hidden = archive;
  for (const field of fields) field.disabled = archive;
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
function chooseHost(which) {
  if (host === which) return;
  host = which;
  render();
}

function showHost() {
  demo = recordings?.[host];
  const python = host === 'python', number = python ? 5132 : 4512;
  for (const button of hosts) button.setAttribute('aria-pressed', String(button.dataset.host === host));
  id('proposal-id').textContent = '#' + number;
  id('proposal-id').closest('a').href = 'https://github.com/HiveForensics-AI/knolo-core/pull/' + number;
  id('practice-paths').textContent = paths.replaceAll('pr4512', 'pr' + number);
  id('host-original').href = python ? originalLink.split('/examples/')[0] +
    '/examples/microsoft_agent_framework_python/smoke.py#L110-L148' : originalLink;
  id('host-proposed').href = python ?
    'https://github.com/AALWindfall/knolo-core/blob/49ccecb7306c5bb69be910ec23777e9928936fb7/examples/microsoft_agent_framework_python/smoke.py' : proposedLink;
  if (python) {
    id('intro-copy').textContent = say(
      'Knolo’s Python example for Microsoft Agent Framework prints “verified: true” beside a refund quote. Does the printed receipt cover that sentence?',
      'Knolo 的 Microsoft Agent Framework Python 示例在退款引文旁打印了 verified: true。这张回执对应这句话吗？');
    id('versions').textContent = say(
      'Microsoft Agent Framework Core 1.26.0 ran the Python 3.12 smoke with local MCP 0.2.7 on Node 22.14.0. Both printed verified: true. The original verified all images and used the first result. #5132 selects the image named by the hit. No model was called.',
      'Microsoft Agent Framework Core 1.26.0 在 Python 3.12 上运行示例，通过 Node 22.14.0 调用本地 MCP 0.2.7。两版都打印 verified: true。原版核验全部资料并取第一个结果，#5132 只核验当前命中所属的资料。两者都没有调用模型。');
    for (const key of ['proposed-label', 'prcard-label', 'swap-copy']) {
      const el = id(key);
      el.textContent = el.textContent.replace('#4512', '#5132');
    }
  }
  if (demo) id('digest').textContent = demo.sha;
}

function render() {
  document.documentElement.lang = say('en', 'zh-Hans');
  document.title = say('Turn the Sheet · Right quote. Right receipt?', '翻面核点 · 引文对了，回执呢？');
  id('lang').textContent = say('中文', 'English');
  id('lang').lang = say('zh-Hans', 'en');
  for (const [el, en] of labels) el.textContent = say(en, el.dataset.zh);
  showHost();
  for (const link of document.querySelectorAll('a.map')) link.hash = say('en', 'zh');
  document.querySelector('.quotation').setAttribute('aria-label', say('Quote', '引文'));
  id('check').textContent = loadFailed ?
    say('Local verification failed. Reopen the original page.', '本地复验未通过，请重新获取原始页面。') :
    say('Checking both recordings on this device…', '正在本机复核两组录制…');
  compare();
  swap();
  originals();
  explain();
}

for (const button of hosts) button.onclick = () => chooseHost(button.dataset.host);
for (const button of orders) button.onclick = () => { order = button.dataset.case; compare(); };
id('edit').onclick = () => { edited = !edited; compare(); };
id('swap').onclick = () => { other = !other; swap(); };
id('lang').onclick = () => { zh = !zh; render(); };
id('jump').onclick = openFiles;
for (const button of variants) button.onclick = () => { variant = button.dataset.variant; originals(); };
id('use-both').onclick = () => {
  setMode(true, true);
  id('practice-pair').hidden = false;
  id('still-selected').hidden = !zip.files.length && !reviewed.files.length;
  openFiles();
  zip.focus({ preventScroll: true });
  if (zip.getBoundingClientRect().bottom > innerHeight - 8) {
    zip.scrollIntoView({ block: 'nearest' });
  }
};
window.addEventListener('hashchange', () => {
  if (keptLink.test(location.hash)) {
    zh = language(zh);
    render();
    if (demo) showOriginals();
    return;
  }
  const next = hostLink.exec(location.hash);
  if (next) {
    host = next[1];
    zh = language(zh);
    render();
    hosts.find(b => b.dataset.host === host).focus();
    return;
  }
  if (!fileLink.test(location.hash)) return;
  const archive = archiveLink.test(location.hash);
  const both = compareLink.test(location.hash);
  if (archive !== usingZip() || both !== comparing()) setMode(archive, both);
  zh = language(zh);
  render();
  if (demo) openFiles();
});
id('choose-files').onclick = () => { if (usingZip()) setMode(false); };
id('choose-zip').onclick = () => { if (!usingZip() || comparing()) setMode(true); };
id('choose-both').onclick = () => { if (!comparing()) setMode(true, true); };
for (const field of [...fields, zip, reviewed]) field.onchange = () => {
  id('still-selected').hidden = true;
  reset();
};
id('clear').onclick = () => {
  reset(true);
  id('practice-pair').hidden = true;
  id('still-selected').hidden = true;
  (usingZip() ? zip : id('stdout')).focus();
};
id('forget').onclick = () => {
  setMode(true);
  zip.focus();
};
id('inspect').onclick = () => {
  if (!demo) return;
  reset();
  const startY = scrollY;
  const kind = usingZip() ? 'archive' : 'files';
  const inputs = (usingZip() ? [zip] : fields).map(f => f.files[0]);
  if (usingZip() && !inputs[0]) return finishCheck({ failed: 'received' }, startY);
  if (comparing() && !reviewed.files[0]) return finishCheck({ failed: 'missing' }, startY);
  if (comparing()) inputs.push(reviewed.files[0]);
  if (inputs.some(x => !x)) {
    return finishCheck({ failed: kind }, startY);
  }
  id('inspect').disabled = true;
  report = { pending: true };
  explain();
  cancel = start({ kind, inputs }, value => {
    cancel = null;
    id('inspect').disabled = false;
    finishCheck(value, startY);
  });
};
function save(data, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 15000);
}
id('save').onclick = () => save(demo.zip, 'sheet-quote-' + demo.sha.slice(0, 10) + '.zip');
id('take-a').onclick = () => save(demo.rows['windows-first/' + demo.proposal].packet, keptName('A'));
id('take-b').onclick = () => save(demo.rows['policy-only/main'].packet, keptName('B'));
for (const button of document.querySelectorAll('.take-pair')) button.onclick = () => {
  const build = button.closest('article').id === 'maincard' ? 'main' : demo.proposal;
  const row = demo.rows[order + '/' + build];
  save(row.packet, 'sheet-pair-' + host + '-' + order + '-' + build + '.zip');
};

async function load() {
  const raw = id('data').textContent;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  const sha = Array.from(new Uint8Array(bytes), v => v.toString(16).padStart(2, '0')).join('');
  if (sha !== '__INPUT_DIGEST__') throw Error();
  const { inputs, worker, zipHashes, framework } = JSON.parse(raw);
  blob = new Blob([Uint8Array.from(atob(worker), c => c.charCodeAt(0))], { type: 'text/javascript' });
  const { value } = await new Promise(done => start({ kind: 'demo', inputs, framework }, done));
  if (!value || value.js?.sha !== zipHashes.js || value.python?.sha !== zipHashes.python) throw Error();
  recordings = value;
  render();
  id('demo').hidden = id('more').hidden = false;
  id('check').hidden = true;
  id('inspect').disabled = false;
  if (fileLink.test(location.hash)) openFiles();
  if (keptLink.test(location.hash)) showOriginals();
}

setMode(archiveLink.test(location.hash), compareLink.test(location.hash));
render();
load().catch(() => {
  loadFailed = true;
  demo = null;
  id('demo').hidden = id('more').hidden = id('files').hidden = true;
  id('check').hidden = false;
  id('check').className = 'fail';
  render();
});
