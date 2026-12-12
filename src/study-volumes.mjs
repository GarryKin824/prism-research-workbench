// Keep the existing portable PDF format. A set is a series of independently
// readable volumes, with a separate index of the exact bytes offered for download.
import {PDF_ORIGINAL_VAULT_LIMITS, validVaultHash, validVaultName, validVaultSize} from './pdf-original-vault-core.mjs';
import {PDF_ORIGINAL_BUNDLE_LIMITS as bundle} from './pdf-original-bundle-core.mjs';

export function volumePlan(inventory, sources, all = false) {
  const available = new Map();
  for (const file of inventory) {
    if (!validVaultHash(file.id) || file.id !== file.sha256 || !validVaultName(file.name) ||
        !validVaultSize(file.size) || available.has(file.id)) throw Error('VAULT_METADATA');
    available.set(file.id, { id:file.id, sha256:file.sha256, name:file.name, size:file.size });
  }
  const missing = [], chosen = all ? new Set(available.keys()) : new Set();
  for (const source of sources) {
    const file = available.get(source.hash);
    if (!file || file.size !== source.size) missing.push(source);
    else chosen.add(source.hash);
  }
  const selection = [...chosen].sort().map(id => available.get(id));
  const parts = [];
  for (const row of selection) {
    let part = parts.at(-1);
    if (!part || part.totalBytes + row.size > bundle.maxTotalBytes || part.files.length >= bundle.maxFiles) {
      part = {number:parts.length+1, files:[], totalBytes:0};
      parts.push(part);
    }
    part.files.push(row);
    part.totalBytes += row.size;
  }
  return { parts, total:selection.length, bytes:selection.reduce((n,f)=>n+f.size,0), missing, all };
}

export function intakeSpace({inventory, hash, size, split}) {
  const vault = PDF_ORIGINAL_VAULT_LIMITS;
  const duplicate = !!hash && inventory.records.some(file=>file.id===hash && file.size===size);
  const files = inventory.records.length + (duplicate ? 0 : 1);
  const bytes = inventory.totalBytes + (duplicate ? 0 : size);
  const maxBytes = split === false ? bundle.maxTotalBytes : vault.maxTotalBytes;
  const condition = files>vault.maxFiles || bytes>vault.maxTotalBytes ? 'vault' :
    bytes>maxBytes ? 'bundle' : files>=.85*vault.maxFiles || bytes>=.85*maxBytes ? 'near' : 'ok';
  return {condition,duplicate,files,bytes,maxBytes};
}

export function originalVolumeIndex(plan, downloads) {
  const list = plan.parts.map(({number,totalBytes,files})=>{
    const item = downloads[number];
    if (!item || !validVaultHash(item.sha256) || !Number.isSafeInteger(item.bytes) || item.bytes<=0) throw Error('MISSING_VOLUME');
    return {number,file:item.filename,sha256:item.sha256,encodedBytes:item.bytes,totalBytes,
      originals:files.map(({name,sha256,size})=>({name,sha256,size}))};
  });
  return JSON.stringify({
    schema:'prism-original-volumes/v1',
    scope:plan.all?'vault':'selected-papers',
    count:plan.total,totalBytes:plan.bytes,missing:plan.missing.map(({title,hash})=>({title,sha256:hash??null})),
    volumes:list,
  },null,2);
}
