import {
  ArrowRight,
  AlertTriangle,
  ClipboardCheck,
  Factory,
  FileText,
  RefreshCw,
  Truck,
  Users,
  Package,
} from 'lucide-react';
import {getTodayIsoDate} from '../data/capeVerdeSeed';
import {
  ClientRecord,
  DeliveryConferenceRecord,
  DeliveryItemRecord,
  DeliveryNoteItemRecord,
  DeliveryNoteRecord,
  DeliveryRecord,
  ModuleId,
  ORDER_STATUS_LABELS,
  OrderItemRecord,
  OrderRecord,
  ProductRecord,
  ProductionItemRecord,
  ProductionSheetRecord,
  ProductionSummaryRow,
  ReturnRecord,
} from '../types/bakery';
import {computeDashboardConferenceMetrics} from '../utils/conference';
import {computeDashboardDeliveryMetrics} from '../utils/delivery';
import {computeDashboardDispatchMetrics} from '../utils/dispatch';
import {
  computeDashboardProductionMetrics,
  formatProductionQty,
} from '../utils/production';

interface DashboardViewProps {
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
  returns: ReturnRecord[];
  loading: boolean;
  seeding: boolean;
  onResetDemoData: () => Promise<void>;
  onNavigate: (module: ModuleId) => void;
}

export function DashboardView({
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
  returns,
  loading,
  seeding,
  onResetDemoData,
  onNavigate,
}: DashboardViewProps) {
  const todayIso = getTodayIsoDate();

  const productionMetrics = computeDashboardProductionMetrics(
    orders,
    orderItems,
    productionSheets,
    productionItems,
    todayIso
  );

  const dispatchMetrics = computeDashboardDispatchMetrics(
    orders,
    orderItems,
    clients,
    products,
    productionSheets,
    productionItems,
    deliveryNotes,
    deliveryNoteItems
  );

  const deliveryMetrics = computeDashboardDeliveryMetrics(
    deliveryNotes,
    deliveryNoteItems,
    deliveries,
    deliveryItems
  );

  const conferenceMetrics = computeDashboardConferenceMetrics(
    deliveries,
    conferences,
    returns
  );

  // All metrics computed directly from Firestore documents (excluding cancelled orders from operational totals)
  const nonCancelledOrders = orders.filter((o) => o.status !== 'cancelada');
  const todayOrders = nonCancelledOrders.filter(
    (o) => o.orderDate === todayIso
  );
  const effectiveOrders =
    todayOrders.length > 0 ? todayOrders : nonCancelledOrders;

  const totalDayOrders = todayOrders.length;
  const pendingOrders = effectiveOrders.filter(
    (o) => o.status === 'rascunho' || o.status === 'pendente'
  ).length;
  const confirmedOrders = effectiveOrders.filter(
    (o) =>
      o.status === 'confirmada' ||
      o.status === 'em_preparacao' ||
      o.status === 'pronta_expedicao'
  ).length;
  const inDistributionOrders = effectiveOrders.filter(
    (o) => o.status === 'em_distribuicao'
  ).length;
  const deliveredOrders = effectiveOrders.filter(
    (o) =>
      o.status === 'entregue' || o.status === 'entregue_com_divergencia'
  ).length;

  const orderIdsSet = new Set(effectiveOrders.map((o) => o.id));
  const relevantItems = orderItems.filter((item) =>
    orderIdsSet.has(item.orderId)
  );

  // Aggregate production summary by product from live OrderItem records
  const summaryMap = new Map<string, ProductionSummaryRow>();
  for (const item of relevantItems) {
    const existing = summaryMap.get(item.productId);
    if (!existing) {
      summaryMap.set(item.productId, {
        productId: item.productId,
        productName: item.productName,
        category: item.category,
        unit: item.unit,
        orderedQty: item.orderedQty,
        producedQty: item.producedQty,
        dispatchedQty: item.dispatchedQty,
        deliveredQty: item.deliveredQty,
        difference: 0,
      });
    } else {
      existing.orderedQty += item.orderedQty;
      existing.producedQty += item.producedQty;
      existing.dispatchedQty += item.dispatchedQty;
      existing.deliveredQty += item.deliveredQty;
    }
  }

  // Compute item-level divergences directly from quantities
  let itemDivergenceCount = 0;
  for (const item of relevantItems) {
    const hasProdDiff =
      item.producedQty > 0 && item.producedQty !== item.orderedQty;
    const hasDispDiff =
      item.dispatchedQty > 0 && item.dispatchedQty !== item.orderedQty;
    const hasDelivDiff =
      item.deliveredQty > 0 && item.deliveredQty !== item.orderedQty;
    if (hasProdDiff || hasDispDiff || hasDelivDiff) {
      itemDivergenceCount += 1;
    }
  }

  const flaggedOrderDivergences = effectiveOrders.filter(
    (o) => o.hasDivergence || o.status === 'entregue_com_divergencia'
  ).length;
  const totalDivergences = Math.max(
    flaggedOrderDivergences,
    itemDivergenceCount
  );

  const productionRows = Array.from(summaryMap.values())
    .map((row) => {
      const referenceQty =
        row.deliveredQty > 0
          ? row.deliveredQty
          : row.dispatchedQty > 0
            ? row.dispatchedQty
            : row.producedQty;
      const difference =
        referenceQty > 0 ? referenceQty - row.orderedQty : 0;
      return {...row, difference};
    })
    .sort((a, b) => b.orderedQty - a.orderedQty);

  const activeClientsCount = clients.filter(
    (c) => c.status === 'ativo'
  ).length;
  const activeProductsCount = products.filter(
    (p) => p.status === 'ativo'
  ).length;
  const uniqueRoutesCount = new Set(
    clients.filter((c) => c.status === 'ativo').map((c) => c.route)
  ).size;

  const kpiCards = [
    {
      label: 'Encomendas do dia',
      value: totalDayOrders,
      hint: `Data operacional ${todayIso}`,
      tone: 'neutral' as const,
    },
    {
      label: 'Rascunhos / Pendentes',
      value: pendingOrders,
      hint: 'Aguardam confirmação',
      tone: pendingOrders > 0 ? ('warning' as const) : ('neutral' as const),
    },
    {
      label: 'Confirmadas / Preparação',
      value: confirmedOrders,
      hint: 'Em preparação ou prontas para expedição',
      tone: 'neutral' as const,
    },
    {
      label: 'Em distribuição',
      value: inDistributionOrders,
      hint: 'Em trânsito nas rotas',
      tone: 'neutral' as const,
    },
    {
      label: 'Entregas concluídas',
      value: deliveredOrders,
      hint: 'Confirmadas no cliente',
      tone: 'success' as const,
    },
    {
      label: 'Divergências',
      value: totalDivergences,
      hint: 'Diferenças entre pedido, produção e entrega',
      tone: totalDivergences > 0 ? ('danger' as const) : ('neutral' as const),
    },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({length: 6}).map((_, idx) => (
            <div
              key={idx}
              className="h-28 bg-white border border-[#E5DFD5] rounded-xl p-4 animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 bg-white border border-[#E5DFD5] rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header Summary Strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#231A14] tracking-tight">
            Painel Operacional do Dia
          </h1>
          <p className="text-sm text-[#6A5B50] mt-1">
            Indicadores calculados em tempo real a partir dos registos
            persistidos no Firestore (conjunto de demonstração Cabo Verde).
          </p>
        </div>

        <button
          type="button"
          onClick={onResetDemoData}
          disabled={seeding}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-sm font-medium text-[#231A14] transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <RefreshCw
            className={`w-4 h-4 text-[#6A5B50] ${seeding ? 'animate-spin' : ''}`}
          />
          {seeding ? 'A repor dados...' : 'Repor Dados de Teste'}
        </button>
      </div>

      {/* 6 Operational KPIs */}
      <section aria-label="Indicadores de encomendas e entregas">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {kpiCards.map((kpi) => {
            const valueColor =
              kpi.tone === 'danger'
                ? 'text-[#B91C1C]'
                : kpi.tone === 'warning'
                  ? 'text-[#B45309]'
                  : kpi.tone === 'success'
                    ? 'text-[#15803D]'
                    : 'text-[#231A14]';
            return (
              <div
                key={kpi.label}
                className="bg-white border border-[#E5DFD5] rounded-xl p-4 flex flex-col justify-between"
              >
                <p className="text-xs font-medium text-[#6A5B50] leading-snug">
                  {kpi.label}
                </p>
                <p
                  className={`font-mono tabular-nums text-3xl font-semibold mt-3 ${valueColor}`}
                >
                  {kpi.value}
                </p>
                <p className="text-[11px] text-[#6A5B50] mt-2 leading-tight">
                  {kpi.hint}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Active Catalog & Client Summary (Real Firestore Totals) */}
      <section
        aria-label="Resumo de clientes e catálogo"
        className="grid grid-cols-1 md:grid-cols-2 gap-4"
      >
        <div className="bg-white border border-[#E5DFD5] rounded-xl p-5 flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#6A5B50]">
              <Users className="w-4 h-4 text-[#9A4D16]" />
              <span>Base de Clientes</span>
            </div>
            <div className="mt-2 flex items-baseline gap-2.5">
              <span className="font-mono tabular-nums text-2xl font-semibold text-[#231A14]">
                {activeClientsCount}
              </span>
              <span className="text-xs text-[#6A5B50]">
                ativos de {clients.length} registados · {uniqueRoutesCount}{' '}
                rotas configuradas
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('clientes')}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] hover:bg-[#F3EFE9] text-sm font-medium text-[#231A14] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Gerir Clientes
            <ArrowRight className="w-4 h-4 text-[#6A5B50]" />
          </button>
        </div>

        <div className="bg-white border border-[#E5DFD5] rounded-xl p-5 flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#6A5B50]">
              <Package className="w-4 h-4 text-[#9A4D16]" />
              <span>Catálogo de Produtos</span>
            </div>
            <div className="mt-2 flex items-baseline gap-2.5">
              <span className="font-mono tabular-nums text-2xl font-semibold text-[#231A14]">
                {activeProductsCount}
              </span>
              <span className="text-xs text-[#6A5B50]">
                ativos de {products.length} artigos com referência Primavera
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('produtos')}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] hover:bg-[#F3EFE9] text-sm font-medium text-[#231A14] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Gerir Produtos
            <ArrowRight className="w-4 h-4 text-[#6A5B50]" />
          </button>
        </div>
      </section>

      {/* Production & Counting Operational Indicators */}
      <section
        aria-label="Indicadores de produção e contagem"
        className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E5DFD5]">
          <div className="flex items-center gap-2.5">
            <Factory className="w-4 h-4 text-[#9A4D16] shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-[#231A14]">
                Produção e Contagem
              </h2>
              <p className="text-xs text-[#6A5B50]">
                Consolidação de encomendas confirmadas e acompanhamento das
                folhas de produção
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('producao')}
            className="min-h-[40px] px-4 py-2 rounded-lg border border-[#DCD4C8] hover:bg-[#F3EFE9] text-xs sm:text-sm font-medium text-[#231A14] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            Gerir Produção e Contagem
            <ArrowRight className="w-4 h-4 text-[#6A5B50]" />
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <p className="text-xs text-[#6A5B50]">Previsto para produção</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#231A14] mt-1">
              {formatProductionQty(
                productionMetrics.totalPlannedInSheets > 0
                  ? productionMetrics.totalPlannedInSheets
                  : productionMetrics.eligibleOrderedQty
              )}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              {productionMetrics.eligibleOrdersCount} encomendas elegíveis ·{' '}
              {productionMetrics.sheetsPendingStart} folhas por iniciar
            </p>
          </div>

          <div>
            <p className="text-xs text-[#6A5B50]">Em produção</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#9A4D16] mt-1">
              {productionMetrics.sheetsInProgress}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              {productionMetrics.recordedItemsCount}/
              {productionMetrics.totalItemsInSheets} artigos registados
            </p>
          </div>

          <div>
            <p className="text-xs text-[#6A5B50]">Produção concluída</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#15803D] mt-1">
              {productionMetrics.sheetsCompleted}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              {productionMetrics.sheetsWithDivergence} folhas com divergência
            </p>
          </div>

          <div>
            <p className="text-xs text-[#6A5B50]">Produzido efetivo</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#231A14] mt-1">
              {formatProductionQty(productionMetrics.totalProducedInSheets)}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              Unidades / Kg registados nas folhas
            </p>
          </div>
        </div>
      </section>

      {/* Delivery Notes & Dispatch Operational Indicators */}
      <section
        aria-label="Indicadores de guias de remessa e expedição"
        className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E5DFD5]">
          <div className="flex items-center gap-2.5">
            <FileText className="w-4 h-4 text-[#9A4D16] shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-[#231A14]">
                Guias de Remessa e Expedição
              </h2>
              <p className="text-xs text-[#6A5B50]">
                Controlo operacional interno de saída de carga, expedições
                parciais e divergências
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('guias')}
            className="min-h-[40px] px-4 py-2 rounded-lg border border-[#DCD4C8] hover:bg-[#F3EFE9] text-xs sm:text-sm font-medium text-[#231A14] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            Gerir Guias de Remessa
            <ArrowRight className="w-4 h-4 text-[#6A5B50]" />
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          <div>
            <p className="text-xs text-[#6A5B50]">Prontas p/ expedição</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#231A14] mt-1">
              {dispatchMetrics.readyOrdersCount}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              Encomendas prontas
            </p>
          </div>

          <div>
            <p className="text-xs text-[#6A5B50]">Guias emitidas</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#15803D] mt-1">
              {dispatchMetrics.issuedNotesCount}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              Documentos ativos
            </p>
          </div>

          <div>
            <p className="text-xs text-[#6A5B50]">Quantidade expedida</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#9A4D16] mt-1">
              {formatProductionQty(dispatchMetrics.totalDispatchedQty)}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              Total em guias ativas
            </p>
          </div>

          <div>
            <p className="text-xs text-[#6A5B50]">Expedições pendentes</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#B45309] mt-1">
              {dispatchMetrics.pendingDispatchesCount}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              Prontas ainda sem guia
            </p>
          </div>

          <div>
            <p className="text-xs text-[#6A5B50]">Expedições parciais</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#9A4D16] mt-1">
              {dispatchMetrics.partialDispatchesCount}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              Com saldo por expedir
            </p>
          </div>

          <div>
            <p className="text-xs text-[#6A5B50]">Divergências expedição</p>
            <p
              className={`font-mono tabular-nums text-2xl font-semibold mt-1 ${
                dispatchMetrics.dispatchDivergencesCount > 0
                  ? 'text-[#B91C1C]'
                  : 'text-[#231A14]'
              }`}
            >
              {dispatchMetrics.dispatchDivergencesCount}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              Guias com diferença
            </p>
          </div>
        </div>
      </section>

      {/* Distribution & Deliveries Operational Indicators */}
      <section
        aria-label="Indicadores de distribuição e entregas"
        className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E5DFD5]">
          <div className="flex items-center gap-2.5">
            <Truck className="w-4 h-4 text-[#9A4D16] shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-[#231A14]">
                Distribuição e Entregas
              </h2>
              <p className="text-xs text-[#6A5B50]">
                Controlo de saída de guias, entregas parciais ou concluídas e
                ocorrências no cliente
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('distribuicao')}
            className="min-h-[40px] px-4 py-2 rounded-lg border border-[#DCD4C8] hover:bg-[#F3EFE9] text-xs sm:text-sm font-medium text-[#231A14] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            Gerir Distribuição
            <ArrowRight className="w-4 h-4 text-[#6A5B50]" />
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          <div>
            <p className="text-xs text-[#6A5B50]">Aguardando distribuição</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#231A14] mt-1">
              {deliveryMetrics.awaitingDistributionCount}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              Guias emitidas disponíveis
            </p>
          </div>

          <div>
            <p className="text-xs text-[#6A5B50]">Distribuições em curso</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#9A4D16] mt-1">
              {deliveryMetrics.inDistributionCount}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              Em preparação ou rota
            </p>
          </div>

          <div>
            <p className="text-xs text-[#6A5B50]">Entregas concluídas</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#15803D] mt-1">
              {deliveryMetrics.completedDeliveriesCount}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              Confirmadas no cliente
            </p>
          </div>

          <div>
            <p className="text-xs text-[#6A5B50]">Entregas parciais</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#B45309] mt-1">
              {deliveryMetrics.partialDeliveriesCount}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              Com artigos por entregar
            </p>
          </div>

          <div>
            <p className="text-xs text-[#6A5B50]">Com divergências</p>
            <p
              className={`font-mono tabular-nums text-2xl font-semibold mt-1 ${
                deliveryMetrics.divergentDeliveriesCount > 0
                  ? 'text-[#B91C1C]'
                  : 'text-[#231A14]'
              }`}
            >
              {deliveryMetrics.divergentDeliveriesCount}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              Diferenças no cliente
            </p>
          </div>

          <div>
            <p className="text-xs text-[#6A5B50]">Quantidade entregue</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#15803D] mt-1">
              {formatProductionQty(deliveryMetrics.totalDeliveredQty)}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              Total efetivamente entregue
            </p>
          </div>
        </div>
      </section>

      {/* Conference & Returns Operational Indicators (Stage 6) */}
      <section
        aria-label="Indicadores de conferência e devoluções"
        className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E5DFD5]">
          <div className="flex items-center gap-2.5">
            <ClipboardCheck className="w-4 h-4 text-[#9A4D16] shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-[#231A14]">
                Conferência e Devoluções
              </h2>
              <p className="text-xs text-[#6A5B50]">
                Controlo de conferências por distribuição, divergências de
                entrega e devoluções operacionais
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('conferencia')}
            className="min-h-[40px] px-4 py-2 rounded-lg border border-[#DCD4C8] hover:bg-[#F3EFE9] text-xs sm:text-sm font-medium text-[#231A14] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            Gerir Conferência e Devoluções
            <ArrowRight className="w-4 h-4 text-[#6A5B50]" />
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <p className="text-xs text-[#6A5B50]">Conferências pendentes</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#B45309] mt-1">
              {conferenceMetrics.pendingConferencesCount}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              Distribuições por confirmar
            </p>
          </div>

          <div>
            <p className="text-xs text-[#6A5B50]">Conferências concluídas</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#15803D] mt-1">
              {conferenceMetrics.completedConferencesCount}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              Confirmadas ou retificadas
            </p>
          </div>

          <div>
            <p className="text-xs text-[#6A5B50]">
              Conferências com divergências
            </p>
            <p
              className={`font-mono tabular-nums text-2xl font-semibold mt-1 ${
                conferenceMetrics.divergentConferencesCount > 0
                  ? 'text-[#B91C1C]'
                  : 'text-[#231A14]'
              }`}
            >
              {conferenceMetrics.divergentConferencesCount}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              Diferenças ou devoluções
            </p>
          </div>

          <div>
            <p className="text-xs text-[#6A5B50]">
              Quantidade total de produtos devolvidos
            </p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#9A4D16] mt-1">
              {formatProductionQty(conferenceMetrics.totalReturnedProductsQty)}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-1">
              Soma dos registos de devolução
            </p>
          </div>
        </div>
      </section>

      {/* Production Summary Table */}
      <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5DFD5] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#231A14]">
              Resumo de Produção e Expedição
            </h2>
            <p className="text-xs text-[#6A5B50] mt-0.5">
              Consolidado por produto a partir dos itens de encomenda registados
            </p>
          </div>
          <div className="flex items-center gap-4">
            <span className="font-mono tabular-nums text-xs text-[#6A5B50]">
              {productionRows.length} artigos em movimento
            </span>
            <button
              type="button"
              onClick={() => onNavigate('relatorios')}
              className="text-xs font-medium text-[#9A4D16] hover:text-[#7C3D11] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              Abrir Relatórios
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {productionRows.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-[#6A5B50] mb-4">
              Não existem movimentos de produção registados para calcular o
              resumo.
            </p>
            <button
              type="button"
              onClick={onResetDemoData}
              disabled={seeding}
              className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium transition-colors cursor-pointer"
            >
              Carregar Dados de Teste
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                  <th className="py-3 px-4">Produto</th>
                  <th className="py-3 px-4">Categoria</th>
                  <th className="py-3 px-4">Unidade</th>
                  <th className="py-3 px-4 text-right">Encomendado</th>
                  <th className="py-3 px-4 text-right">Produzido</th>
                  <th className="py-3 px-4 text-right">Expedido</th>
                  <th className="py-3 px-4 text-right">Entregue</th>
                  <th className="py-3 px-4 text-right">Diferença</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD5] text-sm">
                {productionRows.map((row) => (
                  <tr
                    key={row.productId}
                    className="hover:bg-[#FAF8F5] transition-colors"
                  >
                    <td className="py-3 px-4 font-medium text-[#231A14]">
                      {row.productName}
                    </td>
                    <td className="py-3 px-4 text-[#6A5B50]">{row.category}</td>
                    <td className="py-3 px-4 text-[#6A5B50]">{row.unit}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                      {row.orderedQty}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                      {row.producedQty}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                      {row.dispatchedQty}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                      {row.deliveredQty}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-medium ${
                        row.difference < 0
                          ? 'text-[#B91C1C]'
                          : row.difference > 0
                            ? 'text-[#B45309]'
                            : 'text-[#15803D]'
                      }`}
                    >
                      {row.difference > 0
                        ? `+${row.difference}`
                        : row.difference}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Active Orders Snapshot & Divergences */}
      <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5DFD5] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#231A14]">
              Registos de Encomendas em Curso
            </h2>
            <p className="text-xs text-[#6A5B50] mt-0.5">
              Base de cálculo dos indicadores acima — sincronizada em tempo real
              com o módulo de Encomendas
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('encomendas')}
            className="text-xs font-medium text-[#9A4D16] hover:text-[#7C3D11] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            Gerir Encomendas
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                <th className="py-3 px-4">Código</th>
                <th className="py-3 px-4">Cliente</th>
                <th className="py-3 px-4">Rota</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4">Conferência</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5DFD5] text-sm">
              {effectiveOrders.map((order) => (
                <tr
                  key={order.id}
                  className="hover:bg-[#FAF8F5] transition-colors"
                >
                  <td className="py-3 px-4 font-mono tabular-nums text-xs font-medium text-[#231A14] whitespace-nowrap">
                    {order.code}
                  </td>
                  <td className="py-3 px-4 text-[#231A14]">
                    {order.clientName}
                  </td>
                  <td className="py-3 px-4 text-[#6A5B50] whitespace-nowrap">
                    {order.route}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={`font-medium ${
                        order.status === 'entregue'
                          ? 'text-[#15803D]'
                          : order.status === 'entregue_com_divergencia' ||
                              order.status === 'cancelada'
                            ? 'text-[#B91C1C]'
                            : order.status === 'rascunho' ||
                                order.status === 'pendente'
                              ? 'text-[#B45309]'
                              : 'text-[#231A14]'
                      }`}
                    >
                      {ORDER_STATUS_LABELS[order.status]}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-xs">
                    {order.hasDivergence ? (
                      <span className="inline-flex items-center gap-1.5 text-[#B91C1C] font-medium">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{order.divergenceNote || 'Divergência registada'}</span>
                      </span>
                    ) : (
                      <span className="text-[#6A5B50]">Sem divergência</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
