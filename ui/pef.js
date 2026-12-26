// SPDX-License-Identifier: Apache-2.0
// Select literal cells in one Portable Embosser Format row. Never guess
// padding, physical page boundaries, row gaps, language or an embossing mode.
function practiceRows(xml) {
  const bad = () => {
    throw new RowError('pef', 'file');
  };
  if (
    typeof xml !== 'string' ||
    xml.length > 2097152 ||
    /<!DOCTYPE|<!ENTITY|<\?xml-stylesheet|\u0000/i.test(xml)
  )
    bad();
  const ns = 'http://www.daisy.org/ns/2008/pef';
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const root = doc.documentElement;
  const is = (e, tag) => e.namespaceURI === ns && e.localName === tag;
  if (
    !is(root, 'pef') ||
    root.getAttribute('version') !== '2008-1' ||
    doc.getElementsByTagName('parsererror').length
  )
    bad();
  const children = (parent, tag) => Array.from(parent.children).filter((e) => is(e, tag));
  const bodies = children(root, 'body');
  if (bodies.length !== 1) bad();
  const pages = new Map();
  let page = 0,
    skipped = 0,
    accepted = 0;
  for (const volume of children(bodies[0], 'volume'))
    for (const section of children(volume, 'section')) {
      const raw = section.getAttribute('cols') ?? volume.getAttribute('cols');
      if (!/^[1-9][0-9]{0,5}$/.test(raw)) bad();
      const cols = Number(raw);
      for (const sheet of children(section, 'page')) {
        page++;
        let row = 0;
        for (const entry of children(sheet, 'row')) {
          row++;
          if (skipped + accepted >= 10000 || page > 10000) bad();
          const value = entry.textContent;
          if (
            entry.children.length ||
            !value ||
            value.length > Math.min(64, cols) ||
            /[^\u2800-\u28ff]/u.test(value)
          ) {
            skipped++;
            continue;
          }
          if (!pages.has(page)) pages.set(page, []);
          const dots = /[\u2840-\u28ff]/u.test(value) ? 8 : 6;
          pages.get(page).push({ page, row, cols, dots, value });
          accepted++;
        }
      }
    }
  if (!accepted) bad();
  return { pages, skipped, accepted };
}
let selectedBook = null;
const selectedStrip = () => selectedBook.pages.get(Number($('pefPage').value))[Number($('pefRow').value)];
function previewStrip() {
  const { cols, dots, value } = selectedStrip();
  text(
    'pefSpan',
    l(
      value.length + ' explicit cells · ' + cols + ' page columns · ' + dots + ' dots',
      '显式记录 ' + value.length + ' 方 · 页面 ' + cols + ' 列 · ' + dots + ' 点'
    )
  );
  text('pefValue', textRow(parseRow(value, dots)));
  text(
    'pefSpace',
    value.length === cols
      ? l('Width agrees with the column count. Keep all blank cells.', '行宽与列数一致。请保留所有空方。')
      : l(
          'Short row. Use only this span for practice. No blank padding is added. Check the physical boundaries independently.',
          '这一行未占满页面。只取已写出的部分练习，不自动补空方。请另行确认纸张边界。'
        )
  );
}
function listRows() {
  const menu = $('pefRow');
  menu.replaceChildren();
  selectedBook.pages.get(Number($('pefPage').value)).forEach(({ row, value }, i) => {
    menu.append(
      new Option(
        l('Row ' + row + ' · ' + value.length + ' cells', '第 ' + row + ' 行 · ' + value.length + ' 方'),
        String(i)
      )
    );
  });
  previewStrip();
}
$('pefPage').addEventListener('change', listRows);
$('pefRow').addEventListener('change', previewStrip);
$('openPEF').addEventListener('click', () => $('pefFile').click());
$('closePEF').addEventListener('click', () => $('pef').close());
$('pef').addEventListener('close', () => {
  selectedBook = null;
  text('pefValue', '');
  $('pefPage').replaceChildren();
  $('pefRow').replaceChildren();
});
$('pefFile').addEventListener('change', async () => {
  const file = $('pefFile').files[0];
  $('pefFile').value = '';
  if (!file) return;
  try {
    if (file.size > 2097152) throw new RowError('too large', 'file');
    const xml = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    selectedBook = practiceRows(xml);
    const { pages, accepted, skipped } = selectedBook;
    text(
      'pefInfo',
      l(
        accepted + ' available rows. Skipped ' + skipped + ' empty, non-pattern or out-of-width rows.',
        '可用 ' + accepted + ' 行。跳过了 ' + skipped + ' 行空记录、非盲文内容或超宽记录。'
      )
    );
    $('pefPage').replaceChildren();
    for (const page of pages.keys())
      $('pefPage').append(new Option(l('Page ' + page, '第 ' + page + ' 页'), String(page)));
    listRows();
    $('pef').showModal();
    $('pefPage').focus();
  } catch {
    selectedBook = null;
    $('restored').classList.add('problem');
    text(
      'restored',
      l(
        'Choose a UTF-8 PEF 2008-1 file up to 2 MiB with a 1–64 cell row. Current rows kept.',
        '请选择不超过 2 MiB 的 UTF-8 PEF 2008-1 文件，至少一行含 1 至 64 方。已保留当前输入。'
      )
    );
  }
});
$('applyPEF').addEventListener('click', () => {
  const { value, dots } = selectedStrip();
  $('pef').close();
  $('front').value = textRow(parseRow(value, dots));
  $('back').value = '';
  $('order').value = 'unknown';
  $('strict').checked = false;
  $(dots === 6 ? 'six' : 'eight').checked = true;
  Object.assign(state, { idx: 0, trial: 0, hist: [], custom: true });
  render(true);
  $('back').removeAttribute('aria-invalid');
  $('summary').className = 'ask';
  text('status', l('Target ready', '已选阅读目标'));
  text('outcome', l('Enter the back record.', '请填写纸背记录。'));
  text(
    'description',
    l(
      'Use exactly ' + value.length + ' cells, including blanks. Confirm the edges before comparing.',
      '请保留空方，填写完整的 ' + value.length + ' 方。先确认两端边界再核对。'
    )
  );
  $('back').focus();
});
