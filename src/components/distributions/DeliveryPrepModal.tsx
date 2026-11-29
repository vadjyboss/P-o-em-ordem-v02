import React from 'react';
import {Truck, X} from 'lucide-react';
import {
  DeliveryNoteDistributionSummary,
  ORDER_SHIFT_LABELS,
} from '../../types/bakery';
import {formatProductionQty} from '../../utils/production';

interface DeliveryPrepModalProps {
  summary: DeliveryNoteDistributionSummary;
  code: string;
  distributorName: string;
  departedAt: string;
  notes: string;
  uniqueDistributors: string[];
  error: string;
  saving: boolean;
  onChangeCode: (value: string) => void;
  onChangeDistributorName: (value: string) => void;
  onChangeDepartedAt: (value: string) => void;
  onChangeNotes: (value: string) => void;
  onClose: () => void;
  onSubmit: (startImmediately: boolean) => void;
}

export function DeliveryPrepModal({
  summary,
  code,
  distributorName,
  departedAt,
  notes,
  uniqueDistributors,
  error,
  saving,
  onChangeCode,
  onChangeDistributorName,
  onChangeDepartedAt,
  onChangeNotes,
  onClose,
  onSubmit,
}: DeliveryPrepModalProps) {
  const activeLines = summary.lines.filter(
    (line) => line.remainingToDistributeQty > 0
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-[#231A14]/45 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prep-modal-title"
    >
      <div className="bg-white border border-[#E5DFD5] rounded-xl max-w-3xl w-full p-6 space-y-5 my-8 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#E5DFD5]">
          <div className="min-w-0">
            <p className="font-mono tabular-nums text-xs font-semibold text-[#9A4D16]">
              Guia {summary.note.code} · Encomenda {summary.note.orderCode}
            </p>
            <h2
              id="prep-modal-title"
              className="text-lg font-bold text-[#231A14] mt-0.5"
            >
              Preparar Distribuição — {summary.note.clientName}
            </h2>
            <p className="text-xs text-[#6A5B50] mt-1">
              {summary.note.route}
              {summary.note.clientZone ? ` (${summary.note.clientZone})` : ''}
              {summary.note.clientAddress ? ` · ${summary.note.clientAddress}` : ''}
              {' · Contacto: '}
              <span className="font-mono tabular-nums">
                {summary.clientContact || '—'}
              </span>
              {' · '}
              <span className="font-mono tabular-nums">
                {summary.note.orderDate}
              </span>
              {` (${ORDER_SHIFT_LABELS[summary.note.shift]})`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-[44px] min-w-[44px] rounded-lg border border-[#E5DFD5] text-[#6A5B50] hover:text-[#231A14] hover:bg-[#FAF8F5] inline-flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Fechar preparação"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        <div className="overflow-x-auto border border-[#E5DFD5] rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#FAF8F5] border-b border-[#E5DFD5] text-[#6A5B50]">
                <th className="py-2.5 px-3 font-medium">Ref. Primavera</th>
                <th className="py-2.5 px-3 font-medium">Produto</th>
                <th className="py-2.5 px-3 font-medium">Unidade</th>
                <th className="py-2.5 px-3 font-medium text-right">
                  Qtd. Expedida
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5DFD5]">
              {activeLines.map((line) => (
                <tr key={line.deliveryNoteItemId}>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-[#6A5B50]">
                    {line.primaveraRef || line.internalCode}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-[#231A14]">
                    {line.productName}
                  </td>
                  <td className="py-2.5 px-3 text-[#6A5B50]">{line.unit}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#231A14]">
                    {formatProductionQty(line.remainingToDistributeQty)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#231A14] mb-1.5">
              Código da Distribuição *
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => onChangeCode(e.target.value.toUpperCase())}
              className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] font-mono tabular-nums text-sm text-[#231A14]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#231A14] mb-1.5">
              Distribuidor Responsável *
            </label>
            <input
              type="text"
              list="distributors-datalist"
              value={distributorName}
              onChange={(e) => onChangeDistributorName(e.target.value)}
              placeholder="Nome do motorista / estafeta"
              className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14]"
            />
            <datalist id="distributors-datalist">
              {uniqueDistributors.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#231A14] mb-1.5">
              Data / Hora de Saída *
            </label>
            <input
              type="datetime-local"
              value={departedAt}
              onChange={(e) => onChangeDepartedAt(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14] font-mono tabular-nums"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#231A14] mb-1.5">
            Observações de Distribuição
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => onChangeNotes(e.target.value)}
            placeholder="Instruções de rota, contacto ou entrega..."
            className="w-full px-3 py-2.5 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14]"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-3 pt-3 border-t border-[#E5DFD5]">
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
            onClick={() => onSubmit(false)}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-[#DCD4C8] bg-[#FAF8F5] hover:bg-[#F3EFE9] text-sm font-semibold text-[#231A14] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            Guardar em Preparação
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => onSubmit(true)}
            className="min-h-[44px] px-5 py-2 rounded-lg bg-[#9A4D16] hover:bg-[#7C3D11] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Truck className="w-4 h-4" />
            {saving ? 'A iniciar...' : 'Confirmar Saída para Distribuição'}
          </button>
        </div>
      </div>
    </div>
  );
}
