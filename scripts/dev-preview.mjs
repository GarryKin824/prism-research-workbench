import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { admitZoteroBrowser, createZoteroHandler } from '../server/zotero-local.mjs';
import { ZOTERO_ROUTE } from '../src/zotero-import-core.mjs';
import { AUTOMATIC_EXECUTION_PATH,AUTOMATIC_EXECUTION_STATUS_PATH,CODEX_READINESS_PATH } from '../src/execution-targets.mjs';
import { createCodexReadiness } from '../server/codex-readiness.mjs';
import { createCodexAutomaticAdapter } from '../server/codex-automatic.mjs';
import { createAutomaticExecutionGateway,createAutomaticHttpHandler } from '../server/automatic-execution.mjs';
import {Readable} from 'node:stream';
import path from 'node:path';

import { previewAssets } from './read-locally.mjs';

export function createPreviewServer(zoteroOptions={}, {codexReadiness=createCodexReadiness(null),automatic=null}={}) {
  const serve=previewAssets();
  const zotero=createZoteroHandler({...zoteroOptions,admit:request=>admitZoteroBrowser(request,new URL(request.url).origin)});
  const automaticHttp=createAutomaticHttpHandler({automatic,admit:request=>{
    const origin=new URL(request.url).origin;
    return admitZoteroBrowser(request,origin)&&(request.method==='GET'||request.headers.get('origin')===origin);
  }});
  const server=createServer(async (request, response) => {
    const origin='http://127.0.0.1:'+server.address().port;
    if([AUTOMATIC_EXECUTION_PATH,AUTOMATIC_EXECUTION_STATUS_PATH].includes(request.url)){
      if(!['GET','POST'].includes(request.method)){response.writeHead(405).end();return}
      const abort=new AbortController();
      response.on('close',()=>abort.abort());
      const result=await automaticHttp(new Request(origin+request.url,{
        method:request.method,headers:request.headers,signal:abort.signal,
        ...(request.method==='POST'?{body:Readable.toWeb(request),duplex:'half'}:{}),
      }));
      if(!abort.signal.aborted)response.writeHead(result.status,Object.fromEntries(result.headers)).end(Buffer.from(await result.arrayBuffer()));
      return;
    }
    if(request.url===CODEX_READINESS_PATH){
      const abort=new AbortController();
      response.on('close',()=>abort.abort());
      const admitted=request.method==='GET'&&request.headers['x-prism-readiness']==='read'
        && admitZoteroBrowser(new Request(origin+CODEX_READINESS_PATH,{headers:request.headers}),origin);
      const result=admitted?await codexReadiness(abort.signal):{state:'unavailable'};
      if(!abort.signal.aborted)response.writeHead(admitted?200:403,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(result));
      return;
    }
    if (request.url===ZOTERO_ROUTE || request.url.startsWith(ZOTERO_ROUTE+'?')) {
      if (request.method!=='GET') {
        response.writeHead(403,{'Cache-Control':'no-store'}).end();
        return;
      }
      const abort=new AbortController();
      response.on('close',()=>abort.abort());
      const result=await zotero(new Request(origin+request.url,{headers:request.headers,method:request.method,signal:abort.signal}));
      const body=Buffer.from(await result.arrayBuffer());
      if (!abort.signal.aborted) response.writeHead(result.status,Object.fromEntries(result.headers)).end(body);
      return;
    }
    await serve(request,response,origin);
  });
  server.on('close',()=>automatic?.close());
  return server;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const port = Number(process.argv[2] ?? '33824');
  if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) throw Error('Invalid preview port');
  const executable=process.env.PRISM_CODEX_APP_SERVER_EXE;
  const home=process.env.PRISM_CODEX_EXECUTION_HOME;
  const adapter=createCodexAutomaticAdapter({executable,home,includedOnly:process.env.PRISM_CODEX_INCLUDED_USAGE_ONLY==='confirmed'});
  const automatic=home&&path.isAbsolute(home)?createAutomaticExecutionGateway({namespace:'44444444-4444-4444-8444-444444444404',
    journal:path.join(home,'prism-automatic-journal'),adapters:{codex:adapter}}):null;
  const server = createPreviewServer({}, {codexReadiness:createCodexReadiness(executable),automatic});
  server.listen(port, '127.0.0.1', () => console.log('PRISM local preview: http://127.0.0.1:' + port + '/'));
}
