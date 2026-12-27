// SPDX-License-Identifier: Apache-2.0
export function item(tag, cls, ...children) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.append(...children);
  return el;
}

function diagram(pair) {
  const strip = item('div','strip');
  strip.setAttribute('aria-hidden','true');
  if (!pair) strip.classList.add('unmarked');
  for (let i = 1; i <= 4; i++) {
    const cell = item('div','cell');
    for (const site of [1, 4, 2, 5, 3, 6]) {
      const mark = pair && (i === pair.left || i === pair.right) && site === pair.site;
      cell.append(item('i', mark ? 'dot chosen' : 'dot'));
    }
    strip.append(cell);
  }
  return strip;
}

export function exampleCards(value, whole, t, fmt) {
  const cards = item('div','cards');
  value.comparisons.forEach((r, i) => {
    const m = whole ? r.rows[0] : r.rule;
    const complete = m.status === 'covered';
    const row = item('article','sheet' + (complete ? ' pass' : ''));
    row.append(
      item('div','caption', item('h2','',t(i ? 'after' : 'before')),
        item('span','badge',t(complete ? 'ready' : 'hold'))),
      item('p','meta',t('cap') + ' ' + fmt(r.excerptEnd) + ' B'),
      item('div','score',item('b','',fmt(m.overlap)), ' / ' + fmt(m.end - m.start) + ' ' + t('bytes'))
    );
    // The outline is a placeholder. It is never part of the parsed input.
    const tail = item('code','snippet');
    const last = r.text.slice(r.text.lastIndexOf('"flat"'));
    tail.append('…' + (r.parsed ? last.slice(0, -1) : last));
    const brace = item('span','brace' + (r.parsed ? '' : ' ghost'), '}');
    if (!r.parsed) brace.setAttribute('aria-hidden','true');
    tail.append(brace);
    row.append(tail, item('p','sub', t(r.parsed ? 'parsed' : 'cut')));
    const answer = item('div','answer');
    if (whole) {
      answer.append(item('div','',item('strong','',fmt(m.missing) + ' ' + t('missing')),
        item('p','reason',t(r.parsed ? 'completeRule' : 'needsCard'))));
    } else if (!r.pair) {
      answer.append(item('div','',item('strong','',t('badRule')),item('p','reason',t('waiting')), diagram(null), item('p','sub',t('withheld'))));
    } else {
      const {left, right} = r.pair;
      answer.append(item('div','',item('strong','',[t('where'), left, t('and'), right].join(' ')),
        item('p','reason',t('guide')),diagram(r.pair),item('p','sub',t('marks'))));
    }
    row.append(answer, item('details','json',item('summary','',t('json')),item('pre','',r.text)));
    cards.append(row);
  });
  return [cards, item('p','note',t(whole ? 'cardHelp' : 'ruleHelp'))];
}

export function fileTable(value, selection, t, fmt) {
  const [r] = value.comparisons;
  const title = item('h2','', t(r.covered ? 'replay' : 'missed'));
  const table = item('table','');
  const head = item('tr','');
  for (const key of ['entry','object','span','present','rank','outcome']) {
    const cell = item('th','',t(key));
    cell.scope = 'col';
    head.append(cell);
  }
  const body = item('tbody','');
  for (const [i, row] of r.rows.entries()) {
    const entry = selection?.entry ?? i + 1;
    const object = value.reference[entry - 1].objectId;
    const txt = object.replace(/^sha256-/, '').slice(0, 12);
    const id = item('abbr','',txt + '…');
    id.title = object;
    body.append(item('tr','',
      item('td','',String(entry)),
      item('td','',id),
      item('td','', '[' + row.start + ', ' + row.end + ')'),
      item('td','',fmt(row.overlap) + ' / ' + fmt(row.end - row.start)),
      item('td','', row.position === null ? '—' : String(row.position)),
      item('td','',t(row.status))));
  }
  table.append(item('thead','',head), body);
  table.setAttribute('role','table');
  for (const section of [table.tHead,body]) section.setAttribute('role','rowgroup');
  for (const tr of table.rows) {
    tr.setAttribute('role','row');
    for (const [i,cell] of Array.from(tr.cells).entries()) {
      cell.setAttribute('role',tr === head ? 'columnheader' : 'cell');
      if (tr !== head) cell.dataset.field = head.cells[i].textContent;
    }
  }
  const scroll = item('div','table',table);
  scroll.setAttribute('role','region');
  scroll.setAttribute('aria-label',title.textContent);
  scroll.tabIndex = 0;
  const warning = r.relation === 'differentId' ? [] : [item('p','warning', t(r.relation))];
  return [...warning,title,item('p','meta',t(r.queryChanged ? 'different' : 'same') + ' ' + t('tested')),scroll];
}
