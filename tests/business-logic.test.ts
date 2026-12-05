import {describe, expect, it} from 'vitest';
import {
  DIRTY_DOZEN_TESTS,
  runStage5DeliveryConclusionSuite,
} from '../firestore.rules.test';
import {runStage6Suite} from '../stage6.conferences.test';
import {
  ClientRecord,
  DeliveryConferenceItemRecord,
  DeliveryConferenceRecord,
  DeliveryItemRecord,
  DeliveryNoteItemRecord,
  DeliveryNoteRecord,
  DeliveryRecord,
  OrderItemRecord,
  OrderRecord,
  ProductRecord,
  ProductionItemRecord,
  ProductionSheetRecord,
  ReturnItemRecord,
  ReturnRecord,
  RouteConfigRecord,
} from '../src/types/bakery';
import {
  computeDashboardDeliveryMetrics,
  computePendingQty,
  evaluateDeliveryOutcome,
} from '../src/utils/delivery';
import {
  buildOperationalReportCsv,
  buildOperationalReportDataset,
  buildPrimaveraExportCsv,
  createDefaultReportFilter,
  resolveDatePresetRange,
} from '../src/utils/reports';
import {
  buildPrimaveraPreviewCsvSample,
  createDefaultBakerySettingsInput,
  DEFAULT_MODULES_BY_ROLE,
  deriveMissingRouteConfigsFromClients,
  evaluateOrderCutoffStatus,
} from '../src/utils/settings';
import {
  sanitizeBakerySettingsInput,
  sanitizeOperatorProfileInput,
  sanitizeRouteConfigInput,
  validateBakerySettingsInput,
  validateDeliveryOutcomeInput,
  validateOperatorProfileInput,
  validateRouteConfigInput,
} from '../src/utils/validation';

describe('PÃO EM ORDEM — Regras de Negócio e Fluxo Operacional', () => {
  describe('Stage 5 · Distribuição, Entregas e Invariantes de Regras', () => {
    it('executa toda a suíte Stage 5 (8 cenários) e mantém as 24 especificações adversariais', () => {
      const result = runStage5DeliveryConclusionSuite();
      expect(result.passed).toBe(8);
      expect(result.checks).toHaveLength(8);
      expect(DIRTY_DOZEN_TESTS.length).toBeGreaterThanOrEqual(24);
    });

    it('calcula conclusão normal sem divergências (entregue) e bloqueia falta de recebedor', () => {
      const outcome = evaluateDeliveryOutcome(
        [
          {
            itemId: 'di_1',
            deliveryNoteItemId: 'gni_1',
            productId: 'prd_1',
            productName: 'Pão de Água',
            unit: 'Unidade',
            dispatchedQty: 10,
            deliveredQty: 10,
            isRecorded: true,
            divergenceReason: '',
            divergenceNotes: '',
            overLimitAuthorized: false,
          },
        ],
        false,
        'concluir'
      );

      expect(outcome.status).toBe('entregue');
      expect(outcome.hasDivergence).toBe(false);
      expect(outcome.totalDeliveredQty).toBe(10);
      expect(outcome.totalPendingQty).toBe(0);
      expect(outcome.divergenceSummary).toBe('');

      const invalidInput = validateDeliveryOutcomeInput({
        mode: 'concluir',
        distributorId: 'dist_01',
        distributorName: 'Carlos Mendes',
        deliveredAt: '2026-12-01T08:00',
        receivedBy: 'A',
        notes: '',
        overLimitAuthorized: false,
        overLimitJustification: '',
        lines: [],
      });
      expect(invalidInput.receivedBy).toBeTruthy();
    });

    it('calcula entrega com divergência e quantidade pendente sem confundir com devolução', () => {
      expect(computePendingQty(10, 7)).toBe(3);
      expect(computePendingQty(10, 12)).toBe(0);

      const divergent = evaluateDeliveryOutcome(
        [
          {
            itemId: 'di_2',
            deliveryNoteItemId: 'gni_2',
            productId: 'prd_2',
            productName: 'Croissant',
            unit: 'Unidade',
            dispatchedQty: 10,
            deliveredQty: 7,
            isRecorded: true,
            divergenceReason: 'recusa_cliente',
            divergenceNotes: '3 unidades recusadas',
            overLimitAuthorized: false,
          },
        ],
        false,
        'concluir'
      );

      expect(divergent.status).toBe('entregue_com_divergencia');
      expect(divergent.hasDivergence).toBe(true);
      expect(divergent.totalDeliveredQty).toBe(7);
      expect(divergent.totalPendingQty).toBe(3);
      expect(divergent.divergenceSummary).toContain('Croissant');
    });
  });

  describe('Stage 6 · Conferências, Devoluções e Retificações Auditadas', () => {
    it('executa toda a suíte Stage 6 (15 cenários de conferência e devoluções)', () => {
      const result = runStage6Suite();
      expect(result.passed).toBe(15);
      expect(result.checks).toHaveLength(15);
    });
  });

  describe('Stage 7 · Relatórios Operacionais e Exportação Primavera', () => {
    const clients: ClientRecord[] = [
      {
        id: 'cli_1',
        ownerId: 'u1',
        code: 'CLI-001',
        name: 'Hotel Mar Azul',
        nif: '100200300',
        contact: '9910001',
        address: 'Av. Marginal',
        zone: 'Plateau',
        route: 'Rota 01 - Centro',
        notes: '',
        status: 'ativo',
        isTestData: false,
      },
    ];

    const products: ProductRecord[] = [
      {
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
      },
    ];

    const orders: OrderRecord[] = [
      {
        id: 'ord_1',
        ownerId: 'u1',
        code: 'ENC-2026-101',
        clientId: 'cli_1',
        clientCode: 'CLI-001',
        clientName: 'Hotel Mar Azul',
        clientZone: 'Plateau',
        route: 'Rota 01 - Centro',
        orderDate: '2026-12-01',
        shift: 'manha',
        notes: '',
        totalAmount: 1500,
        itemCount: 1,
        status: 'entregue',
        hasDivergence: false,
        divergenceNote: '',
        isTestData: false,
      },
      {
        id: 'ord_cancelled',
        ownerId: 'u1',
        code: 'ENC-2026-102',
        clientId: 'cli_1',
        clientCode: 'CLI-001',
        clientName: 'Hotel Mar Azul',
        clientZone: 'Plateau',
        route: 'Rota 01 - Centro',
        orderDate: '2026-12-01',
        shift: 'manha',
        notes: '',
        totalAmount: 900,
        itemCount: 1,
        status: 'cancelada',
        hasDivergence: false,
        divergenceNote: '',
        isTestData: false,
      },
    ];

    const orderItems: OrderItemRecord[] = [
      {
        id: 'oi_1',
        ownerId: 'u1',
        orderId: 'ord_1',
        productId: 'prd_1',
        internalCode: 'PAO-001',
        primaveraRef: 'PRI-CARC-01',
        productName: 'Pão Carcaça',
        category: 'Pão Tradicional',
        unit: 'Unidade',
        unitPrice: 15,
        orderedQty: 100,
        producedQty: 100,
        dispatchedQty: 100,
        deliveredQty: 100,
        subtotal: 1500,
        isTestData: false,
      },
    ];

    const productionSheets: ProductionSheetRecord[] = [];
    const productionItems: ProductionItemRecord[] = [];
    const deliveryNotes: DeliveryNoteRecord[] = [
      {
        id: 'gr_1',
        ownerId: 'u1',
        code: 'GR-2026-101',
        orderId: 'ord_1',
        orderCode: 'ENC-2026-101',
        productionSheetId: '',
        productionSheetCode: '',
        clientId: 'cli_1',
        clientCode: 'CLI-001',
        clientName: 'Hotel Mar Azul',
        clientNif: '100200300',
        clientAddress: 'Av. Marginal',
        clientZone: 'Plateau',
        route: 'Rota 01 - Centro',
        orderDate: '2026-12-01',
        shift: 'manha',
        issuedAtIso: '2026-12-01T05:30:00Z',
        preparedBy: 'Padaria',
        issuedBy: 'Padaria',
        status: 'emitida',
        dispatchKind: 'total',
        hasDivergence: false,
        overLimitAuthorized: false,
        overLimitJustification: '',
        divergenceSummary: '',
        itemCount: 1,
        totalOrderedQty: 100,
        totalProducedQty: 100,
        totalDispatchedQty: 100,
        notes: '',
        rectifiesNoteId: '',
        rectifiesNoteCode: '',
        cancelledBy: '',
        cancelledAtIso: '',
        cancellationReason: '',
        auditTrail: ['emitida'],
        isTestData: false,
      },
    ];

    const deliveryNoteItems: DeliveryNoteItemRecord[] = [
      {
        id: 'gni_1',
        ownerId: 'u1',
        noteId: 'gr_1',
        orderId: 'ord_1',
        orderItemId: 'oi_1',
        productId: 'prd_1',
        internalCode: 'PAO-001',
        primaveraRef: 'PRI-CARC-01',
        productName: 'Pão Carcaça',
        category: 'Pão Tradicional',
        unit: 'Unidade',
        orderedQty: 100,
        producedQty: 100,
        previouslyDispatchedQty: 0,
        availableQty: 100,
        dispatchedQty: 100,
        differenceFromOrdered: 0,
        differenceFromProduced: 0,
        overLimitAuthorized: false,
        itemNotes: '',
        isTestData: false,
      },
    ];

    const deliveries: DeliveryRecord[] = [
      {
        id: 'dist_1',
        ownerId: 'u1',
        code: 'DIST-2026-101',
        deliveryNoteId: 'gr_1',
        deliveryNoteCode: 'GR-2026-101',
        orderId: 'ord_1',
        orderCode: 'ENC-2026-101',
        clientId: 'cli_1',
        clientCode: 'CLI-001',
        clientName: 'Hotel Mar Azul',
        clientContact: '9910001',
        clientAddress: 'Av. Marginal',
        clientZone: 'Plateau',
        route: 'Rota 01 - Centro',
        orderDate: '2026-12-01',
        shift: 'manha',
        distributorId: 'd1',
        distributorName: 'Carlos',
        status: 'entregue',
        departedAt: '2026-12-01T06:00',
        deliveredAt: '2026-12-01T07:00',
        receivedBy: 'Ana',
        notes: '',
        hasDivergence: false,
        divergenceSummary: '',
        overLimitAuthorized: false,
        overLimitJustification: '',
        interruptionReason: '',
        itemCount: 1,
        totalDispatchedQty: 100,
        totalDeliveredQty: 100,
        totalPendingQty: 0,
        correctionCount: 0,
        lastCorrectedBy: '',
        lastCorrectedAt: '',
        lastCorrectionReason: '',
        auditTrail: ['entregue'],
        isTestData: false,
      },
    ];

    const deliveryItems: DeliveryItemRecord[] = [
      {
        id: 'di_1',
        ownerId: 'u1',
        deliveryId: 'dist_1',
        deliveryNoteId: 'gr_1',
        deliveryNoteItemId: 'gni_1',
        orderId: 'ord_1',
        productId: 'prd_1',
        internalCode: 'PAO-001',
        primaveraRef: 'PRI-CARC-01',
        productName: 'Pão Carcaça',
        category: 'Pão Tradicional',
        unit: 'Unidade',
        dispatchedQty: 100,
        deliveredQty: 100,
        pendingQty: 0,
        isRecorded: true,
        divergenceReason: '',
        divergenceNotes: '',
        overLimitAuthorized: false,
        correctedBy: '',
        correctedAt: '',
        correctionReason: '',
        isTestData: false,
      },
    ];

    const conferences: DeliveryConferenceRecord[] = [];
    const conferenceItems: DeliveryConferenceItemRecord[] = [];
    const returns: ReturnRecord[] = [
      {
        id: 'ret_1',
        ownerId: 'u1',
        code: 'DEV-2026-101',
        conferenceId: '',
        deliveryId: 'dist_1',
        deliveryCode: 'DIST-2026-101',
        deliveryNoteId: 'gr_1',
        deliveryNoteCode: 'GR-2026-101',
        orderId: 'ord_1',
        orderCode: 'ENC-2026-101',
        clientId: 'cli_1',
        clientCode: 'CLI-001',
        clientName: 'Hotel Mar Azul',
        route: 'Rota 01 - Centro',
        status: 'ativa',
        reason: 'produto_danificado',
        returnedAt: '2026-12-01T08:00',
        responsibleName: 'Ana',
        notes: '',
        itemCount: 1,
        totalReturnedQty: 10,
        productSummary: 'Pão Carcaça (10)',
        rectificationCount: 0,
        lastRectifiedBy: '',
        lastRectifiedAt: '',
        lastRectificationReason: '',
        auditTrail: ['criada'],
        isTestData: false,
      },
    ];
    const returnItems: ReturnItemRecord[] = [
      {
        id: 'ri_1',
        ownerId: 'u1',
        returnId: 'ret_1',
        deliveryId: 'dist_1',
        deliveryItemId: 'di_1',
        productId: 'prd_1',
        internalCode: 'PAO-001',
        primaveraRef: 'PRI-CARC-01',
        productName: 'Pão Carcaça',
        category: 'Pão Tradicional',
        unit: 'Unidade',
        dispatchedQty: 100,
        returnedQty: 10,
        reason: 'produto_danificado',
        itemNotes: '',
        overLimitAuthorized: false,
        rectifiedBy: '',
        rectifiedAt: '',
        rectificationReason: '',
        isTestData: false,
      },
    ];

    it('agrega volume líquido faturável e exclui encomendas canceladas', () => {
      const dataset = buildOperationalReportDataset({
        clients,
        products,
        orders,
        orderItems,
        productionSheets,
        productionItems,
        deliveryNotes,
        deliveryNoteItems,
        deliveries,
        deliveryItems,
        conferences,
        conferenceItems,
        returns,
        returnItems,
        filter: createDefaultReportFilter(),
      });

      expect(dataset.summary.ordersCount).toBe(1);
      expect(dataset.summary.totalOrderedQty).toBe(100);
      expect(dataset.summary.totalDeliveredQty).toBe(100);
      expect(dataset.summary.totalReturnedQty).toBe(10);
      expect(dataset.summary.netBillableValueCVE).toBe(1350); // (100 - 10) * 15
    });

    it('inclui entregas de viagens interrompidas uma vez e soma só a entrega da viagem substituta', () => {
      const interrupted = {
        ...deliveries[0],
        id: 'dist_interrupted',
        status: 'distribuicao_interrompida' as const,
        totalDeliveredQty: 4,
        totalPendingQty: 6,
      };
      const replacement = {
        ...deliveries[0],
        id: 'dist_replacement',
        code: 'DIST-2026-102',
        totalDeliveredQty: 6,
      };
      const tripItems = [
        {
          ...deliveryItems[0],
          id: 'di_interrupted',
          deliveryId: interrupted.id,
          deliveredQty: 4,
          pendingQty: 6,
        },
        {
          ...deliveryItems[0],
          id: 'di_replacement',
          deliveryId: replacement.id,
          deliveredQty: 6,
          pendingQty: 0,
        },
      ];

      const deliveryMetrics = computeDashboardDeliveryMetrics(
        deliveryNotes,
        deliveryNoteItems,
        [interrupted, replacement],
        tripItems
      );
      expect(deliveryMetrics.totalDeliveredQty).toBe(10);

      const dataset = buildOperationalReportDataset({
        clients,
        products,
        orders,
        orderItems,
        productionSheets,
        productionItems,
        deliveryNotes,
        deliveryNoteItems,
        deliveries: [interrupted, replacement],
        deliveryItems: tripItems,
        conferences,
        conferenceItems,
        returns: [],
        returnItems: [],
        filter: createDefaultReportFilter(),
      });
      expect(dataset.summary.totalDeliveredQty).toBe(10);
      expect(dataset.summary.interruptedDeliveriesCount).toBe(1);
    });

    it('gera CSV Primavera com UTF-8 BOM, referências Primavera e presets de datas', () => {
      const dataset = buildOperationalReportDataset({
        clients,
        products,
        orders,
        orderItems,
        productionSheets,
        productionItems,
        deliveryNotes,
        deliveryNoteItems,
        deliveries,
        deliveryItems,
        conferences,
        conferenceItems,
        returns,
        returnItems,
        filter: createDefaultReportFilter(),
      });

      const primaveraCsv = buildPrimaveraExportCsv(
        dataset,
        createDefaultReportFilter(),
        {delimiter: ';', companyCode: 'PADARIA_CV', defaultVatRate: 15}
      );
      expect(primaveraCsv.startsWith('\uFEFF')).toBe(true);
      expect(primaveraCsv).toContain('PRI-CARC-01');
      expect(primaveraCsv).toContain('PADARIA_CV');

      const opsCsv = buildOperationalReportCsv(
        'rotas',
        dataset,
        createDefaultReportFilter()
      );
      expect(opsCsv.csv).toContain('Rota 01 - Centro');
      expect(resolveDatePresetRange('7d', '2026-12-01')).toEqual({
        dateFrom: '2026-11-25',
        dateTo: '2026-12-01',
      });
    });
  });

  describe('Stage 8 · Configurações, Rotas, Horários de Corte e Operadores', () => {
    it('sanitiza e valida parâmetros da padaria e regras de unicidade de rotas', () => {
      const defaults = createDefaultBakerySettingsInput('Gestor');
      expect(validateBakerySettingsInput(defaults)).toEqual({});

      const sanitized = sanitizeBakerySettingsInput({
        ...defaults,
        email: ' ADMIN@Padaria.cv ',
        primaveraCompanyCode: ' padaria_01 ',
        primaveraDefaultVatRate: 90,
      });
      expect(sanitized.email).toBe('admin@padaria.cv');
      expect(sanitized.primaveraCompanyCode).toBe('PADARIA_01');
      expect(sanitized.primaveraDefaultVatRate).toBe(30);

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

      const dupErrs = validateRouteConfigInput(
        sanitizeRouteConfigInput({
          code: 'rt-01',
          name: 'rota 01 - centro',
          zone: 'Plateau',
          defaultShift: 'manha',
          cutoffTime: '06:30',
          vehicleOrTeam: 'Viatura B',
          notes: '',
          status: 'ativo',
        }),
        existingRoutes
      );
      expect(dupErrs.code).toBeTruthy();
      expect(dupErrs.name).toBeTruthy();
    });

    it('avalia horários de corte, deriva rotas em falta e valida operadores + preview Primavera', () => {
      const missingRoutes = deriveMissingRouteConfigsFromClients(
        [
          {
            id: 'c1',
            ownerId: 'u1',
            code: 'CLI-1',
            name: 'Cliente 1',
            nif: '',
            contact: '9911111',
            address: 'Rua 1',
            zone: 'Plateau',
            route: 'Rota Norte',
            notes: '',
            status: 'ativo',
            isTestData: false,
          },
        ],
        []
      );
      expect(missingRoutes).toHaveLength(1);
      expect(missingRoutes[0].name).toBe('Rota Norte');

      const opErrs = validateOperatorProfileInput(
        sanitizeOperatorProfileInput({
          code: 'op_1',
          name: 'Carlos Mendes',
          email: 'carlos@padaria.cv',
          role: 'distribuicao',
          allowedModules: DEFAULT_MODULES_BY_ROLE.distribuicao,
          defaultRoute: 'Rota Norte',
          notes: '',
          status: 'ativo',
        }),
        []
      );
      expect(opErrs).toEqual({});

      const cutoff = evaluateOrderCutoffStatus(
        '2026-12-02',
        'manha',
        {
          ...createDefaultBakerySettingsInput('Gestor'),
          cutoffMode: 'aviso',
          morningOrderCutoff: '19:00',
        },
        new Date('2026-12-01T20:00:00')
      );
      expect(cutoff.isPastCutoff).toBe(true);
      expect(cutoff.mode).toBe('aviso');

      const preview = buildPrimaveraPreviewCsvSample(
        {
          ...createDefaultBakerySettingsInput('Gestor'),
          primaveraCompanyCode: 'PALACIOCV',
          primaveraCsvDelimiter: ',',
        },
        productsSample()
      );
      expect(preview).toContain('PALACIOCV');
      expect(preview).toContain('PRI-CARC-01');
    });
  });
});

function productsSample(): ProductRecord {
  return {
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
}
