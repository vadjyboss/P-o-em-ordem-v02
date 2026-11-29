import React, {useEffect, useState} from 'react';
import {AlertTriangle, History, Info, ShieldAlert, X} from 'lucide-react';
import {
  DeliveryItemRecord,
  RETURN_REASON_LABELS,
  RETURN_REASON_LIST,
  RETURN_STATUS_LABELS,
  ReturnItemRecord,
  ReturnLineInput,
  ReturnReason,
  ReturnRecord,
  ReturnRectifyInput,
  ReturnStatus,
} from '../../types/bakery';
import {formatDateTimeLabel} from '../../utils/delivery';
import {formatProductionQty} from '../../utils/production';
import {
  normalizeProductionQty,
  unitAllowsDecimals,
  validateReturnRectifyInput,
} from '../../utils/validation';
import {getReturnStatusTone} from './conferenceStyles';

interface ReturnRectifyModalProps {
  open: boolean;
  returnRecord: ReturnRecord | null;
  returnItems: ReturnItemRecord[];
  deliveryItems: DeliveryItemRecord[];
  userDisplayName: string;
  onClose: () => void;
  onSubmitRectify: (
    returnRecord: ReturnRecord,
    input: ReturnRectifyInput
  ) => Promise<ReturnStatus>;
}

function buildInitialLines(
  returnRecord: ReturnRecord,
  allReturnItems: ReturnItemRecord[],
  allDeliveryItems: DeliveryItemRecord[]
): ReturnLineInput[] {
  const scopedReturnItems = allReturnItems.filter(
    (it) => it.returnId === returnRecord.id
  );
  const scopedDeliveryItems = allDeliveryItems.filter(
    (di) => di.deliveryId === returnRecord.deliveryId
  );

  const byDeliveryItemId = new Map<string, ReturnItemRecord>();
  for (const ri of scopedReturnItems) {
    byDeliveryItemId.set(ri.deliveryItemId, ri);
  }

  const usedReturnItemIds = new Set<string>();
  const lines: ReturnLineInput[] = scopedDeliveryItems.map((di) => {
    const matched = byDeliveryItemId.get(di.id);
    if (matched) {
      usedReturnItemIds.add(matched.id);
      return {
        returnItemId: matched.id,
        deliveryItemId: matched.deliveryItemId,
        productId: matched.productId,
        internalCode: matched.internalCode,
        primaveraRef: matched.primaveraRef,
        productName: matched.productName,
        category: matched.category,
        unit: matched.unit,
        dispatchedQty: matched.dispatchedQty,
        returnedQty: matched.returnedQty,
        itemNotes: matched.itemNotes,
        overLimitAuthorized: matched.overLimitAuthorized,
      };
    }
    return {
      deliveryItemId: di.id,
      productId: di.productId,
      internalCode: di.internalCode,
      primaveraRef: di.primaveraRef,
      productName: di.productName,
      category: di.category,
      unit: di.unit,
      dispatchedQty: di.dispatchedQty,
      returnedQty: 0,
      itemNotes: '',
      overLimitAuthorized: false,
    };
  });

  // Preserve any existing return_item even if deliveryItem was not loaded/matched
  for (const ri of scopedReturnItems) {
    if (usedReturnItemIds.has(ri.id)) continue;
    lines.push({
      returnItemId: ri.id,
      deliveryItemId: ri.deliveryItemId,
      productId: ri.productId,
      internalCode: ri.internalCode,
      primaveraRef: ri.primaveraRef,
      productName: ri.productName,
      category: ri.category,
      unit: ri.unit,
      dispatchedQty: ri.dispatchedQty,
      returnedQty: ri.returnedQty,
      itemNotes: ri.itemNotes,
      overLimitAuthorized: ri.overLimitAuthorized,
    });
  }

  return lines;
}

export function ReturnRectifyModal({
  open,
  returnRecord,
  returnItems,
  deliveryItems,
  userDisplayName,
  onClose,
  onSubmitRectify,
}: ReturnRectifyModalProps) {
  const [rectifiedBy, setRectifiedBy] = useState(userDisplayName || '');
  const [rectificationReason, setRectificationReason] = useState('');
  const [reason, setReason] = useState<ReturnReason>('cliente_recusou');
  const [returnedAt, setReturnedAt] = useState('');
  const [responsibleName, setResponsibleName] = useState('');
  const [notes, setNotes] = useState('');
  const [overLimitAuthorized, setOverLimitAuthorized] = useState(false);
  const [overLimitJustification, setOverLimitJustification] = useState('');
  const [lines, setLines] = useState<ReturnLineInput[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !returnRecord) return;
    const initialLines = buildInitialLines(
      returnRecord,
      returnItems,
      deliveryItems
    );
    const anyExistingOver = initialLines.some(
      (l) => l.overLimitAuthorized || l.returnedQty > l.dispatchedQty
    );

    setRectifiedBy(userDisplayName || '');
    setRectificationReason('');
    setReason(returnRecord.reason);
    setReturnedAt(returnRecord.returnedAt || '');
    setResponsibleName(returnRecord.responsibleName || userDisplayName || '');
    setNotes(returnRecord.notes || '');
    setOverLimitAuthorized(anyExistingOver);
    setOverLimitJustification('');
    setLines(initialLines);
    setError('');
  }, [open, returnRecord, returnItems, deliveryItems, userDisplayName]);

  if (!open || !returnRecord) return null;

  const updateLine = (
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
    const payload: ReturnRectifyInput = {
      reason,
      returnedAt,
      responsibleName,
      notes,
      overLimitAuthorized: overLimitAuthorized || anyOverLimit,
      overLimitJustification,
      rectifiedBy,
      rectificationReason,
      lines: lines.map((l) => ({
        ...l,
        overLimitAuthorized:
          l.returnedQty > l.dispatchedQty &&
          (overLimitAuthorized || anyOverLimit),
      })),
    };

    const errs = validateReturnRectifyInput(payload);
    const firstErr = Object.values(errs).find(Boolean);
    if (firstErr) {
      setError(firstErr);
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSubmitRectify(returnRecord, payload);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir a retificação auditada da devolução.'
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
      aria-labelledby="rectify-return-title"
    >
      <div className="bg-white border border-[#E5DFD5] rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5DFD5] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldAlert className="w-5 h-5 text-[#9A4D16] shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="rectify-return-title"
                  className="text-lg font-bold text-[#231A14] truncate"
                >
                  Retificação Auditada · {returnRecord.code}
                </h2>
                <span
                  className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${getReturnStatusTone(
                    returnRecord.status
                  )}`}
                >
                  {RETURN_STATUS_LABELS[returnRecord.status]}
                </span>
              </div>
              <p className="text-xs text-[#6A5B50] truncate">
                A devolução registada preserva código, guia, encomenda, cliente
                e auditoria — toda a retificação exige responsável e motivo.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar retificação da devolução"
            className="p-2 rounded-lg text-[#6A5B50] hover:bg-[#F3EFE9] hover:text-[#231A14] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Immutable Context & Stage 5 Boundary Notice */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-lg border border-[#E5DFD5] bg-[#FAF8F5] text-xs">
            <div>
              <p className="text-[#6A5B50]">Cliente</p>
              <p className="font-semibold text-[#231A14] mt-0.5 truncate">
                {returnRecord.clientName}
              </p>
            </div>
            <div>
              <p className="text-[#6A5B50]">Distribuição</p>
              <p className="font-mono font-semibold text-[#231A14] mt-0.5">
                {returnRecord.deliveryCode}
              </p>
            </div>
            <div>
              <p className="text-[#6A5B50]">Guia de Remessa</p>
              <p className="font-mono font-semibold text-[#231A14] mt-0.5">
                {returnRecord.deliveryNoteCode}
              </p>
            </div>
            <div>
              <p className="text-[#6A5B50]">Encomenda / Rota</p>
              <p className="font-mono font-medium text-[#231A14] mt-0.5 truncate">
                {returnRecord.orderCode} · {returnRecord.route}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-3 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] text-xs text-[#52453B]">
            <Info className="w-4 h-4 text-[#9A4D16] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Esta retificação atualiza apenas o registo operacional de devolução
              (sem anulação e sem alterar retroativamente a entrega no Stage 5 ou
              o stock no ERP Primavera).
              {returnRecord.rectificationCount > 0
                ? ` Retificações anteriores: ${returnRecord.rectificationCount} (última por ${returnRecord.lastRectifiedBy}).`
                : ''}
            </p>
          </div>

          {/* Mandatory Audit Fields */}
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
                placeholder="Ex.: Correção de contagem após conferência física (mín. 5 car.)"
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
              />
            </div>
          </div>

          {/* Editable Operational Header Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#231A14] mb-1.5">
                Motivo da Devolução *
              </label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value as ReturnReason)}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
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
                Data e Hora da Devolução *
              </label>
              <input
                type="datetime-local"
                value={returnedAt}
                onChange={(e) => setReturnedAt(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white font-mono text-sm text-[#231A14]"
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
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
              />
            </div>
          </div>

          {/* Product Lines */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-[#231A14]">
                Artigos da Devolução (mantenha pelo menos 1 artigo com qtd. &gt; 0)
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
                              updateLine(line.deliveryItemId, {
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
                              updateLine(line.deliveryItemId, {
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
            <div className="p-4 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] space-y-2.5">
              <label className="flex items-start gap-2 text-xs text-[#92400E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={overLimitAuthorized}
                  onChange={(e) => setOverLimitAuthorized(e.target.checked)}
                  className="mt-0.5 rounded border-[#D97706]"
                />
                <span>
                  Autorização excecional para devolução acima da quantidade
                  expedida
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
              className="w-full px-3 py-2 rounded-lg border border-[#DCD4C8] bg-white text-sm text-[#231A14]"
            />
          </div>

          {returnRecord.auditTrail.length > 0 && (
            <div className="p-3.5 rounded-lg border border-[#E5DFD5] bg-[#FAF8F5] space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#231A14]">
                <History className="w-3.5 h-3.5 text-[#9A4D16]" />
                <span>Histórico de Auditoria da Devolução</span>
              </div>
              <ul className="space-y-1 text-[11px] font-mono text-[#52453B]">
                {returnRecord.auditTrail.map((entry, idx) => (
                  <li key={`${idx}-${entry.slice(0, 20)}`}>
                    · {entry}
                    {returnRecord.lastRectifiedAt &&
                    idx === returnRecord.auditTrail.length - 1
                      ? ` (${formatDateTimeLabel(returnRecord.lastRectifiedAt)})`
                      : ''}
                  </li>
                ))}
              </ul>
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
              {saving
                ? 'A guardar retificação...'
                : 'Confirmar Retificação Auditada'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
