import {describe, expect, it} from 'vitest';
import {
  DeliveryNoteItemRecord,
  DeliveryNoteRecord,
  ProductionItemRecord,
  ProductionSheetRecord,
} from '../src/types/bakery';
import {buildDeliveryNoteCsv} from '../src/utils/dispatch';
import {getDemoResetRecordIds} from '../src/utils/demoReset';
import {buildProductionSheetCsv} from '../src/utils/production';
import {escapeCsvCell} from '../src/utils/csv';
import {
  createWorkflowChildId,
  createWorkflowDocumentId,
  createWorkflowFingerprint,
  getMissingWorkflowChildren,
  isWorkflowComplete,
} from '../src/utils/workflow';

describe('resumable workflows', () => {
  it('uses stable, scoped IDs and fingerprints to resume the same operation', async () => {
    const firstId = await createWorkflowDocumentId('ord', 'owner-1', 'ENC-001');
    expect(await createWorkflowDocumentId('ord', 'owner-1', 'ENC-001')).toBe(
      firstId
    );
    expect(await createWorkflowDocumentId('ord', 'owner-2', 'ENC-001')).not.toBe(
      firstId
    );
    expect(firstId).toMatch(/^ord_[a-f0-9]{40}$/);
    expect(firstId.length).toBeLessThanOrEqual(128);

    const payload = {code: 'ENC-001', items: [{productId: 'prd-1', qty: 4}]};
    const fingerprint = await createWorkflowFingerprint(payload);
    expect(await createWorkflowFingerprint(payload)).toBe(fingerprint);
    expect(
      await createWorkflowFingerprint({...payload, items: [{productId: 'prd-1', qty: 5}]})
    ).not.toBe(fingerprint);

    const childIds = [0, 1, 2].map((index) =>
      createWorkflowChildId('oi', firstId, index)
    );
    expect(new Set(childIds).size).toBe(3);
    expect(
      getMissingWorkflowChildren(
        childIds.map((id) => ({id})),
        new Set([childIds[0], childIds[2]])
      )
    ).toEqual([{id: childIds[1]}]);
    expect(isWorkflowComplete({isComplete: false})).toBe(false);
    expect(isWorkflowComplete({})).toBe(true);
  });
});

describe('demo reset ownership and linkage', () => {
  it('keeps demo parents referenced by live records and removes only owned demo data', () => {
    const plan = getDemoResetRecordIds('owner-1', {
      clients: [
        {id: 'cli-live-ref', ownerId: 'owner-1', isTestData: true},
        {id: 'cli-demo-only', ownerId: 'owner-1', isTestData: true},
        {id: 'cli-safe-demo', ownerId: 'owner-1', isTestData: true},
        {id: 'cli-other-owner', ownerId: 'owner-2', isTestData: true},
        {id: 'cli-live', ownerId: 'owner-1', isTestData: false},
      ],
      orders: [
        {
          id: 'ord-live-ref',
          ownerId: 'owner-1',
          isTestData: true,
          clientId: 'cli-live-ref',
        },
        {
          id: 'ord-demo-only',
          ownerId: 'owner-1',
          isTestData: true,
          clientId: 'cli-safe-demo',
        },
        {
          id: 'ord-live',
          ownerId: 'owner-1',
          isTestData: false,
          clientId: 'cli-demo-only',
        },
      ],
      order_items: [
        {
          id: 'oi-live-ref',
          ownerId: 'owner-1',
          isTestData: true,
          orderId: 'ord-live-ref',
        },
        {
          id: 'oi-demo',
          ownerId: 'owner-1',
          isTestData: true,
          orderId: 'ord-demo-only',
        },
      ],
      delivery_notes: [
        {
          id: 'gr-live-ref',
          ownerId: 'owner-1',
          isTestData: false,
          orderId: 'ord-live-ref',
        },
      ],
    });

    expect(plan.clients).toEqual(['cli-safe-demo']);
    expect(plan.orders).toEqual(['ord-demo-only']);
    expect(plan.order_items).toEqual(['oi-demo']);

    const linkedPlan = getDemoResetRecordIds('owner-1', {
      delivery_notes: [
        {
          id: 'gr-demo-ref',
          ownerId: 'owner-1',
          isTestData: true,
        },
      ],
      delivery_note_items: [
        {
          id: 'gri-demo-ref',
          ownerId: 'owner-1',
          isTestData: true,
          noteId: 'gr-demo-ref',
        },
      ],
      delivery_items: [
        {
          id: 'di-live-ref',
          ownerId: 'owner-1',
          isTestData: false,
          deliveryNoteItemId: 'gri-demo-ref',
        },
      ],
    });
    expect(linkedPlan.delivery_notes).toEqual([]);
    expect(linkedPlan.delivery_note_items).toEqual([]);
  });
});

describe('CSV formula neutralization', () => {
  it('neutralizes formula-leading text, including control whitespace, without changing numbers', () => {
    expect(escapeCsvCell('=2+2')).toBe("'=2+2");
    expect(escapeCsvCell('\t=2+2')).toBe("'\t=2+2");
    expect(escapeCsvCell('-15')).toBe('-15');
    expect(escapeCsvCell(-15)).toBe('-15');
    expect(escapeCsvCell('Pão, doce')).toBe('"Pão, doce"');
  });

  it('applies the shared neutralization to delivery-note and production exports', () => {
    const deliveryNote: DeliveryNoteRecord = {
      id: 'gr-1',
      ownerId: 'owner-1',
      code: 'GR-001',
      orderId: 'ord-1',
      orderCode: 'ENC-001',
      productionSheetId: '',
      productionSheetCode: '',
      clientId: 'cli-1',
      clientCode: 'CLI-001',
      clientName: '=HYPERLINK("https://example.invalid")',
      clientNif: '',
      clientAddress: '',
      clientZone: 'Centro',
      route: 'Rota 1',
      orderDate: '2026-12-01',
      shift: 'manha',
      issuedAtIso: '2026-12-01T05:30:00Z',
      preparedBy: 'Equipa',
      issuedBy: 'Equipa',
      status: 'emitida',
      dispatchKind: 'total',
      hasDivergence: false,
      overLimitAuthorized: false,
      overLimitJustification: '',
      divergenceSummary: '',
      itemCount: 0,
      totalOrderedQty: 0,
      totalProducedQty: 0,
      totalDispatchedQty: 0,
      notes: '',
      rectifiesNoteId: '',
      rectifiesNoteCode: '',
      cancelledBy: '',
      cancelledAtIso: '',
      cancellationReason: '',
      auditTrail: ['emitida'],
      isTestData: false,
    };
    const deliveryItem: DeliveryNoteItemRecord = {
      id: 'gri-1',
      ownerId: 'owner-1',
      noteId: deliveryNote.id,
      orderId: 'ord-1',
      orderItemId: 'oi-1',
      productId: 'prd-1',
      internalCode: 'PRD-1',
      primaveraRef: 'PR-1',
      productName: 'Pão',
      category: 'Pão Tradicional',
      unit: 'Unidade',
      orderedQty: 1,
      producedQty: 1,
      previouslyDispatchedQty: 0,
      availableQty: 1,
      dispatchedQty: 1,
      differenceFromOrdered: 0,
      differenceFromProduced: 0,
      overLimitAuthorized: false,
      itemNotes: '=1+1',
      isTestData: false,
    };
    expect(
      buildDeliveryNoteCsv(deliveryNote, [deliveryItem], '01/12/2026')
    ).toContain("'=HYPERLINK(");
    expect(
      buildDeliveryNoteCsv(deliveryNote, [deliveryItem], '01/12/2026')
    ).toContain("'=1+1");

    const sheet: ProductionSheetRecord = {
      id: 'ps-1',
      ownerId: 'owner-1',
      code: 'PROD-001',
      productionDate: '2026-12-01',
      shift: 'manha',
      routeScope: 'Todas as rotas',
      responsibleName: 'Operador',
      sourceOrderIds: [],
      sourceOrderCodes: [],
      sourceOrderCount: 0,
      itemCount: 1,
      recordedCount: 0,
      totalOrderedQty: 1,
      totalPlannedQty: 1,
      totalProducedQty: 0,
      status: 'por_iniciar',
      hasDivergence: false,
      notes: '',
      lastUpdatedBy: 'Operador',
      isTestData: false,
    };
    const productionItem: ProductionItemRecord = {
      id: 'pi-1',
      ownerId: 'owner-1',
      sheetId: sheet.id,
      productId: 'prd-1',
      internalCode: 'PRD-1',
      primaveraRef: 'PR-1',
      productName: '\t=1+1',
      category: 'Pão Tradicional',
      unit: 'Unidade',
      orderCount: 1,
      sourceOrderIds: [],
      orderedQty: 1,
      plannedQty: 1,
      producedQty: 0,
      differenceQty: 0,
      isRecorded: false,
      recordedBy: '',
      recordedAt: '',
      itemNotes: '',
      isTestData: false,
    };
    expect(
      buildProductionSheetCsv(sheet, [productionItem], '01/12/2026')
    ).toContain("'\t=1+1");
  });
});
