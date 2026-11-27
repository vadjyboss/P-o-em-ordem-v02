import {
  ClientFormInput,
  OrderStatus,
  ProductCategory,
  ProductUnit,
} from '../types/bakery';

export interface SeedClient extends ClientFormInput {
  id: string;
}

export interface SeedProduct {
  id: string;
  internalCode: string;
  primaveraRef: string;
  name: string;
  category: ProductCategory;
  unit: ProductUnit;
  unitPrice: number;
  status: 'ativo' | 'inativo';
}

export interface SeedOrderItem {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  category: ProductCategory;
  unit: ProductUnit;
  orderedQty: number;
  producedQty: number;
  dispatchedQty: number;
  deliveredQty: number;
}

export interface SeedOrder {
  id: string;
  code: string;
  clientId: string;
  clientName: string;
  route: string;
  status: OrderStatus;
  hasDivergence: boolean;
  divergenceNote: string;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const CAPE_VERDE_SEED_CLIENTS: SeedClient[] = [
  {
    id: 'cli_cv_001',
    code: 'CLI-001',
    name: 'Minimercado Morabeza (Dados de Teste)',
    nif: '214809310',
    contact: '+238 261 42 10 · Encarregado Turno Manhã',
    address: 'Rua 5 de Julho, Nº 48, Plateau',
    zone: 'Plateau',
    route: 'Rota 01 - Plateau / Centro',
    notes: 'Entrega prioritária antes das 06:45. Entrada pela porta lateral.',
    status: 'ativo',
  },
  {
    id: 'cli_cv_002',
    code: 'CLI-002',
    name: 'Hotel Praia Mar Sol (Dados de Teste)',
    nif: '209341220',
    contact: '+238 262 88 40 · Receção & Cozinha',
    address: 'Avenida dos Hotéis, Prainha',
    zone: 'Achada Santo António',
    route: 'Rota 02 - Zona Sul',
    notes: 'Solicita guia de remessa impressa em duplicado para conferência de buffet.',
    status: 'ativo',
  },
  {
    id: 'cli_cv_003',
    code: 'CLI-003',
    name: 'Café Central da Fazenda (Dados de Teste)',
    nif: '221904512',
    contact: '+238 261 73 19 · Balcão Principal',
    address: 'Avenida Cidade de Lisboa, Fazenda',
    zone: 'Fazenda',
    route: 'Rota 01 - Plateau / Centro',
    notes: 'Reforço de pastelaria às sextas-feiras e sábados.',
    status: 'ativo',
  },
  {
    id: 'cli_cv_004',
    code: 'CLI-004',
    name: 'Mercearia Nha Terra (Dados de Teste)',
    nif: '238110490',
    contact: '+238 264 11 05 · Caixa Central',
    address: 'Rua Principal do Palmarejo Grande, Bloco C',
    zone: 'Palmarejo',
    route: 'Rota 02 - Zona Sul',
    notes: 'Aceita devolução de tabuleiros vazios na segunda volta.',
    status: 'ativo',
  },
  {
    id: 'cli_cv_005',
    code: 'CLI-005',
    name: 'Cantina Escolar Achada (Dados de Teste)',
    nif: '',
    contact: '+238 263 54 90 · Coordenação Alimentar',
    address: 'Largo da Escola Secundária, Achada Grande Frente',
    zone: 'Achada Grande',
    route: 'Rota 03 - Zona Leste',
    notes: 'Isento de NIF comercial. Entrega obrigatória entre 07:00 e 07:30.',
    status: 'ativo',
  },
  {
    id: 'cli_cv_006',
    code: 'CLI-006',
    name: 'Restaurante Sabores de Santiago (Dados de Teste)',
    nif: '245670118',
    contact: '+238 262 31 77 · Chefe de Sala',
    address: 'Marginal de Quebra Canela, Lote 12',
    zone: 'Quebra Canela',
    route: 'Rota 02 - Zona Sul',
    notes: 'Encomenda diária de baguetes e pão de forma.',
    status: 'ativo',
  },
  {
    id: 'cli_cv_007',
    code: 'CLI-007',
    name: 'Loja Conveniência Terra Branca (Dados de Teste)',
    nif: '259013440',
    contact: '+238 261 95 22 · Gerência',
    address: 'Rua da Liberdade, Terra Branca',
    zone: 'Terra Branca',
    route: 'Rota 04 - Zona Oeste',
    notes: 'Pagamento semanal mediante conferência das guias.',
    status: 'ativo',
  },
  {
    id: 'cli_cv_008',
    code: 'CLI-008',
    name: 'Quiosque Baía Antiga (Dados de Teste)',
    nif: '211009874',
    contact: '+238 261 18 04 · Atendimento',
    address: 'Praça do Mercado, Sucupira',
    zone: 'Sucupira',
    route: 'Rota 01 - Plateau / Centro',
    notes: 'Conta temporariamente suspensa para obras de remodelação.',
    status: 'inativo',
  },
];

export const CAPE_VERDE_SEED_PRODUCTS: SeedProduct[] = [
  {
    id: 'prd_cv_001',
    internalCode: 'PRD-001',
    primaveraRef: 'PRI.PAO.001',
    name: 'Pão Carcaça Tradicional (Teste)',
    category: 'Pão Tradicional',
    unit: 'Unidade',
    unitPrice: 20,
    status: 'ativo',
  },
  {
    id: 'prd_cv_002',
    internalCode: 'PRD-002',
    primaveraRef: 'PRI.PAO.002',
    name: 'Pão de Forma Branco 500g (Teste)',
    category: 'Pão Tradicional',
    unit: 'Unidade',
    unitPrice: 130,
    status: 'ativo',
  },
  {
    id: 'prd_cv_003',
    internalCode: 'PRD-003',
    primaveraRef: 'PRI.ESP.001',
    name: 'Baguete Francesa Crocante (Teste)',
    category: 'Pão Especial',
    unit: 'Unidade',
    unitPrice: 75,
    status: 'ativo',
  },
  {
    id: 'prd_cv_004',
    internalCode: 'PRD-004',
    primaveraRef: 'PRI.ESP.002',
    name: 'Pão Integral com Sementes (Teste)',
    category: 'Pão Especial',
    unit: 'Unidade',
    unitPrice: 160,
    status: 'ativo',
  },
  {
    id: 'prd_cv_005',
    internalCode: 'PRD-005',
    primaveraRef: 'PRI.PAS.001',
    name: 'Pastel de Nata (Teste)',
    category: 'Pastelaria',
    unit: 'Dúzia',
    unitPrice: 780,
    status: 'ativo',
  },
  {
    id: 'prd_cv_006',
    internalCode: 'PRD-006',
    primaveraRef: 'PRI.PAS.002',
    name: 'Croissant Folhado Manteiga (Teste)',
    category: 'Pastelaria',
    unit: 'Unidade',
    unitPrice: 95,
    status: 'ativo',
  },
  {
    id: 'prd_cv_007',
    internalCode: 'PRD-007',
    primaveraRef: 'PRI.SAL.001',
    name: 'Empada de Frango (Teste)',
    category: 'Salgados',
    unit: 'Unidade',
    unitPrice: 110,
    status: 'ativo',
  },
  {
    id: 'prd_cv_008',
    internalCode: 'PRD-008',
    primaveraRef: 'PRI.SAL.002',
    name: 'Rissol de Camarão (Teste)',
    category: 'Salgados',
    unit: 'Tabuleiro',
    unitPrice: 1800,
    status: 'ativo',
  },
  {
    id: 'prd_cv_009',
    internalCode: 'PRD-009',
    primaveraRef: 'PRI.BOL.001',
    name: 'Bolo de Milho Tradicional (Teste)',
    category: 'Bolos & Encomendas',
    unit: 'Kg',
    unitPrice: 950,
    status: 'ativo',
  },
  {
    id: 'prd_cv_010',
    internalCode: 'PRD-010',
    primaveraRef: 'PRI.ESP.003',
    name: 'Pão de Alho Aromatizado (Teste)',
    category: 'Pão Especial',
    unit: 'Saco',
    unitPrice: 240,
    status: 'inativo',
  },
];

export const CAPE_VERDE_SEED_ORDERS: SeedOrder[] = [
  {
    id: 'ord_cv_001',
    code: 'ENC-2026-001',
    clientId: 'cli_cv_001',
    clientName: 'Minimercado Morabeza (Dados de Teste)',
    route: 'Rota 01 - Plateau / Centro',
    status: 'entregue',
    hasDivergence: false,
    divergenceNote: '',
  },
  {
    id: 'ord_cv_002',
    code: 'ENC-2026-002',
    clientId: 'cli_cv_002',
    clientName: 'Hotel Praia Mar Sol (Dados de Teste)',
    route: 'Rota 02 - Zona Sul',
    status: 'entregue',
    hasDivergence: true,
    divergenceNote: 'Faltaram 10 unidades de Croissant Folhado na conferência da receção.',
  },
  {
    id: 'ord_cv_003',
    code: 'ENC-2026-003',
    clientId: 'cli_cv_003',
    clientName: 'Café Central da Fazenda (Dados de Teste)',
    route: 'Rota 01 - Plateau / Centro',
    status: 'em_distribuicao',
    hasDivergence: false,
    divergenceNote: '',
  },
  {
    id: 'ord_cv_004',
    code: 'ENC-2026-004',
    clientId: 'cli_cv_004',
    clientName: 'Mercearia Nha Terra (Dados de Teste)',
    route: 'Rota 02 - Zona Sul',
    status: 'confirmada',
    hasDivergence: false,
    divergenceNote: '',
  },
  {
    id: 'ord_cv_005',
    code: 'ENC-2026-005',
    clientId: 'cli_cv_005',
    clientName: 'Cantina Escolar Achada (Dados de Teste)',
    route: 'Rota 03 - Zona Leste',
    status: 'confirmada',
    hasDivergence: true,
    divergenceNote: 'Produção de Pão Carcaça 20 un. abaixo da encomenda inicial.',
  },
  {
    id: 'ord_cv_006',
    code: 'ENC-2026-006',
    clientId: 'cli_cv_006',
    clientName: 'Restaurante Sabores de Santiago (Dados de Teste)',
    route: 'Rota 02 - Zona Sul',
    status: 'pendente',
    hasDivergence: false,
    divergenceNote: '',
  },
];

export const CAPE_VERDE_SEED_ORDER_ITEMS: SeedOrderItem[] = [
  {
    id: 'oi_cv_001',
    orderId: 'ord_cv_001',
    productId: 'prd_cv_001',
    productName: 'Pão Carcaça Tradicional (Teste)',
    category: 'Pão Tradicional',
    unit: 'Unidade',
    orderedQty: 300,
    producedQty: 300,
    dispatchedQty: 300,
    deliveredQty: 300,
  },
  {
    id: 'oi_cv_002',
    orderId: 'ord_cv_001',
    productId: 'prd_cv_002',
    productName: 'Pão de Forma Branco 500g (Teste)',
    category: 'Pão Tradicional',
    unit: 'Unidade',
    orderedQty: 25,
    producedQty: 25,
    dispatchedQty: 25,
    deliveredQty: 25,
  },
  {
    id: 'oi_cv_003',
    orderId: 'ord_cv_002',
    productId: 'prd_cv_003',
    productName: 'Baguete Francesa Crocante (Teste)',
    category: 'Pão Especial',
    unit: 'Unidade',
    orderedQty: 60,
    producedQty: 60,
    dispatchedQty: 60,
    deliveredQty: 60,
  },
  {
    id: 'oi_cv_004',
    orderId: 'ord_cv_002',
    productId: 'prd_cv_006',
    productName: 'Croissant Folhado Manteiga (Teste)',
    category: 'Pastelaria',
    unit: 'Unidade',
    orderedQty: 80,
    producedQty: 80,
    dispatchedQty: 70,
    deliveredQty: 70,
  },
  {
    id: 'oi_cv_005',
    orderId: 'ord_cv_003',
    productId: 'prd_cv_005',
    productName: 'Pastel de Nata (Teste)',
    category: 'Pastelaria',
    unit: 'Dúzia',
    orderedQty: 6,
    producedQty: 6,
    dispatchedQty: 6,
    deliveredQty: 0,
  },
  {
    id: 'oi_cv_006',
    orderId: 'ord_cv_003',
    productId: 'prd_cv_007',
    productName: 'Empada de Frango (Teste)',
    category: 'Salgados',
    unit: 'Unidade',
    orderedQty: 40,
    producedQty: 40,
    dispatchedQty: 40,
    deliveredQty: 0,
  },
  {
    id: 'oi_cv_007',
    orderId: 'ord_cv_004',
    productId: 'prd_cv_004',
    productName: 'Pão Integral com Sementes (Teste)',
    category: 'Pão Especial',
    unit: 'Unidade',
    orderedQty: 30,
    producedQty: 30,
    dispatchedQty: 0,
    deliveredQty: 0,
  },
  {
    id: 'oi_cv_008',
    orderId: 'ord_cv_005',
    productId: 'prd_cv_001',
    productName: 'Pão Carcaça Tradicional (Teste)',
    category: 'Pão Tradicional',
    unit: 'Unidade',
    orderedQty: 250,
    producedQty: 230,
    dispatchedQty: 0,
    deliveredQty: 0,
  },
  {
    id: 'oi_cv_009',
    orderId: 'ord_cv_006',
    productId: 'prd_cv_008',
    productName: 'Rissol de Camarão (Teste)',
    category: 'Salgados',
    unit: 'Tabuleiro',
    orderedQty: 4,
    producedQty: 0,
    dispatchedQty: 0,
    deliveredQty: 0,
  },
  {
    id: 'oi_cv_010',
    orderId: 'ord_cv_006',
    productId: 'prd_cv_009',
    productName: 'Bolo de Milho Tradicional (Teste)',
    category: 'Bolos & Encomendas',
    unit: 'Kg',
    orderedQty: 8,
    producedQty: 0,
    dispatchedQty: 0,
    deliveredQty: 0,
  },
];
