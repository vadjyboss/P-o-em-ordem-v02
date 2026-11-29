import React from 'react';
import {DeliveryRecord} from '../../types/bakery';

interface DeliveryInterruptModalProps {
  delivery: DeliveryRecord;
  reason: string;
  notes: string;
  error: string;
  saving: boolean;
  onChangeReason: (value: string) => void;
  onChangeNotes: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export function DeliveryInterruptModal({
  delivery,
  reason,
  notes,
  error,
  saving,
  onChangeReason,
  onChangeNotes,
  onClose,
  onConfirm,
}: DeliveryInterruptModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 bg-[#231A14]/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="interrupt-modal-title"
    >
      <div className="bg-white border border-[#E5DFD5] rounded-xl max-w-lg w-full p-6 space-y-4">
        <div>
          <h2
            id="interrupt-modal-title"
            className="text-lg font-bold text-[#231A14]"
          >
            Interromper Distribuição {delivery.code}
          </h2>
          <p className="text-xs text-[#6A5B50] mt-1">
            Ao interromper esta distribuição, a guia{' '}
            <span className="font-mono tabular-nums font-medium text-[#231A14]">
              {delivery.deliveryNoteCode}
            </span>{' '}
            poderá posteriormente reiniciar uma nova entrega apenas para as
            quantidades ainda não entregues.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-[#231A14] mb-1.5">
            Motivo da Interrupção (mín. 5 caracteres) *
          </label>
          <input
            type="text"
            value={reason}
            onChange={(e) => onChangeReason(e.target.value)}
            placeholder="Ex.: Avaria na viatura ou encerramento inesperado do cliente..."
            className="w-full min-h-[44px] px-3 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#231A14] mb-1.5">
            Notas Adicionais
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => onChangeNotes(e.target.value)}
            className="w-full px-3 py-2.5 rounded-lg border border-[#DCD4C8] text-sm text-[#231A14]"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[#E5DFD5]">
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
            onClick={onConfirm}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {saving ? 'A interromper...' : 'Confirmar Interrupção'}
          </button>
        </div>
      </div>
    </div>
  );
}
