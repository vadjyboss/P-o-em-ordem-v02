import {useMemo, useState} from 'react';
import {
  AlertTriangle,
  BarChart3,
  Download,
  FileSpreadsheet,
  Filter,
  Printer,
  RotateCcw,
  Search,
} from 'lucide-react';
import {getTodayIsoDate} from '../data/capeVerdeSeed';
import {
  BakerySettingsRecord,
  ClientRecord,
  DeliveryConferenceItemRecord,
  DeliveryConferenceRecord,
  DeliveryItemRecord,
  DeliveryNoteItemRecord,
  DeliveryNoteRecord,
  DeliveryRecord,
  ORDER_SHIFT_LABELS,
  OrderItemRecord,
  OrderRecord,
  OrderShift,
  PRODUCT_CATEGORIES,
  ProductCategory,
  ProductRecord,
  ProductionItemRecord,
  ProductionSheetRecord,
  ReportDatePreset,
  ReportFilter,
  ReportTab,
  ReturnItemRecord,
  ReturnRecord,
} from '../types/bakery';
import {formatProductionQty} from '../utils/production';
import {
  buildOperationalReportCsv,
  buildOperationalReportDataset,
  buildPrimaveraExportCsv,
  createDefaultReportFilter,
  resolveDatePresetRange,
} from '../utils/reports';
import {formatCurrencyCVE} from '../utils/validation';

interface ReportsViewProps {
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
  bakerySettings?: BakerySettingsRecord | null;
  loading: boolean;
}

const REPORT_TABS: Array<{id: ReportTab; label: string}> = [
  {id: 'resumo', label: 'Resumo & Cadeia'},
  {id: 'rotas', label: 'Por Rota'},
  {id: 'clientes', label: 'Por Cliente'},
  {id: 'primavera', label: 'Produtos & Primavera'},
  {id: 'desvios', label: 'Desvios & Devoluções'},
];

const DATE_PRESETS: Array<{id: Exclude<ReportDatePreset, 'personalizado'>; label: string}> = [
  {id: 'todos', label: 'Tudo'},
  {id: 'hoje', label: 'Hoje'},
  {id: '7d', label: '7 dias'},
  {id: '30d', label: '30 dias'},
];

function triggerCsvDownload(filename: string, csv: string) {
  const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function ReportsView({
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
  bakerySettings,
  loading,
}: ReportsViewProps) {
  const todayIso = getTodayIsoDate();
  const [activeTab, setActiveTab] = useState<ReportTab>('resumo');
  const [datePreset, setDatePreset] = useState<ReportDatePreset>('todos');
  const [filter, setFilter] = useState<ReportFilter>(() => ({
    ...createDefaultReportFilter(),
    includeTestData: bakerySettings?.primaveraIncludeTestDataDefault ?? true,
  }));

  const dataset = useMemo(
    () =>
      buildOperationalReportDataset({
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
      }),
    [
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
    ]
  );

  const sortedClients = useMemo(
    () => [...clients].sort((a, b) => a.name.localeCompare(b.name, 'pt')),
    [clients]
  );

  const hasActiveFilters =
    filter.dateFrom !== '' ||
    filter.dateTo !== '' ||
    filter.shift !== 'todos' ||
    filter.route !== 'todas' ||
    filter.clientId !== 'todos' ||
    filter.category !== 'todas' ||
    filter.search.trim() !== '' ||
    !filter.includeTestData;

  const handleSelectPreset = (
    preset: Exclude<ReportDatePreset, 'personalizado'>
  ) => {
    setDatePreset(preset);
    const range = resolveDatePresetRange(preset, todayIso);
    setFilter((prev) => ({
      ...prev,
      dateFrom: range.dateFrom,
      dateTo: range.dateTo,
    }));
  };

  const handleResetFilters = () => {
    setDatePreset('todos');
    setFilter(createDefaultReportFilter());
  };

  const csvOptions = {
    delimiter: bakerySettings?.primaveraCsvDelimiter ?? ';',
    companyCode: bakerySettings?.primaveraCompanyCode,
    defaultVatRate: bakerySettings?.primaveraDefaultVatRate,
  };

  const handleExportCurrentCsv = () => {
    const {filename, csv} = buildOperationalReportCsv(
      activeTab,
      dataset,
      filter,
      csvOptions
    );
    triggerCsvDownload(filename, csv);
  };

  const handleExportPrimaveraCsv = () => {
    const csv = buildPrimaveraExportCsv(dataset, filter, csvOptions);
    const suffix =
      filter.dateFrom && filter.dateTo
        ? `${filter.dateFrom}_${filter.dateTo}`
        : filter.dateFrom || filter.dateTo || 'completo';
    triggerCsvDownload(`pao_em_ordem_primavera_${suffix}.csv`, csv);
  };

  const handlePrint = () => {
    try {
      window.focus();
      window.print();
    } catch {
      // Ignore print block in restricted webview
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-24 bg-white border border-[#E5DFD5] rounded-xl animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({length: 6}).map((_, i) => (
            <div
              key={i}
              className="h-28 bg-white border border-[#E5DFD5] rounded-xl animate-pulse"
            />
          ))}
        </div>
        <div className="h-80 bg-white border border-[#E5DFD5] rounded-xl animate-pulse" />
      </div>
    );
  }

  const {summary} = dataset;
  const maxChainQty = Math.max(
    1,
    summary.totalOrderedQty,
    summary.totalProducedQty,
    summary.totalDispatchedQty,
    summary.totalDeliveredQty
  );

  const periodSummaryText =
    filter.dateFrom || filter.dateTo
      ? `Período ${filter.dateFrom || 'início'} até ${filter.dateTo || 'atual'}`
      : 'Todos os períodos registados';

  return (
    <div className="space-y-6 a4-print-sheet">
      {/* Header & Export Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#231A14] tracking-tight">
            Relatórios e Análise Operacional
          </h1>
          <p className="text-sm text-[#6A5B50] mt-1">
            Comparativo completo de encomendas, produção, expedição, entregas e
            devoluções · {periodSummaryText}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 print:hidden">
          <button
            type="button"
            onClick={handleExportPrimaveraCsv}
            disabled={dataset.primaveraRows.length === 0}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-sm font-medium text-[#231A14] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#9A4D16]" />
            Exportar Mapa Primavera
          </button>

          <button
            type="button"
            onClick={handleExportCurrentCsv}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-sm font-medium text-[#231A14] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 text-[#6A5B50]" />
            Exportar CSV
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            Imprimir Relatório
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <section
        aria-label="Filtros de análise operacional"
        className="bg-white border border-[#E5DFD5] rounded-xl p-4 sm:p-5 space-y-4 print:hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#231A14]">
            <Filter className="w-4 h-4 text-[#9A4D16]" />
            <span>Filtros de Período e Segmentação</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-[#F3EFE9] rounded-lg">
              {DATE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    datePreset === preset.id
                      ? 'bg-white text-[#231A14] shadow-sm'
                      : 'text-[#6A5B50] hover:text-[#231A14]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="min-h-[34px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#6A5B50]" />
                Limpar filtros
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div>
            <label
              htmlFor="rep-date-from"
              className="block text-[11px] font-medium text-[#6A5B50] mb-1"
            >
              Data inicial
            </label>
            <input
              id="rep-date-from"
              type="date"
              value={filter.dateFrom}
              onChange={(e) => {
                setDatePreset('personalizado');
                setFilter((prev) => ({...prev, dateFrom: e.target.value}));
              }}
              className="w-full min-h-[40px] px-3 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] font-mono tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="rep-date-to"
              className="block text-[11px] font-medium text-[#6A5B50] mb-1"
            >
              Data final
            </label>
            <input
              id="rep-date-to"
              type="date"
              value={filter.dateTo}
              onChange={(e) => {
                setDatePreset('personalizado');
                setFilter((prev) => ({...prev, dateTo: e.target.value}));
              }}
              className="w-full min-h-[40px] px-3 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] font-mono tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="rep-shift"
              className="block text-[11px] font-medium text-[#6A5B50] mb-1"
            >
              Turno
            </label>
            <select
              id="rep-shift"
              value={filter.shift}
              onChange={(e) =>
                setFilter((prev) => ({
                  ...prev,
                  shift: e.target.value as 'todos' | OrderShift,
                }))
              }
              className="w-full min-h-[40px] px-3 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
            >
              <option value="todos">Todos os turnos</option>
              <option value="manha">{ORDER_SHIFT_LABELS.manha}</option>
              <option value="tarde">{ORDER_SHIFT_LABELS.tarde}</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="rep-route"
              className="block text-[11px] font-medium text-[#6A5B50] mb-1"
            >
              Rota
            </label>
            <select
              id="rep-route"
              value={filter.route}
              onChange={(e) =>
                setFilter((prev) => ({...prev, route: e.target.value}))
              }
              className="w-full min-h-[40px] px-3 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
            >
              <option value="todas">Todas as rotas</option>
              {dataset.availableRoutes.map((route) => (
                <option key={route} value={route}>
                  {route}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="rep-client"
              className="block text-[11px] font-medium text-[#6A5B50] mb-1"
            >
              Cliente
            </label>
            <select
              id="rep-client"
              value={filter.clientId}
              onChange={(e) =>
                setFilter((prev) => ({...prev, clientId: e.target.value}))
              }
              className="w-full min-h-[40px] px-3 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
            >
              <option value="todos">Todos os clientes</option>
              {sortedClients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="rep-category"
              className="block text-[11px] font-medium text-[#6A5B50] mb-1"
            >
              Categoria
            </label>
            <select
              id="rep-category"
              value={filter.category}
              onChange={(e) =>
                setFilter((prev) => ({
                  ...prev,
                  category: e.target.value as 'todas' | ProductCategory,
                }))
              }
              className="w-full min-h-[40px] px-3 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
            >
              <option value="todas">Todas as categorias</option>
              {PRODUCT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#6A5B50] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={filter.search}
              onChange={(e) =>
                setFilter((prev) => ({...prev, search: e.target.value}))
              }
              placeholder="Pesquisar código, cliente, produto ou ref. Primavera..."
              aria-label="Pesquisar nos relatórios"
              className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] placeholder:text-[#6A5B50]/70"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#52453B] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={filter.includeTestData}
              onChange={(e) =>
                setFilter((prev) => ({
                  ...prev,
                  includeTestData: e.target.checked,
                }))
              }
              className="w-4 h-4 accent-[#9A4D16] rounded"
            />
            <span>Incluir dados de demonstração (teste)</span>
          </label>
        </div>
      </section>

      {/* 6 Executive KPIs */}
      <section aria-label="Indicadores globais do período">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 flex flex-col justify-between">
            <p className="text-xs font-medium text-[#6A5B50]">
              Taxa de cumprimento
            </p>
            <p
              className={`font-mono tabular-nums text-2xl sm:text-3xl font-semibold mt-2 ${
                summary.fulfillmentRatePct >= 95
                  ? 'text-[#15803D]'
                  : summary.fulfillmentRatePct >= 80
                    ? 'text-[#B45309]'
                    : 'text-[#231A14]'
              }`}
            >
              {summary.fulfillmentRatePct.toFixed(1)}%
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-2 font-mono tabular-nums">
              {formatProductionQty(summary.totalDeliveredQty)} /{' '}
              {formatProductionQty(summary.totalOrderedQty)} unid.
            </p>
          </div>

          <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 flex flex-col justify-between">
            <p className="text-xs font-medium text-[#6A5B50]">
              Volume encomendado
            </p>
            <p className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-[#231A14] mt-2">
              {formatCurrencyCVE(summary.orderedValueCVE)}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-2">
              {summary.ordersCount} encomendas · {summary.cancelledOrdersCount}{' '}
              canceladas
            </p>
          </div>

          <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 flex flex-col justify-between">
            <p className="text-xs font-medium text-[#6A5B50]">
              Volume entregue
            </p>
            <p className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-[#15803D] mt-2">
              {formatCurrencyCVE(summary.deliveredValueCVE)}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-2">
              {summary.activeClientsServedCount} clientes ·{' '}
              {summary.activeProductsCount} artigos
            </p>
          </div>

          <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 flex flex-col justify-between">
            <p className="text-xs font-medium text-[#6A5B50]">
              Impacto devoluções
            </p>
            <p
              className={`font-mono tabular-nums text-xl sm:text-2xl font-semibold mt-2 ${
                summary.returnedValueCVE > 0
                  ? 'text-[#B91C1C]'
                  : 'text-[#231A14]'
              }`}
            >
              {formatCurrencyCVE(summary.returnedValueCVE)}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-2 font-mono tabular-nums">
              {summary.returnsCount} registos ·{' '}
              {formatProductionQty(summary.totalReturnedQty)} unid.
            </p>
          </div>

          <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 flex flex-col justify-between">
            <p className="text-xs font-medium text-[#6A5B50]">
              Líquido Primavera
            </p>
            <p className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-[#9A4D16] mt-2">
              {formatCurrencyCVE(summary.netBillableValueCVE)}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-2">
              Entregue deduzido de devoluções
            </p>
          </div>

          <div className="bg-white border border-[#E5DFD5] rounded-xl p-4 flex flex-col justify-between">
            <p className="text-xs font-medium text-[#6A5B50]">
              Entregas conformes
            </p>
            <p
              className={`font-mono tabular-nums text-2xl sm:text-3xl font-semibold mt-2 ${
                summary.concludedDeliveriesCount === 0
                  ? 'text-[#231A14]'
                  : summary.cleanDeliveryRatePct >= 90
                    ? 'text-[#15803D]'
                    : 'text-[#B45309]'
              }`}
            >
              {summary.concludedDeliveriesCount > 0
                ? `${summary.cleanDeliveryRatePct.toFixed(1)}%`
                : '—'}
            </p>
            <p className="text-[11px] text-[#6A5B50] mt-2">
              {summary.onTimeCleanDeliveriesCount}/
              {summary.concludedDeliveriesCount} sem divergência
            </p>
          </div>
        </div>
      </section>

      {/* Segmented Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DFD5] pb-3 print:hidden">
        <div
          role="tablist"
          aria-label="Vistas do relatório"
          className="flex flex-wrap items-center gap-1 p-1 bg-[#EFE9E0] rounded-lg"
        >
          {REPORT_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-[#231A14] shadow-sm font-semibold'
                    : 'text-[#52453B] hover:text-[#231A14]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <p className="text-xs text-[#6A5B50]">
          {summary.ordersCount} encomendas · {summary.deliveriesCount}{' '}
          distribuições · {summary.confirmedConferencesCount} conferências
          fechadas
        </p>
      </div>

      {/* Empty State when filters return no operational orders */}
      {summary.ordersCount === 0 && dataset.divergenceRows.length === 0 ? (
        <section className="bg-white border border-[#E5DFD5] rounded-xl p-10 text-center space-y-4">
          <BarChart3 className="w-8 h-8 text-[#9A4D16] mx-auto" />
          <div className="max-w-md mx-auto space-y-1.5">
            <h2 className="text-base font-semibold text-[#231A14]">
              Sem registos para os filtros selecionados
            </h2>
            <p className="text-sm text-[#6A5B50]">
              Não existem encomendas ou movimentos operacionais compatíveis com
              o período, turno, rota ou pesquisa atual.
            </p>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Repor Filtros
            </button>
          )}
        </section>
      ) : (
        <>
          {/* TAB 1: RESUMO & CADEIA */}
          {activeTab === 'resumo' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Operational Chain Funnel */}
                <section className="lg:col-span-2 bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-5">
                  <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#E5DFD5]">
                    <div>
                      <h2 className="text-base font-semibold text-[#231A14]">
                        Comparativo da Cadeia Operacional
                      </h2>
                      <p className="text-xs text-[#6A5B50] mt-0.5">
                        Volume acumulado em unidades/kg da encomenda até à
                        conferência final
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[#6A5B50]">
                      Desvio líquido:{' '}
                      <strong
                        className={
                          summary.deliveryVarianceQty < 0
                            ? 'text-[#B91C1C]'
                            : summary.deliveryVarianceQty > 0
                              ? 'text-[#B45309]'
                              : 'text-[#15803D]'
                        }
                      >
                        {summary.deliveryVarianceQty > 0 ? '+' : ''}
                        {formatProductionQty(summary.deliveryVarianceQty)}
                      </strong>
                    </span>
                  </div>

                  <div className="space-y-4">
                    {[
                      {
                        label: 'Encomendado (Base válida)',
                        qty: summary.totalOrderedQty,
                        barClass: 'bg-[#231A14]',
                        note: `${summary.ordersCount} encomendas`,
                      },
                      {
                        label: 'Produzido (Folhas / Contagem)',
                        qty: summary.totalProducedQty,
                        barClass: 'bg-[#9A4D16]',
                        note: `Diferença vs. pedido: ${summary.productionVarianceQty > 0 ? '+' : ''}${formatProductionQty(summary.productionVarianceQty)}`,
                      },
                      {
                        label: 'Expedido (Guias de Remessa ativas)',
                        qty: summary.totalDispatchedQty,
                        barClass: 'bg-[#B45309]',
                        note: 'Saída documentada',
                      },
                      {
                        label: 'Entregue (Distribuição / Conferência)',
                        qty: summary.totalDeliveredQty,
                        barClass: 'bg-[#15803D]',
                        note: `${summary.fulfillmentRatePct.toFixed(1)}% do encomendado`,
                      },
                      {
                        label: 'Devolvido & Pendente',
                        qty: summary.totalReturnedQty + summary.totalPendingQty,
                        barClass: 'bg-[#B91C1C]',
                        note: `${formatProductionQty(summary.totalReturnedQty)} devolvido · ${formatProductionQty(summary.totalPendingQty)} pendente`,
                      },
                    ].map((stage) => {
                      const widthPct = Math.min(
                        100,
                        Math.round((stage.qty / maxChainQty) * 100)
                      );
                      return (
                        <div key={stage.label} className="space-y-1.5">
                          <div className="flex items-baseline justify-between gap-2 text-xs">
                            <span className="font-medium text-[#231A14]">
                              {stage.label}
                            </span>
                            <div className="flex items-center gap-3">
                              <span className="text-[#6A5B50]">{stage.note}</span>
                              <span className="font-mono tabular-nums font-semibold text-[#231A14] min-w-[72px] text-right">
                                {formatProductionQty(stage.qty)}
                              </span>
                            </div>
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-[#F3EFE9] overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${stage.barClass}`}
                              style={{width: `${widthPct}%`}}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Return Reasons Breakdown */}
                <section className="bg-white border border-[#E5DFD5] rounded-xl p-5 flex flex-col justify-between space-y-4">
                  <div className="pb-3 border-b border-[#E5DFD5]">
                    <h2 className="text-base font-semibold text-[#231A14]">
                      Motivos de Devolução
                    </h2>
                    <p className="text-xs text-[#6A5B50] mt-0.5">
                      Peso por causa registada no Stage 6
                    </p>
                  </div>

                  {dataset.returnReasonRows.length === 0 ? (
                    <div className="py-8 text-center text-sm text-[#6A5B50]">
                      Nenhuma devolução registada no filtro selecionado.
                    </div>
                  ) : (
                    <div className="space-y-3 flex-1">
                      {dataset.returnReasonRows.map((row) => (
                        <div
                          key={row.reason}
                          className="pb-3 border-b border-[#F3EFE9] last:border-b-0 last:pb-0 space-y-1"
                        >
                          <div className="flex items-baseline justify-between gap-2 text-xs">
                            <span className="font-medium text-[#231A14]">
                              {row.label}
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-[#B91C1C]">
                              {formatProductionQty(row.totalReturnedQty)} unid. (
                              {row.sharePct.toFixed(0)}%)
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-[#6A5B50]">
                            <span>{row.occurrences} ocorrência(s)</span>
                            <span className="font-mono tabular-nums">
                              {formatCurrencyCVE(row.estimatedValueCVE)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="pt-3 border-t border-[#E5DFD5] flex items-center justify-between text-xs">
                    <span className="text-[#6A5B50]">Total devolvido</span>
                    <span className="font-mono tabular-nums font-semibold text-[#231A14]">
                      {formatCurrencyCVE(summary.returnedValueCVE)}
                    </span>
                  </div>
                </section>
              </div>

              {/* Daily Evolution Table */}
              <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#E5DFD5]">
                  <h2 className="text-base font-semibold text-[#231A14]">
                    Evolução Diária de Operações e Faturação Estimada
                  </h2>
                  <p className="text-xs text-[#6A5B50] mt-0.5">
                    Consolidado por data de encomenda
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                        <th className="py-3 px-4">Data</th>
                        <th className="py-3 px-4 text-right">Enc.</th>
                        <th className="py-3 px-4 text-right">Encomendado</th>
                        <th className="py-3 px-4 text-right">Produzido</th>
                        <th className="py-3 px-4 text-right">Expedido</th>
                        <th className="py-3 px-4 text-right">Entregue</th>
                        <th className="py-3 px-4 text-right">Devolvido</th>
                        <th className="py-3 px-4 text-right">Cumpr.</th>
                        <th className="py-3 px-4 text-right">Líquido (CVE)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5DFD5] text-sm">
                      {dataset.dailyTrend.map((day) => (
                        <tr
                          key={day.date}
                          className="hover:bg-[#FAF8F5] transition-colors"
                        >
                          <td className="py-3 px-4 font-mono tabular-nums text-xs font-medium text-[#231A14] whitespace-nowrap">
                            {day.date}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                            {day.ordersCount}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                            {formatProductionQty(day.orderedQty)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                            {formatProductionQty(day.producedQty)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                            {formatProductionQty(day.dispatchedQty)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#15803D] font-medium">
                            {formatProductionQty(day.deliveredQty)}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono tabular-nums ${
                              day.returnedQty > 0
                                ? 'text-[#B91C1C] font-medium'
                                : 'text-[#6A5B50]'
                            }`}
                          >
                            {formatProductionQty(day.returnedQty)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                            {day.fulfillmentRatePct.toFixed(1)}%
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#231A14] whitespace-nowrap">
                            {formatCurrencyCVE(day.netBillableValueCVE)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: POR ROTA */}
          {activeTab === 'rotas' && (
            <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E5DFD5] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#231A14]">
                    Desempenho Comparativo por Rota
                  </h2>
                  <p className="text-xs text-[#6A5B50] mt-0.5">
                    Taxa de cumprimento, desvios de distribuição e volume líquido
                    por circuito · clique numa rota para filtrar
                  </p>
                </div>
                <span className="text-xs text-[#6A5B50]">
                  {dataset.routeRows.length} rota(s) com movimento
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                      <th className="py-3 px-4">Rota</th>
                      <th className="py-3 px-4 text-right">Enc.</th>
                      <th className="py-3 px-4 text-right">Clientes</th>
                      <th className="py-3 px-4 text-right">Dist.</th>
                      <th className="py-3 px-4 text-right">Conformes</th>
                      <th className="py-3 px-4 text-right">Diverg.</th>
                      <th className="py-3 px-4 text-right">Encomendado</th>
                      <th className="py-3 px-4 text-right">Entregue</th>
                      <th className="py-3 px-4 text-right">Devolvido</th>
                      <th className="py-3 px-4 text-right">Cumpr.</th>
                      <th className="py-3 px-4 text-right">Líquido (CVE)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5DFD5] text-sm">
                    {dataset.routeRows.map((row) => (
                      <tr
                        key={row.route}
                        onClick={() =>
                          setFilter((prev) => ({
                            ...prev,
                            route:
                              prev.route === row.route ? 'todas' : row.route,
                          }))
                        }
                        className="hover:bg-[#FAF8F5] transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-4 font-medium text-[#231A14]">
                          {row.route}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                          {row.ordersCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#6A5B50]">
                          {row.clientsCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                          {row.deliveriesCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#15803D]">
                          {row.cleanDeliveriesCount}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums ${
                            row.divergentDeliveriesCount +
                              row.interruptedDeliveriesCount >
                            0
                              ? 'text-[#B91C1C] font-medium'
                              : 'text-[#6A5B50]'
                          }`}
                        >
                          {row.divergentDeliveriesCount +
                            row.interruptedDeliveriesCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                          {formatProductionQty(row.orderedQty)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#15803D] font-medium">
                          {formatProductionQty(row.deliveredQty)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums ${
                            row.returnedQty > 0
                              ? 'text-[#B91C1C] font-medium'
                              : 'text-[#6A5B50]'
                          }`}
                        >
                          {formatProductionQty(row.returnedQty)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                          {row.fulfillmentRatePct.toFixed(1)}%
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#231A14] whitespace-nowrap">
                          {formatCurrencyCVE(row.netBillableValueCVE)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* TAB 3: POR CLIENTE */}
          {activeTab === 'clientes' && (
            <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E5DFD5] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#231A14]">
                    Análise de Fornecimento por Cliente
                  </h2>
                  <p className="text-xs text-[#6A5B50] mt-0.5">
                    Volume entregue, devoluções, divergências e faturação
                    líquida · clique num cliente para isolar
                  </p>
                </div>
                <span className="text-xs text-[#6A5B50]">
                  {dataset.clientRows.length} cliente(s)
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                      <th className="py-3 px-4">Código</th>
                      <th className="py-3 px-4">Cliente</th>
                      <th className="py-3 px-4">Rota / Zona</th>
                      <th className="py-3 px-4 text-right">Enc.</th>
                      <th className="py-3 px-4 text-right">Encomendado</th>
                      <th className="py-3 px-4 text-right">Entregue</th>
                      <th className="py-3 px-4 text-right">Devolvido</th>
                      <th className="py-3 px-4 text-right">Diverg.</th>
                      <th className="py-3 px-4 text-right">Cumpr.</th>
                      <th className="py-3 px-4 text-right">Encom. (CVE)</th>
                      <th className="py-3 px-4 text-right">Líquido (CVE)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5DFD5] text-sm">
                    {dataset.clientRows.map((row) => (
                      <tr
                        key={row.clientId}
                        onClick={() =>
                          setFilter((prev) => ({
                            ...prev,
                            clientId:
                              prev.clientId === row.clientId
                                ? 'todos'
                                : row.clientId,
                          }))
                        }
                        className="hover:bg-[#FAF8F5] transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#6A5B50] whitespace-nowrap">
                          {row.clientCode}
                        </td>
                        <td className="py-3 px-4 font-medium text-[#231A14]">
                          {row.clientName}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#6A5B50]">
                          {row.route} · {row.zone}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                          {row.ordersCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                          {formatProductionQty(row.orderedQty)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#15803D] font-medium">
                          {formatProductionQty(row.deliveredQty)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums ${
                            row.returnedQty > 0
                              ? 'text-[#B91C1C] font-medium'
                              : 'text-[#6A5B50]'
                          }`}
                        >
                          {formatProductionQty(row.returnedQty)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums ${
                            row.divergentOrdersCount > 0
                              ? 'text-[#B45309] font-medium'
                              : 'text-[#6A5B50]'
                          }`}
                        >
                          {row.divergentOrdersCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                          {row.fulfillmentRatePct.toFixed(1)}%
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#6A5B50] whitespace-nowrap">
                          {formatCurrencyCVE(row.orderedValueCVE)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#231A14] whitespace-nowrap">
                          {formatCurrencyCVE(row.netBillableValueCVE)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* TAB 4: PRODUTOS & REFERÊNCIA PRIMAVERA */}
          {activeTab === 'primavera' && (
            <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E5DFD5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#231A14]">
                    Mapa de Produtos e Volume Faturável por Referência Primavera
                  </h2>
                  <p className="text-xs text-[#6A5B50] mt-0.5">
                    Consolidação por artigo com preço unitário aplicado na
                    encomenda e dedução de devoluções confirmadas
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleExportPrimaveraCsv}
                  disabled={dataset.primaveraRows.length === 0}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 print:hidden"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#9A4D16]" />
                  Exportar CSV Primavera
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                      <th className="py-3 px-4">Ref. Primavera</th>
                      <th className="py-3 px-4">Cód. Interno</th>
                      <th className="py-3 px-4">Produto</th>
                      <th className="py-3 px-4 text-right">Preço Méd.</th>
                      <th className="py-3 px-4 text-right">Encom.</th>
                      <th className="py-3 px-4 text-right">Prod.</th>
                      <th className="py-3 px-4 text-right">Exped.</th>
                      <th className="py-3 px-4 text-right">Entreg.</th>
                      <th className="py-3 px-4 text-right">Devolv.</th>
                      <th className="py-3 px-4 text-right">Val. Entregue</th>
                      <th className="py-3 px-4 text-right">Val. Líquido</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5DFD5] text-sm">
                    {dataset.primaveraRows.map((row) => (
                      <tr
                        key={row.productId}
                        className="hover:bg-[#FAF8F5] transition-colors"
                      >
                        <td className="py-3 px-4 font-mono tabular-nums text-xs font-semibold text-[#9A4D16] whitespace-nowrap">
                          {row.primaveraRef}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#6A5B50] whitespace-nowrap">
                          {row.internalCode}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-[#231A14]">
                            {row.productName}
                          </p>
                          <p className="text-[11px] text-[#6A5B50]">
                            {row.category} · {row.unit}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#6A5B50] whitespace-nowrap">
                          {formatCurrencyCVE(row.unitPriceCVE)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                          {formatProductionQty(row.orderedQty)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                          {formatProductionQty(row.producedQty)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                          {formatProductionQty(row.dispatchedQty)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#15803D] font-medium">
                          {formatProductionQty(row.deliveredQty)}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums ${
                            row.returnedQty > 0
                              ? 'text-[#B91C1C] font-medium'
                              : 'text-[#6A5B50]'
                          }`}
                        >
                          {formatProductionQty(row.returnedQty)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#6A5B50] whitespace-nowrap">
                          {formatCurrencyCVE(row.deliveredValueCVE)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#231A14] whitespace-nowrap">
                          {formatCurrencyCVE(row.netBillableValueCVE)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-[#DCD4C8] bg-[#FAF8F5] text-sm font-semibold text-[#231A14]">
                      <td colSpan={4} className="py-3 px-4">
                        Total consolidado ({dataset.primaveraRows.length}{' '}
                        referências)
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatProductionQty(summary.totalOrderedQty)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatProductionQty(summary.totalProducedQty)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatProductionQty(summary.totalDispatchedQty)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#15803D]">
                        {formatProductionQty(summary.totalDeliveredQty)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#B91C1C]">
                        {formatProductionQty(summary.totalReturnedQty)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatCurrencyCVE(summary.deliveredValueCVE)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#9A4D16] whitespace-nowrap">
                        {formatCurrencyCVE(summary.netBillableValueCVE)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          )}

          {/* TAB 5: DESVIOS & DEVOLUÇÕES */}
          {activeTab === 'desvios' && (
            <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E5DFD5] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#231A14]">
                    Registo Unificado de Desvios e Devoluções
                  </h2>
                  <p className="text-xs text-[#6A5B50] mt-0.5">
                    Ocorrências auditadas desde a folha de produção até à
                    conferência e devolução no cliente
                  </p>
                </div>
                <span className="text-xs text-[#6A5B50]">
                  {dataset.divergenceRows.length} ocorrência(s)
                </span>
              </div>

              {dataset.divergenceRows.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#6A5B50]">
                  Sem desvios, anulações ou devoluções registadas para os filtros
                  atuais.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                        <th className="py-3 px-4">Etapa</th>
                        <th className="py-3 px-4">Código</th>
                        <th className="py-3 px-4">Data</th>
                        <th className="py-3 px-4">Cliente / Âmbito</th>
                        <th className="py-3 px-4">Estado / Motivo</th>
                        <th className="py-3 px-4">Resumo</th>
                        <th className="py-3 px-4 text-right">Impacto Qtd</th>
                        <th className="py-3 px-4 text-right">Valor (CVE)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5DFD5] text-sm">
                      {dataset.divergenceRows.map((row) => (
                        <tr
                          key={row.id}
                          className="hover:bg-[#FAF8F5] transition-colors"
                        >
                          <td className="py-3 px-4 font-medium text-[#9A4D16] whitespace-nowrap">
                            {row.sourceLabel}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-xs font-medium text-[#231A14] whitespace-nowrap">
                            {row.code}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#6A5B50] whitespace-nowrap">
                            {row.date}
                          </td>
                          <td className="py-3 px-4">
                            <p className="text-[#231A14] font-medium">
                              {row.clientName}
                            </p>
                            <p className="text-[11px] text-[#6A5B50]">
                              {row.route}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-xs font-medium text-[#B91C1C]">
                            <span className="inline-flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>{row.statusLabel}</span>
                            </span>
                          </td>
                          <td className="py-3 px-4 text-xs text-[#52453B] max-w-xs">
                            {row.summary}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                            {formatProductionQty(row.impactQty)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14] whitespace-nowrap">
                            {row.impactValueCVE > 0
                              ? formatCurrencyCVE(row.impactValueCVE)
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
