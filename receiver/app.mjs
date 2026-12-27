// SPDX-License-Identifier: Apache-2.0
import { labels } from './labels.mjs';
import { item, exampleCards, fileTable } from './draw.mjs';

const el = id => document.getElementById(id);
const inputs = ['image','old','fresh'].map(el);
const pointer = el('citation');
const approvedFile = new File([
  Uint8Array.from(atob(el('approvedFile').textContent), ch => ch.charCodeAt(0)),
], 'review.cite.json', { type: 'application/json' });
const source = new Blob([el('engine').textContent], { type: 'text/javascript' });
const sampleFiles = Object.entries(JSON.parse(el('files').textContent)).map(([name, text]) => {
  const bytes = Uint8Array.from(atob(text), ch => ch.charCodeAt(0));
  return new File([bytes], name);
});
let zh = navigator.language.startsWith('zh');
let sample = true, whole = false;
let value, span, problem, active, running, entries;
const t = key => labels[key][Number(zh)];
const fmt = n => n.toLocaleString(zh ? 'zh-CN' : 'en-US');
const pressed = (id, on) => el(id).setAttribute('aria-pressed', String(on));

function download(file) {
  const a = item('a','');
  const url = URL.createObjectURL(file);
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function receipts() {
  const keys = sample ? ['pack','ref','current','retest'] : ['pack','ref','new'];
  const parts = [];
  value.hashes.forEach((hash, i) => {
    const label = item('dt','',t(keys[i]));
    if (sample) {
      const b = item('button','download', t('save') + ' ' + sampleFiles[i].name);
      b.addEventListener('click', () => download(sampleFiles[i]));
      label.append(b);
    }
    parts.push(label,item('dd','', (i ? 'sha256-' : '') + hash));
  });
  el('digests').replaceChildren(...parts,item('dt','',t('root')),item('dd','',value.root));
}

function requestDraft() {
  const draft = sample && !whole ? value.ruleDraft : value.draft;
  if (!draft) return;
  el('request').textContent = JSON.stringify(draft, null, 2) + '\n';
  el('publisher').hidden = !value.hasPublisher;
  el('handoff').hidden = false;
}

function setEntry(reset) {
  if (!entries) return;
  const chosen = entries[el('entry').selectedIndex];
  el('hint').textContent = t('offsets') + ' [' + chosen.start + ', ' + chosen.end + ')';
  if (reset) {
    el('start').value = chosen.start;
    el('end').value = chosen.end;
  }
}

function outcome(status) {
  const [r] = value.comparisons;
  if (sample) {
    const decisions = value.comparisons.map((c, i) => {
      const row = whole ? c.rows[0] : c.rule;
      const gap = row.missing;
      const state = gap === 0 ? t('ready') : zh ? '缺 ' + gap + ' 字节' : gap + (gap === 1 ? ' byte missing' : ' bytes missing');
      return t(i ? 'after' : 'before') + ' ' + state;
    });
    const { pair } = value.comparisons[1];
    const details = [t(whole ? 'card' : 'rule'), ...decisions];
    const notice = details.join(' · ');
    if (!whole && pair) details.push([t('where'), pair.left, t('and'), pair.right].join(' '));
    status.replaceChildren(t('good'), item('span','sr', ' · ' + details.join(' · ')));
    return notice;
  } else {
    const count = r.rows.filter(row => row.status !== 'covered').length;
    const note = r.relation === 'differentId' ? '' : ' · ' + t(r.relation);
    const summary = count === 0 ? t('replay') : count + ' / ' + r.rows.length + ' ' + t(count === 1 ? 'gap' : 'gaps');
    status.className = count || note ? 'attention' : '';
    const amount = span ? ' · ' + fmt(r.rows[0].overlap) + ' / ' + fmt(span.end - span.start) + ' ' + t('bytes') : '';
    const checked = value.citationChecked ? ' · ' + t('confirmed') : '';
    status.textContent = t('two') + checked + ' · ' + summary + amount + note;
    return status.textContent;
  }
}

function render() {
  document.documentElement.lang = zh ? 'zh-Hans' : 'en';
  document.title = t('brand') + ' · ' + t(sample ? 'title' : 'local');
  document.querySelector('nav').setAttribute('aria-label',zh ? '视图' : 'View');
  for (const n of document.querySelectorAll('[data-t]')) n.textContent = t(n.dataset.t);
  el('language').textContent = zh ? 'English' : '中文';
  el('language').lang = zh ? 'en' : 'zh-Hans';
  el('intro').hidden = !sample;
  el('custom').hidden = sample;
  el('choice').hidden = !sample;
  el('trial').hidden = !sample;
  el('selection').hidden = !entries || sample;
  el('sampleCite').hidden = !sample || !value;
  el('compare').textContent = t(pointer.files.length ? 'selected' : 'optional');
  el('remove').hidden = !pointer.files.length;
  el('check').disabled = inputs.some(n => !n.files.length);
  pressed('rule', !whole);
  pressed('card', whole);
  pressed('example', sample);
  pressed('local', !sample);
  const status = el('status');
  status.className = problem ? 'error' : '';
  if (!value) status.textContent = problem ? t(problem) : active ? t('loading') : '';
  // Focusing the heading reveals extra text. Keep that layout change outside
  // the live region so a screen reader does not repeat the entire result.
  const message = value ? outcome(status) : status.textContent;
  if (el('notice').textContent !== message) el('notice').textContent = message;
  status.hidden = !status.textContent;
  status.tabIndex = active ? -1 : 0;
  el('jump').hidden = sample || status.hidden || !!active;
  el('results').replaceChildren();
  el('digests').replaceChildren();
  el('proof').hidden = !value;
  el('handoff').hidden = true;
  el('request').textContent = '';
  setEntry(false);
  if (value) {
    const parts = sample ? exampleCards(value, whole, t, fmt) : fileTable(value, span, t, fmt);
    el('results').replaceChildren(...parts);
    receipts();
    requestDraft();
  }
}

function reset(keepEntries = false) {
  active = null;
  value = problem = span = undefined;
  el('proof').open = false;
  el('handoff').open = false;
  if (!keepEntries) {
    entries = null;
    el('entry').replaceChildren();
    el('start').value = el('end').value = '';
  }
}
function run(selected) {
  reset(!!selected);
  span = selected;
  const files = sample ? sampleFiles : inputs.map(n => n.files[0]);
  if (files.some(f => !f)) return render();
  if (!globalThis.crypto?.subtle || !globalThis.Worker) {
    problem = 'unavailable';
    return render();
  }
  const citation = sample ? approvedFile : pointer.files[0];
  active = { files, sample, span, citation };
  render();
  startNext();
}

// A file change invalidates the result immediately. Only the newest request
// waits. Let the current worker finish its file reads before releasing it.
function startNext() {
  if (running || !active) return;
  const request = active;
  running = request;
  let w, timer, url;
  const finish = r => {
    if (running !== request) return;
    clearTimeout(timer);
    w?.terminate();
    if (url) URL.revokeObjectURL(url);
    running = null;
    if (active !== request) return startNext();
    active = null;
    if (r.ok) {
      value = r.value;
      if (!sample && !span) {
        entries = value.reference;
        const options = entries.map((o,i) => new Option(String(i + 1), String(i + 1)));
        el('entry').replaceChildren(...options);
        setEntry(true);
      }
    } else {
      problem = r.code === 'range' ? 'rangeError' : r.code;
      if (problem !== 'rangeError') entries = null;
    }
    render();
  };
  try {
    url = URL.createObjectURL(source);
    w = new Worker(url);
    w.onmessage = event => finish(event.data);
    w.onerror = e => { e.preventDefault(); finish({ code: 'unavailable' }); };
    w.onmessageerror = () => finish({ code: 'invalid' });
    timer = setTimeout(() => finish({ code: 'timeout' }), 20000);
    w.postMessage(request);
  } catch {
    finish({ code: 'unavailable' });
  }
}
function clearFiles() {
  reset();
  el('approved').open = false;
  for (const input of [...inputs, pointer]) input.value = '';
  render();
}
for (const n of [...inputs, pointer]) n.onchange = () => { reset(); render(); };
el('remove').onclick = () => {
  pointer.value = '';
  reset();
  render();
  pointer.focus();
};
el('sampleCite').onclick = () => { if (sample && value) download(approvedFile); };
el('entry').onchange = () => { reset(true); setEntry(true); render(); };
for (const id of ['start','end']) el(id).oninput = () => { reset(true); render(); };
el('language').onclick = () => { zh = !zh; render(); };
el('local').onclick = () => {
  if (!sample) return;
  sample = false;
  clearFiles();
};
el('example').onclick = () => {
  sample = true;
  whole = false;
  clearFiles();
  run();
};
el('save').onclick = () => {
  if (value && !el('handoff').hidden) download(new File(
    [el('request').textContent], 'check.json', { type: 'application/json' }
  ));
};
el('check').onclick = () => run();
el('clear').onclick = clearFiles;
el('rule').onclick = () => { whole = false; render(); };
el('card').onclick = () => { whole = true; render(); };
el('apply').onclick = () => {
  const n = id => /^(0|[1-9][0-9]*)$/.test(el(id).value) ? Number(el(id).value) : NaN;
  run({ entry: n('entry'), start: n('start'), end: n('end') });
};
run();
