import React from 'react';
import {
  DELIVERY_DIVERGENCE_REASONS,
  DELIVERY_DIVERGENCE_REASON_LABELS,
  DeliveryDivergenceReason,
  DeliveryLineRecordInput,
  DeliveryRecord,
} from '../../types/bakery';
import {formatProductionQty} from '../../utils/production';
import {normalizeProductionQty, unitAllowsDecimals} from '../../utils/validation';

interface DeliveryCorrectionModalProps {
  delivery: DeliveryRecord;
  correctedBy: string;
  correctionReason: string;
  deliveredAt: string;
  receivedBy: string;
  notes: string;
  overLimitAuth: boolean;
  overLimitJustification: string;
  lines: DeliveryLineRecordInput[];
  error: string;
  saving: boolean;
  onChangeCorrectedBy: (value: string) => void;
  onChangeCorrectionReason: (value: string) => void;
  onChangeDeliveredAt: (value: string) => void;
  onChangeReceivedBy: (value: string) => void;
  onChangeNotes: (value: string) => void;
  onChangeOverLimitAuth: (value: boolean) => void;
  onChangeOverLimitJustification: (value: string) => void;
  onChangeLines: React.Dispatch<
    React.SetStateAction<DeliveryLineRecordInput[]>
  >;
  onClose: () => void;
  onSubmit: () => void;
}

export function DeliveryCorrectionModal({
  delivery,
  correctedBy,
  correctionReason,
  deliveredAt,
  receivedBy,
  notes,
  overLimitAuth,
  overLimitJustification,
  lines,
  error,
  saving,
  onChangeCorrectedBy,
  onChangeCorrectionReason,
  onChangeDeliveredAt,
  onChangeReceivedBy,
  onChangeNotes,
  onChangeOverLimitAuth,
  onChangeOverLimitJustification,
  onChangeLines,
  onClose,
  onSubmit,
}: DeliveryCorrectionModalProps) {
  const anyOverLimit =
    lines.some((line) => line.deliveredQty > line.dispatchedQty) ||
    overLimitAuth;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#231A14]/45 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="correction-modal-title"
    >
      <div className="bg-white border border-[#E5DFD5] rounded-xl max-w-3xl w-full p-6 space-y-4 my-8 max-h-[90vh] overflow-y-auto">
        <div>
          <h2
            id="correction-modal-title"
            className="text-lg font-bold text-[#231A14]"
          >
            Correção Auditada Pós-Conclusão · {delivery.code}
          </h2>
          <p className="text-xs text-[#6A5B50] mt-0.5">
            Entregas concluídas exigem responsável, justificação e registo em
            trilha de auditoria.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#231A14] mb-1">
              Responsável pela Correção *
            </label>
            <input
              type="text"
              value={correctedBy}
              onChange={(e) => onChangeCorrectedBy(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#231A14] mb-1">
              Motivo da Correção (mín. 5 caracteres) *
            </label>
            <input
              type="text"
              value={correctionReason}
              onChange={(e) => onChangeCorrectionReason(e.target.value)}
              placeholder="Ex.: Conferência de retorno revelou 2 sacos pendentes..."
              className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#231A14] mb-1">
              Recebido por *
            </label>
            <input
              type="text"
              value={receivedBy}
              onChange={(e) => onChangeReceivedBy(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#231A14] mb-1">
              Data e Hora da Entrega *
            </label>
            <input
              type="datetime-local"
              value={deliveredAt}
              onChange={(e) => onChangeDeliveredAt(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14] font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="divide-y divide-[#E5DFD5] border border-[#E5DFD5] rounded-lg overflow-hidden">
          {lines.map((line) => (
            <div
              key={line.itemId}
              className="p-3 bg-[#FAF8F5] grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
            >
              <div className="sm:col-span-5">
                <p className="text-sm font-medium text-[#231A14]">
                  {line.productName}
                </p>
                <p className="text-xs text-[#6A5B50] font-mono tabular-nums">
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
                    onChangeLines((prev) =>
                      prev.map((l) => {
                        if (l.itemId !== line.itemId) return l;
                        const nextQty = normalizeProductionQty(
                          Number.isFinite(parsed) ? parsed : 0,
                          l.unit
                        );
                        return {
                          ...l,
                          deliveredQty: nextQty,
                          isRecorded: true,
                          divergenceReason:
                            nextQty >= l.dispatchedQty
                              ? ''
                              : l.divergenceReason,
                          overLimitAuthorized: nextQty > l.dispatchedQty,
                        };
                      })
                    );
                  }}
                  className="w-full min-h-[44px] px-2.5 rounded-lg border border-[#DCD4C8] bg-white font-mono tabular-nums text-sm text-[#231A14]"
                />
              </div>
              <div className="sm:col-span-4">
                {line.deliveredQty < line.dispatchedQty ? (
                  <select
                    value={line.divergenceReason}
                    onChange={(e) =>
                      onChangeLines((prev) =>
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
                    className="w-full min-h-[44px] px-2 rounded-lg border border-[#FCA5A5] bg-white text-xs text-[#231A14]"
                  >
                    <option value="">Motivo obrigatório...</option>
                    {DELIVERY_DIVERGENCE_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {DELIVERY_DIVERGENCE_REASON_LABELS[r]}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-xs font-medium text-[#15803D]">
                    Sem falta
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>

        <div>
          <label className="block text-xs font-medium text-[#231A14] mb-1">
            Observações Atualizadas
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => onChangeNotes(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14]"
          />
        </div>

        {anyOverLimit && (
          <div className="p-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] space-y-2">
            <label className="flex items-center gap-2 text-xs font-semibold text-[#92400E] cursor-pointer">
              <input
                type="checkbox"
                checked={overLimitAuth}
                onChange={(e) => onChangeOverLimitAuth(e.target.checked)}
                className="w-4 h-4 accent-[#9A4D16]"
              />
              Autorizar entrega acima do expedido na guia
            </label>
            <input
              type="text"
              value={overLimitJustification}
              onChange={(e) => onChangeOverLimitJustification(e.target.value)}
              placeholder="Justificação da quantidade acima do expedido..."
              className="w-full min-h-[44px] px-3 rounded-lg border border-[#F59E0B] bg-white text-xs text-[#231A14]"
            />
          </div>
        )}

        <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD5]">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-white hover:bg-[#FAF8F5] text-sm font-medium text-[#231A14] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onSubmit}
            className="min-h-[44px] px-5 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {saving ? 'A gravar...' : 'Gravar Correção Auditada'}
          </button>
        </div>
      </div>
    </div>
  );
}
