import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  History,
  Info,
  Lock,
  RotateCcw,
  Save,
  ShieldAlert,
} from 'lucide-react';
import {
  CONFERENCE_DIVERGENCE_REASONS,
  CONFERENCE_STATUS_LABELS,
  ConferenceDivergenceReason,
  ConferenceLineInput,
  ConferenceRectifyInput,
  ConferenceRowSummary,
  ConferenceSaveInput,
  DELIVERY_STATUS_LABELS,
  DeliveryConferenceRecord,
  isConferenceConfirmed,
  ORDER_SHIFT_LABELS,
  RETURN_REASON_LABELS,
  RETURN_STATUS_LABELS,
  ReturnItemRecord,
  ReturnRecord,
} from '../../types/bakery';
import {
  computeConferenceLineQuantities,
  evaluateConferenceOutcome,
  suggestNextConferenceCode,
} from '../../utils/conference';
import {formatDateTimeLabel, formatLocalDateTimeInput} from '../../utils/delivery';
import {formatProductionQty} from '../../utils/production';
import {
  normalizeProductionQty,
  unitAllowsDecimals,
  validateConferenceInput,
} from '../../utils/validation';
import {getDeliveryStatusTone} from '../distributions/deliveryStyles';
import {ConferenceRectifyModal} from './ConferenceRectifyModal';
import {
  CONFERENCE_DIVERGENCE_REASON_LABELS,
  getConferenceStatusTone,
  getReturnReasonTone,
  getReturnStatusTone,
} from './conferenceStyles';

interface ConferenceDetailViewProps {
  row: ConferenceRowSummary;
  existingConferences: DeliveryConferenceRecord[];
  returnItems: ReturnItemRecord[];
  userDisplayName: string;
  onBack: () => void;
  onSaveOrConfirm: (
    row: ConferenceRowSummary,
    input: ConferenceSaveInput,
    mode: 'draft' | 'confirm'
  ) => Promise<void>;
  onRectify: (
    row: ConferenceRowSummary,
    input: ConferenceRectifyInput
  ) => Promise<void>;
  onOpenReturnModal: (deliveryId: string) => void;
  onOpenRectifyReturnModal: (ret: ReturnRecord) => void;
  initialRectifyOpen?: boolean;
  onConsumeInitialRectify?: () => void;
}

function buildInitialConferenceLines(
  row: ConferenceRowSummary,
  returnItemsForDelivery: ReturnItemRecord[]
): ConferenceLineInput[] {
  if (row.conferenceItems.length > 0) {
    return row.conferenceItems.map((ci) => ({
      conferenceItemId: ci.id,
      deliveryItemId: ci.deliveryItemId,
      productId: ci.productId,
      internalCode: ci.internalCode,
      primaveraRef: ci.primaveraRef,
      productName: ci.productName,
      category: ci.category,
      unit: ci.unit,
      dispatchedQty: ci.dispatchedQty,
      deliveredQty: ci.deliveredQty,
      returnedQty: ci.returnedQty,
      overLimitAuthorized: ci.overLimitAuthorized,
      divergenceReason: ci.divergenceReason,
      itemNotes: ci.itemNotes,
    }));
  }

  const returnedByDeliveryItemId = new Map<string, number>();
  for (const ri of returnItemsForDelivery) {
    returnedByDeliveryItemId.set(
      ri.deliveryItemId,
      Math.round(
        ((returnedByDeliveryItemId.get(ri.deliveryItemId) ?? 0) +
          ri.returnedQty) *
          100
      ) / 100
    );
  }

  // IMPORTANT: pendingQty is NEVER auto-converted into returnedQty.
  // returnedQty starts at 0 (or sums explicit registered returns for that deliveryItem).
  return row.deliveryItems.map((di) => ({
    deliveryItemId: di.id,
    productId: di.productId,
    internalCode: di.internalCode,
    primaveraRef: di.primaveraRef,
    productName: di.productName,
    category: di.category,
    unit: di.unit,
    dispatchedQty: di.dispatchedQty,
    deliveredQty: di.deliveredQty,
    returnedQty: returnedByDeliveryItemId.get(di.id) ?? 0,
    overLimitAuthorized: false,
    divergenceReason: di.divergenceReason || '',
    itemNotes: di.divergenceNotes || '',
  }));
}

export function ConferenceDetailView({
  row,
  existingConferences,
  returnItems,
  userDisplayName,
  onBack,
  onSaveOrConfirm,
  onRectify,
  onOpenReturnModal,
  onOpenRectifyReturnModal,
  initialRectifyOpen = false,
  onConsumeInitialRectify,
}: ConferenceDetailViewProps) {
  const {delivery, conference} = row;
  const isLocked = isConferenceConfirmed(row.effectiveStatus);

  const deliveryReturnItems = useMemo(
    () => returnItems.filter((ri) => ri.deliveryId === delivery.id),
    [returnItems, delivery.id]
  );

  const [code, setCode] = useState('');
  const [responsibleName, setResponsibleName] = useState('');
  const [conferredAt, setConferredAt] = useState('');
  const [notes, setNotes] = useState('');
  const [overLimitAuthorized, setOverLimitAuthorized] = useState(false);
  const [overLimitJustification, setOverLimitJustification] = useState('');
  const [lines, setLines] = useState<ConferenceLineInput[]>([]);
  const [error, setError] = useState('');
  const [savingMode, setSavingMode] = useState<'draft' | 'confirm' | null>(null);
  const [rectifyOpen, setRectifyOpen] = useState(false);

  useEffect(() => {
    if (conference) {
      setCode(conference.code);
      setResponsibleName(conference.responsibleName || userDisplayName || '');
      setConferredAt(conference.conferredAt || formatLocalDateTimeInput());
      setNotes(conference.notes);
      setOverLimitAuthorized(conference.overLimitAuthorized);
      setOverLimitJustification(conference.overLimitJustification);
    } else {
      setCode(suggestNextConferenceCode(existingConferences));
      setResponsibleName(userDisplayName || '');
      setConferredAt(formatLocalDateTimeInput());
      setNotes('');
      setOverLimitAuthorized(false);
      setOverLimitJustification('');
    }
    setLines(buildInitialConferenceLines(row, deliveryReturnItems));
    setError('');
  }, [
    delivery.id,
    conference,
    row,
    deliveryReturnItems,
    existingConferences,
    userDisplayName,
  ]);

  useEffect(() => {
    if (initialRectifyOpen && isLocked && conference && row.canConfirmFinal) {
      setRectifyOpen(true);
      onConsumeInitialRectify?.();
    } else if (initialRectifyOpen) {
      onConsumeInitialRectify?.();
    }
  }, [
    initialRectifyOpen,
    isLocked,
    conference,
    row.canConfirmFinal,
    onConsumeInitialRectify,
  ]);

  const updateLine = (
    deliveryItemId: string,
    patch: Partial<ConferenceLineInput>
  ) => {
    if (isLocked) return;
    setLines((prev) =>
      prev.map((l) =>
        l.deliveryItemId === deliveryItemId ? {...l, ...patch} : l
      )
    );
    setError('');
  };

  const anyOverLimit = lines.some((l) => {
    const sum = Math.round((l.deliveredQty + l.returnedQty) * 100) / 100;
    return (
      l.deliveredQty > l.dispatchedQty ||
      l.returnedQty > l.dispatchedQty ||
      sum > l.dispatchedQty
    );
  });

  const liveOutcome = useMemo(
    () =>
      lines.length > 0
        ? evaluateConferenceOutcome(
            lines,
            overLimitAuthorized || anyOverLimit,
            'confirm'
          )
        : null,
    [lines, overLimitAuthorized, anyOverLimit]
  );

  const handleAction = async (mode: 'draft' | 'confirm') => {
    if (isLocked) return;

    const payload: ConferenceSaveInput = {
      code,
      responsibleName,
      conferredAt,
      notes,
      overLimitAuthorized: overLimitAuthorized || anyOverLimit,
      overLimitJustification,
      lines: lines.map((l) => {
        const lineOver =
          l.deliveredQty > l.dispatchedQty ||
          l.returnedQty > l.dispatchedQty ||
          Math.round((l.deliveredQty + l.returnedQty) * 100) / 100 >
            l.dispatchedQty;
        return {
          ...l,
          overLimitAuthorized: lineOver && (overLimitAuthorized || anyOverLimit),
        };
      }),
    };

    const errs = validateConferenceInput(
      payload,
      mode,
      delivery.status,
      existingConferences.map((c) => ({id: c.id, code: c.code})),
      conference?.id
    );
    const firstErr = Object.values(errs).find(Boolean);
    if (firstErr) {
      setError(firstErr);
      return;
    }

    setSavingMode(mode);
    setError('');
    try {
      await onSaveOrConfirm(row, payload, mode);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível guardar a conferência.'
      );
    } finally {
      setSavingMode(null);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-sm font-medium text-[#231A14] inline-flex items-center gap-2 self-start whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 text-[#6A5B50]" />
          Voltar às Conferências
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`px-3 py-1.5 rounded-md border text-xs font-semibold whitespace-nowrap ${getConferenceStatusTone(
              row.effectiveStatus
            )}`}
          >
            Conferência: {CONFERENCE_STATUS_LABELS[row.effectiveStatus]}
          </span>
          <span
            className={`px-3 py-1.5 rounded-md border text-xs font-semibold whitespace-nowrap ${getDeliveryStatusTone(
              delivery.status
            )}`}
          >
            Distribuição: {DELIVERY_STATUS_LABELS[delivery.status]}
          </span>
          <button
            type="button"
            onClick={() => onOpenReturnModal(delivery.id)}
            className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-xs font-semibold text-[#231A14] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 text-[#9A4D16]" />
            Registar Devolução
          </button>
          {isLocked && conference && (
            <button
              type="button"
              onClick={() => setRectifyOpen(true)}
              disabled={!row.canConfirmFinal}
              title={
                !row.canConfirmFinal
                  ? row.confirmBlockReason
                  : 'Retificar conferência com trilha de auditoria'
              }
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <ShieldAlert className="w-4 h-4" />
              Retificar Conferência (Auditado)
            </button>
          )}
        </div>
      </div>

      {/* Operational / Non-Fiscal Disclaimer */}
      <div className="flex items-start gap-2.5 p-3.5 rounded-xl border border-[#DCD4C8] bg-[#FAF8F5] text-xs text-[#52453B]">
        <Info className="w-4 h-4 text-[#9A4D16] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Documento operacional interno (não fiscal):</strong> Esta
          conferência e eventuais devoluções associadas destinam-se ao controlo
          logístico interno da Padaria Palácio do Pão. Não substituem
          documentos fiscais nem geram movimentos de stock automáticos no ERP
          Primavera.
        </p>
      </div>

      {/* Stage 5 Eligibility Warning Banner */}
      {!row.canConfirmFinal && (
        <div className="flex items-start gap-3 p-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] text-xs sm:text-sm text-[#92400E]">
          <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">
              {isLocked
                ? 'Retificação auditada bloqueada até conclusão no Stage 5'
                : 'Confirmação final bloqueada até conclusão no Stage 5'}
            </p>
            <p className="text-xs leading-relaxed">
              {row.confirmBlockReason}{' '}
              {isLocked
                ? 'A retificação auditada desta conferência só é permitida após a distribuição estar concluída no Stage 5.'
                : 'Pode preparar e guardar o rascunho da conferência ou registar/retificar devoluções, mas a confirmação final (e posterior retificação auditada) só é permitida após a distribuição estar concluída.'}
            </p>
          </div>
        </div>
      )}

      {/* Post-confirmation Lock Banner */}
      {isLocked && conference && (
        <div className="flex items-start gap-3 p-4 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] text-xs sm:text-sm text-[#166534]">
          <Lock className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">
              Conferência {conference.code} confirmada e bloqueada contra
              edições silenciosas
            </p>
            <p className="text-xs leading-relaxed">
              Confirmada por <strong>{conference.responsibleName}</strong> em{' '}
              <span className="font-mono">
                {formatDateTimeLabel(conference.conferredAt)}
              </span>
              {conference.rectificationCount > 0
                ? ` · Retificada ${conference.rectificationCount} vez(es) (última por ${conference.lastRectifiedBy}: ${conference.lastRectificationReason})`
                : ''}
              . Para ajustar valores após confirmação, utilize o botão
              &ldquo;Retificar Conferência (Auditado)&rdquo;.
            </p>
          </div>
        </div>
      )}

      {/* Distribution Context & Totals Card */}
      <section className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-[#E5DFD5]">
          <div className="min-w-0">
            <p className="font-mono tabular-nums text-xs font-semibold text-[#9A4D16]">
              {code || conference?.code || 'Nova Conferência'} · Dist.{' '}
              {delivery.code} · Guia {delivery.deliveryNoteCode} · Enc.{' '}
              {delivery.orderCode}
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-[#231A14] mt-1">
              {delivery.clientName}
            </h1>
            <p className="text-xs text-[#6A5B50] mt-1">
              {delivery.clientCode ? (
                <>
                  <span className="font-mono">{delivery.clientCode}</span> ·{' '}
                </>
              ) : null}
              {delivery.route} · Data{' '}
              <span className="font-mono">{delivery.orderDate}</span> · Turno{' '}
              {ORDER_SHIFT_LABELS[delivery.shift]} · Distribuidor:{' '}
              <strong>{delivery.distributorName}</strong>
            </p>
          </div>

          {liveOutcome && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-right shrink-0">
              <div>
                <p className="text-[11px] text-[#6A5B50]">Expedido</p>
                <p className="font-mono tabular-nums text-lg font-semibold text-[#231A14]">
                  {formatProductionQty(liveOutcome.totalDispatchedQty)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#6A5B50]">Entregue</p>
                <p className="font-mono tabular-nums text-lg font-semibold text-[#15803D]">
                  {formatProductionQty(liveOutcome.totalDeliveredQty)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#6A5B50]">Devolvido</p>
                <p className="font-mono tabular-nums text-lg font-semibold text-[#9A4D16]">
                  {formatProductionQty(liveOutcome.totalReturnedQty)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#6A5B50]">Pendente</p>
                <p className="font-mono tabular-nums text-lg font-semibold text-[#B45309]">
                  {formatProductionQty(liveOutcome.totalPendingQty)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#6A5B50]">Diferença</p>
                <p
                  className={`font-mono tabular-nums text-lg font-semibold ${
                    liveOutcome.totalDifferenceQty < 0
                      ? 'text-[#B91C1C]'
                      : liveOutcome.totalDifferenceQty > 0
                        ? 'text-[#B45309]'
                        : 'text-[#15803D]'
                  }`}
                >
                  {liveOutcome.totalDifferenceQty > 0
                    ? `+${formatProductionQty(liveOutcome.totalDifferenceQty)}`
                    : formatProductionQty(liveOutcome.totalDifferenceQty)}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Conference Metadata Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#231A14] mb-1.5">
              Código da Conferência
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              disabled={isLocked || Boolean(conference)}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white disabled:bg-[#F3EFE9] font-mono text-sm text-[#231A14]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#231A14] mb-1.5">
              Responsável pela Conferência *
            </label>
            <input
              type="text"
              value={responsibleName}
              onChange={(e) => setResponsibleName(e.target.value)}
              disabled={isLocked}
              placeholder="Nome do conferente"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white disabled:bg-[#F3EFE9] text-sm text-[#231A14]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#231A14] mb-1.5">
              Data e Hora da Conferência *
            </label>
            <input
              type="datetime-local"
              value={conferredAt}
              onChange={(e) => setConferredAt(e.target.value)}
              disabled={isLocked}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white disabled:bg-[#F3EFE9] font-mono text-sm text-[#231A14]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#231A14] mb-1.5">
              Observações da Conferência
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={isLocked}
              placeholder="Notas gerais..."
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white disabled:bg-[#F3EFE9] text-sm text-[#231A14]"
            />
          </div>
        </div>
      </section>

      {/* Product Lines Verification Table */}
      <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5DFD5] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#231A14]">
              Conferência de Produtos da Distribuição
            </h2>
            <p className="text-xs text-[#6A5B50] mt-0.5">
              Quantidades em falta (pendentes) não são assumidas como devolvidas
              — registe devoluções explicitamente apenas quando o produto
              retornar.
            </p>
          </div>
          <span className="font-mono text-xs text-[#6A5B50]">
            {lines.length} artigo(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E5DFD5] bg-[#FAF8F5] text-xs font-medium text-[#6A5B50]">
                <th className="py-3 px-4">Produto</th>
                <th className="py-3 px-4">Ref. Primavera</th>
                <th className="py-3 px-4 text-right">Expedido</th>
                <th className="py-3 px-4 text-right">Entregue</th>
                <th className="py-3 px-4 text-right">Devolvido</th>
                <th className="py-3 px-4 text-right">Pendente</th>
                <th className="py-3 px-4 text-right">Diferença</th>
                <th className="py-3 px-4">Motivo Divergência</th>
                <th className="py-3 px-4">Notas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5DFD5] text-sm">
              {lines.map((line) => {
                const calc = computeConferenceLineQuantities(
                  line.dispatchedQty,
                  line.deliveredQty,
                  line.returnedQty
                );
                const allowDec = unitAllowsDecimals(line.unit);
                const lineOver =
                  calc.deliveredQty > calc.dispatchedQty ||
                  calc.returnedQty > calc.dispatchedQty ||
                  Math.round((calc.deliveredQty + calc.returnedQty) * 100) /
                    100 >
                    calc.dispatchedQty;

                return (
                  <tr key={line.deliveryItemId} className="hover:bg-[#FAF8F5]/70">
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#231A14]">
                        {line.productName}
                      </p>
                      <p className="font-mono text-[11px] text-[#6A5B50]">
                        {line.internalCode} · {line.unit}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#6A5B50] whitespace-nowrap">
                      {line.primaveraRef || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#231A14]">
                      {formatProductionQty(calc.dispatchedQty)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <input
                        type="number"
                        min={0}
                        step={allowDec ? '0.01' : '1'}
                        disabled={isLocked}
                        value={line.deliveredQty}
                        onChange={(e) => {
                          const raw = Number(e.target.value);
                          updateLine(line.deliveryItemId, {
                            deliveredQty: Number.isFinite(raw)
                              ? Math.max(
                                  0,
                                  normalizeProductionQty(raw, line.unit)
                                )
                              : 0,
                          });
                        }}
                        className={`w-24 min-h-[38px] px-2.5 py-1 rounded-md border text-right font-mono tabular-nums text-sm disabled:bg-[#F3EFE9] ${
                          lineOver
                            ? 'border-[#B45309] bg-[#FFFBEB]'
                            : 'border-[#DCD4C8] bg-white'
                        }`}
                      />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <input
                        type="number"
                        min={0}
                        step={allowDec ? '0.01' : '1'}
                        disabled={isLocked}
                        value={line.returnedQty}
                        onChange={(e) => {
                          const raw = Number(e.target.value);
                          updateLine(line.deliveryItemId, {
                            returnedQty: Number.isFinite(raw)
                              ? Math.max(
                                  0,
                                  normalizeProductionQty(raw, line.unit)
                                )
                              : 0,
                          });
                        }}
                        className={`w-24 min-h-[38px] px-2.5 py-1 rounded-md border text-right font-mono tabular-nums text-sm disabled:bg-[#F3EFE9] ${
                          lineOver
                            ? 'border-[#B45309] bg-[#FFFBEB]'
                            : 'border-[#DCD4C8] bg-white'
                        }`}
                      />
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#B45309]">
                      {formatProductionQty(calc.pendingQty)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                        calc.differenceQty < 0
                          ? 'text-[#B91C1C]'
                          : calc.differenceQty > 0
                            ? 'text-[#B45309]'
                            : 'text-[#15803D]'
                      }`}
                    >
                      {calc.differenceQty > 0
                        ? `+${formatProductionQty(calc.differenceQty)}`
                        : formatProductionQty(calc.differenceQty)}
                    </td>
                    <td className="py-3 px-4">
                      <select
                        disabled={isLocked}
                        value={line.divergenceReason}
                        onChange={(e) =>
                          updateLine(line.deliveryItemId, {
                            divergenceReason: e.target.value as
                              | ''
                              | ConferenceDivergenceReason,
                          })
                        }
                        className="w-full min-w-[170px] min-h-[38px] px-2.5 py-1 rounded-md border border-[#DCD4C8] bg-white disabled:bg-[#F3EFE9] text-xs text-[#231A14]"
                      >
                        <option value="">Sem divergência / não aplicável</option>
                        {CONFERENCE_DIVERGENCE_REASONS.map((r) => (
                          <option key={r} value={r}>
                            {CONFERENCE_DIVERGENCE_REASON_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="text"
                        disabled={isLocked}
                        value={line.itemNotes}
                        onChange={(e) =>
                          updateLine(line.deliveryItemId, {
                            itemNotes: e.target.value,
                          })
                        }
                        placeholder="Observação..."
                        className="w-full min-w-[130px] min-h-[38px] px-2.5 py-1 rounded-md border border-[#DCD4C8] bg-white disabled:bg-[#F3EFE9] text-xs text-[#231A14]"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {!isLocked && (anyOverLimit || overLimitAuthorized) && (
          <div className="p-5 border-t border-[#E5DFD5] bg-[#FFFBEB] space-y-3">
            <label className="flex items-start gap-2.5 text-xs text-[#92400E] cursor-pointer">
              <input
                type="checkbox"
                checked={overLimitAuthorized}
                onChange={(e) => setOverLimitAuthorized(e.target.checked)}
                className="mt-0.5 rounded border-[#D97706]"
              />
              <span>
                <strong>Autorização excecional acima do expedido:</strong>{' '}
                Entregue ou Devolvido (ou a soma de ambos) ultrapassa o
                expedido nesta guia. Autorizar explicitamente com justificação:
              </span>
            </label>
            <input
              type="text"
              value={overLimitJustification}
              onChange={(e) => setOverLimitJustification(e.target.value)}
              placeholder="Justificação obrigatória (mínimo 5 caracteres)..."
              className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#F59E0B] bg-white text-xs text-[#231A14]"
            />
          </div>
        )}

        {error && (
          <div className="mx-5 my-4 flex items-start gap-2 p-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-xs font-medium text-[#B91C1C]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {!isLocked && (
          <div className="px-5 py-4 border-t border-[#E5DFD5] bg-[#FAF8F5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#6A5B50]">
              {liveOutcome?.hasDivergence
                ? 'Ao confirmar, esta conferência será encerrada como "Com divergência".'
                : 'Sem divergências detetadas — ao confirmar, será encerrada como "Conferida".'}
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={savingMode !== null}
                onClick={() => handleAction('draft')}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-sm font-medium text-[#231A14] inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4 text-[#6A5B50]" />
                {savingMode === 'draft'
                  ? 'A guardar rascunho...'
                  : 'Guardar Rascunho'}
              </button>
              <button
                type="button"
                disabled={savingMode !== null || !row.canConfirmFinal}
                title={
                  !row.canConfirmFinal
                    ? row.confirmBlockReason
                    : 'Confirmar conferência final'
                }
                onClick={() => handleAction('confirm')}
                className="min-h-[44px] px-5 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <CheckCircle2 className="w-4 h-4" />
                {savingMode === 'confirm'
                  ? 'A confirmar...'
                  : 'Confirmar Conferência Final'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Registered Returns for this Delivery */}
      <section className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5DFD5] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-[#9A4D16]" />
            <h2 className="text-base font-semibold text-[#231A14]">
              Devoluções Registadas desta Distribuição
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onOpenReturnModal(delivery.id)}
            className="text-xs font-semibold text-[#9A4D16] hover:text-[#7C3D11] cursor-pointer"
          >
            + Nova Devolução
          </button>
        </div>

        {row.deliveryReturns.length === 0 ? (
          <div className="p-6 text-center text-sm text-[#6A5B50]">
            Nenhuma devolução operacional registada para esta distribuição.
          </div>
        ) : (
          <div className="divide-y divide-[#E5DFD5]">
            {row.deliveryReturns.map((ret) => (
              <div
                key={ret.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#231A14]">
                      {ret.code}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${getReturnStatusTone(
                        ret.status
                      )}`}
                    >
                      {RETURN_STATUS_LABELS[ret.status]}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-medium ${getReturnReasonTone(
                        ret.reason
                      )}`}
                    >
                      {RETURN_REASON_LABELS[ret.reason]}
                    </span>
                    <span className="font-mono text-xs text-[#6A5B50]">
                      {formatDateTimeLabel(ret.returnedAt)}
                    </span>
                  </div>
                  <p className="text-sm text-[#231A14]">{ret.productSummary}</p>
                  <p className="text-xs text-[#6A5B50]">
                    Responsável: {ret.responsibleName}
                    {ret.notes ? ` · Obs.: ${ret.notes}` : ''}
                  </p>
                  {ret.rectificationCount > 0 && (
                    <p className="text-[11px] text-[#9A4D16]">
                      Retificação #{ret.rectificationCount} por{' '}
                      {ret.lastRectifiedBy}: {ret.lastRectificationReason}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right">
                    <p className="text-[11px] text-[#6A5B50]">Total devolvido</p>
                    <p className="font-mono tabular-nums text-lg font-semibold text-[#9A4D16]">
                      {formatProductionQty(ret.totalReturnedQty)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenRectifyReturnModal(ret)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#FFF7ED] hover:border-[#9A4D16] text-xs font-semibold text-[#9A4D16] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Retificar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Audit Trail */}
      {conference && conference.auditTrail.length > 0 && (
        <section className="bg-white border border-[#E5DFD5] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#9A4D16]" />
            <h2 className="text-sm font-semibold text-[#231A14]">
              Registo de Auditoria da Conferência
            </h2>
          </div>
          <ul className="space-y-2 text-xs text-[#52453B]">
            {conference.auditTrail.map((entry, idx) => (
              <li
                key={`${idx}-${entry.slice(0, 24)}`}
                className="flex items-start gap-2 font-mono leading-relaxed"
              >
                <ClipboardCheck className="w-3.5 h-3.5 text-[#9A4D16] shrink-0 mt-0.5" />
                <span>{entry}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {isLocked && conference && (
        <ConferenceRectifyModal
          open={rectifyOpen}
          conference={conference}
          conferenceItems={row.conferenceItems}
          delivery={delivery}
          existingConferences={existingConferences}
          userDisplayName={userDisplayName}
          onClose={() => setRectifyOpen(false)}
          onSubmitRectify={(input) => onRectify(row, input)}
        />
      )}
    </div>
  );
}
