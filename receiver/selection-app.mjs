// SPDX-License-Identifier: Apache-2.0
import { labels } from './selection-labels.mjs';
const $ = id => document.getElementById(id);
const engine = new Blob([$('engine').textContent], { type: 'text/javascript' });
const archive = JSON.parse($('files').textContent);
const sample = Object.fromEntries(Object.entries(archive).map(([name, { data }]) =>
  [name, new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], name)]));
const fields = ['image', 'old', 'fresh', 'citation'];
const byName = key => sample['dispatch-' + key + '.json'];
const press = (key, on) => $(key).setAttribute('aria-pressed', String(on));
let zh = navigator.language.startsWith('zh'), custom = false, example = false;
let key = 'first', shift = 'pm', attempt = 0, pending, info, result, displayed, original, message, error;
const say = (en, cn) => zh ? cn : en;
const t = name => labels[name][Number(zh)];
const tuple = () => !custom || example ?
  [sample['dispatch.v5'], byName('review'), byName(custom ? example : key), sample['dispatch.cite.json']] :
  fields.map(id => $(id).files[0]);

function download(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.download = file.name;
  a.href = url;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function verify(options, turn) {
  if (!globalThis.Worker || !globalThis.crypto?.subtle) throw new Error('unavailable');
  const [image, old, fresh, citation] = tuple();
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(engine);
    let worker, timer;
    const close = (value, code) => {
      clearTimeout(timer);
      worker?.terminate();
      URL.revokeObjectURL(url);
      if (turn === attempt) pending = null;
      if (code) reject(new Error(code));
      else resolve(value);
    };
    try {
      worker = new Worker(url);
      timer = setTimeout(() => close(null, 'timeout'), 20000);
      pending = () => close(null, 'changed');
      worker.onmessage = ({ data }) => close(data.value, data.ok ? null : data.code);
      worker.onerror = event => { event.preventDefault(); close(null, 'unavailable'); };
      worker.onmessageerror = () => close(null, 'invalid');
      worker.postMessage({ files: [image, old, fresh], citation, ...options });
    } catch { close(null, 'unavailable'); }
  });
}

function clearView() {
  $('text').value = '';
  $('editor').hidden = true;
  displayed = original = last = undefined;
}
function cancel(kind = 'all') {
  attempt++;
  pending?.();
  pending = null;
  message = error = result = undefined;
  $('draft').open = false;
  $('payload').textContent = '';
  $('summaryText').textContent = '';
  $('answer').hidden = true;
  if (kind !== 'pick') clearView();
  if (kind === 'all') {
    info = undefined;
    $('entry').replaceChildren();
    $('proof').open = false;
    $('digests').replaceChildren();
    $('downloads').replaceChildren();
    if (custom || error) for (const el of document.querySelectorAll('.quote')) el.textContent = '';
  }
}

function state(text, problem = false) {
  $('live').classList.toggle('error', problem);
  if ($('live').textContent !== text) $('live').textContent = text;
}
function drawProof() {
  const titles = ['image', 'old', 'fresh', 'root'];
  const nodes = [];
  [...info.hashes, info.root].forEach((hash, i) => {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = t(titles[i]);
    dd.textContent = hash;
    nodes.push(dt, dd);
  });
  $('digests').replaceChildren(...nodes);
  $('downloads').replaceChildren();
  if (!custom || example) for (const file of tuple()) {
    const button = document.createElement('button');
    button.textContent = file.name;
    button.onclick = () => download(file);
    $('downloads').append(button);
  }
}
const checked = () => t('verified') + (info?.citationChecked ? ' ' + t('approved') : '');
function drawAnswer() {
  const { selected: { start, end }, row, draft, relation, queryChanged, hasPublisher } = result;
  const { overlap, missing } = row;
  const count = overlap + ' / ' + (end - start);
  const flag = t(!missing ? 'ready' : !overlap ? 'missing' : 'clipped');
  const id = shift === 'pm' ? 'A91' : 'A17';
  const notes = [];
  let why = !missing ? t('readyText') : row.status === 'absent' ? t('absent') :
    !overlap ? t('missingText') : say(missing + (missing === 1 ? ' byte is missing.' : ' bytes are missing.'), '还缺 ' + missing + ' 字节。');
  $('piece').hidden = custom;
  if (!custom) {
    // The pinned sample has two prefix excerpts. Show only the intersection
    // with the selected sentence, never a matching sentence elsewhere.
    const line = $(shift).querySelector('.quote').textContent;
    const bytes = new TextEncoder().encode(line).subarray(0, overlap);
    $('snippet').lang = overlap ? 'zh-Hans' : document.documentElement.lang;
    $('snippet').textContent = overlap ? new TextDecoder('utf-8', { fatal: true }).decode(bytes) : t('none');
    $('gap').hidden = !overlap || !missing;
    const limit = { first: 81, short: 194, full: 195 }[key];
    const endAt = limit === 194 ? 192 : limit;
    why = !overlap ? say('The search stops after A17. Its identical note belongs to the morning crate.',
      '摘录停在 A17 后面。收到的同一句话只属于早班。') :
      missing ? say('The last period needs 3 UTF-8 bytes. With only 2 left, the excerpt ends at byte 192.',
      '中文句号占 3 字节。最后只剩 2 字节，摘录停在第 192 字节。') :
      shift === 'am' ? say('A17 is covered. Now check A91 without changing the search.', 'A17 已收齐。保持同一次检索，再看 A91。') :
      say('The complete second sentence is in the evening record.', '晚班那句记录已完整收到。');
    notes.push(say('Excerpt ', '摘录范围 ') + '[0, ' + endAt + ')');
  }
  if (queryChanged) notes.push(t('changedQuestion'));
  if (relation !== 'differentId') notes.push(t(relation === 'identical' ? 'sameFile' : 'sameId'));
  $('amount').textContent = count;
  $('flag').textContent = flag;
  $('answer').classList.toggle('good', !missing);
  $('fill').style.width = 100 * overlap / (end - start) + '%';
  const position = (custom ? say('Entry ', '条目 ') + result.selected.entry : id) +
    ' · [' + start + ', ' + end + ') ' + say('bytes', '字节');
  $('detail').textContent = position;
  $('why').textContent = why;
  $('notice').textContent = notes.join(' · ');
  $('notice').hidden = !notes.length;
  if (draft) {
    $('payload').textContent = JSON.stringify(draft, null, 2) + '\n';
    $('publisher').hidden = !hasPublisher;
  }
  $('draft').hidden = !draft;
  const subject = custom ? position : t(shift) + ' ' + id;
  const quantity = say(overlap + ' of ' + (end - start) + ((end - start) === 1 ? ' byte received' : ' bytes received'),
    '共 ' + (end - start) + ' 字节，已收 ' + overlap + ' 字节');
  const endMark = say('. ', '。');
  const detail = missing ? say('Missing ' + missing + (missing === 1 ? ' byte' : ' bytes'), '还缺 ' + missing + ' 字节') : flag;
  $('summaryText').textContent = [subject, quantity, detail].join(endMark) + say('.', '。');
  $('answer').hidden = false;
  const spoken = custom ? position : id;
  state([checked(), spoken, count + say(' bytes', ' 字节'), flag, ...notes.slice(custom ? 0 : 1)].join(' · '));
}

function render() {
  document.documentElement.lang = zh ? 'zh-Hans' : 'en';
  document.title = t('brand') + ' · ' + t(custom ? 'mine' : 'demo');
  document.querySelector('nav').setAttribute('aria-label', t('workspace'));
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = t(node.dataset.t);
  $('lang').lang = zh ? 'en' : 'zh-Hans';
  $('lang').textContent = zh ? 'English' : '中文';
  press('demo', !custom); press('mine', custom);
  for (const s of ['am', 'pm']) press(s, s === shift);
  for (const c of ['first', 'short', 'full']) press(c, key === c);
  $('custom').hidden = !custom; $('guided').hidden = custom;
  $('sampleHint').hidden = !example;
  $('verify').disabled = !tuple().slice(0, 3).every(Boolean);
  $('remove').hidden = !$('citation').files.length;
  $('load').hidden = !!example || fields.some(id => $(id).files.length);
  $('sourceFiles').hidden = $('limits').hidden = $('verify').hidden = !!example;
  $('clear').textContent = t(example ? 'back' : 'clear');
  $('desk').hidden = !info && (custom || !message);
  for (const id of ['first','short','full','am','pm']) $(id).setAttribute('aria-disabled', String(!info));
  $('try').setAttribute('aria-disabled', String(!result));
  $('picker').hidden = !custom;
  $('log').hidden = $('caps').hidden = custom;
  $('proof').hidden = !info;
  $('draft').hidden = true;
  $('pickNext').hidden = !!result || !custom;
  $('answer').hidden = !result;
  if (info) {
    drawProof();
    if (custom) {
      const r = info.reference[$('entry').selectedIndex];
      $('range').textContent = say('Recorded bytes ', '已审字节范围 ') + '[' + r.start + ', ' + r.end + ')';
    }
  }
  if (result) drawAnswer();
  else if (error) state(t(error), true);
  else if (message) state(t(message));
  else if (info) state(checked() + ' ' + t(displayed ? 'pick' : 'verifiedPick'));
  else state('');
}

function run(kind = 'all', pick, openSample = false) {
  cancel(kind);
  const turn = attempt;
  const valid = () => {
    if (turn !== attempt) throw new Error('changed');
  };
  message = 'working';
  render();
  const execute = async () => {
    if (kind === 'all') {
      const next = await verify({}, turn);
      valid();
      if (!custom || example) {
        if (!next.citationChecked || !next.hashes.every((h, i) => h === archive[tuple()[i].name].hash))
          throw new Error('invalid');
      }
      info = next;
      if (custom) {
        $('entry').replaceChildren(...info.reference.map((_, i) => new Option(String(i + 1), String(i + 1))));
        if (example) $('entry').selectedIndex = 1;
      }
    }
    const expected = info.hashes;
    const entry = custom ? $('entry').selectedIndex + 1 : 2;
    if (kind === 'show' || ((!custom || openSample) && kind === 'all')) {
      const { text } = await verify({ expected, show: entry }, turn);
      valid();
      const visual = text.replace(/\r\n?/g, '\n');
      if (custom) {
        $('text').value = visual;
        if ($('text').value !== visual) throw new Error('encoding');
        displayed = entry;
        original = visual;
        $('text').setSelectionRange(0, 0);
        $('editor').hidden = false;
        if (openSample) {
          const start = shift === 'pm' ? 87 : 34;
          $('text').setSelectionRange(start, start + 10);
        }
      } else {
        if (visual.slice(34, 44) !== '封签完好，准予移交。' || visual.slice(87, 97) !== visual.slice(34, 44))
          throw new Error('invalid');
        $('am').querySelector('.quote').textContent = visual.slice(34, 44);
        $('pm').querySelector('.quote').textContent = visual.slice(87, 97);
      }
    }
    if (!custom || kind === 'pick') {
      const start = shift === 'pm' ? 87 : 34;
      const target = custom ? pick : { entry, start, end: start + 10 };
      const answer = await verify({ expected, pick: target }, turn);
      valid();
      result = answer;
    }
    message = null;
    render();
    // The editor was hidden during verification. Respect any intervening focus move.
    if (openSample && (document.activeElement === document.body || document.activeElement === $('try'))) {
      $('text').focus({ preventScroll: true });
      $('text').scrollIntoView({ block: 'center', inline: 'nearest' });
    }
  };
  execute().catch(e => {
    if (attempt !== turn) return;
    const reason = { citation: 'citationError', publisher: 'scope' }[e.message] ?? e.message;
    const retry = ['range', 'long', 'encoding'].includes(reason);
    cancel(retry ? kind : 'all');
    error = Object.hasOwn(labels, reason) ? reason : 'invalid';
    render();
  });
}

function clear(useSample = false, openSample = false) {
  cancel();
  for (const f of fields) $(f).value = '';
  example = useSample;
  if (example) run('all', undefined, openSample);
  else render();
}
for (const k of fields) $(k).onchange = () => { example = false; cancel(); render(); };
$('remove').onclick = () => { $('citation').value = ''; cancel(); render(); $('citation').focus(); };
$('lang').onclick = () => { zh = !zh; render(); };
$('mine').onclick = () => { if (!custom) { custom = true; clear(); } };
$('demo').onclick = () => {
  if (custom || error) {
    custom = false; shift = 'pm'; key = 'first';
    clear(); run();
  }
};
$('clear').onclick = () => clear();
$('load').onclick = () => clear('first');
$('try').onclick = () => { if (info && result && !custom) { custom = true; clear(key, true); } };
$('verify').onclick = () => run();
$('reveal').onclick = () => run('show');
$('entry').onchange = () => { cancel('show'); render(); };
$('hideText').onclick = () => { cancel('show'); render(); $('reveal').focus(); };
$('save').onclick = () => {
  if (custom) invalidateSelection();
  if (result?.draft && !$('draft').hidden)
    download(new File([$('payload').textContent], 'check.json', { type: 'application/json' }));
};
for (const s of ['am', 'pm']) $(s).onclick = () => { if (info) { shift = s; run('pick'); } };
for (const c of ['first', 'short', 'full']) $(c).onclick = () => { if (info) { key = c; run(); } };
// Native read-only textareas in Chromium ignore plain arrow keys. Retain
// native caret movement and selection, including graphemes and line wrapping.
// Do not accept edits. Discard the view if any non-cancellable edit lands.
for (const name of ['beforeinput', 'paste', 'cut', 'drop', 'dragstart'])
  $('text').addEventListener(name, event => event.preventDefault());
function unchanged() {
  if (!displayed || $('text').value === original) return true;
  cancel('show');
  error = 'viewChanged';
  render();
  return false;
}
$('text').addEventListener('input', unchanged);
let last;
function getPick() {
  const input = $('text');
  return { entry: displayed, start: input.selectionStart, end: input.selectionEnd };
}
$('measure').onclick = () => {
  if (!displayed || !unchanged()) return;
  const pick = getPick();
  if (pick.start === pick.end) {
    cancel('pick'); error = 'pick'; render(); return;
  }
  last = pick;
  run('pick', pick);
};
function invalidateSelection() {
  if (!custom || !displayed || !unchanged() || !last) return;
  const now = getPick();
  if (last.entry !== now.entry || last.start !== now.start || last.end !== now.end) {
    last = null;
    cancel('pick');
    render();
  }
}
for (const name of ['select', 'selectionchange', 'keyup', 'pointerup'])
  $('text').addEventListener(name, invalidateSelection);
document.addEventListener('selectionchange', invalidateSelection);
window.addEventListener('pagehide', () => { if (custom) clear(); });
run();
