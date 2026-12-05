import {useCallback, useEffect, useState} from 'react';
import {AppShell} from './components/AppShell';
import {ClientsView} from './components/ClientsView';
import {ConferencesView} from './components/ConferencesView';
import {DashboardView} from './components/DashboardView';
import {DeliveryNotesView} from './components/DeliveryNotesView';
import {DistributionsView} from './components/DistributionsView';
import {ErrorBoundary} from './components/ErrorBoundary';
import {LoginScreen} from './components/LoginScreen';
import {OrdersView} from './components/OrdersView';
import {ProductionView} from './components/ProductionView';
import {ProductsView} from './components/ProductsView';
import {ReportsView} from './components/ReportsView';
import {SettingsView} from './components/SettingsView';
import {ToastContainer} from './components/ToastContainer';
import {AuthProvider, useAuth} from './context/AuthContext';
import {
  annulOrRectifyDeliveryNote,
  confirmDeliveryDeparture,
  correctConcludedDelivery,
  createClient,
  createDeliveryNoteWithItems,
  createDeliveryWithItems,
  createOperatorProfile,
  createOrderWithItems,
  createProduct,
  createProductionSheetWithItems,
  createReturnWithItems,
  createRouteConfig,
  deleteOpenProductionSheet,
  ensureDemoDataSeeded,
  importMissingRoutesFromClients,
  interruptDelivery,
  recordDeliveryOutcome,
  rectifyDeliveryConference,
  rectifyReturnWithItems,
  resetCapeVerdeTestData,
  saveBakerySettings,
  saveOrConfirmConference,
  saveProductionCountsBatch,
  subscribeBakerySettings,
  subscribeClients,
  subscribeDeliveries,
  subscribeDeliveryConferenceItems,
  subscribeDeliveryConferences,
  subscribeDeliveryItems,
  subscribeDeliveryNoteItems,
  subscribeDeliveryNotes,
  subscribeOperatorProfiles,
  subscribeOrderItems,
  subscribeOrders,
  subscribeProductionItems,
  subscribeProductionSheets,
  subscribeProducts,
  subscribeReturnItems,
  subscribeReturns,
  subscribeRouteConfigs,
  toggleClientStatus,
  toggleOperatorProfileStatus,
  toggleProductStatus,
  toggleRouteConfigStatus,
  transitionOrderStatus,
  updateClient,
  updateDraftOrderWithItems,
  updateOperatorProfile,
  updateProduct,
  updateRouteConfig,
} from './services/firestoreService';
import {
  BakerySettingsInput,
  BakerySettingsRecord,
  ClientFormInput,
  ClientRecord,
  CONFERENCE_STATUS_LABELS,
  ConferenceRectifyInput,
  ConferenceSaveInput,
  ConferenceStatus,
  ConsolidatedProductPreview,
  DELIVERY_STATUS_LABELS,
  DeliveryConferenceItemRecord,
  DeliveryConferenceRecord,
  DeliveryCorrectionInput,
  DeliveryCreateInput,
  DeliveryItemRecord,
  DeliveryNoteCreateInput,
  DeliveryNoteDistributionSummary,
  DeliveryNoteItemRecord,
  DeliveryNoteRecord,
  DeliveryOutcomeInput,
  DeliveryRecord,
  DeliveryStatus,
  ModuleId,
  OperatorProfileInput,
  OperatorProfileRecord,
  ORDER_STATUS_LABELS,
  OrderDispatchSummary,
  OrderFormInput,
  OrderItemRecord,
  OrderRecord,
  OrderStatus,
  PRODUCTION_STATUS_LABELS,
  ProductFormInput,
  ProductRecord,
  ProductionItemCountInput,
  ProductionItemRecord,
  ProductionSheetFormInput,
  ProductionSheetRecord,
  ProductionStatus,
  RETURN_STATUS_LABELS,
  ReturnCreateInput,
  ReturnItemRecord,
  ReturnRecord,
  ReturnRectifyInput,
  ReturnStatus,
  RouteConfigInput,
  RouteConfigRecord,
  ToastMessage,
} from './types/bakery';

function BakeryWorkspace() {
  const {user, authReady, signOut} = useAuth();
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');

  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [orderItems, setOrderItems] = useState<OrderItemRecord[]>([]);
  const [productionSheets, setProductionSheets] = useState<
    ProductionSheetRecord[]
  >([]);
  const [productionItems, setProductionItems] = useState<
    ProductionItemRecord[]
  >([]);
  const [deliveryNotes, setDeliveryNotes] = useState<DeliveryNoteRecord[]>([]);
  const [deliveryNoteItems, setDeliveryNoteItems] = useState<
    DeliveryNoteItemRecord[]
  >([]);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [deliveryItems, setDeliveryItems] = useState<DeliveryItemRecord[]>([]);
  const [conferences, setConferences] = useState<DeliveryConferenceRecord[]>(
    []
  );
  const [conferenceItems, setConferenceItems] = useState<
    DeliveryConferenceItemRecord[]
  >([]);
  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [returnItems, setReturnItems] = useState<ReturnItemRecord[]>([]);
  const [bakerySettings, setBakerySettings] =
    useState<BakerySettingsRecord | null>(null);
  const [routeConfigs, setRouteConfigs] = useState<RouteConfigRecord[]>([]);
  const [operatorProfiles, setOperatorProfiles] = useState<
    OperatorProfileRecord[]
  >([]);

  const [dataLoading, setDataLoading] = useState(true);
  const [dataLoadAttempt, setDataLoadAttempt] = useState(0);
  const [dataError, setDataError] = useState<Error | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const pushToast = useCallback((type: 'success' | 'error', text: string) => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev, {id, type, text}]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    if (!authReady || !user) {
      setClients([]);
      setProducts([]);
      setOrders([]);
      setOrderItems([]);
      setProductionSheets([]);
      setProductionItems([]);
      setDeliveryNotes([]);
      setDeliveryNoteItems([]);
      setDeliveries([]);
      setDeliveryItems([]);
      setConferences([]);
      setConferenceItems([]);
      setReturns([]);
      setReturnItems([]);
      setBakerySettings(null);
      setRouteConfigs([]);
      setOperatorProfiles([]);
      setDataError(null);
      setDataLoading(false);
      return;
    }

    let cancelled = false;
    setDataError(null);
    setDataLoading(true);

    let unsubClients: (() => void) | undefined;
    let unsubProducts: (() => void) | undefined;
    let unsubOrders: (() => void) | undefined;
    let unsubOrderItems: (() => void) | undefined;
    let unsubProductionSheets: (() => void) | undefined;
    let unsubProductionItems: (() => void) | undefined;
    let unsubDeliveryNotes: (() => void) | undefined;
    let unsubDeliveryNoteItems: (() => void) | undefined;
    let unsubDeliveries: (() => void) | undefined;
    let unsubDeliveryItems: (() => void) | undefined;
    let unsubConferences: (() => void) | undefined;
    let unsubConferenceItems: (() => void) | undefined;
    let unsubReturns: (() => void) | undefined;
    let unsubReturnItems: (() => void) | undefined;
    let unsubBakerySettings: (() => void) | undefined;
    let unsubRouteConfigs: (() => void) | undefined;
    let unsubOperatorProfiles: (() => void) | undefined;

    const init = async () => {
      try {
        const seeded = await ensureDemoDataSeeded(user.uid);
        if (cancelled) return;
        if (seeded) {
          pushToast(
            'success',
            'Dados de demonstração de Cabo Verde carregados no Firestore.'
          );
        }

        let loadedClients = false;
        let loadedProducts = false;
        let loadedOrders = false;
        let loadedItems = false;
        let loadedSheets = false;
        let loadedProdItems = false;
        let loadedNotes = false;
        let loadedNoteItems = false;
        let loadedDeliveries = false;
        let loadedDeliveryItems = false;
        let loadedConferences = false;
        let loadedConferenceItems = false;
        let loadedReturns = false;
        let loadedReturnItems = false;
        let loadedSettings = false;
        let loadedRouteConfigs = false;
        let loadedOperatorProfiles = false;

        const onListenerError = (error: Error) => {
          if (cancelled) return;
          setDataError(error);
          setDataLoading(false);
        };

        const checkDone = () => {
          if (
            loadedClients &&
            loadedProducts &&
            loadedOrders &&
            loadedItems &&
            loadedSheets &&
            loadedProdItems &&
            loadedNotes &&
            loadedNoteItems &&
            loadedDeliveries &&
            loadedDeliveryItems &&
            loadedConferences &&
            loadedConferenceItems &&
            loadedReturns &&
            loadedReturnItems &&
            loadedSettings &&
            loadedRouteConfigs &&
            loadedOperatorProfiles
          ) {
            setDataLoading(false);
          }
        };

        unsubClients = subscribeClients(
          user.uid,
          (rows) => {
            setClients(rows);
            loadedClients = true;
            checkDone();
          },
          onListenerError
        );
        unsubProducts = subscribeProducts(
          user.uid,
          (rows) => {
            setProducts(rows);
            loadedProducts = true;
            checkDone();
          },
          onListenerError
        );
        unsubOrders = subscribeOrders(
          user.uid,
          (rows) => {
            setOrders(rows);
            loadedOrders = true;
            checkDone();
          },
          onListenerError
        );
        unsubOrderItems = subscribeOrderItems(
          user.uid,
          (rows) => {
            setOrderItems(rows);
            loadedItems = true;
            checkDone();
          },
          onListenerError
        );
        unsubProductionSheets = subscribeProductionSheets(user.uid, (rows) => {
          setProductionSheets(rows);
          loadedSheets = true;
          checkDone();
        }, onListenerError);
        unsubProductionItems = subscribeProductionItems(
          user.uid,
          (rows) => {
            setProductionItems(rows);
            loadedProdItems = true;
            checkDone();
          },
          onListenerError
        );
        unsubDeliveryNotes = subscribeDeliveryNotes(
          user.uid,
          (rows) => {
            setDeliveryNotes(rows);
            loadedNotes = true;
            checkDone();
          },
          onListenerError
        );
        unsubDeliveryNoteItems = subscribeDeliveryNoteItems(
          user.uid,
          (rows) => {
            setDeliveryNoteItems(rows);
            loadedNoteItems = true;
            checkDone();
          },
          onListenerError
        );
        unsubDeliveries = subscribeDeliveries(
          user.uid,
          (rows) => {
            setDeliveries(rows);
            loadedDeliveries = true;
            checkDone();
          },
          onListenerError
        );
        unsubDeliveryItems = subscribeDeliveryItems(
          user.uid,
          (rows) => {
            setDeliveryItems(rows);
            loadedDeliveryItems = true;
            checkDone();
          },
          onListenerError
        );
        unsubConferences = subscribeDeliveryConferences(
          user.uid,
          (rows) => {
            setConferences(rows);
            loadedConferences = true;
            checkDone();
          },
          onListenerError
        );
        unsubConferenceItems = subscribeDeliveryConferenceItems(
          user.uid,
          (rows) => {
            setConferenceItems(rows);
            loadedConferenceItems = true;
            checkDone();
          },
          onListenerError
        );
        unsubReturns = subscribeReturns(
          user.uid,
          (rows) => {
            setReturns(rows);
            loadedReturns = true;
            checkDone();
          },
          onListenerError
        );
        unsubReturnItems = subscribeReturnItems(
          user.uid,
          (rows) => {
            setReturnItems(rows);
            loadedReturnItems = true;
            checkDone();
          },
          onListenerError
        );
        unsubBakerySettings = subscribeBakerySettings(user.uid, (docData) => {
          setBakerySettings(docData);
          loadedSettings = true;
          checkDone();
        }, onListenerError);
        unsubRouteConfigs = subscribeRouteConfigs(
          user.uid,
          (rows) => {
            setRouteConfigs(rows);
            loadedRouteConfigs = true;
            checkDone();
          },
          onListenerError
        );
        unsubOperatorProfiles = subscribeOperatorProfiles(
          user.uid,
          (rows) => {
            setOperatorProfiles(rows);
            loadedOperatorProfiles = true;
            checkDone();
          },
          onListenerError
        );
      } catch (err) {
        if (!cancelled) {
          setDataError(err instanceof Error ? err : new Error(String(err)));
          setDataLoading(false);
        }
      }
    };

    void init();

    return () => {
      cancelled = true;
      unsubClients?.();
      unsubProducts?.();
      unsubOrders?.();
      unsubOrderItems?.();
      unsubProductionSheets?.();
      unsubProductionItems?.();
      unsubDeliveryNotes?.();
      unsubDeliveryNoteItems?.();
      unsubDeliveries?.();
      unsubDeliveryItems?.();
      unsubConferences?.();
      unsubConferenceItems?.();
      unsubReturns?.();
      unsubReturnItems?.();
      unsubBakerySettings?.();
      unsubRouteConfigs?.();
      unsubOperatorProfiles?.();
    };
  }, [authReady, user, pushToast, dataLoadAttempt]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F9F7F4] flex items-center justify-center p-6">
        <p className="text-sm text-[#6A5B50]">A verificar sessão...</p>
      </div>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  if (dataError) {
    return (
      <div className="min-h-screen bg-[#F9F7F4] flex items-center justify-center p-6">
        <section
          className="w-full max-w-xl rounded-2xl border border-[#E5DFD5] bg-white p-6 shadow-sm"
          role="alert"
        >
          <h1 className="font-display text-lg font-semibold text-[#231A14]">
            Não foi possível carregar os dados
          </h1>
          <p className="mt-2 text-sm text-[#6A5B50]">{dataError.message}</p>
          <button
            type="button"
            className="mt-5 min-h-[40px] rounded-lg bg-[#9A4D16] px-4 py-2 text-sm font-semibold text-white hover:bg-[#7D3D11]"
            onClick={() => {
              setDataError(null);
              setDataLoading(true);
              setDataLoadAttempt((attempt) => attempt + 1);
            }}
          >
            Tentar novamente
          </button>
        </section>
      </div>
    );
  }

  const handleResetDemoData = async () => {
    setSeeding(true);
    try {
      await resetCapeVerdeTestData(user.uid);
      pushToast(
        'success',
        'Conjunto de dados de teste (Cabo Verde) reposto com sucesso.'
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Erro ao repor dados de teste.';
      pushToast('error', msg);
    } finally {
      setSeeding(false);
    }
  };

  const handleCreateClient = async (input: ClientFormInput) => {
    try {
      await createClient(user.uid, input);
      pushToast('success', `Cliente "${input.name.trim()}" criado com sucesso.`);
    } catch (err) {
      pushToast('error', 'Não foi possível criar o cliente.');
      throw err;
    }
  };

  const handleUpdateClient = async (id: string, input: ClientFormInput) => {
    try {
      await updateClient(id, input);
      pushToast(
        'success',
        `Dados do cliente "${input.name.trim()}" atualizados.`
      );
    } catch (err) {
      pushToast('error', 'Não foi possível atualizar o cliente.');
      throw err;
    }
  };

  const handleToggleClientStatus = async (client: ClientRecord) => {
    const nextStatus = client.status === 'ativo' ? 'inativo' : 'ativo';
    try {
      await toggleClientStatus(client.id, nextStatus);
      pushToast(
        'success',
        `Cliente "${client.name}" marcado como ${nextStatus}.`
      );
    } catch {
      pushToast('error', 'Não foi possível alterar o estado do cliente.');
    }
  };

  const handleCreateProduct = async (input: ProductFormInput) => {
    try {
      await createProduct(user.uid, input);
      pushToast('success', `Produto "${input.name.trim()}" criado com sucesso.`);
    } catch (err) {
      pushToast('error', 'Não foi possível criar o produto.');
      throw err;
    }
  };

  const handleUpdateProduct = async (id: string, input: ProductFormInput) => {
    try {
      await updateProduct(id, input);
      pushToast('success', `Produto "${input.name.trim()}" atualizado.`);
    } catch (err) {
      pushToast('error', 'Não foi possível atualizar o produto.');
      throw err;
    }
  };

  const handleToggleProductStatus = async (product: ProductRecord) => {
    const nextStatus = product.status === 'ativo' ? 'inativo' : 'ativo';
    try {
      await toggleProductStatus(product.id, nextStatus);
      pushToast(
        'success',
        `Produto "${product.name}" marcado como ${nextStatus}.`
      );
    } catch {
      pushToast('error', 'Não foi possível alterar o estado do produto.');
    }
  };

  const handleCreateOrder = async (
    input: OrderFormInput,
    client: ClientRecord,
    targetStatus: 'rascunho' | 'confirmada'
  ) => {
    try {
      await createOrderWithItems(user.uid, input, client, targetStatus);
      pushToast(
        'success',
        targetStatus === 'confirmada'
          ? `Encomenda ${input.code.trim().toUpperCase()} criada e confirmada.`
          : `Rascunho ${input.code.trim().toUpperCase()} guardado.`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível registar a encomenda.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleUpdateDraftOrder = async (
    orderId: string,
    currentStatus: OrderStatus,
    input: OrderFormInput,
    client: ClientRecord,
    existingItems: OrderItemRecord[],
    targetStatus: 'rascunho' | 'confirmada'
  ) => {
    try {
      await updateDraftOrderWithItems(
        user.uid,
        orderId,
        currentStatus,
        input,
        client,
        existingItems,
        targetStatus
      );
      pushToast(
        'success',
        targetStatus === 'confirmada'
          ? `Encomenda ${input.code.trim().toUpperCase()} confirmada com sucesso.`
          : `Rascunho ${input.code.trim().toUpperCase()} atualizado.`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível atualizar a encomenda.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleTransitionOrderStatus = async (
    orderId: string,
    fromStatus: OrderStatus,
    toStatus: OrderStatus,
    divergenceNote?: string
  ) => {
    try {
      await transitionOrderStatus(orderId, fromStatus, toStatus, divergenceNote);
      pushToast(
        'success',
        `Estado da encomenda alterado para "${ORDER_STATUS_LABELS[toStatus]}".`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível alterar o estado da encomenda.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleCreateProductionSheet = async (
    input: ProductionSheetFormInput,
    consolidatedItems: ConsolidatedProductPreview[]
  ) => {
    try {
      const sheetId = await createProductionSheetWithItems(
        user.uid,
        input,
        consolidatedItems,
        user.displayName ?? user.email ?? 'Operador'
      );
      pushToast(
        'success',
        `Folha de produção ${input.code.trim().toUpperCase()} gerada com ${consolidatedItems.length} artigos.`
      );
      return sheetId;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível gerar a folha de produção.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleSaveProductionCounts = async (
    sheet: ProductionSheetRecord,
    allSheetItems: ProductionItemRecord[],
    itemUpdates: ProductionItemCountInput[],
    sheetMeta: {responsibleName: string; notes: string},
    finalize: boolean
  ) => {
    try {
      const nextStatus = await saveProductionCountsBatch(
        sheet,
        allSheetItems,
        itemUpdates,
        sheetMeta,
        user.displayName ?? user.email ?? sheetMeta.responsibleName,
        finalize
      );
      pushToast(
        'success',
        finalize
          ? `Folha ${sheet.code} finalizada (${PRODUCTION_STATUS_LABELS[nextStatus]}).`
          : `Contagem da folha ${sheet.code} guardada.`
      );
      return nextStatus;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível guardar os registos de produção.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleDeleteProductionSheet = async (
    sheetId: string,
    currentStatus: ProductionStatus,
    sheetItems: ProductionItemRecord[]
  ) => {
    try {
      await deleteOpenProductionSheet(sheetId, currentStatus, sheetItems);
      pushToast('success', 'Folha de produção em aberto eliminada.');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível eliminar a folha de produção.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleCreateDeliveryNote = async (
    input: DeliveryNoteCreateInput,
    order: OrderRecord,
    client: ClientRecord | null,
    allOrderLines: OrderDispatchSummary['lines'],
    allowDuplicateOperation: boolean
  ) => {
    try {
      const noteId = await createDeliveryNoteWithItems(
        user.uid,
        input,
        order,
        client,
        allOrderLines,
        deliveryNotes,
        deliveryNoteItems,
        allowDuplicateOperation
      );
      pushToast(
        'success',
        `Guia de remessa ${input.code.trim().toUpperCase()} emitida com sucesso.`
      );
      return noteId;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível emitir a guia de remessa.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleAnnulOrRectifyNote = async (
    note: DeliveryNoteRecord,
    actionStatus: 'anulada' | 'retificada',
    reason: string,
    operatorName: string
  ) => {
    try {
      await annulOrRectifyDeliveryNote(
        note,
        actionStatus,
        reason,
        operatorName
      );
      pushToast(
        'success',
        actionStatus === 'retificada'
          ? `Guia ${note.code} marcada como retificada. Prepare a nova guia.`
          : `Guia ${note.code} anulada com registo em auditoria.`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível atualizar a guia de remessa.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleCreateDelivery = async (
    input: DeliveryCreateInput,
    summary: DeliveryNoteDistributionSummary,
    linkedOrder?: OrderRecord | null
  ) => {
    try {
      const deliveryId = await createDeliveryWithItems(
        user.uid,
        input,
        summary,
        deliveries,
        user.displayName ?? user.email ?? 'Operador',
        linkedOrder
      );
      pushToast(
        'success',
        input.startImmediately
          ? `Distribuição ${input.code.trim().toUpperCase()} iniciada em rota.`
          : `Distribuição ${input.code.trim().toUpperCase()} guardada em preparação.`
      );
      return deliveryId;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível preparar a distribuição.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleConfirmDeparture = async (
    delivery: DeliveryRecord,
    distributorId: string,
    distributorName: string,
    departedAt: string,
    notes: string,
    linkedOrder?: OrderRecord | null
  ) => {
    try {
      await confirmDeliveryDeparture(
        delivery,
        distributorId,
        distributorName,
        departedAt,
        notes,
        user.displayName ?? user.email ?? distributorName,
        linkedOrder
      );
      pushToast(
        'success',
        `Saída confirmada para ${delivery.code} (${distributorName.trim()}).`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível confirmar a saída.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleRecordDeliveryOutcome = async (
    delivery: DeliveryRecord,
    allItems: DeliveryItemRecord[],
    input: DeliveryOutcomeInput,
    linkedOrder?: OrderRecord | null
  ): Promise<DeliveryStatus> => {
    try {
      const nextStatus = await recordDeliveryOutcome(
        delivery,
        allItems,
        input,
        user.displayName ?? user.email ?? input.distributorName,
        linkedOrder,
        deliveryNotes,
        deliveries
      );
      pushToast(
        'success',
        `${delivery.code} atualizada para "${DELIVERY_STATUS_LABELS[nextStatus]}".`
      );
      return nextStatus;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível registar o resultado da entrega.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleInterruptDelivery = async (
    delivery: DeliveryRecord,
    reason: string,
    notes: string
  ) => {
    try {
      await interruptDelivery(
        delivery,
        reason,
        notes,
        user.displayName ?? user.email ?? delivery.distributorName
      );
      pushToast('success', `Distribuição ${delivery.code} interrompida.`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível interromper a distribuição.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleCorrectDelivery = async (
    delivery: DeliveryRecord,
    allItems: DeliveryItemRecord[],
    input: DeliveryCorrectionInput
  ): Promise<DeliveryStatus> => {
    try {
      const nextStatus = await correctConcludedDelivery(
        delivery,
        allItems,
        input
      );
      pushToast(
        'success',
        `Correção auditada registada em ${delivery.code} (${DELIVERY_STATUS_LABELS[nextStatus]}).`
      );
      return nextStatus;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível registar a correção auditada.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleSaveOrConfirmConference = async (
    delivery: DeliveryRecord,
    existingConference: DeliveryConferenceRecord | null,
    allConferenceItems: DeliveryConferenceItemRecord[],
    input: ConferenceSaveInput,
    mode: 'draft' | 'confirm'
  ): Promise<{conferenceId: string; status: Exclude<ConferenceStatus, 'pendente'>}> => {
    try {
      const result = await saveOrConfirmConference(
        user.uid,
        delivery,
        existingConference,
        allConferenceItems,
        input,
        mode,
        conferences,
        user.displayName ?? user.email ?? 'Operador'
      );
      pushToast(
        'success',
        mode === 'confirm'
          ? `Conferência ${input.code.trim().toUpperCase()} confirmada (${CONFERENCE_STATUS_LABELS[result.status]}).`
          : `Rascunho de conferência ${input.code.trim().toUpperCase()} guardado.`
      );
      return result;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível guardar a conferência.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleRectifyConference = async (
    conference: DeliveryConferenceRecord,
    allConferenceItems: DeliveryConferenceItemRecord[],
    delivery: DeliveryRecord,
    input: ConferenceRectifyInput
  ): Promise<Exclude<ConferenceStatus, 'pendente'>> => {
    try {
      const nextStatus = await rectifyDeliveryConference(
        conference,
        allConferenceItems,
        delivery,
        input,
        conferences
      );
      pushToast(
        'success',
        `Retificação auditada registada em ${conference.code} (${CONFERENCE_STATUS_LABELS[nextStatus]}).`
      );
      return nextStatus;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível retificar a conferência.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleCreateReturn = async (
    delivery: DeliveryRecord,
    input: ReturnCreateInput
  ): Promise<string> => {
    try {
      const returnId = await createReturnWithItems(
        user.uid,
        delivery,
        input,
        returns
      );
      pushToast(
        'success',
        `Devolução ${input.code.trim().toUpperCase()} registada com sucesso.`
      );
      return returnId;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível registar a devolução.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleRectifyReturn = async (
    returnRecord: ReturnRecord,
    input: ReturnRectifyInput
  ): Promise<ReturnStatus> => {
    try {
      const nextStatus = await rectifyReturnWithItems(
        returnRecord,
        returnItems,
        input
      );
      pushToast(
        'success',
        `Devolução ${returnRecord.code} retificada com registo auditado (${RETURN_STATUS_LABELS[nextStatus]}).`
      );
      return nextStatus;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível retificar a devolução.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleSaveBakerySettings = async (input: BakerySettingsInput) => {
    try {
      await saveBakerySettings(
        user.uid,
        bakerySettings,
        input,
        user.displayName ?? user.email ?? input.defaultOperatorName
      );
      pushToast('success', 'Configurações operacionais guardadas com sucesso.');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível guardar as configurações.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleCreateRouteConfig = async (input: RouteConfigInput) => {
    try {
      await createRouteConfig(user.uid, input, routeConfigs);
      pushToast(
        'success',
        `Rota ${input.code.trim().toUpperCase()} criada com sucesso.`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Não foi possível criar a rota.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleUpdateRouteConfig = async (
    routeId: string,
    input: RouteConfigInput
  ) => {
    try {
      await updateRouteConfig(routeId, input, routeConfigs);
      pushToast(
        'success',
        `Rota ${input.code.trim().toUpperCase()} atualizada.`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível atualizar a rota.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleToggleRouteConfigStatus = async (route: RouteConfigRecord) => {
    const nextStatus = route.status === 'ativo' ? 'inativo' : 'ativo';
    try {
      await toggleRouteConfigStatus(route.id, nextStatus);
      pushToast(
        'success',
        `Rota "${route.name}" marcada como ${nextStatus === 'ativo' ? 'ativa' : 'inativa'}.`
      );
    } catch {
      pushToast('error', 'Não foi possível alterar o estado da rota.');
    }
  };

  const handleImportClientRoutes = async (): Promise<number> => {
    try {
      const count = await importMissingRoutesFromClients(
        user.uid,
        clients,
        routeConfigs
      );
      if (count > 0) {
        pushToast(
          'success',
          `${count} rota(s) importada(s) da ficha de clientes.`
        );
      } else {
        pushToast(
          'success',
          'Todas as rotas dos clientes já estão configuradas.'
        );
      }
      return count;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível importar as rotas dos clientes.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleCreateOperatorProfile = async (input: OperatorProfileInput) => {
    try {
      await createOperatorProfile(user.uid, input, operatorProfiles);
      pushToast(
        'success',
        `Perfil ${input.code.trim().toUpperCase()} criado com sucesso.`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível criar o perfil operacional.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleUpdateOperatorProfile = async (
    profileId: string,
    input: OperatorProfileInput
  ) => {
    try {
      await updateOperatorProfile(profileId, input, operatorProfiles);
      pushToast(
        'success',
        `Perfil ${input.code.trim().toUpperCase()} atualizado.`
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível atualizar o perfil operacional.';
      pushToast('error', msg);
      throw err;
    }
  };

  const handleToggleOperatorProfileStatus = async (
    profile: OperatorProfileRecord
  ) => {
    const nextStatus = profile.status === 'ativo' ? 'inativo' : 'ativo';
    try {
      await toggleOperatorProfileStatus(profile.id, nextStatus);
      pushToast(
        'success',
        `Perfil "${profile.name}" marcado como ${nextStatus}.`
      );
    } catch {
      pushToast('error', 'Não foi possível alterar o estado do perfil.');
    }
  };

  return (
    <>
      <AppShell
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        userDisplayName={user.displayName ?? 'Operador'}
        userEmail={user.email ?? ''}
        bakeryName={bakerySettings?.bakeryName}
        onSignOut={signOut}
      >
        {activeModule === 'dashboard' && (
          <DashboardView
            clients={clients}
            products={products}
            orders={orders}
            orderItems={orderItems}
            productionSheets={productionSheets}
            productionItems={productionItems}
            deliveryNotes={deliveryNotes}
            deliveryNoteItems={deliveryNoteItems}
            deliveries={deliveries}
            deliveryItems={deliveryItems}
            conferences={conferences}
            returns={returns}
            loading={dataLoading}
            seeding={seeding}
            onResetDemoData={handleResetDemoData}
            onNavigate={setActiveModule}
          />
        )}

        {activeModule === 'clientes' && (
          <ClientsView
            clients={clients}
            loading={dataLoading}
            onCreateClient={handleCreateClient}
            onUpdateClient={handleUpdateClient}
            onToggleStatus={handleToggleClientStatus}
            modalOpen={clientModalOpen}
            onOpenCreateModal={() => setClientModalOpen(true)}
            onCloseModal={() => setClientModalOpen(false)}
          />
        )}

        {activeModule === 'produtos' && (
          <ProductsView
            products={products}
            loading={dataLoading}
            onCreateProduct={handleCreateProduct}
            onUpdateProduct={handleUpdateProduct}
            onToggleStatus={handleToggleProductStatus}
            modalOpen={productModalOpen}
            onOpenCreateModal={() => setProductModalOpen(true)}
            onCloseModal={() => setProductModalOpen(false)}
          />
        )}

        {activeModule === 'encomendas' && (
          <OrdersView
            orders={orders}
            orderItems={orderItems}
            clients={clients}
            products={products}
            bakerySettings={bakerySettings}
            loading={dataLoading}
            onCreateOrder={handleCreateOrder}
            onUpdateDraftOrder={handleUpdateDraftOrder}
            onTransitionStatus={handleTransitionOrderStatus}
          />
        )}

        {activeModule === 'producao' && (
          <ProductionView
            orders={orders}
            orderItems={orderItems}
            clients={clients}
            products={products}
            productionSheets={productionSheets}
            productionItems={productionItems}
            userDisplayName={user.displayName ?? 'Responsável Produção'}
            loading={dataLoading}
            onCreateSheet={handleCreateProductionSheet}
            onSaveCounts={handleSaveProductionCounts}
            onDeleteSheet={handleDeleteProductionSheet}
          />
        )}

        {activeModule === 'guias' && (
          <DeliveryNotesView
            orders={orders}
            orderItems={orderItems}
            clients={clients}
            products={products}
            productionSheets={productionSheets}
            productionItems={productionItems}
            deliveryNotes={deliveryNotes}
            deliveryNoteItems={deliveryNoteItems}
            userDisplayName={user.displayName ?? 'Responsável Expedição'}
            loading={dataLoading}
            onCreateDeliveryNote={handleCreateDeliveryNote}
            onAnnulOrRectifyNote={handleAnnulOrRectifyNote}
            onTransitionOrderStatus={handleTransitionOrderStatus}
          />
        )}

        {activeModule === 'distribuicao' && (
          <DistributionsView
            clients={clients}
            orders={orders}
            deliveryNotes={deliveryNotes}
            deliveryNoteItems={deliveryNoteItems}
            deliveries={deliveries}
            deliveryItems={deliveryItems}
            userDisplayName={user.displayName ?? 'Distribuidor'}
            loading={dataLoading}
            onCreateDelivery={handleCreateDelivery}
            onConfirmDeparture={handleConfirmDeparture}
            onRecordOutcome={handleRecordDeliveryOutcome}
            onInterruptDelivery={handleInterruptDelivery}
            onCorrectDelivery={handleCorrectDelivery}
          />
        )}

        {activeModule === 'conferencia' && (
          <ConferencesView
            clients={clients}
            deliveries={deliveries}
            deliveryItems={deliveryItems}
            conferences={conferences}
            conferenceItems={conferenceItems}
            returns={returns}
            returnItems={returnItems}
            userDisplayName={user.displayName ?? user.email ?? 'Conferente'}
            loading={dataLoading}
            onSaveOrConfirmConference={handleSaveOrConfirmConference}
            onRectifyConference={handleRectifyConference}
            onCreateReturn={handleCreateReturn}
            onRectifyReturn={handleRectifyReturn}
          />
        )}

        {activeModule === 'relatorios' && (
          <ReportsView
            clients={clients}
            products={products}
            orders={orders}
            orderItems={orderItems}
            productionSheets={productionSheets}
            productionItems={productionItems}
            deliveryNotes={deliveryNotes}
            deliveryNoteItems={deliveryNoteItems}
            deliveries={deliveries}
            deliveryItems={deliveryItems}
            conferences={conferences}
            conferenceItems={conferenceItems}
            returns={returns}
            returnItems={returnItems}
            bakerySettings={bakerySettings}
            loading={dataLoading}
          />
        )}

        {activeModule === 'configuracoes' && (
          <SettingsView
            settings={bakerySettings}
            routes={routeConfigs}
            profiles={operatorProfiles}
            clients={clients}
            products={products}
            userDisplayName={user.displayName ?? 'Operador'}
            userEmail={user.email ?? ''}
            loading={dataLoading}
            onSaveSettings={handleSaveBakerySettings}
            onCreateRoute={handleCreateRouteConfig}
            onUpdateRoute={handleUpdateRouteConfig}
            onToggleRouteStatus={handleToggleRouteConfigStatus}
            onImportClientRoutes={handleImportClientRoutes}
            onCreateProfile={handleCreateOperatorProfile}
            onUpdateProfile={handleUpdateOperatorProfile}
            onToggleProfileStatus={handleToggleOperatorProfileStatus}
            onNavigateToReports={() => setActiveModule('relatorios')}
          />
        )}
      </AppShell>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BakeryWorkspace />
      </AuthProvider>
    </ErrorBoundary>
  );
}
