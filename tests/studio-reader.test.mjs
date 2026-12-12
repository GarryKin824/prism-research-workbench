import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { createReaderServer, referenceDigest } from '../scripts/read-locally.mjs';

test('local reader is confined to the app assets and same-origin public paper', async t=>{
  const server=createReaderServer();
  t.after(()=>{server.closeAllConnections();server.close()});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const get=(path,options)=>fetch(origin+path,options);
  const home=await get('/');
  assert.equal(home.status,200);
  assert.match(home.headers.get('content-security-policy'),/connect-src 'self' blob: data:;/);
  assert.match(await home.text(),/本机研读/);
  const bootstrap=await (await get('/bootstrap.js')).text();
  assert.match(bootstrap,/__PRISM_READER_ONLY__ = true/);
  assert.doesNotMatch(bootstrap,/__PRISM_(ZOTERO_LOCAL|WORKBENCH_MODEL|WORKSPACE_RECOVERY)__/);
  for(const path of ['/package.json','/reader/client.js','/prism-launch.json','/examples/riparian-thinning.pdf','/api/model/status']){
    assert.equal((await get(path)).status,404);
  }
  const pdf='/api/prism-reference-pdf';
  assert.equal((await get(pdf)).status,403);
  assert.equal((await get('/bootstrap.js',{headers:{origin:'https://example.invalid'}})).status,403);
  const headers={origin,'sec-fetch-site':'same-origin'};
  assert.equal((await get(pdf,{method:'POST',headers})).status,403);
  const response=await get(pdf,{headers});
  assert.equal(response.status,200);
  assert.equal(createHash('sha256').update(new Uint8Array(await response.arrayBuffer())).digest('hex'),referenceDigest);
});
