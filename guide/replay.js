// SPDX-License-Identifier: Apache-2.0
// The built-in set is intentionally read-only. Open the classroom and
// quote pages separately to inspect your own files.
const replay = (() => {
  'use strict';
  const paths = {
    brace: 'receiver/Check-the-rule.html', worksheet: 'Turn-the-Sheet.html',
    select: 'receiver/Select-a-passage.html', windows: null,
    receipts: 'Receipt-map.html', quote: 'Quote-check.html',
    lab: 'Search-lab.html', order: 'Mount-order.html',
    compare: 'Reading-window.html', upgrade: 'Reader-check.html',
  };
  const origin = 'https://turn-the-sheet.frankpistachio8.chatgpt.site';
  const link = slug => {
    if (!Object.hasOwn(paths, slug)) throw new Error('Unknown demo');
    const route = slug === 'brace' ? '/' : '/' + slug + '/';
    // Only the web edition at /start has the short routes. A source ZIP
    // served at /subdir/Start.html still needs its sibling files.
    if (/^https?:$/.test(location.protocol) && /^\/start(?:\/(?:index\.html)?)?$/.test(location.pathname)) return route;
    return paths[slug] || origin + route;
  };
  const workerSource = @@WORKER@@;
  function readArchive() {
    try {
      const rows = JSON.parse(document.getElementById('receipt-set').textContent);
      const packed = JSON.parse(document.getElementById('payload').textContent);
      if (!Array.isArray(rows) || rows.length !== 61 || new Set(rows.map(r => r.id)).size !== 61 ||
          rows.some(r => !/^qr_[a-f0-9]{24}$/.test(r.id) || typeof r.key !== 'string') ||
          !packed || typeof packed !== 'object' || Array.isArray(packed)) return null;
      const images = Object.create(null);
      for (const [name, data] of Object.entries(packed)) {
        try {
          images[name] = Uint8Array.from(atob(data), c => c.charCodeAt(0));
        } catch {
          // The other three images can still be checked independently.
          images[name] = new Uint8Array();
        }
      }
      return { rows, images };
    } catch {
      return null;
    }
  }
  const { rows = [], images = {} } = readArchive() || {};
  const prior = new Map();
  let busy = false;
  async function run(onItem) {
    if (busy || typeof onItem !== 'function' || rows.length !== 61 ||
        new Set(rows.map(r => r.id)).size !== rows.length) throw new Error('Cannot start replay.');
    busy = true;
    prior.clear();
    let url, worker, timer;
    try {
      url = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
      worker = new Worker(url);
      await new Promise((resolve, reject) => {
        const fail = () => reject(new Error('Could not finish local verification.'));
        timer = setTimeout(fail, 90000);
        worker.onerror = fail;
        worker.onmessageerror = fail;
        worker.onmessage = ({ data }) => {
          if (data?.done) {
            if (prior.size === rows.length) resolve();
            else fail();
            return;
          }
          const item = data?.item;
          if (!item || item.id !== rows[prior.size]?.id || prior.has(item.id) || typeof item.ok !== 'boolean') {
            fail();
            return;
          }
          prior.set(item.id, item);
          try { onItem(item); } catch { fail(); }
        };
        worker.postMessage({ images, rows });
      });
    } finally {
      clearTimeout(timer);
      worker?.terminate();
      if (url) URL.revokeObjectURL(url);
      busy = false;
    }
  }
  function download(id, which) {
    const row = rows.find(r => r.id === id);
    if (!row || !/^qr_[a-f0-9]{24}$/.test(id)) return;
    let name, bytes;
    switch (which) {
      case 'receipt':
        name = id + '.json';
        bytes = new TextEncoder().encode(row.raw);
        break;
      case 'image':
        name = { slate: 'files.v5', skills: 'windows.v5', 'support-policy': 'support-policy.v5',
          trialatlas: 'trialatlas.v5' }[row.source];
        bytes = images[row.source];
        break;
      case 'result': {
        const item = prior.get(id);
        if (!item?.ok) return;
        name = id + '.result.json';
        const result = { verify: item.verify, cite: item.cite };
        bytes = new TextEncoder().encode(JSON.stringify(result, null, 2) + '\n');
        break;
      }
      default: return;
    }
    if (!name || !bytes?.length) throw new Error('File unavailable');
    const type = which === 'image' ? 'application/octet-stream' : 'application/json';
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    try {
      const a = document.createElement('a');
      a.download = name;
      a.href = url;
      document.body.append(a);
      a.click();
      a.remove();
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }
  }
  return Object.freeze({ link, run, download, rows });
})();
