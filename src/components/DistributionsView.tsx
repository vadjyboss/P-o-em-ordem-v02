import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  Minus,
  PackageCheck,
  Phone,
  Plus,
  Search,
  ShieldAlert,
  Truck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  ClientRecord,
  DELIVERY_DIVERGENCE_REASONS,
  DELIVERY_DIVERGENCE_REASON_LABELS,
  DELIVERY_STATUS_LABELS,
  DeliveryCorrectionInput,
  DeliveryCreateInput,
  DeliveryDivergenceReason,
  DeliveryItemRecord,
  DeliveryLineRecordInput,
  DeliveryNoteDistributionSummary,
  DeliveryNoteItemRecord,
  DeliveryNoteRecord,
  DeliveryNoteStatus,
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
  computePendingQty,
  evaluateDeliveryOutcome,
  formatDateTimeLabel,
  formatLocalDateTimeInput,
  suggestNextDeliveryCode,
} from '../utils/delivery';
import {formatProductionQty} from '../utils/production';
import {
  deriveDistributorId,
  normalizeProductionQty,
  unitAllowsDecimals,
  validateDeliveryCorrectionInput,
  validateDeliveryCreate,
  validateDeliveryInterruptionInput,
  validateDeliveryOutcomeInput,
} from '../utils/validation';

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

const NOTE_STATUS_LABELS: Record<DeliveryNoteStatus, string> = {
  emitida: 'Emitida',
  anulada: 'Anulada',
  retificada: 'Retificada',
};

function getDeliveryStatusTone(status: DeliveryStatus): string {
  switch (status) {
    case 'entregue':
      return 'text-[#15803D] bg-[#F0FDF4] border-[#BBF7D0]';
    case 'entregue_com_divergencia':
      return 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]';
    case 'entrega_parcial':
      return 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]';
    case 'em_distribuicao':
      return 'text-[#9A4D16] bg-[#FFF7ED] border-[#FED7AA]';
    case 'distribuicao_interrompida':
      return 'text-[#52453B] bg-[#F3EFE9] border-[#DCD4C8]';
    case 'preparacao':
    default:
      return 'text-[#231A14] bg-[#FAF8F5] border-[#E5DFD5]';
  }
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

  // Selected guide for preparing a new distribution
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

  // Active delivery inspection / recording view
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<string | null>(
    null
  );

  // Preparation-stage departure editor for an existing `preparacao` delivery
  const [depDistributorName, setDepDistributorName] = useState('');
  const [depAt, setDepAt] = useState('');
  const [depNotes, setDepNotes] = useState('');
  const [depError, setDepError] = useState('');
  const [depSaving, setDepSaving] = useState(false);

  // Active outcome form state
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

  // Interruption modal
  const [interruptModalOpen, setInterruptModalOpen] = useState(false);
  const [interruptReason, setInterruptReason] = useState('');
  const [interruptNotes, setInterruptNotes] = useState('');
  const [interruptError, setInterruptError] = useState('');
  const [interruptSaving, setInterruptSaving] = useState(false);

  // Audited correction modal for concluded deliveries
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [corrBy, setCorrBy] = useState(userDisplayName || '');
  const [corrReason, setCorrReason] = useState('');
  const [corrDeliveredAt, setCorrDeliveredAt] = useState('');
  const [corrReceivedBy, setCorrReceivedBy] = useState('');
  const [corrNotes, setCorrNotes] = useState('');
  const [corrOverLimitAuth, setCorrOverLimitAuth] = useState(false);
  const [corrOverLimitJustification, setCorrOverLimitJustification] =
    useState('');
  const [corrMode, setCorrMode] = useState<'concluir' | 'parcial'>('concluir');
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
        d.status !== 'entregue' &&
        d.status !== 'entregue_com_divergencia'
      ) {
        return false;
      }
      if (filterTab === 'com_divergencia' && !d.hasDivergence) {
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
    setOutLines(
      items.map((it) => ({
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
      }))
    );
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
        const items = summary.lines
          .filter((l) => l.remainingToDistributeQty > 0)
          .map((l, idx) => ({
            itemId: `pending_${idx}`,
            deliveryNoteItemId: l.deliveryNoteItemId,
            productId: l.productId,
            productName: l.productName,
            unit: l.unit,
            dispatchedQty: l.remainingToDistributeQty,
            deliveredQty: l.remainingToDistributeQty,
            isRecorded: false,
            divergenceReason: '' as const,
            divergenceNotes: '',
            overLimitAuthorized: false,
          }));
        setSelectedDeliveryId(newId);
        setOutDistributorName(prepDistributorName.trim());
        setOutDeliveredAt(formatLocalDateTimeInput());
        setOutReceivedBy('');
        setOutNotes(prepNotes.trim());
        setOutOverLimitAuth(false);
        setOutOverLimitJustification('');
        setOutLines(items);
      }
    } catch (err) {
      setPrepError(
        err instanceof Error ? err.message : 'Erro ao criar distribuição.'
      );
    } finally {
      setPrepSaving(false);
    }
  };

  const selectedDelivery = useMemo(
    () => deliveries.find((d) => d.id === selectedDeliveryId) ?? null,
    [deliveries, selectedDeliveryId]
  );

  const selectedDeliveryItems = useMemo(
    () =>
      selectedDelivery ? (itemsByDeliveryId.get(selectedDelivery.id) ?? []) : [],
    [selectedDelivery, itemsByDeliveryId]
  );

  // Sync outLines when subscription hydrates real IDs right after creation (supports multi-batch arrival)
  React.useEffect(() => {
    if (!selectedDelivery) return;
    if (selectedDeliveryItems.length === 0) return;
    const existingById = new Map(outLines.map((l) => [l.itemId, l]));
    const allItemsPresent =
      outLines.length === selectedDeliveryItems.length &&
      selectedDeliveryItems.every((it) => existingById.has(it.id));
    if (!allItemsPresent) {
      setOutLines(
        selectedDeliveryItems.map((it) => {
          const prev = existingById.get(it.id);
          if (prev) return prev;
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
        })
      );
    }
  }, [selectedDelivery, selectedDeliveryItems, outLines]);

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

  const stepLineQty = (line: DeliveryLineRecordInput, delta: number) => {
    const step = unitAllowsDecimals(line.unit) ? 0.5 : 1;
    const nextQty = Math.max(
      0,
      normalizeProductionQty(line.deliveredQty + delta * step, line.unit)
    );
    updateOutLine(line.itemId, {
      deliveredQty: nextQty,
      isRecorded: true,
    });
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

  const buildOutcomePayload = (mode: 'parcial' | 'concluir'): DeliveryOutcomeInput => ({
    distributorId: deriveDistributorId(outDistributorName),
    distributorName: outDistributorName,
    deliveredAt: outDeliveredAt,
    receivedBy: outReceivedBy,
    notes: outNotes,
    overLimitAuthorized:
      outOverLimitAuth || outLines.some((l) => l.deliveredQty > l.dispatchedQty),
    overLimitJustification: outOverLimitJustification,
    mode,
    lines: outLines,
  });

  const handleRequestOutcome = async (mode: 'parcial' | 'concluir') => {
    if (!selectedDelivery) return;
    if (
      selectedDeliveryItems.length === 0 ||
      outLines.some((l) => l.itemId.startsWith('pending_'))
    ) {
      setOutError(
        'Os artigos da distribuição ainda estão a sincronizar. Aguarde um instante e tente novamente.'
      );
      return;
    }
    const payload = buildOutcomePayload(mode);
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
    setCorrMode(
      selectedDelivery.status === 'entrega_parcial' ? 'parcial' : 'concluir'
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
      mode: corrMode,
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

  // Live outcome preview for active recording view
  const activePreview =
    selectedDelivery && outLines.length > 0
      ? evaluateDeliveryOutcome(
          outLines,
          outOverLimitAuth ||
            outLines.some((l) => l.deliveredQty > l.dispatchedQty),
          'concluir'
        )
      : null;

  const anyOverLimitInForm = outLines.some(
    (l) => l.deliveredQty > l.dispatchedQty
  );

  // DETAIL / DELIVERY EXECUTION VIEW
  if (selectedDelivery) {
    const isConcluded = isDeliveryConcluded(selectedDelivery.status);
    const isActive = isDeliveryActive(selectedDelivery.status);
    const isInterrupted =
      selectedDelivery.status === 'distribuicao_interrompida';

    return (
      <div className="space-y-6 pb-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedDeliveryId(null)}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-sm font-medium text-[#231A14] inline-flex items-center gap-2 self-start cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 text-[#6A5B50]" />
            Voltar ao Painel de Distribuição
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold ${getDeliveryStatusTone(
                selectedDelivery.status
              )}`}
            >
              {DELIVERY_STATUS_LABELS[selectedDelivery.status]}
            </span>

            {isActive && (
              <button
                type="button"
                onClick={() => {
                  setInterruptReason('');
                  setInterruptNotes(selectedDelivery.notes || '');
                  setInterruptError('');
                  setInterruptModalOpen(true);
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-xs font-semibold text-[#B91C1C] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <XCircle className="w-4 h-4" />
                Interromper Distribuição
              </button>
            )}

            {isConcluded && (
              <button
                type="button"
                onClick={openCorrectionModal}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-semibold text-[#231A14] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldAlert className="w-4 h-4 text-[#9A4D16]" />
                Registar Correção Auditada
              </button>
            )}
          </div>
        </div>

        {/* Header & Client Delivery Info Card */}
        <section className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b border-[#E5DFD5]">
            <div>
              <p className="font-mono tabular-nums text-xs text-[#9A4D16] font-semibold">
                {selectedDelivery.code} · Guia {selectedDelivery.deliveryNoteCode}{' '}
                · Enc. {selectedDelivery.orderCode}
              </p>
              <h1 className="text-xl sm:text-2xl font-bold text-[#231A14] mt-1">
                {selectedDelivery.clientName}
              </h1>
              <p className="text-xs text-[#6A5B50] mt-0.5">
                {selectedDelivery.clientCode
                  ? `Código ${selectedDelivery.clientCode} · `
                  : ''}
                {selectedDelivery.orderDate} · Turno{' '}
                {ORDER_SHIFT_LABELS[selectedDelivery.shift]}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-4 sm:gap-6 text-right">
              <div>
                <p className="text-[11px] text-[#6A5B50]">Expedido</p>
                <p className="font-mono tabular-nums text-lg font-semibold text-[#231A14]">
                  {formatProductionQty(selectedDelivery.totalDispatchedQty)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#6A5B50]">Entregue</p>
                <p className="font-mono tabular-nums text-lg font-semibold text-[#15803D]">
                  {formatProductionQty(selectedDelivery.totalDeliveredQty)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#6A5B50]">Pendente</p>
                <p className="font-mono tabular-nums text-lg font-semibold text-[#B45309]">
                  {formatProductionQty(selectedDelivery.totalPendingQty)}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-[#9A4D16] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#231A14]">
                  {selectedDelivery.route}
                  {selectedDelivery.clientZone
                    ? ` · ${selectedDelivery.clientZone}`
                    : ''}
                </p>
                <p className="text-[#6A5B50] mt-0.5">
                  {selectedDelivery.clientAddress || 'Morada não indicada'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <Phone className="w-4 h-4 text-[#9A4D16] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#231A14]">Contacto Cliente</p>
                {selectedDelivery.clientContact ? (
                  <a
                    href={`tel:${selectedDelivery.clientContact}`}
                    className="text-[#9A4D16] underline font-mono tabular-nums mt-0.5 inline-block"
                  >
                    {selectedDelivery.clientContact}
                  </a>
                ) : (
                  <p className="text-[#6A5B50] mt-0.5">Não indicado</p>
                )}
              </div>
            </div>

            <div className="flex items-start gap-2">
              <Truck className="w-4 h-4 text-[#9A4D16] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#231A14]">Distribuidor</p>
                <p className="text-[#6A5B50] mt-0.5">
                  {selectedDelivery.distributorName}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2">
              <Clock className="w-4 h-4 text-[#9A4D16] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#231A14]">Saída / Entrega</p>
                <p className="text-[#6A5B50] mt-0.5">
                  Saída: {formatDateTimeLabel(selectedDelivery.departedAt)}
                </p>
                {selectedDelivery.deliveredAt && (
                  <p className="text-[#6A5B50]">
                    Entrega: {formatDateTimeLabel(selectedDelivery.deliveredAt)}
                  </p>
                )}
              </div>
            </div>
          </div>

          {selectedDelivery.hasDivergence && selectedDelivery.divergenceSummary && (
            <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Divergência registada</p>
                <p className="mt-0.5">{selectedDelivery.divergenceSummary}</p>
              </div>
            </div>
          )}

          {isInterrupted && selectedDelivery.interruptionReason && (
            <div className="p-3 rounded-lg bg-[#F3EFE9] border border-[#DCD4C8] text-xs text-[#231A14]">
              <p className="font-semibold">
                Distribuição interrompida — motivo registado:
              </p>
              <p className="mt-0.5 text-[#52453B]">
                {selectedDelivery.interruptionReason}
              </p>
            </div>
          )}

          {isConcluded && (
            <div className="p-3 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] text-xs text-[#52453B] flex items-start gap-2">
              <Lock className="w-4 h-4 text-[#6A5B50] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#231A14]">
                  Entrega concluída e bloqueada contra edição silenciosa
                </p>
                <p className="mt-0.5">
                  Recebido por:{' '}
                  <strong className="text-[#231A14]">
                    {selectedDelivery.receivedBy}
                  </strong>{' '}
                  em {formatDateTimeLabel(selectedDelivery.deliveredAt)}.
                  {selectedDelivery.correctionCount > 0 &&
                    ` Correções auditadas: ${selectedDelivery.correctionCount} (última por ${selectedDelivery.lastCorrectedBy}: ${selectedDelivery.lastCorrectionReason}).`}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* STEP 1: Confirm departure when in 'preparacao' */}
        {selectedDelivery.status === 'preparacao' && (
          <section className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#231A14]">
                Confirmar Saída da Padaria
              </h2>
              <p className="text-xs text-[#6A5B50] mt-0.5">
                Esta distribuição encontra-se em preparação. Confirme o
                distribuidor e a hora de saída para iniciar o percurso de
                entrega.
              </p>
            </div>

            {depError && (
              <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                {depError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                  Distribuidor / Motorista Responsável *
                </label>
                <input
                  type="text"
                  value={depDistributorName}
                  onChange={(e) => setDepDistributorName(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                  Data e Hora de Saída *
                </label>
                <input
                  type="datetime-local"
                  value={depAt}
                  onChange={(e) => setDepAt(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                Observações de Saída
              </label>
              <textarea
                rows={2}
                value={depNotes}
                onChange={(e) => setDepNotes(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
                placeholder="Ex.: Carga conferida à porta da expedição..."
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={depSaving}
                onClick={handleConfirmDepartureSubmit}
                className="min-h-[48px] px-5 py-2.5 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Truck className="w-4 h-4" />
                {depSaving
                  ? 'A confirmar saída...'
                  : 'Confirmar Saída para Distribuição'}
              </button>
            </div>
          </section>
        )}

        {/* STEP 2: Mobile-first Delivery Execution Form (em_distribuicao / entrega_parcial) */}
        {(selectedDelivery.status === 'em_distribuicao' ||
          selectedDelivery.status === 'entrega_parcial') && (
          <section className="space-y-4">
            <div className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E5DFD5]">
                <div>
                  <h2 className="text-base font-semibold text-[#231A14]">
                    Registo de Entrega por Artigo
                  </h2>
                  <p className="text-xs text-[#6A5B50] mt-0.5">
                    Confirme as quantidades entregues ao cliente. Qualquer
                    diferença para menos exige motivo de ocorrência; quantidades
                    pendentes não são classificadas como devolução automática.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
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
                  className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] hover:bg-[#F3EFE9] text-xs font-semibold text-[#231A14] whitespace-nowrap self-start sm:self-auto cursor-pointer"
                >
                  Confirmar Tudo Igual ao Expedido
                </button>
              </div>

              <div className="space-y-3">
                {outLines.map((line) => {
                  const itemMeta = selectedDeliveryItems.find(
                    (i) => i.id === line.itemId
                  );
                  const pendingQty = computePendingQty(
                    line.dispatchedQty,
                    line.deliveredQty
                  );
                  const isShortfall = line.deliveredQty < line.dispatchedQty;
                  const isOver = line.deliveredQty > line.dispatchedQty;
                  const step = unitAllowsDecimals(line.unit) ? 0.5 : 1;

                  return (
                    <div
                      key={line.itemId}
                      className={`p-4 rounded-xl border space-y-3 ${
                        isOver
                          ? 'border-[#FDE68A] bg-[#FFFBEB]/50'
                          : isShortfall
                            ? 'border-[#FECACA] bg-[#FEF2F2]/40'
                            : 'border-[#E5DFD5] bg-[#FAF8F5]/60'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-[#6A5B50]">
                            <span>{itemMeta?.internalCode}</span>
                            <span>·</span>
                            <span>Primavera: {itemMeta?.primaveraRef}</span>
                            <span>·</span>
                            <span>{line.unit}</span>
                          </div>
                          <p className="text-sm sm:text-base font-semibold text-[#231A14] mt-0.5">
                            {line.productName}
                          </p>
                        </div>

                        <label className="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-lg border border-[#E5DFD5] bg-white text-xs font-medium text-[#231A14] cursor-pointer self-start">
                          <input
                            type="checkbox"
                            checked={line.isRecorded}
                            onChange={(e) =>
                              updateOutLine(line.itemId, {
                                isRecorded: e.target.checked,
                              })
                            }
                            className="w-4 h-4 accent-[#9A4D16]"
                          />
                          Artigo conferido
                        </label>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                        <div className="md:col-span-3">
                          <p className="text-[11px] text-[#6A5B50]">
                            Expedido na Guia
                          </p>
                          <p className="font-mono tabular-nums text-lg font-semibold text-[#231A14] mt-0.5">
                            {formatProductionQty(line.dispatchedQty)}{' '}
                            <span className="text-xs font-normal text-[#6A5B50]">
                              {line.unit}
                            </span>
                          </p>
                        </div>

                        <div className="md:col-span-5">
                          <label className="block text-[11px] font-medium text-[#231A14] mb-1">
                            Quantidade Entregue *
                          </label>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`Diminuir quantidade de ${line.productName}`}
                              onClick={() => stepLineQty(line, -1)}
                              className="min-w-[44px] min-h-[44px] rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] flex items-center justify-center text-[#231A14] cursor-pointer"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <input
                              type="number"
                              min={0}
                              step={step}
                              value={line.deliveredQty}
                              onChange={(e) => {
                                const parsed = Number(e.target.value);
                                updateOutLine(line.itemId, {
                                  deliveredQty: Number.isFinite(parsed)
                                    ? parsed
                                    : 0,
                                  isRecorded: true,
                                });
                              }}
                              className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] bg-white text-center font-mono tabular-nums text-base font-semibold text-[#231A14]"
                            />
                            <button
                              type="button"
                              aria-label={`Aumentar quantidade de ${line.productName}`}
                              onClick={() => stepLineQty(line, 1)}
                              className="min-w-[44px] min-h-[44px] rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] flex items-center justify-center text-[#231A14] cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateOutLine(line.itemId, {
                                  deliveredQty: line.dispatchedQty,
                                  isRecorded: true,
                                  divergenceReason: '',
                                })
                              }
                              className="min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] whitespace-nowrap cursor-pointer"
                            >
                              = Expedido
                            </button>
                          </div>
                        </div>

                        <div className="md:col-span-4">
                          <p className="text-[11px] text-[#6A5B50]">
                            Pendente / Por Entregar
                          </p>
                          <p
                            className={`font-mono tabular-nums text-lg font-semibold mt-0.5 ${
                              pendingQty > 0
                                ? 'text-[#B91C1C]'
                                : 'text-[#15803D]'
                            }`}
                          >
                            {formatProductionQty(pendingQty)}{' '}
                            <span className="text-xs font-normal text-[#6A5B50]">
                              {pendingQty > 0
                                ? '(em aberto, não é devolução)'
                                : '(sem pendente)'}
                            </span>
                          </p>
                        </div>
                      </div>

                      {isShortfall && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#FECACA]/70">
                          <div>
                            <label className="block text-xs font-semibold text-[#B91C1C] mb-1">
                              Motivo da Ocorrência / Divergência *
                            </label>
                            <select
                              value={line.divergenceReason}
                              onChange={(e) =>
                                updateOutLine(line.itemId, {
                                  divergenceReason: e.target
                                    .value as DeliveryDivergenceReason,
                                  isRecorded: true,
                                })
                              }
                              className="w-full min-h-[44px] px-3 rounded-lg border border-[#FCA5A5] bg-white text-sm text-[#231A14]"
                            >
                              <option value="">
                                Selecione o motivo obrigatório...
                              </option>
                              {DELIVERY_DIVERGENCE_REASONS.map((reason) => (
                                <option key={reason} value={reason}>
                                  {DELIVERY_DIVERGENCE_REASON_LABELS[reason]}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#231A14] mb-1">
                              Notas da Ocorrência (Opcional)
                            </label>
                            <input
                              type="text"
                              value={line.divergenceNotes}
                              onChange={(e) =>
                                updateOutLine(line.itemId, {
                                  divergenceNotes: e.target.value,
                                })
                              }
                              placeholder="Detalhe complementar do sucedido no cliente..."
                              className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
                            />
                          </div>
                        </div>
                      )}

                      {isOver && (
                        <div className="p-2.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E]">
                          Quantidade acima do expedido ({line.dispatchedQty}{' '}
                          {line.unit}). Requer autorização excecional e
                          justificação abaixo.
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Confirmation & Reception Metadata */}
            <div className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-semibold text-[#231A14]">
                Confirmação no Cliente
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Distribuidor Responsável *
                  </label>
                  <input
                    type="text"
                    value={outDistributorName}
                    onChange={(e) => setOutDistributorName(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Data e Hora da Entrega *
                  </label>
                  <input
                    type="datetime-local"
                    value={outDeliveredAt}
                    onChange={(e) => setOutDeliveredAt(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Recebido por (Cliente) *
                  </label>
                  <input
                    type="text"
                    value={outReceivedBy}
                    onChange={(e) => setOutReceivedBy(e.target.value)}
                    placeholder="Nome de quem recebeu no local"
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                  Observações da Entrega
                </label>
                <textarea
                  rows={2}
                  value={outNotes}
                  onChange={(e) => setOutNotes(e.target.value)}
                  placeholder="Notas operacionais da descarga ou contacto no cliente..."
                  className="w-full px-3 py-2.5 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
                />
              </div>

              {(anyOverLimitInForm || outOverLimitAuth) && (
                <div className="p-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] space-y-3">
                  <label className="flex items-center gap-2.5 text-xs font-semibold text-[#92400E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={outOverLimitAuth}
                      onChange={(e) => setOutOverLimitAuth(e.target.checked)}
                      className="w-4 h-4 accent-[#9A4D16]"
                    />
                    Autorizar entrega excecional acima da quantidade expedida na
                    guia
                  </label>
                  <div>
                    <label className="block text-xs font-medium text-[#92400E] mb-1">
                      Justificação Obrigatória (mín. 5 caracteres) *
                    </label>
                    <input
                      type="text"
                      value={outOverLimitJustification}
                      onChange={(e) =>
                        setOutOverLimitJustification(e.target.value)
                      }
                      placeholder="Ex.: Reforço de última hora autorizado pela gerência..."
                      className="w-full min-h-[44px] px-3 rounded-lg border border-[#F59E0B] bg-white text-sm text-[#231A14]"
                    />
                  </div>
                </div>
              )}

              {outError && (
                <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                  {outError}
                </div>
              )}

              {confirmConclusionOpen && activePreview && (
                <div className="p-4 rounded-xl border border-[#9A4D16]/40 bg-[#FFF7ED] space-y-3">
                  <p className="text-sm font-semibold text-[#231A14]">
                    Confirmar conclusão da entrega {selectedDelivery.code}?
                  </p>
                  <p className="text-xs text-[#52453B]">
                    Total entregue:{' '}
                    <strong className="font-mono tabular-nums">
                      {formatProductionQty(activePreview.totalDeliveredQty)}
                    </strong>{' '}
                    · Pendente:{' '}
                    <strong className="font-mono tabular-nums">
                      {formatProductionQty(activePreview.totalPendingQty)}
                    </strong>{' '}
                    · Estado final:{' '}
                    <strong>{DELIVERY_STATUS_LABELS[activePreview.status]}</strong>{' '}
                    · Recebedor: <strong>{outReceivedBy}</strong>. Após
                    concluir, alterações só poderão ser feitas por correção
                    auditada.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={outSaving}
                      onClick={() => handleRequestOutcome('concluir')}
                      className="min-h-[44px] px-4 py-2 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {outSaving ? 'A gravar...' : 'Sim, Confirmar Conclusão'}
                    </button>
                    <button
                      type="button"
                      disabled={outSaving}
                      onClick={() => setConfirmConclusionOpen(false)}
                      className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white text-xs font-medium text-[#231A14] cursor-pointer"
                    >
                      Rever Quantidades
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={outSaving}
                  onClick={() => handleRequestOutcome('parcial')}
                  className="min-h-[48px] px-5 py-2.5 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-sm font-semibold text-[#231A14] cursor-pointer disabled:opacity-60"
                >
                  Registar Entrega Parcial
                </button>
                <button
                  type="button"
                  disabled={outSaving}
                  onClick={() => handleRequestOutcome('concluir')}
                  className="min-h-[48px] px-6 py-2.5 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <UserCheck className="w-4 h-4" />
                  Concluir Entrega
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Read-only Item Breakdown (Shown for preparacao, concluded, or interrupted) */}
        {(selectedDelivery.status === 'preparacao' ||
          isConcluded ||
          isInterrupted) && (
          <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5DFD5]">
              <h2 className="text-base font-semibold text-[#231A14]">
                Artigos da Distribuição
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                    <th className="py-3 px-4">Código / Primavera</th>
                    <th className="py-3 px-4">Produto</th>
                    <th className="py-3 px-4">Unidade</th>
                    <th className="py-3 px-4 text-right">Expedido</th>
                    <th className="py-3 px-4 text-right">Entregue</th>
                    <th className="py-3 px-4 text-right">Pendente</th>
                    <th className="py-3 px-4">Ocorrência / Correção</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5DFD5] text-sm">
                  {selectedDeliveryItems.map((it) => (
                    <tr key={it.id}>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#6A5B50] whitespace-nowrap">
                        {it.internalCode} · {it.primaveraRef}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#231A14]">
                        {it.productName}
                      </td>
                      <td className="py-3 px-4 text-[#6A5B50]">{it.unit}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatProductionQty(it.dispatchedQty)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#15803D]">
                        {formatProductionQty(it.deliveredQty)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#B45309]">
                        {formatProductionQty(it.pendingQty)}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#6A5B50]">
                        {it.divergenceReason ? (
                          <span className="text-[#B91C1C] font-medium">
                            {DELIVERY_DIVERGENCE_REASON_LABELS[it.divergenceReason]}
                            {it.divergenceNotes ? ` — ${it.divergenceNotes}` : ''}
                          </span>
                        ) : (
                          'Conforme'
                        )}
                        {it.correctedBy && (
                          <p className="text-[11px] text-[#9A4D16] mt-0.5">
                            Corrigido por {it.correctedBy}: {it.correctionReason}
                          </p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Audit Trail */}
        <section className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-2.5">
          <h3 className="text-sm font-semibold text-[#231A14]">
            Histórico e Auditoria da Distribuição
          </h3>
          <ul className="space-y-1.5 text-xs text-[#6A5B50] font-mono">
            {selectedDelivery.auditTrail.map((entry, idx) => (
              <li key={idx} className="leading-relaxed">
                {entry}
              </li>
            ))}
          </ul>
        </section>

        {/* Interrupt Distribution Modal */}
        {interruptModalOpen && (
          <div className="fixed inset-0 z-50 bg-[#231A14]/45 flex items-center justify-center p-4">
            <div className="bg-white border border-[#E5DFD5] rounded-xl max-w-lg w-full p-6 space-y-4">
              <h2 className="text-lg font-bold text-[#231A14]">
                Interromper Distribuição {selectedDelivery.code}
              </h2>
              <p className="text-xs text-[#6A5B50]">
                Ao interromper esta distribuição, a guia {selectedDelivery.deliveryNoteCode}{' '}
                poderá posteriormente reiniciar uma nova entrega apenas para as
                quantidades ainda não entregues.
              </p>

              {interruptError && (
                <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                  {interruptError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                  Motivo da Interrupção (mín. 5 caracteres) *
                </label>
                <input
                  type="text"
                  value={interruptReason}
                  onChange={(e) => setInterruptReason(e.target.value)}
                  placeholder="Ex.: Avaria na viatura ou encerramento inesperado do cliente..."
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                  Notas Adicionais
                </label>
                <textarea
                  rows={2}
                  value={interruptNotes}
                  onChange={(e) => setInterruptNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={interruptSaving}
                  onClick={() => setInterruptModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] text-sm font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={interruptSaving}
                  onClick={handleSubmitInterrupt}
                  className="min-h-[44px] px-4 py-2 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {interruptSaving ? 'A interromper...' : 'Confirmar Interrupção'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Audited Post-Conclusion Correction Modal */}
        {correctionModalOpen && (
          <div className="fixed inset-0 z-50 bg-[#231A14]/45 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white border border-[#E5DFD5] rounded-xl max-w-3xl w-full p-6 space-y-4 my-8 max-h-[90vh] overflow-y-auto">
              <div>
                <h2 className="text-lg font-bold text-[#231A14]">
                  Correção Auditada Pós-Conclusão · {selectedDelivery.code}
                </h2>
                <p className="text-xs text-[#6A5B50] mt-0.5">
                  Entregas concluídas exigem responsável, justificação e registo
                  em trilha de auditoria.
                </p>
              </div>

              {corrError && (
                <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                  {corrError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1">
                    Responsável pela Correção *
                  </label>
                  <input
                    type="text"
                    value={corrBy}
                    onChange={(e) => setCorrBy(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1">
                    Motivo da Correção (mín. 5 caracteres) *
                  </label>
                  <input
                    type="text"
                    value={corrReason}
                    onChange={(e) => setCorrReason(e.target.value)}
                    placeholder="Ex.: Conferência de retorno revelou 2 sacos pendentes..."
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1">
                    Recebido por *
                  </label>
                  <input
                    type="text"
                    value={corrReceivedBy}
                    onChange={(e) => setCorrReceivedBy(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1">
                    Data e Hora da Entrega *
                  </label>
                  <input
                    type="datetime-local"
                    value={corrDeliveredAt}
                    onChange={(e) => setCorrDeliveredAt(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                {corrLines.map((line) => (
                  <div
                    key={line.itemId}
                    className="p-3 rounded-lg border border-[#E5DFD5] bg-[#FAF8F5] grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
                  >
                    <div className="sm:col-span-5">
                      <p className="text-sm font-medium text-[#231A14]">
                        {line.productName}
                      </p>
                      <p className="text-xs text-[#6A5B50]">
                        Expedido: {formatProductionQty(line.dispatchedQty)}{' '}
                        {line.unit}
                      </p>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] text-[#6A5B50] mb-0.5">
                        Qtd. Entregue
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={unitAllowsDecimals(line.unit) ? 0.5 : 1}
                        value={line.deliveredQty}
                        onChange={(e) => {
                          const parsed = Number(e.target.value);
                          setCorrLines((prev) =>
                            prev.map((l) =>
                              l.itemId === line.itemId
                                ? {
                                    ...l,
                                    deliveredQty: normalizeProductionQty(
                                      Number.isFinite(parsed) ? parsed : 0,
                                      l.unit
                                    ),
                                    isRecorded: true,
                                    divergenceReason:
                                      parsed >= l.dispatchedQty
                                        ? ''
                                        : l.divergenceReason,
                                  }
                                : l
                            )
                          );
                        }}
                        className="w-full min-h-[40px] px-2.5 rounded-lg border border-[#DCD4C8] bg-white font-mono tabular-nums text-sm"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      {line.deliveredQty < line.dispatchedQty ? (
                        <select
                          value={line.divergenceReason}
                          onChange={(e) =>
                            setCorrLines((prev) =>
                              prev.map((l) =>
                                l.itemId === line.itemId
                                  ? {
                                      ...l,
                                      divergenceReason: e.target
                                        .value as DeliveryDivergenceReason,
                                    }
                                  : l
                              )
                            )
                          }
                          className="w-full min-h-[40px] px-2 rounded-lg border border-[#FCA5A5] bg-white text-xs"
                        >
                          <option value="">Motivo obrigatório...</option>
                          {DELIVERY_DIVERGENCE_REASONS.map((r) => (
                            <option key={r} value={r}>
                              {DELIVERY_DIVERGENCE_REASON_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs text-[#15803D]">
                          Sem falta
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {(corrLines.some((l) => l.deliveredQty > l.dispatchedQty) ||
                corrOverLimitAuth) && (
                <div className="p-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] space-y-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#92400E]">
                    <input
                      type="checkbox"
                      checked={corrOverLimitAuth}
                      onChange={(e) => setCorrOverLimitAuth(e.target.checked)}
                    />
                    Autorizar entrega acima do expedido na guia
                  </label>
                  <input
                    type="text"
                    value={corrOverLimitJustification}
                    onChange={(e) =>
                      setCorrOverLimitJustification(e.target.value)
                    }
                    placeholder="Justificação da quantidade acima do expedido..."
                    className="w-full min-h-[40px] px-3 rounded-lg border border-[#F59E0B] bg-white text-xs"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={corrSaving}
                  onClick={() => setCorrectionModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] text-sm font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={corrSaving}
                  onClick={handleSubmitCorrection}
                  className="min-h-[44px] px-5 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {corrSaving ? 'A gravar...' : 'Gravar Correção Auditada'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // MAIN DISTRIBUTION PANEL VIEW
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
              className={`min-h-[40px] px-3.5 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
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
              className="min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-xs font-medium text-[#6A5B50] hover:text-[#231A14] cursor-pointer"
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
            <span className="font-mono tabular-nums text-xs font-medium text-[#6A5B50]">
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
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono tabular-nums text-xs font-bold text-[#9A4D16]">
                        {summary.note.code}
                      </span>
                      <span className="text-xs text-[#6A5B50] font-mono tabular-nums">
                        Enc. {summary.note.orderCode}
                      </span>
                      <span className="text-xs text-[#6A5B50]">
                        · {summary.note.orderDate} ({ORDER_SHIFT_LABELS[summary.note.shift]})
                      </span>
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
                        : ''}{' '}
                      {summary.note.clientAddress
                        ? `· ${summary.note.clientAddress}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
                    <div className="text-left md:text-right">
                      <p className="text-[11px] text-[#6A5B50]">
                        {summary.lines.length} artigos · Qtd. a distribuir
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
                      className="min-h-[44px] px-4 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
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

      {/* SECTION B: Active, Partial, Concluded & Interrupted Distributions */}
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
            <span className="font-mono tabular-nums text-xs text-[#6A5B50]">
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
                      <span>
                        {d.orderDate} ({ORDER_SHIFT_LABELS[d.shift]})
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => openDeliveryDetail(d)}
                      className="w-full min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] hover:bg-[#F3EFE9] text-sm font-semibold text-[#231A14] cursor-pointer"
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
                          <p className="text-xs text-[#6A5B50]">
                            {d.clientCode || '—'}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#6A5B50] whitespace-nowrap">
                          <p className="text-[#231A14] font-medium">{d.route}</p>
                          <p>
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
                            className="min-h-[40px] px-3.5 py-1.5 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-semibold text-[#231A14] cursor-pointer"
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
                    <span className="font-mono font-bold text-[#B91C1C]">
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

      {/* Preparation Modal for Selected Emitted Guide */}
      {preparingSummary && (
        <div className="fixed inset-0 z-50 bg-[#231A14]/45 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E5DFD5] rounded-xl max-w-3xl w-full p-6 space-y-5 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#E5DFD5]">
              <div>
                <p className="font-mono tabular-nums text-xs font-semibold text-[#9A4D16]">
                  Guia {preparingSummary.note.code} · Encomenda{' '}
                  {preparingSummary.note.orderCode}
                </p>
                <h2 className="text-lg font-bold text-[#231A14] mt-0.5">
                  Preparar Distribuição — {preparingSummary.note.clientName}
                </h2>
                <p className="text-xs text-[#6A5B50] mt-0.5">
                  {preparingSummary.note.route}
                  {preparingSummary.note.clientZone
                    ? ` (${preparingSummary.note.clientZone})`
                    : ''}{' '}
                  · {preparingSummary.note.clientAddress} · Contacto:{' '}
                  {preparingSummary.clientContact || '—'} ·{' '}
                  {preparingSummary.note.orderDate} (
                  {ORDER_SHIFT_LABELS[preparingSummary.note.shift]})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreparingNoteId(null)}
                className="min-h-[40px] min-w-[40px] rounded-lg border border-[#E5DFD5] text-[#6A5B50] hover:text-[#231A14] cursor-pointer"
                aria-label="Fechar"
              >
                ✕
              </button>
            </div>

            {prepError && (
              <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                {prepError}
              </div>
            )}

            <div className="overflow-x-auto border border-[#E5DFD5] rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FAF8F5] border-b border-[#E5DFD5] text-[#6A5B50]">
                    <th className="py-2.5 px-3">Ref. Primavera</th>
                    <th className="py-2.5 px-3">Produto</th>
                    <th className="py-2.5 px-3">Unidade</th>
                    <th className="py-2.5 px-3 text-right">Qtd. Expedida</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5DFD5]">
                  {preparingSummary.lines
                    .filter((l) => l.remainingToDistributeQty > 0)
                    .map((line) => (
                      <tr key={line.deliveryNoteItemId}>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-[#6A5B50]">
                          {line.primaveraRef || line.internalCode}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-[#231A14]">
                          {line.productName}
                        </td>
                        <td className="py-2.5 px-3 text-[#6A5B50]">
                          {line.unit}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#231A14]">
                          {formatProductionQty(line.remainingToDistributeQty)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#231A14] mb-1">
                  Código da Distribuição *
                </label>
                <input
                  type="text"
                  value={prepCode}
                  onChange={(e) => setPrepCode(e.target.value.toUpperCase())}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] font-mono tabular-nums text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#231A14] mb-1">
                  Distribuidor Responsável *
                </label>
                <input
                  type="text"
                  list="distributors-datalist"
                  value={prepDistributorName}
                  onChange={(e) => setPrepDistributorName(e.target.value)}
                  placeholder="Nome do motorista / estafeta"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-sm"
                />
                <datalist id="distributors-datalist">
                  {uniqueDistributors.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#231A14] mb-1">
                  Data / Hora de Saída *
                </label>
                <input
                  type="datetime-local"
                  value={prepDepartedAt}
                  onChange={(e) => setPrepDepartedAt(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#231A14] mb-1">
                Observações de Distribuição
              </label>
              <textarea
                rows={2}
                value={prepNotes}
                onChange={(e) => setPrepNotes(e.target.value)}
                placeholder="Instruções de rota, contacto ou entrega..."
                className="w-full px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-3 pt-2 border-t border-[#E5DFD5]">
              <button
                type="button"
                disabled={prepSaving}
                onClick={() => setPreparingNoteId(null)}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] text-sm font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={prepSaving}
                onClick={() => handleSubmitPreparation(false)}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] hover:bg-[#F3EFE9] text-sm font-semibold text-[#231A14] cursor-pointer disabled:opacity-60"
              >
                Guardar em Preparação
              </button>
              <button
                type="button"
                disabled={prepSaving}
                onClick={() => handleSubmitPreparation(true)}
                className="min-h-[44px] px-5 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Truck className="w-4 h-4" />
                {prepSaving
                  ? 'A iniciar...'
                  : 'Confirmar Saída para Distribuição'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
