import {
  ALL_MODULE_IDS,
  BakerySettingsInput,
  ClientFormInput,
  ClientRecord,
  ConferenceRectifyInput,
  ConferenceSaveInput,
  CSV_DELIMITERS,
  DELIVERY_DIVERGENCE_REASONS,
  DeliveryCorrectionInput,
  DeliveryCreateInput,
  DeliveryDivergenceReason,
  DeliveryNoteCreateInput,
  DeliveryOutcomeInput,
  DeliveryStatus,
  isDeliveryConcluded,
  ModuleId,
  OPERATOR_ROLES,
  OperatorProfileInput,
  ORDER_CUTOFF_MODES,
  OrderFormInput,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  ProductFormInput,
  ProductRecord,
  ProductUnit,
  ProductionSheetFormInput,
  RETURN_REASON_LIST,
  ReturnCreateInput,
  ReturnReason,
  ReturnRectifyInput,
  RouteConfigInput,
} from '../types/bakery';

/**
 * Limits and regex patterns synchronized verbatim with firebase-blueprint.json
 * and firestore.rules to prevent payload rejections.
 */
export const BLUEPRINT_CONSTRAINTS = {
  client: {
    codeMin: 2,
    codeMax: 32,
    codePattern: /^[A-Z0-9\-_]+$/,
    nameMin: 2,
    nameMax: 120,
    nifMax: 20,
    nifPattern: /^[0-9]{9}$/,
    contactMin: 3,
    contactMax: 60,
    addressMin: 2,
    addressMax: 200,
    zoneMin: 2,
    zoneMax: 60,
    routeMin: 2,
    routeMax: 60,
    notesMax: 500,
  },
  product: {
    internalCodeMin: 2,
    internalCodeMax: 32,
    internalCodePattern: /^[A-Z0-9\-_]+$/,
    primaveraRefMin: 2,
    primaveraRefMax: 40,
    primaveraRefPattern: /^[A-Za-z0-9\-_.]+$/,
    nameMin: 2,
    nameMax: 120,
    minPrice: 0.01,
    maxPrice: 1000000,
  },
  order: {
    codeMin: 2,
    codeMax: 32,
    codePattern: /^[A-Z0-9\-_]+$/,
    datePattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
    notesMax: 500,
    divergenceNoteMax: 250,
    maxQty: 100000,
  },
  production: {
    codeMin: 2,
    codeMax: 32,
    codePattern: /^[A-Z0-9\-_]+$/,
    datePattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
    routeScopeMin: 2,
    routeScopeMax: 60,
    responsibleMin: 2,
    responsibleMax: 120,
    notesMax: 500,
    itemNotesMax: 250,
    maxQty: 100000,
    maxSourceOrders: 100,
  },
  deliveryNote: {
    codeMin: 2,
    codeMax: 32,
    codePattern: /^[A-Z0-9\-_]+$/,
    responsibleMin: 2,
    responsibleMax: 120,
    justificationMin: 5,
    justificationMax: 300,
    notesMax: 500,
    itemNotesMax: 250,
    maxQty: 100000,
  },
  delivery: {
    codeMin: 2,
    codeMax: 32,
    codePattern: /^[A-Z0-9\-_]+$/,
    distributorMin: 2,
    distributorMax: 120,
    receivedByMin: 2,
    receivedByMax: 120,
    justificationMin: 5,
    justificationMax: 300,
    interruptionMin: 5,
    interruptionMax: 300,
    notesMax: 500,
    itemNotesMax: 250,
    maxQty: 100000,
  },
  conference: {
    codeMin: 2,
    codeMax: 32,
    codePattern: /^[A-Z0-9\-_]+$/,
    responsibleMin: 2,
    responsibleMax: 120,
    justificationMin: 5,
    justificationMax: 300,
    notesMax: 500,
    itemNotesMax: 250,
    maxQty: 100000,
  },
  deliveryReturn: {
    codeMin: 2,
    codeMax: 32,
    codePattern: /^[A-Z0-9\-_]+$/,
    responsibleMin: 2,
    responsibleMax: 120,
    justificationMin: 5,
    justificationMax: 300,
    notesMax: 500,
    itemNotesMax: 250,
    maxQty: 100000,
  },
  settings: {
    bakeryNameMin: 2,
    bakeryNameMax: 120,
    nifPattern: /^[0-9]{9}$/,
    nifMax: 20,
    addressMin: 2,
    addressMax: 200,
    phoneMin: 3,
    phoneMax: 60,
    emailMax: 120,
    emailPattern: /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/,
    operatorMin: 2,
    operatorMax: 120,
    timePattern: /^([01][0-9]|2[0-3]):[0-5][0-9]$/,
    cutoffNotesMax: 300,
    primaveraCompanyMin: 2,
    primaveraCompanyMax: 24,
    primaveraSeriesMin: 1,
    primaveraSeriesMax: 12,
    primaveraCodePattern: /^[A-Z0-9\-_]+$/,
    maxVatRate: 30,
  },
  routeConfig: {
    codeMin: 2,
    codeMax: 32,
    codePattern: /^[A-Z0-9\-_]+$/,
    nameMin: 2,
    nameMax: 60,
    zoneMin: 2,
    zoneMax: 60,
    timePattern: /^([01][0-9]|2[0-3]):[0-5][0-9]$/,
    vehicleMax: 80,
    notesMax: 300,
  },
  operatorProfile: {
    codeMin: 2,
    codeMax: 32,
    codePattern: /^[A-Z0-9\-_]+$/,
    nameMin: 2,
    nameMax: 120,
    emailMax: 120,
    emailPattern: /^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$/,
    defaultRouteMax: 60,
    notesMax: 300,
    maxModules: 10,
  },
} as const;

export type ValidationErrors<T> = Partial<Record<keyof T, string>>;

export function sanitizeClientInput(input: ClientFormInput): ClientFormInput {
  const c = BLUEPRINT_CONSTRAINTS.client;
  return {
    code: input.code.trim().toUpperCase().slice(0, c.codeMax),
    name: input.name.trim().slice(0, c.nameMax),
    nif: input.nif.trim().slice(0, c.nifMax),
    contact: input.contact.trim().slice(0, c.contactMax),
    address: input.address.trim().slice(0, c.addressMax),
    zone: input.zone.trim().slice(0, c.zoneMax),
    route: input.route.trim().slice(0, c.routeMax),
    notes: input.notes.trim().slice(0, c.notesMax),
    status: input.status === 'inativo' ? 'inativo' : 'ativo',
  };
}

export function validateClientInput(
  raw: ClientFormInput,
  existingCodes: {id: string; code: string}[],
  editingId?: string
): ValidationErrors<ClientFormInput> {
  const data = sanitizeClientInput(raw);
  const c = BLUEPRINT_CONSTRAINTS.client;
  const errors: ValidationErrors<ClientFormInput> = {};

  if (data.code.length < c.codeMin || data.code.length > c.codeMax) {
    errors.code = `O código deve ter entre ${c.codeMin} e ${c.codeMax} caracteres.`;
  } else if (!c.codePattern.test(data.code)) {
    errors.code =
      'Use apenas letras maiúsculas, números, hífen (-) ou underscore (_).';
  } else if (
    existingCodes.some(
      (item) => item.code.toUpperCase() === data.code && item.id !== editingId
    )
  ) {
    errors.code = `Já existe um cliente registado com o código ${data.code}.`;
  }

  if (data.name.length < c.nameMin) {
    errors.name = `O nome deve ter pelo menos ${c.nameMin} caracteres.`;
  }

  if (data.nif.length > 0 && !c.nifPattern.test(data.nif)) {
    errors.nif =
      'O NIF em Cabo Verde deve conter exatamente 9 dígitos numéricos (ou ficar vazio).';
  }

  if (data.contact.length < c.contactMin) {
    errors.contact = `Indique um contacto válido (mínimo ${c.contactMin} caracteres).`;
  }

  if (data.address.length < c.addressMin) {
    errors.address = `A morada deve ter pelo menos ${c.addressMin} caracteres.`;
  }

  if (data.zone.length < c.zoneMin) {
    errors.zone = 'Indique a zona de entrega.';
  }

  if (data.route.length < c.routeMin) {
    errors.route = 'Indique a rota operacional.';
  }

  return errors;
}

export function sanitizeProductInput(input: ProductFormInput): {
  internalCode: string;
  primaveraRef: string;
  name: string;
  category: ProductFormInput['category'];
  unit: ProductFormInput['unit'];
  unitPrice: number;
  status: ProductFormInput['status'];
} {
  const p = BLUEPRINT_CONSTRAINTS.product;
  const parsedPrice = Number(input.unitPrice.replace(',', '.'));
  return {
    internalCode: input.internalCode
      .trim()
      .toUpperCase()
      .slice(0, p.internalCodeMax),
    primaveraRef: input.primaveraRef.trim().slice(0, p.primaveraRefMax),
    name: input.name.trim().slice(0, p.nameMax),
    category: PRODUCT_CATEGORIES.includes(input.category)
      ? input.category
      : 'Pão Tradicional',
    unit: PRODUCT_UNITS.includes(input.unit) ? input.unit : 'Unidade',
    unitPrice: Number.isFinite(parsedPrice)
      ? Math.round(parsedPrice * 100) / 100
      : 0,
    status: input.status === 'inativo' ? 'inativo' : 'ativo',
  };
}

export function validateProductInput(
  raw: ProductFormInput,
  existingCodes: {id: string; internalCode: string; primaveraRef: string}[],
  editingId?: string
): ValidationErrors<ProductFormInput> {
  const p = BLUEPRINT_CONSTRAINTS.product;
  const sanitized = sanitizeProductInput(raw);
  const errors: ValidationErrors<ProductFormInput> = {};

  if (
    sanitized.internalCode.length < p.internalCodeMin ||
    sanitized.internalCode.length > p.internalCodeMax
  ) {
    errors.internalCode = `O código interno deve ter entre ${p.internalCodeMin} e ${p.internalCodeMax} caracteres.`;
  } else if (!p.internalCodePattern.test(sanitized.internalCode)) {
    errors.internalCode =
      'Use apenas letras maiúsculas, números, hífen (-) ou underscore (_).';
  } else if (
    existingCodes.some(
      (item) =>
        item.internalCode.toUpperCase() === sanitized.internalCode &&
        item.id !== editingId
    )
  ) {
    errors.internalCode = `Já existe um produto com o código interno ${sanitized.internalCode}.`;
  }

  if (
    sanitized.primaveraRef.length < p.primaveraRefMin ||
    sanitized.primaveraRef.length > p.primaveraRefMax
  ) {
    errors.primaveraRef = `A referência Primavera deve ter entre ${p.primaveraRefMin} e ${p.primaveraRefMax} caracteres.`;
  } else if (!p.primaveraRefPattern.test(sanitized.primaveraRef)) {
    errors.primaveraRef =
      'Use apenas letras, números, hífen (-), ponto (.) ou underscore (_).';
  }

  if (sanitized.name.length < p.nameMin) {
    errors.name = `O nome do produto deve ter pelo menos ${p.nameMin} caracteres.`;
  }

  if (!PRODUCT_CATEGORIES.includes(raw.category)) {
    errors.category = 'Selecione uma categoria válida.';
  }

  if (!PRODUCT_UNITS.includes(raw.unit)) {
    errors.unit = 'Selecione uma unidade de medida válida.';
  }

  const parsedPrice = Number(raw.unitPrice.replace(',', '.'));
  if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
    errors.unitPrice = 'O preço unitário deve ser superior a 0 CVE.';
  } else if (parsedPrice > p.maxPrice) {
    errors.unitPrice = `O preço unitário não pode exceder ${p.maxPrice} CVE.`;
  }

  return errors;
}

export function sanitizeOrderInput(input: OrderFormInput): OrderFormInput {
  const o = BLUEPRINT_CONSTRAINTS.order;
  return {
    code: input.code.trim().toUpperCase().slice(0, o.codeMax),
    clientId: input.clientId.trim(),
    orderDate: input.orderDate.trim().slice(0, 10),
    shift: input.shift === 'tarde' ? 'tarde' : 'manha',
    notes: input.notes.trim().slice(0, o.notesMax),
    items: input.items.map((item) => ({
      ...item,
      orderedQty: Number.isFinite(item.orderedQty)
        ? Math.round(item.orderedQty * 100) / 100
        : 0,
    })),
  };
}

export function validateOrderInput(
  raw: OrderFormInput,
  clients: ClientRecord[],
  products: ProductRecord[],
  existingOrderCodes: {id: string; code: string}[],
  editingOrderId?: string
): ValidationErrors<OrderFormInput> {
  const o = BLUEPRINT_CONSTRAINTS.order;
  const data = sanitizeOrderInput(raw);
  const errors: ValidationErrors<OrderFormInput> = {};

  if (data.code.length < o.codeMin || data.code.length > o.codeMax) {
    errors.code = `O código da encomenda deve ter entre ${o.codeMin} e ${o.codeMax} caracteres.`;
  } else if (!o.codePattern.test(data.code)) {
    errors.code =
      'Use apenas letras maiúsculas, números, hífen (-) ou underscore (_).';
  } else if (
    existingOrderCodes.some(
      (item) => item.code.toUpperCase() === data.code && item.id !== editingOrderId
    )
  ) {
    errors.code = `Já existe uma encomenda com o código ${data.code}.`;
  }

  const selectedClient = clients.find((c) => c.id === data.clientId);
  if (!selectedClient) {
    errors.clientId = 'Selecione um cliente válido para a encomenda.';
  } else if (selectedClient.status !== 'ativo') {
    errors.clientId =
      'Não é possível criar ou editar encomenda para um cliente inativo.';
  }

  if (!o.datePattern.test(data.orderDate)) {
    errors.orderDate = 'Indique uma data válida no formato AAAA-MM-DD.';
  }

  if (data.items.length === 0) {
    errors.items = 'Adicione pelo menos um produto à encomenda.';
  } else {
    const seenProducts = new Set<string>();
    for (const line of data.items) {
      if (seenProducts.has(line.productId)) {
        errors.items = `O produto "${line.productName}" está duplicado na encomenda.`;
        break;
      }
      seenProducts.add(line.productId);

      const catalogProduct = products.find((p) => p.id === line.productId);
      if (!editingOrderId && catalogProduct && catalogProduct.status !== 'ativo') {
        errors.items = `O produto "${line.productName}" encontra-se inativo no catálogo.`;
        break;
      }
      if (catalogProduct && catalogProduct.status !== 'ativo' && !line.existingItemId) {
        errors.items = `O produto "${line.productName}" encontra-se inativo e não pode ser adicionado.`;
        break;
      }

      if (
        !Number.isFinite(line.orderedQty) ||
        line.orderedQty <= 0 ||
        line.orderedQty > o.maxQty
      ) {
        errors.items = `A quantidade de "${line.productName}" deve ser superior a 0.`;
        break;
      }
    }
  }

  return errors;
}

export function formatCurrencyCVE(value: number): string {
  return `${new Intl.NumberFormat('pt-PT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)} CVE`;
}

export function unitAllowsDecimals(unit: ProductUnit): boolean {
  return unit === 'Kg' || unit === 'Dúzia';
}

export function normalizeProductionQty(qty: number, unit: ProductUnit): number {
  if (!Number.isFinite(qty)) return 0;
  const clamped = Math.max(0, qty);
  return unitAllowsDecimals(unit)
    ? Math.round(clamped * 100) / 100
    : Math.round(clamped);
}

export function validateProductionQuantity(
  qty: number,
  unit: ProductUnit,
  fieldLabel = 'Quantidade'
): string | null {
  if (!Number.isFinite(qty)) {
    return `${fieldLabel} inválida.`;
  }
  if (qty < 0) {
    return `${fieldLabel} não pode ser negativa.`;
  }
  if (qty > BLUEPRINT_CONSTRAINTS.production.maxQty) {
    return `${fieldLabel} não pode exceder ${BLUEPRINT_CONSTRAINTS.production.maxQty}.`;
  }
  if (!unitAllowsDecimals(unit) && !Number.isInteger(qty)) {
    return `${fieldLabel} para a unidade "${unit}" deve ser um número inteiro.`;
  }
  return null;
}

export function sanitizeProductionSheetInput(
  input: ProductionSheetFormInput
): ProductionSheetFormInput {
  const p = BLUEPRINT_CONSTRAINTS.production;
  return {
    code: input.code.trim().toUpperCase().slice(0, p.codeMax),
    productionDate: input.productionDate.trim().slice(0, 10),
    shift: input.shift === 'tarde' ? 'tarde' : 'manha',
    routeScope: input.routeScope.trim().slice(0, p.routeScopeMax),
    responsibleName: input.responsibleName.trim().slice(0, p.responsibleMax),
    notes: input.notes.trim().slice(0, p.notesMax),
  };
}

export function validateProductionSheetInput(
  raw: ProductionSheetFormInput,
  existingCodes: {id: string; code: string}[],
  consolidatedCount: number
): ValidationErrors<ProductionSheetFormInput> {
  const p = BLUEPRINT_CONSTRAINTS.production;
  const data = sanitizeProductionSheetInput(raw);
  const errors: ValidationErrors<ProductionSheetFormInput> = {};

  if (data.code.length < p.codeMin || data.code.length > p.codeMax) {
    errors.code = `O código da folha deve ter entre ${p.codeMin} e ${p.codeMax} caracteres.`;
  } else if (!p.codePattern.test(data.code)) {
    errors.code =
      'Use apenas letras maiúsculas, números, hífen (-) ou underscore (_).';
  } else if (
    existingCodes.some((item) => item.code.toUpperCase() === data.code)
  ) {
    errors.code = `Já existe uma folha de produção com o código ${data.code}.`;
  }

  if (!p.datePattern.test(data.productionDate)) {
    errors.productionDate =
      'Indique uma data válida no formato AAAA-MM-DD.';
  }

  if (data.routeScope.length < p.routeScopeMin) {
    errors.routeScope = 'Indique o âmbito da rota.';
  }

  if (data.responsibleName.length < p.responsibleMin) {
    errors.responsibleName = `Indique o responsável pela produção (mínimo ${p.responsibleMin} caracteres).`;
  }

  if (consolidatedCount <= 0) {
    errors.notes =
      'Não existem encomendas confirmadas ou em preparação para consolidar neste filtro.';
  }

  return errors;
}

export function sanitizeDeliveryNoteInput(
  input: DeliveryNoteCreateInput
): DeliveryNoteCreateInput {
  const dn = BLUEPRINT_CONSTRAINTS.deliveryNote;
  return {
    code: input.code.trim().toUpperCase().slice(0, dn.codeMax),
    orderId: input.orderId.trim(),
    orderCode: input.orderCode.trim().toUpperCase().slice(0, dn.codeMax),
    productionSheetId: input.productionSheetId.trim().slice(0, 128),
    productionSheetCode: input.productionSheetCode
      .trim()
      .toUpperCase()
      .slice(0, dn.codeMax),
    preparedBy: input.preparedBy.trim().slice(0, dn.responsibleMax),
    issuedBy: input.issuedBy.trim().slice(0, dn.responsibleMax),
    overLimitAuthorized: Boolean(input.overLimitAuthorized),
    overLimitJustification: input.overLimitJustification
      .trim()
      .slice(0, dn.justificationMax),
    notes: input.notes.trim().slice(0, dn.notesMax),
    rectifiesNoteId: input.rectifiesNoteId.trim().slice(0, 128),
    rectifiesNoteCode: input.rectifiesNoteCode
      .trim()
      .toUpperCase()
      .slice(0, dn.codeMax),
    lines: input.lines.map((line) => ({
      ...line,
      dispatchedQty: normalizeProductionQty(line.dispatchedQty, line.unit),
      itemNotes: line.itemNotes.trim().slice(0, dn.itemNotesMax),
    })),
  };
}

export function validateDeliveryNoteCreate(
  raw: DeliveryNoteCreateInput,
  existingNoteCodes: {id: string; code: string}[]
): ValidationErrors<DeliveryNoteCreateInput> {
  const dn = BLUEPRINT_CONSTRAINTS.deliveryNote;
  const data = sanitizeDeliveryNoteInput(raw);
  const errors: ValidationErrors<DeliveryNoteCreateInput> = {};

  if (data.code.length < dn.codeMin || data.code.length > dn.codeMax) {
    errors.code = `O número da guia deve ter entre ${dn.codeMin} e ${dn.codeMax} caracteres.`;
  } else if (!dn.codePattern.test(data.code)) {
    errors.code =
      'Use apenas letras maiúsculas, números, hífen (-) ou underscore (_).';
  } else if (
    existingNoteCodes.some((item) => item.code.toUpperCase() === data.code)
  ) {
    errors.code = `Já existe uma guia emitida com o número ${data.code}.`;
  }

  if (data.preparedBy.length < dn.responsibleMin) {
    errors.preparedBy = `Indique o responsável pela preparação (mínimo ${dn.responsibleMin} caracteres).`;
  }

  if (data.issuedBy.length < dn.responsibleMin) {
    errors.issuedBy = `Indique o responsável pela emissão (mínimo ${dn.responsibleMin} caracteres).`;
  }

  const activeLines = data.lines.filter((l) => l.dispatchedQty > 0);
  if (activeLines.length === 0) {
    errors.lines =
      'Indique pelo menos um artigo com quantidade a expedir superior a 0.';
    return errors;
  }

  let needsOverLimitAuth = false;
  for (const line of data.lines) {
    const qtyErr = validateProductionQuantity(
      line.dispatchedQty,
      line.unit,
      `Quantidade a expedir (${line.productName})`
    );
    if (qtyErr) {
      errors.lines = qtyErr;
      return errors;
    }

    if (line.dispatchedQty > line.availableQty) {
      needsOverLimitAuth = true;
    }
  }

  if (needsOverLimitAuth) {
    if (!data.overLimitAuthorized) {
      errors.overLimitAuthorized =
        'Existem quantidades superiores ao disponível para expedição. Ative a autorização excecional e registe a justificação.';
    } else if (data.overLimitJustification.length < dn.justificationMin) {
      errors.overLimitJustification = `A justificação para expedir acima do disponível deve ter pelo menos ${dn.justificationMin} caracteres.`;
    }
  }

  return errors;
}

export function validateCancellationReason(
  reason: string,
  operatorName: string
): {reasonError?: string; operatorError?: string} {
  const dn = BLUEPRINT_CONSTRAINTS.deliveryNote;
  const cleanReason = reason.trim();
  const cleanOperator = operatorName.trim();
  const res: {reasonError?: string; operatorError?: string} = {};

  if (cleanOperator.length < dn.responsibleMin) {
    res.operatorError = `Indique o responsável pela operação (mínimo ${dn.responsibleMin} caracteres).`;
  }
  if (cleanReason.length < dn.justificationMin) {
    res.reasonError = `Registe o motivo da anulação/retificação (mínimo ${dn.justificationMin} caracteres).`;
  }
  return res;
}

export function deriveDistributorId(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return slug ? `dist_${slug}` : 'dist_operador';
}

export function sanitizeDeliveryCreateInput(
  input: DeliveryCreateInput
): DeliveryCreateInput {
  const c = BLUEPRINT_CONSTRAINTS.delivery;
  const cleanName = input.distributorName.trim().slice(0, c.distributorMax);
  const cleanId = input.distributorId.trim().slice(0, 64);
  return {
    code: input.code.trim().toUpperCase().slice(0, c.codeMax),
    deliveryNoteId: input.deliveryNoteId.trim(),
    distributorId: /^[a-zA-Z0-9_\-]+$/.test(cleanId)
      ? cleanId
      : deriveDistributorId(cleanName),
    distributorName: cleanName,
    departedAt: input.departedAt.trim().slice(0, 40),
    notes: input.notes.trim().slice(0, c.notesMax),
    startImmediately: Boolean(input.startImmediately),
  };
}

export function validateDeliveryCreate(
  raw: DeliveryCreateInput,
  existingDeliveryCodes: {id: string; code: string}[],
  noteStatus: string | undefined,
  canStartDistribution: boolean,
  blockReason: string
): ValidationErrors<DeliveryCreateInput> {
  const c = BLUEPRINT_CONSTRAINTS.delivery;
  const data = sanitizeDeliveryCreateInput(raw);
  const errors: ValidationErrors<DeliveryCreateInput> = {};

  if (data.code.length < c.codeMin || data.code.length > c.codeMax) {
    errors.code = `O código da distribuição deve ter entre ${c.codeMin} e ${c.codeMax} caracteres.`;
  } else if (!c.codePattern.test(data.code)) {
    errors.code =
      'Use apenas letras maiúsculas, números, hífen (-) ou underscore (_).';
  } else if (
    existingDeliveryCodes.some((item) => item.code.toUpperCase() === data.code)
  ) {
    errors.code = `Já existe uma distribuição com o código ${data.code}.`;
  }

  if (!data.deliveryNoteId) {
    errors.deliveryNoteId = 'Selecione uma guia de remessa válida.';
  } else if (noteStatus !== 'emitida') {
    errors.deliveryNoteId =
      'Guias anuladas ou retificadas não podem seguir para distribuição.';
  } else if (!canStartDistribution) {
    errors.deliveryNoteId =
      blockReason ||
      'Esta guia já possui uma distribuição associada ou não tem saldo disponível.';
  }

  if (data.distributorName.length < c.distributorMin) {
    errors.distributorName = `Indique o nome do distribuidor ou responsável (mínimo ${c.distributorMin} caracteres).`;
  }

  if (data.startImmediately && data.departedAt.length < 10) {
    errors.departedAt = 'Indique a data e hora de saída da padaria.';
  }

  return errors;
}

export function validateDeliveryOutcomeInput(
  raw: DeliveryOutcomeInput
): {
  distributorName?: string;
  deliveredAt?: string;
  receivedBy?: string;
  overLimitJustification?: string;
  lines?: string;
} {
  const c = BLUEPRINT_CONSTRAINTS.delivery;
  const errors: {
    distributorName?: string;
    deliveredAt?: string;
    receivedBy?: string;
    overLimitJustification?: string;
    lines?: string;
  } = {};

  if (raw.distributorName.trim().length < c.distributorMin) {
    errors.distributorName = `Indique o distribuidor responsável (mínimo ${c.distributorMin} caracteres).`;
  }

  if (raw.deliveredAt.trim().length < 10) {
    errors.deliveredAt = 'Indique a data e hora do registo da entrega.';
  }

  if (raw.mode === 'concluir' && raw.receivedBy.trim().length < c.receivedByMin) {
    errors.receivedBy = `Indique quem recebeu a entrega no cliente (mínimo ${c.receivedByMin} caracteres).`;
  }

  if (!raw.lines || raw.lines.length === 0) {
    errors.lines = 'Não existem artigos nesta distribuição.';
    return errors;
  }

  let hasAnyOverLimit = false;
  let hasAnyRecorded = false;

  for (const line of raw.lines) {
    if (!Number.isFinite(line.deliveredQty) || line.deliveredQty < 0) {
      errors.lines = `A quantidade entregue de "${line.productName}" não pode ser negativa.`;
      return errors;
    }
    if (line.deliveredQty > c.maxQty) {
      errors.lines = `A quantidade entregue de "${line.productName}" excede o limite permitido.`;
      return errors;
    }
    if (!unitAllowsDecimals(line.unit) && !Number.isInteger(line.deliveredQty)) {
      errors.lines = `A quantidade entregue de "${line.productName}" para a unidade "${line.unit}" deve ser um número inteiro.`;
      return errors;
    }

    const cleanDelivered = normalizeProductionQty(line.deliveredQty, line.unit);
    const shouldCheckRecord = raw.mode === 'concluir' || line.isRecorded;
    if (shouldCheckRecord) {
      hasAnyRecorded = true;
    }

    if (cleanDelivered > line.dispatchedQty) {
      hasAnyOverLimit = true;
      if (!raw.overLimitAuthorized && !line.overLimitAuthorized) {
        errors.overLimitJustification = `A quantidade entregue de "${line.productName}" (${cleanDelivered}) excede o expedido na guia (${line.dispatchedQty}). Ative a autorização excecional e justifique.`;
        errors.lines = errors.overLimitJustification;
        return errors;
      }
    }

    if (shouldCheckRecord && cleanDelivered < line.dispatchedQty) {
      const validReason =
        line.divergenceReason !== '' &&
        DELIVERY_DIVERGENCE_REASONS.includes(
          line.divergenceReason as DeliveryDivergenceReason
        );
      if (!validReason) {
        errors.lines = `Selecione o motivo da divergência para "${line.productName}" (entregue ${cleanDelivered} de ${line.dispatchedQty}).`;
        return errors;
      }
    }
  }

  if (raw.mode === 'parcial' && !hasAnyRecorded) {
    errors.lines =
      'Marque ou registe pelo menos um artigo entregue antes de guardar entrega parcial.';
    return errors;
  }

  if (hasAnyOverLimit || raw.overLimitAuthorized) {
    if (raw.overLimitJustification.trim().length < c.justificationMin) {
      errors.overLimitJustification = `Registe a justificação da entrega acima do expedido (mínimo ${c.justificationMin} caracteres).`;
    }
  }

  return errors;
}

export function validateDeliveryInterruptionInput(reason: string): string | null {
  const c = BLUEPRINT_CONSTRAINTS.delivery;
  if (reason.trim().length < c.interruptionMin) {
    return `Indique o motivo da interrupção da distribuição (mínimo ${c.interruptionMin} caracteres).`;
  }
  return null;
}

export function validateDeliveryCorrectionInput(
  raw: DeliveryCorrectionInput
): {
  correctedBy?: string;
  correctionReason?: string;
  outcomeError?: string;
} {
  const c = BLUEPRINT_CONSTRAINTS.delivery;
  const res: {
    correctedBy?: string;
    correctionReason?: string;
    outcomeError?: string;
  } = {};

  if (raw.correctedBy.trim().length < c.distributorMin) {
    res.correctedBy = `Indique o responsável pela correção (mínimo ${c.distributorMin} caracteres).`;
  }
  if (raw.correctionReason.trim().length < c.justificationMin) {
    res.correctionReason = `Indique o motivo da correção pós-conclusão (mínimo ${c.justificationMin} caracteres).`;
  }

  const outcomeErrs = validateDeliveryOutcomeInput({
    distributorId: 'dist_auditoria',
    distributorName: raw.correctedBy.trim() || 'Operador',
    deliveredAt: raw.deliveredAt,
    receivedBy: raw.receivedBy,
    notes: raw.notes,
    overLimitAuthorized: raw.overLimitAuthorized,
    overLimitJustification: raw.overLimitJustification,
    mode: raw.mode,
    lines: raw.lines,
  });

  res.outcomeError =
    outcomeErrs.deliveredAt ??
    outcomeErrs.receivedBy ??
    outcomeErrs.overLimitJustification ??
    outcomeErrs.lines;

  return res;
}

export function sanitizeConferenceSaveInput(
  input: ConferenceSaveInput
): ConferenceSaveInput {
  const c = BLUEPRINT_CONSTRAINTS.conference;
  return {
    code: input.code.trim().toUpperCase().slice(0, c.codeMax),
    responsibleName: input.responsibleName.trim().slice(0, c.responsibleMax),
    conferredAt: input.conferredAt.trim().slice(0, 40),
    notes: input.notes.trim().slice(0, c.notesMax),
    overLimitAuthorized: Boolean(input.overLimitAuthorized),
    overLimitJustification: input.overLimitJustification
      .trim()
      .slice(0, c.justificationMax),
    lines: input.lines.map((line) => ({
      ...line,
      deliveredQty: normalizeProductionQty(line.deliveredQty, line.unit),
      returnedQty: normalizeProductionQty(line.returnedQty, line.unit),
      itemNotes: line.itemNotes.trim().slice(0, c.itemNotesMax),
    })),
  };
}

export function validateConferenceInput(
  raw: ConferenceSaveInput,
  mode: 'draft' | 'confirm' | 'rectify',
  deliveryStatus: DeliveryStatus,
  existingConferenceCodes: {id: string; code: string}[],
  editingConferenceId?: string,
  rectificationMeta?: {rectifiedBy: string; rectificationReason: string}
): {
  code?: string;
  responsibleName?: string;
  conferredAt?: string;
  deliveryStatus?: string;
  overLimitJustification?: string;
  rectifiedBy?: string;
  rectificationReason?: string;
  lines?: string;
} {
  const c = BLUEPRINT_CONSTRAINTS.conference;
  const data = sanitizeConferenceSaveInput(raw);
  const errors: {
    code?: string;
    responsibleName?: string;
    conferredAt?: string;
    deliveryStatus?: string;
    overLimitJustification?: string;
    rectifiedBy?: string;
    rectificationReason?: string;
    lines?: string;
  } = {};

  if (data.code.length < c.codeMin || data.code.length > c.codeMax) {
    errors.code = `O código da conferência deve ter entre ${c.codeMin} e ${c.codeMax} caracteres.`;
  } else if (!c.codePattern.test(data.code)) {
    errors.code =
      'Use apenas letras maiúsculas, números, hífen (-) ou underscore (_).';
  } else if (
    existingConferenceCodes.some(
      (item) =>
        item.code.toUpperCase() === data.code &&
        item.id !== editingConferenceId
    )
  ) {
    errors.code = `Já existe uma conferência registada com o código ${data.code}.`;
  }

  if (mode === 'confirm' || mode === 'rectify') {
    if (!isDeliveryConcluded(deliveryStatus)) {
      errors.deliveryStatus =
        'Só é possível confirmar a conferência após a distribuição estar concluída ("Entregue" ou "Entregue com divergência").';
    }
    if (data.responsibleName.length < c.responsibleMin) {
      errors.responsibleName = `Indique o responsável pela conferência (mínimo ${c.responsibleMin} caracteres).`;
    }
    if (data.conferredAt.length < 10) {
      errors.conferredAt = 'Indique a data e hora da conferência.';
    }
  }

  if (mode === 'rectify') {
    if (
      !rectificationMeta ||
      rectificationMeta.rectifiedBy.trim().length < c.responsibleMin
    ) {
      errors.rectifiedBy = `Indique o responsável pela retificação (mínimo ${c.responsibleMin} caracteres).`;
    }
    if (
      !rectificationMeta ||
      rectificationMeta.rectificationReason.trim().length < c.justificationMin
    ) {
      errors.rectificationReason = `Indique o motivo da retificação (mínimo ${c.justificationMin} caracteres).`;
    }
  }

  if (!raw.lines || raw.lines.length === 0) {
    errors.lines = 'Não existem produtos associados a esta distribuição.';
    return errors;
  }

  let hasOverLimit = false;
  for (const line of raw.lines) {
    if (!Number.isFinite(line.deliveredQty) || line.deliveredQty < 0) {
      errors.lines = `A quantidade entregue de "${line.productName}" não pode ser negativa.`;
      return errors;
    }
    if (!Number.isFinite(line.returnedQty) || line.returnedQty < 0) {
      errors.lines = `A quantidade devolvida de "${line.productName}" não pode ser negativa.`;
      return errors;
    }
    if (line.deliveredQty > c.maxQty || line.returnedQty > c.maxQty) {
      errors.lines = `As quantidades de "${line.productName}" excedem o limite máximo (${c.maxQty}).`;
      return errors;
    }
    if (!unitAllowsDecimals(line.unit)) {
      if (!Number.isInteger(line.deliveredQty)) {
        errors.lines = `A quantidade entregue de "${line.productName}" para "${line.unit}" deve ser um número inteiro.`;
        return errors;
      }
      if (!Number.isInteger(line.returnedQty)) {
        errors.lines = `A quantidade devolvida de "${line.productName}" para "${line.unit}" deve ser um número inteiro.`;
        return errors;
      }
    }

    const cleanDelivered = normalizeProductionQty(line.deliveredQty, line.unit);
    const cleanReturned = normalizeProductionQty(line.returnedQty, line.unit);
    const exceedsDispatched =
      cleanDelivered > line.dispatchedQty ||
      cleanReturned > line.dispatchedQty ||
      Math.round((cleanDelivered + cleanReturned) * 100) / 100 >
        line.dispatchedQty;

    if (exceedsDispatched) {
      hasOverLimit = true;
      if (!raw.overLimitAuthorized && !line.overLimitAuthorized) {
        errors.overLimitJustification = `As quantidades conferidas de "${line.productName}" ultrapassam o expedido (${line.dispatchedQty}). Ative a autorização excecional e justifique.`;
        errors.lines = errors.overLimitJustification;
        return errors;
      }
    }
  }

  if (hasOverLimit || data.overLimitAuthorized) {
    if (data.overLimitJustification.length < c.justificationMin) {
      errors.overLimitJustification = `Registe a justificação para quantidades acima do expedido (mínimo ${c.justificationMin} caracteres).`;
    }
  }

  return errors;
}

export function validateConferenceRectifyInput(
  raw: ConferenceRectifyInput,
  deliveryStatus: DeliveryStatus,
  existingConferenceCodes: {id: string; code: string}[],
  editingConferenceId: string
) {
  return validateConferenceInput(
    raw,
    'rectify',
    deliveryStatus,
    existingConferenceCodes,
    editingConferenceId,
    {
      rectifiedBy: raw.rectifiedBy,
      rectificationReason: raw.rectificationReason,
    }
  );
}

export function sanitizeReturnCreateInput(
  input: ReturnCreateInput
): ReturnCreateInput {
  const c = BLUEPRINT_CONSTRAINTS.deliveryReturn;
  const validReason: ReturnReason = RETURN_REASON_LIST.includes(input.reason)
    ? input.reason
    : 'cliente_recusou';
  return {
    code: input.code.trim().toUpperCase().slice(0, c.codeMax),
    conferenceId: input.conferenceId.trim().slice(0, 128),
    deliveryId: input.deliveryId.trim().slice(0, 128),
    reason: validReason,
    returnedAt: input.returnedAt.trim().slice(0, 40),
    responsibleName: input.responsibleName.trim().slice(0, c.responsibleMax),
    notes: input.notes.trim().slice(0, c.notesMax),
    overLimitAuthorized: Boolean(input.overLimitAuthorized),
    overLimitJustification: input.overLimitJustification
      .trim()
      .slice(0, c.justificationMax),
    lines: input.lines.map((line) => ({
      ...line,
      returnedQty: normalizeProductionQty(line.returnedQty, line.unit),
      itemNotes: line.itemNotes.trim().slice(0, c.itemNotesMax),
    })),
  };
}

export function validateReturnCreateInput(
  raw: ReturnCreateInput,
  existingReturnCodes: {id: string; code: string}[]
): {
  code?: string;
  deliveryId?: string;
  reason?: string;
  returnedAt?: string;
  responsibleName?: string;
  notes?: string;
  overLimitJustification?: string;
  lines?: string;
} {
  const c = BLUEPRINT_CONSTRAINTS.deliveryReturn;
  const data = sanitizeReturnCreateInput(raw);
  const errors: {
    code?: string;
    deliveryId?: string;
    reason?: string;
    returnedAt?: string;
    responsibleName?: string;
    notes?: string;
    overLimitJustification?: string;
    lines?: string;
  } = {};

  if (data.code.length < c.codeMin || data.code.length > c.codeMax) {
    errors.code = `O código da devolução deve ter entre ${c.codeMin} e ${c.codeMax} caracteres.`;
  } else if (!c.codePattern.test(data.code)) {
    errors.code =
      'Use apenas letras maiúsculas, números, hífen (-) ou underscore (_).';
  } else if (
    existingReturnCodes.some((item) => item.code.toUpperCase() === data.code)
  ) {
    errors.code = `Já existe um registo de devolução com o código ${data.code}.`;
  }

  if (!data.deliveryId) {
    errors.deliveryId = 'Selecione a distribuição associada à devolução.';
  }

  if (!RETURN_REASON_LIST.includes(raw.reason)) {
    errors.reason = 'Selecione um motivo de devolução válido.';
  }

  if (data.returnedAt.length < 10) {
    errors.returnedAt = 'Indique a data e hora da devolução.';
  }

  if (data.responsibleName.length < c.responsibleMin) {
    errors.responsibleName = `Indique o responsável pelo registo (mínimo ${c.responsibleMin} caracteres).`;
  }

  if (data.reason === 'outro' && data.notes.length < c.justificationMin) {
    errors.notes = `Quando o motivo for "Outro motivo", descreva a justificação nas observações (mínimo ${c.justificationMin} caracteres).`;
  }

  const activeLines = raw.lines.filter((l) => l.returnedQty > 0);
  if (activeLines.length === 0) {
    errors.lines =
      'Indique pelo menos um produto com quantidade devolvida superior a 0.';
    return errors;
  }

  let hasOverLimit = false;
  for (const line of activeLines) {
    if (!Number.isFinite(line.returnedQty) || line.returnedQty <= 0) {
      errors.lines = `A quantidade devolvida de "${line.productName}" deve ser superior a 0.`;
      return errors;
    }
    if (line.returnedQty > c.maxQty) {
      errors.lines = `A quantidade devolvida de "${line.productName}" excede o limite máximo.`;
      return errors;
    }
    if (!unitAllowsDecimals(line.unit) && !Number.isInteger(line.returnedQty)) {
      errors.lines = `A quantidade devolvida de "${line.productName}" para "${line.unit}" deve ser um número inteiro.`;
      return errors;
    }
    const cleanReturned = normalizeProductionQty(line.returnedQty, line.unit);
    if (cleanReturned > line.dispatchedQty) {
      hasOverLimit = true;
      if (!data.overLimitAuthorized && !line.overLimitAuthorized) {
        errors.overLimitJustification = `A quantidade devolvida de "${line.productName}" (${cleanReturned}) excede a quantidade expedida (${line.dispatchedQty}). Ative a autorização excecional e justifique.`;
        errors.lines = errors.overLimitJustification;
        return errors;
      }
    }
  }

  if (hasOverLimit || data.overLimitAuthorized) {
    if (data.overLimitJustification.length < c.justificationMin) {
      errors.overLimitJustification = `Indique a justificação para devolução acima do expedido (mínimo ${c.justificationMin} caracteres).`;
    }
  }

  return errors;
}

export function sanitizeReturnRectifyInput(
  input: ReturnRectifyInput
): ReturnRectifyInput {
  const c = BLUEPRINT_CONSTRAINTS.deliveryReturn;
  const validReason: ReturnReason = RETURN_REASON_LIST.includes(input.reason)
    ? input.reason
    : 'cliente_recusou';
  return {
    reason: validReason,
    returnedAt: input.returnedAt.trim().slice(0, 40),
    responsibleName: input.responsibleName.trim().slice(0, c.responsibleMax),
    notes: input.notes.trim().slice(0, c.notesMax),
    overLimitAuthorized: Boolean(input.overLimitAuthorized),
    overLimitJustification: input.overLimitJustification
      .trim()
      .slice(0, c.justificationMax),
    rectifiedBy: input.rectifiedBy.trim().slice(0, c.responsibleMax),
    rectificationReason: input.rectificationReason
      .trim()
      .slice(0, c.justificationMax),
    lines: input.lines.map((line) => ({
      ...line,
      returnedQty: normalizeProductionQty(line.returnedQty, line.unit),
      itemNotes: line.itemNotes.trim().slice(0, c.itemNotesMax),
    })),
  };
}

export function validateReturnRectifyInput(raw: ReturnRectifyInput): {
  rectifiedBy?: string;
  rectificationReason?: string;
  reason?: string;
  returnedAt?: string;
  responsibleName?: string;
  notes?: string;
  overLimitJustification?: string;
  lines?: string;
} {
  const c = BLUEPRINT_CONSTRAINTS.deliveryReturn;
  const data = sanitizeReturnRectifyInput(raw);
  const errors: {
    rectifiedBy?: string;
    rectificationReason?: string;
    reason?: string;
    returnedAt?: string;
    responsibleName?: string;
    notes?: string;
    overLimitJustification?: string;
    lines?: string;
  } = {};

  if (data.rectifiedBy.length < c.responsibleMin) {
    errors.rectifiedBy = `Indique o responsável pela retificação (mínimo ${c.responsibleMin} caracteres).`;
  }

  if (data.rectificationReason.length < c.justificationMin) {
    errors.rectificationReason = `Indique o motivo da retificação (mínimo ${c.justificationMin} caracteres).`;
  }

  if (!RETURN_REASON_LIST.includes(raw.reason)) {
    errors.reason = 'Selecione um motivo de devolução válido.';
  }

  if (data.returnedAt.length < 10) {
    errors.returnedAt = 'Indique a data e hora da devolução.';
  }

  if (data.responsibleName.length < c.responsibleMin) {
    errors.responsibleName = `Indique o responsável pelo registo (mínimo ${c.responsibleMin} caracteres).`;
  }

  if (data.reason === 'outro' && data.notes.length < c.justificationMin) {
    errors.notes = `Quando o motivo for "Outro motivo", descreva a justificação nas observações (mínimo ${c.justificationMin} caracteres).`;
  }

  if (!raw.lines || raw.lines.length === 0) {
    errors.lines = 'Não existem artigos associados a esta devolução.';
    return errors;
  }

  let activeCount = 0;
  let hasOverLimit = false;
  for (const line of raw.lines) {
    if (!Number.isFinite(line.returnedQty) || line.returnedQty < 0) {
      errors.lines = `A quantidade devolvida de "${line.productName}" não pode ser negativa.`;
      return errors;
    }
    if (line.returnedQty > c.maxQty) {
      errors.lines = `A quantidade devolvida de "${line.productName}" excede o limite máximo.`;
      return errors;
    }
    if (!unitAllowsDecimals(line.unit) && !Number.isInteger(line.returnedQty)) {
      errors.lines = `A quantidade devolvida de "${line.productName}" para "${line.unit}" deve ser um número inteiro.`;
      return errors;
    }

    const cleanReturned = normalizeProductionQty(line.returnedQty, line.unit);
    if (cleanReturned > 0) {
      activeCount += 1;
      if (cleanReturned > line.dispatchedQty) {
        hasOverLimit = true;
        if (!data.overLimitAuthorized && !line.overLimitAuthorized) {
          errors.overLimitJustification = `A quantidade devolvida de "${line.productName}" (${cleanReturned}) excede a quantidade expedida (${line.dispatchedQty}). Ative a autorização excecional e justifique.`;
          errors.lines = errors.overLimitJustification;
          return errors;
        }
      }
    }
  }

  if (activeCount === 0) {
    errors.lines =
      'A devolução deve manter pelo menos um produto com quantidade devolvida superior a 0 (a anulação de devoluções não é permitida).';
    return errors;
  }

  if (hasOverLimit || data.overLimitAuthorized) {
    if (data.overLimitJustification.length < c.justificationMin) {
      errors.overLimitJustification = `Indique a justificação para devolução acima do expedido (mínimo ${c.justificationMin} caracteres).`;
    }
  }

  return errors;
}

export function sanitizeBakerySettingsInput(
  input: BakerySettingsInput
): BakerySettingsInput {
  const s = BLUEPRINT_CONSTRAINTS.settings;
  const vat = Number(input.primaveraDefaultVatRate);
  return {
    bakeryName: input.bakeryName.trim().slice(0, s.bakeryNameMax),
    tradeNif: input.tradeNif.trim().slice(0, s.nifMax),
    address: input.address.trim().slice(0, s.addressMax),
    phone: input.phone.trim().slice(0, s.phoneMax),
    email: input.email.trim().toLowerCase().slice(0, s.emailMax),
    defaultOperatorName: input.defaultOperatorName
      .trim()
      .slice(0, s.operatorMax),
    defaultShift: input.defaultShift === 'tarde' ? 'tarde' : 'manha',
    morningOrderCutoff: input.morningOrderCutoff.trim().slice(0, 5),
    afternoonOrderCutoff: input.afternoonOrderCutoff.trim().slice(0, 5),
    cutoffMode: ORDER_CUTOFF_MODES.includes(input.cutoffMode)
      ? input.cutoffMode
      : 'aviso',
    cutoffNotes: input.cutoffNotes.trim().slice(0, s.cutoffNotesMax),
    primaveraCompanyCode: input.primaveraCompanyCode
      .trim()
      .toUpperCase()
      .slice(0, s.primaveraCompanyMax),
    primaveraOrderSeries: input.primaveraOrderSeries
      .trim()
      .toUpperCase()
      .slice(0, s.primaveraSeriesMax),
    primaveraDeliverySeries: input.primaveraDeliverySeries
      .trim()
      .toUpperCase()
      .slice(0, s.primaveraSeriesMax),
    primaveraReturnSeries: input.primaveraReturnSeries
      .trim()
      .toUpperCase()
      .slice(0, s.primaveraSeriesMax),
    primaveraDefaultVatRate: Number.isFinite(vat)
      ? Math.max(0, Math.min(s.maxVatRate, Math.round(vat * 100) / 100))
      : 15,
    primaveraCsvDelimiter: CSV_DELIMITERS.includes(input.primaveraCsvDelimiter)
      ? input.primaveraCsvDelimiter
      : ';',
    primaveraIncludeTestDataDefault: Boolean(
      input.primaveraIncludeTestDataDefault
    ),
  };
}

export function validateBakerySettingsInput(
  raw: BakerySettingsInput
): ValidationErrors<BakerySettingsInput> {
  const s = BLUEPRINT_CONSTRAINTS.settings;
  const data = sanitizeBakerySettingsInput(raw);
  const errors: ValidationErrors<BakerySettingsInput> = {};

  if (data.bakeryName.length < s.bakeryNameMin) {
    errors.bakeryName = `O nome comercial da padaria deve ter pelo menos ${s.bakeryNameMin} caracteres.`;
  }

  if (data.tradeNif.length > 0 && !s.nifPattern.test(data.tradeNif)) {
    errors.tradeNif =
      'O NIF comercial deve conter exatamente 9 dígitos numéricos (ou ficar vazio).';
  }

  if (data.address.length < s.addressMin) {
    errors.address = `Indique a morada da padaria (mínimo ${s.addressMin} caracteres).`;
  }

  if (data.phone.length < s.phoneMin) {
    errors.phone = `Indique um contacto telefónico válido (mínimo ${s.phoneMin} caracteres).`;
  }

  if (data.email.length > 0 && !s.emailPattern.test(data.email)) {
    errors.email = 'Indique um endereço de email válido (ou deixe vazio).';
  }

  if (data.defaultOperatorName.length < s.operatorMin) {
    errors.defaultOperatorName = `Indique o nome do responsável/operador padrão (mínimo ${s.operatorMin} caracteres).`;
  }

  if (!s.timePattern.test(data.morningOrderCutoff)) {
    errors.morningOrderCutoff =
      'Indique a hora de corte do turno da manhã no formato HH:MM (ex: 18:00).';
  }

  if (!s.timePattern.test(data.afternoonOrderCutoff)) {
    errors.afternoonOrderCutoff =
      'Indique a hora de corte do turno da tarde no formato HH:MM (ex: 11:00).';
  }

  if (
    data.primaveraCompanyCode.length < s.primaveraCompanyMin ||
    !s.primaveraCodePattern.test(data.primaveraCompanyCode)
  ) {
    errors.primaveraCompanyCode =
      'O código da empresa Primavera deve ter 2 a 24 caracteres (letras maiúsculas, números, - ou _).';
  }

  if (
    data.primaveraOrderSeries.length < s.primaveraSeriesMin ||
    !s.primaveraCodePattern.test(data.primaveraOrderSeries)
  ) {
    errors.primaveraOrderSeries =
      'Série de encomendas inválida (use letras maiúsculas e números, ex: ENC).';
  }

  if (
    data.primaveraDeliverySeries.length < s.primaveraSeriesMin ||
    !s.primaveraCodePattern.test(data.primaveraDeliverySeries)
  ) {
    errors.primaveraDeliverySeries =
      'Série de guias inválida (use letras maiúsculas e números, ex: GR).';
  }

  if (
    data.primaveraReturnSeries.length < s.primaveraSeriesMin ||
    !s.primaveraCodePattern.test(data.primaveraReturnSeries)
  ) {
    errors.primaveraReturnSeries =
      'Série de devoluções inválida (use letras maiúsculas e números, ex: DEV).';
  }

  const rawVat = Number(raw.primaveraDefaultVatRate);
  if (!Number.isFinite(rawVat) || rawVat < 0 || rawVat > s.maxVatRate) {
    errors.primaveraDefaultVatRate = `A taxa de IVA padrão deve estar entre 0% e ${s.maxVatRate}%.`;
  }

  return errors;
}

export function sanitizeRouteConfigInput(
  input: RouteConfigInput
): RouteConfigInput {
  const r = BLUEPRINT_CONSTRAINTS.routeConfig;
  return {
    code: input.code.trim().toUpperCase().slice(0, r.codeMax),
    name: input.name.trim().slice(0, r.nameMax),
    zone: input.zone.trim().slice(0, r.zoneMax),
    defaultShift: input.defaultShift === 'tarde' ? 'tarde' : 'manha',
    cutoffTime: input.cutoffTime.trim().slice(0, 5),
    vehicleOrTeam: input.vehicleOrTeam.trim().slice(0, r.vehicleMax),
    notes: input.notes.trim().slice(0, r.notesMax),
    status: input.status === 'inativo' ? 'inativo' : 'ativo',
  };
}

export function validateRouteConfigInput(
  raw: RouteConfigInput,
  existingRoutes: {id: string; code: string; name: string}[],
  editingId?: string
): ValidationErrors<RouteConfigInput> {
  const r = BLUEPRINT_CONSTRAINTS.routeConfig;
  const data = sanitizeRouteConfigInput(raw);
  const errors: ValidationErrors<RouteConfigInput> = {};

  if (data.code.length < r.codeMin || data.code.length > r.codeMax) {
    errors.code = `O código da rota deve ter entre ${r.codeMin} e ${r.codeMax} caracteres.`;
  } else if (!r.codePattern.test(data.code)) {
    errors.code =
      'Use apenas letras maiúsculas, números, hífen (-) ou underscore (_).';
  } else if (
    existingRoutes.some(
      (item) => item.code.toUpperCase() === data.code && item.id !== editingId
    )
  ) {
    errors.code = `Já existe uma rota configurada com o código ${data.code}.`;
  }

  if (data.name.length < r.nameMin) {
    errors.name = `O nome da rota deve ter pelo menos ${r.nameMin} caracteres.`;
  } else if (
    existingRoutes.some(
      (item) =>
        item.name.trim().toLowerCase() === data.name.toLowerCase() &&
        item.id !== editingId
    )
  ) {
    errors.name = `Já existe uma rota com o nome "${data.name}".`;
  }

  if (data.zone.length < r.zoneMin) {
    errors.zone = `Indique a zona abrangida pela rota (mínimo ${r.zoneMin} caracteres).`;
  }

  if (data.cutoffTime.length > 0 && !r.timePattern.test(data.cutoffTime)) {
    errors.cutoffTime =
      'Indique a hora de corte no formato HH:MM (ex: 06:30) ou deixe vazio.';
  }

  return errors;
}

export function sanitizeOperatorProfileInput(
  input: OperatorProfileInput
): OperatorProfileInput {
  const op = BLUEPRINT_CONSTRAINTS.operatorProfile;
  const uniqueModules: ModuleId[] = [];
  for (const mod of input.allowedModules) {
    if (ALL_MODULE_IDS.includes(mod) && !uniqueModules.includes(mod)) {
      uniqueModules.push(mod);
    }
    if (uniqueModules.length >= op.maxModules) break;
  }

  return {
    code: input.code.trim().toUpperCase().slice(0, op.codeMax),
    name: input.name.trim().slice(0, op.nameMax),
    email: input.email.trim().toLowerCase().slice(0, op.emailMax),
    role: OPERATOR_ROLES.includes(input.role) ? input.role : 'distribuicao',
    allowedModules: uniqueModules,
    defaultRoute: input.defaultRoute.trim().slice(0, op.defaultRouteMax),
    notes: input.notes.trim().slice(0, op.notesMax),
    status: input.status === 'inativo' ? 'inativo' : 'ativo',
  };
}

export function validateOperatorProfileInput(
  raw: OperatorProfileInput,
  existingProfiles: {id: string; code: string; email: string}[],
  editingId?: string
): ValidationErrors<OperatorProfileInput> {
  const op = BLUEPRINT_CONSTRAINTS.operatorProfile;
  const data = sanitizeOperatorProfileInput(raw);
  const errors: ValidationErrors<OperatorProfileInput> = {};

  if (data.code.length < op.codeMin || data.code.length > op.codeMax) {
    errors.code = `O código do perfil deve ter entre ${op.codeMin} e ${op.codeMax} caracteres.`;
  } else if (!op.codePattern.test(data.code)) {
    errors.code =
      'Use apenas letras maiúsculas, números, hífen (-) ou underscore (_).';
  } else if (
    existingProfiles.some(
      (item) => item.code.toUpperCase() === data.code && item.id !== editingId
    )
  ) {
    errors.code = `Já existe um perfil com o código ${data.code}.`;
  }

  if (data.name.length < op.nameMin) {
    errors.name = `O nome do operador deve ter pelo menos ${op.nameMin} caracteres.`;
  }

  if (data.email.length > 0) {
    if (!op.emailPattern.test(data.email)) {
      errors.email = 'Indique um email operacional válido (ou deixe vazio).';
    } else if (
      existingProfiles.some(
        (item) =>
          item.email.trim().toLowerCase() === data.email &&
          item.id !== editingId
      )
    ) {
      errors.email = `Já existe um perfil registado com o email ${data.email}.`;
    }
  }

  if (!OPERATOR_ROLES.includes(raw.role)) {
    errors.role = 'Selecione um papel operacional válido.';
  }

  if (data.allowedModules.length === 0) {
    errors.allowedModules =
      'Selecione pelo menos um módulo acessível para este perfil.';
  }

  return errors;
}
