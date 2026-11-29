import {
  ClientRecord,
  DashboardDeliveryMetrics,
  DELIVERY_DIVERGENCE_REASON_LABELS,
  DeliveryItemRecord,
  DeliveryLineRecordInput,
  DeliveryNoteDistributionLineSummary,
  DeliveryNoteDistributionSummary,
  DeliveryNoteItemRecord,
  DeliveryNoteRecord,
  DeliveryRecord,
  DeliveryStatus,
} from '../types/bakery';
import {formatProductionQty} from './production';
import {normalizeProductionQty} from './validation';

/**
 * Generates sequential unique distribution numbering in DIST-AAAA-NNN format.
 */
export function suggestNextDeliveryCode(
  existingDeliveries: Pick<DeliveryRecord, 'code'>[],
  year = new Date().getFullYear()
): string {
  const prefix = `DIST-${year}-`;
  let maxNum = 0;
  for (const d of existingDeliveries) {
    const code = d.code.trim().toUpperCase();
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
 * Calculates pending (undelivered) quantity on an item without classifying it as a return.
 */
export function computePendingQty(
  dispatchedQty: number,
  deliveredQty: number
): number {
  const cleanDispatched = Number.isFinite(dispatchedQty) ? Math.max(0, dispatchedQty) : 0;
  const cleanDelivered = Number.isFinite(deliveredQty) ? Math.max(0, deliveredQty) : 0;
  return Math.max(0, Math.round((cleanDispatched - cleanDelivered) * 100) / 100);
}

/**
 * Builds distribution eligibility and remaining quantities for each delivery note.
 * Blocks annulled/rectified notes and prevents double-distributing the same dispatched quantities.
 */
export function buildDeliveryNoteDistributionSummaries(
  deliveryNotes: DeliveryNoteRecord[],
  deliveryNoteItems: DeliveryNoteItemRecord[],
  deliveries: DeliveryRecord[],
  deliveryItems: DeliveryItemRecord[],
  clients: ClientRecord[] = []
): DeliveryNoteDistributionSummary[] {
  const clientById = new Map(clients.map((c) => [c.id, c]));

  const noteItemsByNoteId = new Map<string, DeliveryNoteItemRecord[]>();
  for (const item of deliveryNoteItems) {
    const list = noteItemsByNoteId.get(item.noteId) ?? [];
    list.push(item);
    noteItemsByNoteId.set(item.noteId, list);
  }

  const deliveriesByNoteId = new Map<string, DeliveryRecord[]>();
  for (const deliv of deliveries) {
    const list = deliveriesByNoteId.get(deliv.deliveryNoteId) ?? [];
    list.push(deliv);
    deliveriesByNoteId.set(deliv.deliveryNoteId, list);
  }

  // Only count previously delivered qty from interrupted deliveries belonging to this note
  // when computing remaining undelivered quantities for a replacement trip.
  const deliveredOnNoteItem = new Map<string, number>();
  const deliveryById = new Map(deliveries.map((d) => [d.id, d]));
  for (const dItem of deliveryItems) {
    const parent = deliveryById.get(dItem.deliveryId);
    if (!parent) continue;
    if (!dItem.isRecorded && parent.status !== 'distribuicao_interrompida') continue;
    const key = `${dItem.deliveryNoteId}::${dItem.deliveryNoteItemId || dItem.productId}`;
    deliveredOnNoteItem.set(
      key,
      Math.round(((deliveredOnNoteItem.get(key) ?? 0) + dItem.deliveredQty) * 100) / 100
    );
  }

  const summaries: DeliveryNoteDistributionSummary[] = [];

  for (const note of deliveryNotes) {
    const rawNoteItems = noteItemsByNoteId.get(note.id) ?? [];
    const existingDeliveries = deliveriesByNoteId.get(note.id) ?? [];
    const client = clientById.get(note.clientId);

    const activeOrConcludedDelivery =
      existingDeliveries.find((d) => d.status !== 'distribuicao_interrompida') ?? null;

    const lines: DeliveryNoteDistributionLineSummary[] = rawNoteItems.map((ni) => {
      const key = `${note.id}::${ni.id || ni.productId}`;
      const previouslyDeliveredQty = deliveredOnNoteItem.get(key) ?? 0;
      const remainingToDistributeQty = activeOrConcludedDelivery
        ? 0
        : Math.max(
            0,
            Math.round((ni.dispatchedQty - previouslyDeliveredQty) * 100) / 100
          );
      return {
        deliveryNoteItemId: ni.id,
        productId: ni.productId,
        internalCode: ni.internalCode,
        primaveraRef: ni.primaveraRef,
        productName: ni.productName,
        category: ni.category,
        unit: ni.unit,
        noteDispatchedQty: ni.dispatchedQty,
        previouslyDeliveredQty,
        remainingToDistributeQty,
      };
    });

    const totalNoteDispatchedQty =
      Math.round(lines.reduce((s, l) => s + l.noteDispatchedQty, 0) * 100) / 100;
    const totalRemainingToDistributeQty =
      Math.round(lines.reduce((s, l) => s + l.remainingToDistributeQty, 0) * 100) / 100;

    let canStartDistribution = false;
    let blockReason = '';

    if (note.status === 'anulada') {
      blockReason = 'Guia anulada — não pode ser enviada para distribuição.';
    } else if (note.status === 'retificada') {
      blockReason = 'Guia retificada — utilize a guia substituta emitida.';
    } else if (activeOrConcludedDelivery) {
      blockReason = `Guia já associada à distribuição ${activeOrConcludedDelivery.code} (${activeOrConcludedDelivery.status}).`;
    } else if (lines.length === 0) {
      blockReason = 'A guia não contém artigos expedidos.';
    } else if (totalRemainingToDistributeQty <= 0) {
      blockReason = 'Toda a quantidade desta guia já foi entregue.';
    } else {
      canStartDistribution = true;
    }

    summaries.push({
      note,
      clientContact: client?.contact ?? '',
      lines,
      totalNoteDispatchedQty,
      totalRemainingToDistributeQty,
      existingDeliveries,
      activeOrConcludedDelivery,
      canStartDistribution,
      blockReason,
    });
  }

  return summaries;
}

/**
 * Evaluates line-item delivery counts to determine divergence flags, summaries, and target DeliveryStatus.
 */
export function evaluateDeliveryOutcome(
  lines: DeliveryLineRecordInput[],
  overLimitAuthorized: boolean,
  mode: 'parcial' | 'concluir'
): {
  status: Extract<
    DeliveryStatus,
    'entrega_parcial' | 'entregue' | 'entregue_com_divergencia'
  >;
  hasDivergence: boolean;
  divergenceSummary: string;
  totalDeliveredQty: number;
  totalPendingQty: number;
} {
  const reasons: string[] = [];

  if (overLimitAuthorized) {
    reasons.push('Entrega autorizada acima do expedido na guia');
  }

  let totalDeliveredQty = 0;
  let totalPendingQty = 0;
  let anyPending = false;
  let anyOverLimit = false;
  let anyUnrecorded = false;

  for (const line of lines) {
    const cleanDispatched = Math.max(
      0,
      Math.round((Number.isFinite(line.dispatchedQty) ? line.dispatchedQty : 0) * 100) / 100
    );
    const cleanDelivered = normalizeProductionQty(line.deliveredQty, line.unit);
    const pendingQty = computePendingQty(cleanDispatched, cleanDelivered);

    if (mode === 'concluir' || line.isRecorded) {
      totalDeliveredQty = Math.round((totalDeliveredQty + cleanDelivered) * 100) / 100;
      totalPendingQty = Math.round((totalPendingQty + pendingQty) * 100) / 100;
    } else {
      anyUnrecorded = true;
      totalPendingQty = Math.round((totalPendingQty + cleanDispatched) * 100) / 100;
    }

    if (cleanDelivered > cleanDispatched) {
      anyOverLimit = true;
      reasons.push(
        `${line.productName}: entregue ${formatProductionQty(cleanDelivered)} vs expedido ${formatProductionQty(cleanDispatched)}`
      );
    } else if (
      (mode === 'concluir' || line.isRecorded) &&
      cleanDelivered < cleanDispatched
    ) {
      anyPending = true;
      const reasonLabel = line.divergenceReason
        ? DELIVERY_DIVERGENCE_REASON_LABELS[line.divergenceReason]
        : 'Diferença de entrega';
      reasons.push(
        `${line.productName}: entregue ${formatProductionQty(cleanDelivered)}/${formatProductionQty(cleanDispatched)} (${reasonLabel})`
      );
    }
  }

  const uniqueReasons = Array.from(new Set(reasons));
  const hasDivergence = anyPending || anyOverLimit || overLimitAuthorized;

  let status: Extract<
    DeliveryStatus,
    'entrega_parcial' | 'entregue' | 'entregue_com_divergencia'
  >;

  if (mode === 'parcial' || anyUnrecorded) {
    status = 'entrega_parcial';
  } else if (hasDivergence) {
    status = 'entregue_com_divergencia';
  } else {
    status = 'entregue';
  }

  const divergenceSummary = hasDivergence
    ? (uniqueReasons.join(' | ').trim() || 'Divergência registada na entrega').slice(0, 300)
    : '';

  return {
    status,
    hasDivergence,
    divergenceSummary,
    totalDeliveredQty,
    totalPendingQty,
  };
}

/**
 * Computes the 6 live operational KPIs for Distribution & Deliveries in DashboardView.
 */
export function computeDashboardDeliveryMetrics(
  deliveryNotes: DeliveryNoteRecord[],
  deliveryNoteItems: DeliveryNoteItemRecord[],
  deliveries: DeliveryRecord[],
  deliveryItems: DeliveryItemRecord[]
): DashboardDeliveryMetrics {
  const summaries = buildDeliveryNoteDistributionSummaries(
    deliveryNotes,
    deliveryNoteItems,
    deliveries,
    deliveryItems
  );

  const awaitingDistributionCount = summaries.filter(
    (s) => s.canStartDistribution
  ).length;

  const inDistributionCount = deliveries.filter(
    (d) => d.status === 'preparacao' || d.status === 'em_distribuicao'
  ).length;

  const completedDeliveriesCount = deliveries.filter(
    (d) => d.status === 'entregue' || d.status === 'entregue_com_divergencia'
  ).length;

  const partialDeliveriesCount = deliveries.filter(
    (d) => d.status === 'entrega_parcial'
  ).length;

  const divergentDeliveriesCount = deliveries.filter(
    (d) =>
      d.status === 'entregue_com_divergencia' ||
      (d.hasDivergence && d.status !== 'distribuicao_interrompida')
  ).length;

  const totalDeliveredQty =
    Math.round(
      deliveries
        .filter((d) => d.status !== 'distribuicao_interrompida')
        .reduce((sum, d) => sum + d.totalDeliveredQty, 0) * 100
    ) / 100;

  return {
    awaitingDistributionCount,
    inDistributionCount,
    completedDeliveriesCount,
    partialDeliveriesCount,
    divergentDeliveriesCount,
    totalDeliveredQty,
  };
}

export function formatLocalDateTimeInput(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatDateTimeLabel(isoOrLocal: string): string {
  if (!isoOrLocal) return '—';
  const parsed = new Date(isoOrLocal);
  if (Number.isNaN(parsed.getTime())) {
    return isoOrLocal.replace('T', ' ').slice(0, 16);
  }
  return parsed.toLocaleString('pt-PT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
