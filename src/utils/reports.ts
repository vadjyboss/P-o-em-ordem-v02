import {
  ClientPerformanceRow,
  ClientRecord,
  CONFERENCE_STATUS_LABELS,
  DELIVERY_NOTE_STATUS_LABELS,
  DELIVERY_STATUS_LABELS,
  DeliveryConferenceItemRecord,
  DeliveryConferenceRecord,
  DeliveryItemRecord,
  DeliveryNoteItemRecord,
  DeliveryNoteRecord,
  DeliveryRecord,
  DivergenceAuditRow,
  OperationalReportDataset,
  OrderItemRecord,
  OrderRecord,
  PRODUCTION_STATUS_LABELS,
  ProductCategory,
  ProductPrimaveraReportRow,
  ProductRecord,
  ProductionItemRecord,
  ProductionSheetRecord,
  ReportDatePreset,
  ReportFilter,
  ReportTab,
  RETURN_REASON_LABELS,
  RETURN_REASON_LIST,
  RETURN_STATUS_LABELS,
  ReturnItemRecord,
  ReturnReason,
  ReturnReasonBreakdownRow,
  ReturnRecord,
  RoutePerformanceRow,
} from '../types/bakery';
import {buildOrderDispatchSummaries} from './dispatch';
import {formatProductionQty} from './production';
import {formatCurrencyCVE} from './validation';

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function pct(numerator: number, denominator: number): number {
  if (!Number.isFinite(denominator) || denominator <= 0) return 0;
  return round2((numerator / denominator) * 100);
}

export function resolveDatePresetRange(
  preset: Exclude<ReportDatePreset, 'personalizado'>,
  todayIso: string
): {dateFrom: string; dateTo: string} {
  if (preset === 'todos') {
    return {dateFrom: '', dateTo: ''};
  }
  if (preset === 'hoje') {
    return {dateFrom: todayIso, dateTo: todayIso};
  }
  const base = new Date(`${todayIso}T12:00:00Z`);
  if (Number.isNaN(base.getTime())) {
    return {dateFrom: todayIso, dateTo: todayIso};
  }
  const daysBack = preset === '7d' ? 6 : 29;
  const start = new Date(base.getTime() - daysBack * 86400000);
  return {
    dateFrom: start.toISOString().slice(0, 10),
    dateTo: todayIso,
  };
}

export function createDefaultReportFilter(): ReportFilter {
  return {
    dateFrom: '',
    dateTo: '',
    shift: 'todos',
    route: 'todas',
    clientId: 'todos',
    category: 'todas',
    search: '',
    includeTestData: true,
  };
}

interface OrderProductAgg {
  orderId: string;
  orderDate: string;
  shift: OrderRecord['shift'];
  route: string;
  clientId: string;
  clientCode: string;
  clientName: string;
  clientZone: string;
  productId: string;
  internalCode: string;
  primaveraRef: string;
  productName: string;
  category: ProductCategory;
  unit: OrderItemRecord['unit'];
  unitPrice: number;
  orderedQty: number;
  producedQty: number;
  dispatchedQty: number;
  deliveredQty: number;
  returnedQty: number;
  pendingQty: number;
  orderedValueCVE: number;
  deliveredValueCVE: number;
  returnedValueCVE: number;
  netBillableValueCVE: number;
}

function matchesSearch(text: string, query: string): boolean {
  if (!query) return true;
  return text.toLowerCase().includes(query);
}

/**
 * Computes the complete Stage 7 operational analytics dataset from live Firestore collections.
 * Zero simulated metrics: every number derives deterministically from persisted operational records.
 */
export function buildOperationalReportDataset(params: {
  clients: ClientRecord[];
  products: ProductRecord[];
  orders: OrderRecord[];
  orderItems: OrderItemRecord[];
  productionSheets: ProductionSheetRecord[];
  productionItems: ProductionItemRecord[];
  deliveryNotes: DeliveryNoteRecord[];
  deliveryNoteItems: DeliveryNoteItemRecord[];
  deliveries: DeliveryRecord[];
  deliveryItems: DeliveryItemRecord[];
  conferences: DeliveryConferenceRecord[];
  conferenceItems: DeliveryConferenceItemRecord[];
  returns: ReturnRecord[];
  returnItems: ReturnItemRecord[];
  filter: ReportFilter;
}): OperationalReportDataset {
  const {
    clients,
    products,
    orders,
    orderItems,
    productionSheets,
    productionItems,
    deliveryNotes,
    deliveryNoteItems,
    deliveries,
    deliveryItems,
    conferences,
    conferenceItems,
    returns,
    returnItems,
    filter,
  } = params;

  const clientById = new Map(clients.map((c) => [c.id, c]));
  const productById = new Map(products.map((p) => [p.id, p]));
  const query = filter.search.trim().toLowerCase();

  // Available routes across clients & orders
  const routeSet = new Set<string>();
  for (const c of clients) {
    if (c.route) routeSet.add(c.route);
  }
  for (const o of orders) {
    if (o.route) routeSet.add(o.route);
  }
  const availableRoutes = Array.from(routeSet).sort((a, b) =>
    a.localeCompare(b, 'pt')
  );

  // Full Stage 3+4 dispatch & production allocation across all active orders
  const dispatchSummaries = buildOrderDispatchSummaries(
    orders,
    orderItems,
    clients,
    products,
    productionSheets,
    productionItems,
    deliveryNotes,
    deliveryNoteItems
  );
  const dispatchByOrderId = new Map(
    dispatchSummaries.map((s) => [s.order.id, s])
  );

  // Index order items by orderId
  const orderItemsByOrderId = new Map<string, OrderItemRecord[]>();
  const orderItemPriceByKey = new Map<string, number>();
  for (const oi of orderItems) {
    const list = orderItemsByOrderId.get(oi.orderId) ?? [];
    list.push(oi);
    orderItemsByOrderId.set(oi.orderId, list);
    orderItemPriceByKey.set(`${oi.orderId}::${oi.productId}`, oi.unitPrice);
  }

  const resolveUnitPrice = (orderId: string, productId: string): number => {
    const fromOrder = orderItemPriceByKey.get(`${orderId}::${productId}`);
    if (typeof fromOrder === 'number' && Number.isFinite(fromOrder)) {
      return fromOrder;
    }
    return productById.get(productId)?.unitPrice ?? 0;
  };

  // Index deliveries, conferences, and returns per order & delivery
  const deliveriesByOrderId = new Map<string, DeliveryRecord[]>();
  for (const d of deliveries) {
    const list = deliveriesByOrderId.get(d.orderId) ?? [];
    list.push(d);
    deliveriesByOrderId.set(d.orderId, list);
  }

  const confByDeliveryId = new Map<string, DeliveryConferenceRecord>();
  for (const conf of conferences) {
    confByDeliveryId.set(conf.deliveryId, conf);
  }

  const confItemsByConfId = new Map<string, DeliveryConferenceItemRecord[]>();
  for (const ci of conferenceItems) {
    const list = confItemsByConfId.get(ci.conferenceId) ?? [];
    list.push(ci);
    confItemsByConfId.set(ci.conferenceId, list);
  }

  const deliveryItemsByDeliveryId = new Map<string, DeliveryItemRecord[]>();
  for (const di of deliveryItems) {
    const list = deliveryItemsByDeliveryId.get(di.deliveryId) ?? [];
    list.push(di);
    deliveryItemsByDeliveryId.set(di.deliveryId, list);
  }

  const returnsByDeliveryId = new Map<string, ReturnRecord[]>();
  for (const ret of returns) {
    const list = returnsByDeliveryId.get(ret.deliveryId) ?? [];
    list.push(ret);
    returnsByDeliveryId.set(ret.deliveryId, list);
  }

  const returnItemsByDeliveryId = new Map<string, ReturnItemRecord[]>();
  const returnItemsByReturnId = new Map<string, ReturnItemRecord[]>();
  for (const ri of returnItems) {
    const byDel = returnItemsByDeliveryId.get(ri.deliveryId) ?? [];
    byDel.push(ri);
    returnItemsByDeliveryId.set(ri.deliveryId, byDel);

    const byRet = returnItemsByReturnId.get(ri.returnId) ?? [];
    byRet.push(ri);
    returnItemsByReturnId.set(ri.returnId, byRet);
  }

  // Evaluate orders matching metadata filters (date, shift, route, client, testData)
  const matchesOrderScope = (order: OrderRecord): boolean => {
    if (!filter.includeTestData && order.isTestData) return false;
    if (filter.dateFrom && order.orderDate < filter.dateFrom) return false;
    if (filter.dateTo && order.orderDate > filter.dateTo) return false;
    if (filter.shift !== 'todos' && order.shift !== filter.shift) return false;
    if (filter.route !== 'todas' && order.route !== filter.route) return false;
    if (filter.clientId !== 'todos' && order.clientId !== filter.clientId) {
      return false;
    }
    return true;
  };

  const scopedOrders = orders.filter(matchesOrderScope);
  const cancelledOrders = scopedOrders.filter((o) => o.status === 'cancelada');
  const candidateActiveOrders = scopedOrders.filter(
    (o) => o.status !== 'cancelada'
  );

  // Build line-level facts per (order, product) respecting category & search filters
  const lineFacts: OrderProductAgg[] = [];
  const matchedOrderIds = new Set<string>();

  for (const order of candidateActiveOrders) {
    const client = clientById.get(order.clientId);
    const items = orderItemsByOrderId.get(order.id) ?? [];
    const dispatchSummary = dispatchByOrderId.get(order.id);
    const dispatchLineByProduct = new Map(
      (dispatchSummary?.lines ?? []).map((l) => [l.productId, l])
    );

    const orderDeliveries = deliveriesByOrderId.get(order.id) ?? [];
    const activeDeliveries = orderDeliveries.filter(
      (d) => d.status !== 'distribuicao_interrompida'
    );
    const hasStage5Deliveries = activeDeliveries.length > 0;

    // Aggregate delivered/pending/returned per productId across non-interrupted deliveries
    const deliveredByProduct = new Map<string, number>();
    const pendingByProduct = new Map<string, number>();
    const returnedByProduct = new Map<string, number>();

    for (const deliv of activeDeliveries) {
      const conf = confByDeliveryId.get(deliv.id);
      const isConfConfirmed =
        conf &&
        (conf.status === 'conferida' ||
          conf.status === 'com_divergencia' ||
          conf.status === 'retificada');

      const explicitRetByProduct = new Map<string, number>();
      for (const ri of returnItemsByDeliveryId.get(deliv.id) ?? []) {
        explicitRetByProduct.set(
          ri.productId,
          round2((explicitRetByProduct.get(ri.productId) ?? 0) + ri.returnedQty)
        );
      }

      if (isConfConfirmed && conf) {
        const cItems = confItemsByConfId.get(conf.id) ?? [];
        const seenInConf = new Set<string>();
        for (const ci of cItems) {
          seenInConf.add(ci.productId);
          deliveredByProduct.set(
            ci.productId,
            round2((deliveredByProduct.get(ci.productId) ?? 0) + ci.deliveredQty)
          );
          pendingByProduct.set(
            ci.productId,
            round2((pendingByProduct.get(ci.productId) ?? 0) + ci.pendingQty)
          );
          const retQty = Math.max(
            ci.returnedQty,
            explicitRetByProduct.get(ci.productId) ?? 0
          );
          returnedByProduct.set(
            ci.productId,
            round2((returnedByProduct.get(ci.productId) ?? 0) + retQty)
          );
        }
        for (const [prodId, retQty] of explicitRetByProduct.entries()) {
          if (!seenInConf.has(prodId)) {
            returnedByProduct.set(
              prodId,
              round2((returnedByProduct.get(prodId) ?? 0) + retQty)
            );
          }
        }
      } else {
        const dItems = deliveryItemsByDeliveryId.get(deliv.id) ?? [];
        for (const di of dItems) {
          deliveredByProduct.set(
            di.productId,
            round2((deliveredByProduct.get(di.productId) ?? 0) + di.deliveredQty)
          );
          pendingByProduct.set(
            di.productId,
            round2((pendingByProduct.get(di.productId) ?? 0) + di.pendingQty)
          );
        }
        for (const [prodId, retQty] of explicitRetByProduct.entries()) {
          returnedByProduct.set(
            prodId,
            round2((returnedByProduct.get(prodId) ?? 0) + retQty)
          );
        }
      }
    }

    const orderMatchesOrderText = matchesSearch(
      `${order.code} ${order.clientCode} ${order.clientName} ${order.route} ${client?.zone ?? order.clientZone}`,
      query
    );

    for (const oi of items) {
      const catalog = productById.get(oi.productId);
      const category = oi.category || catalog?.category || 'Pão Tradicional';
      if (filter.category !== 'todas' && category !== filter.category) {
        continue;
      }

      const internalCode = oi.internalCode || catalog?.internalCode || '—';
      const primaveraRef = oi.primaveraRef || catalog?.primaveraRef || '—';

      const lineMatchesSearch =
        orderMatchesOrderText ||
        matchesSearch(
          `${oi.productName} ${internalCode} ${primaveraRef} ${category}`,
          query
        );
      if (!lineMatchesSearch) continue;

      matchedOrderIds.add(order.id);

      const dLine = dispatchLineByProduct.get(oi.productId);
      const orderedQty = round2(oi.orderedQty);
      const producedQty = dLine?.hasProductionRecord
        ? round2(dLine.producedQty)
        : round2(oi.producedQty);
      const dispatchedQty =
        dLine && dLine.previouslyDispatchedQty > 0
          ? round2(dLine.previouslyDispatchedQty)
          : round2(oi.dispatchedQty);

      const deliveredQty = hasStage5Deliveries
        ? round2(deliveredByProduct.get(oi.productId) ?? 0)
        : round2(oi.deliveredQty);
      const returnedQty = round2(returnedByProduct.get(oi.productId) ?? 0);
      const pendingQty = hasStage5Deliveries
        ? round2(pendingByProduct.get(oi.productId) ?? 0)
        : dispatchedQty > 0
          ? Math.max(0, round2(dispatchedQty - deliveredQty - returnedQty))
          : 0;

      const unitPrice = resolveUnitPrice(order.id, oi.productId);
      const orderedValueCVE = round2(
        oi.subtotal > 0 ? oi.subtotal : orderedQty * unitPrice
      );
      const deliveredValueCVE = round2(deliveredQty * unitPrice);
      const returnedValueCVE = round2(returnedQty * unitPrice);
      const netBillableValueCVE = Math.max(
        0,
        round2(deliveredValueCVE - returnedValueCVE)
      );

      lineFacts.push({
        orderId: order.id,
        orderDate: order.orderDate,
        shift: order.shift,
        route: order.route,
        clientId: order.clientId,
        clientCode: order.clientCode || client?.code || '—',
        clientName: order.clientName || client?.name || 'Cliente',
        clientZone: order.clientZone || client?.zone || '—',
        productId: oi.productId,
        internalCode,
        primaveraRef,
        productName: oi.productName || catalog?.name || 'Produto',
        category,
        unit: oi.unit || catalog?.unit || 'Unidade',
        unitPrice,
        orderedQty,
        producedQty,
        dispatchedQty,
        deliveredQty,
        returnedQty,
        pendingQty,
        orderedValueCVE,
        deliveredValueCVE,
        returnedValueCVE,
        netBillableValueCVE,
      });
    }
  }

  const matchedOrders = candidateActiveOrders.filter((o) =>
    matchedOrderIds.has(o.id)
  );

  // Filter deliveries, conferences, and returns tied to matchedOrders
  const matchedDeliveries = deliveries.filter((d) =>
    matchedOrderIds.has(d.orderId)
  );
  const concludedDeliveries = matchedDeliveries.filter(
    (d) =>
      d.status === 'entregue' || d.status === 'entregue_com_divergencia'
  );
  const cleanDeliveries = matchedDeliveries.filter(
    (d) => d.status === 'entregue' && !d.hasDivergence
  );
  const divergentDeliveries = matchedDeliveries.filter(
    (d) => d.status === 'entregue_com_divergencia' || d.hasDivergence
  );
  const interruptedDeliveries = matchedDeliveries.filter(
    (d) => d.status === 'distribuicao_interrompida'
  );

  const matchedDeliveryIds = new Set(matchedDeliveries.map((d) => d.id));
  const confirmedConferences = conferences.filter(
    (c) =>
      matchedDeliveryIds.has(c.deliveryId) &&
      (c.status === 'conferida' ||
        c.status === 'com_divergencia' ||
        c.status === 'retificada')
  );
  const matchedReturns = returns.filter((r) =>
    matchedDeliveryIds.has(r.deliveryId)
  );

  // Summary totals
  let totalOrderedQty = 0;
  let totalProducedQty = 0;
  let totalDispatchedQty = 0;
  let totalDeliveredQty = 0;
  let totalReturnedQty = 0;
  let totalPendingQty = 0;
  let orderedValueCVE = 0;
  let deliveredValueCVE = 0;
  let returnedValueCVE = 0;

  const clientIdsSet = new Set<string>();
  const productIdsSet = new Set<string>();

  for (const lf of lineFacts) {
    clientIdsSet.add(lf.clientId);
    productIdsSet.add(lf.productId);
    totalOrderedQty = round2(totalOrderedQty + lf.orderedQty);
    totalProducedQty = round2(totalProducedQty + lf.producedQty);
    totalDispatchedQty = round2(totalDispatchedQty + lf.dispatchedQty);
    totalDeliveredQty = round2(totalDeliveredQty + lf.deliveredQty);
    totalReturnedQty = round2(totalReturnedQty + lf.returnedQty);
    totalPendingQty = round2(totalPendingQty + lf.pendingQty);
    orderedValueCVE = round2(orderedValueCVE + lf.orderedValueCVE);
    deliveredValueCVE = round2(deliveredValueCVE + lf.deliveredValueCVE);
    returnedValueCVE = round2(returnedValueCVE + lf.returnedValueCVE);
  }

  const netBillableValueCVE = Math.max(
    0,
    round2(deliveredValueCVE - returnedValueCVE)
  );

  const summary = {
    ordersCount: matchedOrders.length,
    cancelledOrdersCount: cancelledOrders.length,
    activeClientsServedCount: clientIdsSet.size,
    activeProductsCount: productIdsSet.size,
    deliveriesCount: matchedDeliveries.length,
    concludedDeliveriesCount: concludedDeliveries.length,
    onTimeCleanDeliveriesCount: cleanDeliveries.length,
    divergentDeliveriesCount: divergentDeliveries.length,
    interruptedDeliveriesCount: interruptedDeliveries.length,
    confirmedConferencesCount: confirmedConferences.length,
    returnsCount: matchedReturns.length,
    totalOrderedQty,
    totalProducedQty,
    totalDispatchedQty,
    totalDeliveredQty,
    totalReturnedQty,
    totalPendingQty,
    fulfillmentRatePct: pct(totalDeliveredQty, totalOrderedQty),
    cleanDeliveryRatePct: pct(
      cleanDeliveries.length,
      concludedDeliveries.length
    ),
    productionVarianceQty: round2(totalProducedQty - totalOrderedQty),
    deliveryVarianceQty: round2(totalDeliveredQty - totalOrderedQty),
    orderedValueCVE,
    deliveredValueCVE,
    returnedValueCVE,
    netBillableValueCVE,
  };

  // Daily trend
  const dailyMap = new Map<
    string,
    {
      date: string;
      orderIds: Set<string>;
      orderedQty: number;
      producedQty: number;
      dispatchedQty: number;
      deliveredQty: number;
      returnedQty: number;
      orderedValueCVE: number;
      deliveredValueCVE: number;
      returnedValueCVE: number;
    }
  >();

  for (const lf of lineFacts) {
    const existing = dailyMap.get(lf.orderDate) ?? {
      date: lf.orderDate,
      orderIds: new Set<string>(),
      orderedQty: 0,
      producedQty: 0,
      dispatchedQty: 0,
      deliveredQty: 0,
      returnedQty: 0,
      orderedValueCVE: 0,
      deliveredValueCVE: 0,
      returnedValueCVE: 0,
    };
    existing.orderIds.add(lf.orderId);
    existing.orderedQty = round2(existing.orderedQty + lf.orderedQty);
    existing.producedQty = round2(existing.producedQty + lf.producedQty);
    existing.dispatchedQty = round2(existing.dispatchedQty + lf.dispatchedQty);
    existing.deliveredQty = round2(existing.deliveredQty + lf.deliveredQty);
    existing.returnedQty = round2(existing.returnedQty + lf.returnedQty);
    existing.orderedValueCVE = round2(
      existing.orderedValueCVE + lf.orderedValueCVE
    );
    existing.deliveredValueCVE = round2(
      existing.deliveredValueCVE + lf.deliveredValueCVE
    );
    existing.returnedValueCVE = round2(
      existing.returnedValueCVE + lf.returnedValueCVE
    );
    dailyMap.set(lf.orderDate, existing);
  }

  const dailyTrend = Array.from(dailyMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({
      date: d.date,
      ordersCount: d.orderIds.size,
      orderedQty: d.orderedQty,
      producedQty: d.producedQty,
      dispatchedQty: d.dispatchedQty,
      deliveredQty: d.deliveredQty,
      returnedQty: d.returnedQty,
      fulfillmentRatePct: pct(d.deliveredQty, d.orderedQty),
      orderedValueCVE: d.orderedValueCVE,
      deliveredValueCVE: d.deliveredValueCVE,
      returnedValueCVE: d.returnedValueCVE,
      netBillableValueCVE: Math.max(
        0,
        round2(d.deliveredValueCVE - d.returnedValueCVE)
      ),
    }));

  // Route performance
  const routeMap = new Map<
    string,
    {
      route: string;
      orderIds: Set<string>;
      clientIds: Set<string>;
      orderedQty: number;
      dispatchedQty: number;
      deliveredQty: number;
      returnedQty: number;
      pendingQty: number;
      orderedValueCVE: number;
      deliveredValueCVE: number;
      returnedValueCVE: number;
    }
  >();

  for (const lf of lineFacts) {
    const key = lf.route || 'Sem rota definida';
    const acc = routeMap.get(key) ?? {
      route: key,
      orderIds: new Set<string>(),
      clientIds: new Set<string>(),
      orderedQty: 0,
      dispatchedQty: 0,
      deliveredQty: 0,
      returnedQty: 0,
      pendingQty: 0,
      orderedValueCVE: 0,
      deliveredValueCVE: 0,
      returnedValueCVE: 0,
    };
    acc.orderIds.add(lf.orderId);
    acc.clientIds.add(lf.clientId);
    acc.orderedQty = round2(acc.orderedQty + lf.orderedQty);
    acc.dispatchedQty = round2(acc.dispatchedQty + lf.dispatchedQty);
    acc.deliveredQty = round2(acc.deliveredQty + lf.deliveredQty);
    acc.returnedQty = round2(acc.returnedQty + lf.returnedQty);
    acc.pendingQty = round2(acc.pendingQty + lf.pendingQty);
    acc.orderedValueCVE = round2(acc.orderedValueCVE + lf.orderedValueCVE);
    acc.deliveredValueCVE = round2(
      acc.deliveredValueCVE + lf.deliveredValueCVE
    );
    acc.returnedValueCVE = round2(acc.returnedValueCVE + lf.returnedValueCVE);
    routeMap.set(key, acc);
  }

  const routeRows: RoutePerformanceRow[] = Array.from(routeMap.values())
    .map((acc) => {
      const routeDeliveries = matchedDeliveries.filter((d) =>
        acc.orderIds.has(d.orderId)
      );
      const cleanCount = routeDeliveries.filter(
        (d) => d.status === 'entregue' && !d.hasDivergence
      ).length;
      const divCount = routeDeliveries.filter(
        (d) => d.status === 'entregue_com_divergencia' || d.hasDivergence
      ).length;
      const intCount = routeDeliveries.filter(
        (d) => d.status === 'distribuicao_interrompida'
      ).length;

      return {
        route: acc.route,
        ordersCount: acc.orderIds.size,
        clientsCount: acc.clientIds.size,
        deliveriesCount: routeDeliveries.length,
        cleanDeliveriesCount: cleanCount,
        divergentDeliveriesCount: divCount,
        interruptedDeliveriesCount: intCount,
        orderedQty: acc.orderedQty,
        dispatchedQty: acc.dispatchedQty,
        deliveredQty: acc.deliveredQty,
        returnedQty: acc.returnedQty,
        pendingQty: acc.pendingQty,
        fulfillmentRatePct: pct(acc.deliveredQty, acc.orderedQty),
        orderedValueCVE: acc.orderedValueCVE,
        deliveredValueCVE: acc.deliveredValueCVE,
        returnedValueCVE: acc.returnedValueCVE,
        netBillableValueCVE: Math.max(
          0,
          round2(acc.deliveredValueCVE - acc.returnedValueCVE)
        ),
      };
    })
    .sort((a, b) => b.netBillableValueCVE - a.netBillableValueCVE);

  // Client performance
  const clientMap = new Map<
    string,
    {
      clientId: string;
      clientCode: string;
      clientName: string;
      route: string;
      zone: string;
      orderIds: Set<string>;
      orderedQty: number;
      deliveredQty: number;
      returnedQty: number;
      pendingQty: number;
      orderedValueCVE: number;
      deliveredValueCVE: number;
      returnedValueCVE: number;
    }
  >();

  for (const lf of lineFacts) {
    const acc = clientMap.get(lf.clientId) ?? {
      clientId: lf.clientId,
      clientCode: lf.clientCode,
      clientName: lf.clientName,
      route: lf.route,
      zone: lf.clientZone,
      orderIds: new Set<string>(),
      orderedQty: 0,
      deliveredQty: 0,
      returnedQty: 0,
      pendingQty: 0,
      orderedValueCVE: 0,
      deliveredValueCVE: 0,
      returnedValueCVE: 0,
    };
    acc.orderIds.add(lf.orderId);
    acc.orderedQty = round2(acc.orderedQty + lf.orderedQty);
    acc.deliveredQty = round2(acc.deliveredQty + lf.deliveredQty);
    acc.returnedQty = round2(acc.returnedQty + lf.returnedQty);
    acc.pendingQty = round2(acc.pendingQty + lf.pendingQty);
    acc.orderedValueCVE = round2(acc.orderedValueCVE + lf.orderedValueCVE);
    acc.deliveredValueCVE = round2(
      acc.deliveredValueCVE + lf.deliveredValueCVE
    );
    acc.returnedValueCVE = round2(acc.returnedValueCVE + lf.returnedValueCVE);
    clientMap.set(lf.clientId, acc);
  }

  const orderById = new Map(matchedOrders.map((o) => [o.id, o]));
  const clientRows: ClientPerformanceRow[] = Array.from(clientMap.values())
    .map((acc) => {
      const divergentOrdersCount = Array.from(acc.orderIds).filter((oid) => {
        const ord = orderById.get(oid);
        return (
          ord?.hasDivergence || ord?.status === 'entregue_com_divergencia'
        );
      }).length;
      const clientReturnsCount = matchedReturns.filter(
        (r) => r.clientId === acc.clientId
      ).length;

      return {
        clientId: acc.clientId,
        clientCode: acc.clientCode,
        clientName: acc.clientName,
        route: acc.route,
        zone: acc.zone,
        ordersCount: acc.orderIds.size,
        divergentOrdersCount,
        returnsCount: clientReturnsCount,
        orderedQty: acc.orderedQty,
        deliveredQty: acc.deliveredQty,
        returnedQty: acc.returnedQty,
        pendingQty: acc.pendingQty,
        fulfillmentRatePct: pct(acc.deliveredQty, acc.orderedQty),
        orderedValueCVE: acc.orderedValueCVE,
        deliveredValueCVE: acc.deliveredValueCVE,
        returnedValueCVE: acc.returnedValueCVE,
        netBillableValueCVE: Math.max(
          0,
          round2(acc.deliveredValueCVE - acc.returnedValueCVE)
        ),
      };
    })
    .sort((a, b) => b.netBillableValueCVE - a.netBillableValueCVE);

  // Product & Primavera Reference breakdown
  const productMap = new Map<
    string,
    {
      productId: string;
      internalCode: string;
      primaveraRef: string;
      productName: string;
      category: ProductCategory;
      unit: OrderItemRecord['unit'];
      unitPriceCVE: number;
      orderIds: Set<string>;
      orderedQty: number;
      producedQty: number;
      dispatchedQty: number;
      deliveredQty: number;
      returnedQty: number;
      pendingQty: number;
      orderedValueCVE: number;
      deliveredValueCVE: number;
      returnedValueCVE: number;
    }
  >();

  for (const lf of lineFacts) {
    const acc = productMap.get(lf.productId) ?? {
      productId: lf.productId,
      internalCode: lf.internalCode,
      primaveraRef: lf.primaveraRef,
      productName: lf.productName,
      category: lf.category,
      unit: lf.unit,
      unitPriceCVE: lf.unitPrice,
      orderIds: new Set<string>(),
      orderedQty: 0,
      producedQty: 0,
      dispatchedQty: 0,
      deliveredQty: 0,
      returnedQty: 0,
      pendingQty: 0,
      orderedValueCVE: 0,
      deliveredValueCVE: 0,
      returnedValueCVE: 0,
    };
    acc.orderIds.add(lf.orderId);
    acc.orderedQty = round2(acc.orderedQty + lf.orderedQty);
    acc.producedQty = round2(acc.producedQty + lf.producedQty);
    acc.dispatchedQty = round2(acc.dispatchedQty + lf.dispatchedQty);
    acc.deliveredQty = round2(acc.deliveredQty + lf.deliveredQty);
    acc.returnedQty = round2(acc.returnedQty + lf.returnedQty);
    acc.pendingQty = round2(acc.pendingQty + lf.pendingQty);
    acc.orderedValueCVE = round2(acc.orderedValueCVE + lf.orderedValueCVE);
    acc.deliveredValueCVE = round2(
      acc.deliveredValueCVE + lf.deliveredValueCVE
    );
    acc.returnedValueCVE = round2(acc.returnedValueCVE + lf.returnedValueCVE);
    productMap.set(lf.productId, acc);
  }

  const primaveraRows: ProductPrimaveraReportRow[] = Array.from(
    productMap.values()
  )
    .map((acc) => ({
      productId: acc.productId,
      internalCode: acc.internalCode,
      primaveraRef: acc.primaveraRef,
      productName: acc.productName,
      category: acc.category,
      unit: acc.unit,
      unitPriceCVE:
        acc.orderedQty > 0
          ? round2(acc.orderedValueCVE / acc.orderedQty)
          : acc.unitPriceCVE,
      ordersCount: acc.orderIds.size,
      orderedQty: acc.orderedQty,
      producedQty: acc.producedQty,
      dispatchedQty: acc.dispatchedQty,
      deliveredQty: acc.deliveredQty,
      returnedQty: acc.returnedQty,
      pendingQty: acc.pendingQty,
      productionDiffQty: round2(acc.producedQty - acc.orderedQty),
      deliveryDiffQty: round2(acc.deliveredQty - acc.orderedQty),
      orderedValueCVE: acc.orderedValueCVE,
      deliveredValueCVE: acc.deliveredValueCVE,
      returnedValueCVE: acc.returnedValueCVE,
      netBillableValueCVE: Math.max(
        0,
        round2(acc.deliveredValueCVE - acc.returnedValueCVE)
      ),
    }))
    .sort((a, b) => b.netBillableValueCVE - a.netBillableValueCVE);

  // Return reasons breakdown (respecting category/search when active)
  const reasonMap = new Map<
    ReturnReason,
    {occurrences: number; qty: number; valueCVE: number}
  >();
  for (const r of RETURN_REASON_LIST) {
    reasonMap.set(r, {occurrences: 0, qty: 0, valueCVE: 0});
  }

  let totalReasonsQty = 0;
  for (const ret of matchedReturns) {
    const rItems = returnItemsByReturnId.get(ret.id) ?? [];
    const matchingItems = rItems.filter((ri) => {
      if (filter.category !== 'todas' && ri.category !== filter.category) {
        return false;
      }
      if (
        query &&
        !matchesSearch(
          `${ret.code} ${ret.clientName} ${ret.route} ${ri.productName} ${ri.primaveraRef} ${ri.internalCode}`,
          query
        )
      ) {
        return false;
      }
      return true;
    });

    if (matchingItems.length === 0 && (filter.category !== 'todas' || query)) {
      continue;
    }

    const bucket = reasonMap.get(ret.reason) ?? {
      occurrences: 0,
      qty: 0,
      valueCVE: 0,
    };
    bucket.occurrences += 1;
    if (matchingItems.length > 0) {
      for (const ri of matchingItems) {
        const price = resolveUnitPrice(ret.orderId, ri.productId);
        bucket.qty = round2(bucket.qty + ri.returnedQty);
        bucket.valueCVE = round2(bucket.valueCVE + ri.returnedQty * price);
      }
    } else {
      bucket.qty = round2(bucket.qty + ret.totalReturnedQty);
    }
    reasonMap.set(ret.reason, bucket);
  }

  for (const bucket of reasonMap.values()) {
    totalReasonsQty = round2(totalReasonsQty + bucket.qty);
  }

  const returnReasonRows: ReturnReasonBreakdownRow[] = RETURN_REASON_LIST.map(
    (reason) => {
      const b = reasonMap.get(reason) ?? {occurrences: 0, qty: 0, valueCVE: 0};
      return {
        reason,
        label: RETURN_REASON_LABELS[reason],
        occurrences: b.occurrences,
        totalReturnedQty: b.qty,
        estimatedValueCVE: b.valueCVE,
        sharePct: pct(b.qty, totalReasonsQty),
      };
    }
  )
    .filter((row) => row.occurrences > 0 || row.totalReturnedQty > 0)
    .sort((a, b) => b.totalReturnedQty - a.totalReturnedQty);

  // Unified Divergence & Return Audit Trail
  const divergenceRows: DivergenceAuditRow[] = [];

  for (const sheet of productionSheets) {
    if (!filter.includeTestData && sheet.isTestData) continue;
    if (filter.dateFrom && sheet.productionDate < filter.dateFrom) continue;
    if (filter.dateTo && sheet.productionDate > filter.dateTo) continue;
    if (filter.shift !== 'todos' && sheet.shift !== filter.shift) continue;
    if (
      filter.route !== 'todas' &&
      sheet.routeScope !== 'Todas as rotas' &&
      sheet.routeScope !== filter.route
    ) {
      continue;
    }
    const sheetDiff = round2(sheet.totalProducedQty - sheet.totalPlannedQty);
    if (sheet.status !== 'com_divergencia' && sheetDiff === 0) {
      continue;
    }
    if (
      query &&
      !matchesSearch(`${sheet.code} ${sheet.routeScope} ${sheet.notes}`, query)
    ) {
      continue;
    }
    divergenceRows.push({
      id: `prod_${sheet.id}`,
      source: 'producao',
      sourceLabel: 'Produção',
      code: sheet.code,
      date: sheet.productionDate,
      clientName: 'Folha consolidada',
      route: sheet.routeScope,
      statusLabel: PRODUCTION_STATUS_LABELS[sheet.status],
      summary:
        sheet.notes ||
        `Diferença apurada na produção: ${sheetDiff > 0 ? '+' : ''}${formatProductionQty(sheetDiff)}`,
      impactQty: Math.abs(sheetDiff),
      impactValueCVE: 0,
    });
  }

  for (const note of deliveryNotes) {
    if (!matchedOrderIds.has(note.orderId)) continue;
    if (
      !note.hasDivergence &&
      note.status !== 'anulada' &&
      note.status !== 'retificada'
    ) {
      continue;
    }
    divergenceRows.push({
      id: `note_${note.id}`,
      source: 'expedicao',
      sourceLabel: 'Expedição',
      code: note.code,
      date: note.orderDate,
      clientName: note.clientName,
      route: note.route,
      statusLabel: DELIVERY_NOTE_STATUS_LABELS[note.status],
      summary:
        note.divergenceSummary ||
        note.cancellationReason ||
        'Divergência na guia de remessa',
      impactQty: Math.abs(note.totalDispatchedQty - note.totalOrderedQty),
      impactValueCVE: 0,
    });
  }

  for (const deliv of matchedDeliveries) {
    if (
      !deliv.hasDivergence &&
      deliv.status !== 'entregue_com_divergencia' &&
      deliv.status !== 'distribuicao_interrompida'
    ) {
      continue;
    }
    divergenceRows.push({
      id: `del_${deliv.id}`,
      source: 'entrega',
      sourceLabel: 'Distribuição',
      code: deliv.code,
      date: deliv.orderDate,
      clientName: deliv.clientName,
      route: deliv.route,
      statusLabel: DELIVERY_STATUS_LABELS[deliv.status],
      summary:
        deliv.divergenceSummary ||
        deliv.interruptionReason ||
        'Ocorrência registada na distribuição',
      impactQty: round2(deliv.totalPendingQty),
      impactValueCVE: 0,
    });
  }

  for (const conf of confirmedConferences) {
    if (!conf.hasDivergence && conf.status !== 'com_divergencia') continue;
    divergenceRows.push({
      id: `conf_${conf.id}`,
      source: 'conferencia',
      sourceLabel: 'Conferência',
      code: conf.code,
      date: conf.orderDate,
      clientName: conf.clientName,
      route: conf.route,
      statusLabel: CONFERENCE_STATUS_LABELS[conf.status],
      summary:
        conf.divergenceSummary ||
        conf.lastRectificationReason ||
        'Divergência confirmada em conferência',
      impactQty: round2(
        Math.abs(conf.totalDifferenceQty) + conf.totalReturnedQty
      ),
      impactValueCVE: 0,
    });
  }

  for (const ret of matchedReturns) {
    const rItems = returnItemsByReturnId.get(ret.id) ?? [];
    let estVal = 0;
    for (const ri of rItems) {
      estVal = round2(
        estVal + ri.returnedQty * resolveUnitPrice(ret.orderId, ri.productId)
      );
    }
    const linkedOrderDate =
      orderById.get(ret.orderId)?.orderDate ?? ret.returnedAt.slice(0, 10);
    divergenceRows.push({
      id: `ret_${ret.id}`,
      source: 'devolucao',
      sourceLabel: 'Devolução',
      code: ret.code,
      date: linkedOrderDate,
      clientName: ret.clientName,
      route: ret.route,
      statusLabel: `${RETURN_STATUS_LABELS[ret.status]} · ${RETURN_REASON_LABELS[ret.reason]}`,
      summary: ret.notes || ret.lastRectificationReason || RETURN_REASON_LABELS[ret.reason],
      impactQty: round2(ret.totalReturnedQty),
      impactValueCVE: estVal,
    });
  }

  divergenceRows.sort((a, b) => {
    const d = b.date.localeCompare(a.date);
    return d !== 0 ? d : b.code.localeCompare(a.code, 'pt');
  });

  return {
    summary,
    dailyTrend,
    routeRows,
    clientRows,
    primaveraRows,
    returnReasonRows,
    divergenceRows,
    availableRoutes,
  };
}

function escapeCsvCell(value: string | number): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '0';
  }
  let safe = String(value ?? '');
  if (/^[=+\-@]/.test(safe)) {
    safe = `'${safe}`;
  }
  if (/[",;\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function toCsvLines(
  headers: string[],
  rows: Array<Array<string | number>>,
  delimiter: ';' | ',' = ';'
): string {
  const lines = [
    headers.map(escapeCsvCell).join(delimiter),
    ...rows.map((row) => row.map(escapeCsvCell).join(delimiter)),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

export function buildPrimaveraExportCsv(
  dataset: OperationalReportDataset,
  filter: ReportFilter,
  options?: {
    delimiter?: ';' | ',';
    companyCode?: string;
    defaultVatRate?: number;
  }
): string {
  const delimiter = options?.delimiter ?? ';';
  const periodLabel =
    filter.dateFrom || filter.dateTo
      ? `${filter.dateFrom || '...'} a ${filter.dateTo || '...'}`
      : 'Todos os períodos';

  const includeCompanyMeta = Boolean(options?.companyCode);
  const headers = [
    ...(includeCompanyMeta ? ['Empresa Primavera', 'IVA Padrão (%)'] : []),
    'Período',
    'Ref. Primavera',
    'Código Interno',
    'Produto',
    'Categoria',
    'Unidade',
    'Preço Unit. (CVE)',
    'Nº Encomendas',
    'Qtd Encomendada',
    'Qtd Produzida',
    'Qtd Expedida',
    'Qtd Entregue',
    'Qtd Devolvida',
    'Qtd Pendente',
    'Valor Encomendado (CVE)',
    'Valor Entregue (CVE)',
    'Valor Devolvido (CVE)',
    'Valor Líquido Faturável (CVE)',
  ];

  const rows = dataset.primaveraRows.map((r) => [
    ...(includeCompanyMeta
      ? [options?.companyCode ?? '', options?.defaultVatRate ?? 15]
      : []),
    periodLabel,
    r.primaveraRef,
    r.internalCode,
    r.productName,
    r.category,
    r.unit,
    r.unitPriceCVE,
    r.ordersCount,
    r.orderedQty,
    r.producedQty,
    r.dispatchedQty,
    r.deliveredQty,
    r.returnedQty,
    r.pendingQty,
    r.orderedValueCVE,
    r.deliveredValueCVE,
    r.returnedValueCVE,
    r.netBillableValueCVE,
  ]);

  return toCsvLines(headers, rows, delimiter);
}

export function buildOperationalReportCsv(
  tab: ReportTab,
  dataset: OperationalReportDataset,
  filter: ReportFilter,
  options?: {
    delimiter?: ';' | ',';
    companyCode?: string;
    defaultVatRate?: number;
  }
): {filename: string; csv: string} {
  const delimiter = options?.delimiter ?? ';';
  const suffix =
    filter.dateFrom && filter.dateTo
      ? `${filter.dateFrom}_${filter.dateTo}`
      : filter.dateFrom || filter.dateTo || 'completo';

  if (tab === 'primavera') {
    return {
      filename: `pao_em_ordem_primavera_${suffix}.csv`,
      csv: buildPrimaveraExportCsv(dataset, filter, options),
    };
  }

  if (tab === 'rotas') {
    const headers = [
      'Rota',
      'Encomendas',
      'Clientes',
      'Distribuições',
      'Conformes',
      'Com Divergência',
      'Interrompidas',
      'Qtd Encomendada',
      'Qtd Expedida',
      'Qtd Entregue',
      'Qtd Devolvida',
      'Qtd Pendente',
      'Cumprimento (%)',
      'Volume Entregue (CVE)',
      'Volume Devolvido (CVE)',
      'Volume Líquido (CVE)',
    ];
    const rows = dataset.routeRows.map((r) => [
      r.route,
      r.ordersCount,
      r.clientsCount,
      r.deliveriesCount,
      r.cleanDeliveriesCount,
      r.divergentDeliveriesCount,
      r.interruptedDeliveriesCount,
      r.orderedQty,
      r.dispatchedQty,
      r.deliveredQty,
      r.returnedQty,
      r.pendingQty,
      r.fulfillmentRatePct,
      r.deliveredValueCVE,
      r.returnedValueCVE,
      r.netBillableValueCVE,
    ]);
    return {
      filename: `pao_em_ordem_rotas_${suffix}.csv`,
      csv: toCsvLines(headers, rows, delimiter),
    };
  }

  if (tab === 'clientes') {
    const headers = [
      'Código Cliente',
      'Cliente',
      'Rota',
      'Zona',
      'Encomendas',
      'Divergências',
      'Devoluções',
      'Qtd Encomendada',
      'Qtd Entregue',
      'Qtd Devolvida',
      'Qtd Pendente',
      'Cumprimento (%)',
      'Valor Encomendado (CVE)',
      'Valor Entregue (CVE)',
      'Valor Devolvido (CVE)',
      'Valor Líquido (CVE)',
    ];
    const rows = dataset.clientRows.map((c) => [
      c.clientCode,
      c.clientName,
      c.route,
      c.zone,
      c.ordersCount,
      c.divergentOrdersCount,
      c.returnsCount,
      c.orderedQty,
      c.deliveredQty,
      c.returnedQty,
      c.pendingQty,
      c.fulfillmentRatePct,
      c.orderedValueCVE,
      c.deliveredValueCVE,
      c.returnedValueCVE,
      c.netBillableValueCVE,
    ]);
    return {
      filename: `pao_em_ordem_clientes_${suffix}.csv`,
      csv: toCsvLines(headers, rows, delimiter),
    };
  }

  if (tab === 'desvios') {
    const headers = [
      'Origem',
      'Código',
      'Data',
      'Cliente / Âmbito',
      'Rota',
      'Estado / Motivo',
      'Resumo',
      'Qtd Impacto',
      'Valor Impacto (CVE)',
    ];
    const rows = dataset.divergenceRows.map((d) => [
      d.sourceLabel,
      d.code,
      d.date,
      d.clientName,
      d.route,
      d.statusLabel,
      d.summary,
      d.impactQty,
      d.impactValueCVE,
    ]);
    return {
      filename: `pao_em_ordem_desvios_${suffix}.csv`,
      csv: toCsvLines(headers, rows, delimiter),
    };
  }

  // Default: Resumo diário
  const headers = [
    'Data',
    'Encomendas',
    'Qtd Encomendada',
    'Qtd Produzida',
    'Qtd Expedida',
    'Qtd Entregue',
    'Qtd Devolvida',
    'Cumprimento (%)',
    'Valor Encomendado (CVE)',
    'Valor Entregue (CVE)',
    'Valor Devolvido (CVE)',
    'Valor Líquido (CVE)',
  ];
  const rows = dataset.dailyTrend.map((d) => [
    d.date,
    d.ordersCount,
    d.orderedQty,
    d.producedQty,
    d.dispatchedQty,
    d.deliveredQty,
    d.returnedQty,
    d.fulfillmentRatePct,
    d.orderedValueCVE,
    d.deliveredValueCVE,
    d.returnedValueCVE,
    d.netBillableValueCVE,
  ]);
  return {
    filename: `pao_em_ordem_resumo_${suffix}.csv`,
    csv: toCsvLines(headers, rows, delimiter),
  };
}

export function formatReportCurrency(value: number): string {
  return formatCurrencyCVE(value);
}
