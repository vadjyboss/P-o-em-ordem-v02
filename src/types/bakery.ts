export type ModuleId =
  | 'dashboard'
  | 'clientes'
  | 'produtos'
  | 'encomendas'
  | 'producao'
  | 'guias'
  | 'distribuicao'
  | 'conferencia'
  | 'relatorios'
  | 'configuracoes';

export type EntityStatus = 'ativo' | 'inativo';

export const PRODUCT_CATEGORIES = [
  'Pão Tradicional',
  'Pão Especial',
  'Pastelaria',
  'Salgados',
  'Bolos & Encomendas',
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const PRODUCT_UNITS = [
  'Unidade',
  'Kg',
  'Dúzia',
  'Tabuleiro',
  'Saco',
] as const;

export type ProductUnit = (typeof PRODUCT_UNITS)[number];

export const ORDER_STATUS_LIST = [
  'rascunho',
  'confirmada',
  'em_preparacao',
  'pronta_expedicao',
  'em_distribuicao',
  'entregue',
  'entregue_com_divergencia',
  'cancelada',
] as const;

export type OrderStatus =
  | (typeof ORDER_STATUS_LIST)[number]
  | 'pendente'; // Compatibilidade com registos iniciais da Etapa 1

export type OrderShift = 'manha' | 'tarde';

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  rascunho: 'Rascunho',
  pendente: 'Rascunho (Teste)',
  confirmada: 'Confirmada',
  em_preparacao: 'Em preparação',
  pronta_expedicao: 'Pronta para expedição',
  em_distribuicao: 'Em distribuição',
  entregue: 'Entregue',
  entregue_com_divergencia: 'Entregue com divergência',
  cancelada: 'Cancelada',
};

export const ORDER_SHIFT_LABELS: Record<OrderShift, string> = {
  manha: 'Manhã',
  tarde: 'Tarde',
};

export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  rascunho: ['confirmada', 'cancelada'],
  pendente: ['confirmada', 'cancelada'],
  confirmada: ['em_preparacao', 'cancelada'],
  em_preparacao: ['pronta_expedicao', 'cancelada'],
  pronta_expedicao: ['em_distribuicao', 'cancelada'],
  em_distribuicao: ['entregue', 'entregue_com_divergencia'],
  entregue: [],
  entregue_com_divergencia: [],
  cancelada: [],
};

export function isOrderEditable(status: OrderStatus): boolean {
  return status === 'rascunho' || status === 'pendente';
}

export function isOrderTerminal(status: OrderStatus): boolean {
  return (
    status === 'entregue' ||
    status === 'entregue_com_divergencia' ||
    status === 'cancelada'
  );
}

export interface ClientRecord {
  id: string;
  ownerId: string;
  code: string;
  name: string;
  nif: string;
  contact: string;
  address: string;
  zone: string;
  route: string;
  notes: string;
  status: EntityStatus;
  isTestData: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClientFormInput {
  code: string;
  name: string;
  nif: string;
  contact: string;
  address: string;
  zone: string;
  route: string;
  notes: string;
  status: EntityStatus;
}

export interface ProductRecord {
  id: string;
  ownerId: string;
  internalCode: string;
  primaveraRef: string;
  name: string;
  category: ProductCategory;
  unit: ProductUnit;
  unitPrice: number;
  status: EntityStatus;
  isTestData: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductFormInput {
  internalCode: string;
  primaveraRef: string;
  name: string;
  category: ProductCategory;
  unit: ProductUnit;
  unitPrice: string;
  status: EntityStatus;
}

export interface OrderRecord {
  id: string;
  ownerId: string;
  code: string;
  clientId: string;
  clientCode: string;
  clientName: string;
  clientZone: string;
  route: string;
  orderDate: string;
  shift: OrderShift;
  notes: string;
  totalAmount: number;
  itemCount: number;
  status: OrderStatus;
  hasDivergence: boolean;
  divergenceNote: string;
  isTestData: boolean;
  isComplete?: boolean;
  creationFingerprint?: string;
  pendingEditFingerprint?: string;
  lastEditFingerprint?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderItemRecord {
  id: string;
  ownerId: string;
  orderId: string;
  productId: string;
  internalCode: string;
  primaveraRef: string;
  productName: string;
  category: ProductCategory;
  unit: ProductUnit;
  unitPrice: number;
  subtotal: number;
  orderedQty: number;
  producedQty: number;
  dispatchedQty: number;
  deliveredQty: number;
  isTestData: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderItemDraft {
  existingItemId?: string;
  productId: string;
  internalCode: string;
  primaveraRef: string;
  productName: string;
  category: ProductCategory;
  unit: ProductUnit;
  unitPrice: number;
  orderedQty: number;
}

export interface OrderFormInput {
  code: string;
  clientId: string;
  orderDate: string;
  shift: OrderShift;
  notes: string;
  items: OrderItemDraft[];
}

export interface WorkspaceRecord {
  ownerId: string;
  bakeryName: string;
  seededDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductionSummaryRow {
  productId: string;
  productName: string;
  category: ProductCategory;
  unit: ProductUnit;
  orderedQty: number;
  producedQty: number;
  dispatchedQty: number;
  deliveredQty: number;
  difference: number;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error';
  text: string;
}

export const PRODUCTION_STATUS_LIST = [
  'por_iniciar',
  'em_producao',
  'concluida',
  'com_divergencia',
] as const;

export type ProductionStatus = (typeof PRODUCTION_STATUS_LIST)[number];

export const PRODUCTION_STATUS_LABELS: Record<ProductionStatus, string> = {
  por_iniciar: 'Por iniciar',
  em_producao: 'Em produção',
  concluida: 'Produção concluída',
  com_divergencia: 'Produção com divergência',
};

export function isProductionSheetTerminal(status: ProductionStatus): boolean {
  return status === 'concluida' || status === 'com_divergencia';
}

export interface ProductionSheetRecord {
  id: string;
  ownerId: string;
  code: string;
  productionDate: string;
  shift: OrderShift;
  routeScope: string;
  responsibleName: string;
  sourceOrderIds: string[];
  sourceOrderCodes: string[];
  sourceOrderCount: number;
  itemCount: number;
  recordedCount: number;
  totalOrderedQty: number;
  totalPlannedQty: number;
  totalProducedQty: number;
  status: ProductionStatus;
  hasDivergence: boolean;
  notes: string;
  lastUpdatedBy: string;
  isTestData: boolean;
  isComplete?: boolean;
  creationFingerprint?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductionItemRecord {
  id: string;
  ownerId: string;
  sheetId: string;
  productId: string;
  internalCode: string;
  primaveraRef: string;
  productName: string;
  category: ProductCategory;
  unit: ProductUnit;
  orderCount: number;
  sourceOrderIds: string[];
  orderedQty: number;
  plannedQty: number;
  producedQty: number;
  differenceQty: number;
  isRecorded: boolean;
  recordedBy: string;
  recordedAt: string;
  itemNotes: string;
  isTestData: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ConsolidatedProductPreview {
  productId: string;
  internalCode: string;
  primaveraRef: string;
  productName: string;
  category: ProductCategory;
  unit: ProductUnit;
  orderedQty: number;
  plannedQty: number;
  orderCount: number;
  sourceOrderIds: string[];
  sourceOrderCodes: string[];
}

export interface ProductionSheetFormInput {
  code: string;
  productionDate: string;
  shift: OrderShift;
  routeScope: string;
  responsibleName: string;
  notes: string;
}

export interface ProductionItemCountInput {
  itemId: string;
  plannedQty: number;
  producedQty: number;
  isRecorded: boolean;
  itemNotes: string;
}

export type ProductionVarianceKind =
  | 'pendente'
  | 'conforme'
  | 'insuficiente'
  | 'excedente';

export interface DashboardProductionMetrics {
  eligibleOrdersCount: number;
  eligibleOrderedQty: number;
  sheetsPendingStart: number;
  sheetsInProgress: number;
  sheetsCompleted: number;
  sheetsWithDivergence: number;
  totalPlannedInSheets: number;
  totalProducedInSheets: number;
  recordedItemsCount: number;
  totalItemsInSheets: number;
}

export const DELIVERY_NOTE_STATUS_LIST = [
  'emitida',
  'anulada',
  'retificada',
] as const;

export type DeliveryNoteStatus = (typeof DELIVERY_NOTE_STATUS_LIST)[number];

export const DELIVERY_NOTE_STATUS_LABELS: Record<DeliveryNoteStatus, string> = {
  emitida: 'Emitida',
  anulada: 'Anulada',
  retificada: 'Retificada',
};

export type DeliveryNoteDispatchKind = 'total' | 'parcial';

export interface DeliveryNoteRecord {
  id: string;
  ownerId: string;
  code: string;
  orderId: string;
  orderCode: string;
  productionSheetId: string;
  productionSheetCode: string;
  clientId: string;
  clientCode: string;
  clientName: string;
  clientNif: string;
  clientAddress: string;
  clientZone: string;
  route: string;
  orderDate: string;
  shift: OrderShift;
  issuedAtIso: string;
  preparedBy: string;
  issuedBy: string;
  status: DeliveryNoteStatus;
  dispatchKind: DeliveryNoteDispatchKind;
  hasDivergence: boolean;
  overLimitAuthorized: boolean;
  overLimitJustification: string;
  divergenceSummary: string;
  itemCount: number;
  totalOrderedQty: number;
  totalProducedQty: number;
  totalDispatchedQty: number;
  notes: string;
  rectifiesNoteId: string;
  rectifiesNoteCode: string;
  cancelledBy: string;
  cancelledAtIso: string;
  cancellationReason: string;
  auditTrail: string[];
  isTestData: boolean;
  isComplete?: boolean;
  creationFingerprint?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DeliveryNoteItemRecord {
  id: string;
  ownerId: string;
  noteId: string;
  orderId: string;
  orderItemId: string;
  productId: string;
  internalCode: string;
  primaveraRef: string;
  productName: string;
  category: ProductCategory;
  unit: ProductUnit;
  orderedQty: number;
  producedQty: number;
  previouslyDispatchedQty: number;
  availableQty: number;
  dispatchedQty: number;
  differenceFromOrdered: number;
  differenceFromProduced: number;
  overLimitAuthorized: boolean;
  itemNotes: string;
  isTestData: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderDispatchLineAvailability {
  orderItemId: string;
  productId: string;
  internalCode: string;
  primaveraRef: string;
  productName: string;
  category: ProductCategory;
  unit: ProductUnit;
  orderedQty: number;
  producedQty: number;
  hasProductionRecord: boolean;
  productionSourceLabel: string;
  previouslyDispatchedQty: number;
  availableQty: number;
  remainingToOrderQty: number;
}

export interface OrderDispatchSummary {
  order: OrderRecord;
  client: ClientRecord | null;
  linkedProductionSheetId: string;
  linkedProductionSheetCode: string;
  lines: OrderDispatchLineAvailability[];
  totalOrderedQty: number;
  totalProducedQty: number;
  totalPreviouslyDispatchedQty: number;
  totalAvailableQty: number;
  activeNotesCount: number;
  dispatchState: 'pendente' | 'parcial' | 'concluida';
}

export interface DeliveryNoteLineInput {
  orderItemId: string;
  productId: string;
  internalCode: string;
  primaveraRef: string;
  productName: string;
  category: ProductCategory;
  unit: ProductUnit;
  orderedQty: number;
  producedQty: number;
  previouslyDispatchedQty: number;
  availableQty: number;
  dispatchedQty: number;
  overLimitAuthorized: boolean;
  itemNotes: string;
}

export interface DeliveryNoteCreateInput {
  code: string;
  orderId: string;
  orderCode: string;
  productionSheetId: string;
  productionSheetCode: string;
  preparedBy: string;
  issuedBy: string;
  overLimitAuthorized: boolean;
  overLimitJustification: string;
  notes: string;
  rectifiesNoteId: string;
  rectifiesNoteCode: string;
  lines: DeliveryNoteLineInput[];
}

export interface DashboardDispatchMetrics {
  readyOrdersCount: number;
  issuedNotesCount: number;
  totalDispatchedQty: number;
  pendingDispatchesCount: number;
  partialDispatchesCount: number;
  dispatchDivergencesCount: number;
}

export const DELIVERY_STATUS_LIST = [
  'preparacao',
  'em_distribuicao',
  'entrega_parcial',
  'entregue',
  'entregue_com_divergencia',
  'distribuicao_interrompida',
] as const;

export type DeliveryStatus = (typeof DELIVERY_STATUS_LIST)[number];

export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  preparacao: 'Em preparação',
  em_distribuicao: 'Em distribuição',
  entrega_parcial: 'Entrega parcial',
  entregue: 'Entregue',
  entregue_com_divergencia: 'Entregue com divergência',
  distribuicao_interrompida: 'Distribuição interrompida',
};

export function isDeliveryConcluded(status: DeliveryStatus): boolean {
  return status === 'entregue' || status === 'entregue_com_divergencia';
}

export function isDeliveryActive(status: DeliveryStatus): boolean {
  return (
    status === 'preparacao' ||
    status === 'em_distribuicao' ||
    status === 'entrega_parcial'
  );
}

export const DELIVERY_DIVERGENCE_REASONS = [
  'cliente_ausente',
  'recusa_cliente',
  'falta_produto',
  'produto_danificado',
  'quantidade_incorreta',
  'devolucao_no_momento',
  'outro',
] as const;

export type DeliveryDivergenceReason =
  (typeof DELIVERY_DIVERGENCE_REASONS)[number];

export const DELIVERY_DIVERGENCE_REASON_LABELS: Record<
  DeliveryDivergenceReason,
  string
> = {
  cliente_ausente: 'Cliente ausente / encerrado',
  recusa_cliente: 'Recusa do cliente',
  falta_produto: 'Falta de produto / diferença de carga',
  produto_danificado: 'Produto danificado no transporte',
  quantidade_incorreta: 'Quantidade expedida incorreta',
  devolucao_no_momento: 'Devolução no momento da entrega',
  outro: 'Outro motivo (especificar nas notas)',
};

export interface DeliveryRecord {
  id: string;
  ownerId: string;
  code: string;
  deliveryNoteId: string;
  deliveryNoteCode: string;
  orderId: string;
  orderCode: string;
  clientId: string;
  clientCode: string;
  clientName: string;
  clientContact: string;
  clientAddress: string;
  clientZone: string;
  route: string;
  orderDate: string;
  shift: OrderShift;
  distributorId: string;
  distributorName: string;
  status: DeliveryStatus;
  departedAt: string;
  deliveredAt: string;
  receivedBy: string;
  notes: string;
  hasDivergence: boolean;
  divergenceSummary: string;
  overLimitAuthorized: boolean;
  overLimitJustification: string;
  interruptionReason: string;
  itemCount: number;
  totalDispatchedQty: number;
  totalDeliveredQty: number;
  totalPendingQty: number;
  correctionCount: number;
  lastCorrectedBy: string;
  lastCorrectedAt: string;
  lastCorrectionReason: string;
  auditTrail: string[];
  isTestData: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DeliveryItemRecord {
  id: string;
  ownerId: string;
  deliveryId: string;
  deliveryNoteId: string;
  deliveryNoteItemId: string;
  orderId: string;
  productId: string;
  internalCode: string;
  primaveraRef: string;
  productName: string;
  category: ProductCategory;
  unit: ProductUnit;
  dispatchedQty: number;
  deliveredQty: number;
  pendingQty: number;
  isRecorded: boolean;
  divergenceReason: '' | DeliveryDivergenceReason;
  divergenceNotes: string;
  overLimitAuthorized: boolean;
  correctedBy: string;
  correctedAt: string;
  correctionReason: string;
  isTestData: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DeliveryCreateInput {
  code: string;
  deliveryNoteId: string;
  distributorId: string;
  distributorName: string;
  departedAt: string;
  notes: string;
  startImmediately: boolean;
}

export interface DeliveryLineRecordInput {
  itemId: string;
  deliveryNoteItemId: string;
  productId: string;
  productName: string;
  unit: ProductUnit;
  dispatchedQty: number;
  deliveredQty: number;
  isRecorded: boolean;
  divergenceReason: '' | DeliveryDivergenceReason;
  divergenceNotes: string;
  overLimitAuthorized: boolean;
}

export interface DeliveryOutcomeInput {
  distributorId: string;
  distributorName: string;
  deliveredAt: string;
  receivedBy: string;
  notes: string;
  overLimitAuthorized: boolean;
  overLimitJustification: string;
  mode: 'parcial' | 'concluir';
  lines: DeliveryLineRecordInput[];
}

export interface DeliveryCorrectionInput {
  deliveredAt: string;
  receivedBy: string;
  notes: string;
  overLimitAuthorized: boolean;
  overLimitJustification: string;
  correctionReason: string;
  correctedBy: string;
  mode: 'parcial' | 'concluir';
  lines: DeliveryLineRecordInput[];
}

export interface DeliveryNoteDistributionLineSummary {
  deliveryNoteItemId: string;
  productId: string;
  internalCode: string;
  primaveraRef: string;
  productName: string;
  category: ProductCategory;
  unit: ProductUnit;
  noteDispatchedQty: number;
  previouslyDeliveredQty: number;
  remainingToDistributeQty: number;
}

export interface DeliveryNoteDistributionSummary {
  note: DeliveryNoteRecord;
  clientContact: string;
  lines: DeliveryNoteDistributionLineSummary[];
  totalNoteDispatchedQty: number;
  totalRemainingToDistributeQty: number;
  existingDeliveries: DeliveryRecord[];
  activeOrConcludedDelivery: DeliveryRecord | null;
  canStartDistribution: boolean;
  blockReason: string;
}

export interface DashboardDeliveryMetrics {
  awaitingDistributionCount: number;
  inDistributionCount: number;
  completedDeliveriesCount: number;
  partialDeliveriesCount: number;
  divergentDeliveriesCount: number;
  totalDeliveredQty: number;
}

export const CONFERENCE_STATUS_LIST = [
  'pendente',
  'em_conferencia',
  'com_divergencia',
  'conferida',
  'retificada',
] as const;

export type ConferenceStatus = (typeof CONFERENCE_STATUS_LIST)[number];

export const CONFERENCE_STATUS_LABELS: Record<ConferenceStatus, string> = {
  pendente: 'Pendente',
  em_conferencia: 'Em conferência',
  com_divergencia: 'Com divergência',
  conferida: 'Conferida',
  retificada: 'Retificada',
};

export function isConferenceConfirmed(status: ConferenceStatus): boolean {
  return (
    status === 'conferida' ||
    status === 'com_divergencia' ||
    status === 'retificada'
  );
}

export const RETURN_REASON_LIST = [
  'cliente_recusou',
  'produto_danificado',
  'produto_incorreto',
  'quantidade_excedente',
  'cliente_ausente',
  'produto_nao_vendido',
  'outro',
] as const;

export type ReturnReason = (typeof RETURN_REASON_LIST)[number];

export const RETURN_REASON_LABELS: Record<ReturnReason, string> = {
  cliente_recusou: 'Cliente recusou',
  produto_danificado: 'Produto danificado',
  produto_incorreto: 'Produto incorreto',
  quantidade_excedente: 'Quantidade excedente',
  cliente_ausente: 'Cliente ausente',
  produto_nao_vendido: 'Produto não vendido',
  outro: 'Outro motivo',
};

export const CONFERENCE_DIVERGENCE_REASONS = [
  ...DELIVERY_DIVERGENCE_REASONS,
  'cliente_recusou',
  'produto_incorreto',
  'quantidade_excedente',
  'produto_nao_vendido',
] as const;

export type ConferenceDivergenceReason =
  (typeof CONFERENCE_DIVERGENCE_REASONS)[number];

export interface DeliveryConferenceRecord {
  id: string;
  ownerId: string;
  code: string;
  deliveryId: string;
  deliveryCode: string;
  deliveryNoteId: string;
  deliveryNoteCode: string;
  orderId: string;
  orderCode: string;
  clientId: string;
  clientCode: string;
  clientName: string;
  route: string;
  orderDate: string;
  shift: OrderShift;
  distributorName: string;
  deliveryStatusSnapshot: DeliveryStatus;
  status: Exclude<ConferenceStatus, 'pendente'>;
  responsibleName: string;
  conferredAt: string;
  notes: string;
  hasDivergence: boolean;
  divergenceSummary: string;
  overLimitAuthorized: boolean;
  overLimitJustification: string;
  itemCount: number;
  totalDispatchedQty: number;
  totalDeliveredQty: number;
  totalReturnedQty: number;
  totalPendingQty: number;
  totalDifferenceQty: number;
  rectificationCount: number;
  lastRectifiedBy: string;
  lastRectifiedAt: string;
  lastRectificationReason: string;
  auditTrail: string[];
  isTestData: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DeliveryConferenceItemRecord {
  id: string;
  ownerId: string;
  conferenceId: string;
  deliveryId: string;
  deliveryItemId: string;
  orderId: string;
  productId: string;
  internalCode: string;
  primaveraRef: string;
  productName: string;
  category: ProductCategory;
  unit: ProductUnit;
  dispatchedQty: number;
  deliveredQty: number;
  returnedQty: number;
  pendingQty: number;
  differenceQty: number;
  overLimitAuthorized: boolean;
  divergenceReason: '' | ConferenceDivergenceReason;
  itemNotes: string;
  rectifiedBy: string;
  rectifiedAt: string;
  rectificationReason: string;
  isTestData: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const RETURN_STATUS_LIST = ['ativa', 'retificada'] as const;

export type ReturnStatus = (typeof RETURN_STATUS_LIST)[number];

export const RETURN_STATUS_LABELS: Record<ReturnStatus, string> = {
  ativa: 'Ativa',
  retificada: 'Retificada',
};

export interface ReturnRecord {
  id: string;
  ownerId: string;
  code: string;
  conferenceId: string;
  deliveryId: string;
  deliveryCode: string;
  deliveryNoteId: string;
  deliveryNoteCode: string;
  orderId: string;
  orderCode: string;
  clientId: string;
  clientCode: string;
  clientName: string;
  route: string;
  status: ReturnStatus;
  reason: ReturnReason;
  returnedAt: string;
  responsibleName: string;
  notes: string;
  itemCount: number;
  totalReturnedQty: number;
  productSummary: string;
  rectificationCount: number;
  lastRectifiedBy: string;
  lastRectifiedAt: string;
  lastRectificationReason: string;
  auditTrail: string[];
  isTestData: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReturnItemRecord {
  id: string;
  ownerId: string;
  returnId: string;
  deliveryId: string;
  deliveryItemId: string;
  productId: string;
  internalCode: string;
  primaveraRef: string;
  productName: string;
  category: ProductCategory;
  unit: ProductUnit;
  dispatchedQty: number;
  returnedQty: number;
  reason: ReturnReason;
  itemNotes: string;
  overLimitAuthorized: boolean;
  rectifiedBy: string;
  rectifiedAt: string;
  rectificationReason: string;
  isTestData: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ConferenceLineInput {
  conferenceItemId?: string;
  deliveryItemId: string;
  productId: string;
  internalCode: string;
  primaveraRef: string;
  productName: string;
  category: ProductCategory;
  unit: ProductUnit;
  dispatchedQty: number;
  deliveredQty: number;
  returnedQty: number;
  overLimitAuthorized: boolean;
  divergenceReason: '' | ConferenceDivergenceReason;
  itemNotes: string;
}

export interface ConferenceSaveInput {
  code: string;
  responsibleName: string;
  conferredAt: string;
  notes: string;
  overLimitAuthorized: boolean;
  overLimitJustification: string;
  lines: ConferenceLineInput[];
}

export interface ConferenceRectifyInput extends ConferenceSaveInput {
  rectificationReason: string;
  rectifiedBy: string;
}

export interface ReturnLineInput {
  returnItemId?: string;
  deliveryItemId: string;
  productId: string;
  internalCode: string;
  primaveraRef: string;
  productName: string;
  category: ProductCategory;
  unit: ProductUnit;
  dispatchedQty: number;
  returnedQty: number;
  itemNotes: string;
  overLimitAuthorized: boolean;
}

export interface ReturnCreateInput {
  code: string;
  conferenceId: string;
  deliveryId: string;
  reason: ReturnReason;
  returnedAt: string;
  responsibleName: string;
  notes: string;
  overLimitAuthorized: boolean;
  overLimitJustification: string;
  lines: ReturnLineInput[];
}

export interface ReturnRectifyInput {
  reason: ReturnReason;
  returnedAt: string;
  responsibleName: string;
  notes: string;
  overLimitAuthorized: boolean;
  overLimitJustification: string;
  rectifiedBy: string;
  rectificationReason: string;
  lines: ReturnLineInput[];
}

export interface ConferenceRowSummary {
  delivery: DeliveryRecord;
  conference: DeliveryConferenceRecord | null;
  effectiveStatus: ConferenceStatus;
  deliveryItems: DeliveryItemRecord[];
  conferenceItems: DeliveryConferenceItemRecord[];
  deliveryReturns: ReturnRecord[];
  totalDispatchedQty: number;
  totalDeliveredQty: number;
  totalReturnedQty: number;
  totalPendingQty: number;
  totalDifferenceQty: number;
  canConfirmFinal: boolean;
  confirmBlockReason: string;
}

export interface DashboardConferenceMetrics {
  pendingConferencesCount: number;
  completedConferencesCount: number;
  divergentConferencesCount: number;
  totalReturnedProductsQty: number;
}

export type ReportTab =
  | 'resumo'
  | 'rotas'
  | 'clientes'
  | 'primavera'
  | 'desvios';

export type ReportDatePreset = 'todos' | 'hoje' | '7d' | '30d' | 'personalizado';

export interface ReportFilter {
  dateFrom: string;
  dateTo: string;
  shift: 'todos' | OrderShift;
  route: string;
  clientId: string;
  category: 'todas' | ProductCategory;
  search: string;
  includeTestData: boolean;
}

export interface ReportChainSummary {
  ordersCount: number;
  cancelledOrdersCount: number;
  activeClientsServedCount: number;
  activeProductsCount: number;
  deliveriesCount: number;
  concludedDeliveriesCount: number;
  onTimeCleanDeliveriesCount: number;
  divergentDeliveriesCount: number;
  interruptedDeliveriesCount: number;
  confirmedConferencesCount: number;
  returnsCount: number;
  totalOrderedQty: number;
  totalProducedQty: number;
  totalDispatchedQty: number;
  totalDeliveredQty: number;
  totalReturnedQty: number;
  totalPendingQty: number;
  fulfillmentRatePct: number;
  cleanDeliveryRatePct: number;
  productionVarianceQty: number;
  deliveryVarianceQty: number;
  orderedValueCVE: number;
  deliveredValueCVE: number;
  returnedValueCVE: number;
  netBillableValueCVE: number;
}

export interface DailyReportTrendRow {
  date: string;
  ordersCount: number;
  orderedQty: number;
  producedQty: number;
  dispatchedQty: number;
  deliveredQty: number;
  returnedQty: number;
  fulfillmentRatePct: number;
  orderedValueCVE: number;
  deliveredValueCVE: number;
  returnedValueCVE: number;
  netBillableValueCVE: number;
}

export interface RoutePerformanceRow {
  route: string;
  ordersCount: number;
  clientsCount: number;
  deliveriesCount: number;
  cleanDeliveriesCount: number;
  divergentDeliveriesCount: number;
  interruptedDeliveriesCount: number;
  orderedQty: number;
  dispatchedQty: number;
  deliveredQty: number;
  returnedQty: number;
  pendingQty: number;
  fulfillmentRatePct: number;
  orderedValueCVE: number;
  deliveredValueCVE: number;
  returnedValueCVE: number;
  netBillableValueCVE: number;
}

export interface ClientPerformanceRow {
  clientId: string;
  clientCode: string;
  clientName: string;
  route: string;
  zone: string;
  ordersCount: number;
  divergentOrdersCount: number;
  returnsCount: number;
  orderedQty: number;
  deliveredQty: number;
  returnedQty: number;
  pendingQty: number;
  fulfillmentRatePct: number;
  orderedValueCVE: number;
  deliveredValueCVE: number;
  returnedValueCVE: number;
  netBillableValueCVE: number;
}

export interface ProductPrimaveraReportRow {
  productId: string;
  internalCode: string;
  primaveraRef: string;
  productName: string;
  category: ProductCategory;
  unit: ProductUnit;
  unitPriceCVE: number;
  ordersCount: number;
  orderedQty: number;
  producedQty: number;
  dispatchedQty: number;
  deliveredQty: number;
  returnedQty: number;
  pendingQty: number;
  productionDiffQty: number;
  deliveryDiffQty: number;
  orderedValueCVE: number;
  deliveredValueCVE: number;
  returnedValueCVE: number;
  netBillableValueCVE: number;
}

export interface ReturnReasonBreakdownRow {
  reason: ReturnReason;
  label: string;
  occurrences: number;
  totalReturnedQty: number;
  estimatedValueCVE: number;
  sharePct: number;
}

export interface DivergenceAuditRow {
  id: string;
  source: 'producao' | 'expedicao' | 'entrega' | 'conferencia' | 'devolucao';
  sourceLabel: string;
  code: string;
  date: string;
  clientName: string;
  route: string;
  statusLabel: string;
  summary: string;
  impactQty: number;
  impactValueCVE: number;
}

export interface OperationalReportDataset {
  summary: ReportChainSummary;
  dailyTrend: DailyReportTrendRow[];
  routeRows: RoutePerformanceRow[];
  clientRows: ClientPerformanceRow[];
  primaveraRows: ProductPrimaveraReportRow[];
  returnReasonRows: ReturnReasonBreakdownRow[];
  divergenceRows: DivergenceAuditRow[];
  availableRoutes: string[];
}

export type SettingsTab = 'geral' | 'rotas' | 'perfis' | 'primavera';

export const ORDER_CUTOFF_MODES = ['aviso', 'bloqueio', 'livre'] as const;

export type OrderCutoffMode = (typeof ORDER_CUTOFF_MODES)[number];

export const ORDER_CUTOFF_MODE_LABELS: Record<OrderCutoffMode, string> = {
  aviso: 'Avisar após hora de corte',
  bloqueio: 'Bloquear novas encomendas após corte',
  livre: 'Sem restrição de horário',
};

export const CSV_DELIMITERS = [';', ','] as const;

export type CsvDelimiter = (typeof CSV_DELIMITERS)[number];

export const OPERATOR_ROLES = [
  'administracao',
  'producao',
  'expedicao',
  'distribuicao',
  'conferencia',
] as const;

export type OperatorRole = (typeof OPERATOR_ROLES)[number];

export const OPERATOR_ROLE_LABELS: Record<OperatorRole, string> = {
  administracao: 'Administração',
  producao: 'Produção',
  expedicao: 'Expedição',
  distribuicao: 'Distribuição',
  conferencia: 'Conferência e Devoluções',
};

export const ALL_MODULE_IDS: ModuleId[] = [
  'dashboard',
  'clientes',
  'produtos',
  'encomendas',
  'producao',
  'guias',
  'distribuicao',
  'conferencia',
  'relatorios',
  'configuracoes',
];

export const MODULE_LABELS: Record<ModuleId, string> = {
  dashboard: 'Dashboard',
  clientes: 'Clientes',
  produtos: 'Produtos',
  encomendas: 'Encomendas',
  producao: 'Produção e contagem',
  guias: 'Guias de remessa',
  distribuicao: 'Distribuição',
  conferencia: 'Conferência e devoluções',
  relatorios: 'Relatórios',
  configuracoes: 'Configurações',
};

export interface BakerySettingsRecord {
  id: string;
  ownerId: string;
  bakeryName: string;
  tradeNif: string;
  address: string;
  phone: string;
  email: string;
  currencyCode: 'CVE';
  defaultOperatorName: string;
  defaultShift: OrderShift;
  morningOrderCutoff: string;
  afternoonOrderCutoff: string;
  cutoffMode: OrderCutoffMode;
  cutoffNotes: string;
  primaveraCompanyCode: string;
  primaveraOrderSeries: string;
  primaveraDeliverySeries: string;
  primaveraReturnSeries: string;
  primaveraDefaultVatRate: number;
  primaveraCsvDelimiter: CsvDelimiter;
  primaveraIncludeTestDataDefault: boolean;
  auditTrail: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BakerySettingsInput {
  bakeryName: string;
  tradeNif: string;
  address: string;
  phone: string;
  email: string;
  defaultOperatorName: string;
  defaultShift: OrderShift;
  morningOrderCutoff: string;
  afternoonOrderCutoff: string;
  cutoffMode: OrderCutoffMode;
  cutoffNotes: string;
  primaveraCompanyCode: string;
  primaveraOrderSeries: string;
  primaveraDeliverySeries: string;
  primaveraReturnSeries: string;
  primaveraDefaultVatRate: number;
  primaveraCsvDelimiter: CsvDelimiter;
  primaveraIncludeTestDataDefault: boolean;
}

export interface RouteConfigRecord {
  id: string;
  ownerId: string;
  code: string;
  name: string;
  zone: string;
  defaultShift: OrderShift;
  cutoffTime: string;
  vehicleOrTeam: string;
  notes: string;
  status: EntityStatus;
  isTestData: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RouteConfigInput {
  code: string;
  name: string;
  zone: string;
  defaultShift: OrderShift;
  cutoffTime: string;
  vehicleOrTeam: string;
  notes: string;
  status: EntityStatus;
}

export interface OperatorProfileRecord {
  id: string;
  ownerId: string;
  code: string;
  name: string;
  email: string;
  role: OperatorRole;
  allowedModules: ModuleId[];
  defaultRoute: string;
  notes: string;
  status: EntityStatus;
  isTestData: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OperatorProfileInput {
  code: string;
  name: string;
  email: string;
  role: OperatorRole;
  allowedModules: ModuleId[];
  defaultRoute: string;
  notes: string;
  status: EntityStatus;
}
