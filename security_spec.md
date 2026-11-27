# Security Specification — PÃO EM ORDEM

## 1. Data Invariants
1. **Strict Ownership**: Every document in `workspaces`, `clients`, `products`, `orders`, and `order_items` must contain `ownerId == request.auth.uid`, and `request.auth.token.email_verified == true`.
2. **Relational Integrity**:
   - An `Order` cannot be created unless its referenced `clientId` exists in `/clients/{clientId}` and belongs to `request.auth.uid`.
   - An `OrderItem` cannot be created unless its referenced `orderId` exists in `/orders/{orderId}` and `productId` exists in `/products/{productId}`, both owned by `request.auth.uid`.
3. **Immutable Audit Fields**: `ownerId`, `createdAt`, and `isTestData` are immutable after creation; `createdAt` and `updatedAt` must strictly equal `request.time`.
4. **Volumetric & Format Bounds**: All document IDs match `^[a-zA-Z0-9_\-]+$` and `<= 128` chars; all strings have strict `.size()` upper bounds; numeric prices and quantities are bounded; no shadow fields are permitted (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly` on update).
5. **Terminal State Locking**: Once an `Order` reaches terminal state or a `Delivery` reaches `entregue` / `entregue_com_divergencia`, silent edits are blocked; concluded deliveries only accept audited corrections with mandatory reason, operator, timestamp, and `auditTrail` increment.
6. **Delivery Note Eligibility Guard**: A `Delivery` can only be created from an owned `delivery_notes` document whose `status == 'emitida'`; annulled or rectified guides are strictly rejected at the rule layer.
7. **Zero Query Delegation**: All `allow list` rules strictly evaluate `resource.data.ownerId == request.auth.uid` without `get()` or `exists()` calls.

## 2. The "Dirty Dozen" + Stage 5 Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Create or read `/clients/c1` or `/deliveries/d1` with `auth == null`.
2. **Unverified Email Write**: Create `/clients/c1` or `/deliveries/d1` with `auth.token.email_verified == false`.
3. **Identity Spoofing on Create**: Create `/clients/c1` or `/deliveries/d1` with `ownerId: "other-uid"`.
4. **Shadow Field Injection**: Create `/products/p1` or `/deliveries/d1` including `{ isAdmin: true }`.
5. **Cross-Tenant Get / List**: Read `/clients/c1` or `/deliveries/d1` where `resource.data.ownerId != auth.uid`.
6. **ID Poisoning**: Create `/clients/bad$id..slash` violating `^[a-zA-Z0-9_\-]+$`.
7. **Denial of Wallet String Exhaustion**: Create `/clients/c1` with `notes` > 500 chars or `/deliveries/d1` with `notes` > 500 chars.
8. **Invalid Enum / Value Poisoning**: Create `/products/p1` with `category: "Invalid"` or `/delivery_items/di1` with `deliveredQty: -5`.
9. **Client Timestamp Forgery**: Create `/products/p1` or `/deliveries/d1` with `createdAt` set to a manual past timestamp instead of `request.time`.
10. **Immutable Field Mutation**: Update `/clients/c1` or `/deliveries/d1` attempting to modify `ownerId`, `deliveryNoteId`, or `createdAt`.
11. **Orphaned / Blocked Guide Reference**: Create `/deliveries/d_bad` referencing an `anulada` or `retificada` `deliveryNoteId`.
12. **Concluded Delivery Silent Edit & Over-Limit / Missing Reason**: Silently update `/deliveries/d_entregue` without `lastCorrectionReason`/`lastCorrectedBy`/`auditTrail` increment, or record `deliveredQty > dispatchedQty` without `overLimitAuthorized`, or `deliveredQty < dispatchedQty` without `divergenceReason`.
