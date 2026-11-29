import {
  ConferenceLineInput,
  ConferenceRowSummary,
  ConferenceStatus,
  DashboardConferenceMetrics,
  DeliveryConferenceItemRecord,
  DeliveryConferenceRecord,
  DeliveryItemRecord,
  DeliveryRecord,
  isDeliveryConcluded,
  ReturnItemRecord,
  ReturnRecord,
} from '../types/bakery';
import {formatProductionQty} from './production';
import {normalizeProductionQty} from './validation';

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

/**
 * Generates sequential conference code in CONF-AAAA-NNN format.
 */
export function suggestNextConferenceCode(
  existingConferences: Pick<DeliveryConferenceRecord, 'code'>[],
  year = new Date().getFullYear()
): string {
  const prefix = `CONF-${year}-`;
  let maxNum = 0;
  for (const c of existingConferences) {
    const code = c.code.trim().toUpperCase();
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
 * Generates sequential return code in DEV-AAAA-NNN format.
 */
export function suggestNextReturnCode(
  existingReturns: Pick<ReturnRecord, 'code'>[],
  year = new Date().getFullYear()
): string {
  const prefix = `DEV-${year}-`;
  let maxNum = 0;
  for (const r of existingReturns) {
    const code = r.code.trim().toUpperCase();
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
 * Computes conference line-item quantities strictly distinguishing
 * undelivered/pending quantity from explicitly returned quantity.
 * Negative/pending delivery difference is NEVER treated automatically as returned.
 */
export function computeConferenceLineQuantities(
  dispatchedQty: number,
  deliveredQty: number,
  returnedQty: number
): {
  dispatchedQty: number;
  deliveredQty: number;
  returnedQty: number;
  pendingQty: number;
  differenceQty: number;
} {
  const cleanDispatched = Math.max(0, round2(dispatchedQty));
  const cleanDelivered = Math.max(0, round2(deliveredQty));
  const cleanReturned = Math.max(0, round2(returnedQty));

  const differenceQty = round2(cleanDelivered - cleanDispatched);
  const pendingQty = Math.max(
    0,
    round2(cleanDispatched - cleanDelivered - cleanReturned)
  );

  return {
    dispatchedQty: cleanDispatched,
    deliveredQty: cleanDelivered,
    returnedQty: cleanReturned,
    pendingQty,
    differenceQty,
  };
}

/**
 * Evaluates a set of conference lines to compute totals, divergence summary,
 * and resulting status upon confirmation or rectification.
 */
export function evaluateConferenceOutcome(
  lines: ConferenceLineInput[],
  overLimitAuthorized: boolean,
  mode: 'draft' | 'confirm' | 'rectify'
): {
  status: Exclude<ConferenceStatus, 'pendente'>;
  hasDivergence: boolean;
  divergenceSummary: string;
  totalDispatchedQty: number;
  totalDeliveredQty: number;
  totalReturnedQty: number;
  totalPendingQty: number;
  totalDifferenceQty: number;
} {
  let totalDispatchedQty = 0;
  let totalDeliveredQty = 0;
  let totalReturnedQty = 0;
  let totalPendingQty = 0;
  let totalDifferenceQty = 0;
  const reasons: string[] = [];

  if (overLimitAuthorized) {
    reasons.push('Conferência autorizada acima do expedido');
  }

  let anyLineDivergence = false;

  for (const line of lines) {
    const dispatched = Math.max(0, round2(line.dispatchedQty));
    const delivered = normalizeProductionQty(line.deliveredQty, line.unit);
    const returned = normalizeProductionQty(line.returnedQty, line.unit);
    const calc = computeConferenceLineQuantities(dispatched, delivered, returned);

    totalDispatchedQty = round2(totalDispatchedQty + calc.dispatchedQty);
    totalDeliveredQty = round2(totalDeliveredQty + calc.deliveredQty);
    totalReturnedQty = round2(totalReturnedQty + calc.returnedQty);
    totalPendingQty = round2(totalPendingQty + calc.pendingQty);
    totalDifferenceQty = round2(totalDifferenceQty + calc.differenceQty);

    if (calc.differenceQty !== 0 || calc.returnedQty > 0 || line.overLimitAuthorized) {
      anyLineDivergence = true;
      const parts: string[] = [];
      if (calc.differenceQty !== 0) {
        parts.push(
          `entregue ${formatProductionQty(calc.deliveredQty)}/${formatProductionQty(calc.dispatchedQty)}`
        );
      }
      if (calc.returnedQty > 0) {
        parts.push(`devolvido ${formatProductionQty(calc.returnedQty)}`);
      }
      reasons.push(`${line.productName}: ${parts.join(', ')}`);
    }
  }

  const hasDivergence = anyLineDivergence || overLimitAuthorized;

  let status: Exclude<ConferenceStatus, 'pendente'>;
  if (mode === 'draft') {
    status = 'em_conferencia';
  } else if (mode === 'rectify') {
    status = 'retificada';
  } else {
    status = hasDivergence ? 'com_divergencia' : 'conferida';
  }

  const divergenceSummary = hasDivergence
    ? (
        Array.from(new Set(reasons)).join(' | ').trim() ||
        'Divergência identificada na conferência'
      ).slice(0, 300)
    : '';

  return {
    status,
    hasDivergence,
    divergenceSummary,
    totalDispatchedQty,
    totalDeliveredQty,
    totalReturnedQty,
    totalPendingQty,
    totalDifferenceQty,
  };
}

/**
 * Checks whether a distribution is in a valid Stage 5 concluded status
 * to permit final conference confirmation.
 */
export function getConferenceConfirmationEligibility(
  delivery: Pick<DeliveryRecord, 'status' | 'code'>
): {
  canConfirmFinal: boolean;
  blockReason: string;
} {
  if (isDeliveryConcluded(delivery.status)) {
    return {canConfirmFinal: true, blockReason: ''};
  }
  return {
    canConfirmFinal: false,
    blockReason: `A distribuição ${delivery.code} ainda não está concluída no Stage 5 (estado atual: ${delivery.status}). Conclua a entrega como "Entregue" ou "Entregue com divergência" antes da confirmação final.`,
  };
}

/**
 * Builds unified conference rows for all distributions, pairing each delivery
 * with its persisted conference (if any), delivery items, conference items,
 * and registered return records.
 */
export function buildConferenceRowSummaries(
  deliveries: DeliveryRecord[],
  deliveryItems: DeliveryItemRecord[],
  conferences: DeliveryConferenceRecord[],
  conferenceItems: DeliveryConferenceItemRecord[],
  returns: ReturnRecord[],
  returnItems: ReturnItemRecord[]
): ConferenceRowSummary[] {
  const confByDeliveryId = new Map<string, DeliveryConferenceRecord>();
  for (const conf of conferences) {
    confByDeliveryId.set(conf.deliveryId, conf);
  }

  const delivItemsByDeliveryId = new Map<string, DeliveryItemRecord[]>();
  for (const item of deliveryItems) {
    const list = delivItemsByDeliveryId.get(item.deliveryId) ?? [];
    list.push(item);
    delivItemsByDeliveryId.set(item.deliveryId, list);
  }

  const confItemsByConfId = new Map<string, DeliveryConferenceItemRecord[]>();
  for (const item of conferenceItems) {
    const list = confItemsByConfId.get(item.conferenceId) ?? [];
    list.push(item);
    confItemsByConfId.set(item.conferenceId, list);
  }

  const returnsByDeliveryId = new Map<string, ReturnRecord[]>();
  for (const ret of returns) {
    const list = returnsByDeliveryId.get(ret.deliveryId) ?? [];
    list.push(ret);
    returnsByDeliveryId.set(ret.deliveryId, list);
  }

  const returnedQtyByDeliveryId = new Map<string, number>();
  for (const ri of returnItems) {
    returnedQtyByDeliveryId.set(
      ri.deliveryId,
      round2((returnedQtyByDeliveryId.get(ri.deliveryId) ?? 0) + ri.returnedQty)
    );
  }

  return deliveries.map((delivery) => {
    const conference = confByDeliveryId.get(delivery.id) ?? null;
    const dItems = delivItemsByDeliveryId.get(delivery.id) ?? [];
    const cItems = conference ? (confItemsByConfId.get(conference.id) ?? []) : [];
    const dReturns = returnsByDeliveryId.get(delivery.id) ?? [];
    const registeredReturnedFromEvents =
      returnedQtyByDeliveryId.get(delivery.id) ?? 0;

    const effectiveStatus: ConferenceStatus = conference
      ? conference.status
      : 'pendente';

    const totalDispatchedQty = conference
      ? conference.totalDispatchedQty
      : delivery.totalDispatchedQty;
    const totalDeliveredQty = conference
      ? conference.totalDeliveredQty
      : delivery.totalDeliveredQty;
    const totalReturnedQty = conference
      ? Math.max(conference.totalReturnedQty, registeredReturnedFromEvents)
      : registeredReturnedFromEvents;
    const totalPendingQty = conference
      ? conference.totalPendingQty
      : delivery.totalPendingQty;
    const totalDifferenceQty = conference
      ? conference.totalDifferenceQty
      : round2(delivery.totalDeliveredQty - delivery.totalDispatchedQty);

    const {canConfirmFinal, blockReason} =
      getConferenceConfirmationEligibility(delivery);

    return {
      delivery,
      conference,
      effectiveStatus,
      deliveryItems: dItems,
      conferenceItems: cItems,
      deliveryReturns: dReturns,
      totalDispatchedQty,
      totalDeliveredQty,
      totalReturnedQty,
      totalPendingQty,
      totalDifferenceQty,
      canConfirmFinal,
      confirmBlockReason: blockReason,
    };
  });
}

/**
 * Computes the 4 real-time Stage 6 KPIs for DashboardView from Firestore records.
 */
export function computeDashboardConferenceMetrics(
  deliveries: DeliveryRecord[],
  conferences: DeliveryConferenceRecord[],
  returns: ReturnRecord[]
): DashboardConferenceMetrics {
  const confByDeliveryId = new Map<string, DeliveryConferenceRecord>();
  for (const conf of conferences) {
    confByDeliveryId.set(conf.deliveryId, conf);
  }

  // Pending conferences: active or concluded deliveries without a confirmed conference
  // (either no conference record yet or still in draft `em_conferencia`).
  const pendingConferencesCount = deliveries.filter((d) => {
    if (d.status === 'distribuicao_interrompida') return false;
    const conf = confByDeliveryId.get(d.id);
    return !conf || conf.status === 'em_conferencia';
  }).length;

  const completedConferencesCount = conferences.filter(
    (c) =>
      c.status === 'conferida' ||
      c.status === 'com_divergencia' ||
      c.status === 'retificada'
  ).length;

  const divergentConferencesCount = conferences.filter(
    (c) =>
      c.status === 'com_divergencia' ||
      (c.hasDivergence &&
        (c.status === 'conferida' || c.status === 'retificada'))
  ).length;

  const totalReturnedProductsQty = round2(
    returns.reduce((sum, r) => sum + r.totalReturnedQty, 0)
  );

  return {
    pendingConferencesCount,
    completedConferencesCount,
    divergentConferencesCount,
    totalReturnedProductsQty,
  };
}
