import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Factory,
  Minus,
  Plus,
  Printer,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import {getTodayIsoDate} from '../data/capeVerdeSeed';
import {
  ClientRecord,
  ConsolidatedProductPreview,
  isProductionSheetTerminal,
  ORDER_SHIFT_LABELS,
  OrderItemRecord,
  OrderRecord,
  OrderShift,
  PRODUCT_CATEGORIES,
  PRODUCTION_STATUS_LABELS,
  PRODUCTION_STATUS_LIST,
  ProductCategory,
  ProductRecord,
  ProductionItemCountInput,
  ProductionItemRecord,
  ProductionSheetFormInput,
  ProductionSheetRecord,
  ProductionStatus,
} from '../types/bakery';
import {
  buildProductionSheetCsv,
  classifyProductionVariance,
  computeProductionDifference,
  consolidateOrdersForProduction,
  formatProductionQty,
  formatSignedDifference,
  VARIANCE_LABELS,
} from '../utils/production';
import {
  BLUEPRINT_CONSTRAINTS,
  normalizeProductionQty,
  unitAllowsDecimals,
  validateProductionQuantity,
  validateProductionSheetInput,
  ValidationErrors,
} from '../utils/validation';

interface ProductionViewProps {
  orders: OrderRecord[];
  orderItems: OrderItemRecord[];
  clients: ClientRecord[];
  products: ProductRecord[];
  productionSheets: ProductionSheetRecord[];
  productionItems: ProductionItemRecord[];
  userDisplayName: string;
  loading: boolean;
  onCreateSheet: (
    input: ProductionSheetFormInput,
    consolidatedItems: ConsolidatedProductPreview[]
  ) => Promise<string>;
  onSaveCounts: (
    sheet: ProductionSheetRecord,
    allSheetItems: ProductionItemRecord[],
    itemUpdates: ProductionItemCountInput[],
    sheetMeta: {responsibleName: string; notes: string},
    finalize: boolean
  ) => Promise<ProductionStatus>;
  onDeleteSheet: (
    sheetId: string,
    currentStatus: ProductionStatus,
    sheetItems: ProductionItemRecord[]
  ) => Promise<void>;
}

interface DraftItemState {
  plannedQty: number;
  producedQty: number;
  isRecorded: boolean;
  itemNotes: string;
}

function formatFirestoreTimestamp(ts: unknown): string {
  if (!ts) return '—';
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toDate' in ts &&
    typeof (ts as {toDate: () => Date}).toDate === 'function'
  ) {
    return (ts as {toDate: () => Date}).toDate().toLocaleString('pt-PT', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  }
  return '—';
}

function formatIsoTimeLabel(iso: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('pt-PT', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function getSheetStatusToneClass(status: ProductionStatus): string {
  switch (status) {
    case 'concluida':
      return 'text-[#15803D]';
    case 'com_divergencia':
      return 'text-[#B91C1C]';
    case 'em_producao':
      return 'text-[#9A4D16]';
    case 'por_iniciar':
    default:
      return 'text-[#B45309]';
  }
}

export function ProductionView({
  orders,
  orderItems,
  clients,
  products,
  productionSheets,
  productionItems,
  userDisplayName,
  loading,
  onCreateSheet,
  onSaveCounts,
  onDeleteSheet,
}: ProductionViewProps) {
  const [activeTab, setActiveTab] = useState<'sheets' | 'consolidation'>(
    productionSheets.length > 0 ? 'sheets' : 'consolidation'
  );
  const [selectedSheetId, setSelectedSheetId] = useState<string | null>(null);

  // Consolidation filters & form state
  const [consDate, setConsDate] = useState<string>(getTodayIsoDate());
  const [consShift, setConsShift] = useState<OrderShift>('manha');
  const [consRoute, setConsRoute] = useState<string>('todas');
  const [plannedOverrides, setPlannedOverrides] = useState<
    Record<string, number>
  >({});
  const [sheetCode, setSheetCode] = useState<string>('');
  const [responsibleName, setResponsibleName] = useState<string>(
    userDisplayName || 'Responsável Produção'
  );
  const [sheetNotes, setSheetNotes] = useState<string>('');
  const [allowDuplicateScope, setAllowDuplicateScope] = useState(false);
  const [consErrors, setConsErrors] = useState<
    ValidationErrors<ProductionSheetFormInput>
  >({});
  const [creatingSheet, setCreatingSheet] = useState(false);

  // Sheets list filters
  const [sheetSearch, setSheetSearch] = useState('');
  const [sheetStatusFilter, setSheetStatusFilter] = useState<
    'todos' | ProductionStatus
  >('todos');
  const [sheetShiftFilter, setSheetShiftFilter] = useState<'todos' | OrderShift>(
    'todos'
  );
  const [sheetDateFilter, setSheetDateFilter] = useState<string>('');

  // Active sheet counting state
  const [itemSearch, setItemSearch] = useState('');
  const [itemCategoryFilter, setItemCategoryFilter] = useState<
    'todas' | ProductCategory
  >('todas');
  const [itemStatusFilter, setItemStatusFilter] = useState<
    'todos' | 'por_registar' | 'conforme' | 'divergente'
  >('todos');
  const [draftEdits, setDraftEdits] = useState<Record<string, DraftItemState>>(
    {}
  );
  const [editResponsible, setEditResponsible] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingCounts, setSavingCounts] = useState(false);
  const [confirmDeleteSheetId, setConfirmDeleteSheetId] = useState<string | null>(
    null
  );
  const [deletingSheet, setDeletingSheet] = useState(false);

  const suggestNextSheetCode = useMemo(() => {
    const year = new Date().getFullYear();
    const prefix = `PROD-${year}-`;
    let maxNum = 0;
    for (const s of productionSheets) {
      if (s.code.startsWith(prefix)) {
        const suffix = Number.parseInt(s.code.slice(prefix.length), 10);
        if (Number.isFinite(suffix) && suffix > maxNum) {
          maxNum = suffix;
        }
      }
    }
    return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
  }, [productionSheets]);

  useEffect(() => {
    if (!sheetCode) {
      setSheetCode(suggestNextSheetCode);
    }
  }, [suggestNextSheetCode, sheetCode]);

  useEffect(() => {
    if (!responsibleName && userDisplayName) {
      setResponsibleName(userDisplayName);
    }
  }, [userDisplayName, responsibleName]);

  const availableRoutes = useMemo(() => {
    const set = new Set<string>();
    clients.forEach((c) => {
      if (c.route) set.add(c.route);
    });
    orders.forEach((o) => {
      if (o.route) set.add(o.route);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt'));
  }, [clients, orders]);

  // Live consolidation result based on confirmed & in-preparation orders
  const consolidation = useMemo(
    () =>
      consolidateOrdersForProduction(orders, orderItems, products, {
        productionDate: consDate,
        shift: consShift,
        routeFilter: consRoute,
      }),
    [orders, orderItems, products, consDate, consShift, consRoute]
  );

  const consolidatedWithPlanned = useMemo(
    () =>
      consolidation.consolidatedItems.map((item) => {
        const override = plannedOverrides[item.productId];
        return {
          ...item,
          plannedQty:
            typeof override === 'number' && Number.isFinite(override)
              ? normalizeProductionQty(override, item.unit)
              : item.orderedQty,
        };
      }),
    [consolidation.consolidatedItems, plannedOverrides]
  );

  const totalConsolidatedPlanned = useMemo(
    () =>
      Math.round(
        consolidatedWithPlanned.reduce((sum, it) => sum + it.plannedQty, 0) *
          100
      ) / 100,
    [consolidatedWithPlanned]
  );

  const routeScopeLabel =
    consRoute === 'todas' ? 'Todas as rotas' : consRoute;

  const existingMatchingSheet = useMemo(
    () =>
      productionSheets.find(
        (s) =>
          s.productionDate === consDate &&
          s.shift === consShift &&
          s.routeScope === routeScopeLabel
      ) ?? null,
    [productionSheets, consDate, consShift, routeScopeLabel]
  );

  const itemsBySheetId = useMemo(() => {
    const map = new Map<string, ProductionItemRecord[]>();
    for (const item of productionItems) {
      const list = map.get(item.sheetId) ?? [];
      list.push(item);
      map.set(item.sheetId, list);
    }
    return map;
  }, [productionItems]);

  const selectedSheet = useMemo(
    () =>
      selectedSheetId
        ? productionSheets.find((s) => s.id === selectedSheetId) ?? null
        : null,
    [selectedSheetId, productionSheets]
  );

  const selectedSheetItems = useMemo(
    () => (selectedSheet ? itemsBySheetId.get(selectedSheet.id) ?? [] : []),
    [selectedSheet, itemsBySheetId]
  );

  // Sync local counting draft whenever selectedSheet changes
  useEffect(() => {
    if (!selectedSheet) {
      setDraftEdits({});
      setEditResponsible('');
      setEditNotes('');
      return;
    }
    setEditResponsible(selectedSheet.responsibleName);
    setEditNotes(selectedSheet.notes);
    const initial: Record<string, DraftItemState> = {};
    for (const it of selectedSheetItems) {
      initial[it.id] = {
        plannedQty: it.plannedQty,
        producedQty: it.producedQty,
        isRecorded: it.isRecorded,
        itemNotes: it.itemNotes,
      };
    }
    setDraftEdits(initial);
    setItemSearch('');
    setItemCategoryFilter('todas');
    setItemStatusFilter('todos');
  }, [selectedSheet?.id]);

  // Also add any newly arrived sheet items that aren't in draftEdits yet
  useEffect(() => {
    if (!selectedSheet) return;
    setDraftEdits((prev) => {
      let added = false;
      const next = {...prev};
      for (const it of selectedSheetItems) {
        if (!next[it.id]) {
          next[it.id] = {
            plannedQty: it.plannedQty,
            producedQty: it.producedQty,
            isRecorded: it.isRecorded,
            itemNotes: it.itemNotes,
          };
          added = true;
        }
      }
      return added ? next : prev;
    });
  }, [selectedSheet?.id, selectedSheetItems]);

  const filteredSheets = useMemo(() => {
    const q = sheetSearch.trim().toLowerCase();
    return productionSheets.filter((sheet) => {
      if (
        sheetStatusFilter !== 'todos' &&
        sheet.status !== sheetStatusFilter
      ) {
        return false;
      }
      if (sheetShiftFilter !== 'todos' && sheet.shift !== sheetShiftFilter) {
        return false;
      }
      if (sheetDateFilter && sheet.productionDate !== sheetDateFilter) {
        return false;
      }
      if (!q) return true;
      return (
        sheet.code.toLowerCase().includes(q) ||
        sheet.responsibleName.toLowerCase().includes(q) ||
        sheet.routeScope.toLowerCase().includes(q) ||
        sheet.sourceOrderCodes.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [
    productionSheets,
    sheetSearch,
    sheetStatusFilter,
    sheetShiftFilter,
    sheetDateFilter,
  ]);

  // Live totals inside the currently opened sheet
  const activeSheetMergedItems = useMemo(() => {
    return selectedSheetItems.map((it) => {
      const draft = draftEdits[it.id];
      const plannedQty = draft ? draft.plannedQty : it.plannedQty;
      const producedQty = draft ? draft.producedQty : it.producedQty;
      const isRecorded = draft ? draft.isRecorded : it.isRecorded;
      const itemNotes = draft ? draft.itemNotes : it.itemNotes;
      const differenceQty = isRecorded
        ? computeProductionDifference(plannedQty, producedQty)
        : 0;
      const variance = classifyProductionVariance(
        plannedQty,
        producedQty,
        isRecorded
      );
      return {
        ...it,
        plannedQty,
        producedQty,
        isRecorded,
        itemNotes,
        differenceQty,
        variance,
      };
    });
  }, [selectedSheetItems, draftEdits]);

  const filteredSheetItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return activeSheetMergedItems.filter((it) => {
      if (
        itemCategoryFilter !== 'todas' &&
        it.category !== itemCategoryFilter
      ) {
        return false;
      }
      if (itemStatusFilter === 'por_registar' && it.isRecorded) return false;
      if (itemStatusFilter === 'conforme' && it.variance !== 'conforme') {
        return false;
      }
      if (
        itemStatusFilter === 'divergente' &&
        it.variance !== 'insuficiente' &&
        it.variance !== 'excedente'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        it.productName.toLowerCase().includes(q) ||
        it.internalCode.toLowerCase().includes(q) ||
        it.primaveraRef.toLowerCase().includes(q)
      );
    });
  }, [
    activeSheetMergedItems,
    itemSearch,
    itemCategoryFilter,
    itemStatusFilter,
  ]);

  const activeSheetStats = useMemo(() => {
    const totalOrdered =
      Math.round(
        activeSheetMergedItems.reduce((s, it) => s + it.orderedQty, 0) * 100
      ) / 100;
    const totalPlanned =
      Math.round(
        activeSheetMergedItems.reduce((s, it) => s + it.plannedQty, 0) * 100
      ) / 100;
    const totalProduced =
      Math.round(
        activeSheetMergedItems.reduce(
          (s, it) => s + (it.isRecorded ? it.producedQty : 0),
          0
        ) * 100
      ) / 100;
    const recordedCount = activeSheetMergedItems.filter(
      (it) => it.isRecorded
    ).length;
    const shortageCount = activeSheetMergedItems.filter(
      (it) => it.variance === 'insuficiente'
    ).length;
    const surplusCount = activeSheetMergedItems.filter(
      (it) => it.variance === 'excedente'
    ).length;
    const globalDiff = computeProductionDifference(totalPlanned, totalProduced);
    return {
      totalOrdered,
      totalPlanned,
      totalProduced,
      recordedCount,
      shortageCount,
      surplusCount,
      globalDiff,
      allRecorded:
        activeSheetMergedItems.length > 0 &&
        recordedCount === activeSheetMergedItems.length,
    };
  }, [activeSheetMergedItems]);

  const sheetSummaryCounts = useMemo(() => {
    return {
      porIniciar: productionSheets.filter((s) => s.status === 'por_iniciar')
        .length,
      emProducao: productionSheets.filter((s) => s.status === 'em_producao')
        .length,
      concluidas: productionSheets.filter((s) => s.status === 'concluida')
        .length,
      comDivergencia: productionSheets.filter(
        (s) => s.status === 'com_divergencia'
      ).length,
    };
  }, [productionSheets]);

  const handlePlannedOverrideChange = (
    productId: string,
    rawVal: number,
    unit: ConsolidatedProductPreview['unit']
  ) => {
    const safe = normalizeProductionQty(rawVal, unit);
    setPlannedOverrides((prev) => ({...prev, [productId]: safe}));
  };

  const handleGenerateSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    const input: ProductionSheetFormInput = {
      code: sheetCode || suggestNextSheetCode,
      productionDate: consDate,
      shift: consShift,
      routeScope: routeScopeLabel,
      responsibleName,
      notes: sheetNotes,
    };

    const errors = validateProductionSheetInput(
      input,
      productionSheets.map((s) => ({id: s.id, code: s.code})),
      consolidatedWithPlanned.length
    );

    if (Object.keys(errors).length > 0) {
      setConsErrors(errors);
      return;
    }

    if (existingMatchingSheet && !allowDuplicateScope) {
      setConsErrors({
        notes: `Já existe a folha ${existingMatchingSheet.code} para ${consDate} (${ORDER_SHIFT_LABELS[consShift]} · ${routeScopeLabel}). Abra a folha existente ou confirme abaixo a criação de uma nova folha.`,
      });
      return;
    }

    // Validate each planned qty
    for (const item of consolidatedWithPlanned) {
      const err = validateProductionQuantity(
        item.plannedQty,
        item.unit,
        `Quantidade prevista (${item.productName})`
      );
      if (err) {
        setConsErrors({notes: err});
        return;
      }
    }

    setCreatingSheet(true);
    try {
      const createdId = await onCreateSheet(input, consolidatedWithPlanned);
      setConsErrors({});
      setPlannedOverrides({});
      setSheetNotes('');
      setAllowDuplicateScope(false);
      setSheetCode('');
      setSelectedSheetId(createdId);
      setActiveTab('sheets');
    } finally {
      setCreatingSheet(false);
    }
  };

  const updateDraftItem = (
    item: ProductionItemRecord,
    patch: Partial<DraftItemState>
  ) => {
    setDraftEdits((prev) => {
      const base = prev[item.id] ?? {
        plannedQty: item.plannedQty,
        producedQty: item.producedQty,
        isRecorded: item.isRecorded,
        itemNotes: item.itemNotes,
      };
      return {
        ...prev,
        [item.id]: {
          ...base,
          ...patch,
        },
      };
    });
  };

  const stepProducedQty = (item: ProductionItemRecord, delta: number) => {
    const current = draftEdits[item.id]?.producedQty ?? item.producedQty;
    const nextVal = normalizeProductionQty(
      Math.max(0, current + delta),
      item.unit
    );
    updateDraftItem(item, {producedQty: nextVal, isRecorded: true});
  };

  const handleMatchPlanned = (item: ProductionItemRecord) => {
    const planned = draftEdits[item.id]?.plannedQty ?? item.plannedQty;
    updateDraftItem(item, {
      producedQty: normalizeProductionQty(planned, item.unit),
      isRecorded: true,
    });
  };

  const handleFillRemainingAsPlanned = () => {
    setDraftEdits((prev) => {
      const next = {...prev};
      for (const it of selectedSheetItems) {
        const cur = next[it.id] ?? {
          plannedQty: it.plannedQty,
          producedQty: it.producedQty,
          isRecorded: it.isRecorded,
          itemNotes: it.itemNotes,
        };
        if (!cur.isRecorded) {
          next[it.id] = {
            ...cur,
            producedQty: normalizeProductionQty(cur.plannedQty, it.unit),
            isRecorded: true,
          };
        }
      }
      return next;
    });
  };

  const handleSaveSheetCounts = async (finalize: boolean) => {
    if (!selectedSheet) return;
    const updates: ProductionItemCountInput[] = selectedSheetItems.map((it) => {
      const d = draftEdits[it.id];
      return {
        itemId: it.id,
        plannedQty: d ? d.plannedQty : it.plannedQty,
        producedQty: d ? d.producedQty : it.producedQty,
        isRecorded: d ? d.isRecorded : it.isRecorded,
        itemNotes: d ? d.itemNotes : it.itemNotes,
      };
    });

    setSavingCounts(true);
    try {
      await onSaveCounts(
        selectedSheet,
        selectedSheetItems,
        updates,
        {
          responsibleName: editResponsible,
          notes: editNotes,
        },
        finalize
      );
    } finally {
      setSavingCounts(false);
    }
  };

  const handleExportCsv = () => {
    if (!selectedSheet) return;
    const csv = buildProductionSheetCsv(
      {
        ...selectedSheet,
        responsibleName: editResponsible || selectedSheet.responsibleName,
        notes: editNotes,
        totalPlannedQty: activeSheetStats.totalPlanned,
        totalProducedQty: activeSheetStats.totalProduced,
      },
      activeSheetMergedItems.map((m) => ({
        ...m,
      })),
      formatFirestoreTimestamp(selectedSheet.createdAt)
    );
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${selectedSheet.code}_${selectedSheet.productionDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrintSheet = () => {
    window.print();
  };

  const handleConfirmDeleteSheet = async () => {
    if (!confirmDeleteSheetId) return;
    const target = productionSheets.find((s) => s.id === confirmDeleteSheetId);
    if (!target) return;
    setDeletingSheet(true);
    try {
      const items = itemsBySheetId.get(target.id) ?? [];
      await onDeleteSheet(target.id, target.status, items);
      if (selectedSheetId === target.id) {
        setSelectedSheetId(null);
      }
      setConfirmDeleteSheetId(null);
    } finally {
      setDeletingSheet(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header (hidden when printing a sheet) */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#231A14] tracking-tight">
            Produção e Contagem
          </h1>
          <p className="text-sm text-[#6A5B50] mt-1">
            <span className="font-mono tabular-nums font-medium text-[#231A14]">
              {sheetSummaryCounts.porIniciar}
            </span>{' '}
            por iniciar ·{' '}
            <span className="font-mono tabular-nums font-medium text-[#9A4D16]">
              {sheetSummaryCounts.emProducao}
            </span>{' '}
            em produção ·{' '}
            <span className="font-mono tabular-nums font-medium text-[#15803D]">
              {sheetSummaryCounts.concluidas}
            </span>{' '}
            concluídas ·{' '}
            <span className="font-mono tabular-nums font-medium text-[#B91C1C]">
              {sheetSummaryCounts.comDivergencia}
            </span>{' '}
            com divergência
          </p>
        </div>

        <div className="flex items-center bg-[#EFE9E0] p-1 rounded-lg self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setActiveTab('consolidation');
              setSelectedSheetId(null);
            }}
            className={`min-h-[40px] px-4 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'consolidation'
                ? 'bg-white text-[#231A14] shadow-xs'
                : 'text-[#6A5B50] hover:text-[#231A14]'
            }`}
          >
            Consolidação Automática
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sheets')}
            className={`min-h-[40px] px-4 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'sheets'
                ? 'bg-white text-[#231A14] shadow-xs'
                : 'text-[#6A5B50] hover:text-[#231A14]'
            }`}
          >
            Folhas de Produção ({productionSheets.length})
          </button>
        </div>
      </div>

      {/* TAB 1: CONSOLIDAÇÃO AUTOMÁTICA */}
      {activeTab === 'consolidation' && (
        <div className="space-y-6">
          {/* Consolidation Filter Strip */}
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E5DFD5]">
              <div>
                <h2 className="text-base font-semibold text-[#231A14]">
                  Parâmetros de Consolidação
                </h2>
                <p className="text-xs text-[#6A5B50] mt-0.5">
                  Reúne automaticamente encomendas com estado{' '}
                  <span className="font-medium text-[#231A14]">Confirmada</span>{' '}
                  ou{' '}
                  <span className="font-medium text-[#231A14]">
                    Em preparação
                  </span>{' '}
                  (exclui rascunhos, canceladas e entregas concluídas).
                </p>
              </div>
              <span className="font-mono tabular-nums text-xs text-[#6A5B50]">
                {consolidation.matchingOrders.length} encomendas elegíveis
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Data de Produção
                </label>
                <input
                  type="date"
                  value={consDate}
                  onChange={(e) => {
                    setConsDate(e.target.value);
                    setPlannedOverrides({});
                    setAllowDuplicateScope(false);
                    setConsErrors({});
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] font-mono text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Turno de Produção
                </label>
                <div className="flex items-center bg-[#F3EFE9] p-1 rounded-lg min-h-[44px]">
                  {(['manha', 'tarde'] as const).map((sh) => (
                    <button
                      key={sh}
                      type="button"
                      onClick={() => {
                        setConsShift(sh);
                        setPlannedOverrides({});
                        setAllowDuplicateScope(false);
                        setConsErrors({});
                      }}
                      className={`flex-1 min-h-[36px] text-sm font-medium rounded-md transition-colors cursor-pointer ${
                        consShift === sh
                          ? 'bg-white text-[#231A14] shadow-xs'
                          : 'text-[#6A5B50] hover:text-[#231A14]'
                      }`}
                    >
                      {ORDER_SHIFT_LABELS[sh]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                  Rota (opcional)
                </label>
                <select
                  value={consRoute}
                  onChange={(e) => {
                    setConsRoute(e.target.value);
                    setPlannedOverrides({});
                    setAllowDuplicateScope(false);
                    setConsErrors({});
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                >
                  <option value="todas">Todas as rotas</option>
                  {availableRoutes.map((route) => (
                    <option key={route} value={route}>
                      {route}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {existingMatchingSheet && (
            <div className="bg-white border border-[#B45309]/40 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-[#231A14]">
                  <p className="font-semibold">
                    Já existe a folha{' '}
                    <span className="font-mono">
                      {existingMatchingSheet.code}
                    </span>{' '}
                    para este filtro ({consDate} ·{' '}
                    {ORDER_SHIFT_LABELS[consShift]} · {routeScopeLabel}).
                  </p>
                  <label className="inline-flex items-center gap-2 mt-2 text-xs text-[#6A5B50] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowDuplicateScope}
                      onChange={(e) => {
                        setAllowDuplicateScope(e.target.checked);
                        setConsErrors((prev) => ({...prev, notes: undefined}));
                      }}
                      className="rounded border-[#DCD4C8]"
                    />
                    <span>
                      Autorizar criação de folha adicional / reforço para o mesmo turno
                    </span>
                  </label>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedSheetId(existingMatchingSheet.id);
                  setActiveTab('sheets');
                }}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-[#9A4D16] text-[#9A4D16] hover:bg-[#9A4D16]/8 text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer shrink-0"
              >
                Abrir Folha Existente
              </button>
            </div>
          )}

          {consolidation.consolidatedItems.length === 0 ? (
            <div className="bg-white border border-[#E5DFD5] rounded-xl p-10 text-center">
              <Factory className="w-10 h-10 text-[#6A5B50]/60 mx-auto mb-3" />
              <p className="text-base font-semibold text-[#231A14]">
                Sem encomendas elegíveis para consolidar
              </p>
              <p className="text-xs sm:text-sm text-[#6A5B50] mt-1 max-w-lg mx-auto">
                Não existem encomendas com estado{' '}
                <span className="font-medium text-[#231A14]">Confirmada</span>{' '}
                ou{' '}
                <span className="font-medium text-[#231A14]">
                  Em preparação
                </span>{' '}
                para {consDate} ({ORDER_SHIFT_LABELS[consShift]} ·{' '}
                {routeScopeLabel}). Confirme encomendas ou ajuste a data e o
                turno.
              </p>
            </div>
          ) : (
            <form onSubmit={handleGenerateSheet} className="space-y-6">
              {/* Source orders overview */}
              <div className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#231A14]">
                    Encomendas Incluídas na Consolidação (
                    {consolidation.matchingOrders.length})
                  </h3>
                  <span className="text-xs text-[#6A5B50]">
                    Total de artigos agrupados:{' '}
                    <span className="font-mono tabular-nums font-semibold text-[#231A14]">
                      {consolidatedWithPlanned.length}
                    </span>
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[#6A5B50]">
                  {consolidation.matchingOrders.map((ord) => (
                    <span key={ord.id}>
                      <span className="font-mono font-medium text-[#231A14]">
                        {ord.code}
                      </span>{' '}
                      · {ord.clientName} ({ord.route})
                    </span>
                  ))}
                </div>
              </div>

              {/* Consolidated Product Table */}
              <div className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#E5DFD5] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-[#231A14]">
                      Produtos Consolidados por Identificador
                    </h3>
                    <p className="text-xs text-[#6A5B50] mt-0.5">
                      Agrupamento único por produto sem duplicações. Pode ajustar
                      a quantidade prevista para a fornada antes de gerar a folha.
                    </p>
                  </div>
                  <div className="text-xs text-[#6A5B50]">
                    Encomendado:{' '}
                    <span className="font-mono tabular-nums font-semibold text-[#231A14]">
                      {formatProductionQty(consolidation.totalOrderedQty)}
                    </span>{' '}
                    · Previsto:{' '}
                    <span className="font-mono tabular-nums font-semibold text-[#9A4D16]">
                      {formatProductionQty(totalConsolidatedPlanned)}
                    </span>
                  </div>
                </div>

                {/* Desktop table */}
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                        <th className="py-3 px-4">Cód. Interno</th>
                        <th className="py-3 px-4">Ref. Primavera</th>
                        <th className="py-3 px-4">Produto</th>
                        <th className="py-3 px-4">Categoria</th>
                        <th className="py-3 px-4">Unidade</th>
                        <th className="py-3 px-4 text-right">Encomendas</th>
                        <th className="py-3 px-4 text-right">Qtd. Encomendada</th>
                        <th className="py-3 px-4 text-right">
                          Qtd. Prev. Produção
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5DFD5] text-sm">
                      {consolidatedWithPlanned.map((item) => {
                        const allowsDec = unitAllowsDecimals(item.unit);
                        return (
                          <tr
                            key={item.productId}
                            className="hover:bg-[#FAF8F5] transition-colors"
                          >
                            <td className="py-3 px-4 font-mono tabular-nums text-xs font-medium text-[#231A14] whitespace-nowrap">
                              {item.internalCode}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#6A5B50] whitespace-nowrap">
                              {item.primaveraRef}
                            </td>
                            <td className="py-3 px-4 font-medium text-[#231A14]">
                              {item.productName}
                            </td>
                            <td className="py-3 px-4 text-xs text-[#6A5B50] whitespace-nowrap">
                              {item.category}
                            </td>
                            <td className="py-3 px-4 text-xs text-[#6A5B50] whitespace-nowrap">
                              {item.unit}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#6A5B50]">
                              {item.orderCount}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#231A14]">
                              {formatProductionQty(item.orderedQty)}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <input
                                type="number"
                                min="0"
                                step={allowsDec ? '0.1' : '1'}
                                value={item.plannedQty}
                                onChange={(e) =>
                                  handlePlannedOverrideChange(
                                    item.productId,
                                    Number(e.target.value),
                                    item.unit
                                  )
                                }
                                aria-label={`Quantidade prevista de ${item.productName}`}
                                className="w-28 min-h-[38px] px-2.5 py-1 text-right rounded-lg border border-[#DCD4C8] bg-white font-mono tabular-nums text-sm font-semibold text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile & Tablet cards */}
                <div className="lg:hidden divide-y divide-[#E5DFD5]">
                  {consolidatedWithPlanned.map((item) => {
                    const allowsDec = unitAllowsDecimals(item.unit);
                    return (
                      <div key={item.productId} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-mono tabular-nums text-xs text-[#6A5B50]">
                              {item.internalCode} · {item.primaveraRef} ·{' '}
                              {item.category}
                            </p>
                            <h4 className="text-sm font-semibold text-[#231A14] mt-0.5">
                              {item.productName}
                            </h4>
                          </div>
                          <span className="text-xs text-[#6A5B50] whitespace-nowrap">
                            {item.orderCount} enc.
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-3 items-center">
                          <div>
                            <p className="text-[11px] text-[#6A5B50]">
                              Encomendado ({item.unit})
                            </p>
                            <p className="font-mono tabular-nums text-base font-semibold text-[#231A14]">
                              {formatProductionQty(item.orderedQty)}
                            </p>
                          </div>
                          <div>
                            <label className="block text-[11px] text-[#6A5B50] mb-1">
                              Previsto Produção ({item.unit})
                            </label>
                            <input
                              type="number"
                              min="0"
                              step={allowsDec ? '0.1' : '1'}
                              value={item.plannedQty}
                              onChange={(e) =>
                                handlePlannedOverrideChange(
                                  item.productId,
                                  Number(e.target.value),
                                  item.unit
                                )
                              }
                              className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-white font-mono tabular-nums text-sm font-semibold text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Generate Sheet Metadata & CTA */}
              <div className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-[#231A14]">
                  Dados da Folha de Produção a Gerar
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-3">
                    <label className="block text-xs font-semibold text-[#231A14] mb-1">
                      Código da Folha *
                    </label>
                    <input
                      type="text"
                      maxLength={BLUEPRINT_CONSTRAINTS.production.codeMax}
                      value={sheetCode}
                      onChange={(e) => {
                        setSheetCode(e.target.value.toUpperCase());
                        setConsErrors((prev) => ({...prev, code: undefined}));
                      }}
                      className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#DCD4C8] font-mono text-sm focus:outline-none focus:border-[#9A4D16]"
                    />
                    {consErrors.code && (
                      <p className="mt-1 text-xs text-[#B91C1C]">
                        {consErrors.code}
                      </p>
                    )}
                  </div>

                  <div className="md:col-span-4">
                    <label className="block text-xs font-semibold text-[#231A14] mb-1">
                      Responsável pela Produção *
                    </label>
                    <input
                      type="text"
                      maxLength={
                        BLUEPRINT_CONSTRAINTS.production.responsibleMax
                      }
                      value={responsibleName}
                      onChange={(e) => {
                        setResponsibleName(e.target.value);
                        setConsErrors((prev) => ({
                          ...prev,
                          responsibleName: undefined,
                        }));
                      }}
                      placeholder="Nome do padeiro / encarregado"
                      className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm focus:outline-none focus:border-[#9A4D16]"
                    />
                    {consErrors.responsibleName && (
                      <p className="mt-1 text-xs text-[#B91C1C]">
                        {consErrors.responsibleName}
                      </p>
                    )}
                  </div>

                  <div className="md:col-span-5">
                    <label className="block text-xs font-semibold text-[#231A14] mb-1">
                      Observações de Turno
                    </label>
                    <input
                      type="text"
                      maxLength={BLUEPRINT_CONSTRAINTS.production.notesMax}
                      value={sheetNotes}
                      onChange={(e) => setSheetNotes(e.target.value)}
                      placeholder="Ex.: Forno 1 reservado para carcaças..."
                      className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm focus:outline-none focus:border-[#9A4D16]"
                    />
                  </div>
                </div>

                {consErrors.notes && (
                  <p className="text-xs text-[#B91C1C] font-medium">
                    {consErrors.notes}
                  </p>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-3 pt-2 border-t border-[#E5DFD5]">
                  <button
                    type="submit"
                    disabled={creatingSheet}
                    className="min-h-[46px] px-6 py-2.5 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] disabled:opacity-60 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Factory className="w-4 h-4" />
                    {creatingSheet
                      ? 'A gerar folha...'
                      : 'Gerar Folha de Produção'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 2A: LIST OF PRODUCTION SHEETS */}
      {activeTab === 'sheets' && !selectedSheet && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5 relative">
              <Search className="w-4 h-4 text-[#6A5B50] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={sheetSearch}
                onChange={(e) => setSheetSearch(e.target.value)}
                placeholder="Pesquisar por código, responsável, rota ou encomenda..."
                className="w-full min-h-[42px] pl-10 pr-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              />
            </div>

            <div className="md:col-span-3">
              <select
                value={sheetStatusFilter}
                onChange={(e) =>
                  setSheetStatusFilter(
                    e.target.value === 'todos'
                      ? 'todos'
                      : (e.target.value as ProductionStatus)
                  )
                }
                aria-label="Filtrar folhas por estado"
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              >
                <option value="todos">Todos os estados</option>
                {PRODUCTION_STATUS_LIST.map((st) => (
                  <option key={st} value={st}>
                    {PRODUCTION_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                value={sheetShiftFilter}
                onChange={(e) =>
                  setSheetShiftFilter(
                    e.target.value === 'todos'
                      ? 'todos'
                      : (e.target.value as OrderShift)
                  )
                }
                aria-label="Filtrar folhas por turno"
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              >
                <option value="todos">Todos os turnos</option>
                <option value="manha">Manhã</option>
                <option value="tarde">Tarde</option>
              </select>
            </div>

            <div className="md:col-span-2 flex items-center gap-2">
              <input
                type="date"
                value={sheetDateFilter}
                onChange={(e) => setSheetDateFilter(e.target.value)}
                aria-label="Filtrar folhas por data"
                className="w-full min-h-[42px] px-2.5 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] font-mono text-xs text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
              />
            </div>
          </div>

          {/* Sheets Table / Cards */}
          <div className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
            {loading ? (
              <div className="divide-y divide-[#E5DFD5]">
                {Array.from({length: 4}).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-14 px-4 py-3 animate-pulse bg-white"
                  />
                ))}
              </div>
            ) : filteredSheets.length === 0 ? (
              <div className="p-10 text-center">
                <ClipboardCheck className="w-10 h-10 text-[#6A5B50]/60 mx-auto mb-3" />
                <p className="text-sm font-semibold text-[#231A14]">
                  Nenhuma folha de produção encontrada
                </p>
                <p className="text-xs text-[#6A5B50] mt-1 mb-5">
                  Consolide as encomendas confirmadas do turno para criar a
                  primeira folha de produção.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('consolidation')}
                  className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Ir para Consolidação Automática
                </button>
              </div>
            ) : (
              <>
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                        <th className="py-3 px-4">Código</th>
                        <th className="py-3 px-4">Data / Turno</th>
                        <th className="py-3 px-4">Rota</th>
                        <th className="py-3 px-4">Responsável</th>
                        <th className="py-3 px-4 text-right">Registo</th>
                        <th className="py-3 px-4 text-right">Previsto</th>
                        <th className="py-3 px-4 text-right">Produzido</th>
                        <th className="py-3 px-4">Estado</th>
                        <th className="py-3 px-4 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5DFD5] text-sm">
                      {filteredSheets.map((sheet) => {
                        const terminal = isProductionSheetTerminal(
                          sheet.status
                        );
                        return (
                          <tr
                            key={sheet.id}
                            className="hover:bg-[#FAF8F5] transition-colors"
                          >
                            <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-[#231A14] whitespace-nowrap">
                              {sheet.code}
                            </td>
                            <td className="py-3 px-4 text-xs text-[#231A14] whitespace-nowrap">
                              <span className="font-mono tabular-nums">
                                {sheet.productionDate}
                              </span>{' '}
                              <span className="text-[#6A5B50]">
                                · {ORDER_SHIFT_LABELS[sheet.shift]}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-xs text-[#6A5B50] whitespace-nowrap">
                              {sheet.routeScope}
                            </td>
                            <td className="py-3 px-4 text-sm text-[#231A14]">
                              {sheet.responsibleName}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#231A14] whitespace-nowrap">
                              {sheet.recordedCount}/{sheet.itemCount} art.
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#231A14]">
                              {formatProductionQty(sheet.totalPlannedQty)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-[#231A14]">
                              {formatProductionQty(sheet.totalProducedQty)}
                            </td>
                            <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                              <span
                                className={getSheetStatusToneClass(sheet.status)}
                              >
                                {PRODUCTION_STATUS_LABELS[sheet.status]}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedSheetId(sheet.id)}
                                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-xs font-medium cursor-pointer"
                                >
                                  {terminal ? 'Consultar Folha' : 'Registar Contagem'}
                                </button>
                                {!terminal && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmDeleteSheetId(sheet.id)
                                    }
                                    aria-label={`Eliminar folha ${sheet.code}`}
                                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-[#E5DFD5] text-[#B91C1C] hover:bg-[#B91C1C]/8 cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="lg:hidden divide-y divide-[#E5DFD5]">
                  {filteredSheets.map((sheet) => {
                    const terminal = isProductionSheetTerminal(sheet.status);
                    return (
                      <div key={sheet.id} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-mono tabular-nums text-xs text-[#6A5B50]">
                              {sheet.code} · {sheet.productionDate} ·{' '}
                              {ORDER_SHIFT_LABELS[sheet.shift]}
                            </p>
                            <h3 className="text-base font-semibold text-[#231A14] mt-0.5">
                              {sheet.responsibleName}
                            </h3>
                          </div>
                          <span
                            className={`text-xs font-semibold whitespace-nowrap ${getSheetStatusToneClass(sheet.status)}`}
                          >
                            {PRODUCTION_STATUS_LABELS[sheet.status]}
                          </span>
                        </div>

                        <p className="text-xs text-[#6A5B50]">
                          {sheet.routeScope} · {sheet.recordedCount}/
                          {sheet.itemCount} registados · Previsto:{' '}
                          <span className="font-mono tabular-nums font-medium text-[#231A14]">
                            {formatProductionQty(sheet.totalPlannedQty)}
                          </span>{' '}
                          · Produzido:{' '}
                          <span className="font-mono tabular-nums font-medium text-[#231A14]">
                            {formatProductionQty(sheet.totalProducedQty)}
                          </span>
                        </p>

                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setSelectedSheetId(sheet.id)}
                            className="flex-1 min-h-[44px] px-4 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-xs font-medium cursor-pointer"
                          >
                            {terminal
                              ? 'Consultar Folha'
                              : 'Abrir Folha e Contar'}
                          </button>
                          {!terminal && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSheetId(sheet.id)}
                              aria-label={`Eliminar folha ${sheet.code}`}
                              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-[#DCD4C8] text-[#B91C1C] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2B: ACTIVE SHEET VIEW — FOLHA DE PRODUÇÃO, CONTAGEM & CONFERÊNCIA */}
      {activeTab === 'sheets' && selectedSheet && (
        <div className="space-y-6">
          {/* Action Toolbar (hidden on print) */}
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            <button
              type="button"
              onClick={() => setSelectedSheetId(null)}
              className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-sm font-medium text-[#231A14] inline-flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-[#6A5B50]" />
              Voltar às Folhas
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs sm:text-sm font-medium text-[#231A14] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4 text-[#6A5B50]" />
                Exportar CSV
              </button>
              <button
                type="button"
                onClick={handlePrintSheet}
                className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs sm:text-sm font-medium text-[#231A14] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4 text-[#6A5B50]" />
                Imprimir Folha
              </button>
            </div>
          </div>

          {/* Printable Sheet Header Card */}
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[#E5DFD5]">
              <div>
                <p className="text-xs font-medium text-[#6A5B50]">
                  PÃO EM ORDEM · Folha de Produção da Padaria
                </p>
                <h2 className="text-xl sm:text-2xl font-bold text-[#231A14] mt-0.5 font-mono tabular-nums">
                  {selectedSheet.code}
                </h2>
                <p className="text-xs sm:text-sm text-[#6A5B50] mt-1">
                  Data:{' '}
                  <span className="font-mono tabular-nums font-medium text-[#231A14]">
                    {selectedSheet.productionDate}
                  </span>{' '}
                  · Turno:{' '}
                  <span className="font-medium text-[#231A14]">
                    {ORDER_SHIFT_LABELS[selectedSheet.shift]}
                  </span>{' '}
                  · Âmbito:{' '}
                  <span className="font-medium text-[#231A14]">
                    {selectedSheet.routeScope}
                  </span>
                </p>
              </div>

              <div className="sm:text-right">
                <p
                  className={`text-sm font-bold ${getSheetStatusToneClass(selectedSheet.status)}`}
                >
                  {PRODUCTION_STATUS_LABELS[selectedSheet.status]}
                </p>
                <p className="text-xs text-[#6A5B50] mt-1 font-mono tabular-nums">
                  Gerada em: {formatFirestoreTimestamp(selectedSheet.createdAt)}
                </p>
                <p className="text-xs text-[#6A5B50] font-mono tabular-nums">
                  Atualizada: {formatFirestoreTimestamp(selectedSheet.updatedAt)}
                  {selectedSheet.lastUpdatedBy
                    ? ` · ${selectedSheet.lastUpdatedBy}`
                    : ''}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-4">
                <label className="block text-xs font-semibold text-[#6A5B50] mb-1">
                  Responsável pela Produção
                </label>
                {isProductionSheetTerminal(selectedSheet.status) ? (
                  <p className="text-sm font-medium text-[#231A14]">
                    {selectedSheet.responsibleName}
                  </p>
                ) : (
                  <input
                    type="text"
                    maxLength={BLUEPRINT_CONSTRAINTS.production.responsibleMax}
                    value={editResponsible}
                    onChange={(e) => setEditResponsible(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                  />
                )}
              </div>

              <div className="md:col-span-8">
                <label className="block text-xs font-semibold text-[#6A5B50] mb-1">
                  Observações da Folha
                </label>
                {isProductionSheetTerminal(selectedSheet.status) ? (
                  <p className="text-sm text-[#231A14]">
                    {selectedSheet.notes || 'Sem observações.'}
                  </p>
                ) : (
                  <input
                    type="text"
                    maxLength={BLUEPRINT_CONSTRAINTS.production.notesMax}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Notas de forno, quebras ou ocorrências do turno..."
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                  />
                )}
              </div>
            </div>

            <div className="text-xs text-[#6A5B50]">
              Encomendas de origem ({selectedSheet.sourceOrderCount}):{' '}
              <span className="font-mono text-[#231A14]">
                {selectedSheet.sourceOrderCodes.join(', ')}
              </span>
            </div>
          </div>

          {/* 5 Conferência KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-[#E5DFD5] rounded-xl p-4">
              <p className="text-xs text-[#6A5B50]">Encomendado</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-[#231A14] mt-1.5">
                {formatProductionQty(activeSheetStats.totalOrdered)}
              </p>
            </div>
            <div className="bg-white border border-[#E5DFD5] rounded-xl p-4">
              <p className="text-xs text-[#6A5B50]">Previsto Produção</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-[#231A14] mt-1.5">
                {formatProductionQty(activeSheetStats.totalPlanned)}
              </p>
            </div>
            <div className="bg-white border border-[#E5DFD5] rounded-xl p-4">
              <p className="text-xs text-[#6A5B50]">Produzido Efetivo</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-[#9A4D16] mt-1.5">
                {formatProductionQty(activeSheetStats.totalProduced)}
              </p>
            </div>
            <div className="bg-white border border-[#E5DFD5] rounded-xl p-4">
              <p className="text-xs text-[#6A5B50]">Diferença Global</p>
              <p
                className={`font-mono tabular-nums text-2xl font-semibold mt-1.5 ${
                  activeSheetStats.globalDiff < 0
                    ? 'text-[#B91C1C]'
                    : activeSheetStats.globalDiff > 0
                      ? 'text-[#B45309]'
                      : 'text-[#15803D]'
                }`}
              >
                {activeSheetStats.recordedCount === 0
                  ? '—'
                  : formatSignedDifference(activeSheetStats.globalDiff)}
              </p>
            </div>
            <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 col-span-2 sm:col-span-1">
              <p className="text-xs text-[#6A5B50]">Artigos Registados</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-[#231A14] mt-1.5">
                {activeSheetStats.recordedCount}/{activeSheetMergedItems.length}
              </p>
            </div>
          </div>

          {/* Item Search/Filter & Quick Fill Toolbar (hidden on print) */}
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 print:hidden">
            <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#6A5B50] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={itemSearch}
                  onChange={(e) => setItemSearch(e.target.value)}
                  placeholder="Filtrar artigo por código, Primavera ou nome..."
                  className="w-full min-h-[42px] pl-9 pr-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm focus:outline-none focus:border-[#9A4D16]"
                />
              </div>
              <select
                value={itemCategoryFilter}
                onChange={(e) =>
                  setItemCategoryFilter(
                    e.target.value === 'todas'
                      ? 'todas'
                      : (e.target.value as ProductCategory)
                  )
                }
                aria-label="Filtrar artigos por categoria"
                className="min-h-[42px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm focus:outline-none focus:border-[#9A4D16]"
              >
                <option value="todas">Todas categorias</option>
                {PRODUCT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <select
                value={itemStatusFilter}
                onChange={(e) =>
                  setItemStatusFilter(
                    e.target.value as
                      | 'todos'
                      | 'por_registar'
                      | 'conforme'
                      | 'divergente'
                  )
                }
                aria-label="Filtrar artigos por conferência"
                className="min-h-[42px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm focus:outline-none focus:border-[#9A4D16]"
              >
                <option value="todos">Todos os artigos</option>
                <option value="por_registar">Por registar</option>
                <option value="conforme">Conformes previsto</option>
                <option value="divergente">Com divergência</option>
              </select>
            </div>

            {!isProductionSheetTerminal(selectedSheet.status) && (
              <button
                type="button"
                onClick={handleFillRemainingAsPlanned}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] hover:bg-[#F3EFE9] text-xs sm:text-sm font-medium text-[#231A14] inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                Preencher restantes conforme previsto
              </button>
            )}
          </div>

          {/* Production Sheet Items — Ergonomic Table (Desktop) + Large Counter Cards (Mobile/Tablet) */}
          <div className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
            {/* Desktop & Print Table */}
            <div className="hidden xl:block print:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                    <th className="py-3 px-4">Artigo / Referências</th>
                    <th className="py-3 px-3 text-right">Enc.</th>
                    <th className="py-3 px-3 text-right">Encomendado</th>
                    <th className="py-3 px-3 text-right">Previsto</th>
                    <th className="py-3 px-4 text-center">Produção Efetiva</th>
                    <th className="py-3 px-3 text-right">Diferença</th>
                    <th className="py-3 px-4">Conferência / Registo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5DFD5] text-sm">
                  {filteredSheetItems.map((item) => {
                    const locked = isProductionSheetTerminal(
                      selectedSheet.status
                    );
                    const allowsDec = unitAllowsDecimals(item.unit);
                    const smallStep = allowsDec ? 0.5 : 1;
                    const bigStep = allowsDec ? 5 : 10;

                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-[#FAF8F5]/70 transition-colors align-top"
                      >
                        <td className="py-3.5 px-4">
                          <p className="font-mono tabular-nums text-[11px] text-[#6A5B50]">
                            {item.internalCode} · {item.primaveraRef} ·{' '}
                            {item.category}
                          </p>
                          <p className="font-semibold text-[#231A14] mt-0.5">
                            {item.productName}
                          </p>
                          <p className="text-xs text-[#6A5B50]">
                            Unidade: {item.unit}
                          </p>
                          {!locked ? (
                            <input
                              type="text"
                              maxLength={
                                BLUEPRINT_CONSTRAINTS.production.itemNotesMax
                              }
                              value={item.itemNotes}
                              onChange={(e) =>
                                updateDraftItem(item, {
                                  itemNotes: e.target.value,
                                })
                              }
                              placeholder="Observação do artigo (opcional)..."
                              className="mt-2 w-full min-h-[34px] px-2.5 py-1 rounded-md border border-[#E5DFD5] bg-[#FAF8F5] text-xs text-[#231A14] focus:outline-none focus:border-[#9A4D16] print:hidden"
                            />
                          ) : (
                            item.itemNotes && (
                              <p className="text-xs text-[#6A5B50] mt-1">
                                Nota: {item.itemNotes}
                              </p>
                            )
                          )}
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs text-[#6A5B50]">
                          {item.orderCount}
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono tabular-nums font-medium text-[#231A14]">
                          {formatProductionQty(item.orderedQty)}
                        </td>

                        <td className="py-3.5 px-3 text-right">
                          {locked ? (
                            <span className="font-mono tabular-nums font-medium text-[#231A14]">
                              {formatProductionQty(item.plannedQty)}
                            </span>
                          ) : (
                            <input
                              type="number"
                              min="0"
                              step={allowsDec ? '0.1' : '1'}
                              value={item.plannedQty}
                              onChange={(e) =>
                                updateDraftItem(item, {
                                  plannedQty: normalizeProductionQty(
                                    Number(e.target.value),
                                    item.unit
                                  ),
                                })
                              }
                              aria-label={`Previsto de ${item.productName}`}
                              className="w-24 min-h-[40px] px-2 py-1 text-right rounded-lg border border-[#DCD4C8] bg-white font-mono tabular-nums text-sm font-medium text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                            />
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          {locked ? (
                            <p className="text-center font-mono tabular-nums text-base font-bold text-[#231A14]">
                              {formatProductionQty(item.producedQty)}
                            </p>
                          ) : (
                            <div className="flex flex-col items-center gap-1.5 print:hidden">
                              <div className="inline-flex items-center border border-[#DCD4C8] rounded-lg bg-[#FAF8F5]">
                                <button
                                  type="button"
                                  onClick={() => stepProducedQty(item, -bigStep)}
                                  className="min-h-[40px] px-2 text-xs font-mono font-medium text-[#6A5B50] hover:bg-[#EFE9E0] rounded-l-lg cursor-pointer"
                                  title={`Diminuir ${bigStep}`}
                                >
                                  -{bigStep}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    stepProducedQty(item, -smallStep)
                                  }
                                  aria-label={`Diminuir ${item.productName}`}
                                  className="min-h-[40px] min-w-[36px] flex items-center justify-center border-l border-[#DCD4C8] text-[#231A14] hover:bg-[#EFE9E0] cursor-pointer"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <input
                                  type="number"
                                  min="0"
                                  step={allowsDec ? '0.1' : '1'}
                                  value={
                                    item.isRecorded || item.producedQty > 0
                                      ? item.producedQty
                                      : ''
                                  }
                                  placeholder="0"
                                  onChange={(e) => {
                                    const val =
                                      e.target.value === ''
                                        ? 0
                                        : Number(e.target.value);
                                    updateDraftItem(item, {
                                      producedQty: normalizeProductionQty(
                                        val,
                                        item.unit
                                      ),
                                      isRecorded: e.target.value !== '',
                                    });
                                  }}
                                  aria-label={`Produzido de ${item.productName}`}
                                  className="w-20 min-h-[40px] text-center font-mono tabular-nums text-sm font-bold bg-white border-x border-[#DCD4C8] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    stepProducedQty(item, smallStep)
                                  }
                                  aria-label={`Aumentar ${item.productName}`}
                                  className="min-h-[40px] min-w-[36px] flex items-center justify-center border-r border-[#DCD4C8] text-[#231A14] hover:bg-[#EFE9E0] cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => stepProducedQty(item, bigStep)}
                                  className="min-h-[40px] px-2 text-xs font-mono font-medium text-[#6A5B50] hover:bg-[#EFE9E0] rounded-r-lg cursor-pointer"
                                  title={`Aumentar ${bigStep}`}
                                >
                                  +{bigStep}
                                </button>
                              </div>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleMatchPlanned(item)}
                                  className="px-2.5 py-1 rounded border border-[#E5DFD5] bg-white hover:bg-[#F3EFE9] text-[11px] font-medium text-[#231A14] cursor-pointer"
                                >
                                  Igual ao previsto
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDraftItem(item, {
                                      isRecorded: !item.isRecorded,
                                    })
                                  }
                                  className={`px-2.5 py-1 rounded border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                                    item.isRecorded
                                      ? 'border-[#15803D]/35 bg-[#15803D]/8 text-[#15803D]'
                                      : 'border-[#DCD4C8] bg-white text-[#6A5B50]'
                                  }`}
                                >
                                  <Check className="w-3 h-3" />
                                  {item.isRecorded ? 'Registado' : 'Confirmar'}
                                </button>
                              </div>
                            </div>
                          )}
                        </td>

                        <td
                          className={`py-3.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            !item.isRecorded
                              ? 'text-[#6A5B50]'
                              : item.differenceQty < 0
                                ? 'text-[#B91C1C]'
                                : item.differenceQty > 0
                                  ? 'text-[#B45309]'
                                  : 'text-[#15803D]'
                          }`}
                        >
                          {item.isRecorded
                            ? formatSignedDifference(item.differenceQty)
                            : '—'}
                        </td>

                        <td className="py-3.5 px-4 text-xs">
                          <p
                            className={`font-semibold ${
                              item.variance === 'insuficiente'
                                ? 'text-[#B91C1C]'
                                : item.variance === 'excedente'
                                  ? 'text-[#B45309]'
                                  : item.variance === 'conforme'
                                    ? 'text-[#15803D]'
                                    : 'text-[#6A5B50]'
                            }`}
                          >
                            {VARIANCE_LABELS[item.variance]}
                          </p>
                          {item.recordedBy && (
                            <p className="text-[11px] text-[#6A5B50] mt-0.5">
                              {item.recordedBy} ·{' '}
                              <span className="font-mono">
                                {formatIsoTimeLabel(item.recordedAt)}
                              </span>
                            </p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Tablet & Mobile Ergonomic Counter Cards */}
            <div className="xl:hidden print:hidden divide-y divide-[#E5DFD5]">
              {filteredSheetItems.map((item) => {
                const locked = isProductionSheetTerminal(selectedSheet.status);
                const allowsDec = unitAllowsDecimals(item.unit);
                const smallStep = allowsDec ? 0.5 : 1;
                const bigStep = allowsDec ? 5 : 10;

                return (
                  <div key={item.id} className="p-4 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-mono tabular-nums text-[11px] text-[#6A5B50]">
                          {item.internalCode} · {item.primaveraRef} ·{' '}
                          {item.category}
                        </p>
                        <h4 className="text-base font-semibold text-[#231A14] mt-0.5">
                          {item.productName}
                        </h4>
                        <p className="text-xs text-[#6A5B50]">
                          {item.orderCount} encomendas · Unidade: {item.unit}
                        </p>
                      </div>
                      <div className="text-right">
                        <p
                          className={`text-xs font-semibold ${
                            item.variance === 'insuficiente'
                              ? 'text-[#B91C1C]'
                              : item.variance === 'excedente'
                                ? 'text-[#B45309]'
                                : item.variance === 'conforme'
                                  ? 'text-[#15803D]'
                                  : 'text-[#6A5B50]'
                          }`}
                        >
                          {VARIANCE_LABELS[item.variance]}
                        </p>
                        <p
                          className={`font-mono tabular-nums text-sm font-bold mt-0.5 ${
                            !item.isRecorded
                              ? 'text-[#6A5B50]'
                              : item.differenceQty < 0
                                ? 'text-[#B91C1C]'
                                : item.differenceQty > 0
                                  ? 'text-[#B45309]'
                                  : 'text-[#15803D]'
                          }`}
                        >
                          Dif:{' '}
                          {item.isRecorded
                            ? formatSignedDifference(item.differenceQty)
                            : '—'}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5]">
                        <p className="text-[11px] text-[#6A5B50]">Encomendado</p>
                        <p className="font-mono tabular-nums text-lg font-semibold text-[#231A14]">
                          {formatProductionQty(item.orderedQty)}
                        </p>
                      </div>
                      <div className="p-3 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5]">
                        <p className="text-[11px] text-[#6A5B50]">
                          Previsto Produção
                        </p>
                        {locked ? (
                          <p className="font-mono tabular-nums text-lg font-semibold text-[#231A14]">
                            {formatProductionQty(item.plannedQty)}
                          </p>
                        ) : (
                          <input
                            type="number"
                            min="0"
                            step={allowsDec ? '0.1' : '1'}
                            value={item.plannedQty}
                            onChange={(e) =>
                              updateDraftItem(item, {
                                plannedQty: normalizeProductionQty(
                                  Number(e.target.value),
                                  item.unit
                                ),
                              })
                            }
                            className="mt-1 w-full min-h-[38px] px-2.5 py-1 rounded-md border border-[#DCD4C8] bg-white font-mono tabular-nums text-base font-semibold text-[#231A14]"
                          />
                        )}
                      </div>
                    </div>

                    {locked ? (
                      <div className="p-3 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] flex items-center justify-between">
                        <span className="text-xs font-medium text-[#6A5B50]">
                          Produção Efetiva
                        </span>
                        <span className="font-mono tabular-nums text-xl font-bold text-[#231A14]">
                          {formatProductionQty(item.producedQty)} {item.unit}
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="flex items-center border border-[#DCD4C8] rounded-lg bg-[#FAF8F5]">
                          <button
                            type="button"
                            onClick={() => stepProducedQty(item, -bigStep)}
                            className="min-h-[46px] px-3 text-xs font-mono font-semibold text-[#6A5B50] hover:bg-[#EFE9E0] rounded-l-lg cursor-pointer"
                          >
                            -{bigStep}
                          </button>
                          <button
                            type="button"
                            onClick={() => stepProducedQty(item, -smallStep)}
                            aria-label={`Diminuir ${item.productName}`}
                            className="min-h-[46px] min-w-[44px] flex items-center justify-center border-l border-[#DCD4C8] text-[#231A14] hover:bg-[#EFE9E0] cursor-pointer"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <input
                            type="number"
                            min="0"
                            step={allowsDec ? '0.1' : '1'}
                            value={
                              item.isRecorded || item.producedQty > 0
                                ? item.producedQty
                                : ''
                            }
                            placeholder="0"
                            onChange={(e) => {
                              const val =
                                e.target.value === ''
                                  ? 0
                                  : Number(e.target.value);
                              updateDraftItem(item, {
                                producedQty: normalizeProductionQty(
                                  val,
                                  item.unit
                                ),
                                isRecorded: e.target.value !== '',
                              });
                            }}
                            className="flex-1 min-w-0 min-h-[46px] text-center font-mono tabular-nums text-lg font-bold bg-white border-x border-[#DCD4C8] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => stepProducedQty(item, smallStep)}
                            aria-label={`Aumentar ${item.productName}`}
                            className="min-h-[46px] min-w-[44px] flex items-center justify-center border-r border-[#DCD4C8] text-[#231A14] hover:bg-[#EFE9E0] cursor-pointer"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => stepProducedQty(item, bigStep)}
                            className="min-h-[46px] px-3 text-xs font-mono font-semibold text-[#6A5B50] hover:bg-[#EFE9E0] rounded-r-lg cursor-pointer"
                          >
                            +{bigStep}
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => handleMatchPlanned(item)}
                            className="min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] cursor-pointer"
                          >
                            Igual ao previsto
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateDraftItem(item, {
                                isRecorded: !item.isRecorded,
                              })
                            }
                            className={`min-h-[44px] px-3 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                              item.isRecorded
                                ? 'border-[#15803D]/35 bg-[#15803D]/8 text-[#15803D]'
                                : 'border-[#DCD4C8] bg-white text-[#6A5B50]'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            {item.isRecorded
                              ? 'Registo confirmado'
                              : 'Confirmar registo'}
                          </button>
                        </div>

                        <input
                          type="text"
                          maxLength={
                            BLUEPRINT_CONSTRAINTS.production.itemNotesMax
                          }
                          value={item.itemNotes}
                          onChange={(e) =>
                            updateDraftItem(item, {itemNotes: e.target.value})
                          }
                          placeholder="Observação do artigo (opcional)..."
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-white text-xs text-[#231A14]"
                        />
                      </div>
                    )}

                    {item.recordedBy && (
                      <p className="text-[11px] text-[#6A5B50]">
                        Registado por {item.recordedBy} em{' '}
                        <span className="font-mono">
                          {formatIsoTimeLabel(item.recordedAt)}
                        </span>
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Print-only signature strip */}
          <div className="hidden print:grid grid-cols-2 gap-8 pt-8 text-xs text-[#231A14]">
            <div className="border-t border-[#231A14] pt-2">
              Responsável pela Produção ({selectedSheet.responsibleName})
            </div>
            <div className="border-t border-[#231A14] pt-2">
              Conferência / Encarregado de Turno
            </div>
          </div>

          {/* Save & Finalize Sticky/Footer Controls (hidden on print) */}
          {!isProductionSheetTerminal(selectedSheet.status) ? (
            <div className="bg-white border border-[#E5DFD5] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
              <div className="text-xs text-[#6A5B50] space-y-0.5">
                <p className="font-medium text-[#231A14]">
                  {activeSheetStats.allRecorded
                    ? 'Todos os artigos têm registo de produção efetiva. Pode concluir a folha.'
                    : `Faltam registar ${activeSheetMergedItems.length - activeSheetStats.recordedCount} artigos antes de concluir a folha.`}
                </p>
                {activeSheetStats.shortageCount > 0 ||
                activeSheetStats.surplusCount > 0 ? (
                  <p className="text-[#B45309]">
                    Divergências detetadas: {activeSheetStats.shortageCount}{' '}
                    insuficientes · {activeSheetStats.surplusCount} excedentes
                    (a folha ficará marcada como &quot;Produção com
                    divergência&quot;).
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                <button
                  type="button"
                  disabled={savingCounts}
                  onClick={() => handleSaveSheetCounts(false)}
                  className="min-h-[46px] px-5 py-2.5 rounded-lg border border-[#9A4D16] text-[#9A4D16] hover:bg-[#9A4D16]/8 disabled:opacity-50 text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-4 h-4" />
                  {savingCounts ? 'A guardar...' : 'Guardar Progresso'}
                </button>
                <button
                  type="button"
                  disabled={savingCounts || !activeSheetStats.allRecorded}
                  onClick={() => handleSaveSheetCounts(true)}
                  className="min-h-[46px] px-6 py-2.5 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <ClipboardCheck className="w-4 h-4" />
                  {savingCounts ? 'A concluir...' : 'Concluir Folha de Produção'}
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 flex items-center gap-2.5 text-xs sm:text-sm text-[#6A5B50] print:hidden">
              <CheckCircle2
                className={`w-4 h-4 shrink-0 ${
                  selectedSheet.status === 'concluida'
                    ? 'text-[#15803D]'
                    : 'text-[#B91C1C]'
                }`}
              />
              <span>
                Folha finalizada ({PRODUCTION_STATUS_LABELS[selectedSheet.status]}
                ). Registos bloqueados para preservação de histórico e
                conferência.
              </span>
            </div>
          )}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteSheetId && (
        <div
          className="fixed inset-0 z-50 bg-[#231A14]/45 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar eliminação de folha"
        >
          <div className="bg-white border border-[#E5DFD5] rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-[#231A14]">
              Eliminar folha de produção em aberto?
            </h3>
            <p className="text-sm text-[#6A5B50]">
              Esta ação remove a folha não concluída e os seus registos de
              contagem. As encomendas de origem permanecem intactas.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingSheet}
                onClick={() => setConfirmDeleteSheetId(null)}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm font-medium text-[#231A14] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingSheet}
                onClick={handleConfirmDeleteSheet}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 text-white text-sm font-medium cursor-pointer"
              >
                {deletingSheet ? 'A eliminar...' : 'Eliminar Folha'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
