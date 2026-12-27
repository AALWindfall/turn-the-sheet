// SPDX-License-Identifier: Apache-2.0
// Short labels live here. Explanations that depend on a result sit next
// to the conditions that produce them.
// Both the page and the published MCP demo start from the same questions.
export function pairQuestions(template) {
  const copy = structuredClone(template);
  copy.after = 2;
  copy.cases[2].query = copy.imageId === 'slate' ? 'CRLF fixtures?' : 'blank advances width';
  return copy;
}

export const labels = {
  skip: ['Skip to the experiment', '跳到实验'],
  lab: ['Search lab', '现场检索'],
  title: ['Which passage did the upgrade lose?', '升级后，哪段原文丢了？'],
  intro: [
    'Edit a question, run two versions of Knolo, and take the new receipts with you. All searches run in this browser.',
    '自己改题，在浏览器里运行两个版本的 Knolo，还能带走这次检索新生成的回执。'
  ],
  source: ['Test material', '测试材料'],
  windows: ['Windows CI', 'Windows CI'],
  sheet: ['Braille sheet', '盲文练习'],
  pair: ['Two packs', '两份资料'],
  local: ['My files', '我的文件'],
  reset: ['Reset example', '重置示例'],
  heading: ['Search settings', '检索设置'],
  private: [
    'Use files you trust and have permission to test. Open the offline HTML for sensitive work. A principal identifies a policy rule. It cannot verify your identity.',
    '只选用可信且获准测试的文件。涉及敏感资料时，请用离线 HTML。主体名称用于匹配策略，不能证明用户身份。'
  ],
  chooseImage: ['Knolo image · .v5 · up to 2 MiB', 'Knolo 镜像 · .v5 · 至多 2 MiB'],
  choosePolicy: ['Committed policy · JSON · up to 64 KiB', '对应的策略 · JSON · 至多 64 KiB'],
  principal: ['Principal in the policy', '策略中的主体名称'],
  mount: ['Mount ID for both readers', '两版共用的挂载 ID'],
  old: ['Old limit · 0.2.2', '旧版条数 · 0.2.2'],
  next: ['New limit · 0.2.5', '新版条数 · 0.2.5'],
  trial: ['Extra limit to test', '另测的条数'],
  bytes: ['Bytes per hit', '每条字节上限'],
  strict: ['Require every check to pass', '要求新版每道题都通过'],
  edit: ['Edit questions and passages', '修改问题和指定原文'],
  guidance: [
    'Each question needs an exact quote or an expected empty result. Use ordinary spaces and ASCII punctuation in the query. For a short literal, try double quotes, e.g. "14".',
    '为每道题指定原文，或要求没有命中。查询请用单个空格和英文标点。短词可尝试英文双引号，例如 "14"。'
  ],
  add: ['+ Add question', '＋ 增加问题'],
  contextHelp: [
    'Prefix and suffix select one occurrence. Only the quote counts unless you require the whole chunk. Exact text includes line breaks and spaces. Maximum six questions, four passages each.',
    '前后文只用来区分重复出现的原文。默认仅要求引文，勾选整段后则要求完整片段。换行与空格必须一致。最多六道题，每题四处原文。'
  ],
  inspect: ['Check plan first', '先检查计划'],
  stop: ['Cancel run', '取消运行'],
  how: ['What runs here, and what stays private?', '运行了哪些程序？如何保护自己的资料？'],
  scope: ['What runs for each question', '每道题如何复验'],
  scope1: [
    'Each version searches the same image in a fresh Tools service. Two packs then tests the newer version with both images mounted. Each searched image gets its own caller-redacted receipt, verified and cited by the CLI. We check the bytes against the source, plus the required ranges and ranks.',
    '两个版本用独立的 Tools 服务检索同一份镜像。“两份资料”还会在新版同时挂载两份镜像，比较检索范围。每份被检索的镜像各有一份隐藏了调用者的回执，由 CLI 复验和引用。返回字节会与原文对照，逐项检查范围和名次。'
  ],
  scope2: [
    'This checks retrieval. It cannot judge an AI response, authenticate a person or test your installed host. Text must fit in a single chunk. A rank of 2 means within the first two hits. A control passes only if a real query returns no hits.',
    '这里核验检索交付。它不能评判模型答案、核实人员身份或测试你已安装的宿主。每处原文须在一个片段内。名次 2 表示最迟第二条。空白对照只在有有效检索词且无命中时通过。'
  ],
  storage: ['Private work and limits', '本地资料与限制'],
  data1: [
    'The app runs in a temporary worker with memory-only file operations. It sends no queries or files and saves no history. A hosted page still needs an initial request. Use a trusted offline copy for private work. Downloaded files remain on disk.',
    '程序在临时后台线程的内存中读取文件。它不发送问题或文件，不保存历史。访问在线版仍需加载页面。处理私有资料请用可信离线副本。已下载的文件会保留在磁盘上。'
  ],
  data2: [
    'The principal must have query and read permission for chunks. A search can match any of them. Up to 1,000 chunks, three limits from 1 to 8 and 8,192 bytes per hit. The size of the two input files times the number of searches must fit in 16 MiB. Use the Node reader for larger runs.',
    '主体必须有片段查询和读取权限。检索可以命中其中的任意片段。最多 1,000 个片段，最多三档，每档 1 至 8 条，每条最多 8,192 字节。两份输入文件总大小乘以检索次数须在 16 MiB 以内。更大的测试可用 Node 版。'
  ],
  credits: [
    'The Windows image comes from the upstream Windows Node CI example. The two questions here were written for this test. The Braille exercise uses simulated classroom material. The worker bundles the pinned npm code with an in-memory adapter. No model, network service or persistent audit log is required.',
    'Windows 镜像来自上游的 Windows Node CI 示例，两道文字题为本次实验自拟。盲文练习采用模拟教学材料。后台线程使用锁定的 npm 程序和内存适配层。无需模型、网络服务或持久审计日志。'
  ],
  license: ['Sources and licenses', '来源与许可'],
  stack: ['Tools 0.2.2 / 0.2.5 · Core 6.2.4 · CLI 6.2.11', 'Tools 0.2.2 / 0.2.5 · Core 6.2.4 · CLI 6.2.11'],
};

export const errors = {
  FILES: ['Choose a trusted V5 image and its JSON policy within the displayed size limits.', '请选择可信的 V5 镜像及对应 JSON 策略，文件大小须符合限制。'],
  TEXT: ['Questions and passages are larger than 64 KiB. Shorten or split this plan. Nothing was truncated.', '问题和指定原文合计超过 64 KiB。请缩短或拆分计划。没有截断输入。'],
  BUDGET: ['Reduce questions or limits. Combined input size × search count exceeds 16 MiB.', '文件总大小乘以检索次数超过 16 MiB。请减少问题或测试档位。'],
  FORMAT: ['Check the principal, mount ID, questions, quotes and whole numbers. Use 1–8 hits, 1–8,192 bytes and an optional rank of 1–8.', '请检查主体、挂载 ID、问题、引文和整数设置。条数限 1 至 8，字节数限 1 至 8,192，名次可留空或填 1 至 8。'],
  QUERY: ['Use a nonempty NFKC query, single spaces and ordinary punctuation such as ? instead of ？. Keep it within 4,096 UTF-8 bytes.', '查询须符合 NFKC 规范且非空，使用单个空格和英文标点，例如用 ? 代替 ？。最多 4,096 个 UTF-8 字节。'],
  CONTEXT: ['Open this file in a current browser over HTTPS, localhost or as a local file with crypto.randomUUID support.', '请使用支持 crypto.randomUUID 的新版浏览器，通过 HTTPS、本机地址或离线文件打开。'],
  REVISED: ['The inputs differ from the checked plan. Inspect the files and plan again before running.', '输入与刚才核对的计划不同。请重新检查文件和计划再运行。'],
  POLICY_BOM: ['The policy starts with a UTF-8 BOM. Check a BOM-free copy with the owner.', '策略开头有 UTF-8 BOM。请与提供者核对去除 BOM 的副本。'],
  POLICY: ['The policy does not match this image. Use the committed policy.', '策略与镜像不符，请使用镜像对应的原策略。'],
  ACCESS: ['Check the principal and both query and read access to chunks.', '请核对主体名称，以及查询和读取片段的两项权限。'],
  COUNT: ['More than 1,000 chunks. Use a reviewed object-ID plan in Node.', '片段超过 1,000 个。请在 Node 中用已审核的对象 ID 计划。'],
  AMBIGUOUS: ['The passage occurs more than once. Add an exact prefix or suffix to choose one copy.', '这段原文出现了多次。请补上相邻的前文或后文，指定其中一处。'],
  UTF8: ['The matching chunk is not valid UTF-8 text.', '匹配的片段不是有效的 UTF-8 文本。'],
  NOT_FOUND: ['No exact match. Check spelling, adjacent text, line endings and chunk boundaries.', '找不到完全相同的原文。请检查文字、相邻内容、换行和片段边界。'],
  IMAGE: ['Check the V5 image, its JSON policy and the question format.', '请核对 V5 镜像、配套 JSON 策略和问题格式。'],
  TERMS: ['No searchable terms survived. An empty result cannot certify this control. Try a longer term or a quoted literal.', '没有留下有效检索词，无法证明空白对照成立。请尝试更完整的词或用英文双引号标注原词。'],
  EXCERPT_BOM: ['The delivered text omitted a leading UTF-8 BOM. Three bytes differ. No report was issued.', '返回的文字漏掉开头的 UTF-8 BOM，相差 3 字节。未出具报告。'],
  IMAGE_INVALID: ['Check the source text and byte limit. A first character may need four bytes.', '请检查原文和字节上限。首个字符可能需要 4 字节。'],
  IO_LIMIT: ['An in-memory file exceeded 4 MiB or the receipts exceeded 12 MiB. Split this plan.', '内存文件超过 4 MiB，或回执总计超过 12 MiB。请拆分计划。'],
  SEARCH: ['The search or export stopped. Check the image, principal, policy, query and byte limit.', '检索或导出中止。请检查镜像、主体、策略、查询和字节上限。'],
  RECEIPT: ['A receipt or excerpt did not agree with the search. No report was issued.', '回执或摘录与检索不符。未出具报告。'],
  WORKER: ['The local worker could not finish. Use a current browser or try the offline file.', '本地后台线程未能完成。请使用新版浏览器或尝试离线文件。'],
  TIME: ['Stopped after two minutes. Use fewer cases or a smaller image.', '两分钟内未完成，已停止。请减少问题或使用更小的镜像。'],
  SAVE: ['The export could not be prepared. Try a smaller plan.', '无法准备导出文件。请尝试更小的计划。'],
};
