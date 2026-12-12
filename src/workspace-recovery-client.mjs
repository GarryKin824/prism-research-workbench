import { emptyRecoveryDestination, inspectRecovery, recoveryBody, recoveryCapacity, recoveryDataPath, recoveryEntries, recoveryStatusPath,
  restoreRecoveryEntries, workspaceEditorDraftKey } from './workspace-recovery-core.mjs';
export { createWorkspaceMaterials } from './workspace-recovery-materials.mjs';
export function createWorkspaceEditorDrafts(storage, namespace, volatileDrafts) {
  return {
    pendingJudgments(projectId) {
      const prefix=workspaceEditorDraftKey(namespace,'judgment',[projectId]).slice(0,-1)+',';
      const keys=new Set(volatileDrafts.keys());
      for(let i=0;i<storage.length;i++){
        const key=storage.key(i);
        if(key?.startsWith(prefix))keys.add(key);
      }
      const items=[];
      for(const key of keys){
        if(typeof key!=='string'||!key.startsWith(prefix))continue;
        const [paperId,id]=JSON.parse('['+key.slice(prefix.length));
        if(typeof id!=='string'||typeof paperId!=='string'||key!==workspaceEditorDraftKey(namespace,'judgment',[projectId,paperId,id])) throw Error('STUDY_DRAFT_INVALID');
        const item=this.read('judgment',[projectId,paperId,id]);
        if(item)items.push({paperId,id,...item,volatile:volatileDrafts.has(key)});
      }
      return items;
    },
    read(kind, ids) {
      const key = workspaceEditorDraftKey(namespace, kind, ids);
      try { return volatileDrafts.has(key) ? volatileDrafts.get(key).value : JSON.parse(storage.getItem(key)); }
      catch { return null; }
    },
    isSaved(kind, ids, text) {
      const key = workspaceEditorDraftKey(namespace, kind, ids);
      if (volatileDrafts.has(key)) return false;
      try { return JSON.parse(storage.getItem(key))?.text === text; }
      catch { return false; }
    },
    write(kind, ids, base, text) {
      const key = workspaceEditorDraftKey(namespace, kind, ids);
      const value = text === null ? null : { base, text };
      const raw = value === null ? null : JSON.stringify(value);
      try {
        if (raw === null) storage.removeItem(key);
        else storage.setItem(key, raw);
        if (storage.getItem(key) !== raw) throw Error('RECOVERY_DRAFT_NOT_STORED');
        volatileDrafts.delete(key);
        return true;
      } catch {
        volatileDrafts.set(key, { value, draft: true, volatile: true });
        return false;
      }
    },
  };
}

export function createWorkspaceRecovery({ storage, namespace, fetcher = globalThis.fetch, lock, validateBase, materials }) {
  const marker = namespace + ':workspace-recovery-v1';
  const restored = namespace + ':workspace-recovery-restored-base';
  const paused = namespace + ':workspace-recovery-paused';
  const timeout = () => AbortSignal.timeout(60000);
  let state = { phase: 'checking', current: null, previous: null, empty: false, paired: false, error: null };
  const listeners = new Set();
  function publish(change) {
    const next = { ...state, ...change };
    if (JSON.stringify(state) === JSON.stringify(next)) return;
    state = next;
    for (const listener of listeners) listener();
  }

  async function request(path, init = {}) {
    const response = await fetcher(path, {
      ...init, credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: timeout(),
    });
    if (!response.ok) {
      let code;
      try { code = (await response.json()).code; } catch {}
      throw Error(code ?? (response.status === 409 ? 'RECOVERY_CONFLICT' : 'RECOVERY_UNAVAILABLE'));
    }
    return response;
  }

  let savedSignature = null;
  const empty = async () => emptyRecoveryDestination(storage, namespace) && !(await materials?.occupied());
  const splitAvailable = metadata => !!(metadata?.splitOriginals && materials?.readOriginal);
  const signatureOf = (entries, extras) => JSON.stringify([entries, extras?.annotations, extras?.pdfKey]);
  async function measure(split = splitAvailable(state)) {
    const inventory = await materials?.measure?.();
    const capacity = recoveryCapacity(recoveryEntries(storage, namespace), inventory, split);
    const emptyLocal = emptyRecoveryDestination(storage, namespace);
    const occupiedMaterials = emptyLocal && (inventory ? !!(inventory.count || inventory.annotations?.length) : !!await materials?.occupied());
    publish({ capacity, empty: emptyLocal && !occupiedMaterials, occupiedMaterials, measureFailed: false });
    return capacity;
  }
  const refreshCapacity = () => measure().catch(() => publish({ capacity: null, measureFailed: true }));
  async function inspect() {
    try {
      const metadata = await (await request(recoveryStatusPath)).json();
      const markerValue = storage.getItem(marker);
      const paired = markerValue !== null && markerValue === metadata.current?.fingerprint;
      const failure = metadata.damaged ? 'RECOVERY_DAMAGED' : metadata.current?.unavailable ? 'RECOVERY_PDF_READ'
        : markerValue !== null && !paired ? 'RECOVERY_CONFLICT' : null;
      const emptyLocal = emptyRecoveryDestination(storage, namespace);
      const occupiedMaterials = emptyLocal && Boolean(await materials?.occupied());
      publish({ ...metadata, paired, paused: storage.getItem(paused) !== null,
        empty: emptyLocal && !occupiedMaterials, occupiedMaterials, progress: null,
        phase: failure ? 'error' : 'ready', error: failure });
      await refreshCapacity();
    } catch (error) {
      publish({ phase: 'error', error: error.name === 'QuotaExceededError' ? error.name : error.message });
    }
  }

  let pending = false;
  const exclusive = async operation => {
    if (!lock) throw Error('RECOVERY_LOCK_UNAVAILABLE');
    return lock(namespace + ':workspace-recovery-write', operation);
  };

  async function storeFiles(raw, fingerprint, base, files) {
    const dest = recoveryDataPath + '/write';
    const manifest = await (await request(dest, {
      method: 'POST', body: raw, headers: { 'content-type': 'application/json',
        'x-prism-recovery-operation': 'inventory', 'x-prism-recovery-base': base },
    })).json();
    if (manifest.fingerprint !== fingerprint || !Array.isArray(manifest.missing)
        || new Set(manifest.missing).size !== manifest.missing.length || manifest.missing.length > files.length) {
      throw Error('RECOVERY_INVENTORY');
    }
    for (const [i, id] of manifest.missing.entries()) {
      const row = files.find(file => file.id === id);
      if (!row) throw Error('RECOVERY_INVENTORY');
      publish({ progress: { current: i + 1, total: manifest.missing.length } });
      const blob = await materials.readOriginal(row);
      if (blob?.size !== row.size || blob.type !== 'application/pdf') throw Error('RECOVERY_PDF_READ');
      const result = await (await request(dest, {
        method: 'POST', body: blob, headers: { 'content-type': 'application/octet-stream',
          'x-prism-recovery-operation': 'object', 'x-prism-recovery-base': base,
          'x-prism-recovery-manifest': fingerprint, 'x-prism-recovery-object': id },
      })).json();
      if (result.id !== id) throw Error('RECOVERY_READBACK');
    }
    publish({ progress: null });
  }

  async function save({ explicit = false, required = false } = {}) {
    // Background backup is opt-in. A required save can wait behind a browser backup.
    if (pending && !required || state.phase === 'error' && !explicit && !required) return;
    if (!explicit && (storage.getItem(marker) === null || storage.getItem(paused) !== null)) return;
    pending = true;
    try {
      await exclusive(async () => {
        if (explicit || required) publish({ phase: 'saving', error: null, progress: null });
        let current = state.splitOriginals === undefined ? await (await request(recoveryStatusPath)).json() : null;
        const split = splitAvailable(current ?? state);
        const extras = await materials?.capture({ split });
        const entries = recoveryEntries(storage, namespace);
        const signature = signatureOf(entries, extras);
        if (!explicit && !required && signature === savedSignature) return;
        const capacity = recoveryCapacity(entries, extras, split);
        publish({ capacity, measureFailed: false });
        const raw = recoveryBody(namespace, entries, extras);
        const { fingerprint } = await inspectRecovery(raw, namespace);
        const expected = storage.getItem(marker) ?? storage.getItem(restored);
        publish({ phase: 'saving', error: null });
        current ??= await (await request(recoveryStatusPath)).json();
        if (current.damaged) throw Error('RECOVERY_DAMAGED');
        if (split && !current.splitOriginals) throw Error('RECOVERY_OLD_CLIENT');
        if (current.current && current.current.fingerprint !== expected && current.current.fingerprint !== fingerprint) {
          throw Error('RECOVERY_CONFLICT');
        }
        if (!current.current && expected !== null) throw Error('RECOVERY_CONFLICT');
        const mustWrite = current.current?.fingerprint !== fingerprint || !!current.current?.unavailable;
        if (mustWrite && extras?.originalFiles?.length) {
          await storeFiles(raw, fingerprint, expected ?? 'none', extras.originalFiles);
          const latest = await materials.capture({ split });
          if (signatureOf(recoveryEntries(storage, namespace), latest) !== signature) throw Error('RECOVERY_CHANGED');
        }
        const result = !mustWrite ? current
          : await (await request(recoveryDataPath + '/write', {
            method: 'POST', headers: { 'content-type': 'application/json', 'x-prism-recovery-base': expected ?? 'none' }, body: raw,
          })).json();
        if (result.current?.fingerprint !== fingerprint || result.current.unavailable) throw Error('RECOVERY_READBACK');
        storage.setItem(marker, fingerprint);
        storage.removeItem(restored);
        storage.removeItem(paused);
        savedSignature = signature;
        const changed = JSON.stringify(entries) !== JSON.stringify(recoveryEntries(storage, namespace));
        publish({ ...result, phase: changed ? 'error' : 'ready', paired: true, paused: false, empty: false,
          error: changed ? 'RECOVERY_CHANGED' : null, progress: null });
        if (changed && required) throw Error('RECOVERY_CHANGED');
      });
    } catch (error) {
      publish({ phase: 'error', progress: null, error: error.name === 'QuotaExceededError' ? error.name : error.message });
      if (error.message === 'RECOVERY_PDF_LIMIT') await refreshCapacity();
      if (required) throw error;
    } finally { pending = false; }
  }

  async function restore(fingerprint) {
    publish({ phase: 'restoring', error: null });
    let committed = false;
    try {
      await exclusive(async () => {
        if (!await empty()) throw Error('RECOVERY_DESTINATION_OCCUPIED');
        const guard = () => {
          if (!emptyRecoveryDestination(storage, namespace)) throw Error('RECOVERY_DESTINATION_OCCUPIED');
        };
        const response = await request(recoveryDataPath + '?id=' + encodeURIComponent(fingerprint));
        const raw = await response.text();
        const snapshot = await inspectRecovery(raw, namespace);
        if (snapshot.fingerprint !== fingerprint) throw Error('RECOVERY_READBACK');
        await validateBase(snapshot.entries);
        if (!await empty()) throw Error('RECOVERY_DESTINATION_OCCUPIED');
        const commit = () => restoreRecoveryEntries(storage, namespace, snapshot.entries);
        if (materials) {
          let count = 0;
          const download = async row => {
            publish({ progress: { current: ++count, total: snapshot.originalFiles.length } });
            const file = await request(recoveryDataPath + '?id=' + fingerprint + '&object=' + row.id);
            if (file.headers.get('content-type') !== 'application/octet-stream'
                || Number(file.headers.get('content-length')) !== row.size) throw Error('RECOVERY_PDF_READ');
            const blob = await file.blob();
            if (blob.size !== row.size) throw Error('RECOVERY_PDF_READ');
            return blob.slice(0, blob.size, 'application/pdf');
          };
          await materials.install(snapshot, guard, commit, download);
        }
        else if (snapshot.summary.version === 1) commit();
        else throw Error('RECOVERY_MATERIALS_UNAVAILABLE');
        try { storage.setItem(restored, fingerprint); } catch {}
        // Restored copies join automatic backup only if the user selects "启用" afterward.
        savedSignature = null;
        committed = true;
      });
    } catch (error) {
      publish({ phase: 'error', progress: null, error: error.name === 'QuotaExceededError' ? error.name : error.message, empty: await empty().catch(() => false) });
    }
    return committed;
  }

  return {
    inspect, save, restore, refreshCapacity,
    async pause() {
      await exclusive(() => {
        storage.setItem(paused, '1');
        publish({ phase: 'ready', paused: true, error: null });
      }).catch(error => publish({ phase: 'error', error: error.message }));
    },
    getSnapshot: () => state,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    protectRequest: () => save({ required: true }),
  };
}
