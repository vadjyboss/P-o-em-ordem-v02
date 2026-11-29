import React, {useEffect, useMemo, useState} from 'react';
import {PackageCheck, Search, Truck} from 'lucide-react';
import {
  ClientRecord,
  DELIVERY_STATUS_LABELS,
  DeliveryCorrectionInput,
  DeliveryCreateInput,
  DeliveryItemRecord,
  DeliveryLineRecordInput,
  DeliveryNoteDistributionSummary,
  DeliveryNoteItemRecord,
  DeliveryNoteRecord,
  DeliveryOutcomeInput,
  DeliveryRecord,
  DeliveryStatus,
  isDeliveryActive,
  isDeliveryConcluded,
  ORDER_SHIFT_LABELS,
  OrderRecord,
} from '../types/bakery';
import {
  buildDeliveryNoteDistributionSummaries,
  formatLocalDateTimeInput,
  suggestNextDeliveryCode,
} from '../utils/delivery';
import {formatProductionQty} from '../utils/production';
import {
  deriveDistributorId,
  normalizeProductionQty,
  validateDeliveryCorrectionInput,
  validateDeliveryCreate,
  validateDeliveryInterruptionInput,
  validateDeliveryOutcomeInput,
} from '../utils/validation';
import {DeliveryCorrectionModal} from './distributions/DeliveryCorrectionModal';
import {DeliveryDetailView} from './distributions/DeliveryDetailView';
import {DeliveryInterruptModal} from './distributions/DeliveryInterruptModal';
import {DeliveryPrepModal} from './distributions/DeliveryPrepModal';
import {
  getDeliveryStatusTone,
  NOTE_STATUS_LABELS,
} from './distributions/deliveryStyles';

interface DistributionsViewProps {
  clients: ClientRecord[];
  orders: OrderRecord[];
  deliveryNotes: DeliveryNoteRecord[];
  deliveryNoteItems: DeliveryNoteItemRecord[];
  deliveries: DeliveryRecord[];
  deliveryItems: DeliveryItemRecord[];
  userDisplayName: string;
  loading: boolean;
  onCreateDelivery: (
    input: DeliveryCreateInput,
    summary: DeliveryNoteDistributionSummary,
    linkedOrder?: OrderRecord | null
  ) => Promise<string>;
  onConfirmDeparture: (
    delivery: DeliveryRecord,
    distributorId: string,
    distributorName: string,
    departedAt: string,
    notes: string,
    linkedOrder?: OrderRecord | null
  ) => Promise<void>;
  onRecordOutcome: (
    delivery: DeliveryRecord,
    allDeliveryItems: DeliveryItemRecord[],
    input: DeliveryOutcomeInput,
    linkedOrder?: OrderRecord | null
  ) => Promise<DeliveryStatus>;
  onInterruptDelivery: (
    delivery: DeliveryRecord,
    reason: string,
    notes: string
  ) => Promise<void>;
  onCorrectDelivery: (
    delivery: DeliveryRecord,
    allDeliveryItems: DeliveryItemRecord[],
    input: DeliveryCorrectionInput
  ) => Promise<DeliveryStatus>;
}

type FilterTab =
  | 'todas'
  | 'aguardando'
  | 'em_curso'
  | 'entrega_parcial'
  | 'concluidas'
  | 'com_divergencia'
  | 'interrompidas'
  | 'anuladas_retificadas';

function buildInitialOutcomeLines(
  items: DeliveryItemRecord[]
): DeliveryLineRecordInput[] {
  return items.map((it) => ({
    itemId: it.id,
    deliveryNoteItemId: it.deliveryNoteItemId,
    productId: it.productId,
    productName: it.productName,
    unit: it.unit,
    dispatchedQty: it.dispatchedQty,
    deliveredQty: it.isRecorded ? it.deliveredQty : it.dispatchedQty,
    isRecorded: it.isRecorded,
    divergenceReason: it.divergenceReason,
    divergenceNotes: it.divergenceNotes,
    overLimitAuthorized: it.overLimitAuthorized,
  }));
}

export function DistributionsView({
  clients,
  orders,
  deliveryNotes,
  deliveryNoteItems,
  deliveries,
  deliveryItems,
  userDisplayName,
  loading,
  onCreateDelivery,
  onConfirmDeparture,
  onRecordOutcome,
  onInterruptDelivery,
  onCorrectDelivery,
}: DistributionsViewProps) {
  const [filterTab, setFilterTab] = useState<FilterTab>('todas');
  const [searchTerm, setSearchTerm] = useState('');
  const [routeFilter, setRouteFilter] = useState('todas');
  const [distributorFilter, setDistributorFilter] = useState('todos');
  const [dateFilter, setDateFilter] = useState('');

  // Preparation modal state
  const [preparingNoteId, setPreparingNoteId] = useState<string | null>(null);
  const [prepCode, setPrepCode] = useState('');
  const [prepDistributorName, setPrepDistributorName] = useState(
    userDisplayName || ''
  );
  const [prepDepartedAt, setPrepDepartedAt] = useState(() =>
    formatLocalDateTimeInput()
  );
  const [prepNotes, setPrepNotes] = useState('');
  const [prepError, setPrepError] = useState('');
  const [prepSaving, setPrepSaving] = useState(false);

  // Detail view state
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<string | null>(
    null
  );

  // Departure confirmation form (`preparacao`)
  const [depDistributorName, setDepDistributorName] = useState('');
  const [depAt, setDepAt] = useState('');
  const [depNotes, setDepNotes] = useState('');
  const [depError, setDepError] = useState('');
  const [depSaving, setDepSaving] = useState(false);

  // Outcome execution form (`em_distribuicao` / `entrega_parcial`)
  const [outDistributorName, setOutDistributorName] = useState('');
  const [outDeliveredAt, setOutDeliveredAt] = useState('');
  const [outReceivedBy, setOutReceivedBy] = useState('');
  const [outNotes, setOutNotes] = useState('');
  const [outOverLimitAuth, setOutOverLimitAuth] = useState(false);
  const [outOverLimitJustification, setOutOverLimitJustification] =
    useState('');
  const [outLines, setOutLines] = useState<DeliveryLineRecordInput[]>([]);
  const [outError, setOutError] = useState('');
  const [outSaving, setOutSaving] = useState(false);
  const [confirmConclusionOpen, setConfirmConclusionOpen] = useState(false);

  // Interruption modal state
  const [interruptModalOpen, setInterruptModalOpen] = useState(false);
  const [interruptReason, setInterruptReason] = useState('');
  const [interruptNotes, setInterruptNotes] = useState('');
  const [interruptError, setInterruptError] = useState('');
  const [interruptSaving, setInterruptSaving] = useState(false);

  // Correction modal state
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [corrBy, setCorrBy] = useState(userDisplayName || '');
  const [corrReason, setCorrReason] = useState('');
  const [corrDeliveredAt, setCorrDeliveredAt] = useState('');
  const [corrReceivedBy, setCorrReceivedBy] = useState('');
  const [corrNotes, setCorrNotes] = useState('');
  const [corrOverLimitAuth, setCorrOverLimitAuth] = useState(false);
  const [corrOverLimitJustification, setCorrOverLimitJustification] =
    useState('');
  const [corrLines, setCorrLines] = useState<DeliveryLineRecordInput[]>([]);
  const [corrError, setCorrError] = useState('');
  const [corrSaving, setCorrSaving] = useState(false);

  const noteSummaries = useMemo(
    () =>
      buildDeliveryNoteDistributionSummaries(
        deliveryNotes,
        deliveryNoteItems,
        deliveries,
        deliveryItems,
        clients
      ),
    [deliveryNotes, deliveryNoteItems, deliveries, deliveryItems, clients]
  );

  const summaryByNoteId = useMemo(
    () => new Map(noteSummaries.map((s) => [s.note.id, s])),
    [noteSummaries]
  );

  const orderById = useMemo(
    () => new Map(orders.map((o) => [o.id, o])),
    [orders]
  );

  const itemsByDeliveryId = useMemo(() => {
    const map = new Map<string, DeliveryItemRecord[]>();
    for (const item of deliveryItems) {
      const list = map.get(item.deliveryId) ?? [];
      list.push(item);
      map.set(item.deliveryId, list);
    }
    return map;
  }, [deliveryItems]);

  const uniqueRoutes = useMemo(() => {
    const set = new Set<string>();
    for (const n of deliveryNotes) if (n.route) set.add(n.route);
    for (const d of deliveries) if (d.route) set.add(d.route);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt'));
  }, [deliveryNotes, deliveries]);

  const uniqueDistributors = useMemo(() => {
    const set = new Set<string>();
    for (const d of deliveries) {
      if (d.distributorName) set.add(d.distributorName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt'));
  }, [deliveries]);

  const awaitingSummaries = useMemo(
    () =>
      noteSummaries.filter((s) => {
        if (!s.canStartDistribution) return false;
        if (routeFilter !== 'todas' && s.note.route !== routeFilter) return false;
        if (dateFilter && s.note.orderDate !== dateFilter) return false;
        if (searchTerm.trim()) {
          const q = searchTerm.trim().toLowerCase();
          const match =
            s.note.code.toLowerCase().includes(q) ||
            s.note.orderCode.toLowerCase().includes(q) ||
            s.note.clientName.toLowerCase().includes(q) ||
            s.note.clientCode.toLowerCase().includes(q) ||
            s.note.route.toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      }),
    [noteSummaries, routeFilter, dateFilter, searchTerm]
  );

  const historicalInvalidNotes = useMemo(
    () =>
      noteSummaries.filter((s) => {
        if (s.note.status === 'emitida') return false;
        if (routeFilter !== 'todas' && s.note.route !== routeFilter) return false;
        if (dateFilter && s.note.orderDate !== dateFilter) return false;
        if (searchTerm.trim()) {
          const q = searchTerm.trim().toLowerCase();
          const match =
            s.note.code.toLowerCase().includes(q) ||
            s.note.orderCode.toLowerCase().includes(q) ||
            s.note.clientName.toLowerCase().includes(q) ||
            s.note.clientCode.toLowerCase().includes(q) ||
            s.note.route.toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      }),
    [noteSummaries, routeFilter, dateFilter, searchTerm]
  );

  const filteredDeliveries = useMemo(() => {
    return deliveries.filter((d) => {
      if (filterTab === 'aguardando' || filterTab === 'anuladas_retificadas') {
        return false;
      }
      if (
        filterTab === 'em_curso' &&
        d.status !== 'preparacao' &&
        d.status !== 'em_distribuicao'
      ) {
        return false;
      }
      if (filterTab === 'entrega_parcial' && d.status !== 'entrega_parcial') {
        return false;
      }
      if (
        filterTab === 'concluidas' &&
        !isDeliveryConcluded(d.status)
      ) {
        return false;
      }
      if (
        filterTab === 'com_divergencia' &&
        (!d.hasDivergence || d.status === 'distribuicao_interrompida')
      ) {
        return false;
      }
      if (
        filterTab === 'interrompidas' &&
        d.status !== 'distribuicao_interrompida'
      ) {
        return false;
      }

      if (routeFilter !== 'todas' && d.route !== routeFilter) return false;
      if (
        distributorFilter !== 'todos' &&
        d.distributorName !== distributorFilter
      ) {
        return false;
      }
      if (dateFilter && d.orderDate !== dateFilter) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const match =
          d.code.toLowerCase().includes(q) ||
          d.deliveryNoteCode.toLowerCase().includes(q) ||
          d.orderCode.toLowerCase().includes(q) ||
          d.clientName.toLowerCase().includes(q) ||
          d.clientCode.toLowerCase().includes(q) ||
          d.route.toLowerCase().includes(q) ||
          d.distributorName.toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    });
  }, [
    deliveries,
    filterTab,
    routeFilter,
    distributorFilter,
    dateFilter,
    searchTerm,
  ]);

  const counts = useMemo(
    () => ({
      aguardando: noteSummaries.filter((s) => s.canStartDistribution).length,
      em_curso: deliveries.filter(
        (d) => d.status === 'preparacao' || d.status === 'em_distribuicao'
      ).length,
      entrega_parcial: deliveries.filter((d) => d.status === 'entrega_parcial')
        .length,
      concluidas: deliveries.filter((d) => isDeliveryConcluded(d.status)).length,
      com_divergencia: deliveries.filter(
        (d) => d.hasDivergence && d.status !== 'distribuicao_interrompida'
      ).length,
      interrompidas: deliveries.filter(
        (d) => d.status === 'distribuicao_interrompida'
      ).length,
      anuladas: noteSummaries.filter((s) => s.note.status !== 'emitida').length,
    }),
    [noteSummaries, deliveries]
  );

  const selectedDelivery = useMemo(
    () => deliveries.find((d) => d.id === selectedDeliveryId) ?? null,
    [deliveries, selectedDeliveryId]
  );

  const selectedDeliveryItems = useMemo(
    () =>
      selectedDelivery ? (itemsByDeliveryId.get(selectedDelivery.id) ?? []) : [],
    [selectedDelivery, itemsByDeliveryId]
  );

  // Sync real Firestore item IDs if `outLines` was opened right after creation
  useEffect(() => {
    if (!selectedDelivery || selectedDeliveryItems.length === 0) return;
    setOutLines((prev) => {
      const prevById = new Map(prev.map((l) => [l.itemId, l]));
      const allRealPresent =
        prev.length === selectedDeliveryItems.length &&
        selectedDeliveryItems.every((it) => prevById.has(it.id));
      if (allRealPresent) return prev;
      return selectedDeliveryItems.map((it) => {
        const existing = prevById.get(it.id);
        if (existing) return existing;
        return {
          itemId: it.id,
          deliveryNoteItemId: it.deliveryNoteItemId,
          productId: it.productId,
          productName: it.productName,
          unit: it.unit,
          dispatchedQty: it.dispatchedQty,
          deliveredQty: it.isRecorded ? it.deliveredQty : it.dispatchedQty,
          isRecorded: it.isRecorded,
          divergenceReason: it.divergenceReason,
          divergenceNotes: it.divergenceNotes,
          overLimitAuthorized: it.overLimitAuthorized,
        };
      });
    });
  }, [selectedDelivery, selectedDeliveryItems]);

  const openPreparationModal = (summary: DeliveryNoteDistributionSummary) => {
    setPreparingNoteId(summary.note.id);
    setPrepCode(suggestNextDeliveryCode(deliveries));
    setPrepDistributorName(userDisplayName || '');
    setPrepDepartedAt(formatLocalDateTimeInput());
    setPrepNotes('');
    setPrepError('');
  };

  const openDeliveryDetail = (delivery: DeliveryRecord) => {
    const items = itemsByDeliveryId.get(delivery.id) ?? [];
    setSelectedDeliveryId(delivery.id);

    setDepDistributorName(delivery.distributorName || userDisplayName || '');
    setDepAt(delivery.departedAt || formatLocalDateTimeInput());
    setDepNotes(delivery.notes || '');
    setDepError('');

    setOutDistributorName(delivery.distributorName || userDisplayName || '');
    setOutDeliveredAt(delivery.deliveredAt || formatLocalDateTimeInput());
    setOutReceivedBy(delivery.receivedBy || '');
    setOutNotes(delivery.notes || '');
    setOutOverLimitAuth(delivery.overLimitAuthorized);
    setOutOverLimitJustification(delivery.overLimitJustification || '');
    setOutLines(buildInitialOutcomeLines(items));
    setOutError('');
    setConfirmConclusionOpen(false);
  };

  const handleSubmitPreparation = async (startImmediately: boolean) => {
    if (!preparingNoteId) return;
    const summary = summaryByNoteId.get(preparingNoteId);
    if (!summary) {
      setPrepError('Guia de remessa não encontrada.');
      return;
    }

    const input: DeliveryCreateInput = {
      code: prepCode,
      deliveryNoteId: summary.note.id,
      distributorId: deriveDistributorId(prepDistributorName),
      distributorName: prepDistributorName,
      departedAt: startImmediately ? prepDepartedAt : prepDepartedAt || '',
      notes: prepNotes,
      startImmediately,
    };

    const errs = validateDeliveryCreate(
      input,
      deliveries.map((d) => ({id: d.id, code: d.code})),
      summary.note.status,
      summary.canStartDistribution,
      summary.blockReason
    );
    const firstErr = Object.values(errs).find(Boolean);
    if (firstErr) {
      setPrepError(firstErr);
      return;
    }

    setPrepSaving(true);
    setPrepError('');
    try {
      const linkedOrder = orderById.get(summary.note.orderId) ?? null;
      const newId = await onCreateDelivery(input, summary, linkedOrder);
      setPreparingNoteId(null);
      if (startImmediately) {
        setSelectedDeliveryId(newId);
        setOutDistributorName(prepDistributorName.trim());
        setOutDeliveredAt(formatLocalDateTimeInput());
        setOutReceivedBy('');
        setOutNotes(prepNotes.trim());
        setOutOverLimitAuth(false);
        setOutOverLimitJustification('');
        setOutLines([]);
        setOutError('');
        setConfirmConclusionOpen(false);
      }
    } catch (err) {
      setPrepError(
        err instanceof Error ? err.message : 'Erro ao criar distribuição.'
      );
    } finally {
      setPrepSaving(false);
    }
  };

  const updateOutLine = (
    itemId: string,
    patch: Partial<DeliveryLineRecordInput>
  ) => {
    setOutLines((prev) =>
      prev.map((line) => {
        if (line.itemId !== itemId) return line;
        const next = {...line, ...patch};
        if (patch.deliveredQty !== undefined) {
          next.deliveredQty = normalizeProductionQty(
            patch.deliveredQty,
            line.unit
          );
          if (next.deliveredQty >= line.dispatchedQty) {
            next.divergenceReason = '';
          }
          next.overLimitAuthorized = next.deliveredQty > line.dispatchedQty;
        }
        return next;
      })
    );
  };

  const handleConfirmDepartureSubmit = async () => {
    if (!selectedDelivery) return;
    setDepSaving(true);
    setDepError('');
    try {
      const linkedOrder = orderById.get(selectedDelivery.orderId) ?? null;
      await onConfirmDeparture(
        selectedDelivery,
        deriveDistributorId(depDistributorName),
        depDistributorName,
        depAt,
        depNotes,
        linkedOrder
      );
      setOutDistributorName(depDistributorName.trim());
      setOutDeliveredAt(formatLocalDateTimeInput());
    } catch (err) {
      setDepError(
        err instanceof Error
          ? err.message
          : 'Não foi possível confirmar a saída.'
      );
    } finally {
      setDepSaving(false);
    }
  };

  const handleRequestOutcome = async (mode: 'parcial' | 'concluir') => {
    if (!selectedDelivery) return;
    if (selectedDeliveryItems.length === 0 || outLines.length === 0) {
      setOutError(
        'Os artigos da distribuição ainda estão a sincronizar. Aguarde um instante e tente novamente.'
      );
      return;
    }

    const payload: DeliveryOutcomeInput = {
      distributorId: deriveDistributorId(outDistributorName),
      distributorName: outDistributorName,
      deliveredAt: outDeliveredAt,
      receivedBy: outReceivedBy,
      notes: outNotes,
      overLimitAuthorized:
        outOverLimitAuth ||
        outLines.some((l) => l.deliveredQty > l.dispatchedQty),
      overLimitJustification: outOverLimitJustification,
      mode,
      lines: outLines,
    };

    const errs = validateDeliveryOutcomeInput(payload);
    const firstErr = Object.values(errs).find(Boolean);
    if (firstErr) {
      setOutError(firstErr);
      return;
    }
    setOutError('');

    if (mode === 'concluir' && !confirmConclusionOpen) {
      setConfirmConclusionOpen(true);
      return;
    }

    setOutSaving(true);
    try {
      const linkedOrder = orderById.get(selectedDelivery.orderId) ?? null;
      await onRecordOutcome(
        selectedDelivery,
        selectedDeliveryItems,
        payload,
        linkedOrder
      );
      setConfirmConclusionOpen(false);
    } catch (err) {
      setOutError(
        err instanceof Error
          ? err.message
          : 'Não foi possível guardar o registo da entrega.'
      );
    } finally {
      setOutSaving(false);
    }
  };

  const handleSubmitInterrupt = async () => {
    if (!selectedDelivery) return;
    const err = validateDeliveryInterruptionInput(interruptReason);
    if (err) {
      setInterruptError(err);
      return;
    }
    setInterruptSaving(true);
    setInterruptError('');
    try {
      await onInterruptDelivery(
        selectedDelivery,
        interruptReason,
        interruptNotes
      );
      setInterruptModalOpen(false);
      setInterruptReason('');
      setInterruptNotes('');
    } catch (e) {
      setInterruptError(
        e instanceof Error ? e.message : 'Erro ao interromper distribuição.'
      );
    } finally {
      setInterruptSaving(false);
    }
  };

  const openCorrectionModal = () => {
    if (!selectedDelivery) return;
    setCorrBy(userDisplayName || selectedDelivery.distributorName || '');
    setCorrReason('');
    setCorrDeliveredAt(
      selectedDelivery.deliveredAt || formatLocalDateTimeInput()
    );
    setCorrReceivedBy(selectedDelivery.receivedBy || '');
    setCorrNotes(selectedDelivery.notes || '');
    setCorrOverLimitAuth(selectedDelivery.overLimitAuthorized);
    setCorrOverLimitJustification(
      selectedDelivery.overLimitJustification || ''
    );
    setCorrLines(
      selectedDeliveryItems.map((it) => ({
        itemId: it.id,
        deliveryNoteItemId: it.deliveryNoteItemId,
        productId: it.productId,
        productName: it.productName,
        unit: it.unit,
        dispatchedQty: it.dispatchedQty,
        deliveredQty: it.deliveredQty,
        isRecorded: it.isRecorded,
        divergenceReason: it.divergenceReason,
        divergenceNotes: it.divergenceNotes,
        overLimitAuthorized: it.overLimitAuthorized,
      }))
    );
    setCorrError('');
    setCorrectionModalOpen(true);
  };

  const handleSubmitCorrection = async () => {
    if (!selectedDelivery) return;
    const input: DeliveryCorrectionInput = {
      deliveredAt: corrDeliveredAt,
      receivedBy: corrReceivedBy,
      notes: corrNotes,
      overLimitAuthorized:
        corrOverLimitAuth ||
        corrLines.some((l) => l.deliveredQty > l.dispatchedQty),
      overLimitJustification: corrOverLimitJustification,
      correctionReason: corrReason,
      correctedBy: corrBy,
      mode: 'concluir',
      lines: corrLines,
    };
    const errs = validateDeliveryCorrectionInput(input);
    const firstErr =
      errs.correctedBy ?? errs.correctionReason ?? errs.outcomeError;
    if (firstErr) {
      setCorrError(firstErr);
      return;
    }

    setCorrSaving(true);
    setCorrError('');
    try {
      await onCorrectDelivery(selectedDelivery, selectedDeliveryItems, input);
      setCorrectionModalOpen(false);
    } catch (err) {
      setCorrError(
        err instanceof Error ? err.message : 'Erro ao registar correção.'
      );
    } finally {
      setCorrSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 bg-white border border-[#E5DFD5] rounded-xl animate-pulse" />
        <div className="h-80 bg-white border border-[#E5DFD5] rounded-xl animate-pulse" />
      </div>
    );
  }

  const preparingSummary = preparingNoteId
    ? (summaryByNoteId.get(preparingNoteId) ?? null)
    : null;

  if (selectedDelivery) {
    return (
      <>
        <DeliveryDetailView
          delivery={selectedDelivery}
          items={selectedDeliveryItems}
          depDistributorName={depDistributorName}
          depAt={depAt}
          depNotes={depNotes}
          depError={depError}
          depSaving={depSaving}
          onChangeDepDistributorName={setDepDistributorName}
          onChangeDepAt={setDepAt}
          onChangeDepNotes={setDepNotes}
          onConfirmDeparture={handleConfirmDepartureSubmit}
          outDistributorName={outDistributorName}
          outDeliveredAt={outDeliveredAt}
          outReceivedBy={outReceivedBy}
          outNotes={outNotes}
          outOverLimitAuth={outOverLimitAuth}
          outOverLimitJustification={outOverLimitJustification}
          outLines={outLines}
          outError={outError}
          outSaving={outSaving}
          confirmConclusionOpen={confirmConclusionOpen}
          onChangeOutDistributorName={setOutDistributorName}
          onChangeOutDeliveredAt={setOutDeliveredAt}
          onChangeOutReceivedBy={setOutReceivedBy}
          onChangeOutNotes={setOutNotes}
          onChangeOutOverLimitAuth={setOutOverLimitAuth}
          onChangeOutOverLimitJustification={setOutOverLimitJustification}
          onUpdateOutLine={updateOutLine}
          onConfirmAllAsDispatched={() => {
            setOutLines((prev) =>
              prev.map((l) => ({
                ...l,
                deliveredQty: l.dispatchedQty,
                isRecorded: true,
                divergenceReason: '',
                overLimitAuthorized: false,
              }))
            );
            setOutOverLimitAuth(false);
            setOutOverLimitJustification('');
          }}
          onRequestOutcome={handleRequestOutcome}
          onCloseConfirmConclusion={() => setConfirmConclusionOpen(false)}
          onBack={() => setSelectedDeliveryId(null)}
          onOpenInterrupt={() => {
            setInterruptReason('');
            setInterruptNotes(selectedDelivery.notes || '');
            setInterruptError('');
            setInterruptModalOpen(true);
          }}
          onOpenCorrection={openCorrectionModal}
        />

        {interruptModalOpen && (
          <DeliveryInterruptModal
            delivery={selectedDelivery}
            reason={interruptReason}
            notes={interruptNotes}
            error={interruptError}
            saving={interruptSaving}
            onChangeReason={setInterruptReason}
            onChangeNotes={setInterruptNotes}
            onClose={() => setInterruptModalOpen(false)}
            onConfirm={handleSubmitInterrupt}
          />
        )}

        {correctionModalOpen && (
          <DeliveryCorrectionModal
            delivery={selectedDelivery}
            correctedBy={corrBy}
            correctionReason={corrReason}
            deliveredAt={corrDeliveredAt}
            receivedBy={corrReceivedBy}
            notes={corrNotes}
            overLimitAuth={corrOverLimitAuth}
            overLimitJustification={corrOverLimitJustification}
            lines={corrLines}
            error={corrError}
            saving={corrSaving}
            onChangeCorrectedBy={setCorrBy}
            onChangeCorrectionReason={setCorrReason}
            onChangeDeliveredAt={setCorrDeliveredAt}
            onChangeReceivedBy={setCorrReceivedBy}
            onChangeNotes={setCorrNotes}
            onChangeOverLimitAuth={setCorrOverLimitAuth}
            onChangeOverLimitJustification={setCorrOverLimitJustification}
            onChangeLines={setCorrLines}
            onClose={() => setCorrectionModalOpen(false)}
            onSubmit={handleSubmitCorrection}
          />
        )}
      </>
    );
  }

  const tabButtons: {id: FilterTab; label: string; count?: number}[] = [
    {id: 'todas', label: 'Visão Geral'},
    {
      id: 'aguardando',
      label: 'Aguardando Distribuição',
      count: counts.aguardando,
    },
    {id: 'em_curso', label: 'Em Curso', count: counts.em_curso},
    {
      id: 'entrega_parcial',
      label: 'Entregas Parciais',
      count: counts.entrega_parcial,
    },
    {id: 'concluidas', label: 'Concluídas', count: counts.concluidas},
    {
      id: 'com_divergencia',
      label: 'Com Divergência',
      count: counts.com_divergencia,
    },
    {
      id: 'interrompidas',
      label: 'Interrompidas',
      count: counts.interrompidas,
    },
    {
      id: 'anuladas_retificadas',
      label: 'Guias Anuladas / Retificadas',
      count: counts.anuladas,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#231A14] tracking-tight">
          Distribuição e Entregas
        </h1>
        <p className="text-sm text-[#6A5B50] mt-1">
          Acompanhamento de saída das guias emitidas, registo das quantidades
          entregues no cliente e controlo de ocorrências.
        </p>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabButtons.map((tab) => {
          const active = filterTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#231A14] text-white border-[#231A14]'
                  : 'bg-white text-[#52453B] border-[#E5DFD5] hover:bg-[#FAF8F5]'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`font-mono tabular-nums text-[11px] ${
                    active ? 'text-[#F3EFE9]' : 'text-[#6A5B50]'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Search & Operational Filters */}
      <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#6A5B50] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Guia, cliente, código, rota..."
            className="w-full min-h-[44px] pl-9 pr-3 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14]"
          />
        </div>

        <select
          value={routeFilter}
          onChange={(e) => setRouteFilter(e.target.value)}
          className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
        >
          <option value="todas">Todas as rotas</option>
          {uniqueRoutes.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>

        <select
          value={distributorFilter}
          onChange={(e) => setDistributorFilter(e.target.value)}
          className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
        >
          <option value="todos">Todos os distribuidores</option>
          {uniqueDistributors.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] font-mono tabular-nums"
          />
          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-xs font-medium text-[#6A5B50] hover:text-[#231A14] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Limpar
            </button>
          )}
        </div>
      </div>

      {/* SECTION A: Valid Emitted Guides Awaiting Distribution */}
      {(filterTab === 'todas' || filterTab === 'aguardando') && (
        <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5DFD5] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <PackageCheck className="w-4 h-4 text-[#9A4D16] shrink-0" />
              <div>
                <h2 className="text-base font-semibold text-[#231A14]">
                  Guias Emitidas Aguardando Distribuição
                </h2>
                <p className="text-xs text-[#6A5B50]">
                  Apenas guias válidas com estado «Emitida» e saldo por
                  distribuir. Guias anuladas ou retificadas ficam bloqueadas.
                </p>
              </div>
            </div>
            <span className="font-mono tabular-nums text-xs font-medium text-[#6A5B50] whitespace-nowrap">
              {awaitingSummaries.length} guias disponíveis
            </span>
          </div>

          {awaitingSummaries.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#6A5B50]">
              Não existem guias emitidas a aguardar distribuição para os filtros
              selecionados.
            </div>
          ) : (
            <div className="divide-y divide-[#E5DFD5]">
              {awaitingSummaries.map((summary) => (
                <div
                  key={summary.note.id}
                  className="p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[#FAF8F5] transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#6A5B50]">
                      <span className="font-mono tabular-nums font-bold text-[#9A4D16]">
                        {summary.note.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Enc. {summary.note.orderCode}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {summary.note.orderDate}
                      </span>
                      <span>({ORDER_SHIFT_LABELS[summary.note.shift]})</span>
                    </div>
                    <p className="text-sm font-semibold text-[#231A14]">
                      {summary.note.clientName}
                      {summary.note.clientCode && (
                        <span className="font-mono text-xs font-normal text-[#6A5B50] ml-2">
                          ({summary.note.clientCode})
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-[#6A5B50]">
                      {summary.note.route}
                      {summary.note.clientZone
                        ? ` · ${summary.note.clientZone}`
                        : ''}
                      {summary.note.clientAddress
                        ? ` · ${summary.note.clientAddress}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
                    <div className="text-left md:text-right">
                      <p className="text-[11px] text-[#6A5B50]">
                        <span className="font-mono tabular-nums">
                          {summary.lines.length}
                        </span>{' '}
                        artigos · Qtd. a distribuir
                      </p>
                      <p className="font-mono tabular-nums text-base font-semibold text-[#231A14]">
                        {formatProductionQty(
                          summary.totalRemainingToDistributeQty
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openPreparationModal(summary)}
                      className="min-h-[44px] px-4 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Truck className="w-4 h-4" />
                      Preparar Distribuição
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SECTION B: Registered Distributions */}
      {filterTab !== 'aguardando' && filterTab !== 'anuladas_retificadas' && (
        <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5DFD5] flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#231A14]">
                Distribuições e Entregas Registadas
              </h2>
              <p className="text-xs text-[#6A5B50]">
                Selecione uma distribuição para confirmar saída, registar
                quantidades entregues ou consultar o histórico.
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs text-[#6A5B50] whitespace-nowrap">
              {filteredDeliveries.length} registos
            </span>
          </div>

          {filteredDeliveries.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#6A5B50]">
              Nenhuma distribuição encontrada para os filtros selecionados.
            </div>
          ) : (
            <>
              {/* Mobile Cards (< md) */}
              <div className="md:hidden divide-y divide-[#E5DFD5]">
                {filteredDeliveries.map((d) => (
                  <div key={d.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono tabular-nums text-xs font-bold text-[#9A4D16]">
                          {d.code} · {d.deliveryNoteCode}
                        </p>
                        <p className="text-sm font-semibold text-[#231A14] mt-0.5">
                          {d.clientName}
                        </p>
                        <p className="text-xs text-[#6A5B50]">
                          {d.route} · {d.distributorName}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold whitespace-nowrap ${getDeliveryStatusTone(
                          d.status
                        )}`}
                      >
                        {DELIVERY_STATUS_LABELS[d.status]}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs text-[#6A5B50]">
                      <span className="font-mono tabular-nums">
                        Entregue {formatProductionQty(d.totalDeliveredQty)} /{' '}
                        {formatProductionQty(d.totalDispatchedQty)}
                      </span>
                      <span className="font-mono tabular-nums">
                        {d.orderDate} ({ORDER_SHIFT_LABELS[d.shift]})
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => openDeliveryDetail(d)}
                      className="w-full min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] hover:bg-[#F3EFE9] text-sm font-semibold text-[#231A14] whitespace-nowrap cursor-pointer"
                    >
                      {d.status === 'preparacao'
                        ? 'Confirmar Saída'
                        : isDeliveryActive(d.status)
                          ? 'Registar Entrega'
                          : 'Consultar Entrega'}
                    </button>
                  </div>
                ))}
              </div>

              {/* Desktop Table (>= md) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                      <th className="py-3 px-4">Distribuição / Guia</th>
                      <th className="py-3 px-4">Cliente</th>
                      <th className="py-3 px-4">Rota / Data</th>
                      <th className="py-3 px-4">Distribuidor</th>
                      <th className="py-3 px-4 text-right">
                        Entregue / Expedido
                      </th>
                      <th className="py-3 px-4">Estado</th>
                      <th className="py-3 px-4 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5DFD5] text-sm">
                    {filteredDeliveries.map((d) => (
                      <tr
                        key={d.id}
                        className="hover:bg-[#FAF8F5] transition-colors"
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p className="font-mono tabular-nums text-xs font-semibold text-[#231A14]">
                            {d.code}
                          </p>
                          <p className="font-mono tabular-nums text-[11px] text-[#6A5B50]">
                            Guia {d.deliveryNoteCode} · Enc. {d.orderCode}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-[#231A14]">
                            {d.clientName}
                          </p>
                          <p className="text-xs font-mono tabular-nums text-[#6A5B50]">
                            {d.clientCode || '—'}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#6A5B50] whitespace-nowrap">
                          <p className="text-[#231A14] font-medium">{d.route}</p>
                          <p className="font-mono tabular-nums">
                            {d.orderDate} ({ORDER_SHIFT_LABELS[d.shift]})
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#231A14]">
                          {d.distributorName}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-[#231A14]">
                            {formatProductionQty(d.totalDeliveredQty)}
                          </span>
                          <span className="text-[#6A5B50]">
                            {' '}
                            / {formatProductionQty(d.totalDispatchedQty)}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-block px-2.5 py-1 rounded-md border text-xs font-medium ${getDeliveryStatusTone(
                              d.status
                            )}`}
                          >
                            {DELIVERY_STATUS_LABELS[d.status]}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openDeliveryDetail(d)}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-semibold text-[#231A14] whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {d.status === 'preparacao'
                              ? 'Confirmar Saída'
                              : isDeliveryActive(d.status)
                                ? 'Registar Entrega'
                                : 'Consultar'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {/* SECTION C: Historical Read-only Annulled / Rectified Notes */}
      {(filterTab === 'anuladas_retificadas' ||
        (filterTab === 'todas' && historicalInvalidNotes.length > 0)) && (
        <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5DFD5] flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#231A14]">
                Guias Anuladas e Retificadas (Consulta Histórica)
              </h2>
              <p className="text-xs text-[#6A5B50]">
                Guias bloqueadas contra distribuição — mantidas apenas para
                rastreabilidade operacional.
              </p>
            </div>
            <span className="font-mono tabular-nums text-xs text-[#6A5B50]">
              {historicalInvalidNotes.length}
            </span>
          </div>

          {historicalInvalidNotes.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#6A5B50]">
              Não existem guias anuladas ou retificadas.
            </div>
          ) : (
            <div className="divide-y divide-[#E5DFD5]">
              {historicalInvalidNotes.map((s) => (
                <div
                  key={s.note.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-mono tabular-nums font-bold text-[#B91C1C]">
                      {s.note.code}
                    </span>{' '}
                    <span className="text-[#231A14] font-semibold">
                      · {s.note.clientName}
                    </span>{' '}
                    <span className="text-[#6A5B50]">
                      ({NOTE_STATUS_LABELS[s.note.status]} por{' '}
                      {s.note.cancelledBy || 'Operador'})
                    </span>
                    {s.note.cancellationReason && (
                      <p className="text-[#6A5B50] mt-0.5">
                        Motivo: {s.note.cancellationReason}
                      </p>
                    )}
                  </div>
                  <span className="text-[#B91C1C] font-medium whitespace-nowrap">
                    Bloqueada para distribuição
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {preparingSummary && (
        <DeliveryPrepModal
          summary={preparingSummary}
          code={prepCode}
          distributorName={prepDistributorName}
          departedAt={prepDepartedAt}
          notes={prepNotes}
          uniqueDistributors={uniqueDistributors}
          error={prepError}
          saving={prepSaving}
          onChangeCode={setPrepCode}
          onChangeDistributorName={setPrepDistributorName}
          onChangeDepartedAt={setPrepDepartedAt}
          onChangeNotes={setPrepNotes}
          onClose={() => setPreparingNoteId(null)}
          onSubmit={handleSubmitPreparation}
        />
      )}
    </div>
  );
}
