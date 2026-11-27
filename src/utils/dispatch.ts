import {
  ClientRecord,
  DashboardDispatchMetrics,
  DeliveryNoteDispatchKind,
  DeliveryNoteItemRecord,
  DeliveryNoteLineInput,
  DeliveryNoteRecord,
  ORDER_SHIFT_LABELS,
  OrderDispatchLineAvailability,
  OrderDispatchSummary,
  OrderItemRecord,
  OrderRecord,
  ProductRecord,
  ProductionItemRecord,
  ProductionSheetRecord,
} from '../types/bakery';
import {formatProductionQty} from './production';
import {normalizeProductionQty} from './validation';

/**
 * Generates sequential unique delivery note numbering in GR-AAAA-NNN format.
 */
export function suggestNextDeliveryNoteCode(
  existingNotes: Pick<DeliveryNoteRecord, 'code'>[],
  year = new Date().getFullYear()
): string {
  const prefix = `GR-${year}-`;
  let maxNum = 0;
  for (const note of existingNotes) {
    const code = note.code.trim().toUpperCase();
    if (code.startsWith(prefix)) {
      const suffix = Number.parseInt(code.slice(prefix.length), 10);
      if (Number.isFinite(suffix) && suffix > maxNum) {
        maxNum = suffix;
      }
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
}

/**
 * Builds dispatch availability for operational orders, computing produced quantities
 * (from recorded Stage 3 production sheets or legacy order item production counts)
 * and subtracting active (non-annulled / non-rectified) dispatched quantities.
 */
export function buildOrderDispatchSummaries(
  orders: OrderRecord[],
  orderItems: OrderItemRecord[],
  clients: ClientRecord[],
  products: ProductRecord[],
  productionSheets: ProductionSheetRecord[],
  productionItems: ProductionItemRecord[],
  deliveryNotes: DeliveryNoteRecord[],
  deliveryNoteItems: DeliveryNoteItemRecord[]
): OrderDispatchSummary[] {
  const clientById = new Map(clients.map((c) => [c.id, c]));
  const productById = new Map(products.map((p) => [p.id, p]));

  const itemsByOrderId = new Map<string, OrderItemRecord[]>();
  for (const item of orderItems) {
    const list = itemsByOrderId.get(item.orderId) ?? [];
    list.push(item);
    itemsByOrderId.set(item.orderId, list);
  }

  // Only active ('emitida') delivery notes consume available dispatch stock
  const activeNotes = deliveryNotes.filter((n) => n.status === 'emitida');
  const activeNoteIds = new Set(activeNotes.map((n) => n.id));
  const activeNotesCountByOrderId = new Map<string, number>();
  for (const note of activeNotes) {
    activeNotesCountByOrderId.set(
      note.orderId,
      (activeNotesCountByOrderId.get(note.orderId) ?? 0) + 1
    );
  }

  // Map (orderId :: productId) -> active dispatched qty
  const dispatchedByOrderProduct = new Map<string, number>();
  for (const dnItem of deliveryNoteItems) {
    if (!activeNoteIds.has(dnItem.noteId)) continue;
    const key = `${dnItem.orderId}::${dnItem.productId}`;
    dispatchedByOrderProduct.set(
      key,
      Math.round(((dispatchedByOrderProduct.get(key) ?? 0) + dnItem.dispatchedQty) * 100) /
        100
    );
  }

  // Index production_items by sheetId and by (date :: shift :: productId)
  const prodItemsBySheetId = new Map<string, ProductionItemRecord[]>();
  for (const pi of productionItems) {
    const list = prodItemsBySheetId.get(pi.sheetId) ?? [];
    list.push(pi);
    prodItemsBySheetId.set(pi.sheetId, list);
  }

  const orderById = new Map(orders.map((o) => [o.id, o]));

  // Sort orders deterministically by date, then code for fair pool allocation across shared sheets
  const sortedOrders = [...orders].sort((a, b) => {
    const d = a.orderDate.localeCompare(b.orderDate);
    return d !== 0 ? d : a.code.localeCompare(b.code, 'pt');
  });

  // Pre-compute deterministic allocation per (sheetId :: productId :: orderId)
  const allocatedFromSheet = new Map<
    string,
    {producedQty: number; sheetId: string; sheetCode: string; hasRecord: boolean}
  >();

  for (const sheet of productionSheets) {
    const sheetProdItems = prodItemsBySheetId.get(sheet.id) ?? [];
    const sheetOrders = sortedOrders.filter(
      (o) =>
        o.status !== 'cancelada' &&
        (sheet.sourceOrderIds.includes(o.id) ||
          (o.orderDate === sheet.productionDate &&
            o.shift === sheet.shift &&
            (sheet.routeScope === 'Todas as rotas' || sheet.routeScope === o.route)))
    );

    for (const pi of sheetProdItems) {
      if (!pi.isRecorded) continue;
      let remainingPool = Math.max(0, pi.producedQty);

      // Orders that include this product
      const matchingOrdersForProduct = sheetOrders.filter((o) =>
        (itemsByOrderId.get(o.id) ?? []).some((oi) => oi.productId === pi.productId)
      );

      matchingOrdersForProduct.forEach((ord, idx) => {
        const oi = (itemsByOrderId.get(ord.id) ?? []).find(
          (item) => item.productId === pi.productId
        );
        if (!oi) return;
        const isLastOrder = idx === matchingOrdersForProduct.length - 1;
        // If single order (or last order with surplus), assign remaining pool; otherwise cap by orderedQty
        const alloc = isLastOrder
          ? remainingPool
          : Math.min(oi.orderedQty, remainingPool);
        remainingPool = Math.max(0, Math.round((remainingPool - alloc) * 100) / 100);

        const key = `${ord.id}::${pi.productId}`;
        const prev = allocatedFromSheet.get(key);
        allocatedFromSheet.set(key, {
          producedQty: Math.round(((prev?.producedQty ?? 0) + alloc) * 100) / 100,
          sheetId: sheet.id,
          sheetCode: sheet.code,
          hasRecord: true,
        });
      });
    }
  }

  const summaries: OrderDispatchSummary[] = [];

  for (const order of orders) {
    if (order.status === 'cancelada') continue;
    const rawItems = itemsByOrderId.get(order.id) ?? [];
    const client = clientById.get(order.clientId) ?? null;

    // Find primary linked production sheet for this order (if any)
    const linkedSheet =
      productionSheets.find((s) => s.sourceOrderIds.includes(order.id)) ??
      productionSheets.find(
        (s) =>
          s.productionDate === order.orderDate &&
          s.shift === order.shift &&
          (s.routeScope === 'Todas as rotas' || s.routeScope === order.route)
      ) ??
      null;

    const lines: OrderDispatchLineAvailability[] = rawItems.map((oi) => {
      const catalog = productById.get(oi.productId);
      const sheetAlloc = allocatedFromSheet.get(`${order.id}::${oi.productId}`);
      const previouslyDispatchedQty =
        dispatchedByOrderProduct.get(`${order.id}::${oi.productId}`) ?? 0;

      // Also check fallback legacy order_items.producedQty if no Stage 3 sheet recorded
      let producedQty = 0;
      let hasProductionRecord = false;
      let productionSourceLabel = 'Sem registo de produção';

      if (sheetAlloc && sheetAlloc.hasRecord) {
        producedQty = sheetAlloc.producedQty;
        hasProductionRecord = true;
        productionSourceLabel = `Folha ${sheetAlloc.sheetCode}`;
      } else if (oi.producedQty > 0) {
        producedQty = oi.producedQty;
        hasProductionRecord = true;
        productionSourceLabel = 'Registo da encomenda';
      }

      const availableQty = hasProductionRecord
        ? Math.max(0, Math.round((producedQty - previouslyDispatchedQty) * 100) / 100)
        : 0;
      const remainingToOrderQty = Math.max(
        0,
        Math.round((oi.orderedQty - previouslyDispatchedQty) * 100) / 100
      );

      return {
        orderItemId: oi.id,
        productId: oi.productId,
        internalCode: oi.internalCode || catalog?.internalCode || '',
        primaveraRef: oi.primaveraRef || catalog?.primaveraRef || '',
        productName: oi.productName,
        category: oi.category,
        unit: oi.unit,
        orderedQty: oi.orderedQty,
        producedQty,
        hasProductionRecord,
        productionSourceLabel,
        previouslyDispatchedQty,
        availableQty,
        remainingToOrderQty,
      };
    });

    const totalOrderedQty =
      Math.round(lines.reduce((s, l) => s + l.orderedQty, 0) * 100) / 100;
    const totalProducedQty =
      Math.round(lines.reduce((s, l) => s + l.producedQty, 0) * 100) / 100;
    const totalPreviouslyDispatchedQty =
      Math.round(lines.reduce((s, l) => s + l.previouslyDispatchedQty, 0) * 100) /
      100;
    const totalAvailableQty =
      Math.round(lines.reduce((s, l) => s + l.availableQty, 0) * 100) / 100;

    const activeNotesCount = activeNotesCountByOrderId.get(order.id) ?? 0;
    const allLinesFulfilled =
      lines.length > 0 &&
      lines.every((l) => l.previouslyDispatchedQty >= l.orderedQty);

    const dispatchState: OrderDispatchSummary['dispatchState'] =
      activeNotesCount === 0
        ? 'pendente'
        : allLinesFulfilled
          ? 'concluida'
          : 'parcial';

    summaries.push({
      order: orderById.get(order.id) ?? order,
      client,
      linkedProductionSheetId: linkedSheet?.id ?? '',
      linkedProductionSheetCode: linkedSheet?.code ?? '',
      lines,
      totalOrderedQty,
      totalProducedQty,
      totalPreviouslyDispatchedQty,
      totalAvailableQty,
      activeNotesCount,
      dispatchState,
    });
  }

  return summaries;
}

export function determineDispatchKind(
  allOrderLines: OrderDispatchLineAvailability[],
  draftLines: Pick<DeliveryNoteLineInput, 'productId' | 'dispatchedQty'>[]
): DeliveryNoteDispatchKind {
  const draftByProduct = new Map(
    draftLines.map((d) => [d.productId, d.dispatchedQty])
  );
  const allFulfilled =
    allOrderLines.length > 0 &&
    allOrderLines.every((line) => {
      const nowQty = draftByProduct.get(line.productId) ?? 0;
      return line.previouslyDispatchedQty + nowQty >= line.orderedQty;
    });
  return allFulfilled ? 'total' : 'parcial';
}

export function evaluateNoteDivergence(
  lines: DeliveryNoteLineInput[],
  overLimitAuthorized: boolean
): {hasDivergence: boolean; divergenceSummary: string} {
  const reasons: string[] = [];

  if (overLimitAuthorized) {
    reasons.push('Expedição autorizada acima da quantidade disponível');
  }

  for (const line of lines) {
    const cleanQty = normalizeProductionQty(line.dispatchedQty, line.unit);
    if (cleanQty <= 0) continue;

    const cumulative = Math.round((line.previouslyDispatchedQty + cleanQty) * 100) / 100;
    if (line.producedQty > 0 && line.producedQty < line.orderedQty) {
      reasons.push(
        `${line.productName}: produzido (${formatProductionQty(line.producedQty)}) abaixo do encomendado (${formatProductionQty(line.orderedQty)})`
      );
    } else if (cumulative > line.orderedQty) {
      reasons.push(
        `${line.productName}: expedido acumulado (${formatProductionQty(cumulative)}) acima do encomendado (${formatProductionQty(line.orderedQty)})`
      );
    } else if (line.producedQty > 0 && cumulative > line.producedQty) {
      reasons.push(
        `${line.productName}: expedido acumulado (${formatProductionQty(cumulative)}) acima do produzido (${formatProductionQty(line.producedQty)})`
      );
    }
  }

  const uniqueReasons = Array.from(new Set(reasons));
  return {
    hasDivergence: uniqueReasons.length > 0,
    divergenceSummary: uniqueReasons.join(' | ').slice(0, 300),
  };
}

export function computeDashboardDispatchMetrics(
  orders: OrderRecord[],
  orderItems: OrderItemRecord[],
  clients: ClientRecord[],
  products: ProductRecord[],
  productionSheets: ProductionSheetRecord[],
  productionItems: ProductionItemRecord[],
  deliveryNotes: DeliveryNoteRecord[],
  deliveryNoteItems: DeliveryNoteItemRecord[]
): DashboardDispatchMetrics {
  const summaries = buildOrderDispatchSummaries(
    orders,
    orderItems,
    clients,
    products,
    productionSheets,
    productionItems,
    deliveryNotes,
    deliveryNoteItems
  );

  const readySummaries = summaries.filter(
    (s) => s.order.status === 'pronta_expedicao'
  );
  const activeNotes = deliveryNotes.filter((n) => n.status === 'emitida');

  const totalDispatchedQty =
    Math.round(
      activeNotes.reduce((sum, n) => sum + n.totalDispatchedQty, 0) * 100
    ) / 100;

  const pendingDispatchesCount = readySummaries.filter(
    (s) => s.dispatchState === 'pendente'
  ).length;

  const partialDispatchesCount = summaries.filter(
    (s) => s.dispatchState === 'parcial'
  ).length;

  const dispatchDivergencesCount = activeNotes.filter(
    (n) => n.hasDivergence
  ).length;

  return {
    readyOrdersCount: readySummaries.length,
    issuedNotesCount: activeNotes.length,
    totalDispatchedQty,
    pendingDispatchesCount,
    partialDispatchesCount,
    dispatchDivergencesCount,
  };
}

export function buildDeliveryNoteCsv(
  note: DeliveryNoteRecord,
  items: DeliveryNoteItemRecord[],
  createdLabel: string
): string {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines: string[] = [
    ['DOCUMENTO OPERACIONAL INTERNO — PADARIA PALÁCIO DO PÃO'].map(escape).join(';'),
    [
      'AVISO: Este documento não substitui a guia de remessa fiscal oficial emitida no ERP Primavera.',
    ]
      .map(escape)
      .join(';'),
    ['Nº Guia', note.code, 'Estado', note.status.toUpperCase(), 'Tipo', note.dispatchKind.toUpperCase()]
      .map(escape)
      .join(';'),
    [
      'Encomenda',
      note.orderCode,
      'Folha Produção',
      note.productionSheetCode || '—',
      'Data/Turno',
      `${note.orderDate} (${ORDER_SHIFT_LABELS[note.shift]})`,
    ]
      .map(escape)
      .join(';'),
    [
      'Cliente',
      note.clientName,
      'Código Cliente',
      note.clientCode || '—',
      'NIF',
      note.clientNif || '—',
    ]
      .map(escape)
      .join(';'),
    [
      'Morada',
      note.clientAddress || '—',
      'Zona / Rota',
      `${note.clientZone || '—'} / ${note.route}`,
      'Emitida em',
      createdLabel || note.issuedAtIso,
    ]
      .map(escape)
      .join(';'),
    [
      'Preparação',
      note.preparedBy,
      'Emissão',
      note.issuedBy,
      'Observações',
      note.notes || '—',
    ]
      .map(escape)
      .join(';'),
    '',
    [
      'Código Interno',
      'Ref. Primavera',
      'Descrição do Produto',
      'Unidade',
      'Qtd. Encomendada',
      'Qtd. Produzida',
      'Expedido Anteriormente',
      'Qtd. Expedida nesta Guia',
      'Dif. vs Encomendado',
      'Observações Linha',
    ]
      .map(escape)
      .join(';'),
    ...items.map((it) =>
      [
        it.internalCode,
        it.primaveraRef,
        it.productName,
        it.unit,
        formatProductionQty(it.orderedQty),
        formatProductionQty(it.producedQty),
        formatProductionQty(it.previouslyDispatchedQty),
        formatProductionQty(it.dispatchedQty),
        formatProductionQty(it.differenceFromOrdered),
        it.itemNotes || '',
      ]
        .map(escape)
        .join(';')
    ),
  ];

  return `\uFEFF${lines.join('\r\n')}`;
}
