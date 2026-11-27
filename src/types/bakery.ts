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



