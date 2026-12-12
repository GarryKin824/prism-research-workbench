import{readdir,readFile,writeFile,mkdir,mkdtemp,rm}from'node:fs/promises';import{spawn}from'node:child_process';import{fileURLToPath}from'node:url';import path from'node:path';import{tmpdir}from'node:os';import{createHash}from'node:crypto';import assets from'../src/pdf-intake/vendor/binary-assets.mjs';import worker from'../src/pdf-intake/vendor/worker-input-source.mjs';
const exemptions=[];
const root=fileURLToPath(new URL('../',import.meta.url)),sha=x=>createHash('sha256').update(x).digest('hex'),files=[],findings=[],patterns=[['private-key',/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g],['github-token',/\b(?:(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/g],['openai-token',/\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}\b/g],['aws-access-key',/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],['slack-token',/\bxox[baprs]-[A-Za-z0-9-]{24,}\b/g],['jwt',/\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/g],['private-workspace-path',/\/(?:workspace\/scratch\/[a-z0-9]{8,}|home\/[A-Za-z0-9_.-]+|Users\/[A-Za-z0-9_.-]+)\b/g],['private-windows-path',/\b[A-Za-z]:\\+(?:Users|Documents and Settings)\\+[A-Za-z0-9_.-]+/g]];
function scan(label,bytes){const text=Buffer.isBuffer(bytes)?bytes.toString('utf8'):bytes;for(const [rule,re]of patterns){re.lastIndex=0;for(const m of text.matchAll(re)){if(rule==='private-workspace-path'&&m[0]==='/home/isolated'&&['offline-bridge/engine/launcher.mjs','scripts/scan-distribution.mjs'].includes(label)){exemptions.push({file:label,rule,value:'/home/isolated',reason:'Literal synthetic sandbox home created by launcher, not user data'});continue}if(rule==='private-workspace-path'&&m[0]==='/home/web_user'&&['src/pdf-intake/child-bundle.mjs','src/pdf-intake/child-source.mjs','src/pdf-intake/runtime.iife.js','src/pdf-intake/vendor/worker-classic-source.mjs','src/pdf-intake/vendor/worker-input-source.mjs','lib/client.js','lib/development-client.js','lib/pdf-runtime.iife.js','<decoded-pdf-worker>','scripts/scan-distribution.mjs'].includes(label)){exemptions.push({file:label,rule,value:'/home/web_user',reason:'Verified PDF.js/Emscripten virtual filesystem default, not a user home or credential'});continue}findings.push({file:label,rule,offset:m.index,matchSha256:sha(m[0])})}}}
// A source tree may sit beside a user's launch configuration. Exclude runtime
// directories without traversing them and report forbidden names without reading them.
const privateFile=/^(?:\.env(?:\..*)?|credentials(?:\.json)?|settings\.json|\.npmrc|\.netrc|\.pypirc|id_rsa|id_ed25519|prism-launch\.json)$|\.(?:sqlite3?|db|pem|key)$/i;
const runtime=name=>/^(?:PRISM-data|rollback-.+|dsh-home|model-journal|workspace-recovery|\.dsh|\.codex)$/i.test(name);
async function walk(dir){
  for(const e of await readdir(path.join(root,dir),{withFileTypes:true})){
    const p=path.join(dir,e.name);
    const filename=p.split(path.sep).join('/');
    if(e.isDirectory()){
      if(['node_modules','artifacts','.git'].includes(e.name))continue;
      if(runtime(e.name)){findings.push({file:filename,rule:'runtime-directory-in-source'});continue}
      await walk(p);
      continue;
    }
    if(privateFile.test(e.name)||!e.isFile()){
      findings.push({file:filename,rule:'sensitive-or-non-regular-file-name'});
      continue;
    }
    files.push(filename);
    if(!/\.(?:tgz|gz|zip|png|jpg|woff2?|ttf)$/i.test(p))scan(filename,await readFile(path.join(root,p)));
  }
}
await walk('');
scan('<decoded-pdf-worker>',worker);let decodedAssets=0;for(const [group,items]of Object.entries(assets))for(const[name,b64]of Object.entries(items)){scan('<decoded-asset>/'+group+'/'+name,Buffer.from(b64,'base64'));decodedAssets++}
const cache=await mkdtemp(path.join(tmpdir(),'prism-pack-scan-'));let stdout='',stderr='';const child=spawn(
  process.platform==='win32'?process.execPath:'npm',
  [...(process.platform==='win32'?[process.env.npm_execpath||path.join(path.dirname(process.execPath),'node_modules','npm','bin','npm-cli.js')]:[]),
    'pack','--dry-run','--ignore-scripts','--json','--cache',cache],
  {cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe']});child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);const exit=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve)});await rm(cache,{recursive:true,force:true});if(exit!==0)throw Error('PACK_INVENTORY_FAILED:'+stderr);const packed=JSON.parse(stdout)[0].files.map(f=>f.path);const required=['THIRD_PARTY_NOTICES.md','THIRD_PARTY_MANIFEST.json','src/pdf-intake/licenses/standard_fonts-LICENSE_LIBERATION','src/pdf-intake/licenses/PDFJS-LICENSE','src/pdf-intake/licenses/cmaps-LICENSE','src/pdf-intake/licenses/standard_fonts-LICENSE_FOXIT','third-party/sources/debian-fonts-liberation_1.07.4.orig.tar.gz'];for(const f of required)if(!packed.includes(f))findings.push({file:f,rule:'missing-packed-license-or-source'});for(const f of packed)if(f.startsWith('node_modules/')||f.startsWith('artifacts/'))findings.push({file:f,rule:'unintended-pack-file'});
await mkdir(path.join(root,'artifacts'),{recursive:true});const report={scope:'Lexical scan, not a guarantee against future secrets; private match contents withheld',sourceFiles:files.length,decodedAssets,decodedWorker:true,packedFiles:packed.length,packedInventory:packed,findings,exemptions,passed:findings.length===0};await writeFile(path.join(root,'artifacts/distribution-scan.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({sourceFiles:files.length,decodedAssets,packedFiles:packed.length,findings},null,2));if(findings.length)process.exitCode=1;
