// SPDX-License-Identifier: Apache-2.0
;(() => {
  'use strict';
  const get = name => document.getElementById(name);
  const labels = [...document.querySelectorAll('[data-en]')].map(node => [node, node.textContent]);
  const routes = document.querySelectorAll('[data-slug]');
  const archive = replay.rows;
  const available = archive.length > 0;
  const byID = new Map(archive.map(row => [row.id, row]));
  const runKey = r => r.key.slice(0, r.key.lastIndexOf('/'));
  const examples = new Map();
  const counterparts = new Map();
  const deepLink = /^#(?:(replay|(?:js-)?(?:example|policy))-)?(zh|en)$/;
  // Only connect the two receipts saved under the same host, order and revision.
  for (const host of ['python', 'js']) {
    const original = archive.filter(r => r.group === host && runKey(r) === 'windows-first/main');
    const printed = original.find(r => r.source === 'skills' && r.printed === true && r.hits === 0);
    const policy = original.find(r => r.source === 'support-policy' && r.printed === false && r.hits === 1);
    if (original.length !== 2 || !printed || !policy || printed.id === policy.id ||
        printed.file !== policy.file || printed.query !== policy.query) continue;
    const prefix = host === 'js' ? 'js-' : '';
    examples.set(prefix + 'example', printed);
    examples.set(prefix + 'policy', policy);
    counterparts.set(printed.id, prefix + 'policy');
    counterparts.set(policy.id, prefix + 'example');
  }
  const search = get('find-record');
  const group = get('record-group');
  const status = get('record-status');
  const list = get('records');
  const pageSize = 6;
  const results = new Map();
  let en = false, offset = 0, phase = 'idle', passed = 0;
  const t = (zh, english) => en ? english : zh;
  const stateOf = id => !results.has(id) ? 'pending' : results.get(id).ok ? 'passed' : 'failed';

  function element(tag, value, style) {
    const node = document.createElement(tag);
    if (value != null) node.textContent = value;
    if (style) node.className = style;
    return node;
  }

  function updateProgress() {
    get('done-count').textContent = results.size;
    get('passed-count').textContent = passed;
    get('failed-count').textContent = results.size - passed;
    get('progress').value = results.size;
  }

  function showPhase() {
    const tracking = get('tracking');
    tracking.dataset.phase = phase;
    tracking.hidden = phase === 'idle';
    get('archive-error').hidden = available;
    get('jump-records').disabled = !available;
    get('run').disabled = !available || phase === 'running';
    get('run-label').textContent = {
      idle: t('在本机复验 61 张', 'Run verify & cite for 61 receipts'),
      running: t('正在本机复验…', 'Running verify & cite…'),
      passed: t('再验一次', 'Run again'),
      failed: t('重试全部 61 张', 'Retry all 61'),
      error: t('重试全部 61 张', 'Retry all 61')
    }[phase];
    get('run-state').textContent = {
      idle: '',
      running: t('正在逐张执行 verify 和 cite', 'Checking each receipt on this device'),
      passed: t('61 张回执均通过 verify 和 cite', 'All 61 receipts passed verify and cite'),
      failed: t('部分回执未通过，请按「失败」筛选。', 'Some checks failed. Filter by Failed to inspect them.'),
      error: t('未能完成本轮复验。请重试，或换用支持 Web Worker 的浏览器。', 'Could not complete this run. Retry or use a browser with Web Worker support.')
    }[phase];
    updateProgress();
  }

  function reveal(open) {
    get('check').hidden = !open;
    get('jump-records').setAttribute('aria-expanded', String(open));
    get('toggle-label').textContent = open ? t('收起回执', 'Hide receipts') : t('查找回执', 'Browse receipts');
  }

  function downloadButton(row, kind, label) {
    const button = element('button', label);
    button.type = 'button';
    button.dataset.download = kind;
    button.onclick = async () => {
      const message = row.querySelector('.download-error');
      message.textContent = '';
      try {
        await replay.download(row.dataset.id, kind);
      } catch {
        message.textContent = t('文件未能生成，请重试。', 'Could not prepare this file. Please try again.');
      }
    };
    return button;
  }

  function setRowState(row) {
    const id = row.dataset.id;
    const state = stateOf(id);
    row.dataset.state = state;
    row.querySelector('.verdict').textContent = {
      pending: t('待核验', 'Unchecked'),
      passed: t('通过', 'Passed'),
      failed: t('失败', 'Failed')
    }[state];
    const proof = row.querySelector('.proof');
    proof.hidden = row.querySelector('[data-download=result]').hidden = state !== 'passed';
    if (proof.hidden) proof.open = false;
    const item = results.get(id);
    proof.querySelector('pre').textContent = item?.ok ? JSON.stringify({verify:item.verify, cite:item.cite}, null, 2) : '';
  }

  function record(r) {
    const row = element('details');
    row.dataset.id = r.id;
    const summary = element('summary');
    const query = element('b', r.query);
    query.lang = 'en';
    const count = element('span', r.hits + t(' 条命中', r.hits === 1 ? ' hit' : ' hits'), 'count');
    summary.append(element('span', t(r.zh, r.en), 'source'), query, count,
      element('span', t(r.whereZh, r.whereEn), 'run'), element('code', r.id), element('span', '', 'verdict'));
    row.append(summary);

    if (counterparts.has(r.id)) {
      const note = element('div', '', 'example');
      note.append(element('p', r.printed ? t(
        '程序在「30 天」退款引文旁打印了这个编号。这张回执记录的是 Windows 指南中的零条命中，无法支持那句引文。',
        'The program printed this ID beside the “30 days” refund quote. This receipt records zero hits in the Windows guide. It cannot support that quote.'
      ) : t(
        '同次检索中，退款政策命中了「30 天」这段原文。程序打印的却是那张 Windows 回执的编号。',
        'In the same search, the refund policy returned the “30 days” passage. The program printed the ID of the Windows receipt instead.'
      )));
      const other = element('a', r.printed ? t('看同次检索的政策回执 →', 'See the policy receipt from this run →') :
        t('看程序打印的回执 →', 'See the receipt the program printed →'), 'counterpart');
      other.href = '#' + counterparts.get(r.id) + '-' + t('zh', 'en');
      other.onclick = repeatLink;
      const host = r.group === 'python' ? 'Python' : 'JS';
      const link = element('a', t('对照 ' + host + ' 输出 →', 'Compare the ' + host + ' output →'), 'host-output');
      link.href = replay.link('quote') + '#' + r.group + '-' + t('zh', 'en');
      note.append(other, link);
      row.append(note);
    }

    const where = element('div', '', 'where');
    where.append(element('span', t('来源', 'Source')), element('code', r.file));
    if (r.key) where.append(element('code', r.key));
    const image = element('div', '', 'where');
    image.append(element('span', t('知识镜像', 'Knowledge image')), element('code', r.image));
    const digest = element('code', 'SHA-256  ' + r.digest, 'digest');
    const buttons = element('div', '', 'downloads');
    buttons.append(downloadButton(row, 'receipt', t('下载原始 JSON', 'Download receipt JSON')),
      downloadButton(row, 'image', t('下载 V5 镜像', 'Download V5 image')),
      downloadButton(row, 'result', t('下载复验结果', 'Download check results')));
    const error = element('span', '', 'download-error');
    error.setAttribute('role', 'alert');
    const raw = element('pre', r.raw, 'raw');
    raw.tabIndex = 0;
    raw.setAttribute('aria-label', t('原始回执 JSON', 'Original receipt JSON'));
    const proof = element('details', '', 'proof');
    const output = element('pre');
    output.tabIndex = 0;
    proof.append(element('summary', t('查看本机 verify 和 cite 输出', 'View local verify and cite output')), output);
    row.append(where, image, digest, buttons, error, proof, raw);
    setRowState(row);
    return row;
  }

  function fillRecords() {
    const terms = search.value.trim().toLowerCase().split(/\s+/);
    const matches = archive.filter(r => {
      if (group.value && group.value !== r.group) return false;
      if (status.value && stateOf(r.id) !== status.value) return false;
      const fields = [r.key, r.id, r.file, r.image, r.query, r.source, r.digest, r.zh, r.en, r.whereZh, r.whereEn].join(' ').toLowerCase();
      return terms.every(term => fields.includes(term));
    });
    if (offset >= matches.length) offset = 0;
    const end = Math.min(offset + pageSize, matches.length);
    get('prev-records').disabled = offset === 0;
    get('next-records').disabled = end === matches.length;
    get('found').textContent = !matches.length ? t('没有符合条件的回执', 'No matching receipts') :
      t('第 ' + (offset + 1) + '–' + end + ' 张，共 ' + matches.length + ' 张', (offset + 1) + '–' + end + ' of ' + matches.length);
    const open = new Map([...list.querySelectorAll('details[data-id][open]')].map(row => [row.dataset.id, row.querySelector('.proof').open]));
    list.replaceChildren();
    for (const r of matches.slice(offset, end)) {
      const row = record(r);
      if (open.has(r.id)) {
        row.open = true;
        if (open.get(r.id) && results.get(r.id)?.ok) row.querySelector('.proof').open = true;
      }
      list.append(row);
    }
  }

  function filter() {
    offset = 0;
    fillRecords();
  }

  function pageBy(delta) {
    offset = Math.max(0, offset + delta);
    fillRecords();
    if (get(delta > 0 ? 'next-records' : 'prev-records').disabled) {
      get(delta > 0 ? 'prev-records' : 'next-records').focus({preventScroll:true});
    }
  }

  async function run() {
    if (phase === 'running') return;
    reveal(true);
    phase = 'running';
    results.clear();
    passed = 0;
    showPhase();
    fillRecords();
    let complete = byID.size === 61 && archive.length === 61, active = true;
    try {
      await replay.run(item => {
        if (!active) return;
        if (!item || !byID.has(item.id) || results.has(item.id) || typeof item.ok !== 'boolean') {
          complete = false;
          return;
        }
        const {id, verify, cite} = item;
        const ok = item.ok && verify?.ok === true && verify.receiptId === id &&
          cite?.bundleSha256 === 'sha256-' + byID.get(id).digest;
        results.set(id, ok ? item : {id, ok:false});
        if (ok) passed++;
        updateProgress();
        if (status.value) fillRecords();
        else for (const row of list.children) if (row.dataset.id === id) setRowState(row);
      });
    } catch {
      complete = false;
    }
    active = false;
    phase = !complete || results.size !== 61 ? 'error' : passed === 61 ? 'passed' : 'failed';
    showPhase();
  }

  function openExample(target) {
    reveal(true);
    search.value = target.id;
    group.value = status.value = '';
    filter();
    const row = list.firstElementChild;
    row.open = true;
    row.querySelector('summary').focus({preventScroll:true});
    row.scrollIntoView({block:'start'});
  }

  function show(locale) {
    en = locale === 'en';
    document.documentElement.lang = t('zh-Hans', 'en');
    document.title = t('翻面核点 · 演示与复验', 'Turn the Sheet · Demos and receipt checks');
    for (const [node, zh] of labels) node.textContent = t(zh, node.dataset.en);
    for (const a of routes) {
      a.href = replay.link(a.dataset.slug) + (a.dataset.fragment ? '#' + a.dataset.fragment + locale : '');
    }
    for (const v of ['zh', 'en']) get('lang-' + v).setAttribute('aria-pressed', String(locale === v));
    get('example-link').href = '#example-' + locale;
    get('example-link').hidden = !examples.has('example');
    reveal(!get('check').hidden);
    showPhase();
    fillRecords();
  }

  function fromLocation() {
    const match = deepLink.exec(location.hash);
    show(match ? match[2] : navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en');
    if (!available) return;
    if (match?.[1] === 'replay') {
      reveal(true);
      get('run').focus({preventScroll:true});
      get('run').scrollIntoView({block:'start'});
    } else if (examples.has(match?.[1])) openExample(examples.get(match[1]));
  }

  for (const locale of ['zh', 'en']) {
    get('lang-' + locale).onclick = () => {
      show(locale);
      const key = deepLink.exec(location.hash)?.[1];
      const keep = !get('check').hidden && (key === 'replay' || examples.get(key)?.id === search.value);
      const hash = '#' + (keep ? key + '-' : '') + locale;
      try { history.replaceState(null, '', hash); }
      catch { location.hash = hash; }
    };
  }
  get('run').onclick = run;
  get('jump-records').onclick = event => {
    reveal(get('check').hidden);
    if (!get('check').hidden && event.detail === 0) search.focus({preventScroll:true});
  };
  get('close-records').onclick = () => {
    reveal(false);
    get('jump-records').focus();
  };
  function repeatLink(event) {
    if (!event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey && location.hash === event.currentTarget.hash) {
      event.preventDefault();
      fromLocation();
    }
  }
  get('example-link').onclick = repeatLink;
  search.addEventListener('input', filter);
  group.addEventListener('change', filter);
  status.addEventListener('change', filter);
  get('reset-records').onclick = () => {
    search.value = group.value = status.value = '';
    filter();
    search.focus();
  };
  get('prev-records').onclick = () => pageBy(-pageSize);
  get('next-records').onclick = () => pageBy(pageSize);
  window.addEventListener('hashchange', () => {
    if (!location.hash || deepLink.test(location.hash)) fromLocation();
  });
  fromLocation();
})();
