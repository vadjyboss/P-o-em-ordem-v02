import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  History,
  Info,
  RotateCcw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  ClientRecord,
  CONFERENCE_STATUS_LABELS,
  CONFERENCE_STATUS_LIST,
  ConferenceRectifyInput,
  ConferenceRowSummary,
  ConferenceSaveInput,
  ConferenceStatus,
  DELIVERY_STATUS_LABELS,
  DeliveryConferenceItemRecord,
  DeliveryConferenceRecord,
  DeliveryItemRecord,
  DeliveryRecord,
  isConferenceConfirmed,
  RETURN_REASON_LABELS,
  RETURN_REASON_LIST,
  RETURN_STATUS_LABELS,
  ReturnCreateInput,
  ReturnItemRecord,
  ReturnReason,
  ReturnRecord,
  ReturnRectifyInput,
  ReturnStatus,
} from '../types/bakery';
import {buildConferenceRowSummaries} from '../utils/conference';
import {formatDateTimeLabel} from '../utils/delivery';
import {formatProductionQty} from '../utils/production';
import {getDeliveryStatusTone} from './distributions/deliveryStyles';
import {ConferenceDetailView} from './conferences/ConferenceDetailView';
import {
  getConferenceStatusTone,
  getReturnReasonTone,
  getReturnStatusTone,
} from './conferences/conferenceStyles';
import {ReturnModal} from './conferences/ReturnModal';
import {ReturnRectifyModal} from './conferences/ReturnRectifyModal';

interface ConferencesViewProps {
  clients: ClientRecord[];
  deliveries: DeliveryRecord[];
  deliveryItems: DeliveryItemRecord[];
  conferences: DeliveryConferenceRecord[];
  conferenceItems: DeliveryConferenceItemRecord[];
  returns: ReturnRecord[];
  returnItems: ReturnItemRecord[];
  userDisplayName: string;
  loading: boolean;
  onSaveOrConfirmConference: (
    delivery: DeliveryRecord,
    existingConference: DeliveryConferenceRecord | null,
    allConferenceItems: DeliveryConferenceItemRecord[],
    input: ConferenceSaveInput,
    mode: 'draft' | 'confirm'
  ) => Promise<{conferenceId: string; status: Exclude<ConferenceStatus, 'pendente'>}>;
  onRectifyConference: (
    conference: DeliveryConferenceRecord,
    allConferenceItems: DeliveryConferenceItemRecord[],
    delivery: DeliveryRecord,
    input: ConferenceRectifyInput
  ) => Promise<Exclude<ConferenceStatus, 'pendente'>>;
  onCreateReturn: (
    delivery: DeliveryRecord,
    input: ReturnCreateInput
  ) => Promise<string>;
  onRectifyReturn: (
    returnRecord: ReturnRecord,
    input: ReturnRectifyInput
  ) => Promise<ReturnStatus>;
}

type MainSectionTab = 'conferencias' | 'historico';
type HistoryCategoryFilter =
  | 'todos'
  | 'conferencias_concluidas'
  | 'com_divergencia'
  | 'retificacoes'
  | 'devolucoes';

export function ConferencesView({
  deliveries,
  deliveryItems,
  conferences,
  conferenceItems,
  returns,
  returnItems,
  userDisplayName,
  loading,
  onSaveOrConfirmConference,
  onRectifyConference,
  onCreateReturn,
  onRectifyReturn,
}: ConferencesViewProps) {
  const [sectionTab, setSectionTab] = useState<MainSectionTab>('conferencias');
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<string | null>(
    null
  );
  const [pendingConferenceRectify, setPendingConferenceRectify] =
    useState(false);

  // Section A filters
  const [searchTerm, setSearchTerm] = useState('');
  const [clientFilter, setClientFilter] = useState('todos');
  const [noteFilter, setNoteFilter] = useState('todas');
  const [routeFilter, setRouteFilter] = useState('todas');
  const [distributorFilter, setDistributorFilter] = useState('todos');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | ConferenceStatus>(
    'todos'
  );

  // Section E history filters
  const [historyFilter, setHistoryFilter] =
    useState<HistoryCategoryFilter>('todos');
  const [historySearch, setHistorySearch] = useState('');
  const [historyReasonFilter, setHistoryReasonFilter] = useState<
    'todos' | ReturnReason
  >('todos');
  const [historyDateFilter, setHistoryDateFilter] = useState('');

  // Return modal state
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnInitialDeliveryId, setReturnInitialDeliveryId] = useState<
    string | null
  >(null);
  const [rectifyingReturnId, setRectifyingReturnId] = useState<string | null>(
    null
  );
  const rectifyingReturn = useMemo(
    () =>
      rectifyingReturnId
        ? (returns.find((r) => r.id === rectifyingReturnId) ?? null)
        : null,
    [returns, rectifyingReturnId]
  );

  const rowSummaries = useMemo(
    () =>
      buildConferenceRowSummaries(
        deliveries,
        deliveryItems,
        conferences,
        conferenceItems,
        returns,
        returnItems
      ),
    [
      deliveries,
      deliveryItems,
      conferences,
      conferenceItems,
      returns,
      returnItems,
    ]
  );

  const uniqueClients = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of deliveries) {
      if (d.clientId && d.clientName) map.set(d.clientId, d.clientName);
    }
    return Array.from(map.entries()).sort((a, b) =>
      a[1].localeCompare(b[1], 'pt')
    );
  }, [deliveries]);

  const uniqueNotes = useMemo(() => {
    const set = new Set<string>();
    for (const d of deliveries) {
      if (d.deliveryNoteCode) set.add(d.deliveryNoteCode);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a, 'pt'));
  }, [deliveries]);

  const uniqueRoutes = useMemo(() => {
    const set = new Set<string>();
    for (const d of deliveries) {
      if (d.route) set.add(d.route);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt'));
  }, [deliveries]);

  const uniqueDistributors = useMemo(() => {
    const set = new Set<string>();
    for (const d of deliveries) {
      if (d.distributorName) set.add(d.distributorName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt'));
  }, [deliveries]);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rowSummaries.filter((row) => {
      const d = row.delivery;
      if (clientFilter !== 'todos' && d.clientId !== clientFilter) return false;
      if (noteFilter !== 'todas' && d.deliveryNoteCode !== noteFilter)
        return false;
      if (routeFilter !== 'todas' && d.route !== routeFilter) return false;
      if (
        distributorFilter !== 'todos' &&
        d.distributorName !== distributorFilter
      ) {
        return false;
      }
      if (dateFilter && d.orderDate !== dateFilter) return false;
      if (statusFilter !== 'todos' && row.effectiveStatus !== statusFilter) {
        return false;
      }
      if (q) {
        const match =
          d.code.toLowerCase().includes(q) ||
          d.deliveryNoteCode.toLowerCase().includes(q) ||
          d.orderCode.toLowerCase().includes(q) ||
          d.clientName.toLowerCase().includes(q) ||
          d.clientCode.toLowerCase().includes(q) ||
          d.route.toLowerCase().includes(q) ||
          d.distributorName.toLowerCase().includes(q) ||
          (row.conference?.code.toLowerCase().includes(q) ?? false);
        if (!match) return false;
      }
      return true;
    });
  }, [
    rowSummaries,
    searchTerm,
    clientFilter,
    noteFilter,
    routeFilter,
    distributorFilter,
    dateFilter,
    statusFilter,
  ]);

  const historyConferences = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return conferences.filter((c) => {
      if (!isConferenceConfirmed(c.status)) return false;
      if (historyFilter === 'devolucoes') return false;
      if (
        historyFilter === 'com_divergencia' &&
        c.status !== 'com_divergencia' &&
        !c.hasDivergence
      ) {
        return false;
      }
      if (
        historyFilter === 'retificacoes' &&
        c.status !== 'retificada' &&
        c.rectificationCount === 0
      ) {
        return false;
      }
      if (historyDateFilter && c.orderDate !== historyDateFilter) return false;
      if (q) {
        const match =
          c.code.toLowerCase().includes(q) ||
          c.deliveryCode.toLowerCase().includes(q) ||
          c.deliveryNoteCode.toLowerCase().includes(q) ||
          c.orderCode.toLowerCase().includes(q) ||
          c.clientName.toLowerCase().includes(q) ||
          c.route.toLowerCase().includes(q) ||
          c.responsibleName.toLowerCase().includes(q) ||
          c.divergenceSummary.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [conferences, historyFilter, historySearch, historyDateFilter]);

  const historyReturns = useMemo(() => {
    if (
      historyFilter === 'conferencias_concluidas' ||
      historyFilter === 'com_divergencia'
    ) {
      return [];
    }
    const q = historySearch.trim().toLowerCase();
    return returns.filter((r) => {
      if (
        historyFilter === 'retificacoes' &&
        r.status !== 'retificada' &&
        r.rectificationCount === 0
      ) {
        return false;
      }
      if (historyReasonFilter !== 'todos' && r.reason !== historyReasonFilter) {
        return false;
      }
      if (historyDateFilter && !r.returnedAt.startsWith(historyDateFilter)) {
        return false;
      }
      if (q) {
        const match =
          r.code.toLowerCase().includes(q) ||
          r.deliveryCode.toLowerCase().includes(q) ||
          r.deliveryNoteCode.toLowerCase().includes(q) ||
          r.orderCode.toLowerCase().includes(q) ||
          r.clientName.toLowerCase().includes(q) ||
          r.route.toLowerCase().includes(q) ||
          r.responsibleName.toLowerCase().includes(q) ||
          r.productSummary.toLowerCase().includes(q) ||
          r.notes.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [
    returns,
    historyFilter,
    historyReasonFilter,
    historyDateFilter,
    historySearch,
  ]);

  const summaryByDeliveryId = useMemo(() => {
    const map = new Map<string, ConferenceRowSummary>();
    for (const row of rowSummaries) {
      map.set(row.delivery.id, row);
    }
    return map;
  }, [rowSummaries]);

  const selectedRow = useMemo(
    () =>
      selectedDeliveryId
        ? (rowSummaries.find((r) => r.delivery.id === selectedDeliveryId) ??
          null)
        : null,
    [rowSummaries, selectedDeliveryId]
  );

  const openReturnFor = (deliveryId: string | null) => {
    setReturnInitialDeliveryId(deliveryId);
    setReturnModalOpen(true);
  };

  const openConferenceDetail = (
    deliveryId: string,
    openRectifyModal = false
  ) => {
    setPendingConferenceRectify(openRectifyModal);
    setSelectedDeliveryId(deliveryId);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 bg-white border border-[#E5DFD5] rounded-xl animate-pulse" />
        <div className="h-80 bg-white border border-[#E5DFD5] rounded-xl animate-pulse" />
      </div>
    );
  }

  if (selectedRow) {
    return (
      <>
        <ConferenceDetailView
          row={selectedRow}
          existingConferences={conferences}
          returnItems={returnItems}
          userDisplayName={userDisplayName}
          onBack={() => {
            setPendingConferenceRectify(false);
            setSelectedDeliveryId(null);
          }}
          onSaveOrConfirm={async (row, input, mode) => {
            await onSaveOrConfirmConference(
              row.delivery,
              row.conference,
              row.conferenceItems,
              input,
              mode
            );
          }}
          onRectify={async (row, input) => {
            if (!row.conference) return;
            await onRectifyConference(
              row.conference,
              row.conferenceItems,
              row.delivery,
              input
            );
          }}
          onOpenReturnModal={(deliveryId) => openReturnFor(deliveryId)}
          onOpenRectifyReturnModal={(ret) => setRectifyingReturnId(ret.id)}
          initialRectifyOpen={pendingConferenceRectify}
          onConsumeInitialRectify={() => setPendingConferenceRectify(false)}
        />

        <ReturnModal
          open={returnModalOpen}
          deliveries={deliveries}
          deliveryItems={deliveryItems}
          conferences={conferences}
          existingReturns={returns}
          initialDeliveryId={returnInitialDeliveryId}
          userDisplayName={userDisplayName}
          onClose={() => setReturnModalOpen(false)}
          onSubmitReturn={onCreateReturn}
        />

        <ReturnRectifyModal
          open={Boolean(rectifyingReturn)}
          returnRecord={rectifyingReturn}
          returnItems={returnItems}
          deliveryItems={deliveryItems}
          userDisplayName={userDisplayName}
          onClose={() => setRectifyingReturnId(null)}
          onSubmitRectify={onRectifyReturn}
        />
      </>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#231A14] tracking-tight">
            Conferência e Devoluções
          </h1>
          <p className="text-sm text-[#6A5B50] mt-1">
            Validação operacional entre expedido, entregue e devolvido por
            distribuição, guia, encomenda e cliente.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openReturnFor(null)}
          className="min-h-[44px] px-4 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <RotateCcw className="w-4 h-4" />
          Registar Devolução
        </button>
      </div>

      {/* Operational / Non-Fiscal Disclaimer */}
      <div className="flex items-start gap-2.5 p-3.5 rounded-xl border border-[#DCD4C8] bg-[#FAF8F5] text-xs text-[#52453B]">
        <Info className="w-4 h-4 text-[#9A4D16] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Módulo operacional interno:</strong> Os registos de
          conferência e devolução não criam movimentos de stock no ERP Primavera
          e não substituem documentos fiscais oficiais.
        </p>
      </div>

      {/* View Switcher Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E5DFD5] pb-3">
        <button
          type="button"
          onClick={() => setSectionTab('conferencias')}
          className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            sectionTab === 'conferencias'
              ? 'bg-[#231A14] text-[#F9F7F4]'
              : 'bg-white border border-[#DCD4C8] text-[#231A14] hover:bg-[#F3EFE9]'
          }`}
        >
          <ClipboardCheck className="w-4 h-4" />
          Conferências por Distribuição
          <span className="font-mono tabular-nums text-xs opacity-80">
            ({rowSummaries.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSectionTab('historico')}
          className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            sectionTab === 'historico'
              ? 'bg-[#231A14] text-[#F9F7F4]'
              : 'bg-white border border-[#DCD4C8] text-[#231A14] hover:bg-[#F3EFE9]'
          }`}
        >
          <History className="w-4 h-4" />
          Histórico de Conferências e Devoluções
          <span className="font-mono tabular-nums text-xs opacity-80">
            (
            {conferences.filter((c) => isConferenceConfirmed(c.status)).length +
              returns.length}
            )
          </span>
        </button>
      </div>

      {sectionTab === 'conferencias' ? (
        <div className="space-y-4">
          {/* Section A Filters */}
          <section className="bg-white border border-[#E5DFD5] rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-7 gap-3">
              <div className="md:col-span-2 relative">
                <Search className="w-4 h-4 text-[#6A5B50] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Pesquisar distribuição, guia, cliente, rota..."
                  className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
                />
              </div>

              <select
                aria-label="Filtrar por cliente"
                value={clientFilter}
                onChange={(e) => setClientFilter(e.target.value)}
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-white text-xs text-[#231A14]"
              >
                <option value="todos">Todos os clientes</option>
                {uniqueClients.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por guia"
                value={noteFilter}
                onChange={(e) => setNoteFilter(e.target.value)}
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-white text-xs text-[#231A14]"
              >
                <option value="todas">Todas as guias</option>
                {uniqueNotes.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por rota"
                value={routeFilter}
                onChange={(e) => setRouteFilter(e.target.value)}
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-white text-xs text-[#231A14]"
              >
                <option value="todas">Todas as rotas</option>
                {uniqueRoutes.map((route) => (
                  <option key={route} value={route}>
                    {route}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por distribuidor"
                value={distributorFilter}
                onChange={(e) => setDistributorFilter(e.target.value)}
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-white text-xs text-[#231A14]"
              >
                <option value="todos">Todos distribuidores</option>
                {uniqueDistributors.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por estado da conferência"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as 'todos' | ConferenceStatus
                  )
                }
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-white text-xs text-[#231A14]"
              >
                <option value="todos">Todos os estados</option>
                {CONFERENCE_STATUS_LIST.map((s) => (
                  <option key={s} value={s}>
                    {CONFERENCE_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <label className="text-xs text-[#6A5B50]">Data:</label>
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#DCD4C8] bg-white font-mono text-xs text-[#231A14]"
                />
                {dateFilter && (
                  <button
                    type="button"
                    onClick={() => setDateFilter('')}
                    className="text-xs text-[#9A4D16] hover:underline cursor-pointer"
                  >
                    Limpar data
                  </button>
                )}
              </div>

              <span className="font-mono tabular-nums text-xs text-[#6A5B50]">
                {filteredRows.length} de {rowSummaries.length} distribuições
              </span>
            </div>
          </section>

          {/* Section A Table */}
          <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
            {filteredRows.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#6A5B50]">
                Nenhuma distribuição encontrada com os filtros atuais.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                      <th className="py-3 px-4">Distribuição / Guia</th>
                      <th className="py-3 px-4">Cliente / Rota</th>
                      <th className="py-3 px-4">Distribuidor</th>
                      <th className="py-3 px-4">Data</th>
                      <th className="py-3 px-4 text-right">Expedido</th>
                      <th className="py-3 px-4 text-right">Entregue</th>
                      <th className="py-3 px-4 text-right">Pendente</th>
                      <th className="py-3 px-4 text-right">Devolvido</th>
                      <th className="py-3 px-4">Estado Conferência</th>
                      <th className="py-3 px-4 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5DFD5] text-sm">
                    {filteredRows.map((row) => {
                      const d = row.delivery;
                      return (
                        <tr
                          key={d.id}
                          className="hover:bg-[#FAF8F5] transition-colors"
                        >
                          <td className="py-3 px-4 whitespace-nowrap">
                            <p className="font-mono text-xs font-semibold text-[#231A14]">
                              {d.code}
                            </p>
                            <p className="font-mono text-[11px] text-[#6A5B50]">
                              Guia {d.deliveryNoteCode}
                              {row.conference
                                ? ` · ${row.conference.code}`
                                : ''}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-[#231A14]">
                              {d.clientName}
                            </p>
                            <p className="text-xs text-[#6A5B50]">{d.route}</p>
                          </td>
                          <td className="py-3 px-4 text-xs text-[#231A14] whitespace-nowrap">
                            <p>{d.distributorName}</p>
                            <span
                              className={`inline-block mt-1 px-2 py-0.5 rounded border text-[10px] font-medium ${getDeliveryStatusTone(
                                d.status
                              )}`}
                            >
                              {DELIVERY_STATUS_LABELS[d.status]}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-[#6A5B50] whitespace-nowrap">
                            {d.orderDate}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                            {formatProductionQty(row.totalDispatchedQty)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#15803D]">
                            {formatProductionQty(row.totalDeliveredQty)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#B45309]">
                            {formatProductionQty(row.totalPendingQty)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#9A4D16]">
                            {formatProductionQty(row.totalReturnedQty)}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`inline-block px-2.5 py-1 rounded-md border text-xs font-semibold ${getConferenceStatusTone(
                                row.effectiveStatus
                              )}`}
                            >
                              {CONFERENCE_STATUS_LABELS[row.effectiveStatus]}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => openConferenceDetail(d.id, false)}
                                className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-semibold text-[#231A14] cursor-pointer"
                              >
                                {row.conference ? 'Abrir' : 'Conferir'}
                              </button>
                              {row.conference &&
                                isConferenceConfirmed(row.effectiveStatus) && (
                                  <button
                                    type="button"
                                    disabled={!row.canConfirmFinal}
                                    title={
                                      !row.canConfirmFinal
                                        ? row.confirmBlockReason
                                        : 'Retificar conferência (Auditado)'
                                    }
                                    onClick={() =>
                                      openConferenceDetail(d.id, true)
                                    }
                                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#FFF7ED] hover:border-[#9A4D16] text-xs font-semibold text-[#9A4D16] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                  >
                                    <ShieldAlert className="w-3.5 h-3.5" />
                                    Retificar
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
            )}
          </section>
        </div>
      ) : (
        /* Section E: History of Concluded Conferences, Divergences, Rectifications & Returns */
        <div className="space-y-5">
          <section className="bg-white border border-[#E5DFD5] rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="md:col-span-2 relative">
                <Search className="w-4 h-4 text-[#6A5B50] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Pesquisar código, cliente, guia, responsável ou produto..."
                  className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
                />
              </div>

              <select
                aria-label="Filtrar categoria do histórico"
                value={historyFilter}
                onChange={(e) =>
                  setHistoryFilter(e.target.value as HistoryCategoryFilter)
                }
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-white text-xs text-[#231A14]"
              >
                <option value="todos">Todos os registos</option>
                <option value="conferencias_concluidas">
                  Conferências concluídas
                </option>
                <option value="com_divergencia">
                  Conferências com divergências
                </option>
                <option value="retificacoes">Retificações registadas</option>
                <option value="devolucoes">Apenas devoluções</option>
              </select>

              <select
                aria-label="Filtrar motivo de devolução"
                value={historyReasonFilter}
                onChange={(e) =>
                  setHistoryReasonFilter(
                    e.target.value as 'todos' | ReturnReason
                  )
                }
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#DCD4C8] bg-white text-xs text-[#231A14]"
              >
                <option value="todos">Todos motivos devolução</option>
                {RETURN_REASON_LIST.map((r) => (
                  <option key={r} value={r}>
                    {RETURN_REASON_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label className="text-xs text-[#6A5B50]">Data:</label>
              <input
                type="date"
                value={historyDateFilter}
                onChange={(e) => setHistoryDateFilter(e.target.value)}
                className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#DCD4C8] bg-white font-mono text-xs text-[#231A14]"
              />
              {historyDateFilter && (
                <button
                  type="button"
                  onClick={() => setHistoryDateFilter('')}
                  className="text-xs text-[#9A4D16] hover:underline cursor-pointer"
                >
                  Limpar data
                </button>
              )}
            </div>
          </section>

          {/* Concluded / Divergent / Rectified Conferences History */}
          {historyFilter !== 'devolucoes' && (
            <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E5DFD5] flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#231A14]">
                  Conferências Concluídas, Divergências e Retificações
                </h2>
                <span className="font-mono text-xs text-[#6A5B50]">
                  {historyConferences.length} registo(s)
                </span>
              </div>

              {historyConferences.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#6A5B50]">
                  Sem conferências concluídas correspondentes ao filtro.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                        <th className="py-3 px-4">Conferência / Dist.</th>
                        <th className="py-3 px-4">Cliente / Guia</th>
                        <th className="py-3 px-4">Responsável / Data</th>
                        <th className="py-3 px-4 text-right">Expedido</th>
                        <th className="py-3 px-4 text-right">Entregue</th>
                        <th className="py-3 px-4 text-right">Devolvido</th>
                        <th className="py-3 px-4">Estado / Ocorrência</th>
                        <th className="py-3 px-4 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5DFD5] text-sm">
                      {historyConferences.map((conf) => (
                        <tr key={conf.id} className="hover:bg-[#FAF8F5]">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <p className="font-mono text-xs font-semibold text-[#231A14]">
                              {conf.code}
                            </p>
                            <p className="font-mono text-[11px] text-[#6A5B50]">
                              {conf.deliveryCode}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-[#231A14]">
                              {conf.clientName}
                            </p>
                            <p className="text-xs text-[#6A5B50]">
                              Guia {conf.deliveryNoteCode} · {conf.route}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <p className="font-medium text-[#231A14]">
                              {conf.responsibleName}
                            </p>
                            <p className="font-mono text-[11px] text-[#6A5B50]">
                              {formatDateTimeLabel(conf.conferredAt)}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">
                            {formatProductionQty(conf.totalDispatchedQty)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#15803D]">
                            {formatProductionQty(conf.totalDeliveredQty)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-[#9A4D16]">
                            {formatProductionQty(conf.totalReturnedQty)}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <span
                              className={`inline-block px-2 py-0.5 rounded border font-semibold ${getConferenceStatusTone(
                                conf.status
                              )}`}
                            >
                              {CONFERENCE_STATUS_LABELS[conf.status]}
                            </span>
                            {conf.rectificationCount > 0 && (
                              <p className="text-[11px] text-[#9A4D16] mt-1">
                                Retificação #{conf.rectificationCount} por{' '}
                                {conf.lastRectifiedBy}:{' '}
                                {conf.lastRectificationReason}
                              </p>
                            )}
                            {conf.hasDivergence && conf.divergenceSummary && (
                              <p className="text-[11px] text-[#B91C1C] mt-1 flex items-start gap-1">
                                <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                                <span>{conf.divergenceSummary}</span>
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {(() => {
                              const rowSummary = summaryByDeliveryId.get(
                                conf.deliveryId
                              );
                              const canRectify = Boolean(
                                rowSummary?.canConfirmFinal
                              );
                              return (
                                <div className="flex flex-col items-end gap-1">
                                  <div className="inline-flex items-center justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openConferenceDetail(
                                          conf.deliveryId,
                                          false
                                        )
                                      }
                                      className="min-h-[36px] px-3 py-1 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-semibold text-[#231A14] cursor-pointer"
                                    >
                                      Consultar
                                    </button>
                                    <button
                                      type="button"
                                      disabled={!canRectify}
                                      title={
                                        !canRectify
                                          ? rowSummary?.confirmBlockReason ||
                                            'A distribuição precisa de ser concluída no Stage 5 antes de retificar.'
                                          : 'Abrir retificação auditada da conferência'
                                      }
                                      onClick={() =>
                                        openConferenceDetail(
                                          conf.deliveryId,
                                          true
                                        )
                                      }
                                      className="min-h-[36px] px-3 py-1 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                      <ShieldAlert className="w-3.5 h-3.5" />
                                      Retificar
                                    </button>
                                  </div>
                                  {!canRectify && (
                                    <span className="text-[10px] text-[#B45309]">
                                      Requer entrega concluída (Stage 5)
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Registered Returns History */}
          {(historyFilter === 'todos' ||
            historyFilter === 'devolucoes' ||
            historyFilter === 'retificacoes') && (
            <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E5DFD5] flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#231A14]">
                  Registo Histórico de Devoluções
                </h2>
                <span className="font-mono text-xs text-[#6A5B50]">
                  {historyReturns.length} devolução(ões)
                </span>
              </div>

              {historyReturns.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#6A5B50]">
                  Sem devoluções registadas correspondentes ao filtro.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                        <th className="py-3 px-4">Código / Data</th>
                        <th className="py-3 px-4">Cliente / Guia / Dist.</th>
                        <th className="py-3 px-4">Produtos Devolvidos</th>
                        <th className="py-3 px-4">Estado / Motivo</th>
                        <th className="py-3 px-4">Responsável</th>
                        <th className="py-3 px-4 text-right">Qtd. Total</th>
                        <th className="py-3 px-4 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5DFD5] text-sm">
                      {historyReturns.map((ret) => (
                        <tr key={ret.id} className="hover:bg-[#FAF8F5]">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <p className="font-mono text-xs font-semibold text-[#231A14]">
                              {ret.code}
                            </p>
                            <p className="font-mono text-[11px] text-[#6A5B50]">
                              {formatDateTimeLabel(ret.returnedAt)}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <p className="font-medium text-[#231A14]">
                              {ret.clientName}
                            </p>
                            <p className="font-mono text-[#6A5B50]">
                              Guia {ret.deliveryNoteCode} · {ret.deliveryCode}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-xs text-[#231A14] max-w-xs">
                            {ret.productSummary}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-block px-2 py-0.5 rounded border font-semibold ${getReturnStatusTone(
                                  ret.status
                                )}`}
                              >
                                {RETURN_STATUS_LABELS[ret.status]}
                              </span>
                              <span
                                className={`inline-block px-2 py-0.5 rounded border font-medium ${getReturnReasonTone(
                                  ret.reason
                                )}`}
                              >
                                {RETURN_REASON_LABELS[ret.reason]}
                              </span>
                            </div>
                            {ret.rectificationCount > 0 && (
                              <p className="text-[11px] text-[#9A4D16] mt-1">
                                Retificação #{ret.rectificationCount} por{' '}
                                {ret.lastRectifiedBy}:{' '}
                                {ret.lastRectificationReason}
                              </p>
                            )}
                            {ret.notes && (
                              <p className="text-[#6A5B50] mt-1">{ret.notes}</p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-[#231A14] whitespace-nowrap">
                            {ret.responsibleName}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#9A4D16]">
                            {formatProductionQty(ret.totalReturnedQty)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setRectifyingReturnId(ret.id)}
                              className="min-h-[36px] px-3 py-1 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#FFF7ED] hover:border-[#9A4D16] text-xs font-semibold text-[#9A4D16] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <ShieldAlert className="w-3.5 h-3.5" />
                              Retificar
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      <ReturnModal
        open={returnModalOpen}
        deliveries={deliveries}
        deliveryItems={deliveryItems}
        conferences={conferences}
        existingReturns={returns}
        initialDeliveryId={returnInitialDeliveryId}
        userDisplayName={userDisplayName}
        onClose={() => setReturnModalOpen(false)}
        onSubmitReturn={onCreateReturn}
      />

      <ReturnRectifyModal
        open={Boolean(rectifyingReturn)}
        returnRecord={rectifyingReturn}
        returnItems={returnItems}
        deliveryItems={deliveryItems}
        userDisplayName={userDisplayName}
        onClose={() => setRectifyingReturnId(null)}
        onSubmitRectify={onRectifyReturn}
      />
    </div>
  );
}
