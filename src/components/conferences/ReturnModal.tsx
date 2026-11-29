import React, {useEffect, useMemo, useState} from 'react';
import {AlertTriangle, Info, RotateCcw, X} from 'lucide-react';
import {
  DeliveryConferenceRecord,
  DeliveryItemRecord,
  DeliveryRecord,
  RETURN_REASON_LABELS,
  RETURN_REASON_LIST,
  ReturnCreateInput,
  ReturnLineInput,
  ReturnReason,
  ReturnRecord,
} from '../../types/bakery';
import {suggestNextReturnCode} from '../../utils/conference';
import {formatLocalDateTimeInput} from '../../utils/delivery';
import {formatProductionQty} from '../../utils/production';
import {
  normalizeProductionQty,
  unitAllowsDecimals,
  validateReturnCreateInput,
} from '../../utils/validation';

interface ReturnModalProps {
  open: boolean;
  deliveries: DeliveryRecord[];
  deliveryItems: DeliveryItemRecord[];
  conferences: DeliveryConferenceRecord[];
  existingReturns: ReturnRecord[];
  initialDeliveryId?: string | null;
  userDisplayName: string;
  onClose: () => void;
  onSubmitReturn: (
    delivery: DeliveryRecord,
    input: ReturnCreateInput
  ) => Promise<string>;
}

function buildReturnLinesFromDeliveryItems(
  items: DeliveryItemRecord[]
): ReturnLineInput[] {
  return items.map((it) => ({
    deliveryItemId: it.id,
    productId: it.productId,
    internalCode: it.internalCode,
    primaveraRef: it.primaveraRef,
    productName: it.productName,
    category: it.category,
    unit: it.unit,
    dispatchedQty: it.dispatchedQty,
    returnedQty: 0,
    itemNotes: '',
    overLimitAuthorized: false,
  }));
}

export function ReturnModal({
  open,
  deliveries,
  deliveryItems,
  conferences,
  existingReturns,
  initialDeliveryId,
  userDisplayName,
  onClose,
  onSubmitReturn,
}: ReturnModalProps) {
  const [selectedDeliveryId, setSelectedDeliveryId] = useState('');
  const [code, setCode] = useState('');
  const [reason, setReason] = useState<ReturnReason>('cliente_recusou');
  const [returnedAt, setReturnedAt] = useState(() =>
    formatLocalDateTimeInput()
  );
  const [responsibleName, setResponsibleName] = useState(
    userDisplayName || ''
  );
  const [notes, setNotes] = useState('');
  const [overLimitAuthorized, setOverLimitAuthorized] = useState(false);
  const [overLimitJustification, setOverLimitJustification] = useState('');
  const [lines, setLines] = useState<ReturnLineInput[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const eligibleDeliveries = useMemo(
    () =>
      deliveries.filter(
        (d) =>
          deliveryItems.some((it) => it.deliveryId === d.id)
      ),
    [deliveries, deliveryItems]
  );

  useEffect(() => {
    if (!open) return;
    const defaultDeliveryId =
      initialDeliveryId &&
      eligibleDeliveries.some((d) => d.id === initialDeliveryId)
        ? initialDeliveryId
        : (eligibleDeliveries[0]?.id ?? '');
    setSelectedDeliveryId(defaultDeliveryId);
    setCode(suggestNextReturnCode(existingReturns));
    setReason('cliente_recusou');
    setReturnedAt(formatLocalDateTimeInput());
    setResponsibleName(userDisplayName || '');
    setNotes('');
    setOverLimitAuthorized(false);
    setOverLimitJustification('');
    setError('');
    const items = deliveryItems.filter(
      (it) => it.deliveryId === defaultDeliveryId
    );
    setLines(buildReturnLinesFromDeliveryItems(items));
  }, [
    open,
    initialDeliveryId,
    eligibleDeliveries,
    deliveryItems,
    existingReturns,
    userDisplayName,
  ]);

  if (!open) return null;

  const selectedDelivery =
    eligibleDeliveries.find((d) => d.id === selectedDeliveryId) ?? null;
  const linkedConference = selectedDelivery
    ? (conferences.find((c) => c.deliveryId === selectedDelivery.id) ?? null)
    : null;

  const handleSelectDelivery = (nextDeliveryId: string) => {
    setSelectedDeliveryId(nextDeliveryId);
    const items = deliveryItems.filter(
      (it) => it.deliveryId === nextDeliveryId
    );
    setLines(buildReturnLinesFromDeliveryItems(items));
    setOverLimitAuthorized(false);
    setOverLimitJustification('');
    setError('');
  };

  const handleUpdateLine = (
    deliveryItemId: string,
    patch: Partial<ReturnLineInput>
  ) => {
    setLines((prev) =>
      prev.map((l) =>
        l.deliveryItemId === deliveryItemId ? {...l, ...patch} : l
      )
    );
    setError('');
  };

  const anyOverLimit = lines.some(
    (l) => l.returnedQty > 0 && l.returnedQty > l.dispatchedQty
  );
  const totalReturnedPreview =
    Math.round(lines.reduce((s, l) => s + Math.max(0, l.returnedQty), 0) * 100) /
    100;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDelivery) {
      setError('Selecione a distribuição associada à devolução.');
      return;
    }

    const payload: ReturnCreateInput = {
      code,
      conferenceId: linkedConference?.id ?? '',
      deliveryId: selectedDelivery.id,
      reason,
      returnedAt,
      responsibleName,
      notes,
      overLimitAuthorized: overLimitAuthorized || anyOverLimit,
      overLimitJustification,
      lines: lines.map((l) => ({
        ...l,
        overLimitAuthorized:
          l.returnedQty > l.dispatchedQty &&
          (overLimitAuthorized || anyOverLimit),
      })),
    };

    const errs = validateReturnCreateInput(
      payload,
      existingReturns.map((r) => ({id: r.id, code: r.code}))
    );
    const firstErr = Object.values(errs).find(Boolean);
    if (firstErr) {
      setError(firstErr);
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSubmitReturn(selectedDelivery, payload);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível registar a devolução.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#231A14]/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="return-modal-title"
    >
      <div className="bg-white border border-[#E5DFD5] rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5DFD5] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <RotateCcw className="w-5 h-5 text-[#9A4D16] shrink-0" />
            <div className="min-w-0">
              <h2
                id="return-modal-title"
                className="text-lg font-bold text-[#231A14] truncate"
              >
                Registar Devolução Operacional
              </h2>
              <p className="text-xs text-[#6A5B50] truncate">
                Associação obrigatória à distribuição, guia de remessa,
                encomenda e cliente
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de devolução"
            className="p-2 rounded-lg text-[#6A5B50] hover:bg-[#F3EFE9] hover:text-[#231A14] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Operational Non-Primavera Stock Notice */}
          <div className="flex items-start gap-2.5 p-3.5 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-xs text-[#52453B]">
            <Info className="w-4 h-4 text-[#9A4D16] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong>Registo operacional interno:</strong> Esta devolução não
              gera movimentos automáticos de stock nem notas de crédito no ERP
              Primavera, e não substitui documentos fiscais oficiais.
            </p>
          </div>

          {eligibleDeliveries.length === 0 ? (
            <div className="p-4 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] text-sm text-[#B45309]">
              Ainda não existem distribuições com artigos expedidos para
              associar uma devolução.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Código da Devolução
                  </label>
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="DEV-2026-001"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white font-mono text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Distribuição Associada
                  </label>
                  <select
                    value={selectedDeliveryId}
                    onChange={(e) => handleSelectDelivery(e.target.value)}
                    disabled={Boolean(initialDeliveryId)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] disabled:bg-[#F3EFE9] focus:outline-none focus:border-[#9A4D16]"
                  >
                    {eligibleDeliveries.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.code} · {d.clientName} ({d.deliveryNoteCode})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedDelivery && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-lg border border-[#E5DFD5] bg-[#FAF8F5] text-xs">
                  <div>
                    <p className="text-[#6A5B50]">Cliente</p>
                    <p className="font-semibold text-[#231A14] mt-0.5 truncate">
                      {selectedDelivery.clientName}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6A5B50]">Guia de Remessa</p>
                    <p className="font-mono font-semibold text-[#231A14] mt-0.5">
                      {selectedDelivery.deliveryNoteCode}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6A5B50]">Encomenda</p>
                    <p className="font-mono font-semibold text-[#231A14] mt-0.5">
                      {selectedDelivery.orderCode}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6A5B50]">Rota / Data</p>
                    <p className="font-medium text-[#231A14] mt-0.5 truncate">
                      {selectedDelivery.route} · {selectedDelivery.orderDate}
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Motivo da Devolução *
                  </label>
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value as ReturnReason)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                  >
                    {RETURN_REASON_LIST.map((r) => (
                      <option key={r} value={r}>
                        {RETURN_REASON_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Data e Hora *
                  </label>
                  <input
                    type="datetime-local"
                    value={returnedAt}
                    onChange={(e) => setReturnedAt(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white font-mono text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                    Responsável pelo Registo *
                  </label>
                  <input
                    type="text"
                    value={responsibleName}
                    onChange={(e) => setResponsibleName(e.target.value)}
                    placeholder="Nome do operador"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-[#231A14]">
                    Produtos Devolvidos nesta Ocorrência
                  </p>
                  <span className="font-mono tabular-nums text-xs text-[#9A4D16] font-semibold">
                    Total devolvido: {formatProductionQty(totalReturnedPreview)}
                  </span>
                </div>
                <div className="border border-[#E5DFD5] rounded-lg overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#FAF8F5] border-b border-[#E5DFD5] text-[11px] font-medium text-[#6A5B50]">
                        <th className="py-2.5 px-3">Produto</th>
                        <th className="py-2.5 px-3">Ref. Primavera</th>
                        <th className="py-2.5 px-3 text-right">Expedido</th>
                        <th className="py-2.5 px-3 text-right">Qtd. Devolvida</th>
                        <th className="py-2.5 px-3">Obs. Artigo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5DFD5] text-sm">
                      {lines.map((line) => {
                        const allowDec = unitAllowsDecimals(line.unit);
                        const lineOver = line.returnedQty > line.dispatchedQty;
                        return (
                          <tr key={line.deliveryItemId}>
                            <td className="py-2.5 px-3">
                              <p className="font-medium text-[#231A14]">
                                {line.productName}
                              </p>
                              <p className="font-mono text-[11px] text-[#6A5B50]">
                                {line.internalCode} · {line.unit}
                              </p>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-xs text-[#6A5B50]">
                              {line.primaveraRef || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#231A14]">
                              {formatProductionQty(line.dispatchedQty)}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <input
                                type="number"
                                min={0}
                                step={allowDec ? '0.01' : '1'}
                                value={line.returnedQty}
                                onChange={(e) => {
                                  const raw = Number(e.target.value);
                                  handleUpdateLine(line.deliveryItemId, {
                                    returnedQty: Number.isFinite(raw)
                                      ? Math.max(
                                          0,
                                          normalizeProductionQty(raw, line.unit)
                                        )
                                      : 0,
                                  });
                                }}
                                className={`w-24 min-h-[38px] px-2.5 py-1 rounded-md border text-right font-mono tabular-nums text-sm ${
                                  lineOver
                                    ? 'border-[#B45309] bg-[#FFFBEB]'
                                    : 'border-[#DCD4C8] bg-white'
                                }`}
                              />
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="text"
                                value={line.itemNotes}
                                onChange={(e) =>
                                  handleUpdateLine(line.deliveryItemId, {
                                    itemNotes: e.target.value,
                                  })
                                }
                                placeholder="Estado do produto..."
                                className="w-full min-w-[140px] min-h-[38px] px-2.5 py-1 rounded-md border border-[#DCD4C8] bg-white text-xs text-[#231A14]"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {(anyOverLimit || overLimitAuthorized) && (
                <div className="p-4 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] space-y-3">
                  <label className="flex items-start gap-2.5 text-xs text-[#92400E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overLimitAuthorized}
                      onChange={(e) => setOverLimitAuthorized(e.target.checked)}
                      className="mt-0.5 rounded border-[#D97706]"
                    />
                    <span>
                      <strong>Autorização excecional acima do expedido:</strong>{' '}
                      Confirmo que a quantidade devolvida excede o expedido
                      nesta distribuição (obrigatório justificar abaixo).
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

              <div>
                <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                  Observações / Descrição{' '}
                  {reason === 'outro' ? (
                    <span className="text-[#B91C1C]">
                      * (obrigatório para &ldquo;Outro motivo&rdquo;)
                    </span>
                  ) : (
                    '(opcional)'
                  )}
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    reason === 'outro'
                      ? 'Descreva obrigatoriamente o motivo da devolução (mínimo 5 caracteres)...'
                      : 'Observações adicionais sobre a devolução...'
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14] focus:outline-none focus:border-[#9A4D16]"
                />
              </div>
            </>
          )}

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-xs font-medium text-[#B91C1C]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-3 border-t border-[#E5DFD5] flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#F3EFE9] text-sm font-medium text-[#231A14] cursor-pointer"
            >
              Cancelar
            </button>
            {eligibleDeliveries.length > 0 && (
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium cursor-pointer disabled:opacity-60"
              >
                {saving ? 'A registar devolução...' : 'Confirmar Registo de Devolução'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
