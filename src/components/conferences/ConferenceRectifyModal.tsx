import React, {useEffect, useState} from 'react';
import {AlertTriangle, ShieldAlert, X} from 'lucide-react';
import {
  CONFERENCE_DIVERGENCE_REASONS,
  ConferenceDivergenceReason,
  ConferenceLineInput,
  ConferenceRectifyInput,
  DeliveryConferenceItemRecord,
  DeliveryConferenceRecord,
  DeliveryRecord,
} from '../../types/bakery';
import {computeConferenceLineQuantities} from '../../utils/conference';
import {formatLocalDateTimeInput} from '../../utils/delivery';
import {formatProductionQty} from '../../utils/production';
import {
  normalizeProductionQty,
  unitAllowsDecimals,
  validateConferenceRectifyInput,
} from '../../utils/validation';
import {CONFERENCE_DIVERGENCE_REASON_LABELS} from './conferenceStyles';

interface ConferenceRectifyModalProps {
  open: boolean;
  conference: DeliveryConferenceRecord;
  conferenceItems: DeliveryConferenceItemRecord[];
  delivery: DeliveryRecord;
  existingConferences: DeliveryConferenceRecord[];
  userDisplayName: string;
  onClose: () => void;
  onSubmitRectify: (input: ConferenceRectifyInput) => Promise<void>;
}

export function ConferenceRectifyModal({
  open,
  conference,
  conferenceItems,
  delivery,
  existingConferences,
  userDisplayName,
  onClose,
  onSubmitRectify,
}: ConferenceRectifyModalProps) {
  const [rectifiedBy, setRectifiedBy] = useState(userDisplayName || '');
  const [rectificationReason, setRectificationReason] = useState('');
  const [responsibleName, setResponsibleName] = useState(
    conference.responsibleName || userDisplayName || ''
  );
  const [conferredAt, setConferredAt] = useState(
    conference.conferredAt || formatLocalDateTimeInput()
  );
  const [notes, setNotes] = useState(conference.notes || '');
  const [overLimitAuthorized, setOverLimitAuthorized] = useState(
    conference.overLimitAuthorized
  );
  const [overLimitJustification, setOverLimitJustification] = useState(
    conference.overLimitJustification || ''
  );
  const [lines, setLines] = useState<ConferenceLineInput[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setRectifiedBy(userDisplayName || '');
    setRectificationReason('');
    setResponsibleName(conference.responsibleName || userDisplayName || '');
    setConferredAt(conference.conferredAt || formatLocalDateTimeInput());
    setNotes(conference.notes || '');
    setOverLimitAuthorized(conference.overLimitAuthorized);
    setOverLimitJustification(conference.overLimitJustification || '');
    setLines(
      conferenceItems.map((it) => ({
        conferenceItemId: it.id,
        deliveryItemId: it.deliveryItemId,
        productId: it.productId,
        internalCode: it.internalCode,
        primaveraRef: it.primaveraRef,
        productName: it.productName,
        category: it.category,
        unit: it.unit,
        dispatchedQty: it.dispatchedQty,
        deliveredQty: it.deliveredQty,
        returnedQty: it.returnedQty,
        overLimitAuthorized: it.overLimitAuthorized,
        divergenceReason: it.divergenceReason,
        itemNotes: it.itemNotes,
      }))
    );
    setError('');
  }, [open, conference, conferenceItems, userDisplayName]);

  if (!open) return null;

  const updateLine = (
    deliveryItemId: string,
    patch: Partial<ConferenceLineInput>
  ) => {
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const input: ConferenceRectifyInput = {
      code: conference.code,
      responsibleName,
      conferredAt,
      notes,
      overLimitAuthorized: overLimitAuthorized || anyOverLimit,
      overLimitJustification,
      rectifiedBy,
      rectificationReason,
      lines: lines.map((l) => ({
        ...l,
        overLimitAuthorized:
          l.deliveredQty > l.dispatchedQty ||
          l.returnedQty > l.dispatchedQty ||
          l.deliveredQty + l.returnedQty > l.dispatchedQty
            ? overLimitAuthorized || anyOverLimit
            : false,
      })),
    };

    const errs = validateConferenceRectifyInput(
      input,
      delivery.status,
      existingConferences.map((c) => ({id: c.id, code: c.code})),
      conference.id
    );
    const firstErr = Object.values(errs).find(Boolean);
    if (firstErr) {
      setError(firstErr);
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSubmitRectify(input);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir a retificação auditada.'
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
      aria-labelledby="rectify-conference-title"
    >
      <div className="bg-white border border-[#E5DFD5] rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5DFD5] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldAlert className="w-5 h-5 text-[#9A4D16] shrink-0" />
            <div className="min-w-0">
              <h2
                id="rectify-conference-title"
                className="text-lg font-bold text-[#231A14] truncate"
              >
                Retificação Auditada · {conference.code}
              </h2>
              <p className="text-xs text-[#6A5B50] truncate">
                A conferência confirmada não permite edição silenciosa — toda
                retificação exige responsável, motivo e trilha de auditoria.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar retificação"
            className="p-2 rounded-lg text-[#6A5B50] hover:bg-[#F3EFE9] hover:text-[#231A14] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-lg border border-[#FED7AA] bg-[#FFF7ED]">
            <div>
              <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                Responsável pela Retificação *
              </label>
              <input
                type="text"
                value={rectifiedBy}
                onChange={(e) => setRectifiedBy(e.target.value)}
                placeholder="Nome do responsável"
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#231A14] mb-1.5">
                Motivo Obrigatório da Retificação *
              </label>
              <input
                type="text"
                value={rectificationReason}
                onChange={(e) => setRectificationReason(e.target.value)}
                placeholder="Ex.: Correção de contagem após retorno de rota (mín. 5 car.)"
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                Responsável Conferência
              </label>
              <input
                type="text"
                value={responsibleName}
                onChange={(e) => setResponsibleName(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                Data / Hora Conferência
              </label>
              <input
                type="datetime-local"
                value={conferredAt}
                onChange={(e) => setConferredAt(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white font-mono text-sm text-[#231A14]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                Observações Gerais
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
              />
            </div>
          </div>

          <div className="border border-[#E5DFD5] rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FAF8F5] border-b border-[#E5DFD5] text-[11px] font-medium text-[#6A5B50]">
                  <th className="py-2.5 px-3">Produto</th>
                  <th className="py-2.5 px-3 text-right">Expedido</th>
                  <th className="py-2.5 px-3 text-right">Entregue</th>
                  <th className="py-2.5 px-3 text-right">Devolvido</th>
                  <th className="py-2.5 px-3 text-right">Pendente</th>
                  <th className="py-2.5 px-3 text-right">Diferença</th>
                  <th className="py-2.5 px-3">Motivo Divergência</th>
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
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatProductionQty(calc.dispatchedQty)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          min={0}
                          step={allowDec ? '0.01' : '1'}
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
                          className="w-20 min-h-[36px] px-2 py-1 rounded-md border border-[#DCD4C8] text-right font-mono tabular-nums text-sm"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          min={0}
                          step={allowDec ? '0.01' : '1'}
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
                          className="w-20 min-h-[36px] px-2 py-1 rounded-md border border-[#DCD4C8] text-right font-mono tabular-nums text-sm"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#B45309]">
                        {formatProductionQty(calc.pendingQty)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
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
                      <td className="py-2.5 px-3">
                        <select
                          value={line.divergenceReason}
                          onChange={(e) =>
                            updateLine(line.deliveryItemId, {
                              divergenceReason: e.target.value as
                                | ''
                                | ConferenceDivergenceReason,
                            })
                          }
                          className="w-full min-w-[160px] min-h-[36px] px-2 py-1 rounded-md border border-[#DCD4C8] bg-white text-xs text-[#231A14]"
                        >
                          <option value="">Sem motivo específico</option>
                          {CONFERENCE_DIVERGENCE_REASONS.map((r) => (
                            <option key={r} value={r}>
                              {CONFERENCE_DIVERGENCE_REASON_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {(anyOverLimit || overLimitAuthorized) && (
            <div className="p-4 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] space-y-2.5">
              <label className="flex items-start gap-2 text-xs text-[#92400E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={overLimitAuthorized}
                  onChange={(e) => setOverLimitAuthorized(e.target.checked)}
                  className="mt-0.5 rounded border-[#D97706]"
                />
                <span>
                  Autorização excecional para quantidades acima do expedido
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
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-medium cursor-pointer disabled:opacity-60"
            >
              {saving ? 'A guardar retificação...' : 'Confirmar Retificação Auditada'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
