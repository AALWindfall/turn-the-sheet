// SPDX-License-Identifier: Apache-2.0
// Shared rendering for the checker and the separate, printable reader sheet.
// Keep the generated reader self-contained: no predictions or evidence objects.
import { questionFormat, replyFormat } from './crosscheck.mjs';

export function readerPositions(q) {
  const list = q.pairs.flatMap(({ left, right, site }) => [
    { cell: left, site },
    { cell: right, site },
  ]);
  return [...list, ...q.guards]
    .map((p, index) => ({ ...p, index }))
    .sort((a, b) => a.cell - b.cell || a.site - b.site);
}
export function renderPositions(host, q, zh, marks, onChange, prefix = '') {
  const choose = (en, cn) => (zh ? cn : en);
  const names = choose(
    [
      'upper left',
      'row 2 left',
      'row 3 left',
      'upper right',
      'row 2 right',
      'row 3 right',
      'bottom left',
      'bottom right',
    ],
    ['左上', '第二排左侧', '第三排左侧', '右上', '第二排右侧', '第三排右侧', '最下排左侧', '最下排右侧']
  );
  const words = [
    ['1', 'Dent', '有凹点'],
    ['0', 'Clear', '无凹点'],
    ['?', 'Unsure', '不确定'],
  ];
  const build = (tag, cls = '', value = '') => {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = value;
    return node;
  };
  host.replaceChildren();
  const positions = readerPositions(q);
  const values = positions.map((_, i) => marks?.[i] ?? '');
  const groups = [];
  const mode = build('input');
  function fill(options, index) {
    options.replaceChildren();
    for (const [v, en, cn] of words) {
      const id = prefix + 's' + index + '-' + (v === '?' ? 'x' : v);
      if (onChange && mode.checked) {
        const button = build('button', 'probeChoice', choose(en, cn));
        button.id = id;
        button.type = 'button';
        button.value = v;
        button.setAttribute('aria-pressed', String(values[index] === v));
        button.addEventListener('click', () => {
          values[index] = values[index] === v ? '' : v;
          for (const b of options.children) b.setAttribute('aria-pressed', String(b.value === values[index]));
          onChange(values.slice());
        });
        options.append(button);
        continue;
      }
      const option = build('label');
      const radio = build('input');
      radio.type = 'radio';
      radio.name = prefix + 'point-' + index;
      radio.autocomplete = 'off';
      radio.id = id;
      radio.value = v;
      radio.checked = values[index] === v;
      radio.disabled = !onChange;
      radio.addEventListener('change', () => {
        values[index] = v;
        onChange(values.slice());
      });
      option.append(radio, build('span', '', choose(en, cn)));
      options.append(option);
    }
  }
  if (onChange) {
    // In browse mode a screen reader can consume the arrow keys. Keep
    // ordinary radio groups by default and offer a button for every choice.
    const label = build('label', 'probeMode');
    const caption = build('span');
    const hint = build('span', 'probeTip');
    mode.id = prefix + 'tabChoices';
    mode.type = 'checkbox';
    mode.autocomplete = 'off';
    mode.checked = host.dataset.tabChoices === 'true';
    const describe = () => {
      hint.textContent = mode.checked
        ? choose('Press Space again to clear an answer.', '再按一次空格可取消选择。')
        : choose('Useful if arrow keys read text.', '读屏器占用方向键时可开启。');
    };
    describe();
    caption.append(
      build('strong', '', choose('Use Tab and Space for all choices', '用 Tab 和空格键逐项作答')),
      hint
    );
    label.append(mode, caption);
    host.append(label);
    mode.addEventListener('change', () => {
      host.dataset.tabChoices = String(mode.checked);
      describe();
      for (const [options, index] of groups) fill(options, index);
    });
  }
  for (const { cell, site, index } of positions) {
    const field = build('fieldset', 'probeLine');
    const where = choose('Cell ' + cell, '第 ' + cell + ' 方');
    const hint = choose('Site ' + site + ' · ' + names[site - 1], '位置 ' + site + ' · ' + names[site - 1]);
    const legend = build('legend', 'probeHidden', where + ' · ' + hint);
    const label = build('div', 'probeWhere');
    label.setAttribute('aria-hidden', 'true');
    label.append(build('strong', '', where), build('span', '', hint));
    const grid = build('div', 'probeMap');
    grid.setAttribute('aria-hidden', 'true');
    for (const n of [1, 4, 2, 5, 3, 6, 7, 8].slice(0, q.dots))
      grid.append(build('span', n === site ? 'probeMark' : '', String(n)));
    const options = build('div', 'probeOptions');
    groups.push([options, index]);
    fill(options, index);
    field.append(legend, grid, label, options);
    host.append(field);
  }
}
export const positionStyles = `
.probeLine{min-width:0;display:grid;grid-template-columns:46px minmax(120px,1fr) minmax(210px,1.35fr);align-items:center;gap:12px;border:0;border-bottom:1px solid #d5dcee;padding:9px 1px;margin:0;break-inside:avoid}
.probeMode{display:flex;align-items:center;gap:10px;background:#e9eeff;color:#2035ab;border-radius:5px;padding:9px 12px;margin:8px 0 12px;font:14px/1.45 'Segoe UI','Microsoft YaHei',system-ui,sans-serif;cursor:pointer}
.probeMode input{accent-color:#3049d3;flex:none;width:18px;height:18px;margin:0;cursor:pointer}
.probeMode input:focus-visible{outline:3px solid #3049d3;outline-offset:3px}
.probeMode input:focus-visible+span{outline:0}
.probeMode span{display:flex;flex-wrap:wrap;gap:1px 10px}
.probeTip{color:#506080}
.probeLine:first-of-type{border-top:1px solid #d5dcee}
.probeHidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.probeWhere{display:grid;gap:1px;font-size:16px;line-height:1.32}
.probeWhere span{font-size:13px;color:#506080}
.probeMap{display:grid;grid-template-columns:repeat(2,16px);justify-content:center;gap:3px 6px}
.probeMap span{display:grid;place-items:center;font:600 11px/1 Consolas,monospace;border:1px solid #92a1c3;width:16px;height:16px;border-radius:50%;background:white;color:#506080}
.probeMap .probeMark{background:#3049d3;color:white;outline:2px solid #3049d3;border-color:white}
.probeOptions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}
.probeOptions label{position:relative;cursor:pointer;display:block;margin:0}
.probeOptions input{position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer;margin:0}
.probeOptions span,.probeOptions button.probeChoice{display:grid;min-width:0;place-items:center;text-align:center;min-height:42px;font-size:14px;line-height:1.22;font-weight:600;padding:5px 3px;color:#141d38;background:#ffffff;border:1px solid #92a1c3;border-radius:5px}
.probeOptions input:checked+span,.probeOptions button.probeChoice[aria-pressed=true]{text-decoration:underline;text-underline-offset:3px;background:#3049d3;border-color:#3049d3;color:white}
.probeOptions input:focus-visible+span,.probeOptions button.probeChoice:focus-visible{outline:3px solid #3049d3;outline-offset:2px}
.probeOptions input:not(:disabled):hover+span,.probeOptions button.probeChoice:hover{box-shadow:inset 0 0 0 1px #2035ab}
.probeOptions input:disabled:not(:checked)+span{color:#506080;background:transparent;border-color:#d5dcee}
.probeOptions input:disabled{cursor:default}
@media(max-width:540px){
.probeLine{grid-template-columns:40px minmax(0,1fr);gap:7px 10px;padding:8px 2px}
.probeWhere{display:flex;gap:4px 10px;flex-wrap:wrap;align-items:baseline}
.probeOptions{grid-column:1/-1}
.probeOptions span,.probeOptions button.probeChoice{min-height:40px}
}
@media(forced-colors:active){
.probeMap .probeMark,.probeOptions input:checked+span,.probeOptions button.probeChoice[aria-pressed=true]{outline:3px solid Highlight}
.probeOptions input:focus-visible+span,.probeOptions button.probeChoice:focus-visible{outline:3px dashed Highlight}
}
@media print{
.probeMode{display:none}
.probeMap .probeMark{outline:2px solid black;color:black;background:white;font-weight:bold}
.probeOptions span,.probeOptions input:checked+span,.probeOptions button.probeChoice,.probeOptions button.probeChoice[aria-pressed=true]{color:black;text-decoration:none;border:0;background:white;display:flex;align-items:center;gap:5px}
.probeOptions span::before,.probeOptions button.probeChoice::before{content:'□';font-size:20px}
.probeOptions input:checked+span::before,.probeOptions button.probeChoice[aria-pressed=true]::before{content:'☒'}
.probeLine{grid-template-columns:46px 1fr 1.4fr;gap:8px}
.probeOptions{grid-column:auto}
}`;

function readerApp(q, replyTag) {
  const byID = (id) => document.getElementById(id);
  let zh = document.documentElement.lang === 'zh-CN',
    answers = [];
  const lang = (a, b) => (zh ? b : a);
  function status() {
    const n = answers.filter(Boolean).length;
    byID('progress').textContent = lang(
      n + ' of ' + readerPositions(q).length + ' answered',
      '已答 ' + n + ' / ' + readerPositions(q).length + ' 项'
    );
    byID('return').disabled = n !== readerPositions(q).length;
  }
  function display() {
    document.documentElement.lang = zh ? 'zh-CN' : 'en';
    byID('language').textContent = lang('中文', 'English');
    byID('language').lang = zh ? 'en' : 'zh-CN';
    byID('print').textContent = lang('Print', '打印');
    byID('tag').textContent = lang('RETURN ID · ', '回传编号 · ') + q.id.slice(0, 8);
    byID('title').textContent = document.title = lang('Read the back of the sheet', '观察纸张背面');
    byID('intro').textContent = lang(
      q.dots +
        '-dot grid. Top edge up, dents facing you. Count all ' +
        q.width +
        ' cells from the left, including blanks. Check only the circled positions. Stop if the row, face, grid or either end is uncertain.',
      q.dots +
        ' 点盲文。将纸张顶边朝上，凹点面朝向自己。从左数共 ' +
        q.width +
        ' 方，空方也计入。只检查圈出的位置。如果行、纸面、点阵或两端位置不确定，请先停下核实。'
    );
    byID('return').textContent = lang('Save reply', '保存答复');
    byID('help').textContent = lang(
      'Return the saved JSON to the person who asked. Nothing is sent automatically.',
      '请将保存的 JSON 交回提问人。本页不会自动发送任何内容。'
    );
    renderPositions(byID('rows'), q, zh, answers, (x) => {
      answers = x;
      status();
    });
    byID('tabChoices').setAttribute('aria-describedby', 'intro');
    status();
  }
  byID('language').addEventListener('click', () => {
    zh = !zh;
    display();
  });
  byID('print').addEventListener('click', () => window.print());
  byID('return').addEventListener('click', () => {
    const marks = answers.join('');
    if (marks.length !== readerPositions(q).length) return;
    const packet = { ...q, format: replyTag, marks };
    const link = document.createElement('a');
    link.download = 'reply-' + q.id.slice(0, 8) + '.json';
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(packet, null, 2) + '\n'], { type: 'application/json' })
    );
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  });
  display();
}
export function readerHTML(q, zh = false) {
  // Reconstruct the public payload from a narrow allow-list even if a caller
  // attached a private input, an answer key or predictions to the question.
  const valid = (n, max) => Number.isInteger(n) && n >= 1 && n <= max;
  if (
    q?.format !== questionFormat ||
    typeof q.id !== 'string' ||
    !/^[a-f0-9]{32}$/.test(q.id) ||
    ![6, 8].includes(q.dots) ||
    !valid(q.width, 64) ||
    !Array.isArray(q.pairs) ||
    q.pairs.length !== 2 ||
    !Array.isArray(q.guards) ||
    q.guards.length > 2
  )
    throw Error('No releasable question');
  const shared = {
    format: questionFormat,
    id: q.id,
    width: q.width,
    dots: q.dots,
    pairs: q.pairs.map(({ left, right, site }) => ({ left, right, site })),
    guards: q.guards.map(({ cell, site }) => ({ cell, site })),
  };
  if (readerPositions(shared).some(({ cell, site }) => !valid(cell, q.width) || !valid(site, q.dots)))
    throw Error('Invalid position');
  const payload = JSON.stringify(shared).replaceAll('<', '\\u003c');
  return `<!doctype html>
<html lang="${zh ? 'zh-CN' : 'en'}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Turn the Sheet</title><style>
*{box-sizing:border-box}body{font:16px/1.48 'Segoe UI','Microsoft YaHei',system-ui,sans-serif;color:#141d38;background:#f5f7fc;margin:0;padding:clamp(10px,3vw,32px)}
main{max-width:700px;margin:auto;padding:clamp(12px,3vw,30px);background:#ffffff;border:1px solid #d5dcee;border-top:5px solid #3049d3;border-radius:8px}
#tag{font-family:Consolas,'Microsoft YaHei',monospace}
header,footer{display:flex;align-items:center;gap:10px;flex-wrap:wrap}#tag,#progress{margin-right:auto;color:#2035ab;letter-spacing:.04em;font-weight:650;font-size:14px}
h1{font:700 clamp(24px,4vw,32px)/1.2 'Segoe UI Variable Display','Segoe UI','Microsoft YaHei',system-ui,sans-serif;letter-spacing:-.03em;margin:18px 0 10px}
:lang(zh) h1{letter-spacing:normal}p{margin:8px 0 16px;color:#506080}
button{font-weight:600;line-height:1.35;font-family:inherit;font-size:15px;cursor:pointer;border-radius:5px;padding:9px 12px;border:1px solid #92a1c3;color:#2035ab;background:white}
button:hover:not(:disabled){background:#e9eeff;border-color:#3049d3}
button:focus-visible{outline:3px solid #3049d3;outline-offset:3px}
#return:hover:not(:disabled){background:#2035ab}
#return{background:#3049d3;color:white;border-color:#3049d3}#return:disabled{background:#f5f7fc;color:#506080;cursor:default;border-color:#d5dcee}
footer{margin-top:17px}#help{font-size:14px;margin-bottom:0}
@media(max-width:490px){#tag{flex-basis:100%}header button{font-size:14px;padding:7px 12px}}
${positionStyles}
@media print{body,main{background:white;color:black;padding:0;border:none}button,footer,#help{display:none}
#tag,p,.probeMap span,.probeWhere span{color:black}.probeLine{border-color:#747474}}
</style></head><body><main><header><span id="tag"></span><button id="language"></button><button id="print"></button></header>
<h1 id="title"></h1><p id="intro"></p><div id="rows"></div><footer><span id="progress" role="status"></span><button id="return" disabled></button></footer><p id="help"></p></main>
<noscript>Enable local JavaScript. 请启用本地 JavaScript。</noscript>
<script>
${readerPositions}
${renderPositions}
(${readerApp})(${payload},${JSON.stringify(replyFormat)});
<\/script></body></html>`;
}
