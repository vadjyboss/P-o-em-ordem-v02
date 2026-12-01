import {
  BakerySettingsInput,
  BakerySettingsRecord,
  ClientRecord,
  ModuleId,
  OperatorRole,
  OrderShift,
  ProductRecord,
  RouteConfigInput,
  RouteConfigRecord,
} from '../types/bakery';

export const DEFAULT_MODULES_BY_ROLE: Record<OperatorRole, ModuleId[]> = {
  administracao: [
    'dashboard',
    'clientes',
    'produtos',
    'encomendas',
    'producao',
    'guias',
    'distribuicao',
    'conferencia',
    'relatorios',
    'configuracoes',
  ],
  producao: ['dashboard', 'produtos', 'encomendas', 'producao'],
  expedicao: ['dashboard', 'encomendas', 'producao', 'guias', 'distribuicao'],
  distribuicao: ['dashboard', 'guias', 'distribuicao'],
  conferencia: ['dashboard', 'distribuicao', 'conferencia', 'relatorios'],
};

export function createDefaultBakerySettingsInput(
  defaultOperatorName = 'Administração Palácio do Pão'
): BakerySettingsInput {
  return {
    bakeryName: 'Padaria Palácio do Pão',
    tradeNif: '',
    address: 'Cidade da Praia, Santiago, Cabo Verde',
    phone: '+238 261 00 00',
    email: '',
    defaultOperatorName: defaultOperatorName.trim() || 'Administração',
    defaultShift: 'manha',
    morningOrderCutoff: '18:00',
    afternoonOrderCutoff: '11:00',
    cutoffMode: 'aviso',
    cutoffNotes:
      'Encomendas do turno da manhã encerram às 18:00 da véspera; turno da tarde encerra às 11:00 do próprio dia.',
    primaveraCompanyCode: 'PALACIOPAO',
    primaveraOrderSeries: 'ENC',
    primaveraDeliverySeries: 'GR',
    primaveraReturnSeries: 'DEV',
    primaveraDefaultVatRate: 15,
    primaveraCsvDelimiter: ';',
    primaveraIncludeTestDataDefault: true,
  };
}

export function settingsRecordToInput(
  record?: BakerySettingsRecord | null,
  fallbackOperatorName?: string
): BakerySettingsInput {
  if (!record) {
    return createDefaultBakerySettingsInput(fallbackOperatorName);
  }
  return {
    bakeryName: record.bakeryName,
    tradeNif: record.tradeNif,
    address: record.address,
    phone: record.phone,
    email: record.email,
    defaultOperatorName: record.defaultOperatorName,
    defaultShift: record.defaultShift,
    morningOrderCutoff: record.morningOrderCutoff,
    afternoonOrderCutoff: record.afternoonOrderCutoff,
    cutoffMode: record.cutoffMode,
    cutoffNotes: record.cutoffNotes,
    primaveraCompanyCode: record.primaveraCompanyCode,
    primaveraOrderSeries: record.primaveraOrderSeries,
    primaveraDeliverySeries: record.primaveraDeliverySeries,
    primaveraReturnSeries: record.primaveraReturnSeries,
    primaveraDefaultVatRate: record.primaveraDefaultVatRate,
    primaveraCsvDelimiter: record.primaveraCsvDelimiter,
    primaveraIncludeTestDataDefault: record.primaveraIncludeTestDataDefault,
  };
}

function parseHhMmToMinutes(hhmm: string): number | null {
  const match = /^([01][0-9]|2[0-3]):([0-5][0-9])$/.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function toLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface CutoffEvaluationResult {
  isPastCutoff: boolean;
  cutoffTime: string;
  mode: BakerySettingsInput['cutoffMode'];
  message: string;
}

/**
 * Evaluates whether an order for `orderDate` (YYYY-MM-DD) and `shift`
 * is past the configured cutoff schedule relative to `now`.
 * - Morning shift (`manha`) cuts off on the previous calendar day at `morningOrderCutoff` (default 18:00).
 * - Afternoon shift (`tarde`) cuts off on `orderDate` itself at `afternoonOrderCutoff` (default 11:00).
 */
export function evaluateOrderCutoffStatus(
  orderDate: string,
  shift: OrderShift,
  settings: Pick<
    BakerySettingsInput,
    'morningOrderCutoff' | 'afternoonOrderCutoff' | 'cutoffMode'
  >,
  now: Date = new Date()
): CutoffEvaluationResult {
  const cutoffTime =
    shift === 'manha'
      ? settings.morningOrderCutoff
      : settings.afternoonOrderCutoff;

  if (settings.cutoffMode === 'livre') {
    return {
      isPastCutoff: false,
      cutoffTime,
      mode: settings.cutoffMode,
      message: 'Sem restrição de horário ativa.',
    };
  }

  const targetMatch = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(
    orderDate.trim()
  );
  const cutoffMinutes = parseHhMmToMinutes(cutoffTime);
  if (!targetMatch || cutoffMinutes === null) {
    return {
      isPastCutoff: false,
      cutoffTime,
      mode: settings.cutoffMode,
      message: 'Horário de corte dentro do prazo.',
    };
  }

  const targetDateObj = new Date(
    Number(targetMatch[1]),
    Number(targetMatch[2]) - 1,
    Number(targetMatch[3]),
    12,
    0,
    0
  );

  // Morning production cuts off on the eve of orderDate; afternoon cuts off on orderDate
  const cutoffDateObj = new Date(targetDateObj);
  if (shift === 'manha') {
    cutoffDateObj.setDate(cutoffDateObj.getDate() - 1);
  }
  const cutoffDateIso = toLocalIsoDate(cutoffDateObj);
  const nowDateIso = toLocalIsoDate(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const isPastCutoff =
    nowDateIso > cutoffDateIso ||
    (nowDateIso === cutoffDateIso && nowMinutes > cutoffMinutes);

  if (!isPastCutoff) {
    return {
      isPastCutoff: false,
      cutoffTime,
      mode: settings.cutoffMode,
      message:
        shift === 'manha'
          ? `Dentro do prazo (corte ${cutoffDateIso} às ${cutoffTime}).`
          : `Dentro do prazo (corte ${cutoffDateIso} às ${cutoffTime}).`,
    };
  }

  return {
    isPastCutoff: true,
    cutoffTime,
    mode: settings.cutoffMode,
    message:
      settings.cutoffMode === 'bloqueio'
        ? `Horário de corte ultrapassado (${cutoffDateIso} às ${cutoffTime}). Novas encomendas bloqueadas pelas configurações.`
        : `Horário de corte ultrapassado (${cutoffDateIso} às ${cutoffTime}). Encomenda sujeita a confirmação de produção.`,
  };
}

/**
 * Extracts distinct routes from clients that do not yet exist in `existingRoutes`.
 */
export function deriveMissingRouteConfigsFromClients(
  clients: ClientRecord[],
  existingRoutes: RouteConfigRecord[]
): RouteConfigInput[] {
  const existingNames = new Set(
    existingRoutes.map((r) => r.name.trim().toLowerCase())
  );
  const existingCodes = new Set(
    existingRoutes.map((r) => r.code.trim().toUpperCase())
  );

  const grouped = new Map<string, {name: string; zones: Set<string>; anyActive: boolean}>();
  for (const client of clients) {
    const cleanRoute = client.route.trim();
    if (!cleanRoute) continue;
    const key = cleanRoute.toLowerCase();
    if (existingNames.has(key)) continue;

    const current = grouped.get(key) ?? {
      name: cleanRoute,
      zones: new Set<string>(),
      anyActive: false,
    };
    if (client.zone.trim()) {
      current.zones.add(client.zone.trim());
    }
    if (client.status === 'ativo') {
      current.anyActive = true;
    }
    grouped.set(key, current);
  }

  const results: RouteConfigInput[] = [];
  let seq = existingRoutes.length + 1;
  for (const entry of grouped.values()) {
    let code = `RT-${String(seq).padStart(2, '0')}`;
    while (existingCodes.has(code)) {
      seq += 1;
      code = `RT-${String(seq).padStart(2, '0')}`;
    }
    existingCodes.add(code);
    seq += 1;

    const zonesText =
      entry.zones.size > 0
        ? Array.from(entry.zones).slice(0, 3).join(', ').slice(0, 60)
        : 'Praia';

    results.push({
      code,
      name: entry.name.slice(0, 60),
      zone: zonesText.length >= 2 ? zonesText : 'Praia',
      defaultShift: 'manha',
      cutoffTime: '06:30',
      vehicleOrTeam: '',
      notes: 'Importada automaticamente da ficha de clientes.',
      status: entry.anyActive ? 'ativo' : 'inativo',
    });
  }

  return results;
}

export function buildPrimaveraPreviewCsvSample(
  settings: BakerySettingsInput,
  sampleProduct?: ProductRecord | null
): string {
  const d = settings.primaveraCsvDelimiter || ';';
  const ref = sampleProduct?.primaveraRef || 'PRIM-PAO-001';
  const code = sampleProduct?.internalCode || 'PAO-001';
  const name = sampleProduct?.name || 'Pão Carcaça Tradicional';
  const price = sampleProduct?.unitPrice ?? 15;
  const header = [
    'EmpresaPrimavera',
    'SerieGR',
    'RefPrimavera',
    'CodigoInterno',
    'Artigo',
    'IVA(%)',
    'PrecoUnitCVE',
    'QtdLiquida',
    'TotalLiquidoCVE',
  ].join(d);
  const row = [
    settings.primaveraCompanyCode || 'PALACIOPAO',
    settings.primaveraDeliverySeries || 'GR',
    ref,
    code,
    name,
    String(settings.primaveraDefaultVatRate ?? 15),
    String(price),
    '120',
    String(Math.round(price * 120 * 100) / 100),
  ].join(d);

  return `${header}\n${row}`;
}
