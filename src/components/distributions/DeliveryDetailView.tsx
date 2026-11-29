import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  Minus,
  Phone,
  Plus,
  ShieldAlert,
  Truck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  DELIVERY_DIVERGENCE_REASONS,
  DELIVERY_DIVERGENCE_REASON_LABELS,
  DELIVERY_STATUS_LABELS,
  DeliveryDivergenceReason,
  DeliveryItemRecord,
  DeliveryLineRecordInput,
  DeliveryRecord,
  isDeliveryActive,
  isDeliveryConcluded,
  ORDER_SHIFT_LABELS,
} from '../../types/bakery';
import {
  computePendingQty,
  evaluateDeliveryOutcome,
  formatDateTimeLabel,
} from '../../utils/delivery';
import {formatProductionQty} from '../../utils/production';
import {normalizeProductionQty, unitAllowsDecimals} from '../../utils/validation';
import {getDeliveryStatusTone} from './deliveryStyles';

interface DeliveryDetailViewProps {
  delivery: DeliveryRecord;
  items: DeliveryItemRecord[];
  // Departure editor (`preparacao`)
  depDistributorName: string;
  depAt: string;
  depNotes: string;
  depError: string;
  depSaving: boolean;
  onChangeDepDistributorName: (value: string) => void;
  onChangeDepAt: (value: string) => void;
  onChangeDepNotes: (value: string) => void;
  onConfirmDeparture: () => void;
  // Outcome form (`em_distribuicao` / `entrega_parcial`)
  outDistributorName: string;
  outDeliveredAt: string;
  outReceivedBy: string;
  outNotes: string;
  outOverLimitAuth: boolean;
  outOverLimitJustification: string;
  outLines: DeliveryLineRecordInput[];
  outError: string;
  outSaving: boolean;
  confirmConclusionOpen: boolean;
  onChangeOutDistributorName: (value: string) => void;
  onChangeOutDeliveredAt: (value: string) => void;
  onChangeOutReceivedBy: (value: string) => void;
  onChangeOutNotes: (value: string) => void;
  onChangeOutOverLimitAuth: (value: boolean) => void;
  onChangeOutOverLimitJustification: (value: string) => void;
  onUpdateOutLine: (
    itemId: string,
    patch: Partial<DeliveryLineRecordInput>
  ) => void;
  onConfirmAllAsDispatched: () => void;
  onRequestOutcome: (mode: 'parcial' | 'concluir') => void;
  onCloseConfirmConclusion: () => void;
  // Navigation & modals
  onBack: () => void;
  onOpenInterrupt: () => void;
  onOpenCorrection: () => void;
}

export function DeliveryDetailView({
  delivery,
  items,
  depDistributorName,
  depAt,
  depNotes,
  depError,
  depSaving,
  onChangeDepDistributorName,
  onChangeDepAt,
  onChangeDepNotes,
  onConfirmDeparture,
  outDistributorName,
  outDeliveredAt,
  outReceivedBy,
  outNotes,
  outOverLimitAuth,
  outOverLimitJustification,
  outLines,
  outError,
  outSaving,
  confirmConclusionOpen,
  onChangeOutDistributorName,
  onChangeOutDeliveredAt,
  onChangeOutReceivedBy,
  onChangeOutNotes,
  onChangeOutOverLimitAuth,
  onChangeOutOverLimitJustification,
  onUpdateOutLine,
  onConfirmAllAsDispatched,
  onRequestOutcome,
  onCloseConfirmConclusion,
  onBack,
  onOpenInterrupt,
  onOpenCorrection,
}: DeliveryDetailViewProps) {
  const isConcluded = isDeliveryConcluded(delivery.status);
  const isActive = isDeliveryActive(delivery.status);
  const isInterrupted = delivery.status === 'distribuicao_interrompida';
  const canRecordOutcome =
    delivery.status === 'em_distribuicao' ||
    delivery.status === 'entrega_parcial';

  const anyOverLimitInForm = outLines.some(
    (line) => line.deliveredQty > line.dispatchedQty
  );

  const activePreview =
    outLines.length > 0
      ? evaluateDeliveryOutcome(
          outLines,
          outOverLimitAuth || anyOverLimitInForm,
          'concluir'
        )
      : null;

  const stepLineQty = (line: DeliveryLineRecordInput, delta: number) => {
    const step = unitAllowsDecimals(line.unit) ? 0.5 : 1;
    const nextQty = Math.max(
      0,
      normalizeProductionQty(line.deliveredQty + delta * step, line.unit)
    );
    onUpdateOutLine(line.itemId, {
      deliveredQty: nextQty,
      isRecorded: true,
    });
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-sm font-medium text-[#231A14] inline-flex items-center gap-2 self-start whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 text-[#6A5B50]" />
          Voltar ao Painel de Distribuição
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`px-3 py-1.5 rounded-md border text-xs font-semibold whitespace-nowrap ${getDeliveryStatusTone(
              delivery.status
            )}`}
          >
            {DELIVERY_STATUS_LABELS[delivery.status]}
          </span>

          {isActive && (
            <button
              type="button"
              onClick={onOpenInterrupt}
              className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-xs font-semibold text-[#B91C1C] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <XCircle className="w-4 h-4" />
              Interromper Distribuição
            </button>
          )}

          {isConcluded && (
            <button
              type="button"
              onClick={onOpenCorrection}
              className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-semibold text-[#231A14] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShieldAlert className="w-4 h-4 text-[#9A4D16]" />
              Registar Correção Auditada
            </button>
          )}
        </div>
      </div>

      {/* Header & Client Summary */}
      <section className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b border-[#E5DFD5]">
          <div className="min-w-0">
            <p className="font-mono tabular-nums text-xs text-[#9A4D16] font-semibold">
              {delivery.code} · Guia {delivery.deliveryNoteCode} · Enc.{' '}
              {delivery.orderCode}
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-[#231A14] mt-1">
              {delivery.clientName}
            </h1>
            <p className="text-xs text-[#6A5B50] mt-1">
              {delivery.clientCode ? (
                <>
                  <span className="font-mono tabular-nums">
                    {delivery.clientCode}
                  </span>
                  {' · '}
                </>
              ) : null}
              <span className="font-mono tabular-nums">{delivery.orderDate}</span>
              {` · Turno ${ORDER_SHIFT_LABELS[delivery.shift]}`}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 sm:gap-6 text-right shrink-0">
            <div>
              <p className="text-[11px] text-[#6A5B50]">Expedido</p>
              <p className="font-mono tabular-nums text-lg font-semibold text-[#231A14]">
                {formatProductionQty(delivery.totalDispatchedQty)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#6A5B50]">Entregue</p>
              <p className="font-mono tabular-nums text-lg font-semibold text-[#15803D]">
                {formatProductionQty(delivery.totalDeliveredQty)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#6A5B50]">Pendente</p>
              <p className="font-mono tabular-nums text-lg font-semibold text-[#B45309]">
                {formatProductionQty(delivery.totalPendingQty)}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="flex items-start gap-2">
            <MapPin className="w-4 h-4 text-[#9A4D16] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[#231A14]">
                {delivery.route}
                {delivery.clientZone ? ` · ${delivery.clientZone}` : ''}
              </p>
              <p className="text-[#6A5B50] mt-0.5">
                {delivery.clientAddress || 'Morada não indicada'}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2">
            <Phone className="w-4 h-4 text-[#9A4D16] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[#231A14]">Contacto Cliente</p>
              {delivery.clientContact ? (
                <a
                  href={`tel:${delivery.clientContact}`}
                  className="text-[#9A4D16] underline font-mono tabular-nums mt-0.5 inline-block"
                >
                  {delivery.clientContact}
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
              <p className="text-[#6A5B50] mt-0.5">{delivery.distributorName}</p>
            </div>
          </div>

          <div className="flex items-start gap-2">
            <Clock className="w-4 h-4 text-[#9A4D16] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[#231A14]">Saída / Entrega</p>
              <p className="text-[#6A5B50] mt-0.5 font-mono tabular-nums">
                Saída: {formatDateTimeLabel(delivery.departedAt)}
              </p>
              {delivery.deliveredAt && (
                <p className="text-[#6A5B50] font-mono tabular-nums">
                  Entrega: {formatDateTimeLabel(delivery.deliveredAt)}
                </p>
              )}
            </div>
          </div>
        </div>

        {delivery.hasDivergence && delivery.divergenceSummary && (
          <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Divergência registada</p>
              <p className="mt-0.5">{delivery.divergenceSummary}</p>
            </div>
          </div>
        )}

        {isInterrupted && delivery.interruptionReason && (
          <div className="p-3 rounded-lg bg-[#F3EFE9] border border-[#DCD4C8] text-xs text-[#231A14]">
            <p className="font-semibold">
              Distribuição interrompida — motivo registado:
            </p>
            <p className="mt-0.5 text-[#52453B]">
              {delivery.interruptionReason}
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
                  {delivery.receivedBy}
                </strong>{' '}
                em{' '}
                <span className="font-mono tabular-nums">
                  {formatDateTimeLabel(delivery.deliveredAt)}
                </span>
                .
                {delivery.correctionCount > 0 &&
                  ` Correções auditadas: ${delivery.correctionCount} (última por ${delivery.lastCorrectedBy}: ${delivery.lastCorrectionReason}).`}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* STEP 1: Confirm departure when in `preparacao` */}
      {delivery.status === 'preparacao' && (
        <section className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[#231A14]">
              Confirmar Saída da Padaria
            </h2>
            <p className="text-xs text-[#6A5B50] mt-0.5">
              Confirme o distribuidor e a hora de saída para iniciar o percurso
              de entrega.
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
                onChange={(e) => onChangeDepDistributorName(e.target.value)}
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
                onChange={(e) => onChangeDepAt(e.target.value)}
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
              onChange={(e) => onChangeDepNotes(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
              placeholder="Ex.: Carga conferida à porta da expedição..."
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={depSaving}
              onClick={onConfirmDeparture}
              className="min-h-[48px] px-5 py-2.5 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <Truck className="w-4 h-4" />
              {depSaving
                ? 'A confirmar saída...'
                : 'Confirmar Saída para Distribuição'}
            </button>
          </div>
        </section>
      )}

      {/* STEP 2: Delivery Execution Form (`em_distribuicao` / `entrega_parcial`) */}
      {canRecordOutcome && (
        <section className="space-y-5">
          <div className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
            <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5DFD5]">
              <div>
                <h2 className="text-base font-semibold text-[#231A14]">
                  Registo de Entrega por Artigo
                </h2>
                <p className="text-xs text-[#6A5B50] mt-0.5">
                  Confirme as quantidades entregues ao cliente. Diferenças para
                  menos exigem motivo; quantidades pendentes permanecem em
                  aberto e não contam como devolução.
                </p>
              </div>

              <button
                type="button"
                onClick={onConfirmAllAsDispatched}
                className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] hover:bg-[#F3EFE9] text-xs font-semibold text-[#231A14] whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
              >
                Confirmar Tudo Igual ao Expedido
              </button>
            </div>

            {outLines.length === 0 ? (
              <div className="p-6 text-center text-sm text-[#6A5B50]">
                A sincronizar artigos da distribuição...
              </div>
            ) : (
              <div className="divide-y divide-[#E5DFD5]">
                {outLines.map((line) => {
                  const itemMeta = items.find((i) => i.id === line.itemId);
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
                      className={`p-5 space-y-3 ${
                        isOver
                          ? 'bg-[#FFFBEB]/45'
                          : isShortfall
                            ? 'bg-[#FEF2F2]/40'
                            : 'bg-white'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-[#6A5B50]">
                            <span>{itemMeta?.internalCode || '—'}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Primavera: {itemMeta?.primaveraRef || '—'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{line.unit}</span>
                          </div>
                          <p className="text-sm sm:text-base font-semibold text-[#231A14] mt-0.5">
                            {line.productName}
                          </p>
                        </div>

                        <label className="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-lg border border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#231A14] cursor-pointer self-start whitespace-nowrap shrink-0">
                          <input
                            type="checkbox"
                            checked={line.isRecorded}
                            onChange={(e) =>
                              onUpdateOutLine(line.itemId, {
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
                              className="min-w-[44px] min-h-[44px] rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] flex items-center justify-center text-[#231A14] shrink-0 cursor-pointer"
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
                                onUpdateOutLine(line.itemId, {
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
                              className="min-w-[44px] min-h-[44px] rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] flex items-center justify-center text-[#231A14] shrink-0 cursor-pointer"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateOutLine(line.itemId, {
                                  deliveredQty: line.dispatchedQty,
                                  isRecorded: true,
                                  divergenceReason: '',
                                })
                              }
                              className="min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-medium text-[#231A14] whitespace-nowrap shrink-0 cursor-pointer"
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
                                onUpdateOutLine(line.itemId, {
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
                                onUpdateOutLine(line.itemId, {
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
                          Quantidade acima do expedido (
                          <span className="font-mono tabular-nums">
                            {formatProductionQty(line.dispatchedQty)}
                          </span>{' '}
                          {line.unit}). Requer autorização excecional e
                          justificação abaixo.
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Reception Metadata & Actions */}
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
                  onChange={(e) => onChangeOutDistributorName(e.target.value)}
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
                  onChange={(e) => onChangeOutDeliveredAt(e.target.value)}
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
                  onChange={(e) => onChangeOutReceivedBy(e.target.value)}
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
                onChange={(e) => onChangeOutNotes(e.target.value)}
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
                    onChange={(e) =>
                      onChangeOutOverLimitAuth(e.target.checked)
                    }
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
                      onChangeOutOverLimitJustification(e.target.value)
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
                  Confirmar conclusão da entrega {delivery.code}?
                </p>
                <p className="text-xs text-[#52453B]">
                  Total entregue:{' '}
                  <strong className="font-mono tabular-nums text-[#231A14]">
                    {formatProductionQty(activePreview.totalDeliveredQty)}
                  </strong>{' '}
                  · Pendente:{' '}
                  <strong className="font-mono tabular-nums text-[#231A14]">
                    {formatProductionQty(activePreview.totalPendingQty)}
                  </strong>{' '}
                  · Estado final:{' '}
                  <strong className="text-[#231A14]">
                    {DELIVERY_STATUS_LABELS[activePreview.status]}
                  </strong>{' '}
                  · Recebedor:{' '}
                  <strong className="text-[#231A14]">{outReceivedBy}</strong>.
                  Após concluir, alterações só poderão ser feitas por correção
                  auditada.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={outSaving}
                    onClick={() => onRequestOutcome('concluir')}
                    className="min-h-[44px] px-4 py-2 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {outSaving ? 'A gravar...' : 'Sim, Confirmar Conclusão'}
                  </button>
                  <button
                    type="button"
                    disabled={outSaving}
                    onClick={onCloseConfirmConclusion}
                    className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#FAF8F5] text-xs font-medium text-[#231A14] whitespace-nowrap shrink-0 cursor-pointer"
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
                onClick={() => onRequestOutcome('parcial')}
                className="min-h-[48px] px-5 py-2.5 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-sm font-semibold text-[#231A14] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                Registar Entrega Parcial
              </button>
              <button
                type="button"
                disabled={outSaving}
                onClick={() => onRequestOutcome('concluir')}
                className="min-h-[48px] px-6 py-2.5 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <UserCheck className="w-4 h-4" />
                Concluir Entrega
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Read-only Item Breakdown */}
      {(delivery.status === 'preparacao' || isConcluded || isInterrupted) && (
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
                {items.map((it) => (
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
        <ul className="space-y-1.5 text-xs text-[#6A5B50] font-mono tabular-nums">
          {delivery.auditTrail.map((entry, idx) => (
            <li key={idx} className="leading-relaxed">
              {entry}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
