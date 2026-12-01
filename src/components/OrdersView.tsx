import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Eye,
  History,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {getTodayIsoDate} from '../data/capeVerdeSeed';
import {
  BakerySettingsRecord,
  ClientRecord,
  isOrderEditable,
  isOrderTerminal,
  ORDER_SHIFT_LABELS,
  ORDER_STATUS_LIST,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_TRANSITIONS,
  OrderFormInput,
  OrderItemDraft,
  OrderItemRecord,
  OrderRecord,
  OrderShift,
  OrderStatus,
  PRODUCT_CATEGORIES,
  ProductCategory,
  ProductRecord,
} from '../types/bakery';
import {
  createDefaultBakerySettingsInput,
  evaluateOrderCutoffStatus,
} from '../utils/settings';
import {
  BLUEPRINT_CONSTRAINTS,
  formatCurrencyCVE,
  validateOrderInput,
  ValidationErrors,
} from '../utils/validation';

interface OrdersViewProps {
  orders: OrderRecord[];
  orderItems: OrderItemRecord[];
  clients: ClientRecord[];
  products: ProductRecord[];
  bakerySettings?: BakerySettingsRecord | null;
  loading: boolean;
  onCreateOrder: (
    input: OrderFormInput,
    client: ClientRecord,
    targetStatus: 'rascunho' | 'confirmada'
  ) => Promise<void>;
  onUpdateDraftOrder: (
    orderId: string,
    currentStatus: OrderStatus,
    input: OrderFormInput,
    client: ClientRecord,
    existingItems: OrderItemRecord[],
    targetStatus: 'rascunho' | 'confirmada'
  ) => Promise<void>;
  onTransitionStatus: (
    orderId: string,
    fromStatus: OrderStatus,
    toStatus: OrderStatus,
    divergenceNote?: string
  ) => Promise<void>;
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

function getStatusToneClass(status: OrderStatus): string {
  switch (status) {
    case 'entregue':
      return 'text-[#15803D]';
    case 'entregue_com_divergencia':
    case 'cancelada':
      return 'text-[#B91C1C]';
    case 'rascunho':
    case 'pendente':
      return 'text-[#B45309]';
    case 'confirmada':
    case 'em_preparacao':
    case 'pronta_expedicao':
    case 'em_distribuicao':
    default:
      return 'text-[#231A14]';
  }
}

export function OrdersView({
  orders,
  orderItems,
  clients,
  products,
  bakerySettings,
  loading,
  onCreateOrder,
  onUpdateDraftOrder,
  onTransitionStatus,
}: OrdersViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | OrderStatus>('todos');
  const [clientFilter, setClientFilter] = useState<string>('todos');
  const [shiftFilter, setShiftFilter] = useState<'todos' | OrderShift>('todos');
  const [dateFilter, setDateFilter] = useState<string>('');

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<OrderRecord | null>(null);
  const [inspectingOrder, setInspectingOrder] = useState<OrderRecord | null>(
    null
  );

  // Form states
  const [formState, setFormState] = useState<OrderFormInput>({
    code: '',
    clientId: '',
    orderDate: getTodayIsoDate(),
    shift: 'manha',
    notes: '',
    items: [],
  });
  const [clientSearch, setClientSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState<
    'todas' | ProductCategory
  >('todas');
  const [allowDuplicateShift, setAllowDuplicateShift] = useState(false);
  const [formErrors, setFormErrors] = useState<ValidationErrors<OrderFormInput>>(
    {}
  );
  const [submitting, setSubmitting] = useState(false);

  // Transition states inside Inspect Modal
  const [pendingTransition, setPendingTransition] =
    useState<OrderStatus | null>(null);
  const [transitionNote, setTransitionNote] = useState('');
  const [transitioning, setTransitioning] = useState(false);

  const itemsByOrderId = useMemo(() => {
    const map = new Map<string, OrderItemRecord[]>();
    for (const item of orderItems) {
      const list = map.get(item.orderId) ?? [];
      list.push(item);
      map.set(item.orderId, list);
    }
    return map;
  }, [orderItems]);

  const productLookup = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const activeClients = useMemo(
    () => clients.filter((c) => c.status === 'ativo'),
    [clients]
  );

  const activeProducts = useMemo(
    () => products.filter((p) => p.status === 'ativo'),
    [products]
  );

  const getOrderTotal = (order: OrderRecord): number => {
    const lines = itemsByOrderId.get(order.id) ?? [];
    if (lines.length > 0) {
      const computed = lines.reduce((sum, it) => {
        if (it.subtotal > 0) return sum + it.subtotal;
        const unitPrice =
          it.unitPrice > 0
            ? it.unitPrice
            : (productLookup.get(it.productId)?.unitPrice ?? 0);
        return sum + it.orderedQty * unitPrice;
      }, 0);
      if (computed > 0) return Math.round(computed * 100) / 100;
    }
    return order.totalAmount;
  };

  const getOrderItemCount = (order: OrderRecord): number => {
    const lines = itemsByOrderId.get(order.id) ?? [];
    return lines.length > 0 ? lines.length : order.itemCount;
  };

  const filteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return orders.filter((order) => {
      if (statusFilter !== 'todos' && order.status !== statusFilter) return false;
      if (clientFilter !== 'todos' && order.clientId !== clientFilter)
        return false;
      if (shiftFilter !== 'todos' && order.shift !== shiftFilter) return false;
      if (dateFilter && order.orderDate !== dateFilter) return false;
      if (!q) return true;
      return (
        order.code.toLowerCase().includes(q) ||
        order.clientName.toLowerCase().includes(q) ||
        order.clientCode.toLowerCase().includes(q) ||
        order.route.toLowerCase().includes(q) ||
        order.notes.toLowerCase().includes(q)
      );
    });
  }, [orders, searchTerm, statusFilter, clientFilter, shiftFilter, dateFilter]);

  // Client history summary when a specific client filter is active
  const selectedFilterClient = useMemo(
    () =>
      clientFilter !== 'todos'
        ? clients.find((c) => c.id === clientFilter) ?? null
        : null,
    [clientFilter, clients]
  );

  const clientHistoryTotal = useMemo(() => {
    if (!selectedFilterClient) return 0;
    return filteredOrders.reduce((acc, ord) => acc + getOrderTotal(ord), 0);
  }, [selectedFilterClient, filteredOrders, itemsByOrderId]);

  const filteredActiveClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return activeClients;
    return activeClients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.zone.toLowerCase().includes(q) ||
        c.route.toLowerCase().includes(q)
    );
  }, [activeClients, clientSearch]);

  const filteredCatalogProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (
        productCategoryFilter !== 'todas' &&
        p.category !== productCategoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.primaveraRef.toLowerCase().includes(q) ||
        p.internalCode.toLowerCase().includes(q)
      );
    });
  }, [activeProducts, productSearch, productCategoryFilter]);

  const duplicateOrderConflict = useMemo(() => {
    if (!formState.clientId || !formState.orderDate) return null;
    return (
      orders.find(
        (o) =>
          o.id !== editingOrder?.id &&
          o.clientId === formState.clientId &&
          o.orderDate === formState.orderDate &&
          o.shift === formState.shift &&
          o.status !== 'cancelada'
      ) ?? null
    );
  }, [
    orders,
    editingOrder,
    formState.clientId,
    formState.orderDate,
    formState.shift,
  ]);

  const suggestNextOrderCode = (): string => {
    const year = new Date().getFullYear();
    const prefix = `ENC-${year}-`;
    let maxNum = 0;
    for (const o of orders) {
      if (o.code.startsWith(prefix)) {
        const suffix = Number.parseInt(o.code.slice(prefix.length), 10);
        if (Number.isFinite(suffix) && suffix > maxNum) {
          maxNum = suffix;
        }
      }
    }
    return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
  };

  const startCreate = () => {
    setEditingOrder(null);
    setFormState({
      code: suggestNextOrderCode(),
      clientId: '',
      orderDate: getTodayIsoDate(),
      shift: bakerySettings?.defaultShift ?? 'manha',
      notes: '',
      items: [],
    });
    setClientSearch('');
    setProductSearch('');
    setProductCategoryFilter('todas');
    setAllowDuplicateShift(false);
    setFormErrors({});
    setFormModalOpen(true);
  };

  const startEdit = (order: OrderRecord) => {
    if (!isOrderEditable(order.status)) return;
    setInspectingOrder(null);
    setEditingOrder(order);
    const currentLines = itemsByOrderId.get(order.id) ?? [];
    const draftLines: OrderItemDraft[] = currentLines.map((it) => {
      const catProd = productLookup.get(it.productId);
      return {
        existingItemId: it.id,
        productId: it.productId,
        internalCode: it.internalCode || catProd?.internalCode || '',
        primaveraRef: it.primaveraRef || catProd?.primaveraRef || '',
        productName: it.productName,
        category: it.category,
        unit: it.unit,
        unitPrice: it.unitPrice > 0 ? it.unitPrice : (catProd?.unitPrice ?? 0),
        orderedQty: it.orderedQty,
      };
    });
    setFormState({
      code: order.code,
      clientId: order.clientId,
      orderDate: order.orderDate,
      shift: order.shift,
      notes: order.notes,
      items: draftLines,
    });
    setClientSearch('');
    setProductSearch('');
    setProductCategoryFilter('todas');
    setAllowDuplicateShift(true);
    setFormErrors({});
    setFormModalOpen(true);
  };

  const handleCloseForm = () => {
    setFormModalOpen(false);
    setEditingOrder(null);
    setFormErrors({});
  };

  const handleAddProductToOrder = (product: ProductRecord) => {
    if (product.status !== 'ativo') return;
    setFormState((prev) => {
      const existingIdx = prev.items.findIndex(
        (it) => it.productId === product.id
      );
      if (existingIdx >= 0) {
        const updated = [...prev.items];
        updated[existingIdx] = {
          ...updated[existingIdx],
          orderedQty: Math.round((updated[existingIdx].orderedQty + 1) * 100) / 100,
        };
        return {...prev, items: updated};
      }
      const nextItem: OrderItemDraft = {
        productId: product.id,
        internalCode: product.internalCode,
        primaveraRef: product.primaveraRef,
        productName: product.name,
        category: product.category,
        unit: product.unit,
        unitPrice: product.unitPrice,
        orderedQty: 1,
      };
      return {...prev, items: [...prev.items, nextItem]};
    });
    setFormErrors((prev) => ({...prev, items: undefined}));
  };

  const handleUpdateLineQty = (productId: string, nextQty: number) => {
    const safeQty = Number.isFinite(nextQty) ? Math.max(0, nextQty) : 0;
    setFormState((prev) => ({
      ...prev,
      items: prev.items.map((it) =>
        it.productId === productId ? {...it, orderedQty: safeQty} : it
      ),
    }));
  };

  const handleRemoveLine = (productId: string) => {
    setFormState((prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.productId !== productId),
    }));
  };

  const handleSaveOrder = async (targetStatus: 'rascunho' | 'confirmada') => {
    const errors = validateOrderInput(
      formState,
      clients,
      products,
      orders.map((o) => ({id: o.id, code: o.code})),
      editingOrder?.id
    );
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    if (duplicateOrderConflict && !allowDuplicateShift) {
      setFormErrors({
        clientId: `Já existe a encomenda ${duplicateOrderConflict.code} para este cliente na mesma data e turno. Marque a confirmação abaixo ou abra a encomenda existente.`,
      });
      return;
    }

    if (
      targetStatus === 'confirmada' &&
      cutoffEvaluation.isPastCutoff &&
      cutoffEvaluation.mode === 'bloqueio'
    ) {
      setFormErrors({
        orderDate: cutoffEvaluation.message,
      });
      return;
    }

    const client = clients.find((c) => c.id === formState.clientId);
    if (!client) return;

    setSubmitting(true);
    try {
      if (editingOrder) {
        await onUpdateDraftOrder(
          editingOrder.id,
          editingOrder.status,
          formState,
          client,
          itemsByOrderId.get(editingOrder.id) ?? [],
          targetStatus
        );
      } else {
        await onCreateOrder(formState, client, targetStatus);
      }
      handleCloseForm();
    } finally {
      setSubmitting(false);
    }
  };

  const handleExecuteTransition = async (
    order: OrderRecord,
    toStatus: OrderStatus
  ) => {
    if (toStatus === 'entregue_com_divergencia' && pendingTransition !== toStatus) {
      setPendingTransition(toStatus);
      setTransitionNote('');
      return;
    }
    if (toStatus === 'cancelada' && pendingTransition !== toStatus) {
      setPendingTransition(toStatus);
      setTransitionNote('');
      return;
    }

    setTransitioning(true);
    try {
      await onTransitionStatus(order.id, order.status, toStatus, transitionNote);
      setPendingTransition(null);
      setTransitionNote('');
      setInspectingOrder(null);
    } finally {
      setTransitioning(false);
    }
  };

  const cutoffSchedule = bakerySettings ?? createDefaultBakerySettingsInput();
  const cutoffEvaluation = evaluateOrderCutoffStatus(
    formState.orderDate,
    formState.shift,
    cutoffSchedule
  );

  const formSelectedClient = clients.find((c) => c.id === formState.clientId);
  const formTotalAmount =
    Math.round(
      formState.items.reduce(
        (sum, it) => sum + it.orderedQty * it.unitPrice,
        0
      ) * 100
    ) / 100;

  const draftCount = orders.filter((o) => isOrderEditable(o.status)).length;
  const activeFlowCount = orders.filter((o) =>
    [
      'confirmada',
      'em_preparacao',
      'pronta_expedicao',
      'em_distribuicao',
    ].includes(o.status)
  ).length;
  const completedCount = orders.filter(
    (o) => o.status === 'entregue' || o.status === 'entregue_com_divergencia'
  ).length;

  const inspectedOrderCurrent = inspectingOrder
    ? orders.find((o) => o.id === inspectingOrder.id) ?? inspectingOrder
    : null;
  const inspectedItems = inspectedOrderCurrent
    ? itemsByOrderId.get(inspectedOrderCurrent.id) ?? []
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#231A14] tracking-tight">
            Encomendas
          </h1>
          <p className="text-sm text-[#6A5B50] mt-1">
            <span className="font-mono tabular-nums font-medium text-[#231A14]">
              {draftCount}
            </span>{' '}
            rascunhos ·{' '}
            <span className="font-mono tabular-nums font-medium text-[#231A14]">
              {activeFlowCount}
            </span>{' '}
            em curso ·{' '}
            <span className="font-mono tabular-nums font-medium text-[#231A14]">
              {completedCount}
            </span>{' '}
            entregues
          </p>
        </div>

        <button
          type="button"
          onClick={startCreate}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Nova Encomenda
        </button>
      </div>

      {/* Filters & Client History Bar */}
      <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-4 relative">
          <Search className="w-4 h-4 text-[#6A5B50] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Pesquisar por código, cliente, rota..."
            aria-label="Pesquisar encomendas"
            className="w-full min-h-[42px] pl-10 pr-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] placeholder:text-[#6A5B50]/75 focus:outline-none focus:border-[#9A4D16]"
          />
        </div>

        <div className="md:col-span-3">
          <select
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            aria-label="Histórico por cliente"
            className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
          >
            <option value="todos">Todos os clientes (histórico)</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} · {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(
                e.target.value === 'todos'
                  ? 'todos'
                  : (e.target.value as OrderStatus)
              )
            }
            aria-label="Filtrar por estado"
            className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
          >
            <option value="todos">Todos os estados</option>
            {ORDER_STATUS_LIST.map((st) => (
              <option key={st} value={st}>
                {ORDER_STATUS_LABELS[st]}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3 flex items-center gap-2">
          <select
            value={shiftFilter}
            onChange={(e) =>
              setShiftFilter(
                e.target.value === 'todos'
                  ? 'todos'
                  : (e.target.value as OrderShift)
              )
            }
            aria-label="Filtrar por turno"
            className="flex-1 min-h-[42px] px-2.5 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
          >
            <option value="todos">Turno</option>
            <option value="manha">Manhã</option>
            <option value="tarde">Tarde</option>
          </select>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filtrar por data"
            className="flex-1 min-h-[42px] px-2.5 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] font-mono text-xs text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
          />
          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter('')}
              aria-label="Limpar data"
              className="min-h-[42px] px-2.5 rounded-lg border border-[#DCD4C8] text-[#6A5B50] hover:text-[#231A14] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Selected Client History Strip */}
      {selectedFilterClient && (
        <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <History className="w-5 h-5 text-[#9A4D16] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#231A14]">
                Histórico de Encomendas · {selectedFilterClient.code} —{' '}
                {selectedFilterClient.name}
              </p>
              <p className="text-xs text-[#6A5B50] mt-0.5">
                <span className="font-mono tabular-nums font-medium text-[#231A14]">
                  {filteredOrders.length}
                </span>{' '}
                encomendas encontradas · Valor acumulado:{' '}
                <span className="font-mono tabular-nums font-medium text-[#231A14]">
                  {formatCurrencyCVE(clientHistoryTotal)}
                </span>{' '}
                · Rota: {selectedFilterClient.route}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setClientFilter('todos')}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] cursor-pointer whitespace-nowrap"
          >
            Mostrar todos os clientes
          </button>
        </div>
      )}

      {/* Orders Table / Cards */}
      <div className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
        {loading ? (
          <div className="divide-y divide-[#E5DFD5]">
            {Array.from({length: 5}).map((_, i) => (
              <div key={i} className="h-14 px-4 py-3 animate-pulse bg-white" />
            ))}
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="p-10 text-center">
            <ClipboardList className="w-10 h-10 text-[#6A5B50]/60 mx-auto mb-3" />
            <p className="text-sm font-medium text-[#231A14]">
              Nenhuma encomenda encontrada com os filtros selecionados
            </p>
            <p className="text-xs text-[#6A5B50] mt-1 mb-5">
              Limpe os filtros ou registe uma nova encomenda associada a um
              cliente ativo.
            </p>
            <button
              type="button"
              onClick={startCreate}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Criar Nova Encomenda
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                    <th className="py-3 px-4">Código</th>
                    <th className="py-3 px-4">Data / Turno</th>
                    <th className="py-3 px-4">Cliente</th>
                    <th className="py-3 px-4">Rota</th>
                    <th className="py-3 px-4 text-right">Artigos</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5DFD5] text-sm">
                  {filteredOrders.map((order) => {
                    const total = getOrderTotal(order);
                    const count = getOrderItemCount(order);
                    const editable = isOrderEditable(order.status);
                    return (
                      <tr
                        key={order.id}
                        className="hover:bg-[#FAF8F5] transition-colors"
                      >
                        <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-[#231A14] whitespace-nowrap">
                          {order.code}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#231A14] whitespace-nowrap">
                          <span className="font-mono tabular-nums">
                            {order.orderDate}
                          </span>
                          <span className="text-[#6A5B50]">
                            {' '}
                            · {ORDER_SHIFT_LABELS[order.shift]}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-[#231A14]">
                            {order.clientName}
                          </p>
                          {order.notes && (
                            <p className="text-xs text-[#6A5B50] truncate max-w-xs">
                              {order.notes}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#6A5B50] whitespace-nowrap">
                          {order.route}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#231A14]">
                          {count}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#231A14] whitespace-nowrap">
                          {formatCurrencyCVE(total)}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                          <span className={getStatusToneClass(order.status)}>
                            {ORDER_STATUS_LABELS[order.status]}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setPendingTransition(null);
                                setTransitionNote('');
                                setInspectingOrder(order);
                              }}
                              className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#E5DFD5] hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#6A5B50]" />
                              Consultar
                            </button>
                            {editable && (
                              <button
                                type="button"
                                onClick={() => startEdit(order)}
                                className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-[#E5DFD5] hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5 text-[#6A5B50]" />
                                Editar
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
              {filteredOrders.map((order) => {
                const total = getOrderTotal(order);
                const count = getOrderItemCount(order);
                const editable = isOrderEditable(order.status);
                return (
                  <div key={order.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono tabular-nums text-xs text-[#6A5B50]">
                          {order.code} · {order.orderDate} ·{' '}
                          {ORDER_SHIFT_LABELS[order.shift]}
                        </p>
                        <h3 className="text-base font-semibold text-[#231A14] mt-0.5">
                          {order.clientName}
                        </h3>
                      </div>
                      <p className="font-mono tabular-nums text-sm font-semibold text-[#231A14] whitespace-nowrap">
                        {formatCurrencyCVE(total)}
                      </p>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#6A5B50]">
                        {order.route} · {count} artigos
                      </span>
                      <span
                        className={`font-semibold ${getStatusToneClass(order.status)}`}
                      >
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                    </div>

                    <div
                      className={`grid gap-2 pt-1 ${editable ? 'grid-cols-2' : 'grid-cols-1'}`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setPendingTransition(null);
                          setTransitionNote('');
                          setInspectingOrder(order);
                        }}
                        className="min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-xs font-medium text-[#231A14] flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Consultar
                      </button>
                      {editable && (
                        <button
                          type="button"
                          onClick={() => startEdit(order)}
                          className="min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-xs font-medium text-[#231A14] flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Editar Rascunho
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

      {/* Inspect Order Detail Modal */}
      {inspectedOrderCurrent && (
        <div
          className="fixed inset-0 z-50 bg-[#231A14]/45 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Detalhe da Encomenda"
        >
          <div className="bg-white border border-[#E5DFD5] rounded-xl max-w-3xl w-full my-8 overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5DFD5] flex items-center justify-between gap-4">
              <div>
                <p className="font-mono tabular-nums text-xs text-[#6A5B50]">
                  {inspectedOrderCurrent.code} · {inspectedOrderCurrent.orderDate}{' '}
                  · {ORDER_SHIFT_LABELS[inspectedOrderCurrent.shift]} ·{' '}
                  <span
                    className={`font-semibold ${getStatusToneClass(inspectedOrderCurrent.status)}`}
                  >
                    {ORDER_STATUS_LABELS[inspectedOrderCurrent.status]}
                  </span>
                </p>
                <h2 className="text-lg font-semibold text-[#231A14] mt-0.5">
                  {inspectedOrderCurrent.clientName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectingOrder(null)}
                aria-label="Fechar detalhe"
                className="p-2 rounded-lg text-[#6A5B50] hover:text-[#231A14] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6 text-sm max-h-[75vh] overflow-y-auto">
              {/* Metadata Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-[#E5DFD5]">
                <div>
                  <p className="text-xs text-[#6A5B50]">Rota</p>
                  <p className="font-medium text-[#231A14] mt-0.5">
                    {inspectedOrderCurrent.route}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6A5B50]">Criada em</p>
                  <p className="font-mono tabular-nums text-xs text-[#231A14] mt-1">
                    {formatFirestoreTimestamp(inspectedOrderCurrent.createdAt)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6A5B50]">Última atualização</p>
                  <p className="font-mono tabular-nums text-xs text-[#231A14] mt-1">
                    {formatFirestoreTimestamp(inspectedOrderCurrent.updatedAt)}
                  </p>
                </div>
                <div className="flex items-end justify-start sm:justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setClientFilter(inspectedOrderCurrent.clientId);
                      setInspectingOrder(null);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A4D16] hover:text-[#7C3D11] cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    Histórico deste cliente
                  </button>
                </div>
              </div>

              {/* Product Lines Snapshot Table */}
              <div>
                <h3 className="text-xs font-semibold text-[#6A5B50] mb-2">
                  Artigos da Encomenda (cópia histórica do catálogo)
                </h3>
                <div className="border border-[#E5DFD5] rounded-lg overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                        <th className="py-2.5 px-3">Ref. Primavera</th>
                        <th className="py-2.5 px-3">Produto</th>
                        <th className="py-2.5 px-3">Unidade</th>
                        <th className="py-2.5 px-3 text-right">Preço Unit.</th>
                        <th className="py-2.5 px-3 text-right">Qtd.</th>
                        <th className="py-2.5 px-3 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5DFD5] text-xs sm:text-sm">
                      {inspectedItems.map((it) => {
                        const catProd = productLookup.get(it.productId);
                        const ref =
                          it.primaveraRef || catProd?.primaveraRef || '—';
                        const unitPrice =
                          it.unitPrice > 0
                            ? it.unitPrice
                            : (catProd?.unitPrice ?? 0);
                        const subtotal =
                          it.subtotal > 0
                            ? it.subtotal
                            : Math.round(it.orderedQty * unitPrice * 100) / 100;
                        return (
                          <tr key={it.id}>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-xs text-[#6A5B50] whitespace-nowrap">
                              {ref}
                            </td>
                            <td className="py-2.5 px-3 font-medium text-[#231A14]">
                              {it.productName}
                            </td>
                            <td className="py-2.5 px-3 text-[#6A5B50] whitespace-nowrap">
                              {it.unit}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#6A5B50] whitespace-nowrap">
                              {formatCurrencyCVE(unitPrice)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-[#231A14]">
                              {it.orderedQty}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-[#231A14] whitespace-nowrap">
                              {formatCurrencyCVE(subtotal)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-[#E5DFD5] bg-[#FAF8F5]">
                        <td
                          colSpan={5}
                          className="py-3 px-3 text-right text-xs font-semibold text-[#6A5B50]"
                        >
                          Total da Encomenda
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-base font-bold text-[#231A14] whitespace-nowrap">
                          {formatCurrencyCVE(
                            getOrderTotal(inspectedOrderCurrent)
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Notes & Divergence */}
              {inspectedOrderCurrent.notes && (
                <div>
                  <p className="text-xs font-semibold text-[#6A5B50]">
                    Observações
                  </p>
                  <p className="text-sm text-[#231A14] mt-1">
                    {inspectedOrderCurrent.notes}
                  </p>
                </div>
              )}

              {(inspectedOrderCurrent.hasDivergence ||
                inspectedOrderCurrent.divergenceNote) && (
                <div className="p-3.5 rounded-lg bg-[#B91C1C]/8 border border-[#B91C1C]/25 flex items-start gap-2.5 text-sm text-[#B91C1C]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-xs">
                      Registo de Divergência / Cancelamento
                    </p>
                    <p className="mt-0.5">
                      {inspectedOrderCurrent.divergenceNote ||
                        'Divergência registada.'}
                    </p>
                  </div>
                </div>
              )}

              {/* Operational Status Transitions */}
              {!isOrderTerminal(inspectedOrderCurrent.status) ? (
                <div className="pt-4 border-t border-[#E5DFD5] space-y-3">
                  <p className="text-xs font-semibold text-[#6A5B50]">
                    Avançar Estado Operacional
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {ORDER_STATUS_TRANSITIONS[
                      inspectedOrderCurrent.status
                    ].map((nextSt) => {
                      const isDanger =
                        nextSt === 'cancelada' ||
                        nextSt === 'entregue_com_divergencia';
                      return (
                        <button
                          key={nextSt}
                          type="button"
                          disabled={transitioning}
                          onClick={() =>
                            handleExecuteTransition(
                              inspectedOrderCurrent,
                              nextSt
                            )
                          }
                          className={`min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                            isDanger
                              ? 'border border-[#B91C1C]/35 text-[#B91C1C] hover:bg-[#B91C1C]/8'
                              : 'bg-[#9A4D16] hover:bg-[#7C3D11] text-white'
                          }`}
                        >
                          {ORDER_STATUS_LABELS[nextSt]}
                        </button>
                      );
                    })}
                  </div>

                  {pendingTransition && (
                    <div className="p-4 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] space-y-3">
                      <label className="block text-xs font-medium text-[#231A14]">
                        {pendingTransition === 'entregue_com_divergencia'
                          ? 'Descreva a divergência verificada na entrega *'
                          : 'Motivo do cancelamento (opcional)'}
                      </label>
                      <input
                        type="text"
                        maxLength={
                          BLUEPRINT_CONSTRAINTS.order.divergenceNoteMax
                        }
                        value={transitionNote}
                        onChange={(e) => setTransitionNote(e.target.value)}
                        placeholder={
                          pendingTransition === 'entregue_com_divergencia'
                            ? 'Ex.: Faltaram 10 carcaças na entrega...'
                            : 'Ex.: Pedido cancelado pelo cliente...'
                        }
                        className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm focus:outline-none focus:border-[#9A4D16]"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPendingTransition(null);
                            setTransitionNote('');
                          }}
                          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-white text-xs font-medium text-[#231A14] cursor-pointer"
                        >
                          Voltar
                        </button>
                        <button
                          type="button"
                          disabled={
                            transitioning ||
                            (pendingTransition === 'entregue_com_divergencia' &&
                              transitionNote.trim().length < 3)
                          }
                          onClick={() =>
                            handleExecuteTransition(
                              inspectedOrderCurrent,
                              pendingTransition
                            )
                          }
                          className="min-h-[38px] px-4 py-1.5 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
                        >
                          {transitioning
                            ? 'A atualizar...'
                            : `Confirmar ${ORDER_STATUS_LABELS[pendingTransition]}`}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="pt-4 border-t border-[#E5DFD5] flex items-center gap-2 text-xs text-[#6A5B50]">
                  <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                  <span>
                    Encomenda em estado final ({ORDER_STATUS_LABELS[inspectedOrderCurrent.status]}).
                    Histórico bloqueado contra alterações.
                  </span>
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-[#FAF8F5] border-t border-[#E5DFD5] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setInspectingOrder(null)}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm font-medium text-[#231A14] cursor-pointer"
              >
                Fechar
              </button>
              {isOrderEditable(inspectedOrderCurrent.status) && (
                <button
                  type="button"
                  onClick={() => startEdit(inspectedOrderCurrent)}
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium cursor-pointer"
                >
                  Editar Rascunho
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Order Modal */}
      {formModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#231A14]/45 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={
            editingOrder ? 'Editar Rascunho de Encomenda' : 'Nova Encomenda'
          }
        >
          <div className="bg-white border border-[#E5DFD5] rounded-xl max-w-5xl w-full my-4 overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5DFD5] flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold text-[#231A14]">
                  {editingOrder
                    ? `Editar Rascunho · ${editingOrder.code}`
                    : 'Nova Encomenda'}
                </h2>
                <p className="text-xs text-[#6A5B50] mt-0.5">
                  Selecione um cliente ativo, adicione produtos do catálogo e
                  guarde como rascunho ou confirme.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseForm}
                aria-label="Fechar formulário"
                className="p-2 rounded-lg text-[#6A5B50] hover:text-[#231A14] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-6 max-h-[76vh] overflow-y-auto">
              {/* Section 1: Client & Schedule */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pb-5 border-b border-[#E5DFD5]">
                <div className="lg:col-span-6 space-y-3">
                  <label className="block text-xs font-semibold text-[#231A14]">
                    1. Cliente *
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#6A5B50] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      placeholder="Pesquisar cliente ativo por nome, código ou zona..."
                      className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm focus:outline-none focus:border-[#9A4D16]"
                    />
                  </div>
                  <select
                    value={formState.clientId}
                    onChange={(e) => {
                      setFormState({...formState, clientId: e.target.value});
                      setAllowDuplicateShift(false);
                      setFormErrors((prev) => ({...prev, clientId: undefined}));
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                  >
                    <option value="">
                      Selecionar cliente ({filteredActiveClients.length} ativos)...
                    </option>
                    {filteredActiveClients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} · {c.name} ({c.zone})
                      </option>
                    ))}
                  </select>

                  {formSelectedClient && (
                    <p className="text-xs text-[#6A5B50]">
                      Zona:{' '}
                      <span className="font-medium text-[#231A14]">
                        {formSelectedClient.zone}
                      </span>{' '}
                      · Rota:{' '}
                      <span className="font-medium text-[#231A14]">
                        {formSelectedClient.route}
                      </span>
                    </p>
                  )}

                  {formErrors.clientId && (
                    <p className="text-xs text-[#B91C1C]">
                      {formErrors.clientId}
                    </p>
                  )}

                  {duplicateOrderConflict && (
                    <div className="p-3 rounded-lg bg-[#B45309]/10 border border-[#B45309]/30 text-xs text-[#231A14] space-y-2">
                      <p className="font-medium text-[#B45309]">
                        Atenção: já existe a encomenda{' '}
                        <span className="font-mono">
                          {duplicateOrderConflict.code}
                        </span>{' '}
                        para este cliente nesta data e turno.
                      </p>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={allowDuplicateShift}
                            onChange={(e) =>
                              setAllowDuplicateShift(e.target.checked)
                            }
                            className="rounded border-[#DCD4C8]"
                          />
                          <span>Criar encomenda adicional mesmo assim</span>
                        </label>
                      </div>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-6 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#231A14] mb-1">
                        Código *
                      </label>
                      <input
                        type="text"
                        maxLength={BLUEPRINT_CONSTRAINTS.order.codeMax}
                        value={formState.code}
                        disabled={Boolean(editingOrder)}
                        onChange={(e) =>
                          setFormState({
                            ...formState,
                            code: e.target.value.toUpperCase(),
                          })
                        }
                        className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] font-mono text-sm disabled:bg-[#FAF8F5] focus:outline-none focus:border-[#9A4D16]"
                      />
                      {formErrors.code && (
                        <p className="mt-1 text-xs text-[#B91C1C]">
                          {formErrors.code}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#231A14] mb-1">
                        Data *
                      </label>
                      <input
                        type="date"
                        value={formState.orderDate}
                        onChange={(e) => {
                          setFormState({...formState, orderDate: e.target.value});
                          setAllowDuplicateShift(false);
                        }}
                        className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] font-mono text-sm focus:outline-none focus:border-[#9A4D16]"
                      />
                      {formErrors.orderDate && (
                        <p className="mt-1 text-xs text-[#B91C1C]">
                          {formErrors.orderDate}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#231A14] mb-1">
                        Turno *
                      </label>
                      <div className="flex items-center bg-[#F3EFE9] p-1 rounded-lg min-h-[42px]">
                        {(['manha', 'tarde'] as const).map((sh) => (
                          <button
                            key={sh}
                            type="button"
                            onClick={() => {
                              setFormState({...formState, shift: sh});
                              setAllowDuplicateShift(false);
                            }}
                            className={`flex-1 min-h-[34px] text-xs font-medium rounded-md transition-colors cursor-pointer ${
                              formState.shift === sh
                                ? 'bg-white text-[#231A14] shadow-xs'
                                : 'text-[#6A5B50] hover:text-[#231A14]'
                            }`}
                          >
                            {ORDER_SHIFT_LABELS[sh]}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#231A14] mb-1">
                      Observações da Encomenda
                    </label>
                    <input
                      type="text"
                      maxLength={BLUEPRINT_CONSTRAINTS.order.notesMax}
                      value={formState.notes}
                      onChange={(e) =>
                        setFormState({...formState, notes: e.target.value})
                      }
                      placeholder="Ex.: Entregar antes das 07:00, reforço de fim de semana..."
                      className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm focus:outline-none focus:border-[#9A4D16]"
                    />
                  </div>

                  {cutoffEvaluation.isPastCutoff && (
                    <div
                      className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                        cutoffEvaluation.mode === 'bloqueio'
                          ? 'bg-[#B91C1C]/8 border-[#B91C1C]/30 text-[#B91C1C]'
                          : 'bg-[#B45309]/10 border-[#B45309]/30 text-[#231A14]'
                      }`}
                    >
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          cutoffEvaluation.mode === 'bloqueio'
                            ? 'text-[#B91C1C]'
                            : 'text-[#B45309]'
                        }`}
                      />
                      <span>{cutoffEvaluation.message}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Section 2: Two-column Product Picker & Selected Lines */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Catalog Picker */}
                <div className="lg:col-span-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-[#231A14]">
                      2. Catálogo de Produtos Ativos
                    </h3>
                    <span className="text-[11px] text-[#6A5B50]">
                      Clique para adicionar
                    </span>
                  </div>

                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-[#6A5B50] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        placeholder="Ref. Primavera ou nome..."
                        className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-sm focus:outline-none focus:border-[#9A4D16]"
                      />
                    </div>
                    <select
                      value={productCategoryFilter}
                      onChange={(e) =>
                        setProductCategoryFilter(
                          e.target.value === 'todas'
                            ? 'todas'
                            : (e.target.value as ProductCategory)
                        )
                      }
                      aria-label="Filtrar catálogo por categoria"
                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-xs focus:outline-none focus:border-[#9A4D16]"
                    >
                      <option value="todas">Todas</option>
                      {PRODUCT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="border border-[#E5DFD5] rounded-lg divide-y divide-[#E5DFD5] max-h-[300px] overflow-y-auto">
                    {filteredCatalogProducts.length === 0 ? (
                      <p className="p-4 text-xs text-[#6A5B50] text-center">
                        Nenhum produto ativo encontrado.
                      </p>
                    ) : (
                      filteredCatalogProducts.map((product) => (
                        <div
                          key={product.id}
                          className="p-3 flex items-center justify-between gap-3 hover:bg-[#FAF8F5]"
                        >
                          <div className="min-w-0">
                            <p className="font-mono tabular-nums text-[11px] text-[#6A5B50]">
                              {product.primaveraRef} · {product.unit}
                            </p>
                            <p className="text-sm font-medium text-[#231A14] truncate">
                              {product.name}
                            </p>
                            <p className="font-mono tabular-nums text-xs text-[#6A5B50]">
                              {formatCurrencyCVE(product.unitPrice)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAddProductToOrder(product)}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5 text-[#9A4D16]" />
                            Adicionar
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Selected Items Summary */}
                <div className="lg:col-span-7 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-[#231A14]">
                      3. Resumo dos Artigos Selecionados
                    </h3>
                    <span className="font-mono tabular-nums text-xs text-[#6A5B50]">
                      {formState.items.length} linhas
                    </span>
                  </div>

                  {formErrors.items && (
                    <p className="text-xs text-[#B91C1C] font-medium">
                      {formErrors.items}
                    </p>
                  )}

                  {formState.items.length === 0 ? (
                    <div className="border border-dashed border-[#DCD4C8] rounded-lg p-8 text-center">
                      <p className="text-sm text-[#6A5B50]">
                        Ainda não adicionou produtos a esta encomenda.
                      </p>
                      <p className="text-xs text-[#6A5B50] mt-1">
                        Escolha os artigos no catálogo ao lado para preencher as
                        quantidades.
                      </p>
                    </div>
                  ) : (
                    <div className="border border-[#E5DFD5] rounded-lg divide-y divide-[#E5DFD5] max-h-[300px] overflow-y-auto">
                      {formState.items.map((line) => {
                        const subtotal =
                          Math.round(line.orderedQty * line.unitPrice * 100) /
                          100;
                        return (
                          <div
                            key={line.productId}
                            className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-mono tabular-nums text-[11px] text-[#6A5B50]">
                                {line.primaveraRef} · {line.unit} ·{' '}
                                {formatCurrencyCVE(line.unitPrice)}
                              </p>
                              <p className="text-sm font-medium text-[#231A14] truncate">
                                {line.productName}
                              </p>
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                              <div className="inline-flex items-center border border-[#DCD4C8] rounded-lg bg-[#FAF8F5]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateLineQty(
                                      line.productId,
                                      Math.max(1, line.orderedQty - 1)
                                    )
                                  }
                                  aria-label={`Diminuir quantidade de ${line.productName}`}
                                  className="min-h-[40px] min-w-[38px] flex items-center justify-center text-[#231A14] hover:bg-[#EFE9E0] rounded-l-lg cursor-pointer"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <input
                                  type="number"
                                  min="0.01"
                                  step="1"
                                  value={line.orderedQty || ''}
                                  onChange={(e) =>
                                    handleUpdateLineQty(
                                      line.productId,
                                      Number(e.target.value)
                                    )
                                  }
                                  aria-label={`Quantidade de ${line.productName}`}
                                  className="w-16 min-h-[40px] text-center font-mono tabular-nums text-sm bg-white border-x border-[#DCD4C8] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateLineQty(
                                      line.productId,
                                      line.orderedQty + 1
                                    )
                                  }
                                  aria-label={`Aumentar quantidade de ${line.productName}`}
                                  className="min-h-[40px] min-w-[38px] flex items-center justify-center text-[#231A14] hover:bg-[#EFE9E0] rounded-r-lg cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <span className="font-mono tabular-nums text-sm font-semibold text-[#231A14] min-w-[92px] text-right">
                                {formatCurrencyCVE(subtotal)}
                              </span>

                              <button
                                type="button"
                                onClick={() => handleRemoveLine(line.productId)}
                                aria-label={`Remover ${line.productName}`}
                                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#B91C1C] hover:bg-[#B91C1C]/8 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Total Box */}
                  <div className="p-4 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] flex items-center justify-between">
                    <span className="text-sm font-medium text-[#6A5B50]">
                      Total da Encomenda
                    </span>
                    <span className="font-mono tabular-nums text-xl font-bold text-[#231A14]">
                      {formatCurrencyCVE(formTotalAmount)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="px-6 py-4 bg-[#FAF8F5] border-t border-[#E5DFD5] flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3">
              <button
                type="button"
                onClick={handleCloseForm}
                disabled={submitting}
                className="min-h-[44px] px-5 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm font-medium text-[#231A14] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSaveOrder('rascunho')}
                className="min-h-[44px] px-5 py-2 rounded-lg border border-[#9A4D16] text-[#9A4D16] hover:bg-[#9A4D16]/8 disabled:opacity-60 text-sm font-medium cursor-pointer"
              >
                {submitting ? 'A guardar...' : 'Guardar como Rascunho'}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSaveOrder('confirmada')}
                className="min-h-[44px] px-6 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] disabled:opacity-60 text-white text-sm font-medium cursor-pointer"
              >
                {submitting ? 'A confirmar...' : 'Confirmar Encomenda'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
