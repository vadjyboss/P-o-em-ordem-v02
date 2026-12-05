export const DEMO_RESET_COLLECTION_ORDER = [
  'return_items',
  'returns',
  'delivery_conference_items',
  'delivery_conferences',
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

export interface DemoResetRecord {
  id: string;
  ownerId?: unknown;
  isTestData?: unknown;
  [field: string]: unknown;
}

interface RecordReference {
  source: (typeof DEMO_RESET_COLLECTION_ORDER)[number];
  field: string;
  target: (typeof DEMO_RESET_COLLECTION_ORDER)[number];
}

const recordReferences: RecordReference[] = [
  {source: 'orders', field: 'clientId', target: 'clients'},
  {source: 'order_items', field: 'orderId', target: 'orders'},
  {source: 'order_items', field: 'productId', target: 'products'},
  {source: 'production_sheets', field: 'sourceOrderIds', target: 'orders'},
  {source: 'production_items', field: 'sheetId', target: 'production_sheets'},
  {source: 'production_items', field: 'productId', target: 'products'},
  {source: 'delivery_notes', field: 'orderId', target: 'orders'},
  {
    source: 'delivery_notes',
    field: 'productionSheetId',
    target: 'production_sheets',
  },
  {source: 'delivery_notes', field: 'clientId', target: 'clients'},
  {source: 'delivery_note_items', field: 'noteId', target: 'delivery_notes'},
  {source: 'delivery_note_items', field: 'orderId', target: 'orders'},
  {
    source: 'delivery_note_items',
    field: 'orderItemId',
    target: 'order_items',
  },
  {source: 'delivery_note_items', field: 'productId', target: 'products'},
  {source: 'deliveries', field: 'deliveryNoteId', target: 'delivery_notes'},
  {source: 'deliveries', field: 'orderId', target: 'orders'},
  {source: 'deliveries', field: 'clientId', target: 'clients'},
  {source: 'delivery_items', field: 'deliveryId', target: 'deliveries'},
  {source: 'delivery_items', field: 'deliveryNoteId', target: 'delivery_notes'},
  {
    source: 'delivery_items',
    field: 'deliveryNoteItemId',
    target: 'delivery_note_items',
  },
  {source: 'delivery_items', field: 'orderId', target: 'orders'},
  {source: 'delivery_items', field: 'productId', target: 'products'},
  {
    source: 'delivery_conferences',
    field: 'deliveryId',
    target: 'deliveries',
  },
  {
    source: 'delivery_conferences',
    field: 'deliveryNoteId',
    target: 'delivery_notes',
  },
  {source: 'delivery_conferences', field: 'orderId', target: 'orders'},
  {source: 'delivery_conferences', field: 'clientId', target: 'clients'},
  {
    source: 'delivery_conference_items',
    field: 'conferenceId',
    target: 'delivery_conferences',
  },
  {
    source: 'delivery_conference_items',
    field: 'deliveryId',
    target: 'deliveries',
  },
  {
    source: 'delivery_conference_items',
    field: 'deliveryItemId',
    target: 'delivery_items',
  },
  {source: 'delivery_conference_items', field: 'orderId', target: 'orders'},
  {
    source: 'delivery_conference_items',
    field: 'productId',
    target: 'products',
  },
  {source: 'returns', field: 'conferenceId', target: 'delivery_conferences'},
  {source: 'returns', field: 'deliveryId', target: 'deliveries'},
  {source: 'returns', field: 'deliveryNoteId', target: 'delivery_notes'},
  {source: 'returns', field: 'orderId', target: 'orders'},
  {source: 'returns', field: 'clientId', target: 'clients'},
  {source: 'return_items', field: 'returnId', target: 'returns'},
  {source: 'return_items', field: 'deliveryId', target: 'deliveries'},
  {source: 'return_items', field: 'deliveryItemId', target: 'delivery_items'},
  {source: 'return_items', field: 'productId', target: 'products'},
];

export function getDemoResetRecordIds(
  ownerId: string,
  recordsByCollection: Record<string, DemoResetRecord[]>
): Record<string, string[]> {
  const demoIds = new Map<string, Set<string>>();
  for (const collectionName of DEMO_RESET_COLLECTION_ORDER) {
    const records = recordsByCollection[collectionName] ?? [];
    demoIds.set(
      collectionName,
      new Set(
        records
          .filter(
            (record) =>
              record.ownerId === ownerId && record.isTestData === true
          )
          .map((record) => record.id)
      )
    );
  }

  const protectedIds = new Map<string, Set<string>>();
  for (const collectionName of DEMO_RESET_COLLECTION_ORDER) {
    protectedIds.set(collectionName, new Set<string>());
  }

  let protectionsChanged = true;
  while (protectionsChanged) {
    protectionsChanged = false;
    for (const reference of recordReferences) {
      const demoSources = demoIds.get(reference.source) ?? new Set<string>();
      const demoTargets = demoIds.get(reference.target) ?? new Set<string>();
      const protectedSources = protectedIds.get(reference.source);
      const protectedTargets = protectedIds.get(reference.target);
      for (const source of recordsByCollection[reference.source] ?? []) {
        if (source.ownerId !== ownerId) continue;
        const sourceIsProtectedDemo =
          demoSources.has(source.id) &&
          (protectedSources?.has(source.id) ?? false);
        const value = source[reference.field];
        const linkedIds = Array.isArray(value)
          ? value.filter((id): id is string => typeof id === 'string')
          : typeof value === 'string'
            ? [value]
            : [];
        for (const linkedId of linkedIds) {
          if (demoTargets.has(linkedId)) {
            const targetIsProtected = protectedTargets?.has(linkedId) ?? false;
            if (
              protectedTargets &&
              !targetIsProtected &&
              (source.isTestData !== true || sourceIsProtectedDemo)
            ) {
              protectedTargets.add(linkedId);
              protectionsChanged = true;
            }
            if (
              source.isTestData === true &&
              targetIsProtected &&
              protectedSources &&
              !protectedSources.has(source.id)
            ) {
              protectedSources.add(source.id);
              protectionsChanged = true;
            }
          }
        }
      }
    }
  }

  return Object.fromEntries(
    DEMO_RESET_COLLECTION_ORDER.map((collectionName) => [
      collectionName,
      Array.from(demoIds.get(collectionName) ?? []).filter(
        (id) => !protectedIds.get(collectionName)?.has(id)
      ),
    ])
  );
}
