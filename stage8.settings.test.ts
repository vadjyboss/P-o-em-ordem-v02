import assert from 'node:assert/strict';
import {
  BakerySettingsInput,
  ClientRecord,
  OperatorProfileInput,
  ProductRecord,
  RouteConfigInput,
  RouteConfigRecord,
} from './src/types/bakery';
import {
  buildOperationalReportCsv,
  buildOperationalReportDataset,
  buildPrimaveraExportCsv,
  createDefaultReportFilter,
} from './src/utils/reports';
import {
  buildPrimaveraPreviewCsvSample,
  createDefaultBakerySettingsInput,
  DEFAULT_MODULES_BY_ROLE,
  deriveMissingRouteConfigsFromClients,
  evaluateOrderCutoffStatus,
} from './src/utils/settings';
import {
  sanitizeBakerySettingsInput,
  sanitizeOperatorProfileInput,
  sanitizeRouteConfigInput,
  validateBakerySettingsInput,
  validateOperatorProfileInput,
  validateRouteConfigInput,
} from './src/utils/validation';

// 1. Bakery settings sanitization & validation
const defaultSettings = createDefaultBakerySettingsInput('Gestor Operacional');
assert.deepEqual(validateBakerySettingsInput(defaultSettings), {});

const sanitizedSettings = sanitizeBakerySettingsInput({
  ...defaultSettings,
  email: '  ADMIN@PalacioPao.cv ',
  primaveraCompanyCode: ' palacio_01 ',
  primaveraOrderSeries: ' enc ',
  primaveraDeliverySeries: ' gr ',
  primaveraReturnSeries: ' dev ',
  primaveraDefaultVatRate: 150,
});
assert.equal(sanitizedSettings.email, 'admin@palaciopao.cv');
assert.equal(sanitizedSettings.primaveraCompanyCode, 'PALACIO_01');
assert.equal(sanitizedSettings.primaveraOrderSeries, 'ENC');
assert.equal(sanitizedSettings.primaveraDefaultVatRate, 30);

const invalidSettings: BakerySettingsInput = {
  ...defaultSettings,
  bakeryName: 'A',
  tradeNif: '12345',
  email: 'invalido',
  morningOrderCutoff: '25:00',
  afternoonOrderCutoff: '8:00',
  primaveraCompanyCode: '!',
  primaveraDefaultVatRate: 110,
};
const settingsErrs = validateBakerySettingsInput(invalidSettings);
assert.ok(settingsErrs.bakeryName);
assert.ok(settingsErrs.tradeNif);
assert.ok(settingsErrs.email);
assert.ok(settingsErrs.morningOrderCutoff);
assert.ok(settingsErrs.afternoonOrderCutoff);
assert.ok(settingsErrs.primaveraCompanyCode);
assert.ok(settingsErrs.primaveraDefaultVatRate);

// 2. Route config validation & uniqueness
const existingRoutes: RouteConfigRecord[] = [
  {
    id: 'rt_1',
    ownerId: 'u1',
    code: 'RT-01',
    name: 'Rota 01 - Centro',
    zone: 'Plateau',
    defaultShift: 'manha',
    cutoffTime: '06:30',
    vehicleOrTeam: 'Viatura A',
    notes: '',
    status: 'ativo',
    isTestData: false,
  },
];

const validRoute: RouteConfigInput = sanitizeRouteConfigInput({
  code: ' rt-02 ',
  name: 'Rota 02 - Sul',
  zone: 'Achada Santo António',
  defaultShift: 'tarde',
  cutoffTime: '12:00',
  vehicleOrTeam: 'Equipa Sul',
  notes: '',
  status: 'ativo',
});
assert.deepEqual(validateRouteConfigInput(validRoute, existingRoutes), {});

// Reject duplicate code or duplicate name (case-insensitive)
const dupRouteErrs = validateRouteConfigInput(
  {
    ...validRoute,
    code: 'rt-01',
    name: 'rota 01 - centro',
  },
  existingRoutes
);
assert.ok(dupRouteErrs.code);
assert.ok(dupRouteErrs.name);

// Editing the same route id does not collide with itself
assert.deepEqual(
  validateRouteConfigInput(
    {
      ...validRoute,
      code: 'RT-01',
      name: 'Rota 01 - Centro',
    },
    existingRoutes,
    'rt_1'
  ),
  {}
);

// 3. Deriving missing routes from client records without duplicates or code collisions
const sampleClients: ClientRecord[] = [
  {
    id: 'c1',
    ownerId: 'u1',
    code: 'CLI-001',
    name: 'Hotel A',
    nif: '100200300',
    contact: '9910001',
    address: 'Plateau',
    zone: 'Plateau',
    route: 'Rota 01 - Centro',
    notes: '',
    status: 'ativo',
    isTestData: false,
  },
  {
    id: 'c2',
    ownerId: 'u1',
    code: 'CLI-002',
    name: 'Café B',
    nif: '100200301',
    contact: '9910002',
    address: 'Palmarejo',
    zone: 'Palmarejo',
    route: 'Rota 03 - Costa',
    notes: '',
    status: 'ativo',
    isTestData: false,
  },
  {
    id: 'c3',
    ownerId: 'u1',
    code: 'CLI-003',
    name: 'Minimercado C',
    nif: '100200302',
    contact: '9910003',
    address: 'Quebra Canela',
    zone: 'Quebra Canela',
    route: 'Rota 03 - Costa',
    notes: '',
    status: 'inativo',
    isTestData: false,
  },
];

const derivedRoutes = deriveMissingRouteConfigsFromClients(
  sampleClients,
  existingRoutes
);
assert.equal(derivedRoutes.length, 1);
assert.equal(derivedRoutes[0].name, 'Rota 03 - Costa');
assert.equal(derivedRoutes[0].code, 'RT-02');
assert.equal(derivedRoutes[0].status, 'ativo');
assert.ok(derivedRoutes[0].zone.includes('Palmarejo'));

// 4. Operator profile role defaults, module bounds & validation
const sanitizedProfile = sanitizeOperatorProfileInput({
  code: ' op-01 ',
  name: 'Maria Fernandes',
  email: ' MARIA@PalacioPao.cv ',
  role: 'conferencia',
  allowedModules: [
    ...DEFAULT_MODULES_BY_ROLE.conferencia,
    'dashboard', // duplicate should be stripped
  ],
  defaultRoute: 'Rota 01 - Centro',
  notes: '',
  status: 'ativo',
});
assert.equal(sanitizedProfile.code, 'OP-01');
assert.equal(sanitizedProfile.email, 'maria@palaciopao.cv');
assert.equal(
  sanitizedProfile.allowedModules.length,
  DEFAULT_MODULES_BY_ROLE.conferencia.length
);
assert.deepEqual(validateOperatorProfileInput(sanitizedProfile, []), {});

const emptyModulesProfile: OperatorProfileInput = {
  ...sanitizedProfile,
  allowedModules: [],
};
assert.ok(
  validateOperatorProfileInput(emptyModulesProfile, []).allowedModules
);

const dupProfileErrs = validateOperatorProfileInput(sanitizedProfile, [
  {id: 'p_other', code: 'OP-01', email: 'maria@palaciopao.cv'},
]);
assert.ok(dupProfileErrs.code);
assert.ok(dupProfileErrs.email);

// 5. Order cutoff schedule evaluation
const schedule = {
  morningOrderCutoff: '18:00',
  afternoonOrderCutoff: '11:00',
  cutoffMode: 'bloqueio' as const,
};

// Morning shift for 2026-12-02 cuts off on 2026-12-01 at 18:00
assert.equal(
  evaluateOrderCutoffStatus(
    '2026-12-02',
    'manha',
    schedule,
    new Date(2026, 11, 1, 17, 59, 0)
  ).isPastCutoff,
  false
);
assert.equal(
  evaluateOrderCutoffStatus(
    '2026-12-02',
    'manha',
    schedule,
    new Date(2026, 11, 1, 18, 1, 0)
  ).isPastCutoff,
  true
);

// Afternoon shift for 2026-12-02 cuts off on 2026-12-02 at 11:00
assert.equal(
  evaluateOrderCutoffStatus(
    '2026-12-02',
    'tarde',
    schedule,
    new Date(2026, 11, 2, 10, 59, 0)
  ).isPastCutoff,
  false
);
assert.equal(
  evaluateOrderCutoffStatus(
    '2026-12-02',
    'tarde',
    schedule,
    new Date(2026, 11, 2, 11, 1, 0)
  ).isPastCutoff,
  true
);

// Mode 'livre' never restricts
assert.equal(
  evaluateOrderCutoffStatus(
    '2026-12-02',
    'manha',
    {...schedule, cutoffMode: 'livre'},
    new Date(2026, 11, 2, 22, 0, 0)
  ).isPastCutoff,
  false
);

// 6. Primavera CSV delimiter & settings integration with Stage 7 exports
const sampleProduct: ProductRecord = {
  id: 'prd_1',
  ownerId: 'u1',
  internalCode: 'PAO-001',
  primaveraRef: 'PRI-CARC-01',
  name: 'Pão Carcaça',
  category: 'Pão Tradicional',
  unit: 'Unidade',
  unitPrice: 15,
  status: 'ativo',
  isTestData: false,
};

const previewComma = buildPrimaveraPreviewCsvSample(
  {...defaultSettings, primaveraCsvDelimiter: ','},
  sampleProduct
);
const previewLines = previewComma.split('\n');
assert.equal(previewLines.length, 2);
assert.equal(previewLines[0].split(',').length, 9);
assert.equal(previewLines[1].split(',')[0], 'PALACIOPAO');
assert.equal(previewLines[1].split(',')[2], 'PRI-CARC-01');

const dataset = buildOperationalReportDataset({
  clients: sampleClients,
  products: [sampleProduct],
  orders: [],
  orderItems: [],
  productionSheets: [],
  productionItems: [],
  deliveryNotes: [],
  deliveryNoteItems: [],
  deliveries: [],
  deliveryItems: [],
  conferences: [],
  conferenceItems: [],
  returns: [],
  returnItems: [],
  filter: createDefaultReportFilter(),
});

const primaveraCommaCsv = buildPrimaveraExportCsv(
  dataset,
  createDefaultReportFilter(),
  {delimiter: ',', companyCode: 'PALACIO_CV'}
);
assert.ok(primaveraCommaCsv.startsWith('\uFEFF'));
assert.ok(
  primaveraCommaCsv.includes(
    'Empresa Primavera,IVA Padrão (%),Período,Ref. Primavera,Código Interno'
  )
);

const routesCommaCsv = buildOperationalReportCsv(
  'rotas',
  dataset,
  createDefaultReportFilter(),
  {delimiter: ','}
);
assert.ok(routesCommaCsv.csv.includes('Rota,Encomendas,Clientes'));

console.log('STAGE8_TESTS_PASSED (6/6):');
console.log('- 1. Sanitização e validação dos parâmetros gerais, NIF e Primavera');
console.log('- 2. Regras de unicidade e edição de rotas configuradas');
console.log('- 3. Extração automática de rotas em falta a partir dos clientes');
console.log('- 4. Perfis operacionais, papéis padrão e limites de módulos');
console.log('- 5. Avaliação dos horários de corte (véspera manhã / próprio dia tarde / modo livre)');
console.log('- 6. Pré-visualização e integração do delimitador CSV Primavera com Stage 7');
