// Build the user ZIP from a fixed allowlist. Never bundle a live profile,
// development server, npm configuration, local evidence or browser storage.
import { readFile, mkdir, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { crc32, deflateRawSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { referenceDigest } from './read-locally.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const input=name=>readFile(join(root,name));
const digest=value=>createHash('sha256').update(value).digest('hex');
const {name,version,license}=JSON.parse(await input('package.json'));
const scan=JSON.parse(await input('artifacts/distribution-scan.json'));
if (!scan.passed||!process.env.npm_execpath) throw Error('Use npm run package:windows after checking the source');
if (name!=='prism-local-workbench'||!/^[0-9]+\.[0-9]+\.[0-9]+(?:-[\w.]+)?$/.test(version)) throw Error('Unexpected package ID');
const base='PRISM-'+version+'-Windows';
const files=new Map();
function add(path,bytes) {
  if (!/^[\w./-]+$/.test(path)||path.includes('..')||path.startsWith('/')||files.has(path)) throw Error('Bad ZIP member');
  files.set(path,Buffer.from(bytes));
}
const out=join(root,'artifacts','windows');
await mkdir(out,{recursive:true});
const work=await mkdtemp(join(tmpdir(),'prism-windows-'));
try {
  const description=JSON.parse(execFileSync(process.execPath,[process.env.npm_execpath,'pack',
    '--ignore-scripts','--json','--pack-destination',work],{cwd:root,encoding:'utf8',windowsHide:true}))[0];
  if (description.filename!==name+'-'+version+'.tgz'||
    JSON.stringify(description.files.map(f=>f.path).sort())!==JSON.stringify([...scan.packedInventory].sort())) {
    throw Error('The actual plugin inventory differs from the distribution check');
  }
  add(description.filename,await readFile(join(work,description.filename)));
} finally {
  // Only this run's empty-on-entry staging folder contains the tgz.
  await rm(work,{force:true,recursive:true});
}
for (const file of [
  'QUICKSTART.zh-CN.md','QUICKSTART.en.md','DSH-DIRECT.md','WINDOWS.md','CHANGELOG.md',
  'THIRD_PARTY_NOTICES.md','prism-windows.ps1','INSTALL-PRISM.cmd','START-PRISM.cmd','START-PRISM-MANUAL.cmd',
  'OPEN-PRISM.cmd','TRY-PRISM.cmd','prism-launch.example.json','prism-dsh.example.yml',
  'scripts/read-locally.mjs','examples/README.md','examples/riparian-thinning.pdf',
  ...(license?['LICENSE']:[]),
]) {
  const bytes=await input(file);
  add(file,/\.(cmd|ps1)$/.test(file)?bytes.toString('utf8').replace(/\r?\n/g,'\r\n'):bytes);
}
if (digest(files.get('examples/riparian-thinning.pdf'))!==referenceDigest) throw Error('Unexpected public PDF');
add('reader/client.js',await input('lib/development-client.js'));
for (const library of ['react','react-dom']) {
  add('reader/'+library+'.js',await input('node_modules/'+library+'/umd/'+library+'.production.min.js'));
  add('reader/'+library+'-LICENSE.txt',await input('node_modules/'+library+'/LICENSE'));
}
add('START-HERE.html',(await input('docs/start-here.html')).toString('utf8').replaceAll('href="../QUICKSTART.','href="QUICKSTART.'));
const inventory=[...files].map(([path,bytes])=>digest(bytes)+'  '+path).join('\n')+'\n';
add('CONTENTS.sha256',inventory);
const archive=makeZip(files);
await writeFile(join(out,base+'.zip'),archive);
await writeFile(join(out,'SHA256SUMS.txt'),digest(archive)+'  '+base+'.zip\n');
console.log(JSON.stringify({path:'artifacts/windows/'+base+'.zip',files:files.size,version,sha256:digest(archive),bytes:archive.length}));

// ZIP32 with UTF-8 names, a fixed timestamp, raw DEFLATE and no extra metadata.
// These size guards deliberately refuse ZIP64 rather than truncating a field.
function makeZip(entries) {
  const locals=[],directory=[];
  let position=0,dirBytes=0;
  for (const [path,content] of entries) {
    const filename=Buffer.from(path),checksum=crc32(content),data=deflateRawSync(content,{level:7});
    if (content.length>128*1024**2||filename.length>255||position>1024**3) throw Error('Unexpected distribution size');
    const header=Buffer.alloc(30),central=Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20,4);
    for (const [part,at] of [[header,4],[central,6]]) {
      part.writeUInt16LE(20,at);
      part.writeUInt16LE(0x800,at+2);
      part.writeUInt16LE(8,at+4);
      part.writeUInt16LE(33,at+8);
      part.writeUInt32LE(checksum,at+10);
      part.writeUInt32LE(data.length,at+14);
      part.writeUInt32LE(content.length,at+18);
      part.writeUInt16LE(filename.length,at+22);
    }
    central.writeUInt32LE(position,42);
    locals.push(header,filename,data);
    directory.push(central,filename);
    position+=header.length+filename.length+data.length;
    dirBytes+=central.length+filename.length;
  }
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.size,8);
  end.writeUInt16LE(entries.size,10);
  end.writeUInt32LE(dirBytes,12);
  end.writeUInt32LE(position,16);
  return Buffer.concat([...locals,...directory,end]);
}
