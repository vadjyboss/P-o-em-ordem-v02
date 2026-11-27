import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  CheckCircle2,
  Download,
  FileCheck2,
  FileText,
  History,
  Minus,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  Truck,
  X,
} from 'lucide-react';
import {
  ClientRecord,
  DELIVERY_NOTE_STATUS_LABELS,
  DELIVERY_NOTE_STATUS_LIST,
  DeliveryNoteCreateInput,
  DeliveryNoteItemRecord,
  DeliveryNoteLineInput,
  DeliveryNoteRecord,
  DeliveryNoteStatus,
  ORDER_SHIFT_LABELS,
  ORDER_STATUS_LABELS,
  OrderDispatchSummary,
  OrderItemRecord,
  OrderRecord,
  OrderStatus,
  ProductRecord,
  ProductionItemRecord,
  ProductionSheetRecord,
} from '../types/bakery';
import {
  buildDeliveryNoteCsv,
  buildOrderDispatchSummaries,
  determineDispatchKind,
  evaluateNoteDivergence,
  suggestNextDeliveryNoteCode,
} from '../utils/dispatch';
import {formatProductionQty, formatSignedDifference} from '../utils/production';
import {
  BLUEPRINT_CONSTRAINTS,
  normalizeProductionQty,
  unitAllowsDecimals,
  validateCancellationReason,
  validateDeliveryNoteCreate,
  ValidationErrors,
} from '../utils/validation';

interface DeliveryNotesViewProps {
  orders: OrderRecord[];
  orderItems: OrderItemRecord[];
  clients: ClientRecord[];
  products: ProductRecord[];
  productionSheets: ProductionSheetRecord[];
  productionItems: ProductionItemRecord[];
  deliveryNotes: DeliveryNoteRecord[];
  deliveryNoteItems: DeliveryNoteItemRecord[];
  userDisplayName: string;
  loading: boolean;
  onCreateDeliveryNote: (
    input: DeliveryNoteCreateInput,
    order: OrderRecord,
    client: ClientRecord | null,
    allOrderLines: OrderDispatchSummary['lines'],
    allowDuplicateOperation: boolean
  ) => Promise<string>;
  onAnnulOrRectifyNote: (
    note: DeliveryNoteRecord,
    actionStatus: 'anulada' | 'retificada',
    reason: string,
    operatorName: string
  ) => Promise<void>;
  onTransitionOrderStatus: (
    orderId: string,
    fromStatus: OrderStatus,
    toStatus: OrderStatus
  ) => Promise<void>;
}

interface DraftDispatchLineState {
  dispatchedQty: number;
  itemNotes: string;
}

function formatIsoDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-PT', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function formatFirestoreTimestamp(ts: unknown, fallbackIso = ''): string {
  if (
    ts &&
    typeof ts === 'object' &&
    'toDate' in ts &&
    typeof (ts as {toDate: () => Date}).toDate === 'function'
  ) {
    return (ts as {toDate: () => Date}).toDate().toLocaleString('pt-PT', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  }
  return formatIsoDateTime(fallbackIso);
}

function getNoteStatusTone(status: DeliveryNoteStatus): string {
  switch (status) {
    case 'emitida':
      return 'text-[#15803D]';
    case 'anulada':
      return 'text-[#B91C1C]';
    case 'retificada':
      return 'text-[#B45309]';
  }
}

export function DeliveryNotesView({
  orders,
  orderItems,
  clients,
  products,
  productionSheets,
  productionItems,
  deliveryNotes,
  deliveryNoteItems,
  userDisplayName,
  loading,
  onCreateDeliveryNote,
  onAnnulOrRectifyNote,
  onTransitionOrderStatus,
}: DeliveryNotesViewProps) {
  const [activeTab, setActiveTab] = useState<'prepare' | 'history'>('prepare');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  // Preparation filters
  const [prepSearch, setPrepSearch] = useState('');
  const [prepRouteFilter, setPrepRouteFilter] = useState('todas');
  const [prepStateFilter, setPrepStateFilter] = useState<
    'todas' | 'pendente' | 'parcial'
  >('todas');

  // Emission form state
  const [noteCode, setNoteCode] = useState('');
  const [preparedBy, setPreparedBy] = useState(
    userDisplayName || 'Responsável Expedição'
  );
  const [issuedBy, setIssuedBy] = useState(
    userDisplayName || 'Responsável Expedição'
  );
  const [noteObservations, setNoteObservations] = useState('');
  const [overLimitAuthorized, setOverLimitAuthorized] = useState(false);
  const [overLimitJustification, setOverLimitJustification] = useState('');
  const [advanceOrderToDistribution, setAdvanceOrderToDistribution] =
    useState(false);
  const [allowDuplicateOperation, setAllowDuplicateOperation] = useState(false);
  const [rectifiesTarget, setRectifiesTarget] = useState<{
    id: string;
    code: string;
  } | null>(null);
  const [draftLines, setDraftLines] = useState<
    Record<string, DraftDispatchLineState>
  >({});
  const [formErrors, setFormErrors] = useState<
    ValidationErrors<DeliveryNoteCreateInput> & {duplicate?: string}
  >({});
  const [issuing, setIssuing] = useState(false);

  // History filters
  const [histSearch, setHistSearch] = useState('');
  const [histStatusFilter, setHistStatusFilter] = useState<
    'todas' | DeliveryNoteStatus
  >('todas');
  const [histKindFilter, setHistKindFilter] = useState<
    'todos' | 'total' | 'parcial'
  >('todos');
  const [histDateFilter, setHistDateFilter] = useState('');

  // Controlled annulment / rectification modal
  const [actionModalNote, setActionModalNote] =
    useState<DeliveryNoteRecord | null>(null);
  const [actionModalMode, setActionModalMode] = useState<
    'anulada' | 'retificada'
  >('anulada');
  const [actionOperator, setActionOperator] = useState(
    userDisplayName || 'Responsável Expedição'
  );
  const [actionReason, setActionReason] = useState('');
  const [actionErrors, setActionErrors] = useState<{
    operatorError?: string;
    reasonError?: string;
  }>({});
  const [submittingAction, setSubmittingAction] = useState(false);
  const [advancingOrderId, setAdvancingOrderId] = useState<string | null>(null);
  const [printBlockedNotice, setPrintBlockedNotice] = useState(false);
  const printableSheetRef = useRef<HTMLElement | null>(null);
  const printCheckTimerRef = useRef<number | null>(null);
  const previousDocumentTitleRef = useRef<string | null>(null);

  const suggestedCode = useMemo(
    () => suggestNextDeliveryNoteCode(deliveryNotes),
    [deliveryNotes]
  );

  useEffect(() => {
    if (!noteCode) {
      setNoteCode(suggestedCode);
    }
  }, [suggestedCode, noteCode]);

  useEffect(() => {
    if (userDisplayName) {
      setPreparedBy((prev) => prev || userDisplayName);
      setIssuedBy((prev) => prev || userDisplayName);
      setActionOperator((prev) => prev || userDisplayName);
    }
  }, [userDisplayName]);

  const allSummaries = useMemo(
    () =>
      buildOrderDispatchSummaries(
        orders,
        orderItems,
        clients,
        products,
        productionSheets,
        productionItems,
        deliveryNotes,
        deliveryNoteItems
      ),
    [
      orders,
      orderItems,
      clients,
      products,
      productionSheets,
      productionItems,
      deliveryNotes,
      deliveryNoteItems,
    ]
  );

  // Dispatch-ready queue: orders in 'pronta_expedicao' OR 'em_distribuicao' still having pending/partial items
  const dispatchableSummaries = useMemo(
    () =>
      allSummaries.filter(
        (s) =>
          s.order.status === 'pronta_expedicao' ||
          (s.order.status === 'em_distribuicao' && s.dispatchState === 'parcial')
      ),
    [allSummaries]
  );

  const inPreparationOrders = useMemo(
    () => allSummaries.filter((s) => s.order.status === 'em_preparacao'),
    [allSummaries]
  );

  const availableRoutes = useMemo(() => {
    const set = new Set<string>();
    dispatchableSummaries.forEach((s) => {
      if (s.order.route) set.add(s.order.route);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt'));
  }, [dispatchableSummaries]);

  const filteredDispatchable = useMemo(() => {
    const q = prepSearch.trim().toLowerCase();
    return dispatchableSummaries.filter((s) => {
      if (prepRouteFilter !== 'todas' && s.order.route !== prepRouteFilter) {
        return false;
      }
      if (prepStateFilter !== 'todas' && s.dispatchState !== prepStateFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.order.code.toLowerCase().includes(q) ||
        s.order.clientName.toLowerCase().includes(q) ||
        s.order.clientCode.toLowerCase().includes(q) ||
        s.order.route.toLowerCase().includes(q)
      );
    });
  }, [dispatchableSummaries, prepSearch, prepRouteFilter, prepStateFilter]);

  const selectedSummary = useMemo(
    () =>
      selectedOrderId
        ? allSummaries.find((s) => s.order.id === selectedOrderId) ?? null
        : null,
    [selectedOrderId, allSummaries]
  );

  // Initialize draft lines whenever selected order changes
  const initDraftForSummary = (summary: OrderDispatchSummary) => {
    const initial: Record<string, DraftDispatchLineState> = {};
    for (const line of summary.lines) {
      const defaultQty = normalizeProductionQty(
        Math.min(
          line.availableQty,
          line.remainingToOrderQty > 0
            ? line.remainingToOrderQty
            : line.availableQty
        ),
        line.unit
      );
      initial[line.productId] = {
        dispatchedQty: defaultQty,
        itemNotes: '',
      };
    }
    setDraftLines(initial);
    setOverLimitAuthorized(false);
    setOverLimitJustification('');
    setAllowDuplicateOperation(false);
    setNoteObservations('');
    setFormErrors({});
    setAdvanceOrderToDistribution(false);
  };

  const handleSelectOrderForPrep = (summary: OrderDispatchSummary) => {
    setSelectedOrderId(summary.order.id);
    setRectifiesTarget(null);
    setNoteCode(suggestedCode);
    initDraftForSummary(summary);
  };

  const itemsByNoteId = useMemo(() => {
    const map = new Map<string, DeliveryNoteItemRecord[]>();
    for (const item of deliveryNoteItems) {
      const list = map.get(item.noteId) ?? [];
      list.push(item);
      map.set(item.noteId, list);
    }
    return map;
  }, [deliveryNoteItems]);

  const selectedNote = useMemo(
    () =>
      selectedNoteId
        ? deliveryNotes.find((n) => n.id === selectedNoteId) ?? null
        : null,
    [selectedNoteId, deliveryNotes]
  );

  const selectedNoteItems = useMemo(
    () => (selectedNote ? itemsByNoteId.get(selectedNote.id) ?? [] : []),
    [selectedNote, itemsByNoteId]
  );

  const notesForSelectedOrder = useMemo(() => {
    if (!selectedSummary) return [];
    return deliveryNotes.filter((n) => n.orderId === selectedSummary.order.id);
  }, [selectedSummary, deliveryNotes]);

  const notesForViewedOrder = useMemo(() => {
    if (!selectedNote) return [];
    return deliveryNotes.filter((n) => n.orderId === selectedNote.orderId);
  }, [selectedNote, deliveryNotes]);

  const filteredNotes = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    return deliveryNotes.filter((n) => {
      if (histStatusFilter !== 'todas' && n.status !== histStatusFilter) {
        return false;
      }
      if (histKindFilter !== 'todos' && n.dispatchKind !== histKindFilter) {
        return false;
      }
      if (histDateFilter && n.orderDate !== histDateFilter) {
        return false;
      }
      if (!q) return true;
      return (
        n.code.toLowerCase().includes(q) ||
        n.orderCode.toLowerCase().includes(q) ||
        n.clientName.toLowerCase().includes(q) ||
        n.clientCode.toLowerCase().includes(q) ||
        n.route.toLowerCase().includes(q)
      );
    });
  }, [
    deliveryNotes,
    histSearch,
    histStatusFilter,
    histKindFilter,
    histDateFilter,
  ]);

  const headerStats = useMemo(() => {
    const readyCount = allSummaries.filter(
      (s) => s.order.status === 'pronta_expedicao'
    ).length;
    const issuedCount = deliveryNotes.filter(
      (n) => n.status === 'emitida'
    ).length;
    const partialCount = allSummaries.filter(
      (s) => s.dispatchState === 'parcial'
    ).length;
    const annulledCount = deliveryNotes.filter(
      (n) => n.status === 'anulada' || n.status === 'retificada'
    ).length;
    return {readyCount, issuedCount, partialCount, annulledCount};
  }, [allSummaries, deliveryNotes]);

  const draftPreviewEvaluation = useMemo(() => {
    if (!selectedSummary) {
      return {
        hasOverLimit: false,
        totalNow: 0,
        dispatchKind: 'parcial' as const,
        hasDivergence: false,
        divergenceSummary: '',
        lineInputs: [] as DeliveryNoteLineInput[],
      };
    }

    const lineInputs: DeliveryNoteLineInput[] = selectedSummary.lines.map(
      (line) => {
        const draft = draftLines[line.productId];
        const qty = draft ? draft.dispatchedQty : 0;
        const itemNotes = draft ? draft.itemNotes : '';
        return {
          orderItemId: line.orderItemId,
          productId: line.productId,
          internalCode: line.internalCode,
          primaveraRef: line.primaveraRef,
          productName: line.productName,
          category: line.category,
          unit: line.unit,
          orderedQty: line.orderedQty,
          producedQty: line.producedQty,
          previouslyDispatchedQty: line.previouslyDispatchedQty,
          availableQty: line.availableQty,
          dispatchedQty: qty,
          overLimitAuthorized: qty > line.availableQty && overLimitAuthorized,
          itemNotes,
        };
      }
    );

    const hasOverLimit = lineInputs.some(
      (l) => l.dispatchedQty > l.availableQty
    );
    const totalNow =
      Math.round(
        lineInputs.reduce((sum, l) => sum + l.dispatchedQty, 0) * 100
      ) / 100;
    const dispatchKind = determineDispatchKind(
      selectedSummary.lines,
      lineInputs.filter((l) => l.dispatchedQty > 0)
    );
    const {hasDivergence, divergenceSummary} = evaluateNoteDivergence(
      lineInputs,
      overLimitAuthorized && hasOverLimit
    );

    return {
      hasOverLimit,
      totalNow,
      dispatchKind,
      hasDivergence,
      divergenceSummary,
      lineInputs,
    };
  }, [selectedSummary, draftLines, overLimitAuthorized]);

  const updateLineDraft = (
    productId: string,
    patch: Partial<DraftDispatchLineState>
  ) => {
    setDraftLines((prev) => {
      const base = prev[productId] ?? {dispatchedQty: 0, itemNotes: ''};
      return {
        ...prev,
        [productId]: {...base, ...patch},
      };
    });
    setFormErrors((prev) => ({
      ...prev,
      lines: undefined,
      duplicate: undefined,
    }));
  };

  const stepLineQty = (
    productId: string,
    delta: number,
    unit: OrderDispatchSummary['lines'][number]['unit']
  ) => {
    const current = draftLines[productId]?.dispatchedQty ?? 0;
    const next = normalizeProductionQty(Math.max(0, current + delta), unit);
    updateLineDraft(productId, {dispatchedQty: next});
  };

  const handleFillAvailable = () => {
    if (!selectedSummary) return;
    initDraftForSummary(selectedSummary);
  };

  const handleZeroAll = () => {
    if (!selectedSummary) return;
    const cleared: Record<string, DraftDispatchLineState> = {};
    for (const line of selectedSummary.lines) {
      cleared[line.productId] = {
        dispatchedQty: 0,
        itemNotes: draftLines[line.productId]?.itemNotes ?? '',
      };
    }
    setDraftLines(cleared);
    setOverLimitAuthorized(false);
    setOverLimitJustification('');
  };

  const handleEmitDeliveryNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSummary) return;

    const payload: DeliveryNoteCreateInput = {
      code: noteCode || suggestedCode,
      orderId: selectedSummary.order.id,
      orderCode: selectedSummary.order.code,
      productionSheetId: selectedSummary.linkedProductionSheetId,
      productionSheetCode: selectedSummary.linkedProductionSheetCode,
      preparedBy,
      issuedBy,
      overLimitAuthorized:
        draftPreviewEvaluation.hasOverLimit && overLimitAuthorized,
      overLimitJustification:
        draftPreviewEvaluation.hasOverLimit && overLimitAuthorized
          ? overLimitJustification
          : '',
      notes: noteObservations,
      rectifiesNoteId: rectifiesTarget?.id ?? '',
      rectifiesNoteCode: rectifiesTarget?.code ?? '',
      lines: draftPreviewEvaluation.lineInputs,
    };

    const errors = validateDeliveryNoteCreate(
      payload,
      deliveryNotes.map((n) => ({id: n.id, code: n.code}))
    );

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setIssuing(true);
    try {
      const createdNoteId = await onCreateDeliveryNote(
        payload,
        selectedSummary.order,
        selectedSummary.client,
        selectedSummary.lines,
        allowDuplicateOperation
      );

      if (
        advanceOrderToDistribution &&
        selectedSummary.order.status === 'pronta_expedicao'
      ) {
        await onTransitionOrderStatus(
          selectedSummary.order.id,
          'pronta_expedicao',
          'em_distribuicao'
        );
      }

      setFormErrors({});
      setRectifiesTarget(null);
      setNoteCode('');
      setSelectedOrderId(null);
      setSelectedNoteId(createdNoteId);
      setActiveTab('history');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('mesmas quantidades')) {
        setFormErrors({duplicate: msg});
      }
    } finally {
      setIssuing(false);
    }
  };

  const handleAdvanceInPrepOrder = async (order: OrderRecord) => {
    if (order.status !== 'em_preparacao') return;
    setAdvancingOrderId(order.id);
    try {
      await onTransitionOrderStatus(
        order.id,
        'em_preparacao',
        'pronta_expedicao'
      );
    } finally {
      setAdvancingOrderId(null);
    }
  };

  const openActionModal = (
    note: DeliveryNoteRecord,
    mode: 'anulada' | 'retificada'
  ) => {
    setActionModalNote(note);
    setActionModalMode(mode);
    setActionOperator(userDisplayName || note.issuedBy);
    setActionReason('');
    setActionErrors({});
  };

  const handleConfirmNoteAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModalNote) return;

    const errs = validateCancellationReason(actionReason, actionOperator);
    if (errs.operatorError || errs.reasonError) {
      setActionErrors(errs);
      return;
    }

    setSubmittingAction(true);
    try {
      await onAnnulOrRectifyNote(
        actionModalNote,
        actionModalMode,
        actionReason,
        actionOperator
      );
      const targetNote = actionModalNote;
      const mode = actionModalMode;
      setActionModalNote(null);

      if (mode === 'retificada') {
        // Reopen order preparation pre-linked to the rectified guide
        setSelectedNoteId(null);
        setActiveTab('prepare');
        setSelectedOrderId(targetNote.orderId);
        setRectifiesTarget({id: targetNote.id, code: targetNote.code});
        setNoteCode('');
        const matchedSummary = allSummaries.find(
          (s) => s.order.id === targetNote.orderId
        );
        if (matchedSummary) {
          initDraftForSummary(matchedSummary);
        }
      }
    } finally {
      setSubmittingAction(false);
    }
  };

  useEffect(() => {
    setPrintBlockedNotice(false);
    if (printCheckTimerRef.current !== null) {
      window.clearTimeout(printCheckTimerRef.current);
      printCheckTimerRef.current = null;
    }
  }, [selectedNoteId]);

  useEffect(() => {
    if (!selectedNote) return;

    const handleBeforePrint = () => {
      if (previousDocumentTitleRef.current === null) {
        previousDocumentTitleRef.current = document.title;
      }
      document.title = `${selectedNote.code}_${selectedNote.orderCode} — PÃO EM ORDEM`;
      setPrintBlockedNotice(false);
    };

    const handleAfterPrint = () => {
      if (previousDocumentTitleRef.current !== null) {
        document.title = previousDocumentTitleRef.current;
        previousDocumentTitleRef.current = null;
      }
    };

    window.addEventListener('beforeprint', handleBeforePrint);
    window.addEventListener('afterprint', handleAfterPrint);

    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint);
      window.removeEventListener('afterprint', handleAfterPrint);
      if (printCheckTimerRef.current !== null) {
        window.clearTimeout(printCheckTimerRef.current);
        printCheckTimerRef.current = null;
      }
      if (previousDocumentTitleRef.current !== null) {
        document.title = previousDocumentTitleRef.current;
        previousDocumentTitleRef.current = null;
      }
    };
  }, [selectedNote]);

  const handlePrintSelectedNote = () => {
    if (!selectedNote || !printableSheetRef.current) return;

    if (printCheckTimerRef.current !== null) {
      window.clearTimeout(printCheckTimerRef.current);
      printCheckTimerRef.current = null;
    }
    setPrintBlockedNotice(false);

    let printTriggered = false;
    const markTriggered = () => {
      printTriggered = true;
    };
    window.addEventListener('beforeprint', markTriggered, {once: true});

    try {
      window.focus();
    } catch {
      // Ignore focus restriction in embedded frames
    }

    try {
      window.print();
    } catch {
      // Fall through to execCommand / feedback check
    }

    if (!printTriggered) {
      try {
        // Legacy fallback in case a webview honors execCommand('print')
        document.execCommand('print', false, undefined);
      } catch {
        // Ignore unsupported execCommand
      }
    }

    printCheckTimerRef.current = window.setTimeout(() => {
      window.removeEventListener('beforeprint', markTriggered);
      printCheckTimerRef.current = null;
      if (!printTriggered) {
        setPrintBlockedNotice(true);
      }
    }, 350);
  };

  const handleExportNoteCsv = (
    note: DeliveryNoteRecord,
    items: DeliveryNoteItemRecord[]
  ) => {
    const csv = buildDeliveryNoteCsv(
      note,
      items,
      formatFirestoreTimestamp(note.createdAt, note.issuedAtIso)
    );
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${note.code}_${note.orderCode}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-16 bg-white border border-[#E5DFD5] rounded-xl animate-pulse" />
        <div className="h-72 bg-white border border-[#E5DFD5] rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Header & Tab Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#231A14] tracking-tight">
            Guias de Remessa e Expedição
          </h1>
          <p className="text-sm text-[#6A5B50] mt-1">
            <span className="font-mono tabular-nums font-medium text-[#231A14]">
              {headerStats.readyCount}
            </span>{' '}
            prontas para expedição ·{' '}
            <span className="font-mono tabular-nums font-medium text-[#15803D]">
              {headerStats.issuedCount}
            </span>{' '}
            guias emitidas ·{' '}
            <span className="font-mono tabular-nums font-medium text-[#9A4D16]">
              {headerStats.partialCount}
            </span>{' '}
            expedições parciais ·{' '}
            <span className="font-mono tabular-nums font-medium text-[#B45309]">
              {headerStats.annulledCount}
            </span>{' '}
            anuladas/retificadas
          </p>
        </div>

        <div className="flex items-center bg-[#EFE9E0] p-1 rounded-lg self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setActiveTab('prepare');
              setSelectedNoteId(null);
            }}
            className={`min-h-[40px] px-4 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'prepare' && !selectedNote
                ? 'bg-white text-[#231A14] shadow-xs'
                : 'text-[#6A5B50] hover:text-[#231A14]'
            }`}
          >
            Preparação de Expedição ({dispatchableSummaries.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('history');
              setSelectedNoteId(null);
            }}
            className={`min-h-[40px] px-4 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'history' || Boolean(selectedNote)
                ? 'bg-white text-[#231A14] shadow-xs'
                : 'text-[#6A5B50] hover:text-[#231A14]'
            }`}
          >
            Guias Emitidas ({deliveryNotes.length})
          </button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* A4 DOCUMENT CONSULTATION & PRINT VIEW                             */}
      {/* ================================================================= */}
      {selectedNote && (
        <div className="space-y-5">
          {/* Action Toolbar (non-printable) */}
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            <button
              type="button"
              onClick={() => setSelectedNoteId(null)}
              className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-sm font-medium text-[#231A14] inline-flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-[#6A5B50]" />
              Voltar ao Histórico
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  handleExportNoteCsv(selectedNote, selectedNoteItems)
                }
                className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-sm font-medium text-[#231A14] inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#6A5B50]" />
                Exportar CSV
              </button>

              <button
                type="button"
                onClick={handlePrintSelectedNote}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#231A14] hover:bg-[#3A2B22] text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Imprimir A4 / PDF
              </button>

              {selectedNote.status === 'emitida' && (
                <>
                  <button
                    type="button"
                    onClick={() => openActionModal(selectedNote, 'retificada')}
                    className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[#B45309]/50 text-[#B45309] bg-white hover:bg-[#FEF3C7]/40 text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Retificar
                  </button>

                  <button
                    type="button"
                    onClick={() => openActionModal(selectedNote, 'anulada')}
                    className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[#B91C1C]/40 text-[#B91C1C] bg-white hover:bg-[#FEE2E2]/40 text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Ban className="w-4 h-4" />
                    Anular Guia
                  </button>
                </>
              )}
            </div>
          </div>

          {printBlockedNotice && (
            <div
              role="status"
              className="bg-[#FEF3C7]/50 border border-[#B45309]/40 rounded-xl px-4 py-3 text-xs sm:text-sm text-[#231A14] flex items-start justify-between gap-3 print:hidden"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-[#92400E]">
                    Impressão automática bloqueada pela pré-visualização incorporada
                  </p>
                  <p className="text-[#6A5B50]">
                    Este painel funciona dentro de um iframe com restrição de modais pelo navegador.
                    Pressione{' '}
                    <kbd className="px-1.5 py-0.5 rounded border border-[#DCD4C8] bg-white font-mono text-xs text-[#231A14]">
                      Ctrl + P
                    </kbd>{' '}
                    (Windows/Linux) ou{' '}
                    <kbd className="px-1.5 py-0.5 rounded border border-[#DCD4C8] bg-white font-mono text-xs text-[#231A14]">
                      Cmd + P
                    </kbd>{' '}
                    (Mac) para abrir imediatamente a impressão A4 / Guardar como PDF, ou abra a aplicação num separador direto do navegador.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPrintBlockedNotice(false)}
                aria-label="Fechar aviso de impressão"
                className="p-1 text-[#6A5B50] hover:text-[#231A14] rounded cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* A4 Printable Document Sheet */}
          <article
            ref={printableSheetRef}
            className="a4-print-sheet bg-white border border-[#E5DFD5] rounded-xl p-6 sm:p-8 print:border-0 print:rounded-none print:p-0 space-y-6 print:space-y-4"
          >
            {/* Mandatory Non-Fiscal Operational Notice */}
            <div className="bg-[#FAF8F5] border border-[#DCD4C8] rounded-lg px-4 py-3 text-xs text-[#231A14] flex items-start gap-2.5 print:break-inside-avoid">
              <ShieldAlert className="w-4 h-4 text-[#9A4D16] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold uppercase tracking-wide">
                  DOCUMENTO OPERACIONAL INTERNO — NÃO SUBSTITUI A GUIA DE REMESSA
                  FISCAL OFICIAL DO ERP PRIMAVERA
                </p>
                <p className="text-[#6A5B50] mt-0.5">
                  Documento interno de acompanhamento de expedição e conferência
                  de carga da Padaria Palácio do Pão. A guia de remessa fiscal
                  oficial continua a ser emitida no sistema ERP Primavera.
                </p>
              </div>
            </div>

            {/* Annulment / Rectification Stamp */}
            {selectedNote.status !== 'emitida' && (
              <div className="bg-[#FEF2F2] border border-[#B91C1C]/40 rounded-lg px-4 py-3 text-xs text-[#B91C1C] space-y-1 print:break-inside-avoid">
                <p className="font-bold uppercase tracking-wide text-sm">
                  GUIA {DELIVERY_NOTE_STATUS_LABELS[selectedNote.status].toUpperCase()} —
                  SEM VALIDADE OPERACIONAL PARA EXPEDIÇÃO ATIVA
                </p>
                <p>
                  Registado por{' '}
                  <span className="font-semibold">
                    {selectedNote.cancelledBy}
                  </span>{' '}
                  em {formatIsoDateTime(selectedNote.cancelledAtIso)} · Motivo:{' '}
                  {selectedNote.cancellationReason}
                </p>
              </div>
            )}

            {/* Document Header */}
            <div className="grid grid-cols-1 md:grid-cols-12 print:grid-cols-12 gap-6 print:gap-4 pb-5 print:pb-3.5 border-b border-[#E5DFD5] print:break-inside-avoid">
              <div className="md:col-span-7 print:col-span-7 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#9A4D16]">
                  Padaria Palácio do Pão · Expedição e Logística
                </p>
                <h2 className="text-2xl font-bold text-[#231A14] tracking-tight">
                  Guia de Remessa Interna{' '}
                  <span className="font-mono">{selectedNote.code}</span>
                </h2>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6A5B50]">
                  <span>
                    Estado:{' '}
                    <strong
                      className={getNoteStatusTone(selectedNote.status)}
                    >
                      {DELIVERY_NOTE_STATUS_LABELS[selectedNote.status]}
                    </strong>
                  </span>
                  <span>
                    Expedição:{' '}
                    <strong className="text-[#231A14]">
                      {selectedNote.dispatchKind === 'total'
                        ? 'Total'
                        : 'Parcial'}
                    </strong>
                  </span>
                  <span>
                    Emissão:{' '}
                    <strong className="font-mono text-[#231A14]">
                      {formatFirestoreTimestamp(
                        selectedNote.createdAt,
                        selectedNote.issuedAtIso
                      )}
                    </strong>
                  </span>
                  {selectedNote.rectifiesNoteCode && (
                    <span>
                      Retifica guia:{' '}
                      <strong className="font-mono text-[#B45309]">
                        {selectedNote.rectifiesNoteCode}
                      </strong>
                    </span>
                  )}
                </div>
              </div>

              <div className="md:col-span-5 print:col-span-5 bg-[#FAF8F5] rounded-lg p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-[#6A5B50]">Encomenda Origem:</span>
                  <span className="font-mono font-semibold text-[#231A14]">
                    {selectedNote.orderCode}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#6A5B50]">Data / Turno:</span>
                  <span className="font-mono text-[#231A14]">
                    {selectedNote.orderDate} ·{' '}
                    {ORDER_SHIFT_LABELS[selectedNote.shift]}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#6A5B50]">Folha de Produção:</span>
                  <span className="font-mono text-[#231A14]">
                    {selectedNote.productionSheetCode || 'Não associada'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#6A5B50]">Preparação / Emissão:</span>
                  <span className="text-[#231A14] text-right">
                    {selectedNote.preparedBy} / {selectedNote.issuedBy}
                  </span>
                </div>
              </div>
            </div>

            {/* Client & Destination Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4 gap-4 print:gap-3 pb-5 print:pb-3.5 border-b border-[#E5DFD5] text-xs print:break-inside-avoid">
              <div>
                <p className="text-[#6A5B50] font-medium">Cliente</p>
                <p className="text-sm font-semibold text-[#231A14] mt-0.5">
                  {selectedNote.clientName}
                </p>
                <p className="font-mono text-[#6A5B50] mt-0.5">
                  Cód.: {selectedNote.clientCode || '—'}
                </p>
              </div>
              <div>
                <p className="text-[#6A5B50] font-medium">NIF</p>
                <p className="font-mono text-sm font-medium text-[#231A14] mt-0.5">
                  {selectedNote.clientNif || 'Não indicado / Isento'}
                </p>
              </div>
              <div>
                <p className="text-[#6A5B50] font-medium">Morada de Entrega</p>
                <p className="text-sm text-[#231A14] mt-0.5">
                  {selectedNote.clientAddress || '—'}
                </p>
              </div>
              <div>
                <p className="text-[#6A5B50] font-medium">Zona e Rota</p>
                <p className="text-sm font-medium text-[#231A14] mt-0.5">
                  {selectedNote.clientZone || '—'}
                </p>
                <p className="text-[#6A5B50] mt-0.5">{selectedNote.route}</p>
              </div>
            </div>

            {/* Items Table */}
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full text-left border-collapse print:text-[11px] print:[&_th]:px-1.5 print:[&_th]:py-1.5 print:[&_td]:px-1.5 print:[&_td]:py-1.5">
                <thead>
                  <tr className="border-b border-[#DCD4C8] bg-[#FAF8F5] text-xs print:text-[11px] font-semibold text-[#231A14]">
                    <th className="py-2.5 px-3">Cód. Interno</th>
                    <th className="py-2.5 px-3">Ref. Primavera</th>
                    <th className="py-2.5 px-3">Descrição do Produto</th>
                    <th className="py-2.5 px-3">Unidade</th>
                    <th className="py-2.5 px-3 text-right">Encomendado</th>
                    <th className="py-2.5 px-3 text-right">Produzido</th>
                    <th className="py-2.5 px-3 text-right">Qtd. Expedida</th>
                    <th className="py-2.5 px-3 text-right">
                      Dif. Acum. vs Enc.
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5DFD5] text-xs sm:text-sm">
                  {selectedNoteItems.map((it) => (
                    <tr key={it.id}>
                      <td className="py-2.5 px-3 font-mono tabular-nums font-medium text-[#231A14] whitespace-nowrap">
                        {it.internalCode}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[#6A5B50] whitespace-nowrap">
                        {it.primaveraRef}
                      </td>
                      <td className="py-2.5 px-3 text-[#231A14]">
                        <p className="font-medium">{it.productName}</p>
                        {it.itemNotes && (
                          <p className="text-[11px] text-[#6A5B50]">
                            Obs.: {it.itemNotes}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[#6A5B50] whitespace-nowrap">
                        {it.unit}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#6A5B50]">
                        {formatProductionQty(it.orderedQty)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#6A5B50]">
                        {formatProductionQty(it.producedQty)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#231A14]">
                        {formatProductionQty(it.dispatchedQty)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-medium ${
                          it.differenceFromOrdered === 0
                            ? 'text-[#15803D]'
                            : it.differenceFromOrdered < 0
                              ? 'text-[#B45309]'
                              : 'text-[#B91C1C]'
                        }`}
                      >
                        {formatSignedDifference(it.differenceFromOrdered)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-[#DCD4C8] bg-[#FAF8F5] text-xs sm:text-sm font-semibold text-[#231A14]">
                    <td colSpan={4} className="py-2.5 px-3">
                      Total ({selectedNote.itemCount} artigos)
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {formatProductionQty(selectedNote.totalOrderedQty)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {formatProductionQty(selectedNote.totalProducedQty)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#9A4D16]">
                      {formatProductionQty(selectedNote.totalDispatchedQty)}
                    </td>
                    <td className="py-2.5 px-3" />
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Divergence & Over-limit Authorization Details */}
            {(selectedNote.hasDivergence ||
              selectedNote.overLimitAuthorized) && (
              <div className="bg-[#FAF8F5] rounded-lg p-3.5 text-xs space-y-1 text-[#231A14] print:break-inside-avoid">
                {selectedNote.divergenceSummary && (
                  <p>
                    <span className="font-semibold text-[#B45309]">
                      Diferenças identificadas:
                    </span>{' '}
                    {selectedNote.divergenceSummary}
                  </p>
                )}
                {selectedNote.overLimitAuthorized && (
                  <p>
                    <span className="font-semibold text-[#B91C1C]">
                      Autorização acima do disponível:
                    </span>{' '}
                    {selectedNote.overLimitJustification}
                  </p>
                )}
              </div>
            )}

            {/* Notes & Signatures Footer */}
            <div className="pt-4 border-t border-[#E5DFD5] space-y-6 print:pt-3 print:space-y-4 print:break-inside-avoid">
              <div className="text-xs">
                <p className="font-semibold text-[#231A14] mb-1">
                  Observações de Expedição
                </p>
                <p className="text-[#6A5B50] min-h-[28px]">
                  {selectedNote.notes || 'Sem observações adicionais.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-6 print:gap-5 pt-4 print:pt-2 text-xs text-[#231A14]">
                <div>
                  <p className="font-semibold mb-10">
                    Assinatura de quem entrega
                  </p>
                  <div className="border-t border-[#231A14]/50 pt-1 text-[11px] text-[#6A5B50]">
                    Motorista / Expedição Padaria
                  </div>
                </div>
                <div>
                  <p className="font-semibold mb-10">
                    Assinatura de quem recebe
                  </p>
                  <div className="border-t border-[#231A14]/50 pt-1 text-[11px] text-[#6A5B50]">
                    Nome legível e rubrica do cliente
                  </div>
                </div>
                <div>
                  <p className="font-semibold mb-10">
                    Data e hora da receção
                  </p>
                  <div className="border-t border-[#231A14]/50 pt-1 font-mono text-[11px] text-[#6A5B50]">
                    ____ / ____ / ______ às ____ : ____
                  </div>
                </div>
              </div>
            </div>
          </article>

          {/* Audit Trail & Order Traceability (non-printable) */}
          <section className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-4 print:hidden">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#9A4D16]" />
              <h3 className="text-sm font-semibold text-[#231A14]">
                Rastreabilidade e Histórico de Auditoria
              </h3>
            </div>

            <ul className="space-y-1.5 text-xs text-[#6A5B50]">
              {selectedNote.auditTrail.map((entry, idx) => (
                <li key={idx} className="font-mono">
                  · {entry}
                </li>
              ))}
            </ul>

            {notesForViewedOrder.length > 1 && (
              <div className="pt-3 border-t border-[#E5DFD5]">
                <p className="text-xs font-semibold text-[#231A14] mb-2">
                  Todas as guias associadas à encomenda {selectedNote.orderCode}:
                </p>
                <div className="flex flex-wrap gap-2">
                  {notesForViewedOrder.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => setSelectedNoteId(n.id)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-mono cursor-pointer ${
                        n.id === selectedNote.id
                          ? 'border-[#9A4D16] bg-[#FAF8F5] text-[#231A14] font-semibold'
                          : 'border-[#DCD4C8] bg-white text-[#6A5B50] hover:text-[#231A14]'
                      }`}
                    >
                      {n.code} · {DELIVERY_NOTE_STATUS_LABELS[n.status]} (
                      {formatProductionQty(n.totalDispatchedQty)})
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 1: PREPARAÇÃO DA EXPEDIÇÃO                                    */}
      {/* ================================================================= */}
      {activeTab === 'prepare' && !selectedNote && (
        <div className="space-y-6">
          {/* Selected Order Dispatch Editor OR Queue Selection */}
          {!selectedSummary ? (
            <>
              {/* Filters */}
              <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-6 relative">
                  <Search className="w-4 h-4 text-[#6A5B50] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={prepSearch}
                    onChange={(e) => setPrepSearch(e.target.value)}
                    placeholder="Pesquisar por código de encomenda, cliente ou rota..."
                    className="w-full min-h-[44px] pl-10 pr-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                  />
                </div>
                <div className="md:col-span-3">
                  <select
                    value={prepRouteFilter}
                    onChange={(e) => setPrepRouteFilter(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                  >
                    <option value="todas">Todas as rotas</option>
                    {availableRoutes.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-3">
                  <select
                    value={prepStateFilter}
                    onChange={(e) =>
                      setPrepStateFilter(
                        e.target.value as 'todas' | 'pendente' | 'parcial'
                      )
                    }
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                  >
                    <option value="todas">Todos os estados</option>
                    <option value="pendente">Sem guia emitida</option>
                    <option value="parcial">Expedição parcial</option>
                  </select>
                </div>
              </div>

              {/* Orders Ready for Dispatch */}
              {filteredDispatchable.length === 0 ? (
                <div className="bg-white border border-[#E5DFD5] rounded-xl p-10 text-center space-y-2">
                  <Truck className="w-10 h-10 text-[#6A5B50]/60 mx-auto" />
                  <p className="text-base font-semibold text-[#231A14]">
                    Nenhuma encomenda pronta para expedição no momento
                  </p>
                  <p className="text-xs sm:text-sm text-[#6A5B50] max-w-lg mx-auto">
                    As encomendas aparecem aqui automaticamente quando atingem o
                    estado{' '}
                    <strong className="text-[#231A14]">
                      Pronta para expedição
                    </strong>{' '}
                    (ou quando possuem expedição parcial em curso).
                  </p>
                </div>
              ) : (
                <div className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#E5DFD5] flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-[#231A14]">
                        Encomendas Prontas para Expedição
                      </h2>
                      <p className="text-xs text-[#6A5B50] mt-0.5">
                        Selecione uma encomenda para conferir quantidades
                        produzidas, disponíveis e emitir guia de remessa (total
                        ou parcial).
                      </p>
                    </div>
                  </div>

                  {/* Desktop table */}
                  <div className="hidden lg:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                          <th className="py-3 px-4">Encomenda</th>
                          <th className="py-3 px-4">Cliente</th>
                          <th className="py-3 px-4">Zona / Rota</th>
                          <th className="py-3 px-4">Data / Turno</th>
                          <th className="py-3 px-4 text-right">Encomendado</th>
                          <th className="py-3 px-4 text-right">Produzido</th>
                          <th className="py-3 px-4 text-right">Expedido</th>
                          <th className="py-3 px-4 text-right">Disponível</th>
                          <th className="py-3 px-4">Situação</th>
                          <th className="py-3 px-4 text-right">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5DFD5] text-sm">
                        {filteredDispatchable.map((summary) => (
                          <tr
                            key={summary.order.id}
                            className="hover:bg-[#FAF8F5] transition-colors"
                          >
                            <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-[#231A14] whitespace-nowrap">
                              {summary.order.code}
                              {summary.linkedProductionSheetCode && (
                                <p className="text-[11px] font-normal text-[#6A5B50]">
                                  {summary.linkedProductionSheetCode}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <p className="font-medium text-[#231A14]">
                                {summary.order.clientName}
                              </p>
                              <p className="text-xs text-[#6A5B50]">
                                {summary.lines.length} artigos
                              </p>
                            </td>
                            <td className="py-3 px-4 text-xs text-[#6A5B50]">
                              <p className="text-[#231A14]">
                                {summary.order.clientZone || '—'}
                              </p>
                              <p>{summary.order.route}</p>
                            </td>
                            <td className="py-3 px-4 text-xs text-[#6A5B50] whitespace-nowrap">
                              <span className="font-mono">
                                {summary.order.orderDate}
                              </span>{' '}
                              · {ORDER_SHIFT_LABELS[summary.order.shift]}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                              {formatProductionQty(summary.totalOrderedQty)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                              {formatProductionQty(summary.totalProducedQty)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-[#6A5B50]">
                              {formatProductionQty(
                                summary.totalPreviouslyDispatchedQty
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#9A4D16]">
                              {formatProductionQty(summary.totalAvailableQty)}
                            </td>
                            <td className="py-3 px-4 text-xs whitespace-nowrap">
                              {summary.dispatchState === 'concluida' ? (
                                <span className="font-semibold text-[#15803D]">
                                  Expedida ({summary.activeNotesCount} guia
                                  {summary.activeNotesCount === 1 ? '' : 's'})
                                </span>
                              ) : summary.dispatchState === 'parcial' ? (
                                <span className="font-semibold text-[#B45309]">
                                  Parcial ({summary.activeNotesCount} guia
                                  {summary.activeNotesCount === 1 ? '' : 's'})
                                </span>
                              ) : (
                                <span className="font-medium text-[#231A14]">
                                  Aguarda guia
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  handleSelectOrderForPrep(summary)
                                }
                                className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                Preparar Guia
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile cards */}
                  <div className="lg:hidden divide-y divide-[#E5DFD5]">
                    {filteredDispatchable.map((summary) => (
                      <div key={summary.order.id} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-mono text-xs font-semibold text-[#9A4D16]">
                              {summary.order.code} ·{' '}
                              {ORDER_STATUS_LABELS[summary.order.status]}
                            </p>
                            <h3 className="text-sm font-semibold text-[#231A14]">
                              {summary.order.clientName}
                            </h3>
                            <p className="text-xs text-[#6A5B50]">
                              {summary.order.route} · {summary.order.orderDate}{' '}
                              ({ORDER_SHIFT_LABELS[summary.order.shift]})
                            </p>
                          </div>
                        </div>
                        <div className="grid grid-cols-4 gap-2 text-xs">
                          <div>
                            <p className="text-[#6A5B50]">Enc.</p>
                            <p className="font-mono font-semibold">
                              {formatProductionQty(summary.totalOrderedQty)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#6A5B50]">Prod.</p>
                            <p className="font-mono font-semibold">
                              {formatProductionQty(summary.totalProducedQty)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#6A5B50]">Exp.</p>
                            <p className="font-mono font-semibold">
                              {formatProductionQty(
                                summary.totalPreviouslyDispatchedQty
                              )}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#6A5B50]">Disp.</p>
                            <p className="font-mono font-semibold text-[#9A4D16]">
                              {formatProductionQty(summary.totalAvailableQty)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSelectOrderForPrep(summary)}
                          className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          Preparar Expedição e Guia
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Helper section for orders still in 'em_preparacao' */}
              {inPreparationOrders.length > 0 && (
                <div className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#231A14]">
                      Encomendas "Em preparação" ({inPreparationOrders.length})
                    </h3>
                    <p className="text-xs text-[#6A5B50] mt-0.5">
                      Quando a contagem de produção estiver concluída, marque a
                      encomenda como pronta para expedição para a incluir na
                      fila acima.
                    </p>
                  </div>
                  <div className="divide-y divide-[#E5DFD5]">
                    {inPreparationOrders.map((s) => (
                      <div
                        key={s.order.id}
                        className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <span className="font-mono font-semibold text-[#231A14]">
                            {s.order.code}
                          </span>{' '}
                          · {s.order.clientName} ({s.order.route}) · Prod.:{' '}
                          <span className="font-mono font-semibold">
                            {formatProductionQty(s.totalProducedQty)}
                          </span>{' '}
                          / Enc.:{' '}
                          <span className="font-mono">
                            {formatProductionQty(s.totalOrderedQty)}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={advancingOrderId === s.order.id}
                          onClick={() => handleAdvanceInPrepOrder(s.order)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] font-medium text-[#231A14] cursor-pointer whitespace-nowrap self-start sm:self-auto disabled:opacity-60"
                        >
                          {advancingOrderId === s.order.id
                            ? 'A atualizar...'
                            : 'Marcar Pronta p/ Expedição'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* ============================================================= */
            /* DISPATCH PREPARATION WORKSPACE FOR SELECTED ORDER             */
            /* ============================================================= */
            <form onSubmit={handleEmitDeliveryNote} className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedOrderId(null);
                    setRectifiesTarget(null);
                  }}
                  className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-sm font-medium text-[#231A14] inline-flex items-center gap-2 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4 text-[#6A5B50]" />
                  Voltar às Encomendas Prontas
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleFillAvailable}
                    className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs sm:text-sm font-medium text-[#231A14] cursor-pointer"
                  >
                    Preencher pelo Disponível
                  </button>
                  <button
                    type="button"
                    onClick={handleZeroAll}
                    className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs sm:text-sm font-medium text-[#6A5B50] cursor-pointer"
                  >
                    Zerar Quantidades
                  </button>
                </div>
              </div>

              {rectifiesTarget && (
                <div className="bg-[#FEF3C7]/40 border border-[#B45309]/40 rounded-xl p-4 text-xs text-[#231A14] flex items-start gap-2.5">
                  <RefreshCw className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">
                      Emissão retificativa da guia{' '}
                      <span className="font-mono">{rectifiesTarget.code}</span>
                    </p>
                    <p className="text-[#6A5B50] mt-0.5">
                      As quantidades da guia retificada foram repostas no saldo
                      disponível. A nova guia ficará vinculada à guia original no
                      histórico de auditoria.
                    </p>
                  </div>
                </div>
              )}

              {/* Order & Client Context Card */}
              <div className="bg-white border border-[#E5DFD5] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                <div>
                  <p className="text-[#6A5B50]">Encomenda</p>
                  <p className="font-mono text-base font-bold text-[#231A14] mt-0.5">
                    {selectedSummary.order.code}
                  </p>
                  <p className="text-[#6A5B50] mt-0.5">
                    {selectedSummary.order.orderDate} ·{' '}
                    {ORDER_SHIFT_LABELS[selectedSummary.order.shift]}
                  </p>
                </div>
                <div>
                  <p className="text-[#6A5B50]">Cliente</p>
                  <p className="text-sm font-semibold text-[#231A14] mt-0.5">
                    {selectedSummary.order.clientName}
                  </p>
                  <p className="text-[#6A5B50] mt-0.5">
                    Cód.: {selectedSummary.client?.code || selectedSummary.order.clientCode || '—'}{' '}
                    {selectedSummary.client?.nif
                      ? `· NIF ${selectedSummary.client.nif}`
                      : ''}
                  </p>
                </div>
                <div>
                  <p className="text-[#6A5B50]">Zona, Rota e Morada</p>
                  <p className="text-sm font-medium text-[#231A14] mt-0.5">
                    {selectedSummary.order.route}
                  </p>
                  <p className="text-[#6A5B50] mt-0.5">
                    {selectedSummary.client?.address ||
                      selectedSummary.order.clientZone ||
                      '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[#6A5B50]">Produção & Guias Anteriores</p>
                  <p className="font-mono text-sm font-semibold text-[#231A14] mt-0.5">
                    {selectedSummary.linkedProductionSheetCode ||
                      'Sem folha associada'}
                  </p>
                  <p className="text-[#6A5B50] mt-0.5">
                    {
                      notesForSelectedOrder.filter((n) => n.status === 'emitida')
                        .length
                    }{' '}
                    guia(s) ativa(s) emitida(s)
                  </p>
                </div>
              </div>

              {/* Lines Input Table */}
              <div className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#E5DFD5] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-[#231A14]">
                      Registo de Quantidades a Expedir
                    </h2>
                    <p className="text-xs text-[#6A5B50] mt-0.5">
                      Disponível = Produzido − Já Expedido. As quantidades
                      originais encomendadas e produzidas permanecem inalteradas.
                    </p>
                  </div>
                  <div className="text-xs text-[#6A5B50]">
                    Total a expedir nesta guia:{' '}
                    <span className="font-mono tabular-nums font-bold text-[#9A4D16]">
                      {formatProductionQty(draftPreviewEvaluation.totalNow)}
                    </span>{' '}
                    · Tipo:{' '}
                    <span className="font-semibold text-[#231A14]">
                      {draftPreviewEvaluation.dispatchKind === 'total'
                        ? 'Expedição Total'
                        : 'Expedição Parcial'}
                    </span>
                  </div>
                </div>

                {/* Desktop Table */}
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                        <th className="py-3 px-4">Produto & Refs. Primavera</th>
                        <th className="py-3 px-4">Unidade</th>
                        <th className="py-3 px-4 text-right">Encomendado</th>
                        <th className="py-3 px-4 text-right">Produzido</th>
                        <th className="py-3 px-4 text-right">Já Expedido</th>
                        <th className="py-3 px-4 text-right">Disponível</th>
                        <th className="py-3 px-4 text-center">
                          Qtd. a Expedir
                        </th>
                        <th className="py-3 px-4">Obs. Linha</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5DFD5] text-sm">
                      {selectedSummary.lines.map((line) => {
                        const draft = draftLines[line.productId] ?? {
                          dispatchedQty: 0,
                          itemNotes: '',
                        };
                        const allowsDec = unitAllowsDecimals(line.unit);
                        const step = allowsDec ? 0.5 : 1;
                        const overLimit =
                          draft.dispatchedQty > line.availableQty;

                        return (
                          <tr
                            key={line.productId}
                            className={overLimit ? 'bg-[#FEF2F2]/60' : ''}
                          >
                            <td className="py-3 px-4">
                              <p className="font-medium text-[#231A14]">
                                {line.productName}
                              </p>
                              <p className="font-mono text-[11px] text-[#6A5B50]">
                                {line.internalCode} · {line.primaveraRef}
                              </p>
                            </td>
                            <td className="py-3 px-4 text-xs text-[#6A5B50]">
                              {line.unit}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                              {formatProductionQty(line.orderedQty)}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <p className="font-mono tabular-nums text-[#231A14]">
                                {formatProductionQty(line.producedQty)}
                              </p>
                              <p className="text-[10px] text-[#6A5B50]">
                                {line.productionSourceLabel}
                              </p>
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-[#6A5B50]">
                              {formatProductionQty(
                                line.previouslyDispatchedQty
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#9A4D16]">
                              {formatProductionQty(line.availableQty)}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    stepLineQty(
                                      line.productId,
                                      -step,
                                      line.unit
                                    )
                                  }
                                  className="w-8 h-8 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] flex items-center justify-center cursor-pointer"
                                  aria-label={`Diminuir quantidade de ${line.productName}`}
                                >
                                  <Minus className="w-3.5 h-3.5 text-[#231A14]" />
                                </button>
                                <input
                                  type="number"
                                  min="0"
                                  step={allowsDec ? '0.1' : '1'}
                                  value={draft.dispatchedQty}
                                  onChange={(e) => {
                                    const raw = Number(e.target.value);
                                    updateLineDraft(line.productId, {
                                      dispatchedQty: Number.isFinite(raw)
                                        ? normalizeProductionQty(
                                            Math.max(0, raw),
                                            line.unit
                                          )
                                        : 0,
                                    });
                                  }}
                                  aria-label={`Quantidade a expedir de ${line.productName}`}
                                  className={`w-24 min-h-[38px] px-2 py-1 text-right rounded-lg border font-mono tabular-nums text-sm font-semibold focus:outline-none ${
                                    overLimit
                                      ? 'border-[#B91C1C] bg-white text-[#B91C1C]'
                                      : 'border-[#DCD4C8] bg-white text-[#231A14] focus:border-[#9A4D16]'
                                  }`}
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    stepLineQty(line.productId, step, line.unit)
                                  }
                                  className="w-8 h-8 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] flex items-center justify-center cursor-pointer"
                                  aria-label={`Aumentar quantidade de ${line.productName}`}
                                >
                                  <Plus className="w-3.5 h-3.5 text-[#231A14]" />
                                </button>
                              </div>
                              {overLimit && (
                                <p className="text-[11px] text-[#B91C1C] font-medium text-center mt-1">
                                  Excede disponível (
                                  {formatProductionQty(line.availableQty)})
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <input
                                type="text"
                                maxLength={
                                  BLUEPRINT_CONSTRAINTS.deliveryNote
                                    .itemNotesMax
                                }
                                value={draft.itemNotes}
                                onChange={(e) =>
                                  updateLineDraft(line.productId, {
                                    itemNotes: e.target.value,
                                  })
                                }
                                placeholder="Nota opcional..."
                                className="w-full min-w-[140px] min-h-[38px] px-2.5 py-1 rounded-lg border border-[#DCD4C8] text-xs focus:outline-none focus:border-[#9A4D16]"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="lg:hidden divide-y divide-[#E5DFD5]">
                  {selectedSummary.lines.map((line) => {
                    const draft = draftLines[line.productId] ?? {
                      dispatchedQty: 0,
                      itemNotes: '',
                    };
                    const allowsDec = unitAllowsDecimals(line.unit);
                    const overLimit = draft.dispatchedQty > line.availableQty;

                    return (
                      <div key={line.productId} className="p-4 space-y-3">
                        <div>
                          <p className="font-mono text-xs text-[#6A5B50]">
                            {line.internalCode} · {line.primaveraRef}
                          </p>
                          <h3 className="text-sm font-semibold text-[#231A14]">
                            {line.productName} ({line.unit})
                          </h3>
                        </div>

                        <div className="grid grid-cols-4 gap-2 text-xs">
                          <div>
                            <p className="text-[#6A5B50]">Enc.</p>
                            <p className="font-mono font-medium">
                              {formatProductionQty(line.orderedQty)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#6A5B50]">Prod.</p>
                            <p className="font-mono font-medium">
                              {formatProductionQty(line.producedQty)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#6A5B50]">Exp.</p>
                            <p className="font-mono font-medium">
                              {formatProductionQty(
                                line.previouslyDispatchedQty
                              )}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#6A5B50]">Disp.</p>
                            <p className="font-mono font-semibold text-[#9A4D16]">
                              {formatProductionQty(line.availableQty)}
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-[#231A14] mb-1">
                              Quantidade a expedir
                            </label>
                            <input
                              type="number"
                              min="0"
                              step={allowsDec ? '0.1' : '1'}
                              value={draft.dispatchedQty}
                              onChange={(e) => {
                                const raw = Number(e.target.value);
                                updateLineDraft(line.productId, {
                                  dispatchedQty: Number.isFinite(raw)
                                    ? normalizeProductionQty(
                                        Math.max(0, raw),
                                        line.unit
                                      )
                                    : 0,
                                });
                              }}
                              className={`w-full min-h-[42px] px-3 py-1.5 rounded-lg border font-mono text-sm font-semibold ${
                                overLimit
                                  ? 'border-[#B91C1C] text-[#B91C1C]'
                                  : 'border-[#DCD4C8]'
                              }`}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#231A14] mb-1">
                              Obs. linha
                            </label>
                            <input
                              type="text"
                              maxLength={
                                BLUEPRINT_CONSTRAINTS.deliveryNote.itemNotesMax
                              }
                              value={draft.itemNotes}
                              onChange={(e) =>
                                updateLineDraft(line.productId, {
                                  itemNotes: e.target.value,
                                })
                              }
                              className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] text-xs"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Over-limit Authorization Guard */}
              {draftPreviewEvaluation.hasOverLimit && (
                <div className="bg-[#FEF2F2] border border-[#B91C1C]/40 rounded-xl p-5 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
                    <div className="text-xs sm:text-sm text-[#231A14]">
                      <p className="font-semibold text-[#B91C1C]">
                        Quantidade a expedir superior à disponível para
                        expedição
                      </p>
                      <p className="text-[#6A5B50] mt-0.5">
                        Por regra operacional, não é permitido expedir acima do
                        saldo disponível (produzido disponível ou sem folha de
                        produção registada) sem autorização explícita e
                        justificação registada.
                      </p>
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-[#231A14] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overLimitAuthorized}
                      onChange={(e) => {
                        setOverLimitAuthorized(e.target.checked);
                        setFormErrors((prev) => ({
                          ...prev,
                          overLimitAuthorized: undefined,
                          overLimitJustification: undefined,
                        }));
                      }}
                      className="rounded border-[#DCD4C8]"
                    />
                    <span>
                      Autorizar excecionalmente expedição acima do disponível
                    </span>
                  </label>

                  {overLimitAuthorized && (
                    <div>
                      <label className="block text-xs font-semibold text-[#231A14] mb-1">
                        Justificação da autorização excecional *
                      </label>
                      <input
                        type="text"
                        maxLength={
                          BLUEPRINT_CONSTRAINTS.deliveryNote.justificationMax
                        }
                        value={overLimitJustification}
                        onChange={(e) => {
                          setOverLimitJustification(e.target.value);
                          setFormErrors((prev) => ({
                            ...prev,
                            overLimitJustification: undefined,
                          }));
                        }}
                        placeholder="Ex.: Produção extra de balcão conferida pelo encarregado antes do registo da folha..."
                        className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm"
                      />
                    </div>
                  )}

                  {formErrors.overLimitAuthorized && (
                    <p className="text-xs text-[#B91C1C] font-medium">
                      {formErrors.overLimitAuthorized}
                    </p>
                  )}
                  {formErrors.overLimitJustification && (
                    <p className="text-xs text-[#B91C1C] font-medium">
                      {formErrors.overLimitJustification}
                    </p>
                  )}
                </div>
              )}

              {/* Emission Metadata & Guardrails */}
              <div className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-[#231A14]">
                  Dados da Guia de Remessa a Emitir
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-3">
                    <label className="block text-xs font-semibold text-[#231A14] mb-1">
                      Nº da Guia (GR-AAAA-NNN) *
                    </label>
                    <input
                      type="text"
                      maxLength={BLUEPRINT_CONSTRAINTS.deliveryNote.codeMax}
                      value={noteCode}
                      onChange={(e) => {
                        setNoteCode(e.target.value.toUpperCase());
                        setFormErrors((prev) => ({...prev, code: undefined}));
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#DCD4C8] font-mono text-sm focus:outline-none focus:border-[#9A4D16]"
                    />
                    {formErrors.code && (
                      <p className="mt-1 text-xs text-[#B91C1C]">
                        {formErrors.code}
                      </p>
                    )}
                  </div>

                  <div className="md:col-span-4">
                    <label className="block text-xs font-semibold text-[#231A14] mb-1">
                      Responsável pela Preparação *
                    </label>
                    <input
                      type="text"
                      maxLength={
                        BLUEPRINT_CONSTRAINTS.deliveryNote.responsibleMax
                      }
                      value={preparedBy}
                      onChange={(e) => {
                        setPreparedBy(e.target.value);
                        setFormErrors((prev) => ({
                          ...prev,
                          preparedBy: undefined,
                        }));
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm focus:outline-none focus:border-[#9A4D16]"
                    />
                    {formErrors.preparedBy && (
                      <p className="mt-1 text-xs text-[#B91C1C]">
                        {formErrors.preparedBy}
                      </p>
                    )}
                  </div>

                  <div className="md:col-span-5">
                    <label className="block text-xs font-semibold text-[#231A14] mb-1">
                      Responsável pela Emissão *
                    </label>
                    <input
                      type="text"
                      maxLength={
                        BLUEPRINT_CONSTRAINTS.deliveryNote.responsibleMax
                      }
                      value={issuedBy}
                      onChange={(e) => {
                        setIssuedBy(e.target.value);
                        setFormErrors((prev) => ({
                          ...prev,
                          issuedBy: undefined,
                        }));
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm focus:outline-none focus:border-[#9A4D16]"
                    />
                    {formErrors.issuedBy && (
                      <p className="mt-1 text-xs text-[#B91C1C]">
                        {formErrors.issuedBy}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#231A14] mb-1">
                    Observações de Expedição
                  </label>
                  <input
                    type="text"
                    maxLength={BLUEPRINT_CONSTRAINTS.deliveryNote.notesMax}
                    value={noteObservations}
                    onChange={(e) => setNoteObservations(e.target.value)}
                    placeholder="Ex.: Carga em 2 caixas fechadas · Entregar na receção..."
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm focus:outline-none focus:border-[#9A4D16]"
                  />
                </div>

                {selectedSummary.order.status === 'pronta_expedicao' && (
                  <label className="inline-flex items-center gap-2 text-xs text-[#231A14] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={advanceOrderToDistribution}
                      onChange={(e) =>
                        setAdvanceOrderToDistribution(e.target.checked)
                      }
                      className="rounded border-[#DCD4C8]"
                    />
                    <span>
                      Passar estado da encomenda para "Em distribuição" após
                      emitir esta guia
                    </span>
                  </label>
                )}

                {formErrors.lines && (
                  <p className="text-xs text-[#B91C1C] font-medium">
                    {formErrors.lines}
                  </p>
                )}

                {formErrors.duplicate && (
                  <div className="bg-[#FEF3C7]/40 border border-[#B45309]/40 rounded-lg p-3 text-xs space-y-2">
                    <p className="text-[#B45309] font-medium">
                      {formErrors.duplicate}
                    </p>
                    <label className="inline-flex items-center gap-2 text-[#231A14] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowDuplicateOperation}
                        onChange={(e) =>
                          setAllowDuplicateOperation(e.target.checked)
                        }
                        className="rounded border-[#DCD4C8]"
                      />
                      <span>
                        Confirmar emissão intencional de nova guia adicional
                      </span>
                    </label>
                  </div>
                )}

                <div className="pt-3 border-t border-[#E5DFD5] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <p className="text-xs text-[#6A5B50] max-w-xl">
                    Documento operacional interno (não substitui guia fiscal
                    Primavera). Após emissão, a guia fica imutável; correções
                    exigem anulação ou retificação controlada.
                  </p>
                  <button
                    type="submit"
                    disabled={issuing}
                    className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    <FileCheck2 className="w-4 h-4" />
                    {issuing ? 'A emitir guia...' : 'Emitir Guia de Remessa'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: HISTÓRICO DE GUIAS EMITIDAS                                */}
      {/* ================================================================= */}
      {activeTab === 'history' && !selectedNote && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5 relative">
              <Search className="w-4 h-4 text-[#6A5B50] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={histSearch}
                onChange={(e) => setHistSearch(e.target.value)}
                placeholder="Pesquisar nº guia (GR-...), encomenda, cliente ou rota..."
                className="w-full min-h-[44px] pl-10 pr-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              />
            </div>

            <div className="md:col-span-3">
              <select
                value={histStatusFilter}
                onChange={(e) =>
                  setHistStatusFilter(
                    e.target.value as 'todas' | DeliveryNoteStatus
                  )
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              >
                <option value="todas">Todos os estados</option>
                {DELIVERY_NOTE_STATUS_LIST.map((st) => (
                  <option key={st} value={st}>
                    {DELIVERY_NOTE_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                value={histKindFilter}
                onChange={(e) =>
                  setHistKindFilter(
                    e.target.value as 'todos' | 'total' | 'parcial'
                  )
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              >
                <option value="todos">Tipo (Todos)</option>
                <option value="total">Total</option>
                <option value="parcial">Parcial</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <input
                type="date"
                value={histDateFilter}
                onChange={(e) => setHistDateFilter(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] font-mono text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              />
            </div>
          </div>

          {filteredNotes.length === 0 ? (
            <div className="bg-white border border-[#E5DFD5] rounded-xl p-10 text-center space-y-2">
              <FileText className="w-10 h-10 text-[#6A5B50]/60 mx-auto" />
              <p className="text-base font-semibold text-[#231A14]">
                Sem guias de remessa registadas para os filtros atuais
              </p>
              <p className="text-xs sm:text-sm text-[#6A5B50]">
                Aceda ao separador "Preparação de Expedição" para emitir uma
                guia a partir de uma encomenda pronta.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                      <th className="py-3 px-4">Nº Guia</th>
                      <th className="py-3 px-4">Encomenda</th>
                      <th className="py-3 px-4">Cliente</th>
                      <th className="py-3 px-4">Rota / Emissão</th>
                      <th className="py-3 px-4 text-right">Artigos / Qtd.</th>
                      <th className="py-3 px-4">Tipo</th>
                      <th className="py-3 px-4">Estado</th>
                      <th className="py-3 px-4 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5DFD5] text-sm">
                    {filteredNotes.map((note) => (
                      <tr
                        key={note.id}
                        className="hover:bg-[#FAF8F5] transition-colors"
                      >
                        <td className="py-3 px-4 font-mono tabular-nums text-xs font-bold text-[#231A14] whitespace-nowrap">
                          {note.code}
                          {note.rectifiesNoteCode && (
                            <p className="text-[10px] font-normal text-[#B45309]">
                              Retifica {note.rectifiesNoteCode}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#231A14] whitespace-nowrap">
                          {note.orderCode}
                          {note.productionSheetCode && (
                            <p className="text-[10px] text-[#6A5B50]">
                              {note.productionSheetCode}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-[#231A14]">
                            {note.clientName}
                          </p>
                          <p className="text-xs text-[#6A5B50]">
                            Prep.: {note.preparedBy} · Emissão: {note.issuedBy}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#6A5B50]">
                          <p className="text-[#231A14]">{note.route}</p>
                          <p className="font-mono">
                            {formatFirestoreTimestamp(
                              note.createdAt,
                              note.issuedAtIso
                            )}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          <p className="font-semibold text-[#231A14]">
                            {formatProductionQty(note.totalDispatchedQty)}
                          </p>
                          <p className="text-[11px] text-[#6A5B50]">
                            {note.itemCount} artigo
                            {note.itemCount === 1 ? '' : 's'}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#231A14] whitespace-nowrap">
                          {note.dispatchKind === 'total' ? 'Total' : 'Parcial'}
                          {note.hasDivergence && (
                            <p className="text-[11px] text-[#B45309] font-medium">
                              Com diferença
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <span
                            className={`font-semibold ${getNoteStatusTone(
                              note.status
                            )}`}
                          >
                            {DELIVERY_NOTE_STATUS_LABELS[note.status]}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedNoteId(note.id)}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] cursor-pointer"
                            >
                              Ver / Imprimir
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleExportNoteCsv(
                                  note,
                                  itemsByNoteId.get(note.id) ?? []
                                )
                              }
                              className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs text-[#6A5B50] hover:text-[#231A14] cursor-pointer"
                              aria-label={`Exportar CSV da guia ${note.code}`}
                            >
                              CSV
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <div className="lg:hidden divide-y divide-[#E5DFD5]">
                {filteredNotes.map((note) => (
                  <div key={note.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-bold text-[#231A14]">
                          {note.code} ·{' '}
                          <span className={getNoteStatusTone(note.status)}>
                            {DELIVERY_NOTE_STATUS_LABELS[note.status]}
                          </span>
                        </p>
                        <h3 className="text-sm font-semibold text-[#231A14]">
                          {note.clientName}
                        </h3>
                        <p className="text-xs text-[#6A5B50]">
                          Enc. {note.orderCode} · {note.route}
                        </p>
                      </div>
                      <p className="font-mono text-sm font-bold text-[#9A4D16]">
                        {formatProductionQty(note.totalDispatchedQty)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedNoteId(note.id)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] cursor-pointer"
                    >
                      Consultar / Imprimir A4
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* CONTROLLED ANNULMENT / RECTIFICATION MODAL                        */}
      {/* ================================================================= */}
      {actionModalNote && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#231A14]/45 print:hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="note-action-modal-title"
        >
          <div className="w-full max-w-lg bg-white border border-[#E5DFD5] rounded-xl p-6 space-y-4">
            <div>
              <h2
                id="note-action-modal-title"
                className="text-lg font-bold text-[#231A14]"
              >
                {actionModalMode === 'retificada'
                  ? `Retificar Guia ${actionModalNote.code}`
                  : `Anular Guia ${actionModalNote.code}`}
              </h2>
              <p className="text-xs text-[#6A5B50] mt-1">
                O documento original permanece registado no histórico de
                auditoria e não é eliminado. As quantidades expedidas desta guia
                deixam de contar como ativas para a encomenda{' '}
                <strong className="font-mono text-[#231A14]">
                  {actionModalNote.orderCode}
                </strong>
                .
              </p>
            </div>

            <form onSubmit={handleConfirmNoteAction} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1">
                  Responsável pela Operação *
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_CONSTRAINTS.deliveryNote.responsibleMax}
                  value={actionOperator}
                  onChange={(e) => {
                    setActionOperator(e.target.value);
                    setActionErrors((prev) => ({
                      ...prev,
                      operatorError: undefined,
                    }));
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm"
                />
                {actionErrors.operatorError && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {actionErrors.operatorError}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1">
                  Motivo / Justificação Obrigatória *
                </label>
                <textarea
                  rows={3}
                  maxLength={
                    BLUEPRINT_CONSTRAINTS.deliveryNote.justificationMax
                  }
                  value={actionReason}
                  onChange={(e) => {
                    setActionReason(e.target.value);
                    setActionErrors((prev) => ({
                      ...prev,
                      reasonError: undefined,
                    }));
                  }}
                  placeholder="Explique o motivo da anulação ou retificação..."
                  className="w-full px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm"
                />
                {actionErrors.reasonError && (
                  <p className="mt-1 text-xs text-[#B91C1C]">
                    {actionErrors.reasonError}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#E5DFD5]">
                <button
                  type="button"
                  onClick={() => setActionModalNote(null)}
                  className="min-h-[42px] px-4 py-2 rounded-lg border border-[#DCD4C8] text-sm font-medium text-[#231A14] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingAction}
                  className={`min-h-[42px] px-4 py-2 rounded-lg text-white text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                    actionModalMode === 'retificada'
                      ? 'bg-[#B45309] hover:bg-[#92400E]'
                      : 'bg-[#B91C1C] hover:bg-[#991B1B]'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {submittingAction
                    ? 'A registar...'
                    : actionModalMode === 'retificada'
                      ? 'Confirmar Retificação e Reabrir'
                      : 'Confirmar Anulação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
