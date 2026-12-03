/**
 * Phase 0 Adversarial Security Rule Specification ("Dirty Dozen" Payloads)
 * Verifies invariants against firestore.rules when executed with Firebase Emulator.
 */
export interface AdversarialPayloadTest {
  id: string;
  pillar: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: {uid: string; emailVerified: boolean} | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: AdversarialPayloadTest[] = [
  {
    id: 'DD-01',
    pillar: 'Master Gate / Auth',
    path: 'clients/cli_test_01',
    operation: 'create',
    auth: null,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    pillar: 'Verified Email Gate',
    path: 'clients/cli_test_01',
    operation: 'create',
    auth: {uid: 'user-1', emailVerified: false},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    pillar: 'Identity Spoofing',
    path: 'clients/cli_test_01',
    operation: 'create',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {ownerId: 'user-2', code: 'CLI-001', name: 'Padaria Spoof'},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    pillar: 'Shadow Field Injection',
    path: 'products/prd_test_01',
    operation: 'create',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {ownerId: 'user-1', internalCode: 'P-01', isAdmin: true},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    pillar: 'PII Cross-Tenant Read',
    path: 'clients/cli_owned_by_user_2',
    operation: 'get',
    auth: {uid: 'user-1', emailVerified: true},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    pillar: 'ID Poisoning',
    path: 'clients/bad$id..slash',
    operation: 'create',
    auth: {uid: 'user-1', emailVerified: true},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    pillar: 'Volumetric Exhaustion',
    path: 'clients/cli_test_01',
    operation: 'create',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {ownerId: 'user-1', notes: 'A'.repeat(501)},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    pillar: 'Value / Enum Poisoning',
    path: 'products/prd_test_01',
    operation: 'create',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {ownerId: 'user-1', category: 'Invalid', unitPrice: -10},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    pillar: 'Temporal Forgery',
    path: 'products/prd_test_01',
    operation: 'create',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {ownerId: 'user-1', createdAt: '2020-01-01T00:00:00Z'},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    pillar: 'Immutable Field Mutation',
    path: 'clients/cli_test_01',
    operation: 'update',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {ownerId: 'user-2'},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    pillar: 'Orphaned OrderItem Reference',
    path: 'order_items/oi_orphan',
    operation: 'create',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {ownerId: 'user-1', orderId: 'non_existent_order', productId: 'non_existent_product'},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    pillar: 'Terminal State Lock',
    path: 'orders/ord_entregue',
    operation: 'update',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {status: 'pendente'},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-13',
    pillar: 'Delivery Unauthenticated Read/Write',
    path: 'deliveries/dist_unauth',
    operation: 'create',
    auth: null,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-14',
    pillar: 'Delivery Blocked on Annulled/Rectified Note',
    path: 'deliveries/dist_annulled_note',
    operation: 'create',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {ownerId: 'user-1', deliveryNoteId: 'gr_anulada_01'},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-15',
    pillar: 'Delivery Negative or Unauth Over-Limit Qty',
    path: 'delivery_items/di_bad_qty',
    operation: 'update',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {deliveredQty: -2, overLimitAuthorized: false},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-16',
    pillar: 'Delivery Missing Divergence Reason on Shortfall',
    path: 'delivery_items/di_missing_reason',
    operation: 'update',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {
      dispatchedQty: 10,
      deliveredQty: 6,
      pendingQty: 4,
      isRecorded: true,
      divergenceReason: '',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-17',
    pillar: 'Concluded Delivery Silent Edit Block',
    path: 'deliveries/dist_entregue_01',
    operation: 'update',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {notes: 'Edição silenciosa sem motivo'},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-18',
    pillar: 'Delivery Cross-Tenant Note Reference',
    path: 'deliveries/dist_cross_tenant_note',
    operation: 'create',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {ownerId: 'user-1', deliveryNoteId: 'gr_owned_by_user_2'},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-19',
    pillar: 'Delivery Forged Order/Client Mismatch vs Note',
    path: 'deliveries/dist_mismatched_order',
    operation: 'create',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {
      ownerId: 'user-1',
      deliveryNoteId: 'gr_emitida_user_1',
      orderId: 'ord_other_order',
      clientId: 'cli_other_client',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-20',
    pillar: 'Delivery Conclusion Over-Limit Without Authorization',
    path: 'deliveries/dist_active_01',
    operation: 'update',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {
      status: 'entregue_com_divergencia',
      totalDispatchedQty: 10,
      totalDeliveredQty: 15,
      totalPendingQty: 0,
      overLimitAuthorized: false,
      overLimitJustification: '',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-21',
    pillar: 'Delivery Conclusion Claiming Entregue With Pending Qty',
    path: 'deliveries/dist_active_01',
    operation: 'update',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {
      status: 'entregue',
      hasDivergence: false,
      totalDispatchedQty: 10,
      totalDeliveredQty: 6,
      totalPendingQty: 4,
      receivedBy: 'Ana Silva',
      deliveredAt: '2026-11-25T10:30',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-22',
    pillar: 'Delivery Conclusion Missing ReceivedBy',
    path: 'deliveries/dist_active_01',
    operation: 'update',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {
      status: 'entregue',
      hasDivergence: false,
      totalDispatchedQty: 10,
      totalDeliveredQty: 10,
      totalPendingQty: 0,
      receivedBy: '',
      deliveredAt: '2026-11-25T10:30',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-23',
    pillar: 'Delivery Conclusion From Invalid Preparacao Status',
    path: 'deliveries/dist_preparacao_01',
    operation: 'update',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {
      status: 'entregue',
      hasDivergence: false,
      totalDispatchedQty: 10,
      totalDeliveredQty: 10,
      totalPendingQty: 0,
      receivedBy: 'Ana Silva',
      deliveredAt: '2026-11-25T10:30',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-24',
    pillar: 'Delivery Conclusion Cross-Tenant Unauthorized Update',
    path: 'deliveries/dist_owned_by_user_2',
    operation: 'update',
    auth: {uid: 'user-1', emailVerified: true},
    payload: {
      status: 'entregue',
      receivedBy: 'Atacante',
      deliveredAt: '2026-11-25T10:30',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
];

import assert from 'node:assert/strict';
import {
  validateDeliveryOutcomeInput,
  validateDeliveryCorrectionInput,
} from './src/utils/validation';
import {
  evaluateDeliveryOutcome,
  computePendingQty,
} from './src/utils/delivery';
import {ORDER_STATUS_TRANSITIONS} from './src/types/bakery';

const REQ_TIME = '__SERVER_TIMESTAMP__';
const EXISTING_TS = '__EXISTING_TIMESTAMP__';
const OWNER_UID = 'rmZGnhgbPecr9Ru8f6bYt2EDTLX2';
const OTHER_UID = 'user_other_999';

function isTimestampSentinel(val: unknown): boolean {
  return val === REQ_TIME || val === EXISTING_TS;
}

function isValidIdRule(id: unknown): id is string {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= 128 &&
    /^[a-zA-Z0-9_\-]+$/.test(id)
  );
}

const DELIVERY_KEYS = [
  'ownerId', 'code', 'deliveryNoteId', 'deliveryNoteCode', 'orderId', 'orderCode',
  'clientId', 'clientCode', 'clientName', 'clientContact', 'clientAddress', 'clientZone',
  'route', 'orderDate', 'shift', 'distributorId', 'distributorName', 'status',
  'departedAt', 'deliveredAt', 'receivedBy', 'notes', 'hasDivergence', 'divergenceSummary',
  'overLimitAuthorized', 'overLimitJustification', 'interruptionReason',
  'itemCount', 'totalDispatchedQty', 'totalDeliveredQty', 'totalPendingQty',
  'correctionCount', 'lastCorrectedBy', 'lastCorrectedAt', 'lastCorrectionReason',
  'auditTrail', 'isTestData', 'createdAt', 'updatedAt',
];

const DELIVERY_ITEM_KEYS = [
  'ownerId', 'deliveryId', 'deliveryNoteId', 'deliveryNoteItemId',
  'orderId', 'productId', 'internalCode', 'primaveraRef', 'productName',
  'category', 'unit', 'dispatchedQty', 'deliveredQty', 'pendingQty',
  'isRecorded', 'divergenceReason', 'divergenceNotes', 'overLimitAuthorized',
  'correctedBy', 'correctedAt', 'correctionReason', 'isTestData',
  'createdAt', 'updatedAt',
];

function hasExactKeys(obj: Record<string, unknown>, expected: string[]): boolean {
  const keys = Object.keys(obj);
  return expected.every((k) => k in obj) && keys.every((k) => expected.includes(k));
}

function diffAffectedKeys(
  existing: Record<string, unknown>,
  incoming: Record<string, unknown>
): string[] {
  const keys = new Set([...Object.keys(existing), ...Object.keys(incoming)]);
  const changed: string[] = [];
  for (const k of keys) {
    if (JSON.stringify(existing[k]) !== JSON.stringify(incoming[k])) {
      changed.push(k);
    }
  }
  return changed;
}

function simulateMergeUpdate(
  existing: Record<string, any>,
  patch: Record<string, any>
): Record<string, any> {
  return {...existing, ...patch};
}

function isValidDeliveryRule(data: Record<string, any>, authUid: string): boolean {
  return (
    hasExactKeys(data, DELIVERY_KEYS) &&
    isValidIdRule(data.ownerId) &&
    data.ownerId === authUid &&
    typeof data.code === 'string' &&
    data.code.length >= 2 &&
    data.code.length <= 32 &&
    /^[A-Z0-9\-_]+$/.test(data.code) &&
    isValidIdRule(data.deliveryNoteId) &&
    typeof data.deliveryNoteCode === 'string' &&
    data.deliveryNoteCode.length >= 2 &&
    data.deliveryNoteCode.length <= 32 &&
    isValidIdRule(data.orderId) &&
    typeof data.orderCode === 'string' &&
    data.orderCode.length >= 2 &&
    data.orderCode.length <= 32 &&
    isValidIdRule(data.clientId) &&
    typeof data.clientCode === 'string' &&
    data.clientCode.length <= 32 &&
    typeof data.clientName === 'string' &&
    data.clientName.length >= 2 &&
    data.clientName.length <= 120 &&
    typeof data.clientContact === 'string' &&
    data.clientContact.length <= 60 &&
    typeof data.clientAddress === 'string' &&
    data.clientAddress.length <= 200 &&
    typeof data.clientZone === 'string' &&
    data.clientZone.length <= 60 &&
    typeof data.route === 'string' &&
    data.route.length >= 2 &&
    data.route.length <= 60 &&
    typeof data.orderDate === 'string' &&
    data.orderDate.length === 10 &&
    /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(data.orderDate) &&
    ['manha', 'tarde'].includes(data.shift) &&
    isValidIdRule(data.distributorId) &&
    typeof data.distributorName === 'string' &&
    data.distributorName.length >= 2 &&
    data.distributorName.length <= 120 &&
    [
      'preparacao',
      'em_distribuicao',
      'entrega_parcial',
      'entregue',
      'entregue_com_divergencia',
      'distribuicao_interrompida',
    ].includes(data.status) &&
    typeof data.departedAt === 'string' &&
    data.departedAt.length <= 40 &&
    typeof data.deliveredAt === 'string' &&
    data.deliveredAt.length <= 40 &&
    typeof data.receivedBy === 'string' &&
    data.receivedBy.length <= 120 &&
    typeof data.notes === 'string' &&
    data.notes.length <= 500 &&
    typeof data.hasDivergence === 'boolean' &&
    typeof data.divergenceSummary === 'string' &&
    data.divergenceSummary.length <= 300 &&
    typeof data.overLimitAuthorized === 'boolean' &&
    typeof data.overLimitJustification === 'string' &&
    data.overLimitJustification.length <= 300 &&
    (!data.overLimitAuthorized || data.overLimitJustification.length >= 5) &&
    typeof data.interruptionReason === 'string' &&
    data.interruptionReason.length <= 300 &&
    typeof data.itemCount === 'number' &&
    Number.isFinite(data.itemCount) &&
    data.itemCount >= 1 &&
    data.itemCount <= 500 &&
    typeof data.totalDispatchedQty === 'number' &&
    Number.isFinite(data.totalDispatchedQty) &&
    data.totalDispatchedQty > 0 &&
    data.totalDispatchedQty <= 10000000 &&
    typeof data.totalDeliveredQty === 'number' &&
    Number.isFinite(data.totalDeliveredQty) &&
    data.totalDeliveredQty >= 0 &&
    data.totalDeliveredQty <= 10000000 &&
    (data.totalDeliveredQty <= data.totalDispatchedQty ||
      data.overLimitAuthorized === true) &&
    typeof data.totalPendingQty === 'number' &&
    Number.isFinite(data.totalPendingQty) &&
    data.totalPendingQty >= 0 &&
    data.totalPendingQty <= 10000000 &&
    typeof data.correctionCount === 'number' &&
    Number.isFinite(data.correctionCount) &&
    data.correctionCount >= 0 &&
    data.correctionCount <= 100 &&
    typeof data.lastCorrectedBy === 'string' &&
    data.lastCorrectedBy.length <= 120 &&
    typeof data.lastCorrectedAt === 'string' &&
    data.lastCorrectedAt.length <= 40 &&
    typeof data.lastCorrectionReason === 'string' &&
    data.lastCorrectionReason.length <= 300 &&
    Array.isArray(data.auditTrail) &&
    data.auditTrail.length >= 1 &&
    data.auditTrail.length <= 30 &&
    typeof data.auditTrail[0] === 'string' &&
    typeof data.isTestData === 'boolean' &&
    isTimestampSentinel(data.createdAt) &&
    isTimestampSentinel(data.updatedAt)
  );
}

function isValidDeliveryConclusionRule(data: Record<string, any>): boolean {
  return (
    typeof data.deliveredAt === 'string' &&
    data.deliveredAt.length >= 10 &&
    typeof data.receivedBy === 'string' &&
    data.receivedBy.length >= 2 &&
    ((data.status === 'entregue' &&
      data.hasDivergence === false &&
      data.totalPendingQty === 0 &&
      data.overLimitAuthorized === false) ||
      (data.status === 'entregue_com_divergencia' &&
        data.hasDivergence === true &&
        typeof data.divergenceSummary === 'string' &&
        data.divergenceSummary.length >= 3))
  );
}

export function evaluateDeliveryUpdateRule(
  deliveryId: string,
  existing: Record<string, any>,
  incoming: Record<string, any>,
  auth: {uid: string; emailVerified: boolean} | null
): boolean {
  if (!auth || !auth.emailVerified) return false;
  if (!isValidIdRule(deliveryId)) return false;
  if (!isValidDeliveryRule(incoming, auth.uid)) return false;
  if (existing.ownerId !== auth.uid) return false;
  if (existing.status === 'distribuicao_interrompida') return false;
  if (
    incoming.ownerId !== existing.ownerId ||
    incoming.code !== existing.code ||
    incoming.deliveryNoteId !== existing.deliveryNoteId ||
    incoming.orderId !== existing.orderId ||
    incoming.clientId !== existing.clientId ||
    incoming.createdAt !== existing.createdAt ||
    incoming.isTestData !== existing.isTestData ||
    incoming.updatedAt !== REQ_TIME
  ) {
    return false;
  }

  const auditOk =
    incoming.auditTrail.length <= 30 &&
    (incoming.auditTrail.length > existing.auditTrail.length ||
      existing.auditTrail.length === 30);
  if (!auditOk) return false;

  const affected = diffAffectedKeys(existing, incoming);
  const only = (allowed: string[]) => affected.every((k) => allowed.includes(k));

  const action1 =
    existing.status === 'preparacao' &&
    incoming.status === 'em_distribuicao' &&
    incoming.departedAt.length >= 10 &&
    only([
      'distributorId',
      'distributorName',
      'departedAt',
      'notes',
      'status',
      'auditTrail',
      'updatedAt',
    ]);

  const action2 =
    ['em_distribuicao', 'entrega_parcial'].includes(existing.status) &&
    ((incoming.status === 'entrega_parcial' && incoming.deliveredAt.length >= 10) ||
      isValidDeliveryConclusionRule(incoming)) &&
    only([
      'distributorId',
      'distributorName',
      'status',
      'deliveredAt',
      'receivedBy',
      'notes',
      'hasDivergence',
      'divergenceSummary',
      'overLimitAuthorized',
      'overLimitJustification',
      'totalDeliveredQty',
      'totalPendingQty',
      'auditTrail',
      'updatedAt',
    ]);

  const action3 =
    ['preparacao', 'em_distribuicao', 'entrega_parcial'].includes(
      existing.status
    ) &&
    incoming.status === 'distribuicao_interrompida' &&
    incoming.interruptionReason.length >= 5 &&
    only(['status', 'interruptionReason', 'notes', 'auditTrail', 'updatedAt']);

  const action4 =
    ['entregue', 'entregue_com_divergencia'].includes(existing.status) &&
    ((incoming.status === 'entrega_parcial' && incoming.deliveredAt.length >= 10) ||
      isValidDeliveryConclusionRule(incoming)) &&
    incoming.correctionCount === existing.correctionCount + 1 &&
    incoming.lastCorrectedBy.length >= 2 &&
    incoming.lastCorrectedAt.length >= 10 &&
    incoming.lastCorrectionReason.length >= 5 &&
    only([
      'status',
      'deliveredAt',
      'receivedBy',
      'notes',
      'hasDivergence',
      'divergenceSummary',
      'overLimitAuthorized',
      'overLimitJustification',
      'totalDeliveredQty',
      'totalPendingQty',
      'correctionCount',
      'lastCorrectedBy',
      'lastCorrectedAt',
      'lastCorrectionReason',
      'auditTrail',
      'updatedAt',
    ]);

  return action1 || action2 || action3 || action4;
}

export function evaluateDeliveryItemUpdateRule(
  itemId: string,
  existing: Record<string, any>,
  incoming: Record<string, any>,
  parentStatus: string,
  auth: {uid: string; emailVerified: boolean} | null
): boolean {
  if (!auth || !auth.emailVerified || !isValidIdRule(itemId)) return false;
  if (!hasExactKeys(incoming, DELIVERY_ITEM_KEYS)) return false;
  if (incoming.ownerId !== auth.uid || existing.ownerId !== auth.uid) return false;
  if (
    !isValidIdRule(incoming.deliveryId) ||
    !isValidIdRule(incoming.deliveryNoteId) ||
    !isValidIdRule(incoming.orderId) ||
    !isValidIdRule(incoming.productId) ||
    typeof incoming.deliveryNoteItemId !== 'string' ||
    incoming.deliveryNoteItemId.length > 128 ||
    typeof incoming.internalCode !== 'string' ||
    incoming.internalCode.length > 32 ||
    typeof incoming.primaveraRef !== 'string' ||
    incoming.primaveraRef.length > 40 ||
    typeof incoming.productName !== 'string' ||
    incoming.productName.length < 2 ||
    incoming.productName.length > 120 ||
    ![
      'Pão Tradicional',
      'Pão Especial',
      'Pastelaria',
      'Salgados',
      'Bolos & Encomendas',
    ].includes(incoming.category) ||
    !['Unidade', 'Kg', 'Dúzia', 'Tabuleiro', 'Saco'].includes(incoming.unit)
  ) {
    return false;
  }
  if (
    incoming.deliveryId !== existing.deliveryId ||
    incoming.deliveryNoteId !== existing.deliveryNoteId ||
    incoming.deliveryNoteItemId !== existing.deliveryNoteItemId ||
    incoming.orderId !== existing.orderId ||
    incoming.productId !== existing.productId ||
    incoming.dispatchedQty !== existing.dispatchedQty ||
    incoming.createdAt !== existing.createdAt ||
    incoming.isTestData !== existing.isTestData ||
    !isTimestampSentinel(incoming.createdAt) ||
    incoming.updatedAt !== REQ_TIME
  ) {
    return false;
  }
  if (
    typeof incoming.dispatchedQty !== 'number' ||
    !Number.isFinite(incoming.dispatchedQty) ||
    incoming.dispatchedQty <= 0 ||
    incoming.dispatchedQty > 100000 ||
    typeof incoming.deliveredQty !== 'number' ||
    !Number.isFinite(incoming.deliveredQty) ||
    incoming.deliveredQty < 0 ||
    incoming.deliveredQty > 100000 ||
    typeof incoming.pendingQty !== 'number' ||
    !Number.isFinite(incoming.pendingQty) ||
    incoming.pendingQty < 0 ||
    incoming.pendingQty > 100000 ||
    typeof incoming.isRecorded !== 'boolean' ||
    ![
      '',
      'cliente_ausente',
      'recusa_cliente',
      'falta_produto',
      'produto_danificado',
      'quantidade_incorreta',
      'devolucao_no_momento',
      'outro',
    ].includes(incoming.divergenceReason) ||
    typeof incoming.divergenceNotes !== 'string' ||
    incoming.divergenceNotes.length > 250 ||
    typeof incoming.overLimitAuthorized !== 'boolean' ||
    typeof incoming.correctedBy !== 'string' ||
    incoming.correctedBy.length > 120 ||
    typeof incoming.correctedAt !== 'string' ||
    incoming.correctedAt.length > 40 ||
    typeof incoming.correctionReason !== 'string' ||
    incoming.correctionReason.length > 300 ||
    typeof incoming.isTestData !== 'boolean'
  ) {
    return false;
  }
  if (
    !(
      incoming.deliveredQty <= incoming.dispatchedQty ||
      incoming.overLimitAuthorized === true
    )
  ) {
    return false;
  }
  if (
    !(
      !incoming.isRecorded ||
      incoming.deliveredQty >= incoming.dispatchedQty ||
      incoming.divergenceReason !== ''
    )
  ) {
    return false;
  }

  const affected = diffAffectedKeys(existing, incoming);
  const only = (allowed: string[]) => affected.every((k) => allowed.includes(k));
  if (['preparacao', 'em_distribuicao', 'entrega_parcial'].includes(parentStatus)) {
    return only([
      'deliveredQty',
      'pendingQty',
      'isRecorded',
      'divergenceReason',
      'divergenceNotes',
      'overLimitAuthorized',
      'updatedAt',
    ]);
  }
  if (['entregue', 'entregue_com_divergencia'].includes(parentStatus)) {
    return (
      incoming.correctedBy.length >= 2 &&
      incoming.correctedAt.length >= 10 &&
      incoming.correctionReason.length >= 5 &&
      only([
        'deliveredQty',
        'pendingQty',
        'isRecorded',
        'divergenceReason',
        'divergenceNotes',
        'overLimitAuthorized',
        'correctedBy',
        'correctedAt',
        'correctionReason',
        'updatedAt',
      ])
    );
  }
  return false;
}

export function runStage5DeliveryConclusionSuite(): {passed: number; checks: string[]} {
  const checks: string[] = [];
  const authOk = {uid: OWNER_UID, emailVerified: true};
  const baseDelivery: Record<string, any> = {
    ownerId: OWNER_UID,
    code: 'DIST-2026-001',
    deliveryNoteId: 'gr_001',
    deliveryNoteCode: 'GR-2026-001',
    orderId: 'ord_001',
    orderCode: 'ENC-2026-001',
    clientId: 'cli_001',
    clientCode: 'CLI-001',
    clientName: 'Hotel Praiamar',
    clientContact: '2610000',
    clientAddress: 'Prainha, Praia',
    clientZone: 'Prainha',
    route: 'Rota Praia Sul',
    orderDate: '2026-11-25',
    shift: 'manha',
    distributorId: 'dist_carlos',
    distributorName: 'Carlos Mendes',
    status: 'em_distribuicao',
    departedAt: '2026-11-25T06:15',
    deliveredAt: '',
    receivedBy: '',
    notes: '',
    hasDivergence: false,
    divergenceSummary: '',
    overLimitAuthorized: false,
    overLimitJustification: '',
    interruptionReason: '',
    itemCount: 1,
    totalDispatchedQty: 50,
    totalDeliveredQty: 0,
    totalPendingQty: 50,
    correctionCount: 0,
    lastCorrectedBy: '',
    lastCorrectedAt: '',
    lastCorrectionReason: '',
    auditTrail: ['2026-11-25T06:15:00Z · Saída confirmada'],
    isTestData: false,
    createdAt: EXISTING_TS,
    updatedAt: EXISTING_TS,
  };
  const baseItem: Record<string, any> = {
    ownerId: OWNER_UID,
    deliveryId: 'dist_b30f339b5d5344d8',
    deliveryNoteId: 'gr_001',
    deliveryNoteItemId: 'gni_001',
    orderId: 'ord_001',
    productId: 'prd_001',
    internalCode: 'P001',
    primaveraRef: 'PAO.001',
    productName: 'Pão de Água',
    category: 'Pão Tradicional',
    unit: 'Unidade',
    dispatchedQty: 50,
    deliveredQty: 0,
    pendingQty: 50,
    isRecorded: false,
    divergenceReason: '',
    divergenceNotes: '',
    overLimitAuthorized: false,
    correctedBy: '',
    correctedAt: '',
    correctionReason: '',
    isTestData: false,
    createdAt: EXISTING_TS,
    updatedAt: EXISTING_TS,
  };

  // 1. Conclusão normal de entrega (partial merge)
  const normal = evaluateDeliveryOutcome(
    [
      {
        itemId: 'di_1',
        deliveryNoteItemId: 'gni_001',
        productId: 'prd_001',
        productName: 'Pão de Água',
        unit: 'Unidade',
        dispatchedQty: 50,
        deliveredQty: 50,
        isRecorded: true,
        divergenceReason: '',
        divergenceNotes: '',
        overLimitAuthorized: false,
      },
    ],
    false,
    'concluir'
  );
  assert.equal(normal.status, 'entregue');
  assert.equal(
    evaluateDeliveryUpdateRule(
      'dist_b30f339b5d5344d8',
      baseDelivery,
      simulateMergeUpdate(baseDelivery, {
        status: normal.status,
        deliveredAt: '2026-11-25T07:20',
        receivedBy: 'Recebedor Teste',
        hasDivergence: normal.hasDivergence,
        divergenceSummary: normal.divergenceSummary,
        totalDeliveredQty: normal.totalDeliveredQty,
        totalPendingQty: normal.totalPendingQty,
        auditTrail: [...baseDelivery.auditTrail, 'Entrega concluída'],
        updatedAt: REQ_TIME,
      }),
      authOk
    ),
    true
  );
  checks.push('1. Conclusão normal de entrega');

  // 2. Conclusão com divergência e motivo obrigatório (partial merge)
  const missingReason = validateDeliveryOutcomeInput({
    distributorId: 'dist_operador',
    distributorName: 'Distribuidor Teste',
    deliveredAt: '2026-11-25T07:25',
    receivedBy: 'Recebedor Teste',
    notes: '',
    overLimitAuthorized: false,
    overLimitJustification: '',
    mode: 'concluir',
    lines: [
      {
        itemId: 'di_1',
        deliveryNoteItemId: 'gni_001',
        productId: 'prd_001',
        productName: 'Pão de Água',
        unit: 'Unidade',
        dispatchedQty: 50,
        deliveredQty: 40,
        isRecorded: true,
        divergenceReason: '',
        divergenceNotes: '',
        overLimitAuthorized: false,
      },
    ],
  });
  assert.ok(missingReason.lines);
  const divOutcome = evaluateDeliveryOutcome(
    [
      {
        itemId: 'di_1',
        deliveryNoteItemId: 'gni_001',
        productId: 'prd_001',
        productName: 'Pão de Água',
        unit: 'Unidade',
        dispatchedQty: 50,
        deliveredQty: 40,
        isRecorded: true,
        divergenceReason: 'recusa_cliente',
        divergenceNotes: 'Cliente ajustou pedido',
        overLimitAuthorized: false,
      },
    ],
    false,
    'concluir'
  );
  assert.equal(divOutcome.status, 'entregue_com_divergencia');
  assert.equal(
    evaluateDeliveryUpdateRule(
      'dist_b30f339b5d5344d8',
      baseDelivery,
      simulateMergeUpdate(baseDelivery, {
        status: divOutcome.status,
        deliveredAt: '2026-11-25T07:25',
        receivedBy: 'Recebedor Teste',
        hasDivergence: divOutcome.hasDivergence,
        divergenceSummary: divOutcome.divergenceSummary,
        totalDeliveredQty: divOutcome.totalDeliveredQty,
        totalPendingQty: divOutcome.totalPendingQty,
        auditTrail: [...baseDelivery.auditTrail, 'Entrega com divergência'],
        updatedAt: REQ_TIME,
      }),
      authOk
    ),
    true
  );
  // Entrega parcial (partial merge)
  assert.equal(
    evaluateDeliveryUpdateRule(
      'dist_b30f339b5d5344d8',
      baseDelivery,
      simulateMergeUpdate(baseDelivery, {
        status: 'entrega_parcial',
        deliveredAt: '2026-11-25T07:25',
        receivedBy: '',
        hasDivergence: true,
        divergenceSummary: 'Entrega parcial em curso',
        totalDeliveredQty: 30,
        totalPendingQty: 20,
        auditTrail: [...baseDelivery.auditTrail, 'Entrega parcial registada'],
        updatedAt: REQ_TIME,
      }),
      authOk
    ),
    true
  );
  checks.push('2. Conclusão com divergência e entrega parcial');

  // 3. Bloqueio por falta de destinatário, quantidades inválidas, imutabilidade e timestamp
  assert.ok(
    validateDeliveryOutcomeInput({
      distributorId: 'dist_operador',
      distributorName: 'Distribuidor Teste',
      deliveredAt: '2026-11-25T07:25',
      receivedBy: '',
      notes: '',
      overLimitAuthorized: false,
      overLimitJustification: '',
      mode: 'concluir',
      lines: [
        {
          itemId: 'di_1',
          deliveryNoteItemId: 'gni_001',
          productId: 'prd_001',
          productName: 'Pão de Água',
          unit: 'Unidade',
          dispatchedQty: 50,
          deliveredQty: 50,
          isRecorded: true,
          divergenceReason: '',
          divergenceNotes: '',
          overLimitAuthorized: false,
        },
      ],
    }).receivedBy
  );
  assert.equal(
    evaluateDeliveryUpdateRule(
      'dist_b30f339b5d5344d8',
      baseDelivery,
      simulateMergeUpdate(baseDelivery, {
        status: 'entregue',
        deliveredAt: '2026-11-25T07:25',
        receivedBy: '',
        totalDeliveredQty: 50,
        totalPendingQty: 0,
        auditTrail: [...baseDelivery.auditTrail, 'sem recebedor'],
        updatedAt: REQ_TIME,
      }),
      authOk
    ),
    false
  );
  assert.equal(
    evaluateDeliveryUpdateRule(
      'dist_b30f339b5d5344d8',
      baseDelivery,
      simulateMergeUpdate(baseDelivery, {
        status: 'entregue_com_divergencia',
        deliveredAt: '2026-11-25T07:25',
        receivedBy: 'Recebedor Teste',
        hasDivergence: true,
        divergenceSummary: 'Excesso sem autorização',
        overLimitAuthorized: false,
        totalDeliveredQty: 60,
        totalPendingQty: 0,
        auditTrail: [...baseDelivery.auditTrail, 'excesso inválido'],
        updatedAt: REQ_TIME,
      }),
      authOk
    ),
    false
  );
  assert.equal(
    evaluateDeliveryUpdateRule(
      'dist_b30f339b5d5344d8',
      baseDelivery,
      simulateMergeUpdate(baseDelivery, {
        code: 'DIST-FORGED-999',
        status: 'entregue',
        deliveredAt: '2026-11-25T07:25',
        receivedBy: 'Recebedor Teste',
        totalDeliveredQty: 50,
        totalPendingQty: 0,
        auditTrail: [...baseDelivery.auditTrail, 'immutable code'],
        updatedAt: REQ_TIME,
      }),
      authOk
    ),
    false
  );
  assert.equal(
    evaluateDeliveryUpdateRule(
      'dist_b30f339b5d5344d8',
      baseDelivery,
      simulateMergeUpdate(baseDelivery, {
        status: 'entregue',
        deliveredAt: '2026-11-25T07:25',
        receivedBy: 'Recebedor Teste',
        totalDeliveredQty: 50,
        totalPendingQty: 0,
        auditTrail: [...baseDelivery.auditTrail, 'stale timestamp'],
        updatedAt: EXISTING_TS,
      }),
      authOk
    ),
    false
  );
  checks.push('3. Bloqueio por destinatário, quantidades, imutabilidade e timestamp');

  // 4. Bloqueio de utilizador sem autorização
  const validMerge = simulateMergeUpdate(baseDelivery, {
    status: 'entregue',
    deliveredAt: '2026-11-25T07:25',
    receivedBy: 'Recebedor Teste',
    totalDeliveredQty: 50,
    totalPendingQty: 0,
    auditTrail: [...baseDelivery.auditTrail, 'conclusão'],
    updatedAt: REQ_TIME,
  });
  assert.equal(
    evaluateDeliveryUpdateRule('dist_b30f339b5d5344d8', baseDelivery, validMerge, null),
    false
  );
  assert.equal(
    evaluateDeliveryUpdateRule(
      'dist_b30f339b5d5344d8',
      baseDelivery,
      validMerge,
      {uid: OTHER_UID, emailVerified: true}
    ),
    false
  );
  assert.equal(
    evaluateDeliveryUpdateRule(
      'dist_b30f339b5d5344d8',
      baseDelivery,
      validMerge,
      {uid: OWNER_UID, emailVerified: false}
    ),
    false
  );
  checks.push('4. Bloqueio de utilizador sem autorização');

  // 5. Atualização correta dos documentos relacionados (delivery_items + orders)
  assert.equal(
    evaluateDeliveryItemUpdateRule(
      'di_1',
      baseItem,
      simulateMergeUpdate(baseItem, {
        deliveredQty: 40,
        pendingQty: computePendingQty(50, 40),
        isRecorded: true,
        divergenceReason: 'recusa_cliente',
        divergenceNotes: 'Cliente ajustou pedido',
        updatedAt: REQ_TIME,
      }),
      'em_distribuicao',
      authOk
    ),
    true
  );
  assert.ok(ORDER_STATUS_TRANSITIONS.em_distribuicao.includes('entregue'));
  assert.ok(
    ORDER_STATUS_TRANSITIONS.em_distribuicao.includes('entregue_com_divergencia')
  );
  checks.push('5. Atualização correta dos documentos relacionados');

  // 6. Preservação do histórico de auditoria (incluindo rotação no limite de 30)
  const thirtyTrail = Array.from({length: 30}, (_, i) => `entry_${i}`);
  const thirtyDoc: Record<string, any> = {...baseDelivery, auditTrail: thirtyTrail};
  assert.equal(
    evaluateDeliveryUpdateRule(
      'dist_b30f339b5d5344d8',
      thirtyDoc,
      simulateMergeUpdate(thirtyDoc, {
        status: 'entregue',
        deliveredAt: '2026-11-25T07:25',
        receivedBy: 'Recebedor Teste',
        totalDeliveredQty: 50,
        totalPendingQty: 0,
        auditTrail: [...thirtyTrail.slice(-29), 'entry_30_conclusao'],
        updatedAt: REQ_TIME,
      }),
      authOk
    ),
    true
  );
  assert.equal(
    evaluateDeliveryUpdateRule(
      'dist_b30f339b5d5344d8',
      baseDelivery,
      simulateMergeUpdate(baseDelivery, {
        status: 'entregue',
        deliveredAt: '2026-11-25T07:25',
        receivedBy: 'Recebedor Teste',
        totalDeliveredQty: 50,
        totalPendingQty: 0,
        auditTrail: baseDelivery.auditTrail,
        updatedAt: REQ_TIME,
      }),
      authOk
    ),
    false
  );
  checks.push('6. Preservação do histórico de auditoria');

  // 7. Impossibilidade de editar silenciosamente uma entrega concluída (e correção auditada)
  const concluded: Record<string, any> = {
    ...baseDelivery,
    status: 'entregue',
    deliveredAt: '2026-11-25T07:20',
    receivedBy: 'Recebedor Teste',
    totalDeliveredQty: 50,
    totalPendingQty: 0,
    auditTrail: [...baseDelivery.auditTrail, 'Entrega concluída'],
  };
  assert.equal(
    evaluateDeliveryUpdateRule(
      'dist_b30f339b5d5344d8',
      concluded,
      simulateMergeUpdate(concluded, {
        notes: 'Edição silenciosa',
        auditTrail: [...concluded.auditTrail, 'silent'],
        updatedAt: REQ_TIME,
      }),
      authOk
    ),
    false
  );
  const corrErrs = validateDeliveryCorrectionInput({
    deliveredAt: '2026-11-25T07:20',
    receivedBy: 'Recebedor Teste',
    notes: 'Correção justificada',
    overLimitAuthorized: false,
    overLimitJustification: '',
    correctionReason: 'Ajuste após conferência de retorno',
    correctedBy: 'Distribuidor Teste',
    mode: 'concluir',
    lines: [
      {
        itemId: 'di_1',
        deliveryNoteItemId: 'gni_001',
        productId: 'prd_001',
        productName: 'Pão de Água',
        unit: 'Unidade',
        dispatchedQty: 50,
        deliveredQty: 48,
        isRecorded: true,
        divergenceReason: 'quantidade_incorreta',
        divergenceNotes: '',
        overLimitAuthorized: false,
      },
    ],
  });
  assert.equal(corrErrs.correctedBy, undefined);
  assert.equal(corrErrs.correctionReason, undefined);
  assert.equal(corrErrs.outcomeError, undefined);
  assert.equal(
    evaluateDeliveryUpdateRule(
      'dist_b30f339b5d5344d8',
      concluded,
      simulateMergeUpdate(concluded, {
        status: 'entregue_com_divergencia',
        hasDivergence: true,
        divergenceSummary: 'Pão de Água: entregue 48/50 (Quantidade expedida incorreta)',
        totalDeliveredQty: 48,
        totalPendingQty: 2,
        correctionCount: 1,
        lastCorrectedBy: 'Distribuidor Teste',
        lastCorrectedAt: '2026-11-25T08:00:00Z',
        lastCorrectionReason: 'Ajuste após conferência de retorno',
        auditTrail: [...concluded.auditTrail, 'Correção auditada #1'],
        updatedAt: REQ_TIME,
      }),
      authOk
    ),
    true
  );
  assert.equal(
    evaluateDeliveryItemUpdateRule(
      'di_1',
      {
        ...baseItem,
        deliveredQty: 48,
        pendingQty: 2,
        isRecorded: true,
        divergenceReason: 'falta_produto',
      },
      simulateMergeUpdate(baseItem, {
        deliveredQty: 50,
        pendingQty: 0,
        isRecorded: true,
        divergenceReason: '',
        divergenceNotes: '',
        overLimitAuthorized: false,
        correctedBy: 'Distribuidor Teste',
        correctedAt: '2026-11-25T08:00:00.000Z',
        correctionReason: 'Acerto após conferência de retorno',
        updatedAt: REQ_TIME,
      }),
      'entregue_com_divergencia',
      authOk
    ),
    true
  );
  assert.equal(
    evaluateDeliveryItemUpdateRule(
      'di_1',
      {
        ...baseItem,
        deliveredQty: 48,
        pendingQty: 2,
        isRecorded: true,
        divergenceReason: 'falta_produto',
      },
      simulateMergeUpdate(baseItem, {
        deliveredQty: 50,
        pendingQty: 0,
        isRecorded: true,
        divergenceReason: '',
        updatedAt: REQ_TIME,
      }),
      'entregue_com_divergencia',
      authOk
    ),
    false
  );
  checks.push('7. Impossibilidade de edição silenciosa pós-conclusão');

  // 8. Simulação de merge parcial para saída (Action 1) e interrupção (Action 3)
  const prepDoc: Record<string, any> = {
    ...baseDelivery,
    status: 'preparacao',
    departedAt: '',
  };
  assert.equal(
    evaluateDeliveryUpdateRule(
      'dist_b30f339b5d5344d8',
      prepDoc,
      simulateMergeUpdate(prepDoc, {
        status: 'em_distribuicao',
        departedAt: '2026-11-25T06:20',
        auditTrail: [...prepDoc.auditTrail, 'Saída confirmada'],
        updatedAt: REQ_TIME,
      }),
      authOk
    ),
    true
  );
  assert.equal(
    evaluateDeliveryUpdateRule(
      'dist_b30f339b5d5344d8',
      baseDelivery,
      simulateMergeUpdate(baseDelivery, {
        status: 'distribuicao_interrompida',
        interruptionReason: 'Viatura imobilizada em rota',
        auditTrail: [...baseDelivery.auditTrail, 'Interrompida'],
        updatedAt: REQ_TIME,
      }),
      authOk
    ),
    true
  );
  checks.push('8. Simulação de merge parcial (saída e interrupção)');

  return {passed: checks.length, checks};
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv.some((arg) => arg.endsWith('firestore.rules.test.ts'));

if (isDirectExecution) {
  const result = runStage5DeliveryConclusionSuite();
  console.log(
    `STAGE5_TESTS_PASSED (${result.passed}/${result.checks.length}):\n- ${result.checks.join('\n- ')}\nADVERSE_PAYLOAD_SPECS: ${DIRTY_DOZEN_TESTS.length}`
  );
}

