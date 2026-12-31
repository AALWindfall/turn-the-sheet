// SPDX-License-Identifier: Apache-2.0
// A review is independent of the example search. Only an explicit action
// copies a reference from the demo. Neither the ZIP nor its filename can.
import { parseReference } from './reference.mjs';
import { describe, say } from './render.mjs';
import { required } from './lesson.mjs';

const id = name => document.getElementById(name);
const put = (name, value) => { id(name).textContent = value; };
const hint = ({ code, source: n } = {}) => {
  const message = {
    reference: ['Paste the saved reference or a 64-digit capture.json SHA-256.',
      '请粘贴另存的核对码，或 capture.json 的 64 位 SHA-256。'],
    top: ['Enter a limit from 1 to 1,000 or leave it blank.', '请填写 1 到 1000 的整数，或留空。'],
    selection: ['Choose one original ZIP or select the extracted files together.',
      '选择一份原始 ZIP，或一次选齐解压后的文件。'],
    mixed: ['Select a single ZIP by itself, or select only the extracted files for one search.',
      '请只选一份 ZIP，或只选同一次检索解压后的文件。请勿混选。'],
    size: ['Use up to 16 MiB of content in a ZIP or up to 32 MiB of extracted files.',
      '原始 ZIP 内容最多 16 MiB，解压后选取的文件共计最多 32 MiB。'],
    duplicate: ['Two files have the same name. Select one search at a time.',
      '发现重名文件，请一次只选同一次检索的资料。'],
    extra: ['There is an extra numbered source. Select only the files for this search.',
      '选中的资料中有多余的来源编号，请只选本次检索的文件。'],
    archive: ['Use the original reader or search ZIP. For a repacked ZIP, extract it and select the files. For a single hit use Quote check.',
      '请选择原始读取包或检索包。若重新压缩过，请解压后选齐文件。单条命中请前往引文核验。'],
    original: ['Select capture.json from the saved search (up to 4 MiB).',
      '请选中原始检索的 capture.json，文件不超过 4 MiB。'],
    digest: ['The saved SHA-256 does not match capture.json. Check which search you selected.',
      '独立保存的摘要与 capture.json 不符，请核对检索批次。'],
    capture: ['Check capture.json. Use UTF-8 JSON, unique keys and 1 to 8 sources.',
      '请检查 capture.json 的 UTF-8 编码、重复键和来源数（1 到 8）。'],
    image: ['Check pack-' + n + '.v5 (up to 16 MiB). Include even sources with no hits.',
      '请检查 pack-' + n + '.v5（最多 16 MiB）。零命中的来源也须提供。'],
    bundle: ['Check receipt-' + n + '.json (up to 4 MiB). Include even sources with no hits.',
      '请检查 receipt-' + n + '.json（最多 4 MiB）。零命中的来源也须提供。'],
    'bundle-json': ['Check receipt-' + n + '.json for valid UTF-8 JSON with unique keys.',
      '请检查 receipt-' + n + '.json 的 UTF-8 编码、重复键和 JSON 格式。'],
    redact: ['Source ' + n + ' needs a caller-redacted receipt. Use receipt export with --redact, then save a new capture and reference.',
      '第 ' + n + ' 个来源需要移除调用者信息。请用 receipt export 加 --redact 重新导出，再保存新的检索记录和核对码。'],
    pair: ['Image or receipt ' + n + ' differs from this capture. Keep the source order.',
      '第 ' + n + ' 个来源的知识包或回执与原记录不符，请检查来源顺序。'],
    pins: ['Check the capture format, original search limit and configured cap.',
      '请检查原检索记录的格式、每源请求条数和配置上限。'],
    evidence: ['The search could not be replayed. Check each source, its query receipt and the original hits.',
      '检索无法复验，请核对每个来源的知识包、查询回执和原始命中。'],
    display: ['Select the actual display.json (up to 4 MiB), including for a zero-hit search.',
      '请选中实际交付的 display.json（最多 4 MiB）。即使没有命中也须提供。'],
    'display-json': ['Use UTF-8 JSON without a BOM, with unique keys and integer offsets in display.json.',
      '请将 display.json 保存为无 BOM 的 UTF-8 JSON，检查重复键和整数偏移量。'],
    worksheet: ['Worksheet mode needs the original Braille question and image. For other searches check delivery alone.',
      '课堂判断需要原盲文练习问题和知识包。其他检索请只核对交付。'],
    timeout: ['The local check exceeded 45 seconds. Try the offline command on this search.',
      '本机核验超过 45 秒，请改用离线命令复查这次检索。'],
  }[code];
  return say(...(message || ['Could not finish the check. Try the offline reader.', '未能完成核验，请尝试离线命令。']));
};

function outcome(request) {
  if (!request) return say('Worksheet paused until the delivery matches.', '交付未吻合，暂停课堂判断。');
  const bytes = request.bytes + '/' + required;
  switch (request.state) {
    case 'missed': return say('Wait · ' + bytes + ' rule bytes. The reader did not receive the rule.',
      '暂缓核对 · 规则 ' + bytes + ' 字节。交付内容中没有这条规则。');
    case 'short': return say('Wait · ' + bytes + ' rule bytes. Hit #' + request.rank + ' is incomplete.',
      '暂缓核对 · 规则 ' + bytes + ' 字节。第 ' + request.rank + ' 条没有给出完整规则。');
    case 'ask': {
      const { left, right } = request.pair;
      return say('Ask · ' + bytes + ' rule bytes. Back facing you, top edge up. Count from the left. Is there a dent at the upper left of cells ' + left + ' and ' + right + '?',
        '可以提问 · 规则 ' + bytes + ' 字节。纸背朝向你，顶边朝上，从左数。第 ' + left + ' 格和第 ' + right + ' 格的左上角各有凹痕吗？');
    }
    default: return say('Wait · the rule is unreadable.', '暂缓核对 · 规则无法解析。');
  }
}

export function inspection(job) {
  let report, issue, busy = false;
  const pin = id('pin'), top = id('top'), files = id('files'), lesson = id('worksheet-check');
  function refresh() {
    const ref = parseReference(pin.value.trim());
    const coded = Boolean(ref?.scope);
    if (!coded && id('manual').hidden) {
      top.value = '';
      lesson.checked = false;
    }
    id('manual').hidden = coded;
    id('agreed').hidden = !coded;
    if (coded) {
      const mode = ref.scope === 'worksheet' ? say('Delivery + worksheet', '交付与课堂判断') : say('Delivery', '只核对交付');
      const rows = ref.top ? say('First ' + ref.top, '读取前 ' + ref.top + ' 条') : say('All hits', '全部命中');
      put('agreed', mode + ' · ' + rows);
    } else put('agreed', '');
    id('inspect').setAttribute('aria-disabled', String(busy));
    id('audit-head').hidden = !busy && !report && !issue;
    id('audit-head').dataset.state = busy ? 'busy' : issue ? 'error' :
      report?.ok ? 'ok' : report?.delivery?.ok ? 'wait' : 'mismatch';
    const delivery = report?.delivery ?? report;
    id('audit-result').className = busy ? '' : delivery?.ok ? 'pass' : 'fail';
    put('audit-result', busy ? say('Verifying on this device…', '正在本机核验…') :
      issue ? hint(issue) : delivery?.ok && !delivery.limits ?
        say('Delivery matches the agreed view', '交付与约定一致') : delivery ? describe(delivery) : '');
    const count = !delivery || delivery.mode === 'unknown' ? '' : delivery.expected !== delivery.printed ?
      say('Received ' + delivery.printed + ' rows, expected ' + delivery.expected + ' · ',
        '实际交付 ' + delivery.printed + ' 条，约定应交付 ' + delivery.expected + ' 条 · ') :
      say(delivery.matched + '/' + delivery.expected + ' rows matched · ',
        delivery.matched + '/' + delivery.expected + ' 行吻合 · ');
    put('audit-count', delivery ? count + say(delivery.verified + ' verified receipts · ' +
      delivery.hidden + ' search hits beyond the agreed limit',
      delivery.verified + ' 张回执通过 · 原检索有 ' + delivery.hidden + ' 条超出约定范围') : '');
    put('audit-rule', report?.delivery ? outcome(report.request) : '');
    id('report').hidden = !report;
    put('report', report ? JSON.stringify(report, null, 2) : '');
  }
  function reset() {
    job.cancel();
    report = issue = undefined;
    busy = false;
    refresh();
  }
  for (const input of [pin, top, files, lesson]) input.oninput = reset;
  files.onchange = reset;
  lesson.onchange = reset;
  id('clear').onclick = () => {
    pin.value = top.value = files.value = '';
    lesson.checked = false;
    reset();
    pin.focus();
  };
  function open(reference) {
    id('audit').open = true;
    if (reference !== undefined) {
      pin.value = reference;
      files.value = '';
      reset();
    }
    (reference === undefined ? pin : files).focus({ preventScroll: true });
    id('audit').scrollIntoView({ block: 'start' });
  }
  for (const link of document.querySelectorAll('a[href="#audit"]')) link.onclick = event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.button) return;
    event.preventDefault();
    open();
  };
  function reveal() {
    // Preserve keyboard focus, including on a short screen. If the reader
    // moved on or scrolled away while the worker ran, leave the page alone.
    const button = id('inspect'), box = button.getBoundingClientRect();
    if (document.activeElement !== button || box.bottom < 0 || box.top > innerHeight) return;
    const result = id('audit-head');
    if (result.getBoundingClientRect().bottom > innerHeight) result.scrollIntoView({ block: 'nearest' });
  }
  id('inspect').onclick = () => {
    if (busy) return;
    reset();
    const ref = parseReference(pin.value.trim());
    const showIssue = code => { issue = { code }; refresh(); reveal(); };
    if (!ref) return showIssue('reference');
    const raw = top.value.trim();
    if (!ref.scope && raw && (!/^[1-9][0-9]{0,3}$/.test(raw) || +raw > 1000)) return showIssue('top');
    const selected = Array.from(files.files);
    if (!selected.length || selected.length > 32) return showIssue('selection');
    busy = true;
    refresh();
    job.start({
      kind: 'audit', digest: ref.digest, files: selected,
      top: ref.scope ? ref.top : raw ? Number(raw) : undefined,
      lesson: ref.scope ? ref.scope === 'worksheet' : lesson.checked,
    }, (result, failure) => {
      busy = false;
      if (result) report = result;
      else issue = failure || {};
      refresh();
      reveal();
    });
  };
  return { refresh, open };
}
