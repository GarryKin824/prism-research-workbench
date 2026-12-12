// Shared static assets for the Windows local reader and the optional development server.
// The reader has neither account integrations nor a handler for arbitrary files.
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const root = new URL('../', import.meta.url);
export const referenceDigest='70476bc876edbaf72b140abff3ec7578000986ddc352dfb06f18ae05504e6b95';
const reference=new URL('examples/riparian-thinning.pdf',root);

export function previewAssets({reader=false, packaged=false}={}) {
  const page = `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="text-scale" content="scale">
<title>PRISM · ${reader?'本机研读':'本地开发预览'}</title>
<link rel="stylesheet" href="/preview.css">
<div id="app">正在打开工作台…</div>
<script src="/react.js"></script>
<script src="/react-dom.js"></script>
<script src="/bootstrap.js"></script>
<script src="/client.js"></script>
<script src="/mount.js"></script>
</html>`;
  const bootstrap = `window.__PRISM_LOCAL_PROFILE__ = {
    storageNamespace: '${reader?'79a2b4f9-56f7-48ba-a19a-f72b8baf48da':'44444444-4444-4444-8444-444444444404'}',
    required: true,
  };
  ${reader?'window.__PRISM_READER_ONLY__ = true;':'window.__PRISM_ZOTERO_LOCAL__ = true;'}
  ${existsSync(reference)?"window.__PRISM_LOCAL_REFERENCE_PDF__={origin:location.origin,name:'riparian-thinning.pdf',sha256:'"+referenceDigest+"'};":""}
  let pluginModule;
  window.__ModuleLoader__ = { load(module) { pluginModule = module; } };`;
  const mount = `const plugin = pluginModule.factory(name => {
    if (name !== 'react') throw Error('Unsupported preview dependency');
    return React;
  });
  const disposers = [];
  plugin.apply({
    effect(operation) {
      for (const dispose of operation()) disposers.push(dispose);
    },
    slots: {
      inject(_name, operation) { return operation(); },
      register(meta, component) {
        if (meta.name === 'main') {
          const root = ReactDOM.createRoot(document.getElementById('app'));
          root.render(React.createElement(component));
        }
        return () => {};
      },
    },
  });`;
  const css = `html, body, #app { width:100%;height:100%;margin:0 }
  body { background:#f4f5f3; font:0.9375rem/1.6 "Segoe UI","Microsoft YaHei UI",sans-serif }`;

  const scripts = new Map([
    ['/react.js', 'node_modules/react/umd/react.production.min.js'],
    ['/react-dom.js', 'node_modules/react-dom/umd/react-dom.production.min.js'],
    ['/client.js', 'lib/development-client.js'],
  ]);
  const text = new Map([
    ['/', ['text/html', page]],
    ['/preview.css', ['text/css', css]],
    ['/bootstrap.js', ['text/javascript', bootstrap]],
    ['/mount.js', ['text/javascript', mount]],
  ]);
  if (packaged) {
    scripts.set('/react.js','reader/react.js');
    scripts.set('/react-dom.js','reader/react-dom.js');
    scripts.set('/client.js','reader/client.js');
  }
  return async function serve(request,response,origin) {
    if (request.headers.host!==new URL(origin).host || (request.headers.origin && request.headers.origin!==origin)) {
      response.writeHead(403).end();
      return;
    }
    response.setHeader('X-Content-Type-Options','nosniff');
    response.setHeader('Cross-Origin-Resource-Policy','same-origin');
    response.setHeader('Referrer-Policy','no-referrer');
    if (reader) {
      response.setHeader('Content-Security-Policy',"connect-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    }
    if(request.url==='/api/prism-reference-pdf'){
      if(request.method!=='GET'||request.headers['sec-fetch-site']!=='same-origin'){
        response.writeHead(403).end();return;
      }
      try{
        const data=await readFile(reference);
        if(createHash('sha256').update(data).digest('hex')!==referenceDigest)throw Error('REFERENCE_MISMATCH');
        response.writeHead(200,{'Content-Type':'application/pdf','Content-Length':data.length,'Cache-Control':'no-store',
          'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}).end(data);
      }catch{response.writeHead(404).end()}
      return;
    }
    if (request.method !== 'GET' || !text.has(request.url) && !scripts.has(request.url)) {
      response.writeHead(404).end();
      return;
    }
    try {
      const [type, content] = text.get(request.url)
        ?? ['text/javascript', await readFile(new URL(scripts.get(request.url), root))];
      response.writeHead(200, {
        'Content-Type': type + '; charset=utf-8',
        'Cache-Control': 'no-store',
      }).end(content);
    } catch {
      response.writeHead(503).end(packaged?'Re-extract the complete PRISM ZIP and start again.':'Build the local preview with npm run build:preview.');
    }
  };
}

export function createReaderServer(options={}) {
  const serve=previewAssets({...options,reader:true});
  const server=createServer((request,response)=>serve(request,response,'http://127.0.0.1:'+server.address().port));
  return server;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const args=process.argv.slice(2);
  const packaged=args.includes('--packaged');
  const portArg=args.find(arg=>arg.startsWith('--port='));
  const port=Number(portArg?portArg.slice(7):33862);
  if (!Number.isSafeInteger(port)||port<1024||port>65535) throw Error('Invalid local reader port');
  if (!existsSync(new URL(packaged?'reader/client.js':'lib/development-client.js',root))) {
    throw Error(packaged?'Extract the entire Windows ZIP to a folder first.':'Run npm run build:preview or start TRY-PRISM.cmd in the Windows ZIP.');
  }
  const address='http://127.0.0.1:'+port+'/';
  const server=createReaderServer({packaged});
  server.on('error',err=>{
    if(err.code==='EADDRINUSE'){
      console.error('Port '+port+' is in use. If PRISM is already open, switch back to its window.');
      console.error('Use the same port to reopen your papers. Another port creates a separate library.');
    } else console.error('Could not open the local reader.',err.code);
    process.exitCode=1;
  });
  server.listen(port,'127.0.0.1',()=>{
    console.log('PRISM | Local reading and writing\n'+address+'\nKeep this window open. Press Ctrl+C to stop.\nData stays in this browser profile. Export your work before moving.');
    if(process.platform==='win32'&&!args.includes('--no-open')){
      const open=spawn(resolve(process.env.SystemRoot,'System32','rundll32.exe'),['url.dll,FileProtocolHandler',address],{
        windowsHide:true,stdio:'ignore',
      });
      open.on('error',()=>console.error('Open the printed address in a browser.'));
      open.unref();
    }
  });
}
