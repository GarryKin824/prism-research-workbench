import * as comparisonCore from './comparison-core.mjs';
import { createAnnotationController } from './annotation-controller.mjs';

export function createComparisonController({ store, storage, crypto = globalThis.crypto, withLock }) {
  const { prepare, ...controller } = createAnnotationController({ store, storage, crypto, withLock }, {
    code: 'COMPARISON', keySuffix: ':paper-comparison-v1', lockSuffix: ':comparison-write',
    create: comparisonCore.createComparison, load: comparisonCore.loadComparison,
    view: comparisonCore.comparisonView, pack: comparisonCore.exportComparison,
    confirm: comparisonCore.confirmRevision, exportCSV: comparisonCore.exportCSV,
  });
  async function exportVisible(rows,columns) {
    const selection=JSON.parse(JSON.stringify(rows)),requested=[...columns];
    const snap=await controller.snapshot();
    const result=comparisonCore.visibleComparisonCsv(snap.rows,selection,requested);
    await snap.stable();
    return result;
  }
  return { ...controller, exportVisible, prepare: (paperId, fields, expectedSource) =>
    prepare(paperId, expectedSource, { fields }, comparisonCore.prepareRevision) };
}
