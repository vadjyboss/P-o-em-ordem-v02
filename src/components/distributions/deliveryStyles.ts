import {DeliveryNoteStatus, DeliveryStatus} from '../../types/bakery';

export const NOTE_STATUS_LABELS: Record<DeliveryNoteStatus, string> = {
  emitida: 'Emitida',
  anulada: 'Anulada',
  retificada: 'Retificada',
};

export function getDeliveryStatusTone(status: DeliveryStatus): string {
  switch (status) {
    case 'entregue':
      return 'text-[#15803D] bg-[#F0FDF4] border-[#BBF7D0]';
    case 'entregue_com_divergencia':
      return 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]';
    case 'entrega_parcial':
      return 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]';
    case 'em_distribuicao':
      return 'text-[#9A4D16] bg-[#FFF7ED] border-[#FED7AA]';
    case 'distribuicao_interrompida':
      return 'text-[#52453B] bg-[#F3EFE9] border-[#DCD4C8]';
    case 'preparacao':
    default:
      return 'text-[#231A14] bg-[#FAF8F5] border-[#E5DFD5]';
  }
}
