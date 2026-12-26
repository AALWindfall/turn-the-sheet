// SPDX-License-Identifier: Apache-2.0
// These bytes are fixed at build time. Never use the row inputs, answer file,
// or selected book to build downloads of guide evidence.
function assetBytes(encoded) {
  return Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
}
function publicDownload(name, id) {
  const button = btn(
    l('Save ', '保存 ') + name,
    () => {
      saveLocal(
        name,
        assetBytes(spotBundle.files[name]),
        name === 'files.v5' ? 'application/octet-stream' : 'application/json'
      );
    },
    'paper'
  );
  button.id = id;
  return button;
}
async function checkDigests(records) {
  const expected = { 'files.v5': records.pin.sha256 };
  for (const entry of Object.values(records.evidence)) {
    if (
      entry.cite.pack.byteSha256 !== records.pin.sha256 ||
      entry.cite.pack.stateRoot !== records.pin.stateRoot
    )
      return false;
    expected[entry.filename] = entry.cite.bundleSha256.slice(7);
  }
  for (const pair of Object.values(records.reads)) for (const item of pair) expected[item.file] = item.sha256;
  if (Object.keys(expected).length !== 16 || Object.keys(records.files).length !== 16) return false;
  for (const [name, digest] of Object.entries(expected)) {
    if (!Object.hasOwn(records.files, name)) return false;
    const hash = await crypto.subtle.digest('SHA-256', assetBytes(records.files[name]));
    if (Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('') !== digest)
      return false;
  }
  return true;
}
function evidenceControls(dest) {
  const area = el('div', 'evidenceTools');
  const result = el('span', '');
  result.id = 'byteStatus';
  result.setAttribute('role', 'status');
  const check = btn(
    l('Check 16 file digests', '核对 16 个文件的摘要'),
    async () => {
      check.disabled = true;
      try {
        const ok = await checkDigests(spotBundle);
        result.className = ok ? 'agrees' : 'problem';
        result.textContent = ok
          ? l('16 of 16 match the embedded digests.', '16 个文件均与内置摘要一致。')
          : l('Digest mismatch. Check the original release.', '文件摘要不符，请核对原始版本。');
      } catch {
        result.textContent = l(
          'Could not check locally. Run node proof.mjs recover in the installed project.',
          '浏览器无法核对，请在已安装依赖的项目里运行 node proof.mjs recover。'
        );
      } finally {
        check.disabled = false;
      }
    },
    'paper'
  );
  check.id = 'checkBytes';
  area.append(check, publicDownload('files.v5', 'getImage'), result);
  dest.append(
    area,
    el(
      'p',
      'hint',
      l(
        'This compares the image and 15 receipts with embedded digests. Match the pin to the published edition. At the project root run npm ci --ignore-scripts, then use the commands on each card. Replace verify with cite for the citation.',
        '本页核对知识包和 15 份回执的内置摘要。请另行核对公开版本的指纹。在项目根目录运行 npm ci --ignore-scripts 安装依赖，再执行各张卡上的命令。将 verify 换成 cite 可生成引用。'
      )
    )
  );
}
function ruleActions(key, entry) {
  const dest = el('div', 'cardTools');
  const labels = {
    spots: l(
      '1 · The first unequal pair sets the initial question.',
      '1 · 从两端找到第一对不同的方，选定首组问题。'
    ),
    cross: l(
      '2 · Other cells must independently support that direction.',
      '2 · 另选两方，观察结果必须支持同一方向。'
    ),
    drift: l(
      '3 · Try another pair or up to two extra sites to rule out a shift.',
      '3 · 更换复核点或补问至多两处，排除整行数偏一方导致的误判。'
    ),
  };
  if (labels[key]) dest.append(el('strong', 'mechanism', labels[key]));
  const command =
    'node node_modules/@knolo/cli/bin/knolo.mjs receipt verify ' + entry.filename + ' --pack files.v5';
  dest.append(publicDownload(entry.filename, 'receipt-' + key), el('code', '', command));
  return dest;
}
$('seeEvidence').addEventListener('click', () => {
  $('tour').close();
  $('trace').open = true;
  for (const key of ['spots', 'cross', 'drift']) $('note-' + key).parentElement.open = true;
  const start = $('note-spots');
  start.focus({ preventScroll: true });
  start.scrollIntoView({ block: 'start' });
});
