import {
  ConsolidatedProductPreview,
  DashboardProductionMetrics,
  ORDER_SHIFT_LABELS,
  OrderItemRecord,
  OrderRecord,
  OrderShift,
  PRODUCTION_STATUS_LABELS,
  ProductRecord,
  ProductionItemRecord,
  ProductionSheetRecord,
  ProductionStatus,
  ProductionVarianceKind,
} from '../types/bakery';

export interface ConsolidationFilter {
  productionDate: string;
  shift: OrderShift;
  routeFilter: string; // 'todas' or exact route string
}

export interface ConsolidationResult {
  matchingOrders: OrderRecord[];
  consolidatedItems: ConsolidatedProductPreview[];
  totalOrderedQty: number;
}

const CONSOLIDATABLE_ORDER_STATUSES = new Set([
  'confirmada',
  'em_preparacao',
]);

/**
 * Consolidates active confirmed / in-preparation orders for a specific date,
 * shift, and optional route.
 * Strictly excludes drafts (rascunho/pendente), cancelled, and finished orders.
 * Strictly groups by `productId` (never by name) to avoid duplicates or collisions.
 */
export function consolidateOrdersForProduction(
  orders: OrderRecord[],
  orderItems: OrderItemRecord[],
  products: ProductRecord[],
  filter: ConsolidationFilter
): ConsolidationResult {
  const matchingOrders = orders.filter((order) => {
    if (!CONSOLIDATABLE_ORDER_STATUSES.has(order.status)) return false;
    if (order.orderDate !== filter.productionDate) return false;
    if (order.shift !== filter.shift) return false;
    if (
      filter.routeFilter &&
      filter.routeFilter !== 'todas' &&
      order.route !== filter.routeFilter
    ) {
      return false;
    }
    return true;
  });

  if (matchingOrders.length === 0) {
    return {
      matchingOrders: [],
      consolidatedItems: [],
      totalOrderedQty: 0,
    };
  }

  const orderById = new Map(matchingOrders.map((o) => [o.id, o]));
  const productById = new Map(products.map((p) => [p.id, p]));

  interface GroupAccumulator {
    productId: string;
    internalCode: string;
    primaveraRef: string;
    productName: string;
    category: ConsolidatedProductPreview['category'];
    unit: ConsolidatedProductPreview['unit'];
    orderedQty: number;
    orderIds: Set<string>;
    orderCodes: Set<string>;
  }

  const groups = new Map<string, GroupAccumulator>();

  for (const item of orderItems) {
    const parentOrder = orderById.get(item.orderId);
    if (!parentOrder) continue;

    const catalogProduct = productById.get(item.productId);
    const existing = groups.get(item.productId);
    if (!existing) {
      groups.set(item.productId, {
        productId: item.productId,
        internalCode:
          item.internalCode || catalogProduct?.internalCode || '—',
        primaveraRef:
          item.primaveraRef || catalogProduct?.primaveraRef || '—',
        productName: item.productName || catalogProduct?.name || 'Produto',
        category: item.category || catalogProduct?.category || 'Pão Tradicional',
        unit: item.unit || catalogProduct?.unit || 'Unidade',
        orderedQty: Math.round(item.orderedQty * 100) / 100,
        orderIds: new Set([parentOrder.id]),
        orderCodes: new Set([parentOrder.code]),
      });
    } else {
      existing.orderedQty =
        Math.round((existing.orderedQty + item.orderedQty) * 100) / 100;
      existing.orderIds.add(parentOrder.id);
      existing.orderCodes.add(parentOrder.code);
    }
  }

  const consolidatedItems: ConsolidatedProductPreview[] = Array.from(
    groups.values()
  )
    .map((g) => ({
      productId: g.productId,
      internalCode: g.internalCode,
      primaveraRef: g.primaveraRef,
      productName: g.productName,
      category: g.category,
      unit: g.unit,
      orderedQty: g.orderedQty,
      plannedQty: g.orderedQty,
      orderCount: g.orderIds.size,
      sourceOrderIds: Array.from(g.orderIds),
      sourceOrderCodes: Array.from(g.orderCodes).sort((a, b) =>
        a.localeCompare(b, 'pt')
      ),
    }))
    .sort((a, b) => {
      const catCmp = a.category.localeCompare(b.category, 'pt');
      return catCmp !== 0
        ? catCmp
        : a.internalCode.localeCompare(b.internalCode, 'pt');
    });

  const totalOrderedQty =
    Math.round(
      consolidatedItems.reduce((sum, item) => sum + item.orderedQty, 0) * 100
    ) / 100;

  return {
    matchingOrders,
    consolidatedItems,
    totalOrderedQty,
  };
}

export function computeProductionDifference(
  plannedQty: number,
  producedQty: number
): number {
  return Math.round((producedQty - plannedQty) * 100) / 100;
}

export function classifyProductionVariance(
  plannedQty: number,
  producedQty: number,
  isRecorded: boolean
): ProductionVarianceKind {
  if (!isRecorded) return 'pendente';
  const diff = computeProductionDifference(plannedQty, producedQty);
  if (diff < 0) return 'insuficiente';
  if (diff > 0) return 'excedente';
  return 'conforme';
}

export const VARIANCE_LABELS: Record<ProductionVarianceKind, string> = {
  pendente: 'Por registar',
  conforme: 'Conforme previsto',
  insuficiente: 'Produção insuficiente',
  excedente: 'Produção excedente',
};

export function deriveProductionSheetStatus(
  items: Pick<ProductionItemRecord, 'plannedQty' | 'producedQty' | 'isRecorded'>[]
): ProductionStatus {
  if (items.length === 0) return 'por_iniciar';
  const recordedCount = items.filter((it) => it.isRecorded).length;
  if (recordedCount === 0) return 'por_iniciar';
  if (recordedCount < items.length) return 'em_producao';
  const hasAnyDiff = items.some(
    (it) => computeProductionDifference(it.plannedQty, it.producedQty) !== 0
  );
  return hasAnyDiff ? 'com_divergencia' : 'concluida';
}

export function formatProductionQty(qty: number): string {
  if (Number.isInteger(qty)) return String(qty);
  return new Intl.NumberFormat('pt-PT', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(qty);
}

export function formatSignedDifference(diff: number): string {
  const formatted = formatProductionQty(Math.abs(diff));
  if (diff > 0) return `+${formatted}`;
  if (diff < 0) return `-${formatted}`;
  return '0';
}

export function computeDashboardProductionMetrics(
  orders: OrderRecord[],
  orderItems: OrderItemRecord[],
  productionSheets: ProductionSheetRecord[],
  productionItems: ProductionItemRecord[],
  todayIso: string
): DashboardProductionMetrics {
  const todayEligibleOrders = orders.filter(
    (o) =>
      o.orderDate === todayIso &&
      CONSOLIDATABLE_ORDER_STATUSES.has(o.status)
  );
  const eligibleOrders =
    todayEligibleOrders.length > 0
      ? todayEligibleOrders
      : orders.filter((o) => CONSOLIDATABLE_ORDER_STATUSES.has(o.status));

  const eligibleOrderIds = new Set(eligibleOrders.map((o) => o.id));
  const eligibleOrderedQty =
    Math.round(
      orderItems
        .filter((it) => eligibleOrderIds.has(it.orderId))
        .reduce((sum, it) => sum + it.orderedQty, 0) * 100
    ) / 100;

  const todaySheets = productionSheets.filter(
    (s) => s.productionDate === todayIso
  );
  const effectiveSheets = todaySheets.length > 0 ? todaySheets : productionSheets;
  const effectiveSheetIds = new Set(effectiveSheets.map((s) => s.id));
  const effectiveItems = productionItems.filter((it) =>
    effectiveSheetIds.has(it.sheetId)
  );

  const sheetsPendingStart = effectiveSheets.filter(
    (s) => s.status === 'por_iniciar'
  ).length;
  const sheetsInProgress = effectiveSheets.filter(
    (s) => s.status === 'em_producao'
  ).length;
  const sheetsCompleted = effectiveSheets.filter(
    (s) => s.status === 'concluida'
  ).length;
  const sheetsWithDivergence = effectiveSheets.filter(
    (s) => s.status === 'com_divergencia'
  ).length;

  const totalPlannedInSheets =
    Math.round(
      effectiveSheets.reduce((sum, s) => sum + s.totalPlannedQty, 0) * 100
    ) / 100;
  const totalProducedInSheets =
    Math.round(
      effectiveSheets.reduce((sum, s) => sum + s.totalProducedQty, 0) * 100
    ) / 100;

  const recordedItemsCount = effectiveItems.filter((it) => it.isRecorded).length;

  return {
    eligibleOrdersCount: eligibleOrders.length,
    eligibleOrderedQty,
    sheetsPendingStart,
    sheetsInProgress,
    sheetsCompleted,
    sheetsWithDivergence,
    totalPlannedInSheets,
    totalProducedInSheets,
    recordedItemsCount,
    totalItemsInSheets: effectiveItems.length,
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(';') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildProductionSheetCsv(
  sheet: ProductionSheetRecord,
  items: ProductionItemRecord[],
  generatedAtFormatted: string
): string {
  const lines: string[] = [
    ['Folha de Produção', sheet.code].map(escapeCsvCell).join(';'),
    ['Data de Produção', sheet.productionDate].map(escapeCsvCell).join(';'),
    ['Turno', ORDER_SHIFT_LABELS[sheet.shift]].map(escapeCsvCell).join(';'),
    ['Âmbito / Rota', sheet.routeScope].map(escapeCsvCell).join(';'),
    ['Responsável', sheet.responsibleName].map(escapeCsvCell).join(';'),
    ['Estado', PRODUCTION_STATUS_LABELS[sheet.status]].map(escapeCsvCell).join(';'),
    ['Gerada em', generatedAtFormatted].map(escapeCsvCell).join(';'),
    ['Observações', sheet.notes || '—'].map(escapeCsvCell).join(';'),
    '',
    [
      'Código Interno',
      'Ref. Primavera',
      'Produto',
      'Categoria',
      'Unidade',
      'Nº Encomendas',
      'Encomendado',
      'Previsto Produção',
      'Produzido Efetivo',
      'Diferença',
      'Estado Registo',
      'Registado Por',
      'Hora Registo',
      'Observações Artigo',
    ]
      .map(escapeCsvCell)
      .join(';'),
  ];

  for (const item of items) {
    const variance = classifyProductionVariance(
      item.plannedQty,
      item.producedQty,
      item.isRecorded
    );
    lines.push(
      [
        item.internalCode,
        item.primaveraRef,
        item.productName,
        item.category,
        item.unit,
        item.orderCount,
        item.orderedQty,
        item.plannedQty,
        item.isRecorded ? item.producedQty : '',
        item.isRecorded ? item.differenceQty : '',
        VARIANCE_LABELS[variance],
        item.recordedBy || '—',
        item.recordedAt || '—',
        item.itemNotes || '',
      ]
        .map(escapeCsvCell)
        .join(';')
    );
  }

  lines.push(
    [
      'TOTAL',
      '',
      `${items.length} artigos`,
      '',
      '',
      sheet.sourceOrderCount,
      sheet.totalOrderedQty,
      sheet.totalPlannedQty,
      sheet.totalProducedQty,
      computeProductionDifference(sheet.totalPlannedQty, sheet.totalProducedQty),
      '',
      '',
      '',
      '',
    ]
      .map(escapeCsvCell)
      .join(';')
  );

  // UTF-8 BOM for clean Excel/LibreOffice PT-PT opening
  return `\uFEFF${lines.join('\r\n')}`;
}
