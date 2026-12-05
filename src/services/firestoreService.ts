import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import {
  CAPE_VERDE_SEED_CLIENTS,
  CAPE_VERDE_SEED_ORDER_ITEMS,
  CAPE_VERDE_SEED_ORDERS,
  CAPE_VERDE_SEED_PRODUCTS,
  getTodayIsoDate,
} from '../data/capeVerdeSeed';
import {auth, db, handleFirestoreError, OperationType} from '../firebase';
import {
  ALL_MODULE_IDS,
  BakerySettingsInput,
  BakerySettingsRecord,
  ClientFormInput,
  ClientRecord,
  ConferenceDivergenceReason,
  ConferenceLineInput,
  ConferenceRectifyInput,
  ConferenceSaveInput,
  ConferenceStatus,
  ConsolidatedProductPreview,
  DeliveryConferenceItemRecord,
  DeliveryConferenceRecord,
  DeliveryCorrectionInput,
  DeliveryCreateInput,
  DeliveryDivergenceReason,
  DeliveryItemRecord,
  DeliveryNoteCreateInput,
  DeliveryNoteDistributionSummary,
  DeliveryNoteItemRecord,
  DeliveryNoteRecord,
  DeliveryNoteStatus,
  DeliveryOutcomeInput,
  DeliveryRecord,
  DeliveryStatus,
  EntityStatus,
  isConferenceConfirmed,
  isDeliveryActive,
  isDeliveryConcluded,
  isOrderEditable,
  isProductionSheetTerminal,
  ModuleId,
  OPERATOR_ROLES,
  OperatorProfileInput,
  OperatorProfileRecord,
  OperatorRole,
  ORDER_CUTOFF_MODES,
  ORDER_STATUS_TRANSITIONS,
  OrderDispatchLineAvailability,
  OrderFormInput,
  OrderItemRecord,
  OrderRecord,
  OrderStatus,
  ProductFormInput,
  ProductRecord,
  ProductionItemCountInput,
  ProductionItemRecord,
  ProductionSheetFormInput,
  ProductionSheetRecord,
  ProductionStatus,
  ReturnCreateInput,
  ReturnItemRecord,
  ReturnReason,
  ReturnRecord,
  ReturnRectifyInput,
  ReturnStatus,
  RouteConfigInput,
  RouteConfigRecord,
} from '../types/bakery';
import {
  computeConferenceLineQuantities,
  computeDashboardConferenceMetrics,
  evaluateConferenceOutcome,
} from '../utils/conference';
import {
  computeDashboardDeliveryMetrics,
  computePendingQty,
  evaluateDeliveryOutcome,
} from '../utils/delivery';
import {
  determineDispatchKind,
  evaluateNoteDivergence,
} from '../utils/dispatch';
import {
  computeProductionDifference,
  deriveProductionSheetStatus,
  formatProductionQty,
} from '../utils/production';
import {deriveMissingRouteConfigsFromClients} from '../utils/settings';
import {
  createWorkflowChildId,
  createWorkflowDocumentId,
  createWorkflowFingerprint,
  getMissingWorkflowChildren,
  isWorkflowComplete,
  WORKFLOW_CHILD_BATCH_SIZE,
} from '../utils/workflow';
import {
  DEMO_RESET_COLLECTION_ORDER,
  DemoResetRecord,
  getDemoResetRecordIds,
} from '../utils/demoReset';
import {
  BLUEPRINT_CONSTRAINTS,
  deriveDistributorId,
  normalizeProductionQty,
  sanitizeBakerySettingsInput,
  sanitizeClientInput,
  sanitizeConferenceSaveInput,
  sanitizeDeliveryCreateInput,
  sanitizeDeliveryNoteInput,
  sanitizeOperatorProfileInput,
  sanitizeOrderInput,
  sanitizeProductInput,
  sanitizeProductionSheetInput,
  sanitizeReturnCreateInput,
  sanitizeReturnRectifyInput,
  sanitizeRouteConfigInput,
  validateBakerySettingsInput,
  validateCancellationReason,
  validateConferenceInput,
  validateConferenceRectifyInput,
  validateDeliveryCorrectionInput,
  validateDeliveryCreate,
  validateDeliveryInterruptionInput,
  validateDeliveryNoteCreate,
  validateDeliveryOutcomeInput,
  validateOperatorProfileInput,
  validateProductionQuantity,
  validateReturnCreateInput,
  validateReturnRectifyInput,
  validateRouteConfigInput,
} from '../utils/validation';

function generateSafeDocId(prefix: string): string {
  const random = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return `${prefix}_${random}`;
}

interface WorkflowChildDocument {
  id: string;
  data: Record<string, unknown>;
}

interface ResumableWorkflowInput {
  ownerId: string;
  parentCollection: string;
  parentId: string;
  parentField: string;
  parentData: Record<string, unknown>;
  childCollection: string;
  children: WorkflowChildDocument[];
  fingerprint: string;
}

type ListenerErrorHandler = (error: Error) => void;

function notifyListenerError(
  error: unknown,
  path: string,
  onError: ListenerErrorHandler
): void {
  const detail = error instanceof Error ? error.message : String(error);
  onError(new Error(`Erro ao carregar ${path}: ${detail}`));
}

function handleResumableWorkflowError(error: unknown, path: string): never {
  try {
    handleFirestoreError(error, OperationType.WRITE, path);
  } catch (loggedError) {
    const detail =
      loggedError instanceof Error ? loggedError.message : String(loggedError);
    throw new Error(
      `A operação não foi concluída. Se já tinha começado a gravar, repita com o mesmo código e os mesmos dados para retomar sem duplicar registos. ${detail}`
    );
  }
}

async function createParentWithChildrenResumable({
  ownerId,
  parentCollection,
  parentId,
  parentField,
  parentData,
  childCollection,
  children,
  fingerprint,
}: ResumableWorkflowInput): Promise<void> {
  const parentRef = doc(db, parentCollection, parentId);
  let parentExists = false;
  let existingParentData: Record<string, unknown> | undefined;
  try {
    const parentSnapshot = await getDoc(parentRef);
    if (parentSnapshot.exists()) {
      parentExists = true;
      existingParentData = parentSnapshot.data();
    }
  } catch (error) {
    handleResumableWorkflowError(error, `${parentCollection}/${parentId}`);
  }
  if (
    existingParentData &&
    (existingParentData.ownerId !== ownerId ||
      existingParentData.creationFingerprint !== fingerprint)
  ) {
    throw new Error(
      'Já existe um registo com este código. Atualize os dados e tente novamente.'
    );
  }
  if (existingParentData && isWorkflowComplete(existingParentData)) return;

  let existingChildIds = new Set<string>();
  try {
    const childSnapshot = await getDocs(
      query(collection(db, childCollection), where('ownerId', '==', ownerId))
    );
    existingChildIds = new Set(
      childSnapshot.docs
        .filter((child) => child.data()[parentField] === parentId)
        .map((child) => child.id)
    );
  } catch (error) {
    handleResumableWorkflowError(error, childCollection);
  }

  const missingChildren = getMissingWorkflowChildren(children, existingChildIds);
  const initialBatch = writeBatch(db);
  if (!parentExists) {
    initialBatch.set(parentRef, parentData);
  }
  const firstChildren = missingChildren.slice(0, WORKFLOW_CHILD_BATCH_SIZE);
  for (const child of firstChildren) {
    initialBatch.set(doc(db, childCollection, child.id), child.data);
  }

  if (!parentExists || firstChildren.length > 0) {
    try {
      await initialBatch.commit();
    } catch (error) {
      handleResumableWorkflowError(
        error,
        `${parentCollection}/${parentId}`
      );
    }
  }

  for (
    let index = firstChildren.length;
    index < missingChildren.length;
    index += WORKFLOW_CHILD_BATCH_SIZE
  ) {
    const batch = writeBatch(db);
    for (const child of missingChildren.slice(
      index,
      index + WORKFLOW_CHILD_BATCH_SIZE
    )) {
      batch.set(doc(db, childCollection, child.id), child.data);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleResumableWorkflowError(error, childCollection);
    }
  }

  try {
    await updateDoc(parentRef, {
      isComplete: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleResumableWorkflowError(error, `${parentCollection}/${parentId}`);
  }
}

async function getExistingIds(
  colName: 'clients' | 'products' | 'orders' | 'order_items',
  ownerId: string
): Promise<Set<string>> {
  try {
    const q = query(collection(db, colName), where('ownerId', '==', ownerId));
    const snap = await getDocs(q);
    return new Set(snap.docs.map((d) => d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colName);
  }
}

export async function ensureDemoDataSeeded(ownerId: string): Promise<boolean> {
  const wsPath = `workspaces/${ownerId}`;
  const wsRef = doc(db, 'workspaces', ownerId);

  let wsSnap;
  try {
    wsSnap = await getDoc(wsRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, wsPath);
  }

  if (!wsSnap.exists()) {
    try {
      await setDoc(wsRef, {
        ownerId,
        bakeryName: 'Padaria Palácio do Pão (Ambiente de Teste)',
        seededDemo: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, wsPath);
    }
  } else if (wsSnap.data()?.seededDemo === true) {
    return false;
  }

  await seedCapeVerdeTestData(ownerId);
  return true;
}

export async function seedCapeVerdeTestData(ownerId: string): Promise<void> {
  const today = getTodayIsoDate();
  const suffix = ownerId.slice(0, 8);
  const wsPath = `workspaces/${ownerId}`;
  const wsRef = doc(db, 'workspaces', ownerId);

  // Ensure workspace exists before seeding operational collections
  let wsExists = false;
  try {
    const wsSnap = await getDoc(wsRef);
    wsExists = wsSnap.exists();
    if (!wsExists) {
      await setDoc(wsRef, {
        ownerId,
        bakeryName: 'Padaria Palácio do Pão (Ambiente de Teste)',
        seededDemo: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      wsExists = true;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, wsPath);
  }

  const [existingClients, existingProducts, existingOrders, existingItems] =
    await Promise.all([
      getExistingIds('clients', ownerId),
      getExistingIds('products', ownerId),
      getExistingIds('orders', ownerId),
      getExistingIds('order_items', ownerId),
    ]);

  // Batch 1: clients + products (committed before orders reference them)
  try {
    const batch1 = writeBatch(db);
    let batch1Ops = 0;

    for (const c of CAPE_VERDE_SEED_CLIENTS) {
      const docId = `${c.id}_${suffix}`;
      if (existingClients.has(docId)) continue;
      batch1.set(doc(db, 'clients', docId), {
        ownerId,
        code: c.code,
        name: c.name,
        nif: c.nif,
        contact: c.contact,
        address: c.address,
        zone: c.zone,
        route: c.route,
        notes: c.notes,
        status: c.status,
        isTestData: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch1Ops += 1;
    }

    for (const p of CAPE_VERDE_SEED_PRODUCTS) {
      const docId = `${p.id}_${suffix}`;
      if (existingProducts.has(docId)) continue;
      batch1.set(doc(db, 'products', docId), {
        ownerId,
        internalCode: p.internalCode,
        primaveraRef: p.primaveraRef,
        name: p.name,
        category: p.category,
        unit: p.unit,
        unitPrice: p.unitPrice,
        status: p.status,
        isTestData: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch1Ops += 1;
    }

    if (batch1Ops > 0) {
      await batch1.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'clients/products');
  }

  // Batch 2: orders referencing persisted clients (chunked by 2 to stay within Firestore 20 rule-read batch limit)
  try {
    const clientById = new Map(CAPE_VERDE_SEED_CLIENTS.map((c) => [c.id, c]));
    const productById = new Map(
      CAPE_VERDE_SEED_PRODUCTS.map((p) => [p.id, p])
    );

    const ordersToCreate = CAPE_VERDE_SEED_ORDERS.filter(
      (o) => !existingOrders.has(`${o.id}_${suffix}`)
    );
    for (let i = 0; i < ordersToCreate.length; i += 2) {
      const chunk = ordersToCreate.slice(i, i + 2);
      const batch = writeBatch(db);
      for (const o of chunk) {
        const docId = `${o.id}_${suffix}`;
        const clientMeta = clientById.get(o.clientId);
        const orderSeedItems = CAPE_VERDE_SEED_ORDER_ITEMS.filter(
          (it) => it.orderId === o.id
        );
        const totalAmount = orderSeedItems.reduce((acc, it) => {
          const prod = productById.get(it.productId);
          return acc + it.orderedQty * (prod?.unitPrice ?? 0);
        }, 0);

        batch.set(doc(db, 'orders', docId), {
          ownerId,
          code: o.code,
          clientId: `${o.clientId}_${suffix}`,
          clientCode: clientMeta?.code ?? '',
          clientName: o.clientName,
          clientZone: clientMeta?.zone ?? '',
          route: o.route,
          orderDate: today,
          shift: 'manha',
          notes: '',
          totalAmount: Math.round(totalAmount * 100) / 100,
          itemCount: orderSeedItems.length,
          status: o.status,
          hasDivergence: o.hasDivergence,
          divergenceNote: o.divergenceNote,
          isTestData: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'orders');
  }

  // Batch 3: order_items referencing persisted orders and products (chunked by 2 to stay within Firestore 20 rule-read batch limit)
  try {
    const productById = new Map(
      CAPE_VERDE_SEED_PRODUCTS.map((p) => [p.id, p])
    );
    const itemsToCreate = CAPE_VERDE_SEED_ORDER_ITEMS.filter(
      (item) => !existingItems.has(`${item.id}_${suffix}`)
    );
    for (let i = 0; i < itemsToCreate.length; i += 2) {
      const chunk = itemsToCreate.slice(i, i + 2);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const docId = `${item.id}_${suffix}`;
        const prodMeta = productById.get(item.productId);
        const unitPrice = prodMeta?.unitPrice ?? 0;
        const subtotal = Math.round(item.orderedQty * unitPrice * 100) / 100;
        batch.set(doc(db, 'order_items', docId), {
          ownerId,
          orderId: `${item.orderId}_${suffix}`,
          productId: `${item.productId}_${suffix}`,
          internalCode: prodMeta?.internalCode ?? '',
          primaveraRef: prodMeta?.primaveraRef ?? '',
          productName: item.productName,
          category: item.category,
          unit: item.unit,
          unitPrice,
          subtotal,
          orderedQty: item.orderedQty,
          producedQty: item.producedQty,
          dispatchedQty: item.dispatchedQty,
          deliveredQty: item.deliveredQty,
          isTestData: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'order_items');
  }

  // Mark workspace seeded after all collections are persisted
  try {
    await updateDoc(wsRef, {
      seededDemo: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, wsPath);
  }
}

export async function resetCapeVerdeTestData(ownerId: string): Promise<void> {
  const recordsByCollection: Record<string, DemoResetRecord[]> = {};
  for (const colName of DEMO_RESET_COLLECTION_ORDER) {
    try {
      const snap = await getDocs(
        query(collection(db, colName), where('ownerId', '==', ownerId))
      );
      recordsByCollection[colName] = snap.docs.map((d) => ({
        ...d.data(),
        id: d.id,
      }));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  }

  const resetRecordIds = getDemoResetRecordIds(ownerId, recordsByCollection);
  for (const colName of DEMO_RESET_COLLECTION_ORDER) {
    const ids = resetRecordIds[colName] ?? [];
    for (let index = 0; index < ids.length; index += 2) {
      const chunk = ids.slice(index, index + 2);
      const batch = writeBatch(db);
      chunk.forEach((id) => batch.delete(doc(db, colName, id)));
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, colName);
      }
    }
  }

  await seedCapeVerdeTestData(ownerId);
}

export function subscribeClients(
  ownerId: string,
  onData: (clients: ClientRecord[]) => void,
  onError: ListenerErrorHandler
): Unsubscribe {
  const path = 'clients';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: ClientRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          code: String(data.code ?? ''),
          name: String(data.name ?? ''),
          nif: String(data.nif ?? ''),
          contact: String(data.contact ?? ''),
          address: String(data.address ?? ''),
          zone: String(data.zone ?? ''),
          route: String(data.route ?? ''),
          notes: String(data.notes ?? ''),
          status: data.status === 'inativo' ? 'inativo' : 'ativo',
          isTestData: Boolean(data.isTestData),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      rows.sort((a, b) => a.code.localeCompare(b.code, 'pt'));
      onData(rows);
    },
    (error) => {
      notifyListenerError(error, path, onError);
    }
  );
}

export function subscribeProducts(
  ownerId: string,
  onData: (products: ProductRecord[]) => void,
  onError: ListenerErrorHandler
): Unsubscribe {
  const path = 'products';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: ProductRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          internalCode: String(data.internalCode ?? ''),
          primaveraRef: String(data.primaveraRef ?? ''),
          name: String(data.name ?? ''),
          category: data.category,
          unit: data.unit,
          unitPrice: Number(data.unitPrice ?? 0),
          status: data.status === 'inativo' ? 'inativo' : 'ativo',
          isTestData: Boolean(data.isTestData),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      rows.sort((a, b) => a.internalCode.localeCompare(b.internalCode, 'pt'));
      onData(rows);
    },
    (error) => {
      notifyListenerError(error, path, onError);
    }
  );
}

export function subscribeOrders(
  ownerId: string,
  onData: (orders: OrderRecord[]) => void,
  onError: ListenerErrorHandler
): Unsubscribe {
  const path = 'orders';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: OrderRecord[] = snapshot.docs
        .filter((d) => isWorkflowComplete(d.data()))
        .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          code: String(data.code ?? ''),
          clientId: String(data.clientId ?? ''),
          clientCode: String(data.clientCode ?? ''),
          clientName: String(data.clientName ?? ''),
          clientZone: String(data.clientZone ?? ''),
          route: String(data.route ?? ''),
          orderDate: String(data.orderDate ?? ''),
          shift: data.shift === 'tarde' ? 'tarde' : 'manha',
          notes: String(data.notes ?? ''),
          totalAmount: Number(data.totalAmount ?? 0),
          itemCount: Number(data.itemCount ?? 0),
          status: data.status as OrderStatus,
          hasDivergence: Boolean(data.hasDivergence),
          divergenceNote: String(data.divergenceNote ?? ''),
          isTestData: Boolean(data.isTestData),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      rows.sort((a, b) => {
        const dateCmp = b.orderDate.localeCompare(a.orderDate);
        return dateCmp !== 0 ? dateCmp : b.code.localeCompare(a.code, 'pt');
      });
      onData(rows);
    },
    (error) => {
      notifyListenerError(error, path, onError);
    }
  );
}

export function subscribeOrderItems(
  ownerId: string,
  onData: (items: OrderItemRecord[]) => void,
  onError: ListenerErrorHandler
): Unsubscribe {
  const path = 'order_items';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: OrderItemRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const orderedQty = Number(data.orderedQty ?? 0);
        const unitPrice = Number(data.unitPrice ?? 0);
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          orderId: String(data.orderId ?? ''),
          productId: String(data.productId ?? ''),
          internalCode: String(data.internalCode ?? ''),
          primaveraRef: String(data.primaveraRef ?? ''),
          productName: String(data.productName ?? ''),
          category: data.category,
          unit: data.unit,
          unitPrice,
          subtotal:
            typeof data.subtotal === 'number'
              ? data.subtotal
              : Math.round(orderedQty * unitPrice * 100) / 100,
          orderedQty,
          producedQty: Number(data.producedQty ?? 0),
          dispatchedQty: Number(data.dispatchedQty ?? 0),
          deliveredQty: Number(data.deliveredQty ?? 0),
          isTestData: Boolean(data.isTestData),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      onData(rows);
    },
    (error) => {
      notifyListenerError(error, path, onError);
    }
  );
}

export async function createClient(
  ownerId: string,
  rawInput: ClientFormInput
): Promise<string> {
  const id = generateSafeDocId('cli');
  const path = `clients/${id}`;
  const clean = sanitizeClientInput(rawInput);
  try {
    await setDoc(doc(db, 'clients', id), {
      ownerId,
      ...clean,
      isTestData: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateClient(
  clientId: string,
  rawInput: ClientFormInput
): Promise<void> {
  const path = `clients/${clientId}`;
  const clean = sanitizeClientInput(rawInput);
  try {
    await updateDoc(doc(db, 'clients', clientId), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleClientStatus(
  clientId: string,
  nextStatus: EntityStatus
): Promise<void> {
  const path = `clients/${clientId}`;
  try {
    await updateDoc(doc(db, 'clients', clientId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createProduct(
  ownerId: string,
  rawInput: ProductFormInput
): Promise<string> {
  const id = generateSafeDocId('prd');
  const path = `products/${id}`;
  const clean = sanitizeProductInput(rawInput);
  try {
    await setDoc(doc(db, 'products', id), {
      ownerId,
      ...clean,
      isTestData: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProduct(
  productId: string,
  rawInput: ProductFormInput
): Promise<void> {
  const path = `products/${productId}`;
  const clean = sanitizeProductInput(rawInput);
  try {
    await updateDoc(doc(db, 'products', productId), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleProductStatus(
  productId: string,
  nextStatus: EntityStatus
): Promise<void> {
  const path = `products/${productId}`;
  try {
    await updateDoc(doc(db, 'products', productId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createOrderWithItems(
  ownerId: string,
  rawInput: OrderFormInput,
  client: ClientRecord,
  targetStatus: 'rascunho' | 'confirmada'
): Promise<string> {
  const clean = sanitizeOrderInput(rawInput);
  const orderId = await createWorkflowDocumentId('ord', ownerId, clean.code);
  const fingerprint = await createWorkflowFingerprint({
    input: clean,
    clientId: client.id,
    targetStatus,
  });

  const totalAmount =
    Math.round(
      clean.items.reduce(
        (sum, item) => sum + item.orderedQty * item.unitPrice,
        0
      ) * 100
    ) / 100;

  const parentData = {
      ownerId,
      code: clean.code,
      clientId: client.id,
      clientCode: client.code.slice(0, 32),
      clientName: client.name.slice(0, 120),
      clientZone: client.zone.slice(0, 60),
      route: client.route.slice(0, 60),
      orderDate: clean.orderDate,
      shift: clean.shift,
      notes: clean.notes,
      totalAmount,
      itemCount: clean.items.length,
      status: targetStatus,
      hasDivergence: false,
      divergenceNote: '',
      isTestData: false,
      isComplete: false,
      creationFingerprint: fingerprint,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
  };
  const children = clean.items.map((item, index) => {
    const subtotal = Math.round(item.orderedQty * item.unitPrice * 100) / 100;
    return {
      id: createWorkflowChildId('oi', orderId, index),
      data: {
          ownerId,
          orderId,
          productId: item.productId,
          internalCode: item.internalCode.slice(0, 32),
          primaveraRef: item.primaveraRef.slice(0, 40),
          productName: item.productName.slice(0, 120),
          category: item.category,
          unit: item.unit,
          unitPrice: item.unitPrice,
          subtotal,
          orderedQty: item.orderedQty,
          producedQty: 0,
          dispatchedQty: 0,
          deliveredQty: 0,
          isTestData: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
      },
    };
  });

  await createParentWithChildrenResumable({
    ownerId,
    parentCollection: 'orders',
    parentId: orderId,
    parentField: 'orderId',
    parentData,
    childCollection: 'order_items',
    children,
    fingerprint,
  });

  return orderId;
}

export async function updateDraftOrderWithItems(
  ownerId: string,
  orderId: string,
  currentStatus: OrderStatus,
  rawInput: OrderFormInput,
  client: ClientRecord,
  existingItems: OrderItemRecord[],
  targetStatus: 'rascunho' | 'confirmada'
): Promise<void> {
  const clean = sanitizeOrderInput(rawInput);
  const fingerprintInput = {
    ...clean,
    items: clean.items.map((item) => {
      const normalized = {...item};
      delete normalized.existingItemId;
      return normalized;
    }),
  };
  const fingerprint = await createWorkflowFingerprint({
    input: fingerprintInput,
    clientId: client.id,
    targetStatus,
  });
  const totalAmount =
    Math.round(
      clean.items.reduce(
        (sum, item) => sum + item.orderedQty * item.unitPrice,
        0
      ) * 100
    ) / 100;

  const orderRef = doc(db, 'orders', orderId);
  let orderData: Record<string, unknown>;
  try {
    const snapshot = await getDoc(orderRef);
    if (!snapshot.exists()) {
      throw new Error('A encomenda deixou de existir.');
    }
    orderData = snapshot.data();
  } catch (error) {
    if (error instanceof Error && error.message === 'A encomenda deixou de existir.') {
      throw error;
    }
    handleResumableWorkflowError(error, `orders/${orderId}`);
  }
  if (orderData.ownerId !== ownerId) {
    throw new Error('A encomenda não pertence a este utilizador.');
  }
  const pendingEditFingerprint = String(orderData.pendingEditFingerprint ?? '');
  if (
    !pendingEditFingerprint &&
    orderData.lastEditFingerprint === fingerprint
  ) {
    return;
  }

  const formExistingIds = new Set(existingItems.map((item) => item.id));
  const keptExistingIds = new Set(
    clean.items
      .map((item) => item.existingItemId)
      .filter((id): id is string => Boolean(id))
  );
  for (const id of keptExistingIds) {
    if (!formExistingIds.has(id)) {
      throw new Error('Um dos artigos da encomenda deixou de existir. Atualize e tente novamente.');
    }
  }

  let currentItemIds: Set<string>;
  try {
    const snapshot = await getDocs(
      query(collection(db, 'order_items'), where('ownerId', '==', ownerId))
    );
    currentItemIds = new Set(snapshot.docs
      .filter((item) => item.data().orderId === orderId)
      .map((item) => item.id));
  } catch (error) {
    handleResumableWorkflowError(error, 'order_items');
  }
  for (const id of keptExistingIds) {
    if (!currentItemIds.has(id)) {
      throw new Error('Um dos artigos da encomenda deixou de existir. Atualize e tente novamente.');
    }
  }

  if (pendingEditFingerprint) {
    if (pendingEditFingerprint !== fingerprint) {
      throw new Error(
        'Existe uma edição pendente diferente. Reutilize os mesmos dados da edição anterior.'
      );
    }
  } else {
    if (
      !isOrderEditable(currentStatus) ||
      !isOrderEditable(orderData.status as OrderStatus)
    ) {
      throw new Error(
        'Esta encomenda já foi confirmada ou avançou de fase e não pode ser editada livremente.'
      );
    }
    try {
      await updateDoc(orderRef, {
        pendingEditFingerprint: fingerprint,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleResumableWorkflowError(error, `orders/${orderId}`);
    }
  }

  const newChildIds = new Set(
    clean.items.flatMap((item, index) =>
      item.existingItemId
        ? []
        : [
            createWorkflowChildId(
              'oi',
              `${orderId}_${fingerprint.slice(0, 12)}`,
              index
            ),
          ]
    )
  );
  const itemsToDelete = Array.from(currentItemIds).filter(
    (id) => !keptExistingIds.has(id) && !newChildIds.has(id)
  );
  for (let index = 0; index < itemsToDelete.length; index += 2) {
    const batch = writeBatch(db);
    for (const item of itemsToDelete.slice(index, index + 2)) {
      batch.delete(doc(db, 'order_items', item));
    }
    try {
      await batch.commit();
    } catch (error) {
      handleResumableWorkflowError(error, 'order_items');
    }
  }

  const itemsToUpdate = clean.items.filter(
    (item) => Boolean(item.existingItemId)
  );
  for (let index = 0; index < itemsToUpdate.length; index += 2) {
    const batch = writeBatch(db);
    for (const item of itemsToUpdate.slice(index, index + 2)) {
      const itemId = item.existingItemId;
      if (!itemId) continue;
      const subtotal = Math.round(item.orderedQty * item.unitPrice * 100) / 100;
      batch.update(doc(db, 'order_items', itemId), {
        internalCode: item.internalCode.slice(0, 32),
        primaveraRef: item.primaveraRef.slice(0, 40),
        productName: item.productName.slice(0, 120),
        category: item.category,
        unit: item.unit,
        unitPrice: item.unitPrice,
        subtotal,
        orderedQty: item.orderedQty,
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (error) {
      handleResumableWorkflowError(error, 'order_items');
    }
  }

  const newChildren = clean.items.flatMap((item, index) => {
    if (item.existingItemId) return [];
    const itemId = createWorkflowChildId(
      'oi',
      `${orderId}_${fingerprint.slice(0, 12)}`,
      index
    );
    if (currentItemIds.has(itemId)) return [];
    const subtotal = Math.round(item.orderedQty * item.unitPrice * 100) / 100;
    return [{
      id: itemId,
      data: {
          ownerId,
          orderId,
          productId: item.productId,
          internalCode: item.internalCode.slice(0, 32),
          primaveraRef: item.primaveraRef.slice(0, 40),
          productName: item.productName.slice(0, 120),
          category: item.category,
          unit: item.unit,
          unitPrice: item.unitPrice,
          subtotal,
          orderedQty: item.orderedQty,
          producedQty: 0,
          dispatchedQty: 0,
          deliveredQty: 0,
          isTestData: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
      },
    }];
  });
  for (let index = 0; index < newChildren.length; index += 2) {
    const batch = writeBatch(db);
    for (const child of newChildren.slice(index, index + 2)) {
      batch.set(doc(db, 'order_items', child.id), child.data);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleResumableWorkflowError(error, 'order_items');
    }
  }

  try {
    await updateDoc(orderRef, {
      clientId: client.id,
      clientCode: client.code.slice(0, 32),
      clientName: client.name.slice(0, 120),
      clientZone: client.zone.slice(0, 60),
      route: client.route.slice(0, 60),
      orderDate: clean.orderDate,
      shift: clean.shift,
      notes: clean.notes,
      totalAmount,
      itemCount: clean.items.length,
      status: targetStatus,
      pendingEditFingerprint: '',
      lastEditFingerprint: fingerprint,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleResumableWorkflowError(error, `orders/${orderId}`);
  }
}

export async function transitionOrderStatus(
  orderId: string,
  fromStatus: OrderStatus,
  toStatus: OrderStatus,
  divergenceNote = ''
): Promise<void> {
  const allowed = ORDER_STATUS_TRANSITIONS[fromStatus] ?? [];
  if (!allowed.includes(toStatus)) {
    throw new Error(
      `Transição inválida de estado: não é possível passar de "${fromStatus}" para "${toStatus}".`
    );
  }

  const trimmedNote = divergenceNote
    .trim()
    .slice(0, BLUEPRINT_CONSTRAINTS.order.divergenceNoteMax);
  if (toStatus === 'entregue_com_divergencia' && trimmedNote.length < 3) {
    throw new Error(
      'Indique uma nota de divergência (mínimo 3 caracteres) para concluir com divergência.'
    );
  }

  const orderPath = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status: toStatus,
      hasDivergence: toStatus === 'entregue_com_divergencia',
      divergenceNote:
        toStatus === 'entregue_com_divergencia'
          ? trimmedNote
          : toStatus === 'cancelada' && trimmedNote
            ? trimmedNote
            : '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, orderPath);
  }
}

export function subscribeProductionSheets(
  ownerId: string,
  onData: (sheets: ProductionSheetRecord[]) => void,
  onError: ListenerErrorHandler
): Unsubscribe {
  const path = 'production_sheets';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: ProductionSheetRecord[] = snapshot.docs
        .filter((d) => isWorkflowComplete(d.data()))
        .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          code: String(data.code ?? ''),
          productionDate: String(data.productionDate ?? ''),
          shift: data.shift === 'tarde' ? 'tarde' : 'manha',
          routeScope: String(data.routeScope ?? 'Todas as rotas'),
          responsibleName: String(data.responsibleName ?? ''),
          sourceOrderIds: Array.isArray(data.sourceOrderIds)
            ? data.sourceOrderIds.map(String)
            : [],
          sourceOrderCodes: Array.isArray(data.sourceOrderCodes)
            ? data.sourceOrderCodes.map(String)
            : [],
          sourceOrderCount: Number(data.sourceOrderCount ?? 0),
          itemCount: Number(data.itemCount ?? 0),
          recordedCount: Number(data.recordedCount ?? 0),
          totalOrderedQty: Number(data.totalOrderedQty ?? 0),
          totalPlannedQty: Number(data.totalPlannedQty ?? 0),
          totalProducedQty: Number(data.totalProducedQty ?? 0),
          status: (data.status as ProductionStatus) ?? 'por_iniciar',
          hasDivergence: Boolean(data.hasDivergence),
          notes: String(data.notes ?? ''),
          lastUpdatedBy: String(data.lastUpdatedBy ?? ''),
          isTestData: Boolean(data.isTestData),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      rows.sort((a, b) => {
        const dateCmp = b.productionDate.localeCompare(a.productionDate);
        return dateCmp !== 0 ? dateCmp : b.code.localeCompare(a.code, 'pt');
      });
      onData(rows);
    },
    (error) => {
      notifyListenerError(error, path, onError);
    }
  );
}

export function subscribeProductionItems(
  ownerId: string,
  onData: (items: ProductionItemRecord[]) => void,
  onError: ListenerErrorHandler
): Unsubscribe {
  const path = 'production_items';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: ProductionItemRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          sheetId: String(data.sheetId ?? ''),
          productId: String(data.productId ?? ''),
          internalCode: String(data.internalCode ?? ''),
          primaveraRef: String(data.primaveraRef ?? ''),
          productName: String(data.productName ?? ''),
          category: data.category,
          unit: data.unit,
          orderCount: Number(data.orderCount ?? 1),
          sourceOrderIds: Array.isArray(data.sourceOrderIds)
            ? data.sourceOrderIds.map(String)
            : [],
          orderedQty: Number(data.orderedQty ?? 0),
          plannedQty: Number(data.plannedQty ?? 0),
          producedQty: Number(data.producedQty ?? 0),
          differenceQty: Number(data.differenceQty ?? 0),
          isRecorded: Boolean(data.isRecorded),
          recordedBy: String(data.recordedBy ?? ''),
          recordedAt: String(data.recordedAt ?? ''),
          itemNotes: String(data.itemNotes ?? ''),
          isTestData: Boolean(data.isTestData),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      rows.sort((a, b) => {
        const catCmp = a.category.localeCompare(b.category, 'pt');
        return catCmp !== 0
          ? catCmp
          : a.internalCode.localeCompare(b.internalCode, 'pt');
      });
      onData(rows);
    },
    (error) => {
      notifyListenerError(error, path, onError);
    }
  );
}

export async function createProductionSheetWithItems(
  ownerId: string,
  rawInput: ProductionSheetFormInput,
  consolidatedItems: ConsolidatedProductPreview[],
  operatorName: string
): Promise<string> {
  if (consolidatedItems.length === 0) {
    throw new Error(
      'Não existem artigos consolidados para gerar a folha de produção.'
    );
  }

  const clean = sanitizeProductionSheetInput(rawInput);
  const sheetId = await createWorkflowDocumentId('ps', ownerId, clean.code);

  const sourceOrderIdsSet = new Set<string>();
  const sourceOrderCodesSet = new Set<string>();
  for (const item of consolidatedItems) {
    item.sourceOrderIds.forEach((id) => sourceOrderIdsSet.add(id));
    item.sourceOrderCodes.forEach((code) => sourceOrderCodesSet.add(code));
  }

  const maxOrders = BLUEPRINT_CONSTRAINTS.production.maxSourceOrders;
  const sourceOrderIds = Array.from(sourceOrderIdsSet).slice(0, maxOrders);
  const sourceOrderCodes = Array.from(sourceOrderCodesSet)
    .sort((a, b) => a.localeCompare(b, 'pt'))
    .slice(0, maxOrders);

  if (sourceOrderIds.length === 0 || sourceOrderCodes.length === 0) {
    throw new Error('Nenhuma encomenda de origem válida encontrada.');
  }

  const normalizedItems = consolidatedItems.map((item) => {
    const plannedQty = normalizeProductionQty(item.plannedQty, item.unit);
    const err = validateProductionQuantity(
      plannedQty,
      item.unit,
      `Quantidade prevista (${item.productName})`
    );
    if (err) throw new Error(err);
    return {
      ...item,
      plannedQty,
    };
  });

  const totalOrderedQty =
    Math.round(
      normalizedItems.reduce((sum, item) => sum + item.orderedQty, 0) * 100
    ) / 100;
  const totalPlannedQty =
    Math.round(
      normalizedItems.reduce((sum, item) => sum + item.plannedQty, 0) * 100
    ) / 100;

  const fingerprint = await createWorkflowFingerprint({
    input: clean,
    items: normalizedItems,
    operatorName,
  });
  const parentData = {
      ownerId,
      code: clean.code,
      productionDate: clean.productionDate,
      shift: clean.shift,
      routeScope: clean.routeScope,
      responsibleName: clean.responsibleName,
      sourceOrderIds,
      sourceOrderCodes,
      sourceOrderCount: sourceOrderIds.length,
      itemCount: normalizedItems.length,
      recordedCount: 0,
      totalOrderedQty,
      totalPlannedQty,
      totalProducedQty: 0,
      status: 'por_iniciar',
      hasDivergence: false,
      notes: clean.notes,
      lastUpdatedBy: operatorName.trim().slice(0, 120),
      isTestData: false,
      isComplete: false,
      creationFingerprint: fingerprint,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
  };
  const children = normalizedItems.map((item, index) => ({
    id: createWorkflowChildId('pi', sheetId, index),
    data: {
          ownerId,
          sheetId,
          productId: item.productId,
          internalCode: item.internalCode.slice(0, 32),
          primaveraRef: item.primaveraRef.slice(0, 40),
          productName: item.productName.slice(0, 120),
          category: item.category,
          unit: item.unit,
          orderCount: item.orderCount,
          sourceOrderIds: item.sourceOrderIds.slice(0, maxOrders),
          orderedQty: item.orderedQty,
          plannedQty: item.plannedQty,
          producedQty: 0,
          differenceQty: 0,
          isRecorded: false,
          recordedBy: '',
          recordedAt: '',
          itemNotes: '',
          isTestData: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
    },
  }));

  await createParentWithChildrenResumable({
    ownerId,
    parentCollection: 'production_sheets',
    parentId: sheetId,
    parentField: 'sheetId',
    parentData,
    childCollection: 'production_items',
    children,
    fingerprint,
  });

  return sheetId;
}

export async function saveProductionCountsBatch(
  sheet: ProductionSheetRecord,
  allSheetItems: ProductionItemRecord[],
  itemUpdates: ProductionItemCountInput[],
  sheetMeta: {responsibleName: string; notes: string},
  operatorName: string,
  finalize: boolean
): Promise<ProductionStatus> {
  if (isProductionSheetTerminal(sheet.status)) {
    throw new Error(
      'Esta folha de produção já foi concluída e não pode ser alterada.'
    );
  }

  const cleanResponsible = sheetMeta.responsibleName
    .trim()
    .slice(0, BLUEPRINT_CONSTRAINTS.production.responsibleMax);
  if (cleanResponsible.length < BLUEPRINT_CONSTRAINTS.production.responsibleMin) {
    throw new Error('Indique o nome do responsável pela produção.');
  }
  const cleanNotes = sheetMeta.notes
    .trim()
    .slice(0, BLUEPRINT_CONSTRAINTS.production.notesMax);
  const cleanOperator =
    operatorName.trim().slice(0, 120) || cleanResponsible;
  const nowIso = new Date().toISOString();

  const updateMap = new Map(itemUpdates.map((u) => [u.itemId, u]));

  const mergedItems = allSheetItems.map((existing) => {
    const patch = updateMap.get(existing.id);
    if (!patch) {
      return {
        existing,
        plannedQty: existing.plannedQty,
        producedQty: existing.producedQty,
        differenceQty: existing.differenceQty,
        isRecorded: existing.isRecorded,
        recordedBy: existing.recordedBy,
        recordedAt: existing.recordedAt,
        itemNotes: existing.itemNotes,
        changed: false,
      };
    }

    const plannedQty = normalizeProductionQty(patch.plannedQty, existing.unit);
    const plannedErr = validateProductionQuantity(
      plannedQty,
      existing.unit,
      `Quantidade prevista (${existing.productName})`
    );
    if (plannedErr) throw new Error(plannedErr);

    const producedQty = normalizeProductionQty(patch.producedQty, existing.unit);
    const producedErr = validateProductionQuantity(
      producedQty,
      existing.unit,
      `Quantidade produzida (${existing.productName})`
    );
    if (producedErr) throw new Error(producedErr);

    const isRecorded = Boolean(patch.isRecorded);
    const differenceQty = isRecorded
      ? computeProductionDifference(plannedQty, producedQty)
      : 0;
    const itemNotes = patch.itemNotes
      .trim()
      .slice(0, BLUEPRINT_CONSTRAINTS.production.itemNotesMax);

    const changed =
      plannedQty !== existing.plannedQty ||
      producedQty !== existing.producedQty ||
      isRecorded !== existing.isRecorded ||
      differenceQty !== existing.differenceQty ||
      itemNotes !== existing.itemNotes;

    return {
      existing,
      plannedQty,
      producedQty,
      differenceQty,
      isRecorded,
      recordedBy: isRecorded
        ? changed || !existing.recordedBy
          ? cleanOperator
          : existing.recordedBy
        : '',
      recordedAt: isRecorded
        ? changed || !existing.recordedAt
          ? nowIso
          : existing.recordedAt
        : '',
      itemNotes,
      changed,
    };
  });

  if (finalize && mergedItems.some((m) => !m.isRecorded)) {
    throw new Error(
      'Registe a produção efetiva de todos os artigos antes de concluir a folha.'
    );
  }

  // Step 1: Update changed production_items in chunks of 2 while sheet is non-terminal
  const itemsToWrite = mergedItems.filter((m) => m.changed);
  try {
    for (let i = 0; i < itemsToWrite.length; i += 2) {
      const chunk = itemsToWrite.slice(i, i + 2);
      const batch = writeBatch(db);
      for (const m of chunk) {
        batch.update(doc(db, 'production_items', m.existing.id), {
          plannedQty: m.plannedQty,
          producedQty: m.producedQty,
          differenceQty: m.differenceQty,
          isRecorded: m.isRecorded,
          recordedBy: m.recordedBy,
          recordedAt: m.recordedAt,
          itemNotes: m.itemNotes,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'production_items');
  }

  // Step 2: Recompute sheet summary & update production_sheets/{sheetId}
  const recordedCount = mergedItems.filter((m) => m.isRecorded).length;
  const totalPlannedQty =
    Math.round(
      mergedItems.reduce((sum, m) => sum + m.plannedQty, 0) * 100
    ) / 100;
  const totalProducedQty =
    Math.round(
      mergedItems.reduce(
        (sum, m) => sum + (m.isRecorded ? m.producedQty : 0),
        0
      ) * 100
    ) / 100;

  const hasDivergence = mergedItems.some(
    (m) => m.isRecorded && m.differenceQty !== 0
  );

  const nextStatus: ProductionStatus = finalize
    ? deriveProductionSheetStatus(
        mergedItems.map((m) => ({
          plannedQty: m.plannedQty,
          producedQty: m.producedQty,
          isRecorded: m.isRecorded,
        }))
      )
    : recordedCount > 0
      ? 'em_producao'
      : 'por_iniciar';

  const sheetPath = `production_sheets/${sheet.id}`;
  try {
    await updateDoc(doc(db, 'production_sheets', sheet.id), {
      responsibleName: cleanResponsible,
      recordedCount,
      totalPlannedQty,
      totalProducedQty,
      status: nextStatus,
      hasDivergence,
      notes: cleanNotes,
      lastUpdatedBy: cleanOperator,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, sheetPath);
  }

  return nextStatus;
}

export async function deleteOpenProductionSheet(
  sheetId: string,
  currentStatus: ProductionStatus,
  sheetItems: ProductionItemRecord[]
): Promise<void> {
  if (isProductionSheetTerminal(currentStatus)) {
    throw new Error(
      'Folhas de produção concluídas não podem ser eliminadas.'
    );
  }

  // Delete production_items in chunks of 2 before deleting parent sheet
  try {
    for (let i = 0; i < sheetItems.length; i += 2) {
      const chunk = sheetItems.slice(i, i + 2);
      const batch = writeBatch(db);
      for (const it of chunk) {
        batch.delete(doc(db, 'production_items', it.id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'production_items');
  }

  try {
    await deleteDoc(doc(db, 'production_sheets', sheetId));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `production_sheets/${sheetId}`
    );
  }
}

export function subscribeDeliveryNotes(
  ownerId: string,
  onData: (notes: DeliveryNoteRecord[]) => void,
  onError: ListenerErrorHandler
): Unsubscribe {
  const path = 'delivery_notes';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: DeliveryNoteRecord[] = snapshot.docs
        .filter((d) => isWorkflowComplete(d.data()))
        .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          code: String(data.code ?? ''),
          orderId: String(data.orderId ?? ''),
          orderCode: String(data.orderCode ?? ''),
          productionSheetId: String(data.productionSheetId ?? ''),
          productionSheetCode: String(data.productionSheetCode ?? ''),
          clientId: String(data.clientId ?? ''),
          clientCode: String(data.clientCode ?? ''),
          clientName: String(data.clientName ?? ''),
          clientNif: String(data.clientNif ?? ''),
          clientAddress: String(data.clientAddress ?? ''),
          clientZone: String(data.clientZone ?? ''),
          route: String(data.route ?? ''),
          orderDate: String(data.orderDate ?? ''),
          shift: data.shift === 'tarde' ? 'tarde' : 'manha',
          issuedAtIso: String(data.issuedAtIso ?? ''),
          preparedBy: String(data.preparedBy ?? ''),
          issuedBy: String(data.issuedBy ?? ''),
          status: (data.status as DeliveryNoteStatus) ?? 'emitida',
          dispatchKind: data.dispatchKind === 'total' ? 'total' : 'parcial',
          hasDivergence: Boolean(data.hasDivergence),
          overLimitAuthorized: Boolean(data.overLimitAuthorized),
          overLimitJustification: String(data.overLimitJustification ?? ''),
          divergenceSummary: String(data.divergenceSummary ?? ''),
          itemCount: Number(data.itemCount ?? 0),
          totalOrderedQty: Number(data.totalOrderedQty ?? 0),
          totalProducedQty: Number(data.totalProducedQty ?? 0),
          totalDispatchedQty: Number(data.totalDispatchedQty ?? 0),
          notes: String(data.notes ?? ''),
          rectifiesNoteId: String(data.rectifiesNoteId ?? ''),
          rectifiesNoteCode: String(data.rectifiesNoteCode ?? ''),
          cancelledBy: String(data.cancelledBy ?? ''),
          cancelledAtIso: String(data.cancelledAtIso ?? ''),
          cancellationReason: String(data.cancellationReason ?? ''),
          auditTrail: Array.isArray(data.auditTrail)
            ? data.auditTrail.map(String)
            : [],
          isTestData: Boolean(data.isTestData),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      rows.sort((a, b) => {
        const timeCmp = b.issuedAtIso.localeCompare(a.issuedAtIso);
        return timeCmp !== 0 ? timeCmp : b.code.localeCompare(a.code, 'pt');
      });
      onData(rows);
    },
    (error) => {
      notifyListenerError(error, path, onError);
    }
  );
}

export function subscribeDeliveryNoteItems(
  ownerId: string,
  onData: (items: DeliveryNoteItemRecord[]) => void,
  onError: ListenerErrorHandler
): Unsubscribe {
  const path = 'delivery_note_items';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: DeliveryNoteItemRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          noteId: String(data.noteId ?? ''),
          orderId: String(data.orderId ?? ''),
          orderItemId: String(data.orderItemId ?? ''),
          productId: String(data.productId ?? ''),
          internalCode: String(data.internalCode ?? ''),
          primaveraRef: String(data.primaveraRef ?? ''),
          productName: String(data.productName ?? ''),
          category: data.category,
          unit: data.unit,
          orderedQty: Number(data.orderedQty ?? 0),
          producedQty: Number(data.producedQty ?? 0),
          previouslyDispatchedQty: Number(data.previouslyDispatchedQty ?? 0),
          availableQty: Number(data.availableQty ?? 0),
          dispatchedQty: Number(data.dispatchedQty ?? 0),
          differenceFromOrdered: Number(data.differenceFromOrdered ?? 0),
          differenceFromProduced: Number(data.differenceFromProduced ?? 0),
          overLimitAuthorized: Boolean(data.overLimitAuthorized),
          itemNotes: String(data.itemNotes ?? ''),
          isTestData: Boolean(data.isTestData),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      rows.sort((a, b) => a.internalCode.localeCompare(b.internalCode, 'pt'));
      onData(rows);
    },
    (error) => {
      notifyListenerError(error, path, onError);
    }
  );
}

export async function createDeliveryNoteWithItems(
  ownerId: string,
  rawInput: DeliveryNoteCreateInput,
  order: OrderRecord,
  client: ClientRecord | null,
  allOrderLines: OrderDispatchLineAvailability[],
  existingNotes: DeliveryNoteRecord[],
  existingNoteItems: DeliveryNoteItemRecord[],
  allowDuplicateOperation = false
): Promise<string> {
  const clean = sanitizeDeliveryNoteInput(rawInput);
  const noteId = await createWorkflowDocumentId('gr', ownerId, clean.code);
  const validationErrors = validateDeliveryNoteCreate(
    clean,
    existingNotes
      .filter((note) => note.id !== noteId)
      .map((n) => ({id: n.id, code: n.code}))
  );
  const firstError = Object.values(validationErrors).find(Boolean);
  if (firstError) {
    throw new Error(firstError);
  }

  if (
    order.status === 'rascunho' ||
    order.status === 'pendente' ||
    order.status === 'cancelada'
  ) {
    throw new Error(
      'Só é possível emitir guias para encomendas confirmadas ou prontas para expedição.'
    );
  }

  const activeLines = clean.lines.filter((l) => l.dispatchedQty > 0);
  if (activeLines.length === 0) {
    throw new Error('Selecione pelo menos um artigo com quantidade superior a 0.');
  }

  // Prevent accidental duplicate guide for the exact same order & quantities
  if (!allowDuplicateOperation) {
    const signature = activeLines
      .map((l) => `${l.productId}:${l.dispatchedQty}`)
      .sort()
      .join('|');
    const duplicateActiveNote = existingNotes.find((n) => {
      if (
        n.id === noteId ||
        n.orderId !== order.id ||
        n.status !== 'emitida'
      ) {
        return false;
      }
      const nItems = existingNoteItems
        .filter((it) => it.noteId === n.id)
        .map((it) => `${it.productId}:${it.dispatchedQty}`)
        .sort()
        .join('|');
      return nItems === signature;
    });
    if (duplicateActiveNote) {
      throw new Error(
        `Já existe a guia ativa ${duplicateActiveNote.code} com exatamente as mesmas quantidades para esta encomenda. Confirme se pretende emitir uma nova remessa adicional.`
      );
    }
  }

  const dispatchKind = determineDispatchKind(allOrderLines, activeLines);
  const {hasDivergence, divergenceSummary} = evaluateNoteDivergence(
    activeLines,
    clean.overLimitAuthorized
  );

  const totalOrderedQty =
    Math.round(activeLines.reduce((s, l) => s + l.orderedQty, 0) * 100) / 100;
  const totalProducedQty =
    Math.round(activeLines.reduce((s, l) => s + l.producedQty, 0) * 100) / 100;
  const totalDispatchedQty =
    Math.round(activeLines.reduce((s, l) => s + l.dispatchedQty, 0) * 100) / 100;

  const issuedAtIso = new Date().toISOString();
  const rectInfo = clean.rectifiesNoteCode
    ? ` (retifica ${clean.rectifiesNoteCode})`
    : '';
  const auditEntry = `${issuedAtIso} · Emitida por ${clean.issuedBy}${rectInfo} · Preparada por ${clean.preparedBy} · Tipo: ${dispatchKind}`;
  const fingerprint = await createWorkflowFingerprint({
    input: clean,
    orderId: order.id,
    clientId: client?.id ?? '',
    activeLines,
  });
  const parentData = {
      ownerId,
      code: clean.code,
      orderId: order.id,
      orderCode: order.code.slice(0, 32),
      productionSheetId: clean.productionSheetId,
      productionSheetCode: clean.productionSheetCode,
      clientId: order.clientId,
      clientCode: (client?.code ?? order.clientCode ?? '').slice(0, 32),
      clientName: (client?.name ?? order.clientName).slice(0, 120),
      clientNif: (client?.nif ?? '').slice(0, 20),
      clientAddress: (client?.address ?? '').slice(0, 200),
      clientZone: (client?.zone ?? order.clientZone ?? '').slice(0, 60),
      route: (client?.route ?? order.route).slice(0, 60),
      orderDate: order.orderDate,
      shift: order.shift,
      issuedAtIso,
      preparedBy: clean.preparedBy,
      issuedBy: clean.issuedBy,
      status: 'emitida',
      dispatchKind,
      hasDivergence,
      overLimitAuthorized: clean.overLimitAuthorized,
      overLimitJustification: clean.overLimitAuthorized
        ? clean.overLimitJustification
        : '',
      divergenceSummary,
      itemCount: activeLines.length,
      totalOrderedQty,
      totalProducedQty,
      totalDispatchedQty,
      notes: clean.notes,
      rectifiesNoteId: clean.rectifiesNoteId,
      rectifiesNoteCode: clean.rectifiesNoteCode,
      cancelledBy: '',
      cancelledAtIso: '',
      cancellationReason: '',
      auditTrail: [auditEntry],
      isTestData: false,
      isComplete: false,
      creationFingerprint: fingerprint,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
  };
  const children = activeLines.map((line, index) => {
    const cumulative =
      Math.round((line.previouslyDispatchedQty + line.dispatchedQty) * 100) /
      100;
    const differenceFromOrdered =
      Math.round((cumulative - line.orderedQty) * 100) / 100;
    const differenceFromProduced =
      Math.round((cumulative - line.producedQty) * 100) / 100;
    return {
      id: createWorkflowChildId('gri', noteId, index),
      data: {
          ownerId,
          noteId,
          orderId: order.id,
          orderItemId: line.orderItemId.slice(0, 128),
          productId: line.productId,
          internalCode: line.internalCode.slice(0, 32),
          primaveraRef: line.primaveraRef.slice(0, 40),
          productName: line.productName.slice(0, 120),
          category: line.category,
          unit: line.unit,
          orderedQty: line.orderedQty,
          producedQty: line.producedQty,
          previouslyDispatchedQty: line.previouslyDispatchedQty,
          availableQty: line.availableQty,
          dispatchedQty: line.dispatchedQty,
          differenceFromOrdered,
          differenceFromProduced,
          overLimitAuthorized:
            line.overLimitAuthorized || line.dispatchedQty > line.availableQty,
          itemNotes: line.itemNotes,
          isTestData: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
      },
    };
  });

  await createParentWithChildrenResumable({
    ownerId,
    parentCollection: 'delivery_notes',
    parentId: noteId,
    parentField: 'noteId',
    parentData,
    childCollection: 'delivery_note_items',
    children,
    fingerprint,
  });

  return noteId;
}

export async function annulOrRectifyDeliveryNote(
  note: DeliveryNoteRecord,
  actionStatus: 'anulada' | 'retificada',
  reason: string,
  operatorName: string
): Promise<void> {
  if (note.status !== 'emitida') {
    throw new Error(
      'Apenas guias com estado "Emitida" podem ser anuladas ou retificadas.'
    );
  }

  const errors = validateCancellationReason(reason, operatorName);
  if (errors.operatorError) throw new Error(errors.operatorError);
  if (errors.reasonError) throw new Error(errors.reasonError);

  const cleanOperator = operatorName
    .trim()
    .slice(0, BLUEPRINT_CONSTRAINTS.deliveryNote.responsibleMax);
  const cleanReason = reason
    .trim()
    .slice(0, BLUEPRINT_CONSTRAINTS.deliveryNote.justificationMax);
  const nowIso = new Date().toISOString();
  const actionLabel =
    actionStatus === 'retificada' ? 'Retificada' : 'Anulada';
  const nextTrail = [
    ...note.auditTrail.slice(-19),
    `${nowIso} · ${actionLabel} por ${cleanOperator}: ${cleanReason}`,
  ];

  const path = `delivery_notes/${note.id}`;
  try {
    await updateDoc(doc(db, 'delivery_notes', note.id), {
      status: actionStatus,
      cancelledBy: cleanOperator,
      cancelledAtIso: nowIso,
      cancellationReason: cleanReason,
      auditTrail: nextTrail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

const DELIVERY_SCHEMA_KEYS = [
  'ownerId',
  'code',
  'deliveryNoteId',
  'deliveryNoteCode',
  'orderId',
  'orderCode',
  'clientId',
  'clientCode',
  'clientName',
  'clientContact',
  'clientAddress',
  'clientZone',
  'route',
  'orderDate',
  'shift',
  'distributorId',
  'distributorName',
  'status',
  'departedAt',
  'deliveredAt',
  'receivedBy',
  'notes',
  'hasDivergence',
  'divergenceSummary',
  'overLimitAuthorized',
  'overLimitJustification',
  'interruptionReason',
  'itemCount',
  'totalDispatchedQty',
  'totalDeliveredQty',
  'totalPendingQty',
  'correctionCount',
  'lastCorrectedBy',
  'lastCorrectedAt',
  'lastCorrectionReason',
  'auditTrail',
  'isTestData',
  'createdAt',
  'updatedAt',
] as const;

const DELIVERY_ACTION2_ALLOWED_KEYS = new Set<string>([
  'distributorId',
  'distributorName',
  'status',
  'deliveredAt',
  'receivedBy',
  'notes',
  'hasDivergence',
  'divergenceSummary',
  'overLimitAuthorized',
  'overLimitJustification',
  'totalDeliveredQty',
  'totalPendingQty',
  'auditTrail',
  'updatedAt',
]);

function appendAuditTrail(existingTrail: string[], entry: string): string[] {
  const sanitized = existingTrail
    .map((item) =>
      typeof item === 'string' && item.trim().length > 0
        ? item
        : 'Registo anterior'
    )
    .slice(-29);
  const cleanEntry = entry.trim().slice(0, 400) || 'Operação registada';
  return [...sanitized, cleanEntry];
}

function resolveDistributorId(rawId: string, cleanName: string): string {
  const trimmed = rawId.trim().slice(0, 64);
  if (/^[a-zA-Z0-9_\-]+$/.test(trimmed)) {
    return trimmed;
  }
  return deriveDistributorId(cleanName);
}

const rawDeliverySnapshots = new Map<string, Record<string, unknown>>();
const loggedLoadedDeliveryDiags = new Set<string>();

export interface DeliveryFieldDiagnosticReport {
  field: string;
  observedValue: string;
  realType: string;
  normalizedValue: string;
  normalizedType: string;
  rawVsNormalizedDiverged: boolean;
  rule: string;
  result: 'PASS' | 'FAIL';
  failReason: string | null;
}

export interface DeliveryConclusionDiagnosticCheck {
  check: string;
  rule: string;
  result: 'PASS' | 'FAIL';
  failReason: string | null;
}

export interface DeliveryRuleDiagnosticReport {
  deliveryId: string;
  operation: string;
  step: string;
  emailVerified: boolean;
  schemaCheck: {
    existingKeyCount: number;
    mergedKeyCount: number;
    missingKeys: string[];
    extraKeys: string[];
    result: 'PASS' | 'FAIL';
  };
  fieldReports: DeliveryFieldDiagnosticReport[];
  conclusionChecks: DeliveryConclusionDiagnosticCheck[];
  failedFields: string[];
  failedConclusionChecks: string[];
  rawVsNormalizedDivergences: string[];
  probableCause: {
    legacyOrInvalidDocData: boolean;
    rawVsNormalizedDivergence: boolean;
    invalidConclusionCondition: boolean;
    deployedRulesMismatchLikely: boolean;
    summary: string;
  };
}

function classifySafeFieldType(val: unknown): string {
  if (val === null) return 'null';
  if (val === undefined) return 'undefined';
  if (Array.isArray(val)) return 'array';
  if (typeof val === 'number' && Number.isNaN(val)) return 'NaN';
  if (
    typeof val === 'object' &&
    val !== null &&
    '_methodName' in val &&
    (val as {_methodName?: unknown})._methodName === 'serverTimestamp'
  ) {
    return 'serverTimestamp';
  }
  if (
    typeof val === 'object' &&
    val !== null &&
    ('toDate' in val || 'seconds' in val)
  ) {
    return 'timestamp';
  }
  return typeof val;
}

function isRealFirestoreTimestamp(val: unknown): boolean {
  if (typeof val !== 'object' || val === null) return false;
  const candidate = val as {
    toDate?: unknown;
    seconds?: unknown;
    nanoseconds?: unknown;
    _methodName?: unknown;
  };
  if (candidate._methodName === 'serverTimestamp') return true;
  return (
    typeof candidate.toDate === 'function' ||
    (typeof candidate.seconds === 'number' &&
      Number.isFinite(candidate.seconds))
  );
}

function isServerTimestampSentinelValue(val: unknown): boolean {
  return (
    typeof val === 'object' &&
    val !== null &&
    '_methodName' in val &&
    (val as {_methodName?: unknown})._methodName === 'serverTimestamp'
  );
}

function maskDiagnosticValue(field: string, val: unknown): string {
  if (val === null) return 'null';
  if (val === undefined) return 'undefined';
  if (isServerTimestampSentinelValue(val)) return '<serverTimestamp()>';
  if (isRealFirestoreTimestamp(val)) {
    const candidate = val as {toDate?: () => Date; seconds?: number};
    if (typeof candidate.toDate === 'function') {
      try {
        return `<Timestamp ${candidate.toDate().toISOString().slice(0, 19)}Z>`;
      } catch {
        return '<Timestamp>';
      }
    }
    return `<Timestamp seconds=${candidate.seconds}>`;
  }
  if (Array.isArray(val)) {
    const firstType = val.length > 0 ? classifySafeFieldType(val[0]) : 'empty';
    return `[Array len=${val.length}, first=${firstType}]`;
  }
  if (typeof val === 'boolean' || typeof val === 'number') {
    return String(val);
  }
  if (typeof val === 'string') {
    if (val.length === 0) return '"" (len=0)';
    const safeOperationalFields = new Set([
      'code',
      'deliveryNoteCode',
      'orderCode',
      'clientCode',
      'orderDate',
      'shift',
      'status',
      'departedAt',
      'deliveredAt',
      'lastCorrectedAt',
    ]);
    if (safeOperationalFields.has(field)) {
      return `"${val.slice(0, 40)}" (len=${val.length})`;
    }
    if (
      field === 'ownerId' ||
      field === 'deliveryNoteId' ||
      field === 'orderId' ||
      field === 'clientId' ||
      field === 'distributorId'
    ) {
      const prefix = val.slice(0, 4);
      const suffix = val.length > 8 ? val.slice(-4) : '';
      return `"${prefix}***${suffix}" (len=${val.length})`;
    }
    return `[masked string len=${val.length}]`;
  }
  return `[${typeof val}]`;
}

function isStrictValidId(val: unknown): boolean {
  return (
    typeof val === 'string' &&
    val.length >= 1 &&
    val.length <= 128 &&
    /^[a-zA-Z0-9_\-]+$/.test(val)
  );
}

export function diagnoseDeliveryAgainstRules(
  deliveryId: string,
  operation: string,
  step: string,
  rawServerData: Record<string, unknown> | null,
  normalizedDelivery: DeliveryRecord | null,
  payload: Record<string, unknown> | null,
  expectedAuthUid: string | null = auth.currentUser?.uid ?? null,
  expectedEmailVerified: boolean = auth.currentUser?.emailVerified === true
): DeliveryRuleDiagnosticReport {
  const baseData: Record<string, unknown> = rawServerData
    ? {...rawServerData}
    : {};
  const merged: Record<string, unknown> = payload
    ? {...baseData, ...payload}
    : {...baseData};
  const normalizedRecord = normalizedDelivery
    ? (normalizedDelivery as unknown as Record<string, unknown>)
    : null;

  const existingKeys = Object.keys(baseData);
  const mergedKeys = Object.keys(merged);
  const missingKeys = DELIVERY_SCHEMA_KEYS.filter((k) => !(k in merged));
  const extraKeys = mergedKeys.filter(
    (k) => !(DELIVERY_SCHEMA_KEYS as readonly string[]).includes(k)
  );
  const schemaOk = missingKeys.length === 0 && extraKeys.length === 0;

  const fieldReports: DeliveryFieldDiagnosticReport[] = [];
  const rawVsNormalizedDivergences: string[] = [];

  const evalField = (
    field: (typeof DELIVERY_SCHEMA_KEYS)[number],
    rule: string,
    checkFn: (val: unknown, docObj: Record<string, unknown>) => string | null
  ) => {
    const val = merged[field];
    const realType = classifySafeFieldType(val);
    const hasRaw = rawServerData ? field in rawServerData : false;
    const rawVal = rawServerData?.[field];
    const rawType = hasRaw ? classifySafeFieldType(rawVal) : 'missing';
    const normVal = normalizedRecord?.[field];
    const normType = normalizedRecord
      ? classifySafeFieldType(normVal)
      : 'unavailable';

    let diverged = false;
    if (rawServerData && normalizedRecord && !(payload && field in payload)) {
      if (!hasRaw) {
        diverged = true;
      } else if (rawType !== normType) {
        diverged = true;
      } else if (
        field === 'shift' &&
        rawVal !== 'manha' &&
        rawVal !== 'tarde'
      ) {
        diverged = true;
      } else if (
        field === 'auditTrail' &&
        Array.isArray(rawVal) &&
        rawVal.some((item) => typeof item !== 'string' || item.trim() === '')
      ) {
        diverged = true;
      }
    }
    if (diverged) {
      rawVsNormalizedDivergences.push(
        `${field}: raw(${rawType}) -> normalized(${normType})`
      );
    }

    const failReason = !(field in merged)
      ? `Campo obrigatório ausente no documento.`
      : checkFn(val, merged);

    fieldReports.push({
      field,
      observedValue: maskDiagnosticValue(field, val),
      realType,
      normalizedValue: normalizedRecord
        ? maskDiagnosticValue(field, normVal)
        : 'unavailable',
      normalizedType: normType,
      rawVsNormalizedDiverged: diverged,
      rule,
      result: failReason === null ? 'PASS' : 'FAIL',
      failReason,
    });
  };

  evalField(
    'ownerId',
    'is string && isValidId && == request.auth.uid',
    (v) => {
      if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
      if (!isStrictValidId(v)) return 'Falha em isValidId (^[a-zA-Z0-9_\\-]+$, 1..128).';
      if (expectedAuthUid && v !== expectedAuthUid) {
        return 'ownerId diferente do request.auth.uid atual.';
      }
      return null;
    }
  );
  evalField(
    'code',
    'is string && size 2..32 && ^[A-Z0-9\\-_]+$',
    (v) => {
      if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
      if (v.length < 2 || v.length > 32) return `Comprimento inválido (${v.length}, esperado 2..32).`;
      if (!/^[A-Z0-9\-_]+$/.test(v)) return 'Não corresponde a ^[A-Z0-9\\-_]+$.';
      return null;
    }
  );
  evalField('deliveryNoteId', 'is string && isValidId', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return isStrictValidId(v) ? null : 'Falha em isValidId.';
  });
  evalField('deliveryNoteCode', 'is string && size 2..32', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length >= 2 && v.length <= 32
      ? null
      : `Comprimento inválido (${v.length}, esperado 2..32).`;
  });
  evalField('orderId', 'is string && isValidId', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return isStrictValidId(v) ? null : 'Falha em isValidId.';
  });
  evalField('orderCode', 'is string && size 2..32', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length >= 2 && v.length <= 32
      ? null
      : `Comprimento inválido (${v.length}, esperado 2..32).`;
  });
  evalField('clientId', 'is string && isValidId', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return isStrictValidId(v) ? null : 'Falha em isValidId.';
  });
  evalField('clientCode', 'is string && size <= 32', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length <= 32 ? null : `Comprimento > 32 (${v.length}).`;
  });
  evalField('clientName', 'is string && size 2..120', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length >= 2 && v.length <= 120
      ? null
      : `Comprimento inválido (${v.length}, esperado 2..120).`;
  });
  evalField('clientContact', 'is string && size <= 60', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length <= 60 ? null : `Comprimento > 60 (${v.length}).`;
  });
  evalField('clientAddress', 'is string && size <= 200', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length <= 200 ? null : `Comprimento > 200 (${v.length}).`;
  });
  evalField('clientZone', 'is string && size <= 60', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length <= 60 ? null : `Comprimento > 60 (${v.length}).`;
  });
  evalField('route', 'is string && size 2..60', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length >= 2 && v.length <= 60
      ? null
      : `Comprimento inválido (${v.length}, esperado 2..60).`;
  });
  evalField(
    'orderDate',
    'is string && size == 10 && ^[0-9]{4}-[0-9]{2}-[0-9]{2}$',
    (v) => {
      if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
      if (v.length !== 10) return `Comprimento != 10 (${v.length}).`;
      return /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v)
        ? null
        : 'Formato inválido (esperado AAAA-MM-DD).';
    }
  );
  evalField('shift', "in ['manha', 'tarde']", (v) =>
    v === 'manha' || v === 'tarde'
      ? null
      : `Valor inválido (${String(v)}, esperado 'manha' | 'tarde').`
  );
  evalField('distributorId', 'is string && isValidId', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return isStrictValidId(v) ? null : 'Falha em isValidId.';
  });
  evalField('distributorName', 'is string && size 2..120', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length >= 2 && v.length <= 120
      ? null
      : `Comprimento inválido (${v.length}, esperado 2..120).`;
  });
  evalField(
    'status',
    "in ['preparacao', 'em_distribuicao', 'entrega_parcial', 'entregue', 'entregue_com_divergencia', 'distribuicao_interrompida']",
    (v) =>
      typeof v === 'string' &&
      [
        'preparacao',
        'em_distribuicao',
        'entrega_parcial',
        'entregue',
        'entregue_com_divergencia',
        'distribuicao_interrompida',
      ].includes(v)
        ? null
        : `Estado inválido (${String(v)}).`
  );
  evalField('departedAt', 'is string && size <= 40', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length <= 40 ? null : `Comprimento > 40 (${v.length}).`;
  });
  evalField('deliveredAt', 'is string && size <= 40', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length <= 40 ? null : `Comprimento > 40 (${v.length}).`;
  });
  evalField('receivedBy', 'is string && size <= 120', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length <= 120 ? null : `Comprimento > 120 (${v.length}).`;
  });
  evalField('notes', 'is string && size <= 500', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length <= 500 ? null : `Comprimento > 500 (${v.length}).`;
  });
  evalField('hasDivergence', 'is bool', (v) =>
    typeof v === 'boolean'
      ? null
      : `Esperado boolean estrito, recebido ${classifySafeFieldType(v)}.`
  );
  evalField('divergenceSummary', 'is string && size <= 300', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length <= 300 ? null : `Comprimento > 300 (${v.length}).`;
  });
  evalField('overLimitAuthorized', 'is bool', (v) =>
    typeof v === 'boolean'
      ? null
      : `Esperado boolean estrito, recebido ${classifySafeFieldType(v)}.`
  );
  evalField(
    'overLimitJustification',
    'is string && size <= 300 && (!overLimitAuthorized || size >= 5)',
    (v, docObj) => {
      if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
      if (v.length > 300) return `Comprimento > 300 (${v.length}).`;
      if (docObj.overLimitAuthorized === true && v.length < 5) {
        return `overLimitAuthorized=true exige justificação >= 5 chars (atual=${v.length}).`;
      }
      return null;
    }
  );
  evalField('interruptionReason', 'is string && size <= 300', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length <= 300 ? null : `Comprimento > 300 (${v.length}).`;
  });
  evalField('itemCount', 'is number && 1..500', (v) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      return `Esperado number finito, recebido ${classifySafeFieldType(v)}.`;
    }
    return v >= 1 && v <= 500
      ? null
      : `Valor fora do intervalo [1, 500] (${v}).`;
  });
  evalField('totalDispatchedQty', 'is number && > 0 && <= 10000000', (v) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      return `Esperado number finito, recebido ${classifySafeFieldType(v)}.`;
    }
    return v > 0 && v <= 10000000
      ? null
      : `Valor fora do intervalo (0, 10000000] (${v}).`;
  });
  evalField(
    'totalDeliveredQty',
    'is number && 0..10000000 && (<= totalDispatchedQty || overLimitAuthorized == true)',
    (v, docObj) => {
      if (typeof v !== 'number' || !Number.isFinite(v)) {
        return `Esperado number finito, recebido ${classifySafeFieldType(v)}.`;
      }
      if (v < 0 || v > 10000000) {
        return `Valor fora do intervalo [0, 10000000] (${v}).`;
      }
      if (
        typeof docObj.totalDispatchedQty === 'number' &&
        v > docObj.totalDispatchedQty &&
        docObj.overLimitAuthorized !== true
      ) {
        return `totalDeliveredQty (${v}) > totalDispatchedQty (${docObj.totalDispatchedQty}) sem overLimitAuthorized=true.`;
      }
      return null;
    }
  );
  evalField('totalPendingQty', 'is number && 0..10000000', (v) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      return `Esperado number finito, recebido ${classifySafeFieldType(v)}.`;
    }
    return v >= 0 && v <= 10000000
      ? null
      : `Valor fora do intervalo [0, 10000000] (${v}).`;
  });
  evalField('correctionCount', 'is number && 0..100', (v) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      return `Esperado number finito, recebido ${classifySafeFieldType(v)}.`;
    }
    return v >= 0 && v <= 100
      ? null
      : `Valor fora do intervalo [0, 100] (${v}).`;
  });
  evalField('lastCorrectedBy', 'is string && size <= 120', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length <= 120 ? null : `Comprimento > 120 (${v.length}).`;
  });
  evalField('lastCorrectedAt', 'is string && size <= 40', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length <= 40 ? null : `Comprimento > 40 (${v.length}).`;
  });
  evalField('lastCorrectionReason', 'is string && size <= 300', (v) => {
    if (typeof v !== 'string') return `Esperado string, recebido ${classifySafeFieldType(v)}.`;
    return v.length <= 300 ? null : `Comprimento > 300 (${v.length}).`;
  });
  evalField(
    'auditTrail',
    'is list && size 1..30 && auditTrail[0] is string',
    (v) => {
      if (!Array.isArray(v)) return `Esperado list/array, recebido ${classifySafeFieldType(v)}.`;
      if (v.length < 1 || v.length > 30) {
        return `Comprimento inválido (${v.length}, esperado 1..30).`;
      }
      if (typeof v[0] !== 'string') {
        return `auditTrail[0] esperado string, recebido ${classifySafeFieldType(v[0])}.`;
      }
      return null;
    }
  );
  evalField('isTestData', 'is bool', (v) =>
    typeof v === 'boolean'
      ? null
      : `Esperado boolean estrito, recebido ${classifySafeFieldType(v)}.`
  );
  evalField('createdAt', 'is timestamp', (v) =>
    isRealFirestoreTimestamp(v)
      ? null
      : `Esperado Firestore Timestamp, recebido ${classifySafeFieldType(v)}.`
  );
  evalField('updatedAt', 'is timestamp (== request.time on write)', (v) =>
    isRealFirestoreTimestamp(v)
      ? null
      : `Esperado Firestore Timestamp / serverTimestamp(), recebido ${classifySafeFieldType(v)}.`
  );

  const conclusionChecks: DeliveryConclusionDiagnosticCheck[] = [];
  const addCheck = (check: string, rule: string, failReason: string | null) => {
    conclusionChecks.push({
      check,
      rule,
      result: failReason === null ? 'PASS' : 'FAIL',
      failReason,
    });
  };

  addCheck(
    'isEmailVerified',
    'request.auth != null && request.auth.token.email_verified == true',
    expectedEmailVerified ? null : 'Utilizador não autenticado ou emailVerified != true.'
  );
  addCheck(
    'isValidId(deliveryId)',
    '^[a-zA-Z0-9_\\-]+$ && 1..128',
    isStrictValidId(deliveryId) ? null : `ID inválido: ${deliveryId}`
  );
  addCheck(
    'schema_39_keys',
    'data.keys().hasAll(39) && data.keys().hasOnly(39)',
    schemaOk
      ? null
      : `Chaves em falta=[${missingKeys.join(',')}] extra=[${extraKeys.join(',')}].`
  );

  if (rawServerData && payload) {
    addCheck(
      'existing.ownerId == uid',
      'existing().ownerId == request.auth.uid',
      expectedAuthUid && rawServerData.ownerId === expectedAuthUid
        ? null
        : 'existing().ownerId difere do request.auth.uid.'
    );
    addCheck(
      'existing.not_interrupted',
      "existing().status != 'distribuicao_interrompida'",
      rawServerData.status !== 'distribuicao_interrompida'
        ? null
        : 'Documento já se encontra interrompido.'
    );
    addCheck(
      'action2.existing_status',
      "existing().status in ['em_distribuicao', 'entrega_parcial']",
      rawServerData.status === 'em_distribuicao' ||
        rawServerData.status === 'entrega_parcial'
        ? null
        : `Estado atual inválido para Action 2: ${String(rawServerData.status)}.`
    );

    const existingTrailLen = Array.isArray(rawServerData.auditTrail)
      ? rawServerData.auditTrail.length
      : -1;
    const nextTrailLen = Array.isArray(merged.auditTrail)
      ? merged.auditTrail.length
      : -1;
    addCheck(
      'auditTrail.growth',
      'incoming().auditTrail.size() <= 30 && (> existing.size() || existing.size() == 30)',
      nextTrailLen >= 1 &&
        nextTrailLen <= 30 &&
        (nextTrailLen > existingTrailLen || existingTrailLen === 30)
        ? null
        : `auditTrail não cresceu (existing=${existingTrailLen}, incoming=${nextTrailLen}).`
    );

    addCheck(
      'updatedAt == request.time',
      'incoming().updatedAt == request.time (serverTimestamp())',
      isServerTimestampSentinelValue(payload.updatedAt)
        ? null
        : `Payload updatedAt não é serverTimestamp() (${classifySafeFieldType(payload.updatedAt)}).`
    );

    const invalidAffected = Object.keys(payload).filter(
      (k) => !DELIVERY_ACTION2_ALLOWED_KEYS.has(k)
    );
    addCheck(
      'action2.affectedKeys',
      'incoming().diff(existing()).affectedKeys().hasOnly(14 Action 2 keys)',
      invalidAffected.length === 0
        ? null
        : `Chaves fora da allowlist da Action 2: [${invalidAffected.join(',')}].`
    );
  }

  const targetStatus = merged.status;
  if (
    payload !== null ||
    targetStatus === 'entregue' ||
    targetStatus === 'entregue_com_divergencia'
  ) {
    if (targetStatus === 'entrega_parcial') {
      addCheck(
        'action2.partial_deliveredAt',
        "status == 'entrega_parcial' && deliveredAt.size() >= 10",
        typeof merged.deliveredAt === 'string' && merged.deliveredAt.length >= 10
          ? null
          : 'deliveredAt com comprimento < 10.'
      );
    } else if (
      targetStatus === 'entregue' ||
      targetStatus === 'entregue_com_divergencia'
    ) {
      addCheck(
        'isValidDeliveryConclusion.deliveredAt',
        'data.deliveredAt is string && size() >= 10',
        typeof merged.deliveredAt === 'string' && merged.deliveredAt.length >= 10
          ? null
          : `deliveredAt inválido (len=${typeof merged.deliveredAt === 'string' ? merged.deliveredAt.length : classifySafeFieldType(merged.deliveredAt)}).`
      );
      addCheck(
        'isValidDeliveryConclusion.receivedBy',
        'data.receivedBy is string && size() >= 2',
        typeof merged.receivedBy === 'string' && merged.receivedBy.length >= 2
          ? null
          : `receivedBy inválido (len=${typeof merged.receivedBy === 'string' ? merged.receivedBy.length : classifySafeFieldType(merged.receivedBy)}).`
      );
      if (targetStatus === 'entregue') {
        addCheck(
          'isValidDeliveryConclusion.normal',
          'hasDivergence == false && totalPendingQty == 0 && overLimitAuthorized == false',
          merged.hasDivergence === false &&
            merged.totalPendingQty === 0 &&
            merged.overLimitAuthorized === false
            ? null
            : `Invariante violada (hasDivergence=${String(merged.hasDivergence)}, totalPendingQty=${String(merged.totalPendingQty)}, overLimitAuthorized=${String(merged.overLimitAuthorized)}).`
        );
      } else {
        addCheck(
          'isValidDeliveryConclusion.divergent',
          'hasDivergence == true && divergenceSummary.size() >= 3',
          merged.hasDivergence === true &&
            typeof merged.divergenceSummary === 'string' &&
            merged.divergenceSummary.length >= 3
            ? null
            : `Invariante violada (hasDivergence=${String(merged.hasDivergence)}, divergenceSummaryLen=${typeof merged.divergenceSummary === 'string' ? merged.divergenceSummary.length : classifySafeFieldType(merged.divergenceSummary)}).`
        );
      }
    } else if (payload !== null) {
      addCheck(
        'action2.targetStatus',
        "status in ['entrega_parcial', 'entregue', 'entregue_com_divergencia']",
        `Estado destino inválido para Action 2: ${String(targetStatus)}.`
      );
    }
  }

  const failedFields = fieldReports
    .filter((r) => r.result === 'FAIL')
    .map((r) => `${r.field} (${r.failReason})`);
  const failedConclusionChecks = conclusionChecks
    .filter((c) => c.result === 'FAIL')
    .map((c) => `${c.check} (${c.failReason})`);

  const legacyOrInvalidDocData =
    !schemaOk ||
    fieldReports.some(
      (r) =>
        r.result === 'FAIL' && !(payload !== null && r.field in payload)
    );
  const rawVsNormalizedDivergence = rawVsNormalizedDivergences.length > 0;
  const invalidConclusionCondition = conclusionChecks.some(
    (c) => c.result === 'FAIL'
  );
  const deployedRulesMismatchLikely =
    !legacyOrInvalidDocData &&
    !rawVsNormalizedDivergence &&
    !invalidConclusionCondition &&
    failedFields.length === 0;

  const summary = deployedRulesMismatchLikely
    ? 'Todas as 39 propriedades e condições locais de isValidDelivery/isValidDeliveryConclusion passaram: forte indício de regras publicadas na base configurada diferentes de firestore.rules.'
    : [
        legacyOrInvalidDocData
          ? 'Dados pré-existentes/inválidos detetados em campos do documento.'
          : null,
        rawVsNormalizedDivergence
          ? 'Divergência entre os tipos crus do Firestore e os valores normalizados pela aplicação.'
          : null,
        invalidConclusionCondition
          ? 'Condição de conclusão/atualização inválida face às regras.'
          : null,
      ]
        .filter(Boolean)
        .join(' ');

  return {
    deliveryId,
    operation,
    step,
    emailVerified: expectedEmailVerified,
    schemaCheck: {
      existingKeyCount: existingKeys.length,
      mergedKeyCount: mergedKeys.length,
      missingKeys,
      extraKeys,
      result: schemaOk ? 'PASS' : 'FAIL',
    },
    fieldReports,
    conclusionChecks,
    failedFields,
    failedConclusionChecks,
    rawVsNormalizedDivergences,
    probableCause: {
      legacyOrInvalidDocData,
      rawVsNormalizedDivergence,
      invalidConclusionCondition,
      deployedRulesMismatchLikely,
      summary,
    },
  };
}

function buildSafeDeliveryRuleDiagnostics(
  deliveryId: string,
  operation: string,
  step: string,
  serverData: Record<string, unknown> | null,
  payload: Record<string, unknown>,
  itemsToUpdateCount: number,
  normalizedDelivery: DeliveryRecord | null = null
) {
  const fullReport = diagnoseDeliveryAgainstRules(
    deliveryId,
    operation,
    step,
    serverData,
    normalizedDelivery,
    payload
  );

  const failedRuleGroups: string[] = [
    ...fullReport.fieldReports
      .filter((r) => r.result === 'FAIL')
      .map((r) => `field:${r.field}`),
    ...fullReport.conclusionChecks
      .filter((c) => c.result === 'FAIL')
      .map((c) => `rule:${c.check}`),
  ];

  const fieldTypes: Record<string, string> = {};
  if (serverData) {
    for (const [k, v] of Object.entries(serverData)) {
      fieldTypes[k] = classifySafeFieldType(v);
    }

    const merged: Record<string, unknown> = {...serverData, ...payload};
    const existingTrail = Array.isArray(serverData.auditTrail)
      ? serverData.auditTrail
      : [];
    const nextTrail = Array.isArray(payload.auditTrail)
      ? payload.auditTrail
      : [];

    return {
      deliveryId,
      operation,
      step,
      emailVerified: fullReport.emailVerified,
      nonSensitiveState: {
        existingStatus: String(serverData.status ?? ''),
        targetStatus: String(payload.status ?? ''),
        itemCount: Number(serverData.itemCount ?? 0),
        itemsToUpdateCount,
        totalDispatchedQty: Number(merged.totalDispatchedQty ?? 0),
        totalDeliveredQty: Number(merged.totalDeliveredQty ?? 0),
        totalPendingQty: Number(merged.totalPendingQty ?? 0),
        hasDivergence: merged.hasDivergence === true,
        overLimitAuthorized: merged.overLimitAuthorized === true,
        correctionCount: Number(serverData.correctionCount ?? 0),
        existingAuditTrailLen: existingTrail.length,
        nextAuditTrailLen: nextTrail.length,
        existingKeyCount: fullReport.schemaCheck.existingKeyCount,
        missingKeysCount: fullReport.schemaCheck.missingKeys.length,
        extraKeysCount: fullReport.schemaCheck.extraKeys.length,
      },
      fieldTypes,
      failedRuleGroups,
      rawVsNormalizedDivergences: fullReport.rawVsNormalizedDivergences,
      probableCause: fullReport.probableCause,
    };
  }

  return {
    deliveryId,
    operation,
    step,
    emailVerified: fullReport.emailVerified,
    nonSensitiveState: {
      serverExists: false,
      itemsToUpdateCount,
      targetStatus: String(payload.status ?? ''),
    },
    fieldTypes,
    failedRuleGroups: [...failedRuleGroups, 'server_doc_missing_or_unreadable'],
  };
}

export function subscribeDeliveries(
  ownerId: string,
  onData: (deliveries: DeliveryRecord[]) => void,
  onError: ListenerErrorHandler
): Unsubscribe {
  const path = 'deliveries';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: DeliveryRecord[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        rawDeliverySnapshots.set(d.id, data);

        const row: DeliveryRecord = {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          code: String(data.code ?? ''),
          deliveryNoteId: String(data.deliveryNoteId ?? ''),
          deliveryNoteCode: String(data.deliveryNoteCode ?? ''),
          orderId: String(data.orderId ?? ''),
          orderCode: String(data.orderCode ?? ''),
          clientId: String(data.clientId ?? ''),
          clientCode: String(data.clientCode ?? ''),
          clientName: String(data.clientName ?? ''),
          clientContact: String(data.clientContact ?? ''),
          clientAddress: String(data.clientAddress ?? ''),
          clientZone: String(data.clientZone ?? ''),
          route: String(data.route ?? ''),
          orderDate: String(data.orderDate ?? ''),
          shift: data.shift === 'tarde' ? 'tarde' : 'manha',
          distributorId: String(data.distributorId ?? ''),
          distributorName: String(data.distributorName ?? ''),
          status: (data.status as DeliveryStatus) ?? 'preparacao',
          departedAt: String(data.departedAt ?? ''),
          deliveredAt: String(data.deliveredAt ?? ''),
          receivedBy: String(data.receivedBy ?? ''),
          notes: String(data.notes ?? ''),
          hasDivergence: Boolean(data.hasDivergence),
          divergenceSummary: String(data.divergenceSummary ?? ''),
          overLimitAuthorized: Boolean(data.overLimitAuthorized),
          overLimitJustification: String(data.overLimitJustification ?? ''),
          interruptionReason: String(data.interruptionReason ?? ''),
          itemCount: Number(data.itemCount ?? 0),
          totalDispatchedQty: Number(data.totalDispatchedQty ?? 0),
          totalDeliveredQty: Number(data.totalDeliveredQty ?? 0),
          totalPendingQty: Number(data.totalPendingQty ?? 0),
          correctionCount: Number(data.correctionCount ?? 0),
          lastCorrectedBy: String(data.lastCorrectedBy ?? ''),
          lastCorrectedAt: String(data.lastCorrectedAt ?? ''),
          lastCorrectionReason: String(data.lastCorrectionReason ?? ''),
          auditTrail: Array.isArray(data.auditTrail)
            ? data.auditTrail.map(String)
            : [],
          isTestData: Boolean(data.isTestData),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };

        if (
          data.status === 'em_distribuicao' ||
          data.status === 'entrega_parcial'
        ) {
          const updatedAtMarker = isRealFirestoreTimestamp(data.updatedAt)
            ? maskDiagnosticValue('updatedAt', data.updatedAt)
            : String(data.updatedAt ?? '');
          const diagKey = `${d.id}::${String(data.status)}::${updatedAtMarker}`;
          if (!loggedLoadedDeliveryDiags.has(diagKey)) {
            loggedLoadedDeliveryDiags.add(diagKey);
            const loadedReport = diagnoseDeliveryAgainstRules(
              d.id,
              'subscribeDeliveries',
              'loaded_active_doc_audit',
              data,
              row,
              null
            );
            console.info('[Stage5.3-LoadedDeliveryDiag]', loadedReport);
          }
        }

        return row;
      });
      rows.sort((a, b) => {
        const dateCmp = b.orderDate.localeCompare(a.orderDate);
        return dateCmp !== 0 ? dateCmp : b.code.localeCompare(a.code, 'pt');
      });
      onData(rows);
    },
    (error) => {
      notifyListenerError(error, path, onError);
    }
  );
}

export function subscribeDeliveryItems(
  ownerId: string,
  onData: (items: DeliveryItemRecord[]) => void,
  onError: ListenerErrorHandler
): Unsubscribe {
  const path = 'delivery_items';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: DeliveryItemRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          deliveryId: String(data.deliveryId ?? ''),
          deliveryNoteId: String(data.deliveryNoteId ?? ''),
          deliveryNoteItemId: String(data.deliveryNoteItemId ?? ''),
          orderId: String(data.orderId ?? ''),
          productId: String(data.productId ?? ''),
          internalCode: String(data.internalCode ?? ''),
          primaveraRef: String(data.primaveraRef ?? ''),
          productName: String(data.productName ?? ''),
          category: data.category,
          unit: data.unit,
          dispatchedQty: Number(data.dispatchedQty ?? 0),
          deliveredQty: Number(data.deliveredQty ?? 0),
          pendingQty: Number(data.pendingQty ?? 0),
          isRecorded: Boolean(data.isRecorded),
          divergenceReason: (data.divergenceReason ?? '') as
            | ''
            | DeliveryDivergenceReason,
          divergenceNotes: String(data.divergenceNotes ?? ''),
          overLimitAuthorized: Boolean(data.overLimitAuthorized),
          correctedBy: String(data.correctedBy ?? ''),
          correctedAt: String(data.correctedAt ?? ''),
          correctionReason: String(data.correctionReason ?? ''),
          isTestData: Boolean(data.isTestData),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      rows.sort((a, b) => {
        const catCmp = a.category.localeCompare(b.category, 'pt');
        return catCmp !== 0
          ? catCmp
          : a.internalCode.localeCompare(b.internalCode, 'pt');
      });
      onData(rows);
    },
    (error) => {
      notifyListenerError(error, path, onError);
    }
  );
}

export async function createDeliveryWithItems(
  ownerId: string,
  rawInput: DeliveryCreateInput,
  summary: DeliveryNoteDistributionSummary,
  existingDeliveries: DeliveryRecord[],
  operatorName: string,
  linkedOrder?: OrderRecord | null
): Promise<string> {
  const clean = sanitizeDeliveryCreateInput(rawInput);
  const errors = validateDeliveryCreate(
    clean,
    existingDeliveries.map((d) => ({id: d.id, code: d.code})),
    summary.note.status,
    summary.canStartDistribution,
    summary.blockReason
  );
  const firstErr = Object.values(errors).find(Boolean);
  if (firstErr) {
    throw new Error(firstErr);
  }

  const activeLines = summary.lines.filter(
    (line) => line.remainingToDistributeQty > 0
  );
  if (activeLines.length === 0) {
    throw new Error(
      'Esta guia não possui quantidades disponíveis para distribuição.'
    );
  }

  const totalDispatchedQty =
    Math.round(
      activeLines.reduce((sum, line) => sum + line.remainingToDistributeQty, 0) *
        100
    ) / 100;

  const deliveryId = generateSafeDocId('dist');
  const deliveryPath = `deliveries/${deliveryId}`;
  const nowIso = new Date().toISOString();
  const initialStatus: DeliveryStatus = clean.startImmediately
    ? 'em_distribuicao'
    : 'preparacao';
  const cleanOp = operatorName.trim().slice(0, 120) || clean.distributorName;
  const auditEntry = clean.startImmediately
    ? `${nowIso} · Distribuição iniciada por ${cleanOp} · Distribuidor: ${clean.distributorName} · Guia ${summary.note.code}`
    : `${nowIso} · Distribuição preparada por ${cleanOp} · Distribuidor: ${clean.distributorName} · Guia ${summary.note.code}`;

  const deliveryPayload = {
    ownerId,
    code: clean.code,
    deliveryNoteId: summary.note.id,
    deliveryNoteCode: summary.note.code.slice(0, 32),
    orderId: summary.note.orderId,
    orderCode: summary.note.orderCode.slice(0, 32),
    clientId: summary.note.clientId,
    clientCode: summary.note.clientCode.slice(0, 32),
    clientName: summary.note.clientName.slice(0, 120),
    clientContact: summary.clientContact.slice(0, 60),
    clientAddress: summary.note.clientAddress.slice(0, 200),
    clientZone: summary.note.clientZone.slice(0, 60),
    route: summary.note.route.slice(0, 60),
    orderDate: summary.note.orderDate,
    shift: summary.note.shift,
    distributorId: clean.distributorId,
    distributorName: clean.distributorName,
    status: initialStatus,
    departedAt: clean.startImmediately ? clean.departedAt : clean.departedAt || '',
    deliveredAt: '',
    receivedBy: '',
    notes: clean.notes,
    hasDivergence: false,
    divergenceSummary: '',
    overLimitAuthorized: false,
    overLimitJustification: '',
    interruptionReason: '',
    itemCount: activeLines.length,
    totalDispatchedQty,
    totalDeliveredQty: 0,
    totalPendingQty: totalDispatchedQty,
    correctionCount: 0,
    lastCorrectedBy: '',
    lastCorrectedAt: '',
    lastCorrectionReason: '',
    auditTrail: [auditEntry.slice(0, 400)],
    isTestData: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const buildItemPayload = (
    line: DeliveryNoteDistributionSummary['lines'][number]
  ) => ({
    ownerId,
    deliveryId,
    deliveryNoteId: summary.note.id,
    deliveryNoteItemId: line.deliveryNoteItemId.slice(0, 128),
    orderId: summary.note.orderId,
    productId: line.productId,
    internalCode: line.internalCode.slice(0, 32),
    primaveraRef: line.primaveraRef.slice(0, 40),
    productName: line.productName.slice(0, 120),
    category: line.category,
    unit: line.unit,
    dispatchedQty: line.remainingToDistributeQty,
    deliveredQty: 0,
    pendingQty: line.remainingToDistributeQty,
    isRecorded: false,
    divergenceReason: '',
    divergenceNotes: '',
    overLimitAuthorized: false,
    correctedBy: '',
    correctedAt: '',
    correctionReason: '',
    isTestData: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const shouldAdvanceOrder =
    clean.startImmediately &&
    Boolean(linkedOrder) &&
    linkedOrder?.status === 'pronta_expedicao';

  if (activeLines.length <= 8) {
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'deliveries', deliveryId), deliveryPayload);
      for (const line of activeLines) {
        const itemId = generateSafeDocId('di');
        batch.set(doc(db, 'delivery_items', itemId), buildItemPayload(line));
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, deliveryPath);
    }
  } else {
    try {
      await setDoc(doc(db, 'deliveries', deliveryId), deliveryPayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, deliveryPath);
    }

    try {
      for (let i = 0; i < activeLines.length; i += 6) {
        const chunk = activeLines.slice(i, i + 6);
        const batch = writeBatch(db);
        for (const line of chunk) {
          const itemId = generateSafeDocId('di');
          batch.set(doc(db, 'delivery_items', itemId), buildItemPayload(line));
        }
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'delivery_items');
    }
  }

  if (shouldAdvanceOrder && linkedOrder) {
    const orderPath = `orders/${linkedOrder.id}`;
    try {
      await updateDoc(doc(db, 'orders', linkedOrder.id), {
        status: 'em_distribuicao' as OrderStatus,
        hasDivergence: linkedOrder.hasDivergence,
        divergenceNote: linkedOrder.divergenceNote,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, orderPath);
    }
  }

  return deliveryId;
}

export async function confirmDeliveryDeparture(
  delivery: DeliveryRecord,
  distributorId: string,
  distributorName: string,
  departedAt: string,
  notes: string,
  operatorName: string,
  linkedOrder?: OrderRecord | null
): Promise<void> {
  if (delivery.status !== 'preparacao') {
    throw new Error(
      'Apenas distribuições em preparação podem confirmar saída para rota.'
    );
  }

  const c = BLUEPRINT_CONSTRAINTS.delivery;
  const cleanDistributor = distributorName.trim().slice(0, c.distributorMax);
  const cleanId = resolveDistributorId(distributorId, cleanDistributor);
  const cleanDepartedAt = departedAt.trim().slice(0, 40);
  const cleanNotes = notes.trim().slice(0, c.notesMax);
  const cleanOp = operatorName.trim().slice(0, 120) || cleanDistributor;

  if (cleanDistributor.length < c.distributorMin) {
    throw new Error('Indique o nome do distribuidor responsável pela rota.');
  }
  if (cleanDepartedAt.length < 10) {
    throw new Error('Indique a data e hora de saída da padaria.');
  }

  const nowIso = new Date().toISOString();
  const nextTrail = appendAuditTrail(
    delivery.auditTrail,
    `${nowIso} · Saída confirmada por ${cleanOp} · Distribuidor: ${cleanDistributor} · Hora saída: ${cleanDepartedAt}`
  );

  const path = `deliveries/${delivery.id}`;
  try {
    await updateDoc(doc(db, 'deliveries', delivery.id), {
      distributorId: cleanId,
      distributorName: cleanDistributor,
      departedAt: cleanDepartedAt,
      notes: cleanNotes,
      status: 'em_distribuicao' as DeliveryStatus,
      auditTrail: nextTrail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  if (linkedOrder && linkedOrder.status === 'pronta_expedicao') {
    const orderPath = `orders/${linkedOrder.id}`;
    try {
      await updateDoc(doc(db, 'orders', linkedOrder.id), {
        status: 'em_distribuicao' as OrderStatus,
        hasDivergence: linkedOrder.hasDivergence,
        divergenceNote: linkedOrder.divergenceNote,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, orderPath);
    }
  }
}

interface PreparedItemPatch {
  existing: DeliveryItemRecord;
  deliveredQty: number;
  pendingQty: number;
  isRecorded: boolean;
  divergenceReason: '' | DeliveryDivergenceReason;
  divergenceNotes: string;
  overLimitAuthorized: boolean;
}

function computeChangedDeliveryItems(
  allDeliveryItems: DeliveryItemRecord[],
  rawLines: DeliveryOutcomeInput['lines'],
  mode: 'parcial' | 'concluir'
): PreparedItemPatch[] {
  const c = BLUEPRINT_CONSTRAINTS.delivery;
  const lineById = new Map(rawLines.map((l) => [l.itemId, l]));

  return allDeliveryItems
    .map((existing) => {
      const patch = lineById.get(existing.id);
      if (!patch) return null;

      const deliveredQty = normalizeProductionQty(
        patch.deliveredQty,
        existing.unit
      );
      const isRecorded = mode === 'concluir' || patch.isRecorded;
      const pendingQty = isRecorded
        ? computePendingQty(existing.dispatchedQty, deliveredQty)
        : existing.dispatchedQty;
      const divergenceReason =
        isRecorded && deliveredQty < existing.dispatchedQty
          ? patch.divergenceReason
          : '';
      const divergenceNotes = patch.divergenceNotes
        .trim()
        .slice(0, c.itemNotesMax);
      const overLimitAuthorized =
        deliveredQty > existing.dispatchedQty || patch.overLimitAuthorized;

      const changed =
        deliveredQty !== existing.deliveredQty ||
        pendingQty !== existing.pendingQty ||
        isRecorded !== existing.isRecorded ||
        divergenceReason !== existing.divergenceReason ||
        divergenceNotes !== existing.divergenceNotes ||
        overLimitAuthorized !== existing.overLimitAuthorized;

      if (!changed) return null;
      return {
        existing,
        deliveredQty,
        pendingQty,
        isRecorded,
        divergenceReason,
        divergenceNotes,
        overLimitAuthorized,
      };
    })
    .filter((item): item is PreparedItemPatch => item !== null);
}

function resolveOrderConclusionPlan(
  delivery: DeliveryRecord,
  outcomeStatus: DeliveryStatus,
  hasDivergence: boolean,
  divergenceSummary: string,
  linkedOrder: OrderRecord | null | undefined,
  allOrderNotes: DeliveryNoteRecord[],
  allOrderDeliveries: DeliveryRecord[]
): {
  shouldUpdate: boolean;
  targetStatus: OrderStatus;
  hasDivergence: boolean;
  divergenceNote: string;
} | null {
  if (
    !linkedOrder ||
    !isDeliveryConcluded(outcomeStatus) ||
    (linkedOrder.status !== 'em_distribuicao' &&
      linkedOrder.status !== 'pronta_expedicao')
  ) {
    return null;
  }

  const activeOrderNotes = allOrderNotes.filter(
    (n) => n.orderId === linkedOrder.id && n.status === 'emitida'
  );
  const allNotesDone = activeOrderNotes.every((n) => {
    if (n.id === delivery.deliveryNoteId) return true;
    return allOrderDeliveries.some(
      (d) => d.deliveryNoteId === n.id && isDeliveryConcluded(d.status)
    );
  });

  if (!allNotesDone) {
    return null;
  }

  const anyOrderDivergence =
    hasDivergence ||
    activeOrderNotes.some((n) => n.hasDivergence) ||
    allOrderDeliveries.some(
      (d) =>
        d.orderId === linkedOrder.id &&
        d.id !== delivery.id &&
        d.status !== 'distribuicao_interrompida' &&
        d.hasDivergence
    );

  return {
    shouldUpdate: true,
    targetStatus: anyOrderDivergence ? 'entregue_com_divergencia' : 'entregue',
    hasDivergence: anyOrderDivergence,
    divergenceNote: anyOrderDivergence
      ? (
          divergenceSummary ||
          `Divergência registada na entrega ${delivery.code}`
        ).slice(0, 250)
      : '',
  };
}

export async function recordDeliveryOutcome(
  delivery: DeliveryRecord,
  allDeliveryItems: DeliveryItemRecord[],
  rawInput: DeliveryOutcomeInput,
  operatorName: string,
  linkedOrder?: OrderRecord | null,
  allOrderNotes: DeliveryNoteRecord[] = [],
  allOrderDeliveries: DeliveryRecord[] = []
): Promise<DeliveryStatus> {
  if (
    delivery.status !== 'em_distribuicao' &&
    delivery.status !== 'entrega_parcial'
  ) {
    throw new Error(
      'Esta distribuição não se encontra ativa para registo de entrega.'
    );
  }

  if (
    allDeliveryItems.length === 0 ||
    rawInput.lines.some((l) => l.itemId.startsWith('pending_'))
  ) {
    throw new Error(
      'Os artigos da distribuição ainda estão a sincronizar com o servidor. Aguarde um instante e tente novamente.'
    );
  }

  const errs = validateDeliveryOutcomeInput(rawInput);
  const firstErr = Object.values(errs).find(Boolean);
  if (firstErr) {
    throw new Error(firstErr);
  }

  const c = BLUEPRINT_CONSTRAINTS.delivery;
  const cleanDistributor = rawInput.distributorName
    .trim()
    .slice(0, c.distributorMax);
  const cleanDistributorId = resolveDistributorId(
    rawInput.distributorId,
    cleanDistributor
  );
  const cleanDeliveredAt = rawInput.deliveredAt.trim().slice(0, 40);
  const cleanReceivedBy = rawInput.receivedBy.trim().slice(0, c.receivedByMax);
  const cleanNotes = rawInput.notes.trim().slice(0, c.notesMax);
  const cleanOverLimitAuth =
    Boolean(rawInput.overLimitAuthorized) ||
    rawInput.lines.some(
      (l) => normalizeProductionQty(l.deliveredQty, l.unit) > l.dispatchedQty
    );
  const cleanOverLimitJustification = cleanOverLimitAuth
    ? rawInput.overLimitJustification.trim().slice(0, c.justificationMax)
    : '';

  const outcome = evaluateDeliveryOutcome(
    rawInput.lines,
    cleanOverLimitAuth,
    rawInput.mode
  );

  if (
    !Number.isFinite(outcome.totalDeliveredQty) ||
    !Number.isFinite(outcome.totalPendingQty)
  ) {
    throw new Error('Totais de entrega inválidos. Verifique as quantidades.');
  }

  if (
    outcome.totalDeliveredQty > delivery.totalDispatchedQty &&
    !cleanOverLimitAuth
  ) {
    throw new Error(
      'O total entregue excede o total expedido na distribuição. Ative a autorização excecional e registe a justificação.'
    );
  }

  const itemsToUpdate = computeChangedDeliveryItems(
    allDeliveryItems,
    rawInput.lines,
    rawInput.mode
  );

  const nowIso = new Date().toISOString();
  const cleanOp = operatorName.trim().slice(0, 120) || cleanDistributor;
  const actionLabel =
    outcome.status === 'entrega_parcial'
      ? 'Entrega parcial registada'
      : outcome.status === 'entregue_com_divergencia'
        ? 'Entrega concluída com divergência'
        : 'Entrega concluída sem divergências';

  const nextTrail = appendAuditTrail(
    delivery.auditTrail,
    `${nowIso} · ${actionLabel} por ${cleanOp} · Entregue: ${outcome.totalDeliveredQty} · Recebido por: ${cleanReceivedBy || 'Pendente'}`
  );

  const deliveryUpdatePayload = {
    distributorId: cleanDistributorId,
    distributorName: cleanDistributor,
    status: outcome.status,
    deliveredAt: cleanDeliveredAt,
    receivedBy: cleanReceivedBy,
    notes: cleanNotes,
    hasDivergence: outcome.hasDivergence,
    divergenceSummary: outcome.divergenceSummary,
    overLimitAuthorized: cleanOverLimitAuth,
    overLimitJustification: cleanOverLimitJustification,
    totalDeliveredQty: outcome.totalDeliveredQty,
    totalPendingQty: outcome.totalPendingQty,
    auditTrail: nextTrail,
    updatedAt: serverTimestamp(),
  };

  console.log('[DIAG-PAYLOAD] Delivery Update:', {
    status: outcome.status,
    deliveredAt: cleanDeliveredAt,
    receivedBy: cleanReceivedBy,
    totalDeliveredQty: outcome.totalDeliveredQty,
    totalPendingQty: outcome.totalPendingQty,
    auditTrailLength: nextTrail.length,
    updatedAtIsServerTimestamp: typeof deliveryUpdatePayload.updatedAt === 'object',
  });

  if (itemsToUpdate.length > 0) {
    console.log('[DIAG-PAYLOAD] Delivery Items Update:', {
      itemsToUpdateCount: itemsToUpdate.length,
      keysBeingUpdated: [
        'deliveredQty',
        'pendingQty',
        'isRecorded',
        'divergenceReason',
        'divergenceNotes',
        'overLimitAuthorized',
        'updatedAt',
      ],
    });
  }

  const orderPlan = resolveOrderConclusionPlan(
    delivery,
    outcome.status,
    outcome.hasDivergence,
    outcome.divergenceSummary,
    linkedOrder,
    allOrderNotes,
    allOrderDeliveries
  );

  const path = `deliveries/${delivery.id}`;

  const logSafeDiag = async (stepName: string, err: unknown) => {
    const firebaseCode =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as {code?: unknown}).code)
        : 'unknown';
    const firebaseMsg =
      err instanceof Error ? err.message : String(err ?? 'unknown');
    const payloadSummary = {
      status: deliveryUpdatePayload.status,
      deliveredAtLen: deliveryUpdatePayload.deliveredAt.length,
      receivedByLen: deliveryUpdatePayload.receivedBy.length,
      distributorIdValid: isStrictValidId(deliveryUpdatePayload.distributorId),
      distributorNameLen: deliveryUpdatePayload.distributorName.length,
      notesLen: deliveryUpdatePayload.notes.length,
      hasDivergence: deliveryUpdatePayload.hasDivergence,
      divergenceSummaryLen: deliveryUpdatePayload.divergenceSummary.length,
      overLimitAuthorized: deliveryUpdatePayload.overLimitAuthorized,
      overLimitJustificationLen:
        deliveryUpdatePayload.overLimitJustification.length,
      totalDeliveredQty: deliveryUpdatePayload.totalDeliveredQty,
      totalPendingQty: deliveryUpdatePayload.totalPendingQty,
      auditTrailLen: deliveryUpdatePayload.auditTrail.length,
      payloadKeys: Object.keys(deliveryUpdatePayload),
    };
    try {
      const serverSnap = await getDocFromServer(doc(db, 'deliveries', delivery.id));
      const serverData = serverSnap.exists()
        ? (serverSnap.data() as Record<string, unknown>)
        : (rawDeliverySnapshots.get(delivery.id) ?? null);
      const safeDiag = buildSafeDeliveryRuleDiagnostics(
        delivery.id,
        'recordDeliveryOutcome',
        stepName,
        serverData,
        deliveryUpdatePayload,
        itemsToUpdate.length,
        delivery
      );
      const fullDiag = diagnoseDeliveryAgainstRules(
        delivery.id,
        'recordDeliveryOutcome',
        stepName,
        serverData,
        delivery,
        deliveryUpdatePayload
      );
      const serverFacts = serverData
        ? {
            serverDocExists: serverSnap.exists(),
            serverStatus: String(serverData.status ?? ''),
            serverOwnerMatchesAuth: Boolean(
              auth.currentUser?.uid &&
                serverData.ownerId === auth.currentUser.uid
            ),
            serverTotalDispatchedQty: serverData.totalDispatchedQty ?? null,
            serverTotalDispatchedQtyType: classifySafeFieldType(
              serverData.totalDispatchedQty
            ),
            serverTotalDeliveredQty: serverData.totalDeliveredQty ?? null,
            serverTotalPendingQty: serverData.totalPendingQty ?? null,
            serverCorrectionCount: serverData.correctionCount ?? null,
            serverAuditTrailLen: Array.isArray(serverData.auditTrail)
              ? serverData.auditTrail.length
              : -1,
            serverAuditTrailFirstType:
              Array.isArray(serverData.auditTrail) &&
              serverData.auditTrail.length > 0
                ? classifySafeFieldType(serverData.auditTrail[0])
                : 'none',
            serverCreatedAtType: classifySafeFieldType(serverData.createdAt),
            serverUpdatedAtType: classifySafeFieldType(serverData.updatedAt),
            serverIsTestData: serverData.isTestData ?? null,
            immutableKeysInPayload: [
              'ownerId',
              'code',
              'deliveryNoteId',
              'orderId',
              'clientId',
              'createdAt',
              'isTestData',
            ].filter((k) => k in deliveryUpdatePayload),
          }
        : {serverDocExists: false};
      console.error('[Stage5-SafeDiag]', safeDiag);
      console.error('[Stage5.3-FullDiag]', fullDiag);
      console.error(
        '[Stage5.3-FullDiag-Summary]',
        JSON.stringify({
          step: stepName,
          deliveryId: delivery.id,
          firebaseCode,
          firebaseMsg,
          emailVerified: fullDiag.emailVerified,
          schemaCheck: fullDiag.schemaCheck,
          failedFields: fullDiag.failedFields,
          failedConclusionChecks: fullDiag.failedConclusionChecks,
          rawVsNormalizedDivergences: fullDiag.rawVsNormalizedDivergences,
          probableCause: fullDiag.probableCause,
          serverFacts,
          payloadSummary,
        })
      );
    } catch {
      const cachedRaw = rawDeliverySnapshots.get(delivery.id) ?? null;
      const fallbackDiag = cachedRaw
        ? diagnoseDeliveryAgainstRules(
            delivery.id,
            'recordDeliveryOutcome',
            stepName,
            cachedRaw,
            delivery,
            deliveryUpdatePayload
          )
        : null;
      console.error('[Stage5-SafeDiag]', {
        deliveryId: delivery.id,
        operation: 'recordDeliveryOutcome',
        step: stepName,
        failedRuleGroups: ['diagnostic_server_read_failed'],
        fallbackDiag,
      });
      console.error(
        '[Stage5.3-FullDiag-Summary]',
        JSON.stringify({
          step: stepName,
          deliveryId: delivery.id,
          firebaseCode,
          firebaseMsg,
          serverReadFailed: true,
          failedFields: fallbackDiag?.failedFields ?? null,
          failedConclusionChecks: fallbackDiag?.failedConclusionChecks ?? null,
          probableCause: fallbackDiag?.probableCause ?? null,
          payloadSummary,
        })
      );
    }
  };

  if (itemsToUpdate.length > 0) {
    try {
      for (let i = 0; i < itemsToUpdate.length; i += 10) {
        const chunk = itemsToUpdate.slice(i, i + 10);
        const batch = writeBatch(db);
        for (const item of chunk) {
          batch.update(doc(db, 'delivery_items', item.existing.id), {
            deliveredQty: item.deliveredQty,
            pendingQty: item.pendingQty,
            isRecorded: item.isRecorded,
            divergenceReason: item.divergenceReason,
            divergenceNotes: item.divergenceNotes,
            overLimitAuthorized: item.overLimitAuthorized,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    } catch (error) {
      console.error(
        '[Stage5.3-FullDiag-Summary]',
        JSON.stringify({
          step: 'delivery_items_update',
          deliveryId: delivery.id,
          itemsToUpdateCount: itemsToUpdate.length,
          errorMessage: error instanceof Error ? error.message : String(error),
        })
      );
      handleFirestoreError(error, OperationType.UPDATE, 'delivery_items');
    }
  }

  try {
    await updateDoc(doc(db, 'deliveries', delivery.id), deliveryUpdatePayload);
  } catch (error) {
    await logSafeDiag('deliveries_update', error);
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  if (orderPlan && linkedOrder) {
    const orderPath = `orders/${linkedOrder.id}`;
    try {
      if (linkedOrder.status === 'pronta_expedicao') {
        await updateDoc(doc(db, 'orders', linkedOrder.id), {
          status: 'em_distribuicao' as OrderStatus,
          hasDivergence: linkedOrder.hasDivergence,
          divergenceNote: linkedOrder.divergenceNote,
          updatedAt: serverTimestamp(),
        });
      }
      if (
        linkedOrder.status === 'em_distribuicao' ||
        linkedOrder.status === 'pronta_expedicao'
      ) {
        await updateDoc(doc(db, 'orders', linkedOrder.id), {
          status: orderPlan.targetStatus,
          hasDivergence: orderPlan.hasDivergence,
          divergenceNote: orderPlan.divergenceNote,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      console.error(
        '[Stage5.3-FullDiag-Summary]',
        JSON.stringify({
          step: 'orders_update',
          deliveryId: delivery.id,
          orderId: linkedOrder.id,
          existingOrderStatus: linkedOrder.status,
          targetOrderStatus: orderPlan.targetStatus,
          errorMessage: error instanceof Error ? error.message : String(error),
        })
      );
      handleFirestoreError(error, OperationType.UPDATE, orderPath);
    }
  }

  return outcome.status;
}

export async function interruptDelivery(
  delivery: DeliveryRecord,
  reason: string,
  notes: string,
  operatorName: string
): Promise<void> {
  if (!isDeliveryActive(delivery.status)) {
    throw new Error(
      'Apenas distribuições em preparação, em curso ou parciais podem ser interrompidas.'
    );
  }

  const err = validateDeliveryInterruptionInput(reason);
  if (err) {
    throw new Error(err);
  }

  const c = BLUEPRINT_CONSTRAINTS.delivery;
  const cleanReason = reason.trim().slice(0, c.interruptionMax);
  const cleanNotes = notes.trim().slice(0, c.notesMax);
  const cleanOp = operatorName.trim().slice(0, 120) || delivery.distributorName;
  const nowIso = new Date().toISOString();

  const nextTrail = appendAuditTrail(
    delivery.auditTrail,
    `${nowIso} · Distribuição interrompida por ${cleanOp}: ${cleanReason}`
  );

  const path = `deliveries/${delivery.id}`;
  try {
    await updateDoc(doc(db, 'deliveries', delivery.id), {
      status: 'distribuicao_interrompida' as DeliveryStatus,
      interruptionReason: cleanReason,
      notes: cleanNotes,
      auditTrail: nextTrail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function correctConcludedDelivery(
  delivery: DeliveryRecord,
  allDeliveryItems: DeliveryItemRecord[],
  rawInput: DeliveryCorrectionInput
): Promise<DeliveryStatus> {
  if (!isDeliveryConcluded(delivery.status)) {
    throw new Error(
      'Apenas entregas concluídas requerem procedimento de correção auditada.'
    );
  }

  if (
    allDeliveryItems.length === 0 ||
    rawInput.lines.some((l) => l.itemId.startsWith('pending_'))
  ) {
    throw new Error(
      'Os artigos da distribuição ainda estão a sincronizar com o servidor. Aguarde um instante e tente novamente.'
    );
  }

  const errs = validateDeliveryCorrectionInput(rawInput);
  const firstErr =
    errs.correctedBy ?? errs.correctionReason ?? errs.outcomeError;
  if (firstErr) {
    throw new Error(firstErr);
  }

  const c = BLUEPRINT_CONSTRAINTS.delivery;
  const cleanCorrectedBy = rawInput.correctedBy.trim().slice(0, c.distributorMax);
  const cleanCorrectionReason = rawInput.correctionReason
    .trim()
    .slice(0, c.justificationMax);
  const cleanDeliveredAt = rawInput.deliveredAt.trim().slice(0, 40);
  const cleanReceivedBy = rawInput.receivedBy.trim().slice(0, c.receivedByMax);
  const cleanNotes = rawInput.notes.trim().slice(0, c.notesMax);
  const cleanOverLimitAuth =
    Boolean(rawInput.overLimitAuthorized) ||
    rawInput.lines.some(
      (l) => normalizeProductionQty(l.deliveredQty, l.unit) > l.dispatchedQty
    );
  const cleanOverLimitJustification = cleanOverLimitAuth
    ? rawInput.overLimitJustification.trim().slice(0, c.justificationMax)
    : '';
  const nowIso = new Date().toISOString();

  const outcome = evaluateDeliveryOutcome(
    rawInput.lines,
    cleanOverLimitAuth,
    rawInput.mode
  );

  if (
    !Number.isFinite(outcome.totalDeliveredQty) ||
    !Number.isFinite(outcome.totalPendingQty)
  ) {
    throw new Error('Totais de entrega inválidos. Verifique as quantidades.');
  }

  if (
    outcome.totalDeliveredQty > delivery.totalDispatchedQty &&
    !cleanOverLimitAuth
  ) {
    throw new Error(
      'O total entregue excede o total expedido na distribuição. Ative a autorização excecional e registe a justificação.'
    );
  }

  const itemsToUpdate = computeChangedDeliveryItems(
    allDeliveryItems,
    rawInput.lines,
    rawInput.mode
  );

  const baseCorrectionCount = Number.isFinite(delivery.correctionCount)
    ? delivery.correctionCount
    : 0;
  const nextCorrectionCount = baseCorrectionCount + 1;

  const nextTrail = appendAuditTrail(
    delivery.auditTrail,
    `${nowIso} · Correção auditada #${nextCorrectionCount} por ${cleanCorrectedBy}: ${cleanCorrectionReason}`
  );

  const deliveryUpdatePayload = {
    status: outcome.status,
    deliveredAt: cleanDeliveredAt,
    receivedBy: cleanReceivedBy,
    notes: cleanNotes,
    hasDivergence: outcome.hasDivergence,
    divergenceSummary: outcome.divergenceSummary,
    overLimitAuthorized: cleanOverLimitAuth,
    overLimitJustification: cleanOverLimitJustification,
    totalDeliveredQty: outcome.totalDeliveredQty,
    totalPendingQty: outcome.totalPendingQty,
    correctionCount: nextCorrectionCount,
    lastCorrectedBy: cleanCorrectedBy,
    lastCorrectedAt: nowIso.slice(0, 40),
    lastCorrectionReason: cleanCorrectionReason,
    auditTrail: nextTrail,
    updatedAt: serverTimestamp(),
  };

  const path = `deliveries/${delivery.id}`;

  if (itemsToUpdate.length > 0) {
    try {
      for (let i = 0; i < itemsToUpdate.length; i += 5) {
        const chunk = itemsToUpdate.slice(i, i + 5);
        const batch = writeBatch(db);
        for (const item of chunk) {
          batch.update(doc(db, 'delivery_items', item.existing.id), {
            deliveredQty: item.deliveredQty,
            pendingQty: item.pendingQty,
            isRecorded: item.isRecorded,
            divergenceReason: item.divergenceReason,
            divergenceNotes: item.divergenceNotes,
            overLimitAuthorized: item.overLimitAuthorized,
            correctedBy: cleanCorrectedBy,
            correctedAt: nowIso.slice(0, 40),
            correctionReason: cleanCorrectionReason,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    } catch (error) {
      let serverDeliveryStatus = 'unknown';
      try {
        const snap = await getDocFromServer(doc(db, 'deliveries', delivery.id));
        if (snap.exists()) {
          serverDeliveryStatus = String(snap.data().status ?? 'missing');
        }
      } catch {
        serverDeliveryStatus = 'server_read_failed';
      }
      console.error(
        '[Stage5-CorrDiag]',
        JSON.stringify({
          step: 'delivery_items_update',
          deliveryId: delivery.id,
          firebaseCode:
            typeof error === 'object' && error !== null && 'code' in error
              ? String((error as {code?: unknown}).code)
              : 'unknown',
          firebaseMsg:
            error instanceof Error ? error.message : String(error ?? 'unknown'),
          emailVerified: auth.currentUser?.emailVerified === true,
          serverDeliveryStatus,
          itemsToUpdateCount: itemsToUpdate.length,
          itemDiagnostics: itemsToUpdate.map((item) => ({
            itemId: item.existing.id,
            ownerMatchesAuth: Boolean(
              auth.currentUser?.uid &&
                item.existing.ownerId === auth.currentUser.uid
            ),
            dispatchedQty: item.existing.dispatchedQty,
            deliveredQty: item.deliveredQty,
            pendingQty: item.pendingQty,
            isRecorded: item.isRecorded,
            divergenceReason: item.divergenceReason,
            divergenceNotesLen: item.divergenceNotes.length,
            overLimitAuthorized: item.overLimitAuthorized,
            correctedByLen: cleanCorrectedBy.length,
            correctedAtLen: nowIso.slice(0, 40).length,
            correctionReasonLen: cleanCorrectionReason.length,
          })),
        })
      );
      handleFirestoreError(error, OperationType.UPDATE, 'delivery_items');
    }
  }

  try {
    await updateDoc(doc(db, 'deliveries', delivery.id), deliveryUpdatePayload);
  } catch (error) {
    try {
      const serverSnap = await getDocFromServer(doc(db, 'deliveries', delivery.id));
      const serverData = serverSnap.exists()
        ? (serverSnap.data() as Record<string, unknown>)
        : (rawDeliverySnapshots.get(delivery.id) ?? null);
      const fullDiag = diagnoseDeliveryAgainstRules(
        delivery.id,
        'correctConcludedDelivery',
        'deliveries_update',
        serverData,
        delivery,
        deliveryUpdatePayload
      );
      console.error(
        '[Stage5-CorrDiag]',
        JSON.stringify({
          step: 'deliveries_update',
          deliveryId: delivery.id,
          firebaseCode:
            typeof error === 'object' && error !== null && 'code' in error
              ? String((error as {code?: unknown}).code)
              : 'unknown',
          firebaseMsg:
            error instanceof Error ? error.message : String(error ?? 'unknown'),
          emailVerified: fullDiag.emailVerified,
          schemaCheck: fullDiag.schemaCheck,
          failedFields: fullDiag.failedFields,
          failedConclusionChecks: fullDiag.failedConclusionChecks,
          serverFacts: serverData
            ? {
                serverDocExists: serverSnap.exists(),
                serverStatus: String(serverData.status ?? ''),
                serverCorrectionCount: serverData.correctionCount ?? null,
                serverAuditTrailLen: Array.isArray(serverData.auditTrail)
                  ? serverData.auditTrail.length
                  : -1,
                serverIsTestData: serverData.isTestData ?? null,
              }
            : {serverDocExists: false},
          payloadSummary: {
            status: deliveryUpdatePayload.status,
            deliveredAtLen: deliveryUpdatePayload.deliveredAt.length,
            receivedByLen: deliveryUpdatePayload.receivedBy.length,
            hasDivergence: deliveryUpdatePayload.hasDivergence,
            divergenceSummaryLen: deliveryUpdatePayload.divergenceSummary.length,
            overLimitAuthorized: deliveryUpdatePayload.overLimitAuthorized,
            overLimitJustificationLen:
              deliveryUpdatePayload.overLimitJustification.length,
            totalDeliveredQty: deliveryUpdatePayload.totalDeliveredQty,
            totalPendingQty: deliveryUpdatePayload.totalPendingQty,
            correctionCount: deliveryUpdatePayload.correctionCount,
            lastCorrectedByLen: deliveryUpdatePayload.lastCorrectedBy.length,
            lastCorrectedAtLen: deliveryUpdatePayload.lastCorrectedAt.length,
            lastCorrectionReasonLen:
              deliveryUpdatePayload.lastCorrectionReason.length,
            auditTrailLen: deliveryUpdatePayload.auditTrail.length,
            payloadKeys: Object.keys(deliveryUpdatePayload),
          },
        })
      );
    } catch {
      console.error(
        '[Stage5-CorrDiag]',
        JSON.stringify({
          step: 'deliveries_update',
          deliveryId: delivery.id,
          diagReadFailed: true,
          errorMessage: error instanceof Error ? error.message : String(error),
        })
      );
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  return outcome.status;
}

export {computeDashboardConferenceMetrics, computeDashboardDeliveryMetrics};

// --- Stage 6: Conferência e Devoluções ---

export function subscribeDeliveryConferences(
  ownerId: string,
  onData: (conferences: DeliveryConferenceRecord[]) => void,
  onError: ListenerErrorHandler
): Unsubscribe {
  const path = 'delivery_conferences';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: DeliveryConferenceRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          code: String(data.code ?? ''),
          deliveryId: String(data.deliveryId ?? ''),
          deliveryCode: String(data.deliveryCode ?? ''),
          deliveryNoteId: String(data.deliveryNoteId ?? ''),
          deliveryNoteCode: String(data.deliveryNoteCode ?? ''),
          orderId: String(data.orderId ?? ''),
          orderCode: String(data.orderCode ?? ''),
          clientId: String(data.clientId ?? ''),
          clientCode: String(data.clientCode ?? ''),
          clientName: String(data.clientName ?? ''),
          route: String(data.route ?? ''),
          orderDate: String(data.orderDate ?? ''),
          shift: data.shift === 'tarde' ? 'tarde' : 'manha',
          distributorName: String(data.distributorName ?? ''),
          deliveryStatusSnapshot:
            (data.deliveryStatusSnapshot as DeliveryStatus) ?? 'em_distribuicao',
          status:
            (data.status as Exclude<ConferenceStatus, 'pendente'>) ??
            'em_conferencia',
          responsibleName: String(data.responsibleName ?? ''),
          conferredAt: String(data.conferredAt ?? ''),
          notes: String(data.notes ?? ''),
          hasDivergence: Boolean(data.hasDivergence),
          divergenceSummary: String(data.divergenceSummary ?? ''),
          overLimitAuthorized: Boolean(data.overLimitAuthorized),
          overLimitJustification: String(data.overLimitJustification ?? ''),
          itemCount: Number(data.itemCount ?? 0),
          totalDispatchedQty: Number(data.totalDispatchedQty ?? 0),
          totalDeliveredQty: Number(data.totalDeliveredQty ?? 0),
          totalReturnedQty: Number(data.totalReturnedQty ?? 0),
          totalPendingQty: Number(data.totalPendingQty ?? 0),
          totalDifferenceQty: Number(data.totalDifferenceQty ?? 0),
          rectificationCount: Number(data.rectificationCount ?? 0),
          lastRectifiedBy: String(data.lastRectifiedBy ?? ''),
          lastRectifiedAt: String(data.lastRectifiedAt ?? ''),
          lastRectificationReason: String(data.lastRectificationReason ?? ''),
          auditTrail: Array.isArray(data.auditTrail)
            ? data.auditTrail.map(String)
            : [],
          isTestData: Boolean(data.isTestData),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      rows.sort((a, b) => {
        const dateCmp = b.orderDate.localeCompare(a.orderDate);
        return dateCmp !== 0 ? dateCmp : b.code.localeCompare(a.code, 'pt');
      });
      onData(rows);
    },
    (error) => {
      notifyListenerError(error, path, onError);
    }
  );
}

export function subscribeDeliveryConferenceItems(
  ownerId: string,
  onData: (items: DeliveryConferenceItemRecord[]) => void,
  onError: ListenerErrorHandler
): Unsubscribe {
  const path = 'delivery_conference_items';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: DeliveryConferenceItemRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          conferenceId: String(data.conferenceId ?? ''),
          deliveryId: String(data.deliveryId ?? ''),
          deliveryItemId: String(data.deliveryItemId ?? ''),
          orderId: String(data.orderId ?? ''),
          productId: String(data.productId ?? ''),
          internalCode: String(data.internalCode ?? ''),
          primaveraRef: String(data.primaveraRef ?? ''),
          productName: String(data.productName ?? ''),
          category: data.category,
          unit: data.unit,
          dispatchedQty: Number(data.dispatchedQty ?? 0),
          deliveredQty: Number(data.deliveredQty ?? 0),
          returnedQty: Number(data.returnedQty ?? 0),
          pendingQty: Number(data.pendingQty ?? 0),
          differenceQty: Number(data.differenceQty ?? 0),
          overLimitAuthorized: Boolean(data.overLimitAuthorized),
          divergenceReason: (data.divergenceReason ?? '') as
            | ''
            | ConferenceDivergenceReason,
          itemNotes: String(data.itemNotes ?? ''),
          rectifiedBy: String(data.rectifiedBy ?? ''),
          rectifiedAt: String(data.rectifiedAt ?? ''),
          rectificationReason: String(data.rectificationReason ?? ''),
          isTestData: Boolean(data.isTestData),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      rows.sort((a, b) => {
        const catCmp = a.category.localeCompare(b.category, 'pt');
        return catCmp !== 0
          ? catCmp
          : a.internalCode.localeCompare(b.internalCode, 'pt');
      });
      onData(rows);
    },
    (error) => {
      notifyListenerError(error, path, onError);
    }
  );
}

export function subscribeReturns(
  ownerId: string,
  onData: (returns: ReturnRecord[]) => void,
  onError: ListenerErrorHandler
): Unsubscribe {
  const path = 'returns';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: ReturnRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          code: String(data.code ?? ''),
          conferenceId: String(data.conferenceId ?? ''),
          deliveryId: String(data.deliveryId ?? ''),
          deliveryCode: String(data.deliveryCode ?? ''),
          deliveryNoteId: String(data.deliveryNoteId ?? ''),
          deliveryNoteCode: String(data.deliveryNoteCode ?? ''),
          orderId: String(data.orderId ?? ''),
          orderCode: String(data.orderCode ?? ''),
          clientId: String(data.clientId ?? ''),
          clientCode: String(data.clientCode ?? ''),
          clientName: String(data.clientName ?? ''),
          route: String(data.route ?? ''),
          status: (data.status === 'retificada'
            ? 'retificada'
            : 'ativa') as ReturnStatus,
          reason: (data.reason as ReturnReason) ?? 'cliente_recusou',
          returnedAt: String(data.returnedAt ?? ''),
          responsibleName: String(data.responsibleName ?? ''),
          notes: String(data.notes ?? ''),
          itemCount: Number(data.itemCount ?? 0),
          totalReturnedQty: Number(data.totalReturnedQty ?? 0),
          productSummary: String(data.productSummary ?? ''),
          rectificationCount: Number(data.rectificationCount ?? 0),
          lastRectifiedBy: String(data.lastRectifiedBy ?? ''),
          lastRectifiedAt: String(data.lastRectifiedAt ?? ''),
          lastRectificationReason: String(data.lastRectificationReason ?? ''),
          auditTrail: Array.isArray(data.auditTrail)
            ? data.auditTrail.map(String)
            : [],
          isTestData: Boolean(data.isTestData),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      rows.sort((a, b) => {
        const dateCmp = b.returnedAt.localeCompare(a.returnedAt);
        return dateCmp !== 0 ? dateCmp : b.code.localeCompare(a.code, 'pt');
      });
      onData(rows);
    },
    (error) => {
      notifyListenerError(error, path, onError);
    }
  );
}

export function subscribeReturnItems(
  ownerId: string,
  onData: (items: ReturnItemRecord[]) => void,
  onError: ListenerErrorHandler
): Unsubscribe {
  const path = 'return_items';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: ReturnItemRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          returnId: String(data.returnId ?? ''),
          deliveryId: String(data.deliveryId ?? ''),
          deliveryItemId: String(data.deliveryItemId ?? ''),
          productId: String(data.productId ?? ''),
          internalCode: String(data.internalCode ?? ''),
          primaveraRef: String(data.primaveraRef ?? ''),
          productName: String(data.productName ?? ''),
          category: data.category,
          unit: data.unit,
          dispatchedQty: Number(data.dispatchedQty ?? 0),
          returnedQty: Number(data.returnedQty ?? 0),
          reason: (data.reason as ReturnReason) ?? 'cliente_recusou',
          itemNotes: String(data.itemNotes ?? ''),
          overLimitAuthorized: Boolean(data.overLimitAuthorized),
          rectifiedBy: String(data.rectifiedBy ?? ''),
          rectifiedAt: String(data.rectifiedAt ?? ''),
          rectificationReason: String(data.rectificationReason ?? ''),
          isTestData: Boolean(data.isTestData),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      onData(rows);
    },
    (error) => {
      notifyListenerError(error, path, onError);
    }
  );
}

function resolveConferenceOverLimit(rawInput: ConferenceSaveInput): {
  overLimitAuthorized: boolean;
  overLimitJustification: string;
} {
  const c = BLUEPRINT_CONSTRAINTS.conference;
  const lineOver = rawInput.lines.some((l) => {
    const d = normalizeProductionQty(l.deliveredQty, l.unit);
    const r = normalizeProductionQty(l.returnedQty, l.unit);
    return (
      d > l.dispatchedQty ||
      r > l.dispatchedQty ||
      Math.round((d + r) * 100) / 100 > l.dispatchedQty ||
      l.overLimitAuthorized
    );
  });
  const overLimitAuthorized = Boolean(rawInput.overLimitAuthorized) || lineOver;
  return {
    overLimitAuthorized,
    overLimitJustification: overLimitAuthorized
      ? rawInput.overLimitJustification.trim().slice(0, c.justificationMax)
      : '',
  };
}

export async function saveOrConfirmConference(
  ownerId: string,
  delivery: DeliveryRecord,
  existingConference: DeliveryConferenceRecord | null,
  allConferenceItems: DeliveryConferenceItemRecord[],
  rawInput: ConferenceSaveInput,
  mode: 'draft' | 'confirm',
  existingConferences: DeliveryConferenceRecord[],
  operatorName: string
): Promise<{conferenceId: string; status: Exclude<ConferenceStatus, 'pendente'>}> {
  if (
    existingConference &&
    isConferenceConfirmed(existingConference.status)
  ) {
    throw new Error(
      'Esta conferência já foi confirmada. Utilize o procedimento de retificação auditada para alterar quantidades.'
    );
  }

  const clean = sanitizeConferenceSaveInput(rawInput);
  const errs = validateConferenceInput(
    clean,
    mode,
    delivery.status,
    existingConferences.map((c) => ({id: c.id, code: c.code})),
    existingConference?.id
  );
  const firstErr = Object.values(errs).find(Boolean);
  if (firstErr) {
    throw new Error(firstErr);
  }

  const {overLimitAuthorized, overLimitJustification} =
    resolveConferenceOverLimit(clean);
  const outcome = evaluateConferenceOutcome(
    clean.lines,
    overLimitAuthorized,
    mode
  );

  const nowIso = new Date().toISOString();
  const cleanOp =
    operatorName.trim().slice(0, 120) ||
    clean.responsibleName ||
    'Operador';
  const cleanResponsible = clean.responsibleName.slice(0, 120);
  const cleanConferredAt = clean.conferredAt.slice(0, 40);

  if (!existingConference) {
    const conferenceId = generateSafeDocId('conf');
    const confPath = `delivery_conferences/${conferenceId}`;
    const actionLabel =
      mode === 'confirm'
        ? outcome.status === 'com_divergencia'
          ? 'Conferência confirmada com divergência'
          : 'Conferência confirmada sem divergências'
        : 'Rascunho de conferência guardado';

    const auditEntry = `${nowIso} · ${actionLabel} por ${cleanResponsible || cleanOp} · Entregue: ${outcome.totalDeliveredQty} · Devolvido: ${outcome.totalReturnedQty}`.slice(
      0,
      400
    );

    const confPayload = {
      ownerId,
      code: clean.code,
      deliveryId: delivery.id,
      deliveryCode: delivery.code.slice(0, 32),
      deliveryNoteId: delivery.deliveryNoteId,
      deliveryNoteCode: delivery.deliveryNoteCode.slice(0, 32),
      orderId: delivery.orderId,
      orderCode: delivery.orderCode.slice(0, 32),
      clientId: delivery.clientId,
      clientCode: delivery.clientCode.slice(0, 32),
      clientName: delivery.clientName.slice(0, 120),
      route: delivery.route.slice(0, 60),
      orderDate: delivery.orderDate,
      shift: delivery.shift,
      distributorName: delivery.distributorName.slice(0, 120),
      deliveryStatusSnapshot: delivery.status,
      status: outcome.status,
      responsibleName: cleanResponsible,
      conferredAt: cleanConferredAt,
      notes: clean.notes,
      hasDivergence: outcome.hasDivergence,
      divergenceSummary: outcome.divergenceSummary,
      overLimitAuthorized,
      overLimitJustification,
      itemCount: clean.lines.length,
      totalDispatchedQty: outcome.totalDispatchedQty,
      totalDeliveredQty: outcome.totalDeliveredQty,
      totalReturnedQty: outcome.totalReturnedQty,
      totalPendingQty: outcome.totalPendingQty,
      totalDifferenceQty: outcome.totalDifferenceQty,
      rectificationCount: 0,
      lastRectifiedBy: '',
      lastRectifiedAt: '',
      lastRectificationReason: '',
      auditTrail: [auditEntry],
      isTestData: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const buildItemPayload = (line: ConferenceLineInput) => {
      const calc = computeConferenceLineQuantities(
        line.dispatchedQty,
        line.deliveredQty,
        line.returnedQty
      );
      const lineOver =
        calc.deliveredQty > calc.dispatchedQty ||
        calc.returnedQty > calc.dispatchedQty ||
        Math.round((calc.deliveredQty + calc.returnedQty) * 100) / 100 >
          calc.dispatchedQty ||
        line.overLimitAuthorized;
      return {
        ownerId,
        conferenceId,
        deliveryId: delivery.id,
        deliveryItemId: line.deliveryItemId.slice(0, 128),
        orderId: delivery.orderId,
        productId: line.productId,
        internalCode: line.internalCode.slice(0, 32),
        primaveraRef: line.primaveraRef.slice(0, 40),
        productName: line.productName.slice(0, 120),
        category: line.category,
        unit: line.unit,
        dispatchedQty: calc.dispatchedQty,
        deliveredQty: calc.deliveredQty,
        returnedQty: calc.returnedQty,
        pendingQty: calc.pendingQty,
        differenceQty: calc.differenceQty,
        overLimitAuthorized: lineOver,
        divergenceReason: line.divergenceReason,
        itemNotes: line.itemNotes,
        rectifiedBy: '',
        rectifiedAt: '',
        rectificationReason: '',
        isTestData: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
    };

    if (clean.lines.length <= 5) {
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'delivery_conferences', conferenceId), confPayload);
        for (const line of clean.lines) {
          const itemId = generateSafeDocId('ci');
          batch.set(
            doc(db, 'delivery_conference_items', itemId),
            buildItemPayload(line)
          );
        }
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, confPath);
      }
    } else {
      try {
        await setDoc(doc(db, 'delivery_conferences', conferenceId), confPayload);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, confPath);
      }
      try {
        for (let i = 0; i < clean.lines.length; i += 5) {
          const chunk = clean.lines.slice(i, i + 5);
          const batch = writeBatch(db);
          for (const line of chunk) {
            const itemId = generateSafeDocId('ci');
            batch.set(
              doc(db, 'delivery_conference_items', itemId),
              buildItemPayload(line)
            );
          }
          await batch.commit();
        }
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.CREATE,
          'delivery_conference_items'
        );
      }
    }

    return {conferenceId, status: outcome.status};
  }

  // Updating an existing draft conference (`em_conferencia`)
  const existingByDeliveryItemId = new Map(
    allConferenceItems.map((it) => [it.deliveryItemId, it])
  );
  const existingById = new Map(allConferenceItems.map((it) => [it.id, it]));

  const itemsToUpdate = clean.lines
    .map((line) => {
      const existing =
        (line.conferenceItemId
          ? existingById.get(line.conferenceItemId)
          : undefined) ?? existingByDeliveryItemId.get(line.deliveryItemId);
      if (!existing) return null;
      const calc = computeConferenceLineQuantities(
        existing.dispatchedQty,
        line.deliveredQty,
        line.returnedQty
      );
      const lineOver =
        calc.deliveredQty > calc.dispatchedQty ||
        calc.returnedQty > calc.dispatchedQty ||
        Math.round((calc.deliveredQty + calc.returnedQty) * 100) / 100 >
          calc.dispatchedQty ||
        line.overLimitAuthorized;
      const changed =
        calc.deliveredQty !== existing.deliveredQty ||
        calc.returnedQty !== existing.returnedQty ||
        calc.pendingQty !== existing.pendingQty ||
        calc.differenceQty !== existing.differenceQty ||
        lineOver !== existing.overLimitAuthorized ||
        line.divergenceReason !== existing.divergenceReason ||
        line.itemNotes !== existing.itemNotes;
      if (!changed) return null;
      return {
        existing,
        calc,
        lineOver,
        divergenceReason: line.divergenceReason,
        itemNotes: line.itemNotes,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (itemsToUpdate.length > 0) {
    try {
      for (let i = 0; i < itemsToUpdate.length; i += 6) {
        const chunk = itemsToUpdate.slice(i, i + 6);
        const batch = writeBatch(db);
        for (const item of chunk) {
          batch.update(doc(db, 'delivery_conference_items', item.existing.id), {
            deliveredQty: item.calc.deliveredQty,
            returnedQty: item.calc.returnedQty,
            pendingQty: item.calc.pendingQty,
            differenceQty: item.calc.differenceQty,
            overLimitAuthorized: item.lineOver,
            divergenceReason: item.divergenceReason,
            itemNotes: item.itemNotes,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.UPDATE,
        'delivery_conference_items'
      );
    }
  }

  const actionLabel =
    mode === 'confirm'
      ? outcome.status === 'com_divergencia'
        ? 'Conferência confirmada com divergência'
        : 'Conferência confirmada sem divergências'
      : 'Rascunho de conferência atualizado';
  const nextTrail = appendAuditTrail(
    existingConference.auditTrail,
    `${nowIso} · ${actionLabel} por ${cleanResponsible || cleanOp} · Entregue: ${outcome.totalDeliveredQty} · Devolvido: ${outcome.totalReturnedQty}`
  );

  const confPath = `delivery_conferences/${existingConference.id}`;
  const updatePayload: Record<string, unknown> = {
    deliveryStatusSnapshot: delivery.status,
    responsibleName: cleanResponsible,
    conferredAt: cleanConferredAt,
    notes: clean.notes,
    hasDivergence: outcome.hasDivergence,
    divergenceSummary: outcome.divergenceSummary,
    overLimitAuthorized,
    overLimitJustification,
    totalDeliveredQty: outcome.totalDeliveredQty,
    totalReturnedQty: outcome.totalReturnedQty,
    totalPendingQty: outcome.totalPendingQty,
    totalDifferenceQty: outcome.totalDifferenceQty,
    auditTrail: nextTrail,
    updatedAt: serverTimestamp(),
  };

  if (mode === 'confirm') {
    updatePayload.status = outcome.status;
  }

  try {
    await updateDoc(
      doc(db, 'delivery_conferences', existingConference.id),
      updatePayload
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, confPath);
  }

  return {conferenceId: existingConference.id, status: outcome.status};
}

export async function rectifyDeliveryConference(
  conference: DeliveryConferenceRecord,
  allConferenceItems: DeliveryConferenceItemRecord[],
  delivery: DeliveryRecord,
  rawInput: ConferenceRectifyInput,
  existingConferences: DeliveryConferenceRecord[]
): Promise<Exclude<ConferenceStatus, 'pendente'>> {
  if (!isConferenceConfirmed(conference.status)) {
    throw new Error(
      'Apenas conferências já confirmadas requerem retificação auditada.'
    );
  }

  const clean = sanitizeConferenceSaveInput(rawInput);
  const c = BLUEPRINT_CONSTRAINTS.conference;
  const cleanRectifiedBy = rawInput.rectifiedBy.trim().slice(0, c.responsibleMax);
  const cleanRectificationReason = rawInput.rectificationReason
    .trim()
    .slice(0, c.justificationMax);

  const errs = validateConferenceRectifyInput(
    {
      ...clean,
      rectifiedBy: cleanRectifiedBy,
      rectificationReason: cleanRectificationReason,
    },
    delivery.status,
    existingConferences.map((item) => ({id: item.id, code: item.code})),
    conference.id
  );
  const firstErr = Object.values(errs).find(Boolean);
  if (firstErr) {
    throw new Error(firstErr);
  }

  const {overLimitAuthorized, overLimitJustification} =
    resolveConferenceOverLimit(clean);
  const outcome = evaluateConferenceOutcome(
    clean.lines,
    overLimitAuthorized,
    'rectify'
  );

  const nowIso = new Date().toISOString();
  const existingByDeliveryItemId = new Map(
    allConferenceItems.map((it) => [it.deliveryItemId, it])
  );
  const existingById = new Map(allConferenceItems.map((it) => [it.id, it]));

  const itemsToUpdate = clean.lines
    .map((line) => {
      const existing =
        (line.conferenceItemId
          ? existingById.get(line.conferenceItemId)
          : undefined) ?? existingByDeliveryItemId.get(line.deliveryItemId);
      if (!existing) return null;
      const calc = computeConferenceLineQuantities(
        existing.dispatchedQty,
        line.deliveredQty,
        line.returnedQty
      );
      const lineOver =
        calc.deliveredQty > calc.dispatchedQty ||
        calc.returnedQty > calc.dispatchedQty ||
        Math.round((calc.deliveredQty + calc.returnedQty) * 100) / 100 >
          calc.dispatchedQty ||
        line.overLimitAuthorized;
      const changed =
        calc.deliveredQty !== existing.deliveredQty ||
        calc.returnedQty !== existing.returnedQty ||
        calc.pendingQty !== existing.pendingQty ||
        calc.differenceQty !== existing.differenceQty ||
        lineOver !== existing.overLimitAuthorized ||
        line.divergenceReason !== existing.divergenceReason ||
        line.itemNotes !== existing.itemNotes;
      if (!changed) return null;
      return {
        existing,
        calc,
        lineOver,
        divergenceReason: line.divergenceReason,
        itemNotes: line.itemNotes,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (itemsToUpdate.length > 0) {
    try {
      for (let i = 0; i < itemsToUpdate.length; i += 6) {
        const chunk = itemsToUpdate.slice(i, i + 6);
        const batch = writeBatch(db);
        for (const item of chunk) {
          batch.update(doc(db, 'delivery_conference_items', item.existing.id), {
            deliveredQty: item.calc.deliveredQty,
            returnedQty: item.calc.returnedQty,
            pendingQty: item.calc.pendingQty,
            differenceQty: item.calc.differenceQty,
            overLimitAuthorized: item.lineOver,
            divergenceReason: item.divergenceReason,
            itemNotes: item.itemNotes,
            rectifiedBy: cleanRectifiedBy,
            rectifiedAt: nowIso.slice(0, 40),
            rectificationReason: cleanRectificationReason,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.UPDATE,
        'delivery_conference_items'
      );
    }
  }

  const nextTrail = appendAuditTrail(
    conference.auditTrail,
    `${nowIso} · Retificação #${conference.rectificationCount + 1} por ${cleanRectifiedBy}: ${cleanRectificationReason}`
  );

  const confPath = `delivery_conferences/${conference.id}`;
  try {
    await updateDoc(doc(db, 'delivery_conferences', conference.id), {
      deliveryStatusSnapshot: delivery.status,
      status: 'retificada',
      responsibleName: clean.responsibleName.slice(0, 120),
      conferredAt: clean.conferredAt.slice(0, 40),
      notes: clean.notes,
      hasDivergence: outcome.hasDivergence,
      divergenceSummary: outcome.divergenceSummary,
      overLimitAuthorized,
      overLimitJustification,
      totalDeliveredQty: outcome.totalDeliveredQty,
      totalReturnedQty: outcome.totalReturnedQty,
      totalPendingQty: outcome.totalPendingQty,
      totalDifferenceQty: outcome.totalDifferenceQty,
      rectificationCount: conference.rectificationCount + 1,
      lastRectifiedBy: cleanRectifiedBy,
      lastRectifiedAt: nowIso.slice(0, 40),
      lastRectificationReason: cleanRectificationReason,
      auditTrail: nextTrail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, confPath);
  }

  return 'retificada';
}

export async function createReturnWithItems(
  ownerId: string,
  delivery: DeliveryRecord,
  rawInput: ReturnCreateInput,
  existingReturns: ReturnRecord[]
): Promise<string> {
  const clean = sanitizeReturnCreateInput(rawInput);
  const errs = validateReturnCreateInput(
    clean,
    existingReturns.map((r) => ({id: r.id, code: r.code}))
  );
  const firstErr = Object.values(errs).find(Boolean);
  if (firstErr) {
    throw new Error(firstErr);
  }

  const activeLines = clean.lines.filter((l) => l.returnedQty > 0);
  const totalReturnedQty =
    Math.round(
      activeLines.reduce((sum, l) => sum + l.returnedQty, 0) * 100
    ) / 100;

  const productSummary = activeLines
    .map((l) => `${l.productName} (${formatProductionQty(l.returnedQty)} ${l.unit})`)
    .join(', ')
    .slice(0, 300);

  const returnId = generateSafeDocId('ret');
  const returnPath = `returns/${returnId}`;
  const nowIso = new Date().toISOString();

  const auditEntry = `${nowIso} · Devolução ${clean.code} registada por ${clean.responsibleName} · Motivo: ${clean.reason} · Total devolvido: ${totalReturnedQty}`.slice(
    0,
    400
  );

  const returnPayload = {
    ownerId,
    code: clean.code,
    conferenceId: clean.conferenceId,
    deliveryId: delivery.id,
    deliveryCode: delivery.code.slice(0, 32),
    deliveryNoteId: delivery.deliveryNoteId,
    deliveryNoteCode: delivery.deliveryNoteCode.slice(0, 32),
    orderId: delivery.orderId,
    orderCode: delivery.orderCode.slice(0, 32),
    clientId: delivery.clientId,
    clientCode: delivery.clientCode.slice(0, 32),
    clientName: delivery.clientName.slice(0, 120),
    route: delivery.route.slice(0, 60),
    status: 'ativa',
    reason: clean.reason,
    returnedAt: clean.returnedAt,
    responsibleName: clean.responsibleName,
    notes: clean.notes,
    itemCount: activeLines.length,
    totalReturnedQty,
    productSummary,
    rectificationCount: 0,
    lastRectifiedBy: '',
    lastRectifiedAt: '',
    lastRectificationReason: '',
    auditTrail: [auditEntry],
    isTestData: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const buildItemPayload = (line: ReturnCreateInput['lines'][number]) => {
    const cleanDispatched = Math.max(
      0,
      Math.round((Number.isFinite(line.dispatchedQty) ? line.dispatchedQty : 0) * 100) /
        100
    );
    const cleanReturned = normalizeProductionQty(line.returnedQty, line.unit);
    return {
      ownerId,
      returnId,
      deliveryId: delivery.id,
      deliveryItemId: line.deliveryItemId.slice(0, 128),
      productId: line.productId,
      internalCode: line.internalCode.slice(0, 32),
      primaveraRef: line.primaveraRef.slice(0, 40),
      productName: line.productName.slice(0, 120),
      category: line.category,
      unit: line.unit,
      dispatchedQty: cleanDispatched,
      returnedQty: cleanReturned,
      reason: clean.reason,
      itemNotes: line.itemNotes,
      overLimitAuthorized:
        cleanReturned > cleanDispatched ||
        Boolean(clean.overLimitAuthorized) ||
        Boolean(line.overLimitAuthorized),
      rectifiedBy: '',
      rectifiedAt: '',
      rectificationReason: '',
      isTestData: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
  };

  if (activeLines.length <= 5) {
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'returns', returnId), returnPayload);
      for (const line of activeLines) {
        const itemId = generateSafeDocId('ri');
        batch.set(doc(db, 'return_items', itemId), buildItemPayload(line));
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, returnPath);
    }
  } else {
    try {
      await setDoc(doc(db, 'returns', returnId), returnPayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, returnPath);
    }
    try {
      for (let i = 0; i < activeLines.length; i += 5) {
        const chunk = activeLines.slice(i, i + 5);
        const batch = writeBatch(db);
        for (const line of chunk) {
          const itemId = generateSafeDocId('ri');
          batch.set(doc(db, 'return_items', itemId), buildItemPayload(line));
        }
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'return_items');
    }
  }

  return returnId;
}

export async function rectifyReturnWithItems(
  existingReturn: ReturnRecord,
  allReturnItems: ReturnItemRecord[],
  rawInput: ReturnRectifyInput
): Promise<ReturnStatus> {
  const clean = sanitizeReturnRectifyInput(rawInput);
  const errs = validateReturnRectifyInput(clean);
  const firstErr = Object.values(errs).find(Boolean);
  if (firstErr) {
    throw new Error(firstErr);
  }

  const activeLines = clean.lines.filter((l) => l.returnedQty > 0);
  const totalReturnedQty =
    Math.round(
      activeLines.reduce((sum, l) => sum + l.returnedQty, 0) * 100
    ) / 100;

  const productSummary = activeLines
    .map((l) => `${l.productName} (${formatProductionQty(l.returnedQty)} ${l.unit})`)
    .join(', ')
    .slice(0, 300);

  const scopedExistingItems = allReturnItems.filter(
    (it) => it.returnId === existingReturn.id
  );
  const existingById = new Map(scopedExistingItems.map((it) => [it.id, it]));
  const existingByDeliveryItemId = new Map(
    scopedExistingItems.map((it) => [it.deliveryItemId, it])
  );

  let serverReturnData: Record<string, unknown> | null = null;
  try {
    const preSnap = await getDocFromServer(doc(db, 'returns', existingReturn.id));
    if (preSnap.exists()) {
      serverReturnData = preSnap.data() as Record<string, unknown>;
    }
  } catch {
    serverReturnData = null;
  }

  const nowIso = new Date().toISOString();
  const rectifiedAtIso = nowIso.slice(0, 40);
  const currentServerCount =
    serverReturnData && typeof serverReturnData.rectificationCount === 'number' && Number.isFinite(serverReturnData.rectificationCount)
      ? serverReturnData.rectificationCount
      : serverReturnData && !('rectificationCount' in serverReturnData)
        ? 0
        : Number.isFinite(existingReturn.rectificationCount)
          ? existingReturn.rectificationCount
          : 0;
  const nextCount = currentServerCount + 1;

  const itemsToUpdate: Array<{
    existing: ReturnItemRecord;
    payload: Record<string, unknown>;
  }> = [];
  const itemsToCreate: Array<{
    itemId: string;
    payload: Record<string, unknown>;
  }> = [];

  for (const line of clean.lines) {
    const cleanReturned = normalizeProductionQty(line.returnedQty, line.unit);
    const matchedExisting =
      (line.returnItemId ? existingById.get(line.returnItemId) : undefined) ??
      existingByDeliveryItemId.get(line.deliveryItemId);

    if (matchedExisting) {
      const cleanDispatched = matchedExisting.dispatchedQty;
      const lineOver =
        cleanReturned > cleanDispatched ||
        (cleanReturned > 0 &&
          (Boolean(clean.overLimitAuthorized) ||
            Boolean(line.overLimitAuthorized)));
      const changed =
        cleanReturned !== matchedExisting.returnedQty ||
        clean.reason !== matchedExisting.reason ||
        line.itemNotes !== matchedExisting.itemNotes ||
        lineOver !== matchedExisting.overLimitAuthorized;

      if (changed) {
        itemsToUpdate.push({
          existing: matchedExisting,
          payload: {
            returnedQty: cleanReturned,
            reason: clean.reason,
            itemNotes: line.itemNotes,
            overLimitAuthorized: lineOver,
            rectifiedBy: clean.rectifiedBy,
            rectifiedAt: rectifiedAtIso,
            rectificationReason: clean.rectificationReason,
            updatedAt: serverTimestamp(),
          },
        });
      }
    } else if (cleanReturned > 0) {
      const cleanDispatched = Math.max(
        0,
        Math.round(
          (Number.isFinite(line.dispatchedQty) ? line.dispatchedQty : 0) * 100
        ) / 100
      );
      const lineOver =
        cleanReturned > cleanDispatched ||
        Boolean(clean.overLimitAuthorized) ||
        Boolean(line.overLimitAuthorized);
      itemsToCreate.push({
        itemId: generateSafeDocId('ri'),
        payload: {
          ownerId: existingReturn.ownerId,
          returnId: existingReturn.id,
          deliveryId: existingReturn.deliveryId,
          deliveryItemId: line.deliveryItemId.slice(0, 128),
          productId: line.productId,
          internalCode: line.internalCode.slice(0, 32),
          primaveraRef: line.primaveraRef.slice(0, 40),
          productName: line.productName.slice(0, 120),
          category: line.category,
          unit: line.unit,
          dispatchedQty: cleanDispatched,
          returnedQty: cleanReturned,
          reason: clean.reason,
          itemNotes: line.itemNotes,
          overLimitAuthorized: lineOver,
          rectifiedBy: clean.rectifiedBy,
          rectifiedAt: rectifiedAtIso,
          rectificationReason: clean.rectificationReason,
          isTestData: existingReturn.isTestData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
    }
  }

  const overLimitNote =
    clean.overLimitAuthorized && clean.overLimitJustification
      ? ` · Aut. excecional: ${clean.overLimitJustification}`
      : '';
  const serverAuditTrail =
    serverReturnData && Array.isArray(serverReturnData.auditTrail)
      ? serverReturnData.auditTrail.map(String)
      : existingReturn.auditTrail ?? [];
  const nextTrail = appendAuditTrail(
    serverAuditTrail,
    `${nowIso} · Retificação #${nextCount} por ${clean.rectifiedBy}: ${clean.rectificationReason} · Total devolvido: ${totalReturnedQty}${overLimitNote}`
  );

  const returnPath = `returns/${existingReturn.id}`;
  const returnUpdatePayload = {
    status: 'retificada',
    reason: clean.reason,
    returnedAt: clean.returnedAt,
    responsibleName: clean.responsibleName,
    notes: clean.notes,
    itemCount: activeLines.length,
    totalReturnedQty,
    productSummary,
    rectificationCount: nextCount,
    lastRectifiedBy: clean.rectifiedBy,
    lastRectifiedAt: rectifiedAtIso,
    lastRectificationReason: clean.rectificationReason,
    auditTrail: nextTrail,
    updatedAt: serverTimestamp(),
  };

  const buildAndLogSafeReturnRectifyDiag = async (
    stepName: string,
    err: unknown
  ): Promise<string> => {
    const firebaseCode =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as {code?: unknown}).code)
        : 'unknown';
    const firebaseMsg =
      err instanceof Error ? err.message : String(err ?? 'unknown');
    let serverData: Record<string, unknown> | null = serverReturnData;
    let serverReadFailed = false;
    try {
      const snap = await getDocFromServer(doc(db, 'returns', existingReturn.id));
      serverData = snap.exists() ? (snap.data() as Record<string, unknown>) : null;
    } catch {
      serverReadFailed = true;
    }

    const expectedReturnKeys = [
      'ownerId', 'code', 'conferenceId', 'deliveryId', 'deliveryCode',
      'deliveryNoteId', 'deliveryNoteCode', 'orderId', 'orderCode',
      'clientId', 'clientCode', 'clientName', 'route', 'status', 'reason',
      'returnedAt', 'responsibleName', 'notes', 'itemCount',
      'totalReturnedQty', 'productSummary', 'rectificationCount',
      'lastRectifiedBy', 'lastRectifiedAt', 'lastRectificationReason',
      'auditTrail', 'isTestData', 'createdAt', 'updatedAt',
    ];
    const mergedForCheck: Record<string, unknown> = {
      ...(serverData ?? {}),
      ...returnUpdatePayload,
    };
    const missingReturnKeys = expectedReturnKeys.filter((k) => !(k in mergedForCheck));
    const extraReturnKeys = Object.keys(mergedForCheck).filter(
      (k) => !expectedReturnKeys.includes(k)
    );
    const failedRuleChecks: string[] = [];
    if (missingReturnKeys.length > 0) {
      failedRuleChecks.push(`missingKeys:${missingReturnKeys.join(',')}`);
    }
    if (extraReturnKeys.length > 0) {
      failedRuleChecks.push(`extraKeys:${extraReturnKeys.join(',')}`);
    }
    if (serverData) {
      if (serverData.ownerId !== auth.currentUser?.uid) failedRuleChecks.push('ownerMismatch');
      if (typeof serverData.clientName !== 'string' || serverData.clientName.length < 2) {
        failedRuleChecks.push(`badClientName:${classifySafeFieldType(serverData.clientName)}`);
      }
      if (typeof serverData.route !== 'string' || serverData.route.length < 2) {
        failedRuleChecks.push(`badRoute:${classifySafeFieldType(serverData.route)}`);
      }
      if (typeof serverData.conferenceId !== 'string' && 'conferenceId' in serverData) {
        failedRuleChecks.push(`badConferenceId:${classifySafeFieldType(serverData.conferenceId)}`);
      }
      if (!isRealFirestoreTimestamp(serverData.createdAt)) {
        failedRuleChecks.push(`badCreatedAt:${classifySafeFieldType(serverData.createdAt)}`);
      }
      if (typeof serverData.isTestData !== 'boolean') {
        failedRuleChecks.push(`badIsTestData:${classifySafeFieldType(serverData.isTestData)}`);
      }
    }

    const diagPayload = {
      step: stepName,
      returnId: existingReturn.id,
      firebaseCode,
      firebaseMsg,
      emailVerified: auth.currentUser?.emailVerified === true,
      serverReadFailed,
      itemsToUpdateCount: itemsToUpdate.length,
      itemsToCreateCount: itemsToCreate.length,
      failedRuleChecks,
      serverFacts: serverData
        ? {
            serverDocExists: true,
            serverKeysCount: Object.keys(serverData).length,
            serverKeys: Object.keys(serverData),
            serverStatus: String(serverData.status ?? 'missing'),
            serverHasAuditTrail: Array.isArray(serverData.auditTrail),
            serverAuditTrailLen: Array.isArray(serverData.auditTrail)
              ? serverData.auditTrail.length
              : -1,
            serverRectificationCount: serverData.rectificationCount ?? 'missing',
            serverOwnerMatchesAuth: Boolean(
              auth.currentUser?.uid && serverData.ownerId === auth.currentUser.uid
            ),
            serverConferenceIdLen:
              typeof serverData.conferenceId === 'string'
                ? serverData.conferenceId.length
                : classifySafeFieldType(serverData.conferenceId),
            serverIsTestData: serverData.isTestData ?? null,
          }
        : {serverDocExists: false},
      payloadSummary: {
        status: returnUpdatePayload.status,
        reason: returnUpdatePayload.reason,
        returnedAtLen: String(returnUpdatePayload.returnedAt).length,
        responsibleNameLen: String(returnUpdatePayload.responsibleName).length,
        notesLen: String(returnUpdatePayload.notes).length,
        itemCount: returnUpdatePayload.itemCount,
        totalReturnedQty: returnUpdatePayload.totalReturnedQty,
        productSummaryLen: String(returnUpdatePayload.productSummary).length,
        rectificationCount: returnUpdatePayload.rectificationCount,
        lastRectifiedByLen: String(returnUpdatePayload.lastRectifiedBy).length,
        lastRectifiedAtLen: String(returnUpdatePayload.lastRectifiedAt).length,
        lastRectificationReasonLen: String(
          returnUpdatePayload.lastRectificationReason
        ).length,
        auditTrailLen: returnUpdatePayload.auditTrail.length,
      },
      updateItemDiagnostics: itemsToUpdate.map((it) => ({
        itemId: it.existing.id,
        dispatchedQty: it.existing.dispatchedQty,
        returnedQty: it.payload.returnedQty,
        overLimitAuthorized: it.payload.overLimitAuthorized,
        reason: it.payload.reason,
      })),
      createItemDiagnostics: itemsToCreate.map((it) => ({
        itemId: it.itemId,
        dispatchedQty: it.payload.dispatchedQty,
        returnedQty: it.payload.returnedQty,
        overLimitAuthorized: it.payload.overLimitAuthorized,
        reason: it.payload.reason,
      })),
    };
    const serialized = JSON.stringify(diagPayload);
    console.error('[Stage6-RetRectDiag]', serialized);
    return serialized;
  };

  try {
    await updateDoc(
      doc(db, 'returns', existingReturn.id),
      returnUpdatePayload
    );
  } catch (error) {
    const diagJson = await buildAndLogSafeReturnRectifyDiag('returns_update', error);
    try {
      handleFirestoreError(error, OperationType.UPDATE, returnPath);
    } catch (wrapped) {
      const baseMsg = wrapped instanceof Error ? wrapped.message : String(wrapped);
      throw new Error(`${baseMsg} | [Stage6-RetRectDiag] ${diagJson}`);
    }
  }

  const combinedOps: Array<
    | {kind: 'update'; id: string; payload: Record<string, unknown>}
    | {kind: 'create'; id: string; payload: Record<string, unknown>}
  > = [
    ...itemsToUpdate.map((it) => ({
      kind: 'update' as const,
      id: it.existing.id,
      payload: it.payload,
    })),
    ...itemsToCreate.map((it) => ({
      kind: 'create' as const,
      id: it.itemId,
      payload: it.payload,
    })),
  ];

  if (combinedOps.length > 0) {
    try {
      for (let i = 0; i < combinedOps.length; i += 2) {
        const chunk = combinedOps.slice(i, i + 2);
        const batch = writeBatch(db);
        for (const op of chunk) {
          if (op.kind === 'update') {
            batch.update(doc(db, 'return_items', op.id), op.payload);
          } else {
            batch.set(doc(db, 'return_items', op.id), op.payload);
          }
        }
        await batch.commit();
      }
    } catch (error) {
      const diagJson = await buildAndLogSafeReturnRectifyDiag('return_items_batch', error);
      try {
        handleFirestoreError(error, OperationType.UPDATE, 'return_items');
      } catch (wrapped) {
        const baseMsg = wrapped instanceof Error ? wrapped.message : String(wrapped);
        throw new Error(`${baseMsg} | [Stage6-RetRectDiag] ${diagJson}`);
      }
    }
  }

  return 'retificada';
}

// --- Stage 8: Configurações (Parâmetros da Padaria, Rotas, Perfis de Acesso & Primavera) ---

function mapBakerySettingsDoc(
  id: string,
  data: Record<string, unknown>
): BakerySettingsRecord {
  const cutoffModeRaw = String(data.cutoffMode ?? 'aviso');
  const cutoffMode = ORDER_CUTOFF_MODES.includes(
    cutoffModeRaw as BakerySettingsRecord['cutoffMode']
  )
    ? (cutoffModeRaw as BakerySettingsRecord['cutoffMode'])
    : 'aviso';
  const rawDelimiter = String(data.primaveraCsvDelimiter ?? ';');
  const vatRate = Number(data.primaveraDefaultVatRate);

  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    bakeryName: String(data.bakeryName ?? 'Padaria Palácio do Pão'),
    tradeNif: String(data.tradeNif ?? ''),
    address: String(data.address ?? ''),
    phone: String(data.phone ?? ''),
    email: String(data.email ?? ''),
    currencyCode: 'CVE',
    defaultOperatorName: String(data.defaultOperatorName ?? 'Administração'),
    defaultShift: data.defaultShift === 'tarde' ? 'tarde' : 'manha',
    morningOrderCutoff: String(data.morningOrderCutoff ?? '18:00'),
    afternoonOrderCutoff: String(data.afternoonOrderCutoff ?? '11:00'),
    cutoffMode,
    cutoffNotes: String(data.cutoffNotes ?? ''),
    primaveraCompanyCode: String(data.primaveraCompanyCode ?? 'PALACIOPAO'),
    primaveraOrderSeries: String(data.primaveraOrderSeries ?? 'ENC'),
    primaveraDeliverySeries: String(data.primaveraDeliverySeries ?? 'GR'),
    primaveraReturnSeries: String(data.primaveraReturnSeries ?? 'DEV'),
    primaveraDefaultVatRate: Number.isFinite(vatRate) ? vatRate : 15,
    primaveraCsvDelimiter: rawDelimiter === ',' ? ',' : ';',
    primaveraIncludeTestDataDefault:
      data.primaveraIncludeTestDataDefault === false ? false : true,
    auditTrail: Array.isArray(data.auditTrail)
      ? data.auditTrail.map((item) => String(item))
      : [],
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

export function subscribeBakerySettings(
  ownerId: string,
  onData: (settings: BakerySettingsRecord | null) => void,
  onError: ListenerErrorHandler
): Unsubscribe {
  const path = 'bakery_settings';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.empty) {
        onData(null);
        return;
      }
      const primaryDoc =
        snapshot.docs.find((d) => d.id === ownerId) ?? snapshot.docs[0];
      onData(
        mapBakerySettingsDoc(
          primaryDoc.id,
          primaryDoc.data() as Record<string, unknown>
        )
      );
    },
    (error) => {
      notifyListenerError(error, path, onError);
    }
  );
}

export async function saveBakerySettings(
  ownerId: string,
  existingSettings: BakerySettingsRecord | null,
  rawInput: BakerySettingsInput,
  operatorName: string
): Promise<void> {
  const clean = sanitizeBakerySettingsInput(rawInput);
  const errors = validateBakerySettingsInput(clean);
  const firstError = Object.values(errors).find((msg) => Boolean(msg));
  if (firstError) {
    throw new Error(firstError);
  }

  const path = `bakery_settings/${ownerId}`;
  const nowIso = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const cleanOp = operatorName.trim().slice(0, 80) || 'Administração';
  const entry = `${nowIso} · Configurações guardadas por ${cleanOp} (Corte manhã ${clean.morningOrderCutoff}, tarde ${clean.afternoonOrderCutoff}, Primavera ${clean.primaveraCompanyCode})`;

  let currentRecord = existingSettings;
  if (!currentRecord) {
    try {
      const q = query(
        collection(db, 'bakery_settings'),
        where('ownerId', '==', ownerId)
      );
      const snap = await getDocs(q);
      const existingDoc = snap.docs.find((d) => d.id === ownerId);
      if (existingDoc) {
        currentRecord = mapBakerySettingsDoc(
          existingDoc.id,
          existingDoc.data() as Record<string, unknown>
        );
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'bakery_settings');
    }
  }

  if (!currentRecord) {
    try {
      await setDoc(doc(db, 'bakery_settings', ownerId), {
        ownerId,
        ...clean,
        currencyCode: 'CVE',
        auditTrail: [entry],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  try {
    await updateDoc(doc(db, 'bakery_settings', ownerId), {
      ...clean,
      auditTrail: appendAuditTrail(currentRecord.auditTrail ?? [], entry),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeRouteConfigs(
  ownerId: string,
  onData: (routes: RouteConfigRecord[]) => void,
  onError: ListenerErrorHandler
): Unsubscribe {
  const path = 'route_configs';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: RouteConfigRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          code: String(data.code ?? ''),
          name: String(data.name ?? ''),
          zone: String(data.zone ?? ''),
          defaultShift: data.defaultShift === 'tarde' ? 'tarde' : 'manha',
          cutoffTime: String(data.cutoffTime ?? ''),
          vehicleOrTeam: String(data.vehicleOrTeam ?? ''),
          notes: String(data.notes ?? ''),
          status: data.status === 'inativo' ? 'inativo' : 'ativo',
          isTestData: Boolean(data.isTestData),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      rows.sort((a, b) => a.code.localeCompare(b.code, 'pt'));
      onData(rows);
    },
    (error) => {
      notifyListenerError(error, path, onError);
    }
  );
}

export async function createRouteConfig(
  ownerId: string,
  rawInput: RouteConfigInput,
  existingRoutes: RouteConfigRecord[]
): Promise<string> {
  const clean = sanitizeRouteConfigInput(rawInput);
  const errors = validateRouteConfigInput(clean, existingRoutes);
  const firstError = Object.values(errors).find((msg) => Boolean(msg));
  if (firstError) {
    throw new Error(firstError);
  }

  const id = generateSafeDocId('rte');
  const path = `route_configs/${id}`;
  try {
    await setDoc(doc(db, 'route_configs', id), {
      ownerId,
      ...clean,
      isTestData: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRouteConfig(
  routeId: string,
  rawInput: RouteConfigInput,
  existingRoutes: RouteConfigRecord[]
): Promise<void> {
  const clean = sanitizeRouteConfigInput(rawInput);
  const errors = validateRouteConfigInput(clean, existingRoutes, routeId);
  const firstError = Object.values(errors).find((msg) => Boolean(msg));
  if (firstError) {
    throw new Error(firstError);
  }

  const path = `route_configs/${routeId}`;
  try {
    await updateDoc(doc(db, 'route_configs', routeId), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleRouteConfigStatus(
  routeId: string,
  nextStatus: EntityStatus
): Promise<void> {
  const path = `route_configs/${routeId}`;
  try {
    await updateDoc(doc(db, 'route_configs', routeId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function importMissingRoutesFromClients(
  ownerId: string,
  clients: ClientRecord[],
  existingRoutes: RouteConfigRecord[]
): Promise<number> {
  const missing = deriveMissingRouteConfigsFromClients(clients, existingRoutes);
  if (missing.length === 0) return 0;

  try {
    for (let i = 0; i < missing.length; i += 10) {
      const chunk = missing.slice(i, i + 10);
      const batch = writeBatch(db);
      for (const routeInput of chunk) {
        const clean = sanitizeRouteConfigInput(routeInput);
        const id = generateSafeDocId('rte');
        batch.set(doc(db, 'route_configs', id), {
          ownerId,
          ...clean,
          isTestData: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
    return missing.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'route_configs');
  }
}

export function subscribeOperatorProfiles(
  ownerId: string,
  onData: (profiles: OperatorProfileRecord[]) => void,
  onError: ListenerErrorHandler
): Unsubscribe {
  const path = 'operator_profiles';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: OperatorProfileRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const rawRole = String(data.role ?? 'distribuicao');
        const role: OperatorRole = OPERATOR_ROLES.includes(
          rawRole as OperatorRole
        )
          ? (rawRole as OperatorRole)
          : 'distribuicao';
        const rawModules = Array.isArray(data.allowedModules)
          ? data.allowedModules
              .map((m) => String(m) as ModuleId)
              .filter((m) => ALL_MODULE_IDS.includes(m))
          : ['dashboard' as ModuleId];

        return {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          code: String(data.code ?? ''),
          name: String(data.name ?? ''),
          email: String(data.email ?? ''),
          role,
          allowedModules:
            rawModules.length > 0 ? rawModules : ['dashboard'],
          defaultRoute: String(data.defaultRoute ?? ''),
          notes: String(data.notes ?? ''),
          status: data.status === 'inativo' ? 'inativo' : 'ativo',
          isTestData: Boolean(data.isTestData),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      rows.sort((a, b) => a.code.localeCompare(b.code, 'pt'));
      onData(rows);
    },
    (error) => {
      notifyListenerError(error, path, onError);
    }
  );
}

export async function createOperatorProfile(
  ownerId: string,
  rawInput: OperatorProfileInput,
  existingProfiles: OperatorProfileRecord[]
): Promise<string> {
  const clean = sanitizeOperatorProfileInput(rawInput);
  const errors = validateOperatorProfileInput(clean, existingProfiles);
  const firstError = Object.values(errors).find((msg) => Boolean(msg));
  if (firstError) {
    throw new Error(firstError);
  }

  const id = generateSafeDocId('prf');
  const path = `operator_profiles/${id}`;
  try {
    await setDoc(doc(db, 'operator_profiles', id), {
      ownerId,
      ...clean,
      isTestData: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateOperatorProfile(
  profileId: string,
  rawInput: OperatorProfileInput,
  existingProfiles: OperatorProfileRecord[]
): Promise<void> {
  const clean = sanitizeOperatorProfileInput(rawInput);
  const errors = validateOperatorProfileInput(
    clean,
    existingProfiles,
    profileId
  );
  const firstError = Object.values(errors).find((msg) => Boolean(msg));
  if (firstError) {
    throw new Error(firstError);
  }

  const path = `operator_profiles/${profileId}`;
  try {
    await updateDoc(doc(db, 'operator_profiles', profileId), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleOperatorProfileStatus(
  profileId: string,
  nextStatus: EntityStatus
): Promise<void> {
  const path = `operator_profiles/${profileId}`;
  try {
    await updateDoc(doc(db, 'operator_profiles', profileId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
