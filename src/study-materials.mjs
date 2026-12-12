import { checkPdfTextIndex, LIMITS } from './pdf-intake/policy.mjs';

// This structure is stored alongside the immutable paper text. Never reflow
// that text or convert PDF file pages to printed page numbers.
export const PAGE_SET = 'pdf-pages/v1';
const integer = Number.isSafeInteger;
const fail = (code = 'MODEL_SOURCE_RANGE') => { throw Error(code); };
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).sort().join(',') === keys;
const pageHeader = page => '[PDF page ' + page + ']\n';
export const byteLength = text => new TextEncoder().encode(text).length;

export function parsePageList(value, max = LIMITS.maxPages) {
  if (typeof value !== 'string' || value.length > 1800 || !integer(max) || max < 1 || max > LIMITS.maxPages) fail('PDF_SOURCE_PAGE_LIST');
  const pages = new Set();
  const normalized = value.normalize('NFKC').trim().replace(/[–—−至]/gu, '-');
  for (const token of normalized.split(/[,、;]/u)) {
    const match = token.trim().match(/^([1-9]\d{0,2})(?:\s*-\s*([1-9]\d{0,2}))?$/u);
    if (!match) fail('PDF_SOURCE_PAGE_LIST');
    const first = Number(match[1]), last = Number(match[2] || first);
    if (last < first || last > max) fail('PDF_SOURCE_PAGE_LIST');
    for (let page = first; page <= last; page++) pages.add(page);
  }
  return [...pages].sort((a,b) => a-b);
}

export function pageListLabel(input) {
  const pages = [...new Set(input)].sort((a,b) => a-b);
  const ranges = [];
  for (let i = 0; i < pages.length; i++) {
    const start = pages[i];
    while (pages[i + 1] === pages[i] + 1) i++;
    ranges.push(start === pages[i] ? String(start) : start + '–' + pages[i]);
  }
  return ranges.join('、');
}

export function checkPageSet(range, document) {
  if (!exact(range,'items,kind') || range.kind !== PAGE_SET || !Array.isArray(range.items)
      || !range.items.length || range.items.length > LIMITS.maxPages) fail();
  const spans = document ? new Map(checkPdfTextIndex(document.text,document.pdfText).pageSpans.map(s=>[s.page,s])) : null;
  let previous = 0, end = -1;
  for (const item of range.items) {
    if (!exact(item,'end,page,start') || !integer(item.page) || item.page <= previous || item.page > LIMITS.maxPages
        || !integer(item.start) || !integer(item.end) || item.start <= end || item.end <= item.start + pageHeader(item.page).length
        || item.end > LIMITS.maxChars) fail();
    if (spans) {
      const span = spans.get(item.page);
      if (!span || span.start !== item.start + pageHeader(item.page).length || span.end !== item.end) fail();
    }
    previous = item.page;
    end = item.end;
  }
  return range;
}

export function selectStudyPages(document, value) {
  const index = checkPdfTextIndex(document.text,document.pdfText);
  const pages = parsePageList(value,index.pages);
  const spans = new Map(index.pageSpans.map(span=>[span.page,span]));
  const missing = pages.filter(page => !spans.has(page));
  if (missing.length) {
    const error = Error('PDF_SOURCE_PAGE_MISSING');
    error.pages = missing;
    throw error;
  }
  const items = pages.map(page => {
    const { start, end } = spans.get(page);
    return {page, start:start - pageHeader(page).length, end};
  });
  return {pages, range:checkPageSet({kind:PAGE_SET,items}, document)};
}

export function textOfPageSet(text, range) {
  if (typeof text !== 'string') fail();
  checkPageSet(range);
  return range.items.map(({start,end,page})=>{
    const part = text.slice(start,end);
    if (end > text.length || !part.startsWith(pageHeader(page))) fail();
    return part;
  }).join('\n\n');
}

export function positionsOf(range, text) {
  if (!range) return [{start:0,end:text.length}];
  return range.kind === PAGE_SET ? checkPageSet(range).items.map(({start,end})=>({start,end})) : [range];
}

export function sourcePages(range, pdfText) {
  if (!Array.isArray(pdfText?.pageSpans)) return [];
  const parts = range?.kind === PAGE_SET ? checkPageSet(range).items : range ? [range] : null;
  return pdfText.pageSpans.filter(span=>!parts || parts.some(item=>
    Math.min(span.end,item.end) > Math.max(span.start,item.start))).map(span=>span.page);
}

// Only explicit page mentions. A year, table number, CI or numerical result
// is never treated as a page. These are reading leads, not verified citations.
export function pageMentions(text) {
  const pages = new Set();
  const pattern = /(?:第\s*|(?<![a-z])(?:pp?\.?|pages?|pdf\s*页)\s*[:：]?\s*)(\d{1,3}(?:\s*(?:[-–—至、,，])\s*\d{1,3})*)\s*(页|(?=$|[^\d.])|(?=\.(?!\d)))/giu;
  for (const match of String(text || '').matchAll(pattern)) {
    if (match[0].startsWith('第') && match[2] !== '页') continue;
    if (/^p\s*\d+\s*(?:,|，)\s*\d+\s*$/iu.test(match[0]) && /[.=]/.test(text[match.index-1]||'')) continue;
    try {
      for (const page of parsePageList(match[1])) pages.add(page);
    } catch { /* Keep ambiguous text visible in the original instead. */ }
  }
  return [...pages].sort((a,b) => a-b);
}

export function describeStudyInput(document, execution, answer = '') {
  const range = execution?.basis?.range;
  if (range?.kind) checkPageSet(range,document);
  const attached = !!execution?.includeDocument;
  const direct = attached ? sourcePages(range,document?.pdfText) : [];
  const from = execution?.basis;
  const upstream = from?.blind ? [] : (from?.upstream || []);
  const indirect = new Set([...upstream,...(from?.revision?[from.revision.original,from.revision.review]:[])]
    .flatMap(ref=>pageMentions(ref.text)).filter(page=>!direct.includes(page)));
  const leads = pageMentions(answer);
  const missing = leads.filter(page=>!direct.includes(page) && !indirect.has(page));
  const damaged = [];
  const spans = document?.pdfText?.pageSpans || [];
  const parts = attached && document ? positionsOf(range,document.text) : [];
  for (const page of direct) {
    const span = spans.find(s=>s.page===page);
    let count = 0;
    for (const part of parts) {
      const a = Math.max(part.start,span.start), b = Math.min(part.end,span.end);
      if (a < b) count += document.text.slice(a,b).split('\ufffd').length - 1;
    }
    if (count) damaged.push({page,count});
  }
  return {
    attached, direct, indirect:[...indirect].sort((a,b)=>a-b), missing, damaged, leads,
    upstream:upstream.length, revision:!!from?.revision, blind:!!from?.blind,
    partial:!!(attached && document?.pdfText?.truncated && direct.includes(document.pdfText.pagesRead)),
    excerpt:!!(range && !range.kind && !spans.some(s=>s.start-pageHeader(s.page).length===range.start
      && spans.some(t=>t.end===range.end))),
  };
}

const clues = [
  ['方法',/(?:materials and methods|study design|methodology|identification strateg|实验设计|识别策略|研究设计|数据来源|统计方法|variable definitions?)/i],
  ['结果',/(?:\bresults\b|main findings|robustness|实证结果|基准回归|稳健性检验|研究结果)/i],
  ['表图',/(?:\b(?:table|fig(?:ure)?\.?)\s*[s]?\d|[图表]\s*[一二三四五六七八九0-9]+)/i],
  ['边界',/(?:limitations|external validity|discussion|局限性|讨论|结论与|研究局限)/i],
];
export function pageIndex(document, query = '') {
  const keyword = query.normalize('NFKC').trim().toLowerCase();
  const index = checkPdfTextIndex(document.text,document.pdfText);
  return index.pageSpans.flatMap(({page,start,end})=>{
    const body = document.text.slice(start,end).replace(/\s+/gu,' ');
    const at = keyword ? body.normalize('NFKC').toLowerCase().indexOf(keyword) : 0;
    if (at < 0) return [];
    return [{page, damaged:body.includes('\ufffd'), labels:clues.filter(([,re])=>re.test(body)).map(([name])=>name),
      preview:(at>25?'…':'') + body.slice(Math.max(0,at-25),at+60)}];
  });
}

export function compareRequirements(used, current) {
  if (!used) return {kind:'unknown',before:'',after:current?.text??''};
  const before = used.text, after = current?.text ?? '';
  const kind = !current ? 'history' : before === after
    ? (used.version === current.version ? 'same' : 'renumbered')
    : (used.version === current.version ? 'different-content' : 'changed');
  let left=0, right=0;
  // The common affixes are display-only. Never alter the immutable texts.
  const a = Array.from(before), b = Array.from(after);
  while (left < Math.min(a.length,b.length) && a[left] === b[left]) left++;
  while (right < Math.min(a.length,b.length)-left && a[a.length-1-right]===b[b.length-1-right]) right++;
  return {kind,before,after,prefix:a.slice(0,left).join(''),suffix:a.slice(a.length-right).join(''),
    removed:a.slice(left,a.length-right).join(''),added:b.slice(left,b.length-right).join('')};
}
