import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  doc,
  deleteDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';

const PROJECT_ID = 'pao-em-ordem-stage5-rules-test';
const OWNER_UID = 'rmZGnhgbPecr9Ru8f6bYt2EDTLX2';
const OTHER_UID = 'user_other_999';
const DELIVERY_ID = 'dist_b30f339b5d5344d8';
const DELIVERY_NOTE_ID = 'gr_note_001';
const ORDER_ID = 'ord_order_001';
const CLIENT_ID = 'cli_client_001';
const PRODUCT_ID = 'prd_pao_001';
const ITEM_1_ID = 'di_item_001';
const ITEM_2_ID = 'di_item_002';

const SEEDED_TIMESTAMP = Timestamp.fromDate(new Date('2026-11-25T06:30:00.000Z'));

async function runCheck(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`[Stage5-Rules-Test FAILED] ${name}: ${msg}`);
  }
}

function buildSeededDeliveryDoc(overrides: Record<string, unknown> = {}) {
  return {
    ownerId: OWNER_UID,
    code: 'DIST-2026-001',
    deliveryNoteId: DELIVERY_NOTE_ID,
    deliveryNoteCode: 'GR-2026-001',
    orderId: ORDER_ID,
    orderCode: 'ENC-2026-001',
    clientId: CLIENT_ID,
    clientCode: 'CLI-001',
    clientName: 'Padaria Teste',
    clientContact: '0000000',
    clientAddress: 'Zona Industrial, Lote 1',
    clientZone: 'Zona Centro',
    route: 'Rota Teste',
    orderDate: '2026-11-25',
    shift: 'manha',
    distributorId: 'dist_operador',
    distributorName: 'Distribuidor Teste',
    status: 'em_distribuicao',
    departedAt: '2026-11-25T06:30',
    deliveredAt: '',
    receivedBy: '',
    notes: '',
    hasDivergence: false,
    divergenceSummary: '',
    overLimitAuthorized: false,
    overLimitJustification: '',
    interruptionReason: '',
    itemCount: 2,
    totalDispatchedQty: 7,
    totalDeliveredQty: 0,
    totalPendingQty: 7,
    correctionCount: 0,
    lastCorrectedBy: '',
    lastCorrectedAt: '',
    lastCorrectionReason: '',
    auditTrail: ['2026-11-25T06:30:00.000Z · Saída confirmada'],
    isTestData: false,
    createdAt: SEEDED_TIMESTAMP,
    updatedAt: SEEDED_TIMESTAMP,
    ...overrides,
  };
}

function buildSeededDeliveryItemDoc(
  dispatchedQty: number,
  overrides: Record<string, unknown> = {}
) {
  return {
    ownerId: OWNER_UID,
    deliveryId: DELIVERY_ID,
    deliveryNoteId: DELIVERY_NOTE_ID,
    deliveryNoteItemId: 'gni_001',
    orderId: ORDER_ID,
    productId: PRODUCT_ID,
    internalCode: 'P001',
    primaveraRef: 'PAO.001',
    productName: 'Pão de Água',
    category: 'Pão Tradicional',
    unit: 'Unidade',
    dispatchedQty,
    deliveredQty: 0,
    pendingQty: dispatchedQty,
    isRecorded: false,
    divergenceReason: '',
    divergenceNotes: '',
    overLimitAuthorized: false,
    correctedBy: '',
    correctedAt: '',
    correctionReason: '',
    isTestData: false,
    createdAt: SEEDED_TIMESTAMP,
    updatedAt: SEEDED_TIMESTAMP,
    ...overrides,
  };
}

async function seedStandardFixture(
  testEnv: RulesTestEnvironment,
  deliveryOverrides: Record<string, unknown> = {}
) {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (adminCtx) => {
    const adminDb = adminCtx.firestore();
    await setDoc(doc(adminDb, 'products', PRODUCT_ID), {
      ownerId: OWNER_UID,
      internalCode: 'P001',
      primaveraRef: 'PAO.001',
      name: 'Pão de Água',
      category: 'Pão Tradicional',
      unit: 'Unidade',
      unitPrice: 15,
      status: 'ativo',
      isTestData: false,
      createdAt: SEEDED_TIMESTAMP,
      updatedAt: SEEDED_TIMESTAMP,
    });
    await setDoc(doc(adminDb, 'orders', ORDER_ID), {
      ownerId: OWNER_UID,
      code: 'ENC-2026-001',
      clientId: CLIENT_ID,
      clientCode: 'CLI-001',
      clientName: 'Padaria Teste',
      clientZone: 'Zona Centro',
      route: 'Rota Teste',
      orderDate: '2026-11-25',
      shift: 'manha',
      status: 'em_distribuicao',
      notes: '',
      totalAmount: 105,
      itemCount: 2,
      hasDivergence: false,
      divergenceNote: '',
      isTestData: false,
      createdAt: SEEDED_TIMESTAMP,
      updatedAt: SEEDED_TIMESTAMP,
    });
    await setDoc(doc(adminDb, 'delivery_notes', DELIVERY_NOTE_ID), {
      ownerId: OWNER_UID,
      code: 'GR-2026-001',
      orderId: ORDER_ID,
      orderCode: 'ENC-2026-001',
      productionSheetId: 'ps_001',
      productionSheetCode: 'FP-2026-001',
      clientId: CLIENT_ID,
      clientCode: 'CLI-001',
      clientName: 'Padaria Teste',
      clientNif: '123456789',
      clientAddress: 'Zona Industrial, Lote 1',
      clientZone: 'Zona Centro',
      route: 'Rota Teste',
      orderDate: '2026-11-25',
      shift: 'manha',
      issuedAtIso: '2026-11-25T06:00:00.000Z',
      preparedBy: 'Operador Teste',
      issuedBy: 'Operador Teste',
      status: 'emitida',
      dispatchKind: 'total',
      hasDivergence: false,
      overLimitAuthorized: false,
      overLimitJustification: '',
      divergenceSummary: '',
      itemCount: 2,
      totalOrderedQty: 7,
      totalProducedQty: 7,
      totalDispatchedQty: 7,
      notes: '',
      rectifiesNoteId: '',
      rectifiesNoteCode: '',
      cancelledBy: '',
      cancelledAtIso: '',
      cancellationReason: '',
      auditTrail: ['2026-11-25T06:00:00.000Z · Guia emitida'],
      isTestData: false,
      createdAt: SEEDED_TIMESTAMP,
      updatedAt: SEEDED_TIMESTAMP,
    });
    await setDoc(
      doc(adminDb, 'deliveries', DELIVERY_ID),
      buildSeededDeliveryDoc(deliveryOverrides)
    );
    await setDoc(
      doc(adminDb, 'delivery_items', ITEM_1_ID),
      buildSeededDeliveryItemDoc(4)
    );
    await setDoc(
      doc(adminDb, 'delivery_items', ITEM_2_ID),
      buildSeededDeliveryItemDoc(3, {
        deliveryNoteItemId: 'gni_002',
        internalCode: 'P002',
        primaveraRef: 'PAO.002',
        productName: 'Pão Integral',
      })
    );
  });
}

async function runEmulatorSuite() {
  const rules = readFileSync('firestore.rules', 'utf8');
  const testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
    },
  });

  try {
    const verifiedDb = testEnv
      .authenticatedContext(OWNER_UID, {email_verified: true})
      .firestore();
    const unverifiedDb = testEnv
      .authenticatedContext(OWNER_UID, {email_verified: false})
      .firestore();
    const otherUserDb = testEnv
      .authenticatedContext(OTHER_UID, {email_verified: true})
      .firestore();
    const unauthDb = testEnv.unauthenticatedContext().firestore();

    await runCheck(
      '1. Isolated delivery_items + deliveries normal conclusion + orders transition',
      async () => {
        await seedStandardFixture(testEnv);
        const itemBatch = writeBatch(verifiedDb);
        itemBatch.update(doc(verifiedDb, 'delivery_items', ITEM_1_ID), {
          deliveredQty: 4,
          pendingQty: 0,
          isRecorded: true,
          divergenceReason: '',
          divergenceNotes: '',
          overLimitAuthorized: false,
          updatedAt: serverTimestamp(),
        });
        itemBatch.update(doc(verifiedDb, 'delivery_items', ITEM_2_ID), {
          deliveredQty: 3,
          pendingQty: 0,
          isRecorded: true,
          divergenceReason: '',
          divergenceNotes: '',
          overLimitAuthorized: false,
          updatedAt: serverTimestamp(),
        });
        await assertSucceeds(itemBatch.commit());

        await assertSucceeds(
          updateDoc(doc(verifiedDb, 'deliveries', DELIVERY_ID), {
            distributorId: 'dist_operador',
            distributorName: 'Distribuidor Teste',
            status: 'entregue',
            deliveredAt: '2026-11-27T17:00',
            receivedBy: 'Recebedor Teste',
            notes: '',
            hasDivergence: false,
            divergenceSummary: '',
            overLimitAuthorized: false,
            overLimitJustification: '',
            totalDeliveredQty: 7,
            totalPendingQty: 0,
            auditTrail: [
              '2026-11-25T06:30:00.000Z · Saída confirmada',
              '2026-11-27T17:00:00.000Z · Entrega concluída sem divergências',
            ],
            updatedAt: serverTimestamp(),
          })
        );

        await assertSucceeds(
          updateDoc(doc(verifiedDb, 'orders', ORDER_ID), {
            status: 'entregue',
            hasDivergence: false,
            divergenceNote: '',
            updatedAt: serverTimestamp(),
          })
        );
      }
    );

    await runCheck('2. Divergent conclusion via partial updateDoc', async () => {
      await seedStandardFixture(testEnv);
      await assertSucceeds(
        updateDoc(doc(verifiedDb, 'deliveries', DELIVERY_ID), {
          distributorId: 'dist_operador',
          distributorName: 'Distribuidor Teste',
          status: 'entregue_com_divergencia',
          deliveredAt: '2026-11-27T17:05',
          receivedBy: 'Recebedor Teste',
          notes: 'Faltaram 2 unidades',
          hasDivergence: true,
          divergenceSummary: 'Pão de Água: entregue 5/7 (Recusa parcial)',
          overLimitAuthorized: false,
          overLimitJustification: '',
          totalDeliveredQty: 5,
          totalPendingQty: 2,
          auditTrail: [
            '2026-11-25T06:30:00.000Z · Saída confirmada',
            '2026-11-27T17:05:00.000Z · Entrega concluída com divergência',
          ],
          updatedAt: serverTimestamp(),
        })
      );
    });

    await runCheck('3. Partial delivery via partial updateDoc', async () => {
      await seedStandardFixture(testEnv);
      await assertSucceeds(
        updateDoc(doc(verifiedDb, 'deliveries', DELIVERY_ID), {
          distributorId: 'dist_operador',
          distributorName: 'Distribuidor Teste',
          status: 'entrega_parcial',
          deliveredAt: '2026-11-27T17:10',
          receivedBy: '',
          notes: 'Primeira paragem',
          hasDivergence: true,
          divergenceSummary: 'Entrega parcial em curso',
          overLimitAuthorized: false,
          overLimitJustification: '',
          totalDeliveredQty: 4,
          totalPendingQty: 3,
          auditTrail: [
            '2026-11-25T06:30:00.000Z · Saída confirmada',
            '2026-11-27T17:10:00.000Z · Entrega parcial registada',
          ],
          updatedAt: serverTimestamp(),
        })
      );
    });

    await runCheck('4. Interruption from active state', async () => {
      await seedStandardFixture(testEnv);
      await assertSucceeds(
        updateDoc(doc(verifiedDb, 'deliveries', DELIVERY_ID), {
          status: 'distribuicao_interrompida',
          interruptionReason: 'Avaria na viatura de distribuição',
          notes: 'Retorno à padaria',
          auditTrail: [
            '2026-11-25T06:30:00.000Z · Saída confirmada',
            '2026-11-27T17:12:00.000Z · Distribuição interrompida',
          ],
          updatedAt: serverTimestamp(),
        })
      );
    });

    await runCheck(
      '5. Silent post-conclusion edit denied & audited correction allowed',
      async () => {
        await seedStandardFixture(testEnv, {
          status: 'entregue',
          deliveredAt: '2026-11-27T17:00',
          receivedBy: 'Recebedor Teste',
          totalDeliveredQty: 7,
          totalPendingQty: 0,
          auditTrail: [
            '2026-11-25T06:30:00.000Z · Saída confirmada',
            '2026-11-27T17:00:00.000Z · Entrega concluída',
          ],
        });
        await assertFails(
          updateDoc(doc(verifiedDb, 'deliveries', DELIVERY_ID), {
            notes: 'Edição silenciosa',
            auditTrail: [
              '2026-11-25T06:30:00.000Z · Saída confirmada',
              '2026-11-27T17:00:00.000Z · Entrega concluída',
              'Edição silenciosa',
            ],
            updatedAt: serverTimestamp(),
          })
        );
        await assertSucceeds(
          updateDoc(doc(verifiedDb, 'deliveries', DELIVERY_ID), {
            status: 'entregue_com_divergencia',
            deliveredAt: '2026-11-27T17:00',
            receivedBy: 'Recebedor Teste',
            notes: 'Ajuste pós-conferência',
            hasDivergence: true,
            divergenceSummary: 'Pão de Água: entregue 6/7 (Quantidade incorreta)',
            overLimitAuthorized: false,
            overLimitJustification: '',
            totalDeliveredQty: 6,
            totalPendingQty: 1,
            correctionCount: 1,
            lastCorrectedBy: 'Distribuidor Teste',
            lastCorrectedAt: '2026-11-27T18:00:00.000Z',
            lastCorrectionReason: 'Acerto após conferência de retorno',
            auditTrail: [
              '2026-11-25T06:30:00.000Z · Saída confirmada',
              '2026-11-27T17:00:00.000Z · Entrega concluída',
              '2026-11-27T18:00:00.000Z · Correção auditada #1',
            ],
            updatedAt: serverTimestamp(),
          })
        );
      }
    );

    await runCheck(
      '6. Unauthenticated, unverified email, and cross-tenant denials',
      async () => {
        await seedStandardFixture(testEnv);
        const validUpdate = {
          distributorId: 'dist_operador',
          distributorName: 'Distribuidor Teste',
          status: 'entregue',
          deliveredAt: '2026-11-27T17:00',
          receivedBy: 'Recebedor Teste',
          notes: '',
          hasDivergence: false,
          divergenceSummary: '',
          overLimitAuthorized: false,
          overLimitJustification: '',
          totalDeliveredQty: 7,
          totalPendingQty: 0,
          auditTrail: [
            '2026-11-25T06:30:00.000Z · Saída confirmada',
            '2026-11-27T17:00:00.000Z · Concluída',
          ],
          updatedAt: serverTimestamp(),
        };
        await assertFails(
          updateDoc(doc(unauthDb, 'deliveries', DELIVERY_ID), validUpdate)
        );
        await assertFails(
          updateDoc(doc(unverifiedDb, 'deliveries', DELIVERY_ID), validUpdate)
        );
        await assertFails(
          updateDoc(doc(otherUserDb, 'deliveries', DELIVERY_ID), validUpdate)
        );
      }
    );

    await runCheck(
      '7. Immutable mutation, missing receivedBy, pendingQty, auditTrail, and forged updatedAt denials',
      async () => {
        await seedStandardFixture(testEnv);
        const validUpdate = {
          distributorId: 'dist_operador',
          distributorName: 'Distribuidor Teste',
          status: 'entregue',
          deliveredAt: '2026-11-27T17:00',
          receivedBy: 'Recebedor Teste',
          notes: '',
          hasDivergence: false,
          divergenceSummary: '',
          overLimitAuthorized: false,
          overLimitJustification: '',
          totalDeliveredQty: 7,
          totalPendingQty: 0,
          auditTrail: [
            '2026-11-25T06:30:00.000Z · Saída confirmada',
            '2026-11-27T17:00:00.000Z · Concluída',
          ],
          updatedAt: serverTimestamp(),
        };
        await assertFails(
          updateDoc(doc(verifiedDb, 'deliveries', DELIVERY_ID), {
            ...validUpdate,
            code: 'DIST-FORGED-999',
          })
        );
        await assertFails(
          updateDoc(doc(verifiedDb, 'deliveries', DELIVERY_ID), {
            ...validUpdate,
            receivedBy: '',
          })
        );
        await assertFails(
          updateDoc(doc(verifiedDb, 'deliveries', DELIVERY_ID), {
            ...validUpdate,
            totalPendingQty: 1,
          })
        );
        await assertFails(
          updateDoc(doc(verifiedDb, 'deliveries', DELIVERY_ID), {
            ...validUpdate,
            auditTrail: ['2026-11-25T06:30:00.000Z · Saída confirmada'],
          })
        );
        await assertFails(
          updateDoc(doc(verifiedDb, 'deliveries', DELIVERY_ID), {
            ...validUpdate,
            updatedAt: '2026-11-27T17:00:00.000Z',
          })
        );
        await assertFails(
          updateDoc(doc(verifiedDb, 'deliveries', DELIVERY_ID), {
            ...validUpdate,
            updatedAt: SEEDED_TIMESTAMP,
          })
        );
      }
    );

    await runCheck('8. Audit-trail rotation at 30 entries', async () => {
      const thirtyEntries = Array.from({length: 30}, (_, idx) => `entry_${idx}`);
      await seedStandardFixture(testEnv, {auditTrail: thirtyEntries});
      await assertSucceeds(
        updateDoc(doc(verifiedDb, 'deliveries', DELIVERY_ID), {
          distributorId: 'dist_operador',
          distributorName: 'Distribuidor Teste',
          status: 'entregue',
          deliveredAt: '2026-11-27T17:00',
          receivedBy: 'Recebedor Teste',
          notes: '',
          hasDivergence: false,
          divergenceSummary: '',
          overLimitAuthorized: false,
          overLimitJustification: '',
          totalDeliveredQty: 7,
          totalPendingQty: 0,
          auditTrail: [...thirtyEntries.slice(-29), 'entry_30_concluded'],
          updatedAt: serverTimestamp(),
        })
      );
    });

    await runCheck(
      '9. Stage 6.1: Audited return rectification (new & legacy) and silent/immutable/cross-tenant denials',
      async () => {
        await seedStandardFixture(testEnv);
        const RETURN_ID = 'ret_stage61_01';
        const RETURN_ITEM_ID = 'ri_stage61_01';
        const LEGACY_RETURN_ID = 'ret_stage61_legacy';
        const LEGACY_RETURN_ITEM_ID = 'ri_stage61_legacy';

        await testEnv.withSecurityRulesDisabled(async (adminCtx) => {
          const adminDb = adminCtx.firestore();
          await setDoc(doc(adminDb, 'returns', LEGACY_RETURN_ID), {
            ownerId: OWNER_UID,
            code: 'DEV-2026-001',
            conferenceId: '',
            deliveryId: DELIVERY_ID,
            deliveryCode: 'DIST-2026-001',
            deliveryNoteId: DELIVERY_NOTE_ID,
            deliveryNoteCode: 'GR-2026-001',
            orderId: ORDER_ID,
            orderCode: 'ENC-2026-001',
            clientId: CLIENT_ID,
            clientCode: 'CLI-001',
            clientName: 'Padaria Teste',
            route: 'Rota Teste',
            reason: 'cliente_recusou',
            returnedAt: '2026-11-27T17:30',
            responsibleName: 'Distribuidor Teste',
            notes: '',
            itemCount: 1,
            totalReturnedQty: 2,
            productSummary: 'Pão de Água (2 Unidade)',
            auditTrail: ['2026-11-27T17:30:00.000Z · Devolução legada'],
            isTestData: false,
            createdAt: SEEDED_TIMESTAMP,
            updatedAt: SEEDED_TIMESTAMP,
          });
          await setDoc(doc(adminDb, 'return_items', LEGACY_RETURN_ITEM_ID), {
            ownerId: OWNER_UID,
            returnId: LEGACY_RETURN_ID,
            deliveryId: DELIVERY_ID,
            deliveryItemId: ITEM_1_ID,
            productId: PRODUCT_ID,
            internalCode: 'P001',
            primaveraRef: 'PAO.001',
            productName: 'Pão de Água',
            category: 'Pão Tradicional',
            unit: 'Unidade',
            dispatchedQty: 4,
            returnedQty: 2,
            reason: 'cliente_recusou',
            itemNotes: '',
            overLimitAuthorized: false,
            isTestData: false,
            createdAt: SEEDED_TIMESTAMP,
            updatedAt: SEEDED_TIMESTAMP,
          });
        });

        // Create return with initial status='ativa'
        const createBatch = writeBatch(verifiedDb);
        createBatch.set(doc(verifiedDb, 'returns', RETURN_ID), {
          ownerId: OWNER_UID,
          code: 'DEV-2026-002',
          conferenceId: '',
          deliveryId: DELIVERY_ID,
          deliveryCode: 'DIST-2026-001',
          deliveryNoteId: DELIVERY_NOTE_ID,
          deliveryNoteCode: 'GR-2026-001',
          orderId: ORDER_ID,
          orderCode: 'ENC-2026-001',
          clientId: CLIENT_ID,
          clientCode: 'CLI-001',
          clientName: 'Padaria Teste',
          route: 'Rota Teste',
          status: 'ativa',
          reason: 'produto_danificado',
          returnedAt: '2026-11-27T18:00',
          responsibleName: 'Distribuidor Teste',
          notes: 'Caixa danificada',
          itemCount: 1,
          totalReturnedQty: 1,
          productSummary: 'Pão de Água (1 Unidade)',
          rectificationCount: 0,
          lastRectifiedBy: '',
          lastRectifiedAt: '',
          lastRectificationReason: '',
          auditTrail: ['2026-11-27T18:00:00.000Z · Devolução criada'],
          isTestData: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        createBatch.set(doc(verifiedDb, 'return_items', RETURN_ITEM_ID), {
          ownerId: OWNER_UID,
          returnId: RETURN_ID,
          deliveryId: DELIVERY_ID,
          deliveryItemId: ITEM_1_ID,
          productId: PRODUCT_ID,
          internalCode: 'P001',
          primaveraRef: 'PAO.001',
          productName: 'Pão de Água',
          category: 'Pão Tradicional',
          unit: 'Unidade',
          dispatchedQty: 4,
          returnedQty: 1,
          reason: 'produto_danificado',
          itemNotes: '',
          overLimitAuthorized: false,
          rectifiedBy: '',
          rectifiedAt: '',
          rectificationReason: '',
          isTestData: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await assertSucceeds(createBatch.commit());

        // Silent edit without rectification metadata must fail
        await assertFails(
          updateDoc(doc(verifiedDb, 'returns', RETURN_ID), {
            notes: 'Edição silenciosa',
            auditTrail: [
              '2026-11-27T18:00:00.000Z · Devolução criada',
              'Edição silenciosa',
            ],
            updatedAt: serverTimestamp(),
          })
        );

        // Mutating immutable code must fail
        await assertFails(
          updateDoc(doc(verifiedDb, 'returns', RETURN_ID), {
            code: 'DEV-FORGED',
            status: 'retificada',
            rectificationCount: 1,
            lastRectifiedBy: 'Supervisor Teste',
            lastRectifiedAt: '2026-11-27T19:00:00.000Z',
            lastRectificationReason: 'Tentativa inválida de alterar código',
            auditTrail: [
              '2026-11-27T18:00:00.000Z · Devolução criada',
              '2026-11-27T19:00:00.000Z · Retificação #1',
            ],
            updatedAt: serverTimestamp(),
          })
        );

        // Cross-tenant rectify must fail
        await assertFails(
          updateDoc(doc(otherUserDb, 'returns', RETURN_ID), {
            status: 'retificada',
            rectificationCount: 1,
            lastRectifiedBy: 'Outro Utilizador',
            lastRectifiedAt: '2026-11-27T19:00:00.000Z',
            lastRectificationReason: 'Tentativa cross-tenant',
            auditTrail: [
              '2026-11-27T18:00:00.000Z · Devolução criada',
              '2026-11-27T19:00:00.000Z · Retificação #1',
            ],
            updatedAt: serverTimestamp(),
          })
        );

        // Audited rectification on legacy return + item succeeds in atomic batch
        const legacyRectifyBatch = writeBatch(verifiedDb);
        legacyRectifyBatch.update(doc(verifiedDb, 'returns', LEGACY_RETURN_ID), {
          status: 'retificada',
          reason: 'produto_danificado',
          returnedAt: '2026-11-27T17:35',
          responsibleName: 'Distribuidor Teste',
          notes: 'Recontagem física após retorno à padaria',
          itemCount: 1,
          totalReturnedQty: 3,
          productSummary: 'Pão de Água (3 Unidade)',
          rectificationCount: 1,
          lastRectifiedBy: 'Supervisor Teste',
          lastRectifiedAt: '2026-11-27T19:05:00.000Z',
          lastRectificationReason: 'Recontagem física detetou mais 1 unidade',
          auditTrail: [
            '2026-11-27T17:30:00.000Z · Devolução legada',
            '2026-11-27T19:05:00.000Z · Retificação #1 por Supervisor Teste',
          ],
          updatedAt: serverTimestamp(),
        });
        legacyRectifyBatch.update(
          doc(verifiedDb, 'return_items', LEGACY_RETURN_ITEM_ID),
          {
            returnedQty: 3,
            reason: 'produto_danificado',
            itemNotes: 'Amassado na caixa',
            overLimitAuthorized: false,
            rectifiedBy: 'Supervisor Teste',
            rectifiedAt: '2026-11-27T19:05:00.000Z',
            rectificationReason: 'Recontagem física detetou mais 1 unidade',
            updatedAt: serverTimestamp(),
          }
        );
        await assertSucceeds(legacyRectifyBatch.commit());
      }
    );

    await runCheck(
      '10. Resumable order, production-sheet, and delivery-note completion',
      async () => {
        await seedStandardFixture(testEnv);
        const fingerprint = 'a'.repeat(64);
        const pendingOrderId = 'ord_resumable_001';
        const orderBatch = writeBatch(verifiedDb);
        orderBatch.set(doc(verifiedDb, 'orders', pendingOrderId), {
          ownerId: OWNER_UID,
          code: 'ENC-2026-099',
          clientId: CLIENT_ID,
          clientCode: 'CLI-001',
          clientName: 'Padaria Teste',
          clientZone: 'Zona Centro',
          route: 'Rota Teste',
          orderDate: '2026-11-25',
          shift: 'manha',
          notes: '',
          totalAmount: 15,
          itemCount: 1,
          status: 'rascunho',
          hasDivergence: false,
          divergenceNote: '',
          isTestData: false,
          isComplete: false,
          creationFingerprint: fingerprint,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        orderBatch.set(doc(verifiedDb, 'order_items', 'oi_resumable_001'), {
          ownerId: OWNER_UID,
          orderId: pendingOrderId,
          productId: PRODUCT_ID,
          internalCode: 'P001',
          primaveraRef: 'PAO.001',
          productName: 'Pão de Água',
          category: 'Pão Tradicional',
          unit: 'Unidade',
          unitPrice: 15,
          subtotal: 15,
          orderedQty: 1,
          producedQty: 0,
          dispatchedQty: 0,
          deliveredQty: 0,
          isTestData: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await assertSucceeds(orderBatch.commit());
        await assertSucceeds(
          updateDoc(doc(verifiedDb, 'orders', pendingOrderId), {
            isComplete: true,
            updatedAt: serverTimestamp(),
          })
        );

        const competingOrderId = 'ord_competing_edit';
        await assertSucceeds(
          setDoc(doc(verifiedDb, 'orders', competingOrderId), {
            ownerId: OWNER_UID,
            code: 'ENC-2026-098',
            clientId: CLIENT_ID,
            clientCode: 'CLI-001',
            clientName: 'Padaria Teste',
            clientZone: 'Zona Centro',
            route: 'Rota Teste',
            orderDate: '2026-11-25',
            shift: 'manha',
            notes: '',
            totalAmount: 0,
            itemCount: 0,
            status: 'rascunho',
            hasDivergence: false,
            divergenceNote: '',
            isTestData: false,
            isComplete: true,
            creationFingerprint: fingerprint,
            pendingEditFingerprint: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        await assertSucceeds(
          updateDoc(doc(verifiedDb, 'orders', competingOrderId), {
            pendingEditFingerprint: 'b'.repeat(64),
            updatedAt: serverTimestamp(),
          })
        );
        await assertFails(
          updateDoc(doc(verifiedDb, 'orders', competingOrderId), {
            pendingEditFingerprint: 'c'.repeat(64),
            updatedAt: serverTimestamp(),
          })
        );
        await assertSucceeds(
          updateDoc(doc(verifiedDb, 'orders', competingOrderId), {
            pendingEditFingerprint: '',
            lastEditFingerprint: 'b'.repeat(64),
            updatedAt: serverTimestamp(),
          })
        );

        const pendingSheetId = 'ps_resumable_001';
        const sheetBatch = writeBatch(verifiedDb);
        sheetBatch.set(doc(verifiedDb, 'production_sheets', pendingSheetId), {
          ownerId: OWNER_UID,
          code: 'PROD-2026-099',
          productionDate: '2026-11-25',
          shift: 'manha',
          routeScope: 'Rota Teste',
          responsibleName: 'Operador Teste',
          sourceOrderIds: [ORDER_ID],
          sourceOrderCodes: ['ENC-2026-001'],
          sourceOrderCount: 1,
          itemCount: 1,
          recordedCount: 0,
          totalOrderedQty: 1,
          totalPlannedQty: 1,
          totalProducedQty: 0,
          status: 'por_iniciar',
          hasDivergence: false,
          notes: '',
          lastUpdatedBy: 'Operador Teste',
          isTestData: false,
          isComplete: false,
          creationFingerprint: fingerprint,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        sheetBatch.set(
          doc(verifiedDb, 'production_items', 'pi_resumable_001'),
          {
            ownerId: OWNER_UID,
            sheetId: pendingSheetId,
            productId: PRODUCT_ID,
            internalCode: 'P001',
            primaveraRef: 'PAO.001',
            productName: 'Pão de Água',
            category: 'Pão Tradicional',
            unit: 'Unidade',
            orderCount: 1,
            sourceOrderIds: [ORDER_ID],
            orderedQty: 1,
            plannedQty: 1,
            producedQty: 0,
            differenceQty: 0,
            isRecorded: false,
            recordedBy: '',
            recordedAt: '',
            itemNotes: '',
            isTestData: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }
        );
        await assertSucceeds(sheetBatch.commit());
        await assertSucceeds(
          updateDoc(doc(verifiedDb, 'production_sheets', pendingSheetId), {
            isComplete: true,
            updatedAt: serverTimestamp(),
          })
        );

        const pendingNoteId = 'gr_resumable_001';
        const noteBatch = writeBatch(verifiedDb);
        noteBatch.set(doc(verifiedDb, 'delivery_notes', pendingNoteId), {
          ownerId: OWNER_UID,
          code: 'GR-2026-099',
          orderId: ORDER_ID,
          orderCode: 'ENC-2026-001',
          productionSheetId: '',
          productionSheetCode: '',
          clientId: CLIENT_ID,
          clientCode: 'CLI-001',
          clientName: 'Padaria Teste',
          clientNif: '123456789',
          clientAddress: 'Zona Industrial, Lote 1',
          clientZone: 'Zona Centro',
          route: 'Rota Teste',
          orderDate: '2026-11-25',
          shift: 'manha',
          issuedAtIso: '2026-11-25T06:00:00.000Z',
          preparedBy: 'Operador Teste',
          issuedBy: 'Operador Teste',
          status: 'emitida',
          dispatchKind: 'total',
          hasDivergence: false,
          overLimitAuthorized: false,
          overLimitJustification: '',
          divergenceSummary: '',
          itemCount: 1,
          totalOrderedQty: 1,
          totalProducedQty: 1,
          totalDispatchedQty: 1,
          notes: '',
          rectifiesNoteId: '',
          rectifiesNoteCode: '',
          cancelledBy: '',
          cancelledAtIso: '',
          cancellationReason: '',
          auditTrail: ['Guia emitida'],
          isTestData: false,
          isComplete: false,
          creationFingerprint: fingerprint,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        noteBatch.set(
          doc(verifiedDb, 'delivery_note_items', 'gri_resumable_001'),
          {
            ownerId: OWNER_UID,
            noteId: pendingNoteId,
            orderId: ORDER_ID,
            orderItemId: 'oi_item_001',
            productId: PRODUCT_ID,
            internalCode: 'P001',
            primaveraRef: 'PAO.001',
            productName: 'Pão de Água',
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
            itemNotes: '',
            isTestData: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }
        );
        await assertSucceeds(noteBatch.commit());
        await assertSucceeds(
          updateDoc(doc(verifiedDb, 'delivery_notes', pendingNoteId), {
            isComplete: true,
            updatedAt: serverTimestamp(),
          })
        );

        const seedTerminalSheet = async (
          sheetId: string,
          itemId: string,
          isTestData: boolean
        ) => {
          await testEnv.withSecurityRulesDisabled(async (context) => {
            const adminDb = context.firestore();
            await setDoc(doc(adminDb, 'production_sheets', sheetId), {
              ownerId: OWNER_UID,
              status: 'concluida',
              isTestData,
            });
            await setDoc(doc(adminDb, 'production_items', itemId), {
              ownerId: OWNER_UID,
              sheetId,
              isTestData,
            });
          });
        };

        await seedTerminalSheet(
          'ps_demo_terminal',
          'pi_demo_terminal',
          true
        );
        await assertSucceeds(
          deleteDoc(doc(verifiedDb, 'production_items', 'pi_demo_terminal'))
        );
        await assertSucceeds(
          deleteDoc(doc(verifiedDb, 'production_sheets', 'ps_demo_terminal'))
        );

        await seedTerminalSheet(
          'ps_live_terminal',
          'pi_live_terminal',
          false
        );
        await assertFails(
          deleteDoc(doc(verifiedDb, 'production_items', 'pi_live_terminal'))
        );
        await assertFails(
          deleteDoc(doc(verifiedDb, 'production_sheets', 'ps_live_terminal'))
        );
      }
    );

    assert.ok(true);
    console.log('EMULATOR_STAGE5_AND_STAGE6_1_TESTS_PASSED (10/10)');
  } finally {
    await testEnv.cleanup();
  }
}

void runEmulatorSuite();
