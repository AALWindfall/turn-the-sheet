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
  const { cols, dots, value, page } = selectedStrip();
  const alternatives = selectedBook.pages.get(page).filter((x) => x.value.length === value.length);
  show('openLocator', alternatives.length > 1);
  text(
    'openLocator',
    l(
      'Find the row among ' + alternatives.length + ' of this width',
      '在 ' + alternatives.length + ' 条同宽行中定位'
    )
  );
  text(
    'pefSpan',
    l(
      value.length + ' explicit cells · ' + cols + ' page columns · ' + dots + ' dots',
      '显式记录 ' + value.length + ' 方 · 页面 ' + cols + ' 列 · ' + dots + ' 点'
    )
  );
  text('pefValue', textRow(parseRow(value, dots)));
  const width =
    value.length === cols
      ? l('Width agrees with the column count. Keep all blank cells.', '行宽与列数一致。请保留所有空方。')
      : l(
          'Short row. Use only this span for practice. No blank padding is added. Check the physical boundaries independently.',
          '这一行未占满页面。只取已写出的部分练习，不自动补空方。请另行确认纸张边界。'
        );
  const grid =
    dots === 6
      ? l(
          'Six dots suffice for this row. If the paper uses eight, switch to 8 dots after import.',
          '本行用六点即可表示。若实物为八点，导入后请切换到八点。'
        )
      : l('This row requires 8 dots. Confirm the grid on the paper.', '本行需要八点，请核对实物点阵。');
  text('pefSpace', width + l(' ', '') + grid);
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
  if ($('pef').open) return;
  selectedBook = null;
  text('pefValue', '');
  $('pefPage').replaceChildren();
  $('pefRow').replaceChildren();
});
function showBook(xml) {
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
}
$('sampleBook').addEventListener('click', () => {
  $('help').close();
  showBook(spotBundle.practice);
});
$('pefFile').addEventListener('change', async () => {
  const file = $('pefFile').files[0];
  $('pefFile').value = '';
  if (!file) return;
  try {
    if (file.size > 2097152) throw new RowError('too large', 'file');
    const xml = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    showBook(xml);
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

// This separate, private check only selects a preview. Never feed these
// observations into the direction decision or export them with a handoff.
function reportLocation(plan, marks) {
  const n = marks.length;
  const answered = marks.filter(Boolean).length;
  const status = $('locateStatus');
  status.className = '';
  // The next action also carries the result if live output was interrupted.
  $('locateAgain').setAttribute('aria-describedby', 'locateStatus');
  const preview = $('locatePreview');
  preview.hidden = true;
  delete preview.dataset.row;
  if (answered !== n) {
    text('locateStatus', l(answered + ' of ' + n + ' answered', '已答 ' + answered + ' / ' + n + ' 项'));
    return;
  }
  const result = plan.match(marks.join(''));
  if (result.status === 'candidate') {
    const row = result.rows[0];
    text(
      'locateStatus',
      l(
        'Only row ' + row + ' fits. Check the row number and both ends before using the preview.',
        '只有第 ' + row + ' 行符合。请核实实物行号和两端，再决定是否采用预览。'
      )
    );
    preview.dataset.row = String(row);
    text('locatePreview', l('Preview row ' + row, '预览第 ' + row + ' 行'));
    $('locateAgain').removeAttribute('aria-describedby');
    preview.hidden = false;
    return;
  }
  const reasons = {
    none: l('No row fits. Check the page, edges and answers.', '无符合的行。请核对页面、边界和答案。'),
    unknown: l('An observation is unclear. Check it first.', '有位置不确定，请先复查。'),
    duplicate: l(
      'Several row numbers have the same pattern. Check the physical row.',
      '多行点位完全相同。请核对实物行号。'
    ),
    distance: l(
      'These checks cannot guard against one misread. Confirm the row separately.',
      '这些位置不足以排除一次误读。请另行确认行号。'
    ),
    budget: l(
      'Eight checks could not distinguish all patterns. Confirm the row separately.',
      '八处观察仍无法区分所有点位组合。请另行确认行号。'
    ),
    single: l(
      'Only one row has this width. Confirm the row separately.',
      '只有一行符合该宽度，请另行确认行号。'
    ),
  };
  status.className = 'hold';
  const rows = result.rows;
  const list = rows.slice(0, 12).join(l(', ', '、')) + (rows.length > 12 ? '…' : '');
  text(
    'locateStatus',
    reasons[result.status] +
      (rows.length
        ? l(
            ' Compatible rows (' + rows.length + ') · ' + list,
            ' 可能的行号（' + rows.length + ' 行）· ' + list
          )
        : '')
  );
}
function askLocation() {
  const { page, value } = selectedStrip();
  const plan = planPageSites(selectedBook.pages.get(page), value.length, { budget: 8, distance: 2 });
  const { width, dots, positions } = plan.question;
  text(
    'locateScope',
    l(
      'Page ' + page + ' · ' + plan.count + ' rows of ' + width + ' cells · ' + dots + '-dot positions',
      '第 ' + page + ' 页 · 共 ' + plan.count + ' 行为 ' + width + ' 方 · ' + dots + ' 点位置'
    )
  );
  const area = $('locateQuestions');
  area.replaceChildren();
  if (positions.length) {
    renderPositions(
      area,
      { pairs: [], guards: positions, dots },
      state.zh,
      null,
      (marks) => reportLocation(plan, marks),
      'loc-'
    );
    $('loc-tabChoices').setAttribute('aria-describedby', 'locateNote');
  }
  // Nested dialogs may only announce the focused control. Keep the context
  // reachable via Tab even if the dialog description was skipped.
  $('closeLocator').setAttribute(
    'aria-describedby',
    positions.length ? 'locateTitle locateScope' : 'locateTitle locateScope locateStatus'
  );
  reportLocation(
    plan,
    positions.map(() => '')
  );
  show('locateAgain', !!positions.length);
  // On entry let the dialog announce its scope at the Close button.
  // Moving focus twice in one turn can suppress the entire description.
  if (!$('locate').open) $('locate').showModal();
  else $(positions.length ? 'loc-tabChoices' : 'closeLocator').focus({ preventScroll: true });
  $('locate').scrollTop = 0;
}
$('openLocator').addEventListener('click', askLocation);
$('locateAgain').addEventListener('click', askLocation);
$('closeLocator').addEventListener('click', () => $('locate').close());
$('locate').addEventListener('close', () => {
  if ($('locate').open) return;
  $('locateQuestions').replaceChildren();
  text('locateStatus', '');
  text('locateScope', '');
  text('locatePreview', '');
  delete $('locatePreview').dataset.row;
  show('locatePreview', false);
});
$('locatePreview').addEventListener('click', () => {
  const row = Number($('locatePreview').dataset.row);
  const { page, value } = selectedStrip();
  const index = selectedBook.pages.get(page).findIndex((x) => x.row === row && x.value.length === value.length);
  if (index < 0) return;
  $('locate').close();
  $('pefRow').value = String(index);
  previewStrip();
  $('pefRow').focus();
});
