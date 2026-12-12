// Optional integration check. Bring an existing Playwright installation and
// Chromium. This test starts a local-only reader and an empty browser context.
import {createRequire} from 'node:module';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createReaderServer} from '../scripts/read-locally.mjs';

const {chromium}=createRequire(import.meta.url)(process.env.PRISM_QA_PLAYWRIGHT??'playwright');
const dir=resolve(process.env.PRISM_STUDIO_QA??'artifacts',process.argv[2]??'browser');
const server=createReaderServer();
const browser=await chromium.launch({executablePath:process.env.PRISM_QA_CHROME,headless:true});
let page;
try{
  server.listen(0,'127.0.0.1');await once(server,'listening');await mkdir(dir,{recursive:true});
  const origin='http://127.0.0.1:'+server.address().port;
  const problems=[],views=[],net=[];
  page=await browser.newPage({viewport:{width:1440,height:900},locale:'zh-CN'});
  page.setDefaultTimeout(8500);
  page.on('pageerror',e=>{problems.push(String(e.stack));console.error(e)});
  await page.route('**/*',route=>{
    const url=route.request().url();
    if(url.startsWith(origin+'/')||url.startsWith('blob:'))return route.continue();
    net.push(new URL(url).protocol);return route.abort();
  });
  const test=t=>page.getByTestId(t);
  const btn=name=>page.getByRole('button',{name,exact:true}).filter({visible:true});
  const shot=async name=>{
    await page.evaluate(()=>document.fonts.ready);
    const over=await page.evaluate(()=>[...document.querySelectorAll('.prism-shell,.prism-workspace,.prism-frame,.prism-main-surface,.prism-stage,.studio-typeset,.studio-dialog[open]')]
      .filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+1).map(e=>[e.className,e.scrollWidth,e.clientWidth]));
    const width=page.viewportSize().width;
    views.push({name,width,over});
    await page.screenshot({path:resolve(dir,name+'-'+width+'.png')});
  };
  await page.goto(origin+'/');
  await test('studio-sample').waitFor();
  await shot('home');
  await test('studio-sample').click();
  await btn('信任并提取正文').click();
  await test('pdf-preview').waitFor({timeout:25000});
  assert.match(await test('pdf-preview').innerText(),/25 \/ 25/);
  await test('pdf-confirm-ack').check();
  await btn('导入正文').click();
  await test('pdf-import-outcome').waitFor({timeout:12000});
  assert.match(await test('pdf-import-outcome').innerText(),/PDF 原件已核对/);
  await btn('收起导入').click();
  await btn('阅读论文').click();
  const article=page.getByRole('article',{name:'排版正文'});
  const picker=page.getByLabel('PDF 文件内页',{exact:true});
  await article.waitFor();
  const original=await article.textContent();
  await shot('paper');
  await btn('原文').click();
  assert.equal(await test('reading-raw').inputValue(),original);
  await btn('排版').click();
  await btn('章节与阅读设置').click();
  await page.getByLabel('正文字体').selectOption('serif');
  await page.getByLabel('正文字号').selectOption('large');
  await shot('options');
  await page.getByRole('dialog').getByRole('button',{name:/^Introduction.*第 2 页/i}).first().click();
  await article.locator('mark[data-located]').first().waitFor();
  assert.equal(await picker.inputValue(),'2');
  await shot('introduction');

  async function select(needle,occurrence,before,after){
    return article.evaluate((node,{needle,occurrence,before,after})=>{
      const src=node.textContent;
      let p=-1;
      for(let i=0;i<occurrence;i++)p=src.indexOf(needle,p+1);
      if(p<0)throw Error('Missing selection');
      const start=p-before,end=p+needle.length+after;
      const range=document.createRange(),walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
      let offset=0;
      while(walker.nextNode()){
        const part=walker.currentNode,target=offset+part.length;
        if(start>=offset&&start<target)range.setStart(part,start-offset);
        if(end>offset&&end<=target){range.setEnd(part,end-offset);break}
        offset=target;
      }
      const selection=window.getSelection();
      selection.removeAllRanges();selection.addRange(range);
      const rect=range.getBoundingClientRect();
      const scroll=node.closest('.prism-main-surface');
      scroll.scrollTop+=rect.top-scroll.getBoundingClientRect().top-250;
      return {start,end,expected:src.slice(start,end)};
    },{needle,occurrence,before,after});
  }
  const secondPage=await article.textContent();
  const chosen=await select('stream',2,5,65);
  await test('typeset-capture').waitFor();
  await shot('selection');
  await test('typeset-capture').click();
  const draft=test('reading-draft'),judgment=draft.getByRole('textbox');
  await draft.waitFor();
  assert.equal(await draft.locator('blockquote').textContent(),chosen.expected);
  assert(await judgment.evaluate(input=>document.activeElement===input));
  await judgment.fill('核对这段陈述的适用范围。');
  await btn('保存摘录').click();
  await test('reading-excerpt').waitFor();
  await shot('excerpt');
  const waitJSON=page.waitForEvent('download');await btn('导出摘录 JSON').click();
  const download=await waitJSON;
  const saved=JSON.parse(await readFile(await download.path(),'utf8'));
  const record=saved.excerpts?.[0]??saved.ledger?.excerpts?.[0];
  assert.equal(record?.quote,chosen.expected);
  await picker.selectOption('0');
  const all=await article.textContent();
  const pageStart=all.indexOf(secondPage)+chosen.start;
  assert.equal(all.slice(pageStart,pageStart+chosen.expected.length),chosen.expected);
  assert.equal(record.source.start,pageStart);
  await page.setViewportSize({width:390,height:844});
  const across=await select('[PDF page 3]',1,105,90);
  await test('typeset-capture').click();
  assert.equal(await draft.locator('blockquote').textContent(),across.expected);
  await judgment.fill('这里跨过文件内第 2–3 页，页标仅作定位。');
  await btn('保存摘录').click();
  await test('reading-excerpt').nth(1).waitFor();
  assert.match(await test('reading-excerpt').first().innerText(),/2–3 页/);
  await page.reload();await btn('阅读论文').click();
  await test('reading-excerpt').nth(1).getByRole('button',{name:'定位正文'}).click();
  assert.equal(await picker.inputValue(),'2');
  const mark=article.locator('mark[data-located]').first();
  assert.equal((await article.locator('mark[data-located]').allTextContents()).join(''),chosen.expected);
  assert(await mark.evaluate(n=>n===document.activeElement));
  await shot('reopen');
  await btn('章节与阅读设置').click();
  assert.equal(await page.getByLabel('正文字号').inputValue(),'large');
  await page.getByLabel('正文字体').selectOption('sans');
  await page.getByLabel('正文字号').selectOption('regular');
  await page.keyboard.press('Escape');
  await btn('下一页').click();
  assert.equal(await picker.inputValue(),'3');
  await shot('next');
  await test('reading-excerpt').first().getByRole('button',{name:'定位正文'}).click();
  assert.equal(await picker.inputValue(),'0');
  await article.locator('mark[data-located]').first().waitFor();
  assert.equal((await article.locator('mark[data-located]').allTextContents()).join(''),across.expected);
  await shot('across');
  assert.deepEqual(problems,[]);
  assert.deepEqual(net,[]);
  console.log(JSON.stringify({views,selected:chosen.start,reported:record.source.start}));
  assert(views.every(x=>!x.over.length));
} catch(e){
  if(page){
    await page.screenshot({path:resolve(dir,'issue.png')});
    await writeFile(resolve(dir,'issue.txt'),await page.locator('body').ariaSnapshot());
  }
  throw e;
}finally{await browser.close();server.closeAllConnections();server.close()}
