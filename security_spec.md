# Security Specification — Moul L'Khedma (`serviceproviders-530c4`)

## 1. Data Invariants
1. **Default-Deny Catch-All**: All paths not explicitly matched (`match /{document=**}`) deny all reads and writes.
2. **PII Isolation (`users/{uid}`)**: Because `users/{uid}` contains PII (`phone` in `+212` format), `get` and `list` access is strictly restricted to the document owner (`request.auth.uid == uid`) or a verified administrator (`isAdmin()`). Blanket `isSignedIn()` reads are forbidden.
3. **Self-Assigned Verification Prevention**: On user creation (`users/{uid}`), `verifiedBadge` MUST be `false` unless written by `isAdmin()`. During client/provider profile updates, users cannot modify `verifiedBadge`, `uid`, or `createdAt`.
4. **Strict Moroccan Schema & Bounds**:
   - `role` must be `'client'` or `'provider'`.
   - `phone` must match `^\+212[5-7][0-9]{8}$` and be between 12 and 16 chars.
   - `city` must be one of `'Casablanca'`, `'Rabat'`, `'Marrakech'`, `'Tangier'`, `'Fes'`, `'Agadir'`.
   - `languagePref` must be `'fr'` or `'ar'`.
   - `createdAt` and `updatedAt` must equal authoritative server time `request.time`.
5. **Service Request Ownership & Terminal Locking (`requests/{requestId}`)**:
   - A `ServiceRequest` can only be created when `clientId == request.auth.uid`, `exists(/databases/$(database)/documents/users/$(request.auth.uid))`, and initial `status == 'pending'`.
   - Once `status` reaches `'completed'` or `'cancelled'`, terminal state locking prevents further client/provider mutations.
   - List queries on `/requests/{requestId}` must filter by `resource.data.clientId == request.auth.uid || resource.data.providerId == request.auth.uid`.

## 2. The "Dirty Dozen" Payloads
1. **Unauthenticated Profile Creation**: `auth = null`, creating `/users/user_1` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: `auth.token.email_verified = false`, creating `/users/user_1` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on User Create**: `auth.uid = 'user_1'`, writing `/users/user_2` or setting `uid: 'user_2'` -> `PERMISSION_DENIED`.
4. **Privilege Escalation (`verifiedBadge: true`) on Create**: `auth.uid = 'user_1'` setting `verifiedBadge: true` on registration -> `PERMISSION_DENIED`.
5. **Shadow Field Injection on Profile**: Payload includes `isAdmin: true` or `ghostField: 'x'` -> Rejected by `hasOnly()`.
6. **Invalid Moroccan Phone Format**: `phone: '0661234567'` (missing `+212`) or `phone: '+33612345678'` -> Rejected by regex `^\+212[5-7][0-9]{8}$`.
7. **Unsupported City Injection**: `city: 'Paris'` -> Rejected by city enum check.
8. **Cross-Customer PII Read**: `auth.uid = 'user_2'` attempting `get(/users/user_1)` -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: `createdAt` set to past/future timestamp instead of `request.time` -> `PERMISSION_DENIED`.
10. **Immutable Field Tampering on Update**: Modifying `createdAt` or `uid` on `/users/user_1` -> `PERMISSION_DENIED`.
11. **Orphaned Booking Creation**: Creating `/bookings/bk_1` when `/users/$(request.auth.uid)` does not exist -> `PERMISSION_DENIED`.
12. **Terminal State Re-opening**: Non-admin updating `/bookings/bk_1` when `resource.data.status` is `'reviewed'` or `'cancelled'` -> `PERMISSION_DENIED`.

## 3. Admin Dashboard RBAC & Audit Invariants
- **Bootstrapped Admin Guard**: `isAdmin()` requires `request.auth.token.email_verified == true` AND either `request.auth.token.email == 'wahbi.rachid@gmail.com'` or `exists(/databases/$(database)/documents/admins/$(request.auth.uid))`. Unverified emails spoofing the admin address are strictly denied.
- **Admin CIN Verification (`/users/{uid}` & `/providers/{uid}`)**: Verified admins can update `verifiedBadge` and availability across provider/user documents while schema validation (`isValidUserProfile`, `isValidProviderProfile`) and immutable fields (`uid`, `createdAt`) remain strictly enforced.
- **Admin Booking & CMI Escrow Oversight (`/bookings/{bookingId}`)**: Verified admins can list all bookings, release CMI escrow (`paymentStatus: 'paid'`), or override disputed booking states while preserving `isValidBooking(incoming())` and immutable `clientId`, `providerId`, and `createdAt`.
- **Admin Review Moderation (`/reviews/{reviewId}`)**: Verified admins can delete policy-violating reviews; non-admins are denied.
- **Immutable Audit Trail (`/adminLogs/{logId}`)**: Only verified admins can read and append audit log entries (`incoming().adminUid == request.auth.uid && incoming().createdAt == request.time`). Updates and deletes on `/adminLogs/{logId}` are permanently forbidden for all actors, including admins.

## 4. Lead Credit Financial Isolation & Private Contact Master Gate
1. **Provider Wallets (`/provider_wallets/{uid}`)**:
   - `get` restricted to the owning registered provider (`request.auth.uid == uid && isRegisteredProvider()`) or verified admin (`isAdmin()`). Non-provider clients and other providers are denied.
   - `list` restricted strictly to `isAdmin()`.
   - `create` by owner requires `isRegisteredProvider()` and enforces zero-balance bootstrap (`balance == 0`, `welcomeBonusClaimed == false`, `totalPurchasedMAD == 0`, `proPassExpiresAt == null`, no `priorityNeighborhoods`).
   - `update` by owner forbids increasing balance or modifying `artisanRefCode`, `welcomeBonusClaimed`, `totalPurchasedMAD`, or `proPassExpiresAt`. Balance decrements (1..5 credits) require `isVerifiedCinProvider()`; `priorityNeighborhoods` edits require an active Pro Pass (`existing().proPassExpiresAt > request.time`).
   - `delete` is permanently forbidden (`false`).
2. **Immutable Wallet Ledger (`/wallet_ledger/{txId}`)**:
   - `get` restricted to owning registered provider (`existing().uid == request.auth.uid && isRegisteredProvider()`) or `isAdmin()`.
   - `list` enforces `resource.data.uid == request.auth.uid || isAdmin()`.
   - `create` enforces sign-vs-type invariants (`lead_unlock` strictly `-5..-1`; `welcome_bonus`/`topup_*`/`refund` strictly `1..1000`). Non-admins may ONLY append `lead_unlock` entries paired atomically with both a verified CIN lead unlock (`leads/{leadId}`) and an exact wallet balance debit (`provider_wallets/{uid}`).
   - `update` and `delete` are permanently forbidden for all actors (`false`).
3. **Top-Up Requests (`/topup_requests/{reqId}`)**:
   - Only registered providers (`isRegisteredProvider()`) may read their own requests or submit `pending` top-up requests matching fixed pack tuples (`depart`, `artisan`, `equipe`). Only `isAdmin()` may transition `pending` -> `approved` or `rejected` with an explicit `affectedKeys().hasOnly(...)` gate preserving `receiptUrl`.
4. **Private Lead Contact Master Gate (`/leads/{leadId}/private/contact`)**:
   - `list` is permanently forbidden (`false`).
   - `get` is restricted to `isAdmin()`, the owning client verified against parent `leads/{leadId}.clientId`, or an active CIN-verified provider (`isActiveVerifiedUser() && isVerifiedCinProvider()`) who is currently listed in `leads/{leadId}.unlockedBy`, NOT in `refundedUids`, while the lead status is `'open'` or `'closed_to_quotes'`.
   - `create` verifies parent lead ownership via `existsAfter` + `getAfter(leads/{leadId}).data.clientId == request.auth.uid` to prevent contact hijacking.
   - `update` verifies parent lead ownership and enforces `affectedKeys().hasOnly(['clientName', 'clientPhone', 'clientWhatsapp', 'exactAddress', 'updatedAt'])`.


