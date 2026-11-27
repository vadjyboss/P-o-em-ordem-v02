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
  ClientFormInput,
  ClientRecord,
  ConsolidatedProductPreview,
  DeliveryCorrectionInput,
  DeliveryCreateInput,
  DeliveryDivergenceReason,
  DeliveryItemRecord,
  DeliveryNoteCreateInput,
  DeliveryNoteItemRecord,
  DeliveryNoteRecord,
  DeliveryNoteStatus,
  DeliveryNoteDistributionSummary,
  DeliveryOutcomeInput,
  DeliveryRecord,
  DeliveryStatus,
  EntityStatus,
  isDeliveryActive,
  isDeliveryConcluded,
  isOrderEditable,
  isProductionSheetTerminal,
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
} from '../types/bakery';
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
} from '../utils/production';
import {
  BLUEPRINT_CONSTRAINTS,
  deriveDistributorId,
  normalizeProductionQty,
  sanitizeClientInput,
  sanitizeDeliveryCreateInput,
  sanitizeDeliveryNoteInput,
  sanitizeOrderInput,
  sanitizeProductInput,
  sanitizeProductionSheetInput,
  validateCancellationReason,
  validateDeliveryCorrectionInput,
  validateDeliveryCreate,
  validateDeliveryInterruptionInput,
  validateDeliveryNoteCreate,
  validateDeliveryOutcomeInput,
  validateProductionQuantity,
} from '../utils/validation';

function generateSafeDocId(prefix: string): string {
  const random = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return `${prefix}_${random}`;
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
  // Remove existing test records owned by user in dependency order, chunked by 2 to respect Firestore batch rule-read limits
  const collectionsToClear = [
    'delivery_items',
    'deliveries',
    'delivery_note_items',
    'delivery_notes',
    'production_items',
    'production_sheets',
    'order_items',
    'orders',
    'clients',
    'products',
  ] as const;
  for (const colName of collectionsToClear) {
    try {
      const q = query(
        collection(db, colName),
        where('ownerId', '==', ownerId),
        where('isTestData', '==', true)
      );
      const snap = await getDocs(q);
      for (let i = 0; i < snap.docs.length; i += 2) {
        const chunk = snap.docs.slice(i, i + 2);
        const batch = writeBatch(db);
        chunk.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, colName);
    }
  }

  await seedCapeVerdeTestData(ownerId);
}

export function subscribeClients(
  ownerId: string,
  onData: (clients: ClientRecord[]) => void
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
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeProducts(
  ownerId: string,
  onData: (products: ProductRecord[]) => void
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
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeOrders(
  ownerId: string,
  onData: (orders: OrderRecord[]) => void
): Unsubscribe {
  const path = 'orders';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: OrderRecord[] = snapshot.docs.map((d) => {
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
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeOrderItems(
  ownerId: string,
  onData: (items: OrderItemRecord[]) => void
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
      handleFirestoreError(error, OperationType.LIST, path);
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
  const orderId = generateSafeDocId('ord');
  const orderPath = `orders/${orderId}`;

  const totalAmount =
    Math.round(
      clean.items.reduce(
        (sum, item) => sum + item.orderedQty * item.unitPrice,
        0
      ) * 100
    ) / 100;

  try {
    await setDoc(doc(db, 'orders', orderId), {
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, orderPath);
  }

  // Write order_items in chunks of 2 to stay safely below Firestore's 20 rule-read batch limit
  try {
    for (let i = 0; i < clean.items.length; i += 2) {
      const chunk = clean.items.slice(i, i + 2);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const itemId = generateSafeDocId('oi');
        const subtotal =
          Math.round(item.orderedQty * item.unitPrice * 100) / 100;
        batch.set(doc(db, 'order_items', itemId), {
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
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'order_items');
  }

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
  if (!isOrderEditable(currentStatus)) {
    throw new Error(
      'Esta encomenda já foi confirmada ou avançou de fase e não pode ser editada livremente.'
    );
  }

  const clean = sanitizeOrderInput(rawInput);
  const totalAmount =
    Math.round(
      clean.items.reduce(
        (sum, item) => sum + item.orderedQty * item.unitPrice,
        0
      ) * 100
    ) / 100;

  // Step 1: Update, delete, and create order_items WHILE order is still in editable status
  const keptExistingIds = new Set(
    clean.items
      .map((item) => item.existingItemId)
      .filter((id): id is string => Boolean(id))
  );

  const itemsToDelete = existingItems.filter((it) => !keptExistingIds.has(it.id));
  try {
    for (let i = 0; i < itemsToDelete.length; i += 2) {
      const chunk = itemsToDelete.slice(i, i + 2);
      const batch = writeBatch(db);
      for (const it of chunk) {
        batch.delete(doc(db, 'order_items', it.id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'order_items');
  }

  const itemsToUpdate = clean.items.filter((it) => Boolean(it.existingItemId));
  try {
    for (let i = 0; i < itemsToUpdate.length; i += 2) {
      const chunk = itemsToUpdate.slice(i, i + 2);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const subtotal =
          Math.round(item.orderedQty * item.unitPrice * 100) / 100;
        batch.update(doc(db, 'order_items', item.existingItemId!), {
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
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'order_items');
  }

  const itemsToCreate = clean.items.filter((it) => !it.existingItemId);
  try {
    for (let i = 0; i < itemsToCreate.length; i += 2) {
      const chunk = itemsToCreate.slice(i, i + 2);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const itemId = generateSafeDocId('oi');
        const subtotal =
          Math.round(item.orderedQty * item.unitPrice * 100) / 100;
        batch.set(doc(db, 'order_items', itemId), {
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
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'order_items');
  }

  // Step 2: Update order header & optionally transition status to 'confirmada'
  const orderPath = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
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
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, orderPath);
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
  onData: (sheets: ProductionSheetRecord[]) => void
): Unsubscribe {
  const path = 'production_sheets';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: ProductionSheetRecord[] = snapshot.docs.map((d) => {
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
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeProductionItems(
  ownerId: string,
  onData: (items: ProductionItemRecord[]) => void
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
      handleFirestoreError(error, OperationType.LIST, path);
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
  const sheetId = generateSafeDocId('ps');
  const sheetPath = `production_sheets/${sheetId}`;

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

  try {
    await setDoc(doc(db, 'production_sheets', sheetId), {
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, sheetPath);
  }

  // Write production_items in chunks of 2 to stay safely below Firestore's 20 rule-read batch limit
  try {
    for (let i = 0; i < normalizedItems.length; i += 2) {
      const chunk = normalizedItems.slice(i, i + 2);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const itemId = generateSafeDocId('pi');
        batch.set(doc(db, 'production_items', itemId), {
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
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'production_items');
  }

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
  onData: (notes: DeliveryNoteRecord[]) => void
): Unsubscribe {
  const path = 'delivery_notes';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: DeliveryNoteRecord[] = snapshot.docs.map((d) => {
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
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeDeliveryNoteItems(
  ownerId: string,
  onData: (items: DeliveryNoteItemRecord[]) => void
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
      handleFirestoreError(error, OperationType.LIST, path);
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
  const validationErrors = validateDeliveryNoteCreate(
    clean,
    existingNotes.map((n) => ({id: n.id, code: n.code}))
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
      if (n.orderId !== order.id || n.status !== 'emitida') return false;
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

  const noteId = generateSafeDocId('gr');
  const notePath = `delivery_notes/${noteId}`;
  const issuedAtIso = new Date().toISOString();
  const rectInfo = clean.rectifiesNoteCode
    ? ` (retifica ${clean.rectifiesNoteCode})`
    : '';
  const auditEntry = `${issuedAtIso} · Emitida por ${clean.issuedBy}${rectInfo} · Preparada por ${clean.preparedBy} · Tipo: ${dispatchKind}`;

  try {
    await setDoc(doc(db, 'delivery_notes', noteId), {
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, notePath);
  }

  // Write immutable delivery_note_items in chunks of 2 to respect Firestore's 20 rule-read batch limit
  try {
    for (let i = 0; i < activeLines.length; i += 2) {
      const chunk = activeLines.slice(i, i + 2);
      const batch = writeBatch(db);
      for (const line of chunk) {
        const itemId = generateSafeDocId('gri');
        const cumulative =
          Math.round((line.previouslyDispatchedQty + line.dispatchedQty) * 100) /
          100;
        const differenceFromOrdered =
          Math.round((cumulative - line.orderedQty) * 100) / 100;
        const differenceFromProduced =
          Math.round((cumulative - line.producedQty) * 100) / 100;

        batch.set(doc(db, 'delivery_note_items', itemId), {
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
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'delivery_note_items');
  }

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

export function subscribeDeliveries(
  ownerId: string,
  onData: (deliveries: DeliveryRecord[]) => void
): Unsubscribe {
  const path = 'deliveries';
  const q = query(collection(db, path), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: DeliveryRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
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
      });
      rows.sort((a, b) => {
        const dateCmp = b.orderDate.localeCompare(a.orderDate);
        return dateCmp !== 0 ? dateCmp : b.code.localeCompare(a.code, 'pt');
      });
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeDeliveryItems(
  ownerId: string,
  onData: (items: DeliveryItemRecord[]) => void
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
      handleFirestoreError(error, OperationType.LIST, path);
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
      activeLines.reduce((s, l) => s + l.remainingToDistributeQty, 0) * 100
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

  try {
    await setDoc(doc(db, 'deliveries', deliveryId), {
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
      auditTrail: [auditEntry],
      isTestData: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, deliveryPath);
  }

  // Write delivery_items in chunks of 2 to respect Firestore batch rule-read limits
  try {
    for (let i = 0; i < activeLines.length; i += 2) {
      const chunk = activeLines.slice(i, i + 2);
      const batch = writeBatch(db);
      for (const line of chunk) {
        const itemId = generateSafeDocId('di');
        batch.set(doc(db, 'delivery_items', itemId), {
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
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'delivery_items');
  }

  if (
    clean.startImmediately &&
    linkedOrder &&
    linkedOrder.status === 'pronta_expedicao'
  ) {
    await transitionOrderStatus(
      linkedOrder.id,
      'pronta_expedicao',
      'em_distribuicao'
    );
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
  const cleanId = /^[a-zA-Z0-9_\-]+$/.test(distributorId.trim())
    ? distributorId.trim().slice(0, 64)
    : deriveDistributorId(cleanDistributor);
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
  const nextTrail = [
    ...delivery.auditTrail.slice(-29),
    `${nowIso} · Saída confirmada por ${cleanOp} · Distribuidor: ${cleanDistributor} · Hora saída: ${cleanDepartedAt}`,
  ];

  const path = `deliveries/${delivery.id}`;
  try {
    await updateDoc(doc(db, 'deliveries', delivery.id), {
      distributorId: cleanId,
      distributorName: cleanDistributor,
      departedAt: cleanDepartedAt,
      notes: cleanNotes,
      status: 'em_distribuicao',
      auditTrail: nextTrail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  if (linkedOrder && linkedOrder.status === 'pronta_expedicao') {
    await transitionOrderStatus(
      linkedOrder.id,
      'pronta_expedicao',
      'em_distribuicao'
    );
  }
}

const EXPECTED_DELIVERY_KEYS = [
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

const ALLOWED_ACTION2_KEYS = new Set([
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

function safeStringifyForDiag(value: unknown): string {
  const seen = new WeakSet<object>();
  return JSON.stringify(
    value,
    (_key, v) => {
      if (typeof v === 'bigint') return `BigInt(${v.toString()})`;
      if (typeof v === 'function') return '[Function]';
      if (v instanceof Error) {
        return {
          name: v.name,
          message: v.message,
          code: (v as Error & {code?: unknown}).code ?? null,
        };
      }
      if (v && typeof v === 'object') {
        if (seen.has(v)) return '[Circular]';
        seen.add(v);
        const maybeTs = v as {
          toDate?: () => Date;
          seconds?: number;
          nanoseconds?: number;
          _methodName?: string;
        };
        if (typeof maybeTs.toDate === 'function') {
          try {
            return `FirestoreTimestamp(${maybeTs.toDate().toISOString()})`;
          } catch {
            return 'FirestoreTimestamp(invalid)';
          }
        }
        if (typeof maybeTs._methodName === 'string') {
          return `FieldValue(${maybeTs._methodName})`;
        }
      }
      return v;
    },
    2
  );
}

function describeFieldType(v: unknown): string {
  if (v === null) return 'null';
  if (v === undefined) return 'undefined';
  if (Array.isArray(v)) return `array(${v.length})`;
  if (typeof v === 'object') {
    const maybeTs = v as {toDate?: () => Date; _methodName?: string};
    if (typeof maybeTs.toDate === 'function') return 'timestamp';
    if (typeof maybeTs._methodName === 'string') {
      return `FieldValue(${maybeTs._methodName})`;
    }
    return `object(${Object.keys(v as Record<string, unknown>).join(',')})`;
  }
  if (typeof v === 'string') return `string(len:${v.length})`;
  if (typeof v === 'number') {
    return Number.isNaN(v) ? 'number(NaN)' : `number(${v})`;
  }
  return typeof v;
}

async function buildDeliveryUpdateDevDiagnostics(
  delivery: DeliveryRecord,
  updatePayload: Record<string, unknown>,
  localValidationErrors: Record<string, string | undefined>
): Promise<{
  failedRuleChecks: string[];
  existingDocSummary: Record<string, unknown>;
  payloadSummary: Record<string, unknown>;
  missingKeys: string[];
  extraKeys: string[];
  disallowedChangedKeys: string[];
  ruleChecks: Record<string, boolean>;
  fullReport: Record<string, unknown>;
}> {
  let rawExisting: Record<string, unknown> | null = null;
  let rawReadSource = 'none';
  let rawReadError: string | null = null;
  try {
    const snap = await getDocFromServer(doc(db, 'deliveries', delivery.id));
    rawReadSource = snap.exists() ? 'server' : 'server_missing';
    if (snap.exists()) {
      rawExisting = snap.data() as Record<string, unknown>;
    }
  } catch (serverErr) {
    rawReadError =
      serverErr instanceof Error ? serverErr.message : String(serverErr);
    try {
      const snap = await getDoc(doc(db, 'deliveries', delivery.id));
      rawReadSource = snap.exists() ? 'cache' : 'cache_missing';
      if (snap.exists()) {
        rawExisting = snap.data() as Record<string, unknown>;
      }
    } catch (cacheErr) {
      rawReadSource = 'read_error';
      rawReadError =
        cacheErr instanceof Error ? cacheErr.message : String(cacheErr);
    }
  }

  const base = rawExisting ?? {
    ownerId: delivery.ownerId,
    code: delivery.code,
    deliveryNoteId: delivery.deliveryNoteId,
    deliveryNoteCode: delivery.deliveryNoteCode,
    orderId: delivery.orderId,
    orderCode: delivery.orderCode,
    clientId: delivery.clientId,
    clientCode: delivery.clientCode,
    clientName: delivery.clientName,
    clientContact: delivery.clientContact,
    clientAddress: delivery.clientAddress,
    clientZone: delivery.clientZone,
    route: delivery.route,
    orderDate: delivery.orderDate,
    shift: delivery.shift,
    distributorId: delivery.distributorId,
    distributorName: delivery.distributorName,
    status: delivery.status,
    departedAt: delivery.departedAt,
    deliveredAt: delivery.deliveredAt,
    receivedBy: delivery.receivedBy,
    notes: delivery.notes,
    hasDivergence: delivery.hasDivergence,
    divergenceSummary: delivery.divergenceSummary,
    overLimitAuthorized: delivery.overLimitAuthorized,
    overLimitJustification: delivery.overLimitJustification,
    interruptionReason: delivery.interruptionReason,
    itemCount: delivery.itemCount,
    totalDispatchedQty: delivery.totalDispatchedQty,
    totalDeliveredQty: delivery.totalDeliveredQty,
    totalPendingQty: delivery.totalPendingQty,
    correctionCount: delivery.correctionCount,
    lastCorrectedBy: delivery.lastCorrectedBy,
    lastCorrectedAt: delivery.lastCorrectedAt,
    lastCorrectionReason: delivery.lastCorrectionReason,
    auditTrail: delivery.auditTrail,
    isTestData: delivery.isTestData,
    createdAt: delivery.createdAt,
    updatedAt: delivery.updatedAt,
  };

  const merged: Record<string, unknown> = {...base, ...updatePayload};
  const existingKeys = Object.keys(base);
  const mergedKeys = Object.keys(merged);
  const existingMissingKeys = EXPECTED_DELIVERY_KEYS.filter(
    (k) => !(k in base)
  );
  const existingExtraKeys = existingKeys.filter(
    (k) => !(EXPECTED_DELIVERY_KEYS as readonly string[]).includes(k)
  );
  const missingKeys = EXPECTED_DELIVERY_KEYS.filter((k) => !(k in merged));
  const extraKeys = mergedKeys.filter(
    (k) => !(EXPECTED_DELIVERY_KEYS as readonly string[]).includes(k)
  );
  const changedKeys = Object.keys(updatePayload).filter(
    (k) =>
      k === 'updatedAt' ||
      safeStringifyForDiag(base[k]) !== safeStringifyForDiag(updatePayload[k])
  );
  const disallowedChangedKeys = changedKeys.filter(
    (k) => !ALLOWED_ACTION2_KEYS.has(k)
  );

  const immutableKeys = [
    'ownerId',
    'code',
    'deliveryNoteId',
    'orderId',
    'clientId',
    'createdAt',
    'isTestData',
  ] as const;
  const immutableTamperedKeys = immutableKeys.filter(
    (k) =>
      k in updatePayload &&
      safeStringifyForDiag(updatePayload[k]) !== safeStringifyForDiag(base[k])
  );

  const existingTrail = Array.isArray(base.auditTrail) ? base.auditTrail : [];
  const incomingTrail = Array.isArray(merged.auditTrail)
    ? merged.auditTrail
    : [];

  const strLen = (v: unknown) =>
    typeof v === 'string' ? [...v].length : -1;
  const isNum = (v: unknown): v is number =>
    typeof v === 'number' && Number.isFinite(v);
  const isValidIdStr = (v: unknown) =>
    typeof v === 'string' &&
    [...v].length >= 1 &&
    [...v].length <= 128 &&
    /^[a-zA-Z0-9_\-]+$/.test(v);
  const isFirestoreTimestamp = (v: unknown) =>
    Boolean(
      v &&
        typeof v === 'object' &&
        typeof (v as {toDate?: unknown}).toDate === 'function'
    );
  const isServerTimestampSentinel = (v: unknown) =>
    Boolean(
      v &&
        typeof v === 'object' &&
        (v as {_methodName?: unknown})._methodName === 'serverTimestamp'
    );

  const ruleChecks: Record<string, boolean> = {
    rawServerReadConfirmed: rawReadSource === 'server',
    authSignedIn: Boolean(auth.currentUser),
    authEmailVerified: auth.currentUser?.emailVerified === true,
    deliveryIdValid: isValidIdStr(delivery.id),
    ownerMatchesAuth:
      Boolean(auth.currentUser?.uid) &&
      isValidIdStr(merged.ownerId) &&
      base.ownerId === auth.currentUser?.uid &&
      merged.ownerId === auth.currentUser?.uid,
    existingStatusActive:
      base.status === 'em_distribuicao' || base.status === 'entrega_parcial',
    existingNotInterrupted: base.status !== 'distribuicao_interrompida',
    statusInEnum:
      merged.status === 'preparacao' ||
      merged.status === 'em_distribuicao' ||
      merged.status === 'entrega_parcial' ||
      merged.status === 'entregue' ||
      merged.status === 'entregue_com_divergencia' ||
      merged.status === 'distribuicao_interrompida',
    immutableFieldsPreserved: immutableTamperedKeys.length === 0,
    hasAll39Keys: missingKeys.length === 0,
    hasOnly39Keys: extraKeys.length === 0,
    codeValid:
      typeof merged.code === 'string' &&
      [...merged.code].length >= 2 &&
      [...merged.code].length <= 32 &&
      /^[A-Z0-9\-_]+$/.test(merged.code),
    foreignIdsValid:
      isValidIdStr(merged.deliveryNoteId) &&
      isValidIdStr(merged.orderId) &&
      isValidIdStr(merged.clientId) &&
      isValidIdStr(merged.distributorId),
    codeStringsValid:
      strLen(merged.deliveryNoteCode) >= 2 &&
      strLen(merged.deliveryNoteCode) <= 32 &&
      strLen(merged.orderCode) >= 2 &&
      strLen(merged.orderCode) <= 32 &&
      strLen(merged.clientCode) >= 0 &&
      strLen(merged.clientCode) <= 32,
    clientFieldsValid:
      strLen(merged.clientName) >= 2 &&
      strLen(merged.clientName) <= 120 &&
      strLen(merged.clientContact) >= 0 &&
      strLen(merged.clientContact) <= 60 &&
      strLen(merged.clientAddress) >= 0 &&
      strLen(merged.clientAddress) <= 200 &&
      strLen(merged.clientZone) >= 0 &&
      strLen(merged.clientZone) <= 60 &&
      strLen(merged.route) >= 2 &&
      strLen(merged.route) <= 60,
    orderDateAndShiftValid:
      typeof merged.orderDate === 'string' &&
      [...merged.orderDate].length === 10 &&
      /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(merged.orderDate) &&
      (merged.shift === 'manha' || merged.shift === 'tarde'),
    distributorNameValid:
      strLen(merged.distributorName) >= 2 &&
      strLen(merged.distributorName) <= 120,
    textLengthsValid:
      strLen(merged.departedAt) >= 0 &&
      strLen(merged.departedAt) <= 40 &&
      strLen(merged.deliveredAt) >= 0 &&
      strLen(merged.deliveredAt) <= 40 &&
      strLen(merged.receivedBy) >= 0 &&
      strLen(merged.receivedBy) <= 120 &&
      strLen(merged.notes) >= 0 &&
      strLen(merged.notes) <= 500 &&
      strLen(merged.divergenceSummary) >= 0 &&
      strLen(merged.divergenceSummary) <= 300 &&
      strLen(merged.overLimitJustification) >= 0 &&
      strLen(merged.overLimitJustification) <= 300 &&
      strLen(merged.interruptionReason) >= 0 &&
      strLen(merged.interruptionReason) <= 300 &&
      strLen(merged.lastCorrectedBy) >= 0 &&
      strLen(merged.lastCorrectedBy) <= 120 &&
      strLen(merged.lastCorrectedAt) >= 0 &&
      strLen(merged.lastCorrectedAt) <= 40 &&
      strLen(merged.lastCorrectionReason) >= 0 &&
      strLen(merged.lastCorrectionReason) <= 300,
    overLimitRuleValid:
      typeof merged.overLimitAuthorized === 'boolean' &&
      (!merged.overLimitAuthorized ||
        strLen(merged.overLimitJustification) >= 5),
    numericTotalsValid:
      isNum(merged.itemCount) &&
      merged.itemCount >= 1 &&
      merged.itemCount <= 500 &&
      isNum(merged.totalDispatchedQty) &&
      merged.totalDispatchedQty > 0 &&
      merged.totalDispatchedQty <= 10000000 &&
      isNum(merged.totalDeliveredQty) &&
      merged.totalDeliveredQty >= 0 &&
      merged.totalDeliveredQty <= 10000000 &&
      (merged.totalDeliveredQty <= merged.totalDispatchedQty ||
        merged.overLimitAuthorized === true) &&
      isNum(merged.totalPendingQty) &&
      merged.totalPendingQty >= 0 &&
      merged.totalPendingQty <= 10000000 &&
      isNum(merged.correctionCount) &&
      merged.correctionCount >= 0 &&
      merged.correctionCount <= 100,
    timestampsAndBooleansValid:
      typeof merged.hasDivergence === 'boolean' &&
      typeof merged.isTestData === 'boolean' &&
      isFirestoreTimestamp(base.createdAt) &&
      isServerTimestampSentinel(updatePayload.updatedAt),
    auditTrailValid:
      Array.isArray(base.auditTrail) &&
      Array.isArray(merged.auditTrail) &&
      incomingTrail.length >= 1 &&
      incomingTrail.length <= 30 &&
      typeof incomingTrail[0] === 'string' &&
      ((existingTrail.length < 30 &&
        incomingTrail.length > existingTrail.length) ||
        (existingTrail.length === 30 &&
          incomingTrail.length === 30 &&
          JSON.stringify(incomingTrail) !== JSON.stringify(existingTrail))),
    conclusionRuleValid:
      merged.status === 'entrega_parcial'
        ? strLen(merged.deliveredAt) >= 10
        : strLen(merged.deliveredAt) >= 10 &&
          strLen(merged.receivedBy) >= 2 &&
          ((merged.status === 'entregue' &&
            merged.hasDivergence === false &&
            merged.totalPendingQty === 0 &&
            merged.overLimitAuthorized === false) ||
            (merged.status === 'entregue_com_divergencia' &&
              merged.hasDivergence === true &&
              strLen(merged.divergenceSummary) >= 3)),
    affectedKeysAllowed: disallowedChangedKeys.length === 0,
  };

  const failedRuleChecks = Object.entries(ruleChecks)
    .filter(([, ok]) => !ok)
    .map(([name]) => name);

  const existingFieldTypes = Object.fromEntries(
    existingKeys.map((k) => [k, describeFieldType(base[k])])
  );
  const payloadTypes = Object.fromEntries(
    Object.entries(updatePayload).map(([k, v]) => [k, describeFieldType(v)])
  );

  const existingDocSummary: Record<string, unknown> = {
    rawReadSource,
    rawReadError,
    expectedKeyCount: EXPECTED_DELIVERY_KEYS.length,
    actualKeyCount: existingKeys.length,
    existingMissingKeys,
    existingExtraKeys,
    statusBefore: base.status,
    shift: base.shift,
    orderDate: base.orderDate,
    itemCount: base.itemCount,
    totalDispatchedQty: base.totalDispatchedQty,
    totalDeliveredQty: base.totalDeliveredQty,
    totalPendingQty: base.totalPendingQty,
    overLimitAuthorized: base.overLimitAuthorized,
    correctionCount: base.correctionCount,
    isTestData: base.isTestData,
    createdAtType: describeFieldType(base.createdAt),
    updatedAtType: describeFieldType(base.updatedAt),
    auditTrailLength: existingTrail.length,
    auditTrailElementTypes: existingTrail.map((e) => typeof e),
    existingFieldTypes,
  };

  const payloadSummary: Record<string, unknown> = {
    sentKeyCount: Object.keys(updatePayload).length,
    expectedAction2KeyCount: ALLOWED_ACTION2_KEYS.size,
    statusBefore: base.status,
    statusAfter: updatePayload.status,
    hasDivergence: updatePayload.hasDivergence,
    overLimitAuthorized: updatePayload.overLimitAuthorized,
    totalDeliveredQty: updatePayload.totalDeliveredQty,
    totalPendingQty: updatePayload.totalPendingQty,
    deliveredAtLen: strLen(updatePayload.deliveredAt),
    receivedByLen: strLen(updatePayload.receivedBy),
    notesLen: strLen(updatePayload.notes),
    divergenceSummaryLen: strLen(updatePayload.divergenceSummary),
    overLimitJustificationLen: strLen(updatePayload.overLimitJustification),
    auditTrailLengthBefore: existingTrail.length,
    auditTrailLengthAfter: incomingTrail.length,
    auditTrailElementTypes: incomingTrail.map((e) => typeof e),
    updatedAtType: describeFieldType(updatePayload.updatedAt),
    changedKeys,
    immutableTamperedKeys,
    payloadTypes,
    localValidationErrors,
  };

  return {
    failedRuleChecks,
    existingDocSummary,
    payloadSummary,
    missingKeys,
    extraKeys,
    disallowedChangedKeys,
    ruleChecks,
    fullReport: {
      deliveryId: delivery.id,
      failedRuleChecks,
      existingDocSummary,
      payloadSummary,
      missingKeys,
      extraKeys,
      disallowedChangedKeys,
      ruleChecks,
    },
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
  const cleanDistributorId = /^[a-zA-Z0-9_\-]+$/.test(
    rawInput.distributorId.trim()
  )
    ? rawInput.distributorId.trim().slice(0, 64)
    : deriveDistributorId(cleanDistributor);
  const cleanDeliveredAt = rawInput.deliveredAt.trim().slice(0, 40);
  const cleanReceivedBy = rawInput.receivedBy.trim().slice(0, c.receivedByMax);
  const cleanNotes = rawInput.notes.trim().slice(0, c.notesMax);
  const cleanOverLimitAuth =
    Boolean(rawInput.overLimitAuthorized) ||
    rawInput.lines.some((l) => l.deliveredQty > l.dispatchedQty);
  const cleanOverLimitJustification = cleanOverLimitAuth
    ? rawInput.overLimitJustification.trim().slice(0, c.justificationMax)
    : '';

  const outcome = evaluateDeliveryOutcome(
    rawInput.lines,
    cleanOverLimitAuth,
    rawInput.mode
  );

  // Step 1: Update delivery_items in chunks of 2 WHILE parent delivery status is still active
  const lineById = new Map(rawInput.lines.map((l) => [l.itemId, l]));
  const itemsToUpdate = allDeliveryItems
    .map((existing) => {
      const patch = lineById.get(existing.id);
      if (!patch) return null;
      const deliveredQty = normalizeProductionQty(
        patch.deliveredQty,
        existing.unit
      );
      const isRecorded = rawInput.mode === 'concluir' || patch.isRecorded;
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
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (import.meta.env.DEV) {
    console.log(
      '[Stage5-DevDiag][A:delivery_items] Preparando atualização de itens:\n' +
        safeStringifyForDiag({
          deliveryId: delivery.id,
          totalItemsInMemory: allDeliveryItems.length,
          itemsChangedCount: itemsToUpdate.length,
          itemsSummary: itemsToUpdate.map((i) => ({
            id: i.existing.id,
            dispatchedQty: i.existing.dispatchedQty,
            deliveredQty: i.deliveredQty,
            pendingQty: i.pendingQty,
            isRecorded: i.isRecorded,
            divergenceReason: i.divergenceReason,
            overLimitAuthorized: i.overLimitAuthorized,
          })),
        })
    );
  }

  try {
    for (let i = 0; i < itemsToUpdate.length; i += 2) {
      const chunk = itemsToUpdate.slice(i, i + 2);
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
    if (import.meta.env.DEV) {
      console.log(
        '[Stage5-DevDiag][A:delivery_items] Passo A concluído com sucesso: ' +
          safeStringifyForDiag({updatedCount: itemsToUpdate.length})
      );
    }
  } catch (error) {
    if (import.meta.env.DEV) {
      console.error(
        '[Stage5-DevDiag][A:delivery_items] Passo A falhou:\n' +
          safeStringifyForDiag(error)
      );
    }
    handleFirestoreError(error, OperationType.UPDATE, 'delivery_items');
  }

  // Step 2: Update parent delivery header
  const nowIso = new Date().toISOString();
  const cleanOp = operatorName.trim().slice(0, 120) || cleanDistributor;
  const actionLabel =
    outcome.status === 'entrega_parcial'
      ? 'Entrega parcial registada'
      : outcome.status === 'entregue_com_divergencia'
        ? 'Entrega concluída com divergência'
        : 'Entrega concluída sem divergências';
  const nextTrail = [
    ...delivery.auditTrail.slice(-29),
    `${nowIso} · ${actionLabel} por ${cleanOp} · Entregue: ${outcome.totalDeliveredQty} · Recebido por: ${cleanReceivedBy || 'Pendente'}`,
  ];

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

  let devDiagnostics: Awaited<
    ReturnType<typeof buildDeliveryUpdateDevDiagnostics>
  > | null = null;
  if (import.meta.env.DEV) {
    devDiagnostics = await buildDeliveryUpdateDevDiagnostics(
      delivery,
      deliveryUpdatePayload,
      errs
    );
    console.log(
      '[Stage5-DevDiag][B:deliveries] Diagnóstico pré-escrita (completo):'
    );
    console.log(
      '[Stage5-DevDiag][B:deliveries] 1. failedRuleChecks:\n' +
        safeStringifyForDiag(devDiagnostics.failedRuleChecks)
    );
    console.log(
      '[Stage5-DevDiag][B:deliveries] 2. existingDocSummary:\n' +
        safeStringifyForDiag(devDiagnostics.existingDocSummary)
    );
    console.log(
      '[Stage5-DevDiag][B:deliveries] 3. payloadSummary:\n' +
        safeStringifyForDiag(devDiagnostics.payloadSummary)
    );
    console.log(
      '[Stage5-DevDiag][B:deliveries] 4. missingKeys:\n' +
        safeStringifyForDiag(devDiagnostics.missingKeys)
    );
    console.log(
      '[Stage5-DevDiag][B:deliveries] 5. extraKeys:\n' +
        safeStringifyForDiag(devDiagnostics.extraKeys)
    );
    console.log(
      '[Stage5-DevDiag][B:deliveries] 6. disallowedChangedKeys:\n' +
        safeStringifyForDiag(devDiagnostics.disallowedChangedKeys)
    );
    console.log(
      '[Stage5-DevDiag][B:deliveries] 7. ruleChecks:\n' +
        safeStringifyForDiag(devDiagnostics.ruleChecks)
    );
    console.dir(devDiagnostics.fullReport, {depth: null});
  }

  const path = `deliveries/${delivery.id}`;
  try {
    await updateDoc(doc(db, 'deliveries', delivery.id), deliveryUpdatePayload);
    if (import.meta.env.DEV) {
      console.log(
        '[Stage5-DevDiag][B:deliveries] Passo B concluído com sucesso: ' +
          safeStringifyForDiag({path, status: outcome.status})
      );
    }
  } catch (error) {
    if (import.meta.env.DEV) {
      const exceptionDetails = {
        path,
        name: error instanceof Error ? error.name : typeof error,
        code:
          error && typeof error === 'object' && 'code' in error
            ? (error as {code?: unknown}).code
            : null,
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : null,
      };
      console.error(
        '[Stage5-DevDiag][B:deliveries] Passo B falhou — 1. failedRuleChecks:\n' +
          safeStringifyForDiag(devDiagnostics?.failedRuleChecks ?? [])
      );
      console.error(
        '[Stage5-DevDiag][B:deliveries] Passo B falhou — 2. existingDocSummary:\n' +
          safeStringifyForDiag(devDiagnostics?.existingDocSummary ?? null)
      );
      console.error(
        '[Stage5-DevDiag][B:deliveries] Passo B falhou — 3. payloadSummary:\n' +
          safeStringifyForDiag(devDiagnostics?.payloadSummary ?? null)
      );
      console.error(
        '[Stage5-DevDiag][B:deliveries] Passo B falhou — 4. missingKeys:\n' +
          safeStringifyForDiag(devDiagnostics?.missingKeys ?? [])
      );
      console.error(
        '[Stage5-DevDiag][B:deliveries] Passo B falhou — 5. extraKeys:\n' +
          safeStringifyForDiag(devDiagnostics?.extraKeys ?? [])
      );
      console.error(
        '[Stage5-DevDiag][B:deliveries] Passo B falhou — 6. disallowedChangedKeys:\n' +
          safeStringifyForDiag(devDiagnostics?.disallowedChangedKeys ?? [])
      );
      console.error(
        '[Stage5-DevDiag][B:deliveries] Passo B falhou — 7. ruleChecks:\n' +
          safeStringifyForDiag(devDiagnostics?.ruleChecks ?? null)
      );
      console.error(
        '[Stage5-DevDiag][B:deliveries] Passo B falhou — 8. Exceção Firestore completa:\n' +
          safeStringifyForDiag(exceptionDetails)
      );
      console.error(
        '[Stage5-DevDiag][B:deliveries] COMPACT:' +
          JSON.stringify({
            path,
            code: exceptionDetails.code,
            rawServerReadConfirmed:
              devDiagnostics?.ruleChecks?.rawServerReadConfirmed ?? false,
            failedRuleChecks: devDiagnostics?.failedRuleChecks ?? [],
            statusBefore: devDiagnostics?.existingDocSummary?.statusBefore,
            statusAfter: devDiagnostics?.payloadSummary?.statusAfter,
            auditBefore: devDiagnostics?.existingDocSummary?.auditTrailLength,
            auditAfter: devDiagnostics?.payloadSummary?.auditTrailLengthAfter,
            createdAtType: devDiagnostics?.existingDocSummary?.createdAtType,
            updatedAtType: devDiagnostics?.payloadSummary?.updatedAtType,
            correctionCount:
              devDiagnostics?.existingDocSummary?.correctionCount,
            totalDispatchedQty:
              devDiagnostics?.existingDocSummary?.totalDispatchedQty,
            totalDeliveredQty:
              devDiagnostics?.payloadSummary?.totalDeliveredQty,
            totalPendingQty: devDiagnostics?.payloadSummary?.totalPendingQty,
            receivedByLen: devDiagnostics?.payloadSummary?.receivedByLen,
            deliveredAtLen: devDiagnostics?.payloadSummary?.deliveredAtLen,
            changedKeys: devDiagnostics?.payloadSummary?.changedKeys ?? [],
            disallowedChangedKeys: devDiagnostics?.disallowedChangedKeys ?? [],
            missingKeys: devDiagnostics?.missingKeys ?? [],
            extraKeys: devDiagnostics?.extraKeys ?? [],
            immutableTamperedKeys:
              devDiagnostics?.payloadSummary?.immutableTamperedKeys ?? [],
          })
      );
      console.dir(
        {
          exceptionDetails,
          ...(devDiagnostics?.fullReport ?? {}),
        },
        {depth: null}
      );
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  // Step 3: Safely advance linked order when delivery concludes and all active notes of this order are concluded
  if (
    linkedOrder &&
    (linkedOrder.status === 'em_distribuicao' ||
      linkedOrder.status === 'pronta_expedicao') &&
    isDeliveryConcluded(outcome.status)
  ) {
    const activeOrderNotes = allOrderNotes.filter(
      (n) => n.orderId === linkedOrder.id && n.status === 'emitida'
    );
    const otherActiveNotesDone = activeOrderNotes.every((n) => {
      if (n.id === delivery.deliveryNoteId) return true;
      return allOrderDeliveries.some(
        (d) =>
          d.deliveryNoteId === n.id &&
          isDeliveryConcluded(d.status)
      );
    });

    if (otherActiveNotesDone) {
      const anyOrderDivergence =
        outcome.hasDivergence ||
        activeOrderNotes.some((n) => n.hasDivergence) ||
        allOrderDeliveries.some(
          (d) =>
            d.orderId === linkedOrder.id &&
            d.id !== delivery.id &&
            d.status !== 'distribuicao_interrompida' &&
            d.hasDivergence
        );
      const targetOrderStatus = anyOrderDivergence
        ? 'entregue_com_divergencia'
        : 'entregue';
      if (import.meta.env.DEV) {
        console.info(
          '[Stage5-DevDiag][C:orders] Preparando atualização da encomenda:',
          {
            orderId: linkedOrder.id,
            fromStatus: linkedOrder.status,
            toStatus: targetOrderStatus,
            hasDivergence: anyOrderDivergence,
          }
        );
      }
      if (linkedOrder.status === 'pronta_expedicao') {
        await transitionOrderStatus(
          linkedOrder.id,
          'pronta_expedicao',
          'em_distribuicao'
        );
      }
      await transitionOrderStatus(
        linkedOrder.id,
        'em_distribuicao',
        targetOrderStatus,
        anyOrderDivergence
          ? outcome.divergenceSummary ||
              `Divergência registada na entrega ${delivery.code}`
          : ''
      );
      if (import.meta.env.DEV) {
        console.info(
          '[Stage5-DevDiag][C:orders] Passo C concluído com sucesso.'
        );
      }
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
  if (err) throw new Error(err);

  const c = BLUEPRINT_CONSTRAINTS.delivery;
  const cleanReason = reason.trim().slice(0, c.interruptionMax);
  const cleanNotes = notes.trim().slice(0, c.notesMax);
  const cleanOp = operatorName.trim().slice(0, 120) || delivery.distributorName;
  const nowIso = new Date().toISOString();

  const nextTrail = [
    ...delivery.auditTrail.slice(-29),
    `${nowIso} · Distribuição interrompida por ${cleanOp}: ${cleanReason}`,
  ];

  const path = `deliveries/${delivery.id}`;
  try {
    await updateDoc(doc(db, 'deliveries', delivery.id), {
      status: 'distribuicao_interrompida',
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
    rawInput.lines.some((l) => l.deliveredQty > l.dispatchedQty);
  const cleanOverLimitJustification = cleanOverLimitAuth
    ? rawInput.overLimitJustification.trim().slice(0, c.justificationMax)
    : '';
  const nowIso = new Date().toISOString();

  const outcome = evaluateDeliveryOutcome(
    rawInput.lines,
    cleanOverLimitAuth,
    rawInput.mode
  );

  // Step 1: Update changed delivery_items with explicit correction audit metadata BEFORE updating parent
  const lineById = new Map(rawInput.lines.map((l) => [l.itemId, l]));
  const itemsToUpdate = allDeliveryItems
    .map((existing) => {
      const patch = lineById.get(existing.id);
      if (!patch) return null;
      const deliveredQty = normalizeProductionQty(
        patch.deliveredQty,
        existing.unit
      );
      const isRecorded = rawInput.mode === 'concluir' || patch.isRecorded;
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
    .filter((x): x is NonNullable<typeof x> => x !== null);

  try {
    for (let i = 0; i < itemsToUpdate.length; i += 2) {
      const chunk = itemsToUpdate.slice(i, i + 2);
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
          correctedAt: nowIso,
          correctionReason: cleanCorrectionReason,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'delivery_items');
  }

  // Step 2: Update parent delivery incrementing correctionCount and appending to auditTrail
  const nextTrail = [
    ...delivery.auditTrail.slice(-29),
    `${nowIso} · Correção auditada #${delivery.correctionCount + 1} por ${cleanCorrectedBy}: ${cleanCorrectionReason}`,
  ];

  const path = `deliveries/${delivery.id}`;
  try {
    await updateDoc(doc(db, 'deliveries', delivery.id), {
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
      correctionCount: delivery.correctionCount + 1,
      lastCorrectedBy: cleanCorrectedBy,
      lastCorrectedAt: nowIso,
      lastCorrectionReason: cleanCorrectionReason,
      auditTrail: nextTrail,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  return outcome.status;
}

export {computeDashboardDeliveryMetrics};



