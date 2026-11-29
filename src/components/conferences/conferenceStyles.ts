import {
  ConferenceDivergenceReason,
  ConferenceStatus,
  DELIVERY_DIVERGENCE_REASON_LABELS,
  RETURN_REASON_LABELS,
  ReturnReason,
  ReturnStatus,
} from '../../types/bakery';

export const CONFERENCE_DIVERGENCE_REASON_LABELS: Record<
  ConferenceDivergenceReason,
  string
> = {
  ...DELIVERY_DIVERGENCE_REASON_LABELS,
  cliente_recusou: RETURN_REASON_LABELS.cliente_recusou,
  produto_incorreto: RETURN_REASON_LABELS.produto_incorreto,
  quantidade_excedente: RETURN_REASON_LABELS.quantidade_excedente,
  produto_nao_vendido: RETURN_REASON_LABELS.produto_nao_vendido,
};

export function getConferenceStatusTone(status: ConferenceStatus): string {
  switch (status) {
    case 'conferida':
      return 'text-[#15803D] bg-[#F0FDF4] border-[#BBF7D0]';
    case 'com_divergencia':
      return 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]';
    case 'retificada':
      return 'text-[#9A4D16] bg-[#FFF7ED] border-[#FED7AA]';
    case 'em_conferencia':
      return 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]';
    case 'pendente':
    default:
      return 'text-[#52453B] bg-[#FAF8F5] border-[#E5DFD5]';
  }
}

export function getReturnStatusTone(status: ReturnStatus): string {
  switch (status) {
    case 'retificada':
      return 'text-[#9A4D16] bg-[#FFF7ED] border-[#FED7AA]';
    case 'ativa':
    default:
      return 'text-[#15803D] bg-[#F0FDF4] border-[#BBF7D0]';
  }
}

export function getReturnReasonTone(reason: ReturnReason): string {
  switch (reason) {
    case 'produto_danificado':
    case 'produto_incorreto':
      return 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]';
    case 'cliente_recusou':
    case 'cliente_ausente':
      return 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]';
    case 'quantidade_excedente':
    case 'produto_nao_vendido':
      return 'text-[#9A4D16] bg-[#FFF7ED] border-[#FED7AA]';
    case 'outro':
    default:
      return 'text-[#52453B] bg-[#F3EFE9] border-[#DCD4C8]';
  }
}
