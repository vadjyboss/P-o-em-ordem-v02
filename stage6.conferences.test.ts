import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  buildConferenceRowSummaries,
  computeConferenceLineQuantities,
  computeDashboardConferenceMetrics,
  evaluateConferenceOutcome,
  getConferenceConfirmationEligibility,
  suggestNextConferenceCode,
  suggestNextReturnCode,
} from './src/utils/conference';
import {
  sanitizeReturnRectifyInput,
  validateConferenceInput,
  validateConferenceRectifyInput,
  validateReturnCreateInput,
  validateReturnRectifyInput,
} from './src/utils/validation';
import {
  ConferenceLineInput,
  ConferenceRectifyInput,
  ConferenceSaveInput,
  DeliveryConferenceRecord,
  DeliveryItemRecord,
  DeliveryRecord,
  isConferenceConfirmed,
  RETURN_STATUS_LABELS,
  ReturnCreateInput,
  ReturnItemRecord,
  ReturnRecord,
  ReturnRectifyInput,
} from './src/types/bakery';

const OWNER_UID = 'rmZGnhgbPecr9Ru8f6bYt2EDTLX2';
const OTHER_UID = 'user_other_999';
const REQ_TIME = '__SERVER_TIMESTAMP__';
const EXISTING_TS = '__EXISTING_TIMESTAMP__';

function makeBaseDelivery(
  overrides: Partial<DeliveryRecord> = {}
): DeliveryRecord {
  return {
    id: 'dist_stage6_01',
    ownerId: OWNER_UID,
    code: 'DIST-2026-010',
    deliveryNoteId: 'gr_010',
    deliveryNoteCode: 'GR-2026-010',
    orderId: 'ord_010',
    orderCode: 'ENC-2026-010',
    clientId: 'cli_010',
    clientCode: 'CLI-010',
    clientName: 'Hotel Praia Mar',
    clientContact: '2611111',
    clientAddress: 'Prainha, Praia',
    clientZone: 'Prainha',
    route: 'Rota Praia Sul',
    orderDate: '2026-11-28',
    shift: 'manha',
    distributorId: 'dist_carlos',
    distributorName: 'Carlos Mendes',
    status: 'entregue',
    departedAt: '2026-11-28T06:00',
    deliveredAt: '2026-11-28T07:15',
    receivedBy: 'Ana Silva',
    notes: '',
    hasDivergence: false,
    divergenceSummary: '',
    overLimitAuthorized: false,
    overLimitJustification: '',
    interruptionReason: '',
    itemCount: 2,
    totalDispatchedQty: 100,
    totalDeliveredQty: 100,
    totalPendingQty: 0,
    correctionCount: 0,
    lastCorrectedBy: '',
    lastCorrectedAt: '',
    lastCorrectionReason: '',
    auditTrail: ['2026-11-28T07:15:00Z · Entregue'],
    isTestData: false,
    ...overrides,
  };
}

function makeBaseDeliveryItems(
  deliveryId = 'dist_stage6_01'
): DeliveryItemRecord[] {
  return [
    {
      id: 'di_01',
      ownerId: OWNER_UID,
      deliveryId,
      deliveryNoteId: 'gr_010',
      deliveryNoteItemId: 'gni_01',
      orderId: 'ord_010',
      productId: 'prd_pao',
      internalCode: 'P001',
      primaveraRef: 'PAO.001',
      productName: 'Pão de Água',
      category: 'Pão Tradicional',
      unit: 'Unidade',
      dispatchedQty: 80,
      deliveredQty: 80,
      pendingQty: 0,
      isRecorded: true,
      divergenceReason: '',
      divergenceNotes: '',
      overLimitAuthorized: false,
      correctedBy: '',
      correctedAt: '',
      correctionReason: '',
      isTestData: false,
    },
    {
      id: 'di_02',
      ownerId: OWNER_UID,
      deliveryId,
      deliveryNoteId: 'gr_010',
      deliveryNoteItemId: 'gni_02',
      orderId: 'ord_010',
      productId: 'prd_bolo',
      internalCode: 'B002',
      primaveraRef: 'BOL.002',
      productName: 'Bolo Rei Tradicional',
      category: 'Bolos & Encomendas',
      unit: 'Kg',
      dispatchedQty: 20,
      deliveredQty: 20,
      pendingQty: 0,
      isRecorded: true,
      divergenceReason: '',
      divergenceNotes: '',
      overLimitAuthorized: false,
      correctedBy: '',
      correctedAt: '',
      correctionReason: '',
      isTestData: false,
    },
  ];
}

function makeBaseLines(): ConferenceLineInput[] {
  return [
    {
      deliveryItemId: 'di_01',
      productId: 'prd_pao',
      internalCode: 'P001',
      primaveraRef: 'PAO.001',
      productName: 'Pão de Água',
      category: 'Pão Tradicional',
      unit: 'Unidade',
      dispatchedQty: 80,
      deliveredQty: 80,
      returnedQty: 0,
      overLimitAuthorized: false,
      divergenceReason: '',
      itemNotes: '',
    },
    {
      deliveryItemId: 'di_02',
      productId: 'prd_bolo',
      internalCode: 'B002',
      primaveraRef: 'BOL.002',
      productName: 'Bolo Rei Tradicional',
      category: 'Bolos & Encomendas',
      unit: 'Kg',
      dispatchedQty: 20,
      deliveredQty: 20,
      returnedQty: 0,
      overLimitAuthorized: false,
      divergenceReason: '',
      itemNotes: '',
    },
  ];
}

function evaluateConferenceUpdateRuleMirrored(
  existing: Record<string, any>,
  incoming: Record<string, any>,
  parentDeliveryStatus: string,
  auth: {uid: string; emailVerified: boolean} | null
): boolean {
  if (!auth || !auth.emailVerified) return false;
  if (existing.ownerId !== auth.uid || incoming.ownerId !== auth.uid) {
    return false;
  }
  if (
    incoming.code !== existing.code ||
    incoming.deliveryId !== existing.deliveryId ||
    incoming.deliveryNoteId !== existing.deliveryNoteId ||
    incoming.orderId !== existing.orderId ||
    incoming.clientId !== existing.clientId ||
    incoming.createdAt !== existing.createdAt ||
    incoming.isTestData !== existing.isTestData ||
    incoming.updatedAt !== REQ_TIME
  ) {
    return false;
  }
  if (
    !(
      incoming.auditTrail.length <= 30 &&
      (incoming.auditTrail.length > existing.auditTrail.length ||
        existing.auditTrail.length === 30)
    )
  ) {
    return false;
  }

  const isConcludedDelivery = [
    'entregue',
    'entregue_com_divergencia',
  ].includes(parentDeliveryStatus);

  const isConfirmedIncoming =
    typeof incoming.responsibleName === 'string' &&
    incoming.responsibleName.length >= 2 &&
    typeof incoming.conferredAt === 'string' &&
    incoming.conferredAt.length >= 10 &&
    ((incoming.status === 'conferida' &&
      incoming.hasDivergence === false &&
      incoming.overLimitAuthorized === false) ||
      (incoming.status === 'com_divergencia' &&
        incoming.hasDivergence === true &&
        typeof incoming.divergenceSummary === 'string' &&
        incoming.divergenceSummary.length >= 3) ||
      incoming.status === 'retificada');

  const action1 =
    existing.status === 'em_conferencia' &&
    incoming.status === 'em_conferencia';

  const action2 =
    existing.status === 'em_conferencia' &&
    ['conferida', 'com_divergencia'].includes(incoming.status) &&
    isConfirmedIncoming &&
    isConcludedDelivery;

  const action3 =
    ['conferida', 'com_divergencia', 'retificada'].includes(existing.status) &&
    incoming.status === 'retificada' &&
    isConfirmedIncoming &&
    isConcludedDelivery &&
    incoming.rectificationCount === existing.rectificationCount + 1 &&
    typeof incoming.lastRectifiedBy === 'string' &&
    incoming.lastRectifiedBy.length >= 2 &&
    typeof incoming.lastRectifiedAt === 'string' &&
    incoming.lastRectifiedAt.length >= 10 &&
    typeof incoming.lastRectificationReason === 'string' &&
    incoming.lastRectificationReason.length >= 5;

  return action1 || action2 || action3;
}

function evaluateReturnCreateRuleMirrored(
  incoming: Record<string, any>,
  parentDelivery: Record<string, any>,
  auth: {uid: string; emailVerified: boolean} | null
): boolean {
  if (!auth || !auth.emailVerified) return false;
  if (incoming.ownerId !== auth.uid) return false;
  if (incoming.createdAt !== REQ_TIME || incoming.updatedAt !== REQ_TIME) {
    return false;
  }
  if (
    incoming.status !== 'ativa' ||
    incoming.rectificationCount !== 0 ||
    incoming.lastRectifiedBy !== '' ||
    incoming.lastRectifiedAt !== '' ||
    incoming.lastRectificationReason !== ''
  ) {
    return false;
  }
  if (
    typeof incoming.totalReturnedQty !== 'number' ||
    incoming.totalReturnedQty <= 0 ||
    typeof incoming.itemCount !== 'number' ||
    incoming.itemCount < 1
  ) {
    return false;
  }
  if (
    incoming.reason === 'outro' &&
    (typeof incoming.notes !== 'string' || incoming.notes.length < 5)
  ) {
    return false;
  }
  return (
    parentDelivery.ownerId === auth.uid &&
    parentDelivery.deliveryNoteId === incoming.deliveryNoteId &&
    parentDelivery.orderId === incoming.orderId &&
    parentDelivery.clientId === incoming.clientId
  );
}

function evaluateReturnUpdateRuleMirrored(
  existing: Record<string, any>,
  incoming: Record<string, any>,
  auth: {uid: string; emailVerified: boolean} | null
): boolean {
  if (!auth || !auth.emailVerified) return false;
  if (existing.ownerId !== auth.uid || incoming.ownerId !== auth.uid) {
    return false;
  }
  if (
    incoming.code !== existing.code ||
    incoming.conferenceId !== existing.conferenceId ||
    incoming.deliveryId !== existing.deliveryId ||
    incoming.deliveryCode !== existing.deliveryCode ||
    incoming.deliveryNoteId !== existing.deliveryNoteId ||
    incoming.deliveryNoteCode !== existing.deliveryNoteCode ||
    incoming.orderId !== existing.orderId ||
    incoming.orderCode !== existing.orderCode ||
    incoming.clientId !== existing.clientId ||
    incoming.clientCode !== existing.clientCode ||
    incoming.clientName !== existing.clientName ||
    incoming.route !== existing.route ||
    incoming.createdAt !== existing.createdAt ||
    incoming.isTestData !== existing.isTestData ||
    incoming.updatedAt !== REQ_TIME
  ) {
    return false;
  }
  if (
    typeof incoming.totalReturnedQty !== 'number' ||
    incoming.totalReturnedQty <= 0 ||
    typeof incoming.itemCount !== 'number' ||
    incoming.itemCount < 1
  ) {
    return false;
  }
  if (
    incoming.reason === 'outro' &&
    (typeof incoming.notes !== 'string' || incoming.notes.length < 5)
  ) {
    return false;
  }
  if (
    !Array.isArray(incoming.auditTrail) ||
    incoming.auditTrail.length > 30 ||
    !(
      incoming.auditTrail.length > (existing.auditTrail?.length ?? 0) ||
      existing.auditTrail?.length === 30
    )
  ) {
    return false;
  }
  if ('status' in existing && !['ativa', 'retificada'].includes(existing.status)) {
    return false;
  }
  if (incoming.status !== 'retificada') return false;

  const countOk =
    (!('rectificationCount' in existing) && incoming.rectificationCount === 1) ||
    ('rectificationCount' in existing &&
      typeof existing.rectificationCount === 'number' &&
      incoming.rectificationCount === existing.rectificationCount + 1);
  if (!countOk) return false;

  if (
    typeof incoming.lastRectifiedBy !== 'string' ||
    incoming.lastRectifiedBy.length < 2 ||
    typeof incoming.lastRectifiedAt !== 'string' ||
    incoming.lastRectifiedAt.length < 10 ||
    typeof incoming.lastRectificationReason !== 'string' ||
    incoming.lastRectificationReason.length < 5
  ) {
    return false;
  }

  const allowedKeys = new Set([
    'status',
    'reason',
    'returnedAt',
    'responsibleName',
    'notes',
    'itemCount',
    'totalReturnedQty',
    'productSummary',
    'rectificationCount',
    'lastRectifiedBy',
    'lastRectifiedAt',
    'lastRectificationReason',
    'auditTrail',
    'updatedAt',
  ]);
  const allKeys = new Set([...Object.keys(existing), ...Object.keys(incoming)]);
  for (const key of allKeys) {
    if (JSON.stringify(existing[key]) !== JSON.stringify(incoming[key])) {
      if (!allowedKeys.has(key)) return false;
    }
  }
  return true;
}

function evaluateReturnItemUpdateRuleMirrored(
  existing: Record<string, any>,
  incoming: Record<string, any>,
  parentReturnAfter: Record<string, any>,
  auth: {uid: string; emailVerified: boolean} | null
): boolean {
  if (!auth || !auth.emailVerified) return false;
  if (existing.ownerId !== auth.uid || incoming.ownerId !== auth.uid) {
    return false;
  }
  if (
    incoming.returnId !== existing.returnId ||
    incoming.deliveryId !== existing.deliveryId ||
    incoming.deliveryItemId !== existing.deliveryItemId ||
    incoming.productId !== existing.productId ||
    incoming.dispatchedQty !== existing.dispatchedQty ||
    incoming.createdAt !== existing.createdAt ||
    incoming.isTestData !== existing.isTestData ||
    incoming.updatedAt !== REQ_TIME
  ) {
    return false;
  }
  if (
    parentReturnAfter.ownerId !== auth.uid ||
    parentReturnAfter.deliveryId !== existing.deliveryId ||
    parentReturnAfter.status !== 'retificada'
  ) {
    return false;
  }
  if (
    typeof incoming.rectifiedBy !== 'string' ||
    incoming.rectifiedBy.length < 2 ||
    typeof incoming.rectifiedAt !== 'string' ||
    incoming.rectifiedAt.length < 10 ||
    typeof incoming.rectificationReason !== 'string' ||
    incoming.rectificationReason.length < 5
  ) {
    return false;
  }
  if (
    typeof incoming.returnedQty !== 'number' ||
    incoming.returnedQty < 0 ||
    !(incoming.returnedQty <= incoming.dispatchedQty || incoming.overLimitAuthorized === true)
  ) {
    return false;
  }
  const allowedKeys = new Set([
    'returnedQty',
    'reason',
    'itemNotes',
    'overLimitAuthorized',
    'rectifiedBy',
    'rectifiedAt',
    'rectificationReason',
    'updatedAt',
  ]);
  const allKeys = new Set([...Object.keys(existing), ...Object.keys(incoming)]);
  for (const key of allKeys) {
    if (JSON.stringify(existing[key]) !== JSON.stringify(incoming[key])) {
      if (!allowedKeys.has(key)) return false;
    }
  }
  return true;
}

export function runStage6Suite(): {passed: number; checks: string[]} {
  const checks: string[] = [];

  // 1. Criar rascunho de conferência a partir de distribuição válida (`em_conferencia`)
  {
    const delivery = makeBaseDelivery({status: 'em_distribuicao'});
    const draftInput: ConferenceSaveInput = {
      code: suggestNextConferenceCode([]),
      responsibleName: 'Maria Sousa',
      conferredAt: '2026-11-28T08:00',
      notes: 'Rascunho inicial de conferência',
      overLimitAuthorized: false,
      overLimitJustification: '',
      lines: makeBaseLines(),
    };
    const errs = validateConferenceInput(
      draftInput,
      'draft',
      delivery.status,
      []
    );
    assert.equal(Object.values(errs).find(Boolean), undefined);
    const outcome = evaluateConferenceOutcome(draftInput.lines, false, 'draft');
    assert.equal(outcome.status, 'em_conferencia');
    assert.equal(draftInput.code, 'CONF-2026-001');
    checks.push('1. Criar rascunho de conferência (em_conferencia)');
  }

  // 2. Bloquear confirmação final quando distribuição não está num estado concluído válido
  {
    const nonConcludedStatuses = [
      'preparacao',
      'em_distribuicao',
      'entrega_parcial',
      'distribuicao_interrompida',
    ] as const;

    for (const status of nonConcludedStatuses) {
      const delivery = makeBaseDelivery({status});
      const elig = getConferenceConfirmationEligibility(delivery);
      assert.equal(elig.canConfirmFinal, false);
      assert.ok(elig.blockReason.length > 10);

      const input: ConferenceSaveInput = {
        code: 'CONF-2026-001',
        responsibleName: 'Maria Sousa',
        conferredAt: '2026-11-28T08:00',
        notes: '',
        overLimitAuthorized: false,
        overLimitJustification: '',
        lines: makeBaseLines(),
      };
      const errs = validateConferenceInput(input, 'confirm', status, []);
      assert.ok(errs.deliveryStatus);

      // Rules guard check (Action 2 must fail when delivery is not concluded)
      assert.equal(
        evaluateConferenceUpdateRuleMirrored(
          {
            ownerId: OWNER_UID,
            code: 'CONF-2026-001',
            deliveryId: delivery.id,
            deliveryNoteId: delivery.deliveryNoteId,
            orderId: delivery.orderId,
            clientId: delivery.clientId,
            status: 'em_conferencia',
            rectificationCount: 0,
            auditTrail: ['init'],
            isTestData: false,
            createdAt: EXISTING_TS,
          },
          {
            ownerId: OWNER_UID,
            code: 'CONF-2026-001',
            deliveryId: delivery.id,
            deliveryNoteId: delivery.deliveryNoteId,
            orderId: delivery.orderId,
            clientId: delivery.clientId,
            status: 'conferida',
            responsibleName: 'Maria Sousa',
            conferredAt: '2026-11-28T08:00',
            hasDivergence: false,
            overLimitAuthorized: false,
            divergenceSummary: '',
            rectificationCount: 0,
            auditTrail: ['init', 'confirm'],
            isTestData: false,
            createdAt: EXISTING_TS,
            updatedAt: REQ_TIME,
          },
          status,
          {uid: OWNER_UID, emailVerified: true}
        ),
        false
      );
    }
    checks.push(
      '2. Bloquear confirmação final quando distribuição não está concluída'
    );
  }

  // 3. Permitir confirmação final quando distribuição está entregue ou entregue_com_divergencia
  {
    for (const status of ['entregue', 'entregue_com_divergencia'] as const) {
      const delivery = makeBaseDelivery({status});
      const elig = getConferenceConfirmationEligibility(delivery);
      assert.equal(elig.canConfirmFinal, true);

      const input: ConferenceSaveInput = {
        code: 'CONF-2026-002',
        responsibleName: 'Maria Sousa',
        conferredAt: '2026-11-28T08:30',
        notes: '',
        overLimitAuthorized: false,
        overLimitJustification: '',
        lines: makeBaseLines(),
      };
      const errs = validateConferenceInput(input, 'confirm', status, []);
      assert.equal(Object.values(errs).find(Boolean), undefined);
      const outcome = evaluateConferenceOutcome(
        input.lines,
        false,
        'confirm'
      );
      assert.equal(outcome.status, 'conferida');
    }
    checks.push(
      '3. Permitir confirmação final em entregue e entregue_com_divergencia'
    );
  }

  // 4. Calcular corretamente diferenças e marcar com_divergencia quando há desvios
  {
    const lines = makeBaseLines();
    lines[0].deliveredQty = 72; // dispatched 80, pending 8, diff -8
    lines[1].deliveredQty = 18;
    lines[1].returnedQty = 2; // dispatched 20, delivered 18, returned 2, pending 0, diff -2

    const outcome = evaluateConferenceOutcome(lines, false, 'confirm');
    assert.equal(outcome.status, 'com_divergencia');
    assert.equal(outcome.hasDivergence, true);
    assert.equal(outcome.totalDispatchedQty, 100);
    assert.equal(outcome.totalDeliveredQty, 90);
    assert.equal(outcome.totalReturnedQty, 2);
    assert.equal(outcome.totalPendingQty, 8);
    assert.equal(outcome.totalDifferenceQty, -10);
    assert.ok(outcome.divergenceSummary.includes('Pão de Água'));
    checks.push(
      '4. Calcular diferenças e marcar com_divergencia quando há desvios'
    );
  }

  // 5. Garantir que quantidade pendente não é tratada automaticamente como devolvida
  {
    const calc = computeConferenceLineQuantities(80, 65, 0);
    assert.equal(calc.dispatchedQty, 80);
    assert.equal(calc.deliveredQty, 65);
    assert.equal(calc.returnedQty, 0);
    assert.equal(calc.pendingQty, 15);
    assert.equal(calc.differenceQty, -15);

    // Also verify buildConferenceRowSummaries keeps pending and returned separate
    const delivery = makeBaseDelivery({
      status: 'entregue_com_divergencia',
      totalDispatchedQty: 100,
      totalDeliveredQty: 85,
      totalPendingQty: 15,
    });
    const dItems = makeBaseDeliveryItems(delivery.id);
    dItems[0].deliveredQty = 65;
    dItems[0].pendingQty = 15;
    const rows = buildConferenceRowSummaries([delivery], dItems, [], [], [], []);
    assert.equal(rows[0].totalPendingQty, 15);
    assert.equal(rows[0].totalReturnedQty, 0);
    checks.push(
      '5. Quantidade pendente nunca é tratada automaticamente como devolvida'
    );
  }

  // 6. Registar devolução com motivo válido e campos obrigatórios
  {
    const retInput: ReturnCreateInput = {
      code: suggestNextReturnCode([]),
      conferenceId: '',
      deliveryId: 'dist_stage6_01',
      reason: 'produto_danificado',
      returnedAt: '2026-11-28T09:10',
      responsibleName: 'João Tavares',
      notes: 'Caixa húmida no transporte',
      overLimitAuthorized: false,
      overLimitJustification: '',
      lines: [
        {
          deliveryItemId: 'di_01',
          productId: 'prd_pao',
          internalCode: 'P001',
          primaveraRef: 'PAO.001',
          productName: 'Pão de Água',
          category: 'Pão Tradicional',
          unit: 'Unidade',
          dispatchedQty: 80,
          returnedQty: 5,
          itemNotes: 'Amassado',
          overLimitAuthorized: false,
        },
      ],
    };
    const errs = validateReturnCreateInput(retInput, []);
    assert.equal(Object.values(errs).find(Boolean), undefined);
    assert.equal(retInput.code, 'DEV-2026-001');
    checks.push('6. Registar devolução com motivo válido e campos obrigatórios');
  }

  // 7. Bloquear devolução com motivo outro sem descrição/observações
  {
    const retInvalid: ReturnCreateInput = {
      code: 'DEV-2026-002',
      conferenceId: '',
      deliveryId: 'dist_stage6_01',
      reason: 'outro',
      returnedAt: '2026-11-28T09:10',
      responsibleName: 'João Tavares',
      notes: 'abc',
      overLimitAuthorized: false,
      overLimitJustification: '',
      lines: [
        {
          deliveryItemId: 'di_01',
          productId: 'prd_pao',
          internalCode: 'P001',
          primaveraRef: 'PAO.001',
          productName: 'Pão de Água',
          category: 'Pão Tradicional',
          unit: 'Unidade',
          dispatchedQty: 80,
          returnedQty: 4,
          itemNotes: '',
          overLimitAuthorized: false,
        },
      ],
    };
    const errs = validateReturnCreateInput(retInvalid, []);
    assert.ok(errs.notes);
    checks.push('7. Bloquear devolução motivo outro sem observações');
  }

  // 8. Bloquear valores negativos e decimais inválidos para unidade inteira
  {
    const negLines = makeBaseLines();
    negLines[0].deliveredQty = -1;
    const negErrs = validateConferenceInput(
      {
        code: 'CONF-2026-003',
        responsibleName: 'Maria',
        conferredAt: '2026-11-28T09:00',
        notes: '',
        overLimitAuthorized: false,
        overLimitJustification: '',
        lines: negLines,
      },
      'confirm',
      'entregue',
      []
    );
    assert.ok(negErrs.lines);

    const decLines = makeBaseLines();
    decLines[0].unit = 'Unidade';
    decLines[0].deliveredQty = 10.5;
    const decErrs = validateConferenceInput(
      {
        code: 'CONF-2026-003',
        responsibleName: 'Maria',
        conferredAt: '2026-11-28T09:00',
        notes: '',
        overLimitAuthorized: false,
        overLimitJustification: '',
        lines: decLines,
      },
      'confirm',
      'entregue',
      []
    );
    assert.ok(decErrs.lines);

    // Kg allows decimals (valid)
    const kgLines = makeBaseLines();
    kgLines[1].unit = 'Kg';
    kgLines[1].deliveredQty = 19.5;
    const kgErrs = validateConferenceInput(
      {
        code: 'CONF-2026-003',
        responsibleName: 'Maria',
        conferredAt: '2026-11-28T09:00',
        notes: '',
        overLimitAuthorized: false,
        overLimitJustification: '',
        lines: kgLines,
      },
      'confirm',
      'entregue',
      []
    );
    assert.equal(kgErrs.lines, undefined);

    checks.push(
      '8. Bloquear valores negativos e decimais inválidos para unidade inteira'
    );
  }

  // 9. Bloquear quantidades superiores ao expedido sem autorização explícita e justificação
  {
    const overLines = makeBaseLines();
    overLines[0].deliveredQty = 75;
    overLines[0].returnedQty = 10; // 75 + 10 = 85 > 80 dispatched

    const unauthErrs = validateConferenceInput(
      {
        code: 'CONF-2026-004',
        responsibleName: 'Maria',
        conferredAt: '2026-11-28T09:00',
        notes: '',
        overLimitAuthorized: false,
        overLimitJustification: '',
        lines: overLines,
      },
      'confirm',
      'entregue',
      []
    );
    assert.ok(unauthErrs.overLimitJustification);

    const missingJustErrs = validateConferenceInput(
      {
        code: 'CONF-2026-004',
        responsibleName: 'Maria',
        conferredAt: '2026-11-28T09:00',
        notes: '',
        overLimitAuthorized: true,
        overLimitJustification: 'ok',
        lines: overLines,
      },
      'confirm',
      'entregue',
      []
    );
    assert.ok(missingJustErrs.overLimitJustification);

    const authOkErrs = validateConferenceInput(
      {
        code: 'CONF-2026-004',
        responsibleName: 'Maria',
        conferredAt: '2026-11-28T09:00',
        notes: '',
        overLimitAuthorized: true,
        overLimitJustification: 'Bónus de produção incluído na viatura',
        lines: overLines,
      },
      'confirm',
      'entregue',
      []
    );
    assert.equal(Object.values(authOkErrs).find(Boolean), undefined);
    checks.push(
      '9. Bloquear quantidades acima do expedido sem autorização e justificação'
    );
  }

  // 10. Bloquear edição silenciosa após confirmação da conferência
  {
    assert.equal(isConferenceConfirmed('conferida'), true);
    assert.equal(isConferenceConfirmed('com_divergencia'), true);
    assert.equal(isConferenceConfirmed('retificada'), true);
    assert.equal(isConferenceConfirmed('em_conferencia'), false);

    // Rules disallow silent update on confirmed conference (status stays 'conferida' or no rectification fields)
    const silentUpdateAllowed = evaluateConferenceUpdateRuleMirrored(
      {
        ownerId: OWNER_UID,
        code: 'CONF-2026-001',
        deliveryId: 'dist_stage6_01',
        deliveryNoteId: 'gr_010',
        orderId: 'ord_010',
        clientId: 'cli_010',
        status: 'conferida',
        responsibleName: 'Maria Sousa',
        conferredAt: '2026-11-28T08:30',
        rectificationCount: 0,
        auditTrail: ['init', 'confirm'],
        isTestData: false,
        createdAt: EXISTING_TS,
      },
      {
        ownerId: OWNER_UID,
        code: 'CONF-2026-001',
        deliveryId: 'dist_stage6_01',
        deliveryNoteId: 'gr_010',
        orderId: 'ord_010',
        clientId: 'cli_010',
        status: 'conferida',
        responsibleName: 'Maria Sousa',
        conferredAt: '2026-11-28T08:30',
        hasDivergence: false,
        overLimitAuthorized: false,
        divergenceSummary: '',
        notes: 'Edição silenciosa',
        rectificationCount: 0,
        auditTrail: ['init', 'confirm', 'silent'],
        isTestData: false,
        createdAt: EXISTING_TS,
        updatedAt: REQ_TIME,
      },
      'entregue',
      {uid: OWNER_UID, emailVerified: true}
    );
    assert.equal(silentUpdateAllowed, false);

    // Also block cross-tenant update
    const crossTenantAllowed = evaluateConferenceUpdateRuleMirrored(
      {
        ownerId: OWNER_UID,
        code: 'CONF-2026-001',
        deliveryId: 'dist_stage6_01',
        deliveryNoteId: 'gr_010',
        orderId: 'ord_010',
        clientId: 'cli_010',
        status: 'em_conferencia',
        rectificationCount: 0,
        auditTrail: ['init'],
        isTestData: false,
        createdAt: EXISTING_TS,
      },
      {
        ownerId: OWNER_UID,
        code: 'CONF-2026-001',
        deliveryId: 'dist_stage6_01',
        deliveryNoteId: 'gr_010',
        orderId: 'ord_010',
        clientId: 'cli_010',
        status: 'em_conferencia',
        rectificationCount: 0,
        auditTrail: ['init', 'hack'],
        isTestData: false,
        createdAt: EXISTING_TS,
        updatedAt: REQ_TIME,
      },
      'entregue',
      {uid: OTHER_UID, emailVerified: true}
    );
    assert.equal(crossTenantAllowed, false);

    checks.push('10. Bloquear edição silenciosa após confirmação da conferência');
  }

  // 11. Permitir retificação com motivo obrigatório e registo no histórico
  {
    const rectifyLines = makeBaseLines();
    rectifyLines[0].deliveredQty = 76;
    rectifyLines[0].returnedQty = 4;
    const rectifyInput: ConferenceRectifyInput = {
      code: 'CONF-2026-001',
      responsibleName: 'Maria Sousa',
      conferredAt: '2026-11-28T08:30',
      notes: 'Ajustado após conferência física',
      overLimitAuthorized: false,
      overLimitJustification: '',
      rectifiedBy: 'Supervisor Carlos',
      rectificationReason: 'Contagem de retorno confirmou 4 unidades devolvidas',
      lines: rectifyLines,
    };
    const errs = validateConferenceRectifyInput(
      rectifyInput,
      'entregue',
      [{id: 'conf_01', code: 'CONF-2026-001'}],
      'conf_01'
    );
    assert.equal(Object.values(errs).find(Boolean), undefined);
    const outcome = evaluateConferenceOutcome(rectifyLines, false, 'rectify');
    assert.equal(outcome.status, 'retificada');

    const ruleAllowed = evaluateConferenceUpdateRuleMirrored(
      {
        ownerId: OWNER_UID,
        code: 'CONF-2026-001',
        deliveryId: 'dist_stage6_01',
        deliveryNoteId: 'gr_010',
        orderId: 'ord_010',
        clientId: 'cli_010',
        status: 'conferida',
        responsibleName: 'Maria Sousa',
        conferredAt: '2026-11-28T08:30',
        rectificationCount: 0,
        auditTrail: ['init', 'confirm'],
        isTestData: false,
        createdAt: EXISTING_TS,
      },
      {
        ownerId: OWNER_UID,
        code: 'CONF-2026-001',
        deliveryId: 'dist_stage6_01',
        deliveryNoteId: 'gr_010',
        orderId: 'ord_010',
        clientId: 'cli_010',
        status: 'retificada',
        responsibleName: 'Maria Sousa',
        conferredAt: '2026-11-28T08:30',
        hasDivergence: outcome.hasDivergence,
        divergenceSummary: outcome.divergenceSummary,
        overLimitAuthorized: false,
        rectificationCount: 1,
        lastRectifiedBy: 'Supervisor Carlos',
        lastRectifiedAt: '2026-11-28T10:00:00Z',
        lastRectificationReason:
          'Contagem de retorno confirmou 4 unidades devolvidas',
        auditTrail: [
          'init',
          'confirm',
          'Retificação #1 por Supervisor Carlos',
        ],
        isTestData: false,
        createdAt: EXISTING_TS,
        updatedAt: REQ_TIME,
      },
      'entregue',
      {uid: OWNER_UID, emailVerified: true}
    );
    assert.equal(ruleAllowed, true);
    checks.push(
      '11. Permitir retificação auditada com motivo obrigatório e histórico'
    );
  }

  // 12. Confirmar que os 4 KPIs do Dashboard são calculados corretamente a partir dos dados reais
  {
    const deliveries: DeliveryRecord[] = [
      makeBaseDelivery({id: 'd1', status: 'entregue'}),
      makeBaseDelivery({id: 'd2', status: 'entregue_com_divergencia'}),
      makeBaseDelivery({id: 'd3', status: 'em_distribuicao'}),
      makeBaseDelivery({id: 'd4', status: 'entregue'}),
      makeBaseDelivery({id: 'd5', status: 'distribuicao_interrompida'}),
    ];
    const conferences: DeliveryConferenceRecord[] = [
      {
        id: 'c1',
        ownerId: OWNER_UID,
        code: 'CONF-2026-001',
        deliveryId: 'd1',
        deliveryCode: 'D1',
        deliveryNoteId: 'g1',
        deliveryNoteCode: 'GR1',
        orderId: 'o1',
        orderCode: 'E1',
        clientId: 'cl1',
        clientCode: 'C1',
        clientName: 'Cliente 1',
        route: 'R1',
        orderDate: '2026-11-28',
        shift: 'manha',
        distributorName: 'Carlos',
        deliveryStatusSnapshot: 'entregue',
        status: 'conferida',
        responsibleName: 'Maria',
        conferredAt: '2026-11-28T09:00',
        notes: '',
        hasDivergence: false,
        divergenceSummary: '',
        overLimitAuthorized: false,
        overLimitJustification: '',
        itemCount: 1,
        totalDispatchedQty: 10,
        totalDeliveredQty: 10,
        totalReturnedQty: 0,
        totalPendingQty: 0,
        totalDifferenceQty: 0,
        rectificationCount: 0,
        lastRectifiedBy: '',
        lastRectifiedAt: '',
        lastRectificationReason: '',
        auditTrail: ['confirmada'],
        isTestData: false,
      },
      {
        id: 'c2',
        ownerId: OWNER_UID,
        code: 'CONF-2026-002',
        deliveryId: 'd2',
        deliveryCode: 'D2',
        deliveryNoteId: 'g2',
        deliveryNoteCode: 'GR2',
        orderId: 'o2',
        orderCode: 'E2',
        clientId: 'cl2',
        clientCode: 'C2',
        clientName: 'Cliente 2',
        route: 'R1',
        orderDate: '2026-11-28',
        shift: 'manha',
        distributorName: 'Carlos',
        deliveryStatusSnapshot: 'entregue_com_divergencia',
        status: 'com_divergencia',
        responsibleName: 'Maria',
        conferredAt: '2026-11-28T09:15',
        notes: '',
        hasDivergence: true,
        divergenceSummary: 'Falta 2 un.',
        overLimitAuthorized: false,
        overLimitJustification: '',
        itemCount: 1,
        totalDispatchedQty: 10,
        totalDeliveredQty: 8,
        totalReturnedQty: 2,
        totalPendingQty: 0,
        totalDifferenceQty: -2,
        rectificationCount: 0,
        lastRectifiedBy: '',
        lastRectifiedAt: '',
        lastRectificationReason: '',
        auditTrail: ['divergencia'],
        isTestData: false,
      },
      {
        id: 'c3',
        ownerId: OWNER_UID,
        code: 'CONF-2026-003',
        deliveryId: 'd3',
        deliveryCode: 'D3',
        deliveryNoteId: 'g3',
        deliveryNoteCode: 'GR3',
        orderId: 'o3',
        orderCode: 'E3',
        clientId: 'cl3',
        clientCode: 'C3',
        clientName: 'Cliente 3',
        route: 'R1',
        orderDate: '2026-11-28',
        shift: 'manha',
        distributorName: 'Carlos',
        deliveryStatusSnapshot: 'em_distribuicao',
        status: 'em_conferencia',
        responsibleName: 'Maria',
        conferredAt: '2026-11-28T09:30',
        notes: '',
        hasDivergence: false,
        divergenceSummary: '',
        overLimitAuthorized: false,
        overLimitJustification: '',
        itemCount: 1,
        totalDispatchedQty: 10,
        totalDeliveredQty: 10,
        totalReturnedQty: 0,
        totalPendingQty: 0,
        totalDifferenceQty: 0,
        rectificationCount: 0,
        lastRectifiedBy: '',
        lastRectifiedAt: '',
        lastRectificationReason: '',
        auditTrail: ['rascunho'],
        isTestData: false,
      },
    ];
    const returns: ReturnRecord[] = [
      {
        id: 'r1',
        ownerId: OWNER_UID,
        code: 'DEV-2026-001',
        conferenceId: 'c2',
        deliveryId: 'd2',
        deliveryCode: 'D2',
        deliveryNoteId: 'g2',
        deliveryNoteCode: 'GR2',
        orderId: 'o2',
        orderCode: 'E2',
        clientId: 'cl2',
        clientCode: 'C2',
        clientName: 'Cliente 2',
        route: 'R1',
        reason: 'cliente_recusou',
        returnedAt: '2026-11-28T09:15',
        responsibleName: 'Carlos',
        notes: '',
        status: 'ativa',
        itemCount: 1,
        totalReturnedQty: 2,
        productSummary: 'Pão (2 Unidade)',
        rectificationCount: 0,
        lastRectifiedBy: '',
        lastRectifiedAt: '',
        lastRectificationReason: '',
        auditTrail: ['devolucao'],
        isTestData: false,
      },
      {
        id: 'r2',
        ownerId: OWNER_UID,
        code: 'DEV-2026-002',
        conferenceId: '',
        deliveryId: 'd4',
        deliveryCode: 'D4',
        deliveryNoteId: 'g4',
        deliveryNoteCode: 'GR4',
        orderId: 'o4',
        orderCode: 'E4',
        clientId: 'cl4',
        clientCode: 'C4',
        clientName: 'Cliente 4',
        route: 'R1',
        status: 'retificada',
        reason: 'produto_danificado',
        returnedAt: '2026-11-28T10:00',
        responsibleName: 'Carlos',
        notes: '',
        itemCount: 1,
        totalReturnedQty: 3.5,
        productSummary: 'Bolo (3,5 Kg)',
        rectificationCount: 1,
        lastRectifiedBy: 'Supervisor',
        lastRectifiedAt: '2026-11-28T11:00:00Z',
        lastRectificationReason: 'Ajuste de contagem',
        auditTrail: ['devolucao', 'retificacao'],
        isTestData: false,
      },
    ];

    const kpis = computeDashboardConferenceMetrics(
      deliveries,
      conferences,
      returns
    );
    // d3 (em_conferencia) and d4 (no conference) are pending; d5 is interrupted
    assert.equal(kpis.pendingConferencesCount, 2);
    // c1 (conferida) and c2 (com_divergencia) are completed
    assert.equal(kpis.completedConferencesCount, 2);
    // c2 is divergent
    assert.equal(kpis.divergentConferencesCount, 1);
    // 2 + 3.5 = 5.5
    assert.equal(kpis.totalReturnedProductsQty, 5.5);
    checks.push('12. Cálculo correto dos 4 KPIs do Dashboard Stage 6');
  }

  // 13. Garantir integridade das regras Stage 5 e endurecimento auditado Stage 6.1 em returns/return_items
  {
    const rulesText = readFileSync('./firestore.rules', 'utf8');
    assert.ok(rulesText.includes('function isValidDelivery(data)'));
    assert.ok(rulesText.includes('function isValidDeliveryConclusion(data)'));
    assert.ok(rulesText.includes('match /deliveries/{deliveryId}'));
    assert.ok(rulesText.includes('match /delivery_items/{itemId}'));
    assert.ok(!rulesText.includes('allow write: if true'));
    assert.ok(!rulesText.includes('allow read: if true'));
    assert.ok(rulesText.includes('match /delivery_conferences/{conferenceId}'));
    assert.ok(rulesText.includes('match /returns/{returnId}'));
    assert.ok(rulesText.includes('match /return_items/{itemId}'));
    assert.ok(rulesText.includes("incoming().status == 'retificada'"));
    assert.ok(rulesText.includes('incoming().lastRectificationReason.size() >= 5'));
    checks.push(
      '13. Integridade do Stage 5 e regras auditadas Stage 6.1 em returns/return_items'
    );
  }

  // 14. Stage 6.1: Validar inputs e bloqueios de retificação de devoluções (motivo, responsável, sem anulação, decimais)
  {
    assert.equal(RETURN_STATUS_LABELS.ativa, 'Ativa');
    assert.equal(RETURN_STATUS_LABELS.retificada, 'Retificada');

    const baseRectify: ReturnRectifyInput = {
      reason: 'produto_danificado',
      returnedAt: '2026-11-28T09:30',
      responsibleName: 'João Tavares',
      notes: 'Ajuste após recontagem na receção',
      overLimitAuthorized: false,
      overLimitJustification: '',
      rectifiedBy: 'Supervisor Ana',
      rectificationReason: 'Recontagem física detetou 3 unidades amassadas',
      lines: [
        {
          returnItemId: 'ri_01',
          deliveryItemId: 'di_01',
          productId: 'prd_pao',
          internalCode: 'P001',
          primaveraRef: 'PAO.001',
          productName: 'Pão de Água',
          category: 'Pão Tradicional',
          unit: 'Unidade',
          dispatchedQty: 80,
          returnedQty: 3,
          itemNotes: '3 unidades amassadas',
          overLimitAuthorized: false,
        },
        {
          deliveryItemId: 'di_02',
          productId: 'prd_bolo',
          internalCode: 'B002',
          primaveraRef: 'BOL.002',
          productName: 'Bolo Rei Tradicional',
          category: 'Bolos & Encomendas',
          unit: 'Kg',
          dispatchedQty: 20,
          returnedQty: 1.5,
          itemNotes: '',
          overLimitAuthorized: false,
        },
      ],
    };

    const okErrs = validateReturnRectifyInput(sanitizeReturnRectifyInput(baseRectify));
    assert.equal(Object.values(okErrs).find(Boolean), undefined);

    // Missing rectifiedBy
    const noAuthor = validateReturnRectifyInput({...baseRectify, rectifiedBy: 'A'});
    assert.ok(noAuthor.rectifiedBy);

    // Missing or short rectificationReason
    const shortReason = validateReturnRectifyInput({
      ...baseRectify,
      rectificationReason: 'erro',
    });
    assert.ok(shortReason.rectificationReason);

    // Reason 'outro' requires notes >= 5
    const outroNoNotes = validateReturnRectifyInput({
      ...baseRectify,
      reason: 'outro',
      notes: 'abc',
    });
    assert.ok(outroNoNotes.notes);

    // Prevent annulment (all quantities zeroed)
    const zeroAll = validateReturnRectifyInput({
      ...baseRectify,
      lines: baseRectify.lines.map((l) => ({...l, returnedQty: 0})),
    });
    assert.ok(zeroAll.lines);

    // Reject negative qty and decimal qty for integer unit ('Unidade')
    const negQty = validateReturnRectifyInput({
      ...baseRectify,
      lines: [{...baseRectify.lines[0], returnedQty: -2}],
    });
    assert.ok(negQty.lines);

    const decIntQty = validateReturnRectifyInput({
      ...baseRectify,
      lines: [{...baseRectify.lines[0], unit: 'Unidade', returnedQty: 2.5}],
    });
    assert.ok(decIntQty.lines);

    // Reject over-limit without justification
    const overLimitNoAuth = validateReturnRectifyInput({
      ...baseRectify,
      overLimitAuthorized: false,
      overLimitJustification: '',
      lines: [{...baseRectify.lines[0], returnedQty: 90}],
    });
    assert.ok(overLimitNoAuth.overLimitJustification);

    checks.push(
      '14. Validação Stage 6.1 de retificação de devoluções (motivo, responsável, sem anulação, decimais/negativos)'
    );
  }

  // 15. Stage 6.1: Regras de criação, retificação (nova e legada), bloqueio de edição silenciosa e imutabilidade em returns e return_items
  {
    const authOk = {uid: OWNER_UID, emailVerified: true};
    const parentDelivery = {
      ownerId: OWNER_UID,
      deliveryNoteId: 'gr_010',
      orderId: 'ord_010',
      clientId: 'cli_010',
    };

    const newReturnDoc: Record<string, any> = {
      ownerId: OWNER_UID,
      code: 'DEV-2026-010',
      conferenceId: '',
      deliveryId: 'dist_stage6_01',
      deliveryCode: 'DIST-2026-010',
      deliveryNoteId: 'gr_010',
      deliveryNoteCode: 'GR-2026-010',
      orderId: 'ord_010',
      orderCode: 'ENC-2026-010',
      clientId: 'cli_010',
      clientCode: 'CLI-010',
      clientName: 'Hotel Praia Mar',
      route: 'Rota Praia Sul',
      status: 'ativa',
      reason: 'cliente_recusou',
      returnedAt: '2026-11-28T09:15',
      responsibleName: 'Carlos Mendes',
      notes: '',
      itemCount: 1,
      totalReturnedQty: 5,
      productSummary: 'Pão de Água (5 Unidade)',
      rectificationCount: 0,
      lastRectifiedBy: '',
      lastRectifiedAt: '',
      lastRectificationReason: '',
      auditTrail: ['2026-11-28T09:15:00Z · Devolução DEV-2026-010 registada'],
      isTestData: false,
      createdAt: REQ_TIME,
      updatedAt: REQ_TIME,
    };

    assert.equal(
      evaluateReturnCreateRuleMirrored(newReturnDoc, parentDelivery, authOk),
      true
    );

    const existingNewReturn: Record<string, any> = {
      ...newReturnDoc,
      createdAt: EXISTING_TS,
      updatedAt: EXISTING_TS,
    };

    const validRectifyIncoming: Record<string, any> = {
      ...existingNewReturn,
      status: 'retificada',
      reason: 'produto_danificado',
      returnedAt: '2026-11-28T09:30',
      responsibleName: 'João Tavares',
      notes: 'Ajustado após conferência',
      itemCount: 1,
      totalReturnedQty: 3,
      productSummary: 'Pão de Água (3 Unidade)',
      rectificationCount: 1,
      lastRectifiedBy: 'Supervisor Ana',
      lastRectifiedAt: '2026-11-28T10:00:00Z',
      lastRectificationReason: 'Recontagem física na padaria',
      auditTrail: [
        ...existingNewReturn.auditTrail,
        '2026-11-28T10:00:00Z · Retificação #1 por Supervisor Ana',
      ],
      updatedAt: REQ_TIME,
    };

    // Valid rectification on new doc
    assert.equal(
      evaluateReturnUpdateRuleMirrored(
        existingNewReturn,
        validRectifyIncoming,
        authOk
      ),
      true
    );

    // Valid rectification on LEGACY doc (lacking status, rectificationCount, lastRectified*)
    const legacyReturnDoc: Record<string, any> = {...existingNewReturn};
    delete legacyReturnDoc.status;
    delete legacyReturnDoc.rectificationCount;
    delete legacyReturnDoc.lastRectifiedBy;
    delete legacyReturnDoc.lastRectifiedAt;
    delete legacyReturnDoc.lastRectificationReason;

    assert.equal(
      evaluateReturnUpdateRuleMirrored(
        legacyReturnDoc,
        validRectifyIncoming,
        authOk
      ),
      true
    );

    // Subsequent rectification (#2)
    assert.equal(
      evaluateReturnUpdateRuleMirrored(
        {...validRectifyIncoming, createdAt: EXISTING_TS, updatedAt: EXISTING_TS},
        {
          ...validRectifyIncoming,
          totalReturnedQty: 4,
          rectificationCount: 2,
          auditTrail: [...validRectifyIncoming.auditTrail, 'Retificação #2'],
          updatedAt: REQ_TIME,
        },
        authOk
      ),
      true
    );

    // Reject silent edit (no status='retificada', no rectificationCount increment, no reason)
    assert.equal(
      evaluateReturnUpdateRuleMirrored(
        existingNewReturn,
        {
          ...existingNewReturn,
          notes: 'Edição silenciosa',
          auditTrail: [...existingNewReturn.auditTrail, 'silent'],
          updatedAt: REQ_TIME,
        },
        authOk
      ),
      false
    );

    // Reject mutating immutable fields (code, deliveryId, ownerId, createdAt)
    assert.equal(
      evaluateReturnUpdateRuleMirrored(
        existingNewReturn,
        {...validRectifyIncoming, code: 'DEV-FORGED-999'},
        authOk
      ),
      false
    );
    assert.equal(
      evaluateReturnUpdateRuleMirrored(
        existingNewReturn,
        {...validRectifyIncoming, deliveryId: 'dist_other'},
        authOk
      ),
      false
    );
    assert.equal(
      evaluateReturnUpdateRuleMirrored(
        existingNewReturn,
        {...validRectifyIncoming, createdAt: REQ_TIME},
        authOk
      ),
      false
    );

    // Reject zeroing totalReturnedQty (annulment attempt)
    assert.equal(
      evaluateReturnUpdateRuleMirrored(
        existingNewReturn,
        {...validRectifyIncoming, totalReturnedQty: 0, itemCount: 0},
        authOk
      ),
      false
    );

    // Reject cross-tenant, unverified, or unauthenticated updates
    assert.equal(
      evaluateReturnUpdateRuleMirrored(
        existingNewReturn,
        validRectifyIncoming,
        {uid: OTHER_UID, emailVerified: true}
      ),
      false
    );
    assert.equal(
      evaluateReturnUpdateRuleMirrored(
        existingNewReturn,
        validRectifyIncoming,
        {uid: OWNER_UID, emailVerified: false}
      ),
      false
    );
    assert.equal(
      evaluateReturnUpdateRuleMirrored(
        existingNewReturn,
        validRectifyIncoming,
        null
      ),
      false
    );

    // Validate return_items audited rectification rule (legacy item + new item)
    const legacyReturnItem: Record<string, any> = {
      ownerId: OWNER_UID,
      returnId: 'ret_010',
      deliveryId: 'dist_stage6_01',
      deliveryItemId: 'di_01',
      productId: 'prd_pao',
      internalCode: 'P001',
      primaveraRef: 'PAO.001',
      productName: 'Pão de Água',
      category: 'Pão Tradicional',
      unit: 'Unidade',
      dispatchedQty: 80,
      returnedQty: 5,
      reason: 'cliente_recusou',
      itemNotes: '',
      overLimitAuthorized: false,
      isTestData: false,
      createdAt: EXISTING_TS,
      updatedAt: EXISTING_TS,
    };

    const rectifiedReturnItem: Record<string, any> = {
      ...legacyReturnItem,
      returnedQty: 3,
      reason: 'produto_danificado',
      itemNotes: '3 unidades amassadas',
      rectifiedBy: 'Supervisor Ana',
      rectifiedAt: '2026-11-28T10:00:00Z',
      rectificationReason: 'Recontagem física na padaria',
      updatedAt: REQ_TIME,
    };

    assert.equal(
      evaluateReturnItemUpdateRuleMirrored(
        legacyReturnItem,
        rectifiedReturnItem,
        validRectifyIncoming,
        authOk
      ),
      true
    );

    // Reject return_item update if parent return is NOT 'retificada'
    assert.equal(
      evaluateReturnItemUpdateRuleMirrored(
        legacyReturnItem,
        rectifiedReturnItem,
        existingNewReturn,
        authOk
      ),
      false
    );

    // Reject return_item update if dispatchedQty is mutated
    assert.equal(
      evaluateReturnItemUpdateRuleMirrored(
        legacyReturnItem,
        {...rectifiedReturnItem, dispatchedQty: 999},
        validRectifyIncoming,
        authOk
      ),
      false
    );

    // Verify Dashboard KPI recalculates when return totalReturnedQty changes via rectification
    const updatedKpis = computeDashboardConferenceMetrics(
      [makeBaseDelivery({id: 'd1', status: 'entregue'})],
      [],
      [
        {
          id: 'ret_010',
          ownerId: OWNER_UID,
          code: 'DEV-2026-010',
          conferenceId: '',
          deliveryId: 'd1',
          deliveryCode: 'D1',
          deliveryNoteId: 'g1',
          deliveryNoteCode: 'GR1',
          orderId: 'o1',
          orderCode: 'E1',
          clientId: 'cl1',
          clientCode: 'C1',
          clientName: 'Hotel Praia Mar',
          route: 'Rota Praia Sul',
          status: 'retificada',
          reason: 'produto_danificado',
          returnedAt: '2026-11-28T09:30',
          responsibleName: 'João Tavares',
          notes: 'Ajustado',
          itemCount: 1,
          totalReturnedQty: 3,
          productSummary: 'Pão de Água (3 Unidade)',
          rectificationCount: 1,
          lastRectifiedBy: 'Supervisor Ana',
          lastRectifiedAt: '2026-11-28T10:00:00Z',
          lastRectificationReason: 'Recontagem física na padaria',
          auditTrail: ['criada', 'retificada'],
          isTestData: false,
        },
      ]
    );
    assert.equal(updatedKpis.totalReturnedProductsQty, 3);

    checks.push(
      '15. Regras Stage 6.1 (criação, retificação nova/legada, bloqueio silencioso, imutabilidade, return_items e KPI Dashboard)'
    );
  }

  return {passed: checks.length, checks};
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv.some((arg) => arg.endsWith('stage6.conferences.test.ts'));

if (isDirectExecution) {
  const result = runStage6Suite();
  console.log(
    `STAGE6_TESTS_PASSED (${result.passed}/${result.checks.length}):\n- ${result.checks.join('\n- ')}`
  );
}
