import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { resolveFirebaseConfig } from './src/firebase.ts';

const rulesContent = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
const storageRulesContent = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8');
const envExampleContent = fs.readFileSync(path.resolve(process.cwd(), '.env.example'), 'utf8');

test('Dirty Dozen #1 & #2: Global default-deny and verified email guard exist in firestore.rules', () => {
  assert.ok(rulesContent.includes('match /{document=**} {\n      allow read, write: if false;\n    }'));
  assert.ok(rulesContent.includes('request.auth.token.email_verified == true'));
});

test('Dirty Dozen #3 & #4: Users can only edit their own users/{uid} and providers/{uid} documents, and cannot self-assign verifiedBadge', () => {
  assert.ok(rulesContent.includes('incoming().uid == request.auth.uid'));
  assert.ok(rulesContent.includes('request.auth.uid == uid'));
  assert.ok(rulesContent.includes('(incoming().verifiedBadge == false || isAdmin())'));
  assert.ok(rulesContent.includes('incoming().verifiedBadge == existing().verifiedBadge'));
});

test('Dirty Dozen #5, #6, #7: Anyone can read providers and reviews while writes remain strictly validated', () => {
  assert.ok(rulesContent.includes('match /providers/{uid}'));
  assert.ok(rulesContent.includes('allow get: if isValidId(uid);'));
  assert.ok(rulesContent.includes('allow list: if true;'));
  assert.ok(rulesContent.includes('match /reviews/{reviewId}'));
  assert.ok(rulesContent.includes('allow get: if isValidId(reviewId);'));
});

test('Dirty Dozen #8, #9, #10: PII isolation on /users/{uid}, request.time enforcement, and immutable fields', () => {
  assert.ok(rulesContent.includes('allow get: if isSignedIn() && isValidId(uid) && (request.auth.uid == uid || isAdmin());'));
  assert.ok(rulesContent.includes('incoming().createdAt == request.time'));
  assert.ok(rulesContent.includes('incoming().createdAt == existing().createdAt'));
});

test('Dirty Dozen #11 & #12: Only authenticated users can create bookings; only involved clientId or providerId can read/update bookings or send messages in chats/{bookingId}/messages', () => {
  assert.ok(rulesContent.includes('match /bookings/{bookingId}'));
  assert.ok(rulesContent.includes('(existing().clientId == request.auth.uid || existing().providerId == request.auth.uid || isAdmin())'));
  assert.ok(rulesContent.includes('(resource.data.clientId == request.auth.uid || resource.data.providerId == request.auth.uid)'));
  assert.ok(rulesContent.includes('match /chats/{bookingId}/messages/{messageId}'));
  assert.ok(rulesContent.includes('get(/databases/$(database)/documents/bookings/$(bookingId)).data.clientId == request.auth.uid'));
  assert.ok(rulesContent.includes('get(/databases/$(database)/documents/bookings/$(bookingId)).data.providerId == request.auth.uid'));
});

test('Storage Rules: Default-deny, public portfolio read, owner-only writes, and 5MB image validation enforced', () => {
  assert.ok(storageRulesContent.includes('service firebase.storage'));
  assert.ok(storageRulesContent.includes('match /{allPaths=**} {\n      allow read, write: if false;\n    }'));
  assert.ok(storageRulesContent.includes('match /providers/{uid}/portfolio/{fileName}'));
  assert.ok(storageRulesContent.includes('request.resource.size <= 5 * 1024 * 1024'));
  assert.ok(storageRulesContent.includes("request.resource.contentType.matches('image/.*')"));
});

test('Firebase Env Config: resolveFirebaseConfig reads VITE_FIREBASE_* with fallbacks', () => {
  assert.ok(envExampleContent.includes('VITE_FIREBASE_API_KEY='));
  assert.ok(envExampleContent.includes('VITE_FIREBASE_AUTH_DOMAIN='));
  assert.ok(envExampleContent.includes('VITE_FIREBASE_PROJECT_ID="serviceproviders-530c4"'));

  const customEnvConfig = resolveFirebaseConfig(
    {
      VITE_FIREBASE_API_KEY: 'custom-env-key',
      VITE_FIREBASE_PROJECT_ID: 'serviceproviders-530c4',
    },
    {}
  );
  assert.equal(customEnvConfig.apiKey, 'custom-env-key');
  assert.equal(customEnvConfig.projectId, 'serviceproviders-530c4');
  assert.equal(customEnvConfig.authDomain, 'serviceproviders-530c4.firebaseapp.com');

  const defaultFallback = resolveFirebaseConfig({}, {});
  assert.equal(defaultFallback.apiKey, 'AIzaSyCCKsGk1BDttfuzSYnjMG9kPdzb3p31QfE');
  assert.equal(defaultFallback.authDomain, 'serviceproviders-530c4.firebaseapp.com');
  assert.equal(defaultFallback.projectId, 'serviceproviders-530c4');
  assert.equal(defaultFallback.storageBucket, 'serviceproviders-530c4.firebasestorage.app');
  assert.equal(defaultFallback.messagingSenderId, '63222145541');
  assert.equal(defaultFallback.appId, '1:63222145541:web:6e910b8942d1641661f26c');
  assert.equal(defaultFallback.firestoreDatabaseId, 'ai-studio-721fde67-a110-4e25-bcc2-2f011a526460');

  // Regression guard: invalid uppercase "DEFAULT" env var must not break Firestore connection
  const invalidDbEnv = resolveFirebaseConfig(
    {
      VITE_FIREBASE_PROJECT_ID: 'serviceproviders-530c4',
      VITE_FIREBASE_FIRESTORE_DATABASE_ID: 'DEFAULT',
    },
    {
      projectId: 'serviceproviders-530c4',
      firestoreDatabaseId: 'ai-studio-721fde67-a110-4e25-bcc2-2f011a526460',
    }
  );
  assert.equal(invalidDbEnv.firestoreDatabaseId, 'ai-studio-721fde67-a110-4e25-bcc2-2f011a526460');

  const appCheckEnv = resolveFirebaseConfig(
    {
      VITE_FIREBASE_RECAPTCHA_SITE_KEY: '6LeTestSiteKey123',
    },
    {}
  );
  assert.equal(appCheckEnv.recaptchaSiteKey, '6LeTestSiteKey123');
});

test('Hardened Workflow Rules: sequential booking state machine, deterministic reviewId, atomic rating aggregation, and Storage DB ID', () => {
  assert.ok(rulesContent.includes("existing().status == 'in_progress'"));
  assert.ok(rulesContent.includes("existing().paymentMethod == 'cash_on_completion' && incoming().paymentStatus == 'paid'"));
  assert.ok(rulesContent.includes("incoming().paymentMethod == 'cash_on_completion'"));
  assert.ok(rulesContent.includes('reviewId == incoming().bookingId'));
  assert.ok(rulesContent.includes("getAfter(/databases/$(database)/documents/bookings/$(reviewId)).data.status == 'reviewed'"));
  assert.ok(rulesContent.includes('incoming().reviewCount == existing().reviewCount + 1'));
  assert.ok(storageRulesContent.includes('/databases/ai-studio-721fde67-a110-4e25-bcc2-2f011a526460/documents/bookings/$(bookingId)'));
});

test('Admin Dashboard RBAC & Audit Rules: claims/admins RBAC (no hardcoded personal Gmail), admin list access, review moderation delete, and append-only adminLogs', () => {
  assert.equal(rulesContent.includes('wahbi.rachid@gmail.com'), false, 'Personal Gmail must not be hardcoded in firestore.rules');
  assert.equal(storageRulesContent.includes('wahbi.rachid@gmail.com'), false, 'Personal Gmail must not be hardcoded in storage.rules');
  assert.ok(rulesContent.includes('request.auth.token.admin == true'));
  assert.ok(rulesContent.includes('exists(/databases/$(database)/documents/admins/$(request.auth.uid))'));
  assert.ok(rulesContent.includes('allow list: if (isSignedIn() && resource.data.uid == request.auth.uid) || isAdmin();'));
  assert.ok(rulesContent.includes('allow delete: if isVerifiedUser() && isValidId(reviewId) && isAdmin();'));
  assert.ok(rulesContent.includes('match /adminLogs/{logId}'));
  assert.ok(rulesContent.includes('function isValidAdminLog(data)'));
  assert.ok(rulesContent.includes('data.adminUid == request.auth.uid'));
  assert.ok(rulesContent.includes('allow update, delete: if false;'));
});

test('Phase 2 & 3 Security Policy Audit: non-admins cannot tamper with estimatedMad (final_price), verifiedBadge (is_verified), ratingAvg, withdrawals, or systemSettings', () => {
  // Dual role 'both' supported in user schema
  assert.ok(rulesContent.includes("data.role == 'both'"));
  // Immutable price lock for non-admin updates
  assert.ok(rulesContent.includes('incoming().estimatedMad == existing().estimatedMad'));
  // Escrow refund & dispute split statuses enforced in rules
  assert.ok(rulesContent.includes("data.paymentStatus == 'refunded'"));
  assert.ok(rulesContent.includes("data.paymentStatus == 'disputed_split'"));
  // Withdrawals & SystemSettings protected by admin RBAC
  assert.ok(rulesContent.includes('match /withdrawals/{withdrawalId}'));
  assert.ok(rulesContent.includes('match /systemSettings/{configId}'));
});

test('Architect Audit Hardening: safe asset URLs, full array validation, financial invariants, chat anti-spoofing, and storage/server controls', () => {
  // Asset URL sanitization and full list validation (no unvalidated tail items)
  assert.ok(rulesContent.includes('function isSafeAssetUrl(url)'));
  assert.ok(rulesContent.includes('function isValidSkillList(skills)'));
  assert.ok(rulesContent.includes('function isValidPortfolioList(images)'));
  assert.ok(rulesContent.includes('images.size() <= 8'));
  assert.ok(rulesContent.includes('function isValidPortfolioGalleryItem(item)'));
  assert.ok(rulesContent.includes('function isValidPortfolioGalleryList(items)'));
  assert.ok(rulesContent.includes("'portfolioGallery'"));

  // Strict COD booking invariants + revised quote validation + atomic completedJobs increment
  assert.ok(rulesContent.includes('function isValidRevisedQuote(q)'));
  assert.ok(rulesContent.includes("'cmiEscrowEnabled'"));
  assert.ok(rulesContent.includes('incoming().providerId != request.auth.uid'));
  assert.ok(rulesContent.includes("incoming().paymentStatus == 'unpaid_cod'"));
  assert.ok(rulesContent.includes("incoming().completedJobs == existing().get('completedJobs', 0) + 1"));
  assert.ok(rulesContent.includes("getAfter(/databases/$(database)/documents/bookings/$(incoming().lastCompletedBookingId)).data.status == 'completed'"));

  // Chat list fixed via parent booking lookup + anti-spoofing on message creation
  assert.ok(rulesContent.includes('allow list: if isVerifiedUser() &&'));
  assert.ok(rulesContent.includes('incoming().clientId == get(/databases/$(database)/documents/bookings/$(bookingId)).data.clientId'));
  assert.ok(rulesContent.includes('incoming().providerId == get(/databases/$(database)/documents/bookings/$(bookingId)).data.providerId'));

  // Withdrawal KYC & provider checks
  assert.ok(rulesContent.includes('incoming().amountMad >= get(/databases/$(database)/documents/systemSettings/global).data.minWithdrawalMad'));
  assert.ok(rulesContent.includes('get(/databases/$(database)/documents/providers/$(request.auth.uid)).data.verifiedBadge == true'));

  // Storage email verification, Admin read access, and exists() guard
  assert.ok(storageRulesContent.includes('function isVerifiedUser()'));
  assert.ok(storageRulesContent.includes('function isAdmin()'));
  assert.ok(storageRulesContent.includes('firestore.exists('));

  // Atomic client/provider profile bootstrap on both providers and bookings creation
  const existsAfterMatches =
    rulesContent.match(/existsAfter\(\/databases\/\$\(database\)\/documents\/users\/\$\(request\.auth\.uid\)\)/g) || [];
  assert.ok(existsAfterMatches.length >= 2);

  // Auth audit hardening: custom claims + admins/{uid} RBAC (no hardcoded Gmail), and Phone Auth verification support
  assert.ok(rulesContent.includes('request.auth.token.admin == true'));
  assert.equal(rulesContent.includes('wahbi.rachid@gmail.com'), false);
  assert.ok(rulesContent.includes("'phone_number' in request.auth.token"));
  assert.ok(storageRulesContent.includes('request.auth.token.admin == true'));
  assert.ok(storageRulesContent.includes("'phone_number' in request.auth.token"));
});

test('Open Client Job Board & Proposal Privacy Rules: validated jobPosts, isolated Maâlem quotes, diploma fields, and jobPosts Storage uploads', () => {
  // Maâlem card diploma fields supported safely
  assert.ok(rulesContent.includes("'diplomaFr'"));
  assert.ok(rulesContent.includes("'diplomaAr'"));

  // Job posts schema & access rules
  assert.ok(rulesContent.includes('function isValidJobPost(data)'));
  assert.ok(rulesContent.includes('function isValidJobProposal(data)'));
  assert.ok(rulesContent.includes('match /jobPosts/{jobId}'));
  assert.ok(rulesContent.includes('match /proposals/{providerId}'));

  // Competing Maâlems cannot read each other's bids
  assert.ok(rulesContent.includes('request.auth.uid == providerId ||'));
  assert.ok(rulesContent.includes('existing().clientId == request.auth.uid ||'));
  assert.ok(rulesContent.includes('exists(/databases/$(database)/documents/providers/$(request.auth.uid))'));
  assert.ok(rulesContent.includes('incoming().clientId != request.auth.uid'));

  // Storage rule for job post problem photos
  assert.ok(storageRulesContent.includes('match /jobPosts/{jobId}/{userId}/{fileName}'));
});

test('Phase 2 Security & Indexes: 12 categories, /services catalog, strictly private /providerDocuments KYC (Firestore + Storage), /favorites, and firestore.indexes.json', () => {
  const categoryFnMatch = rulesContent.match(/function isValidCategory\(cat\)\s*\{[\s\S]*?\}/);
  assert.ok(categoryFnMatch, 'Missing isValidCategory function in firestore.rules');
  for (const cat of ['Menuiserie', 'Serrurerie', 'Électroménager', 'Jardinage', 'Déménagement', 'Maçonnerie']) {
    assert.ok(categoryFnMatch[0].includes(`'${cat}'`), `Missing category ${cat} in firestore.rules`);
  }

  // Services catalog rules
  assert.ok(rulesContent.includes('function isValidProviderService(data)'));
  assert.ok(rulesContent.includes('match /services/{serviceId}'));

  // Strictly private KYC documents in Firestore & Storage (owner cannot self-approve, no public read)
  assert.ok(rulesContent.includes('function isValidProviderKycDocument(data)'));
  assert.ok(rulesContent.includes('match /providerDocuments/{uid}'));
  assert.ok(rulesContent.includes("incoming().status == 'submitted'"));
  assert.ok(storageRulesContent.includes('match /providerDocuments/{uid}/{docType}/{fileName}'));
  assert.ok(storageRulesContent.includes('function isValidKycDocumentUpload()'));

  // Customer favorites owner isolation
  assert.ok(rulesContent.includes('match /favorites/{favoriteId}'));
  assert.ok(rulesContent.includes("favoriteId == request.auth.uid + '_' + incoming().providerId"));

  // Law 09-08 consent timestamp whitelisted on user profiles
  assert.ok(rulesContent.includes("'termsAcceptedAt'"));

  // Composite indexes file exists and parses cleanly
  const indexesRaw = fs.readFileSync(path.resolve(import.meta.dirname, 'firestore.indexes.json'), 'utf8');
  const parsed = JSON.parse(indexesRaw) as { indexes: Array<{ collectionGroup: string }> };
  const groups = new Set(parsed.indexes.map((i) => i.collectionGroup));
  for (const col of ['bookings', 'jobPosts', 'services', 'reviews', 'favorites', 'withdrawals', 'providerDocuments']) {
    assert.ok(groups.has(col), `Missing composite index for ${col} in firestore.indexes.json`);
  }
});

test('Phase 3 Quotations & Scheduling Rules: itemized proposal totals invariant, /providerAvailability, and /scheduleLocks', () => {
  assert.ok(rulesContent.includes("'laborCostMad'"));
  assert.ok(rulesContent.includes("'materialsCostMad'"));
  assert.ok(rulesContent.includes('data.laborCostMad + data.materialsCostMad == data.proposedPriceMad'));
  assert.ok(rulesContent.includes("'validUntilIso'"));
  assert.ok(rulesContent.includes('function isValidProviderAvailability(data)'));
  assert.ok(rulesContent.includes('match /providerAvailability/{uid}'));
  assert.ok(rulesContent.includes('function isValidScheduleLock(data)'));
  assert.ok(rulesContent.includes('match /scheduleLocks/{lockId}'));
  assert.ok(rulesContent.includes('existsAfter(/databases/$(database)/documents/bookings/$(incoming().bookingId))'));
  assert.ok(rulesContent.includes('function isValidJobPhotoList(photos)'));
  assert.equal(rulesContent.includes('function isValidJobPhotoList(list)'), false);
  assert.ok(rulesContent.includes('function isJobPostAssignedToProvider(jobAfterData, providerId)'));
  assert.ok(rulesContent.includes('function isValidScheduleLockForBooking(lockData, bookingData)'));
  assert.ok(rulesContent.includes('return isVerifiedUser() && (isNotSuspended() || isAdmin());'));
  assert.ok(rulesContent.includes('function isValidServiceNeighborhoodList(zones)'));
  assert.ok(rulesContent.includes("'serviceNeighborhoods'"));
  assert.ok(rulesContent.includes("'serviceRadiusKm'"));
});

test('Devis Express & Immutable Quote Agreement Rules: structured proposal arrival fields and immutable timestamped quoteAgreement on bookings', () => {
  assert.ok(rulesContent.includes('function isValidQuoteAgreement(a, bookingData)'));
  assert.ok(rulesContent.includes('a.laborMad + a.materialsMad == a.totalMad'));
  assert.ok(rulesContent.includes('a.totalMad == bookingData.estimatedMad'));
  assert.ok(rulesContent.includes("'quoteAgreement'"));
  assert.ok(rulesContent.includes("'arrivalDate'"));
  assert.ok(rulesContent.includes("'arrivalTimeSlot'"));
  // Ensure quoteAgreement is never editable by non-admin booking update paths
  assert.equal(
    rulesContent.includes("affectedKeys().hasOnly(['quoteAgreement'"),
    false
  );
});

test('Phase 4 Messaging & Notifications Security Rules and Composite Indexes', () => {
  assert.ok(rulesContent.includes('function isValidConversationMetadata(data)'));
  assert.ok(rulesContent.includes('match /conversations/{bookingId}'));
  assert.ok(rulesContent.includes('function isValidChatReport(data)'));
  assert.ok(rulesContent.includes('match /chatReports/{reportId}'));
  assert.ok(rulesContent.includes('function isValidNotification(data)'));
  assert.ok(rulesContent.includes('match /notifications/{notificationId}'));
  assert.ok(rulesContent.includes('incoming().isRead == false'));
  assert.ok(rulesContent.includes("incoming().diff(existing()).affectedKeys().hasOnly(['isRead'])"));
  assert.ok(rulesContent.includes('function isValidNotificationPreferences(data)'));
  assert.ok(rulesContent.includes('match /notificationPreferences/{uid}'));

  const indexesRaw = fs.readFileSync(path.resolve(import.meta.dirname, 'firestore.indexes.json'), 'utf8');
  const parsed = JSON.parse(indexesRaw) as { indexes: Array<{ collectionGroup: string }> };
  const groups = new Set(parsed.indexes.map((i) => i.collectionGroup));
  assert.ok(groups.has('notifications'), 'Missing composite index for notifications');
  assert.ok(groups.has('conversations'), 'Missing composite index for conversations');
});

test('Phase 5 Trust, Disputes, Review Photos/Reports & Immutable Payments Ledger Rules', () => {
  assert.ok(rulesContent.includes("'photoUrls'"));
  assert.ok(rulesContent.includes('function isValidDispute(data)'));
  assert.ok(rulesContent.includes('match /disputes/{disputeId}'));
  assert.ok(rulesContent.includes('function isValidReviewReport(data)'));
  assert.ok(rulesContent.includes('match /reviewReports/{reportId}'));
  assert.ok(rulesContent.includes('function isValidPaymentRecord(data)'));
  assert.ok(rulesContent.includes('match /payments/{paymentId}'));
  assert.ok(rulesContent.includes('match /refunds/{refundId}'));

  // Storage rules for verified review photos and private dispute evidence
  assert.ok(storageRulesContent.includes('match /reviews/{bookingId}/{userId}/{fileName}'));
  assert.ok(storageRulesContent.includes('match /disputes/{disputeId}/{userId}/{fileName}'));

  const indexesRaw = fs.readFileSync(path.resolve(import.meta.dirname, 'firestore.indexes.json'), 'utf8');
  const parsed = JSON.parse(indexesRaw) as { indexes: Array<{ collectionGroup: string }> };
  const groups = new Set(parsed.indexes.map((i) => i.collectionGroup));
  assert.ok(groups.has('disputes'), 'Missing composite index for disputes');
  assert.ok(groups.has('payments'), 'Missing composite index for payments');
});

test('Phase 6 Complete Admin Portal Rules: CNDP document_viewed audit logs, KYC review, dispute resolution, moderation, and admin-only accountStatus suspension', () => {
  // accountStatus is validated on UserProfile but excluded from self-edit affectedKeys
  assert.ok(rulesContent.includes("'accountStatus'"));
  assert.ok(rulesContent.includes("data.accountStatus == 'suspended'"));

  // Law 09-08 / CNDP mandatory audit log action types & collections
  for (const action of ['document_viewed', 'kyc_reviewed', 'dispute_resolved', 'report_moderated', 'user_suspended']) {
    assert.ok(rulesContent.includes(`data.actionType == '${action}'`), `Missing adminLog actionType ${action}`);
  }
  for (const col of ['providerDocuments', 'disputes', 'reviewReports', 'chatReports']) {
    assert.ok(rulesContent.includes(`data.targetCollection == '${col}'`), `Missing adminLog targetCollection ${col}`);
  }
});

test('WhatsApp Neighborhood Lead-Alert Loop Rules & Composite Indexes: /leadAlerts/{alertId} and lead_alert notification type', () => {
  assert.ok(rulesContent.includes("data.type == 'lead_alert'"), 'Missing lead_alert notification type in firestore.rules');
  assert.ok(rulesContent.includes('function isValidLeadAlert(data)'), 'Missing isValidLeadAlert validator');
  assert.ok(rulesContent.includes('match /leadAlerts/{alertId}'), 'Missing /leadAlerts/{alertId} match block');
  assert.ok(
    rulesContent.includes("alertId == incoming().jobId + '_' + incoming().providerId"),
    'Missing deterministic alertId enforcement in /leadAlerts'
  );
  assert.ok(
    rulesContent.includes("incoming().deliveryStatus == 'opened' || incoming().deliveryStatus == 'quoted'"),
    'Missing provider opened/quoted transition rule in /leadAlerts'
  );
  assert.ok(envExampleContent.includes('WHATSAPP_ACCESS_TOKEN='), 'Missing WHATSAPP_ACCESS_TOKEN in .env.example');
  assert.ok(envExampleContent.includes('TWILIO_ACCOUNT_SID='), 'Missing TWILIO_ACCOUNT_SID in .env.example');

  const indexesRaw = fs.readFileSync(path.resolve(import.meta.dirname, 'firestore.indexes.json'), 'utf8');
  const parsed = JSON.parse(indexesRaw) as { indexes: Array<{ collectionGroup: string }> };
  const groups = new Set(parsed.indexes.map((i) => i.collectionGroup));
  assert.ok(groups.has('leadAlerts'), 'Missing composite index for leadAlerts in firestore.indexes.json');
});

test('Lead Credit Financial Isolation & Private Contact Master Gate: /provider_wallets, /wallet_ledger, /topup_requests, /leads, and /leads/{leadId}/private/contact', () => {
  // 1. Registered & CIN-verified provider role primitives
  assert.ok(
    rulesContent.includes('function isRegisteredProvider()') &&
      rulesContent.includes('exists(/databases/$(database)/documents/providers/$(request.auth.uid))'),
    'Missing isRegisteredProvider() primitive in firestore.rules'
  );
  assert.ok(
    rulesContent.includes('function isVerifiedCinProvider()') &&
      rulesContent.includes('get(/databases/$(database)/documents/providers/$(request.auth.uid)).data.verifiedBadge == true'),
    'Missing isVerifiedCinProvider() primitive in firestore.rules'
  );

  // 2. /provider_wallets/{uid} strict financial isolation
  const walletStart = rulesContent.indexOf('match /provider_wallets/{uid}');
  const ledgerStart = rulesContent.indexOf('match /wallet_ledger/{txId}');
  assert.ok(walletStart > 0 && ledgerStart > walletStart, 'Missing /provider_wallets/{uid} block');
  const walletBlock = rulesContent.slice(walletStart, ledgerStart);
  assert.ok(
    walletBlock.includes('(request.auth.uid == uid && isRegisteredProvider())') &&
      walletBlock.includes('allow list: if isAdmin();'),
    '/provider_wallets must restrict get to owning registered provider or admin, and list to admin only'
  );
  assert.ok(
    walletBlock.includes('incoming().balance == 0') &&
      walletBlock.includes('incoming().welcomeBonusClaimed == false') &&
      walletBlock.includes('incoming().totalPurchasedMAD == 0') &&
      walletBlock.includes('incoming().proPassExpiresAt == null') &&
      walletBlock.includes("!('priorityNeighborhoods' in incoming())"),
    '/provider_wallets create must lock self-bootstrapped wallets to zero balance and no Pro Pass'
  );
  assert.ok(
    walletBlock.includes("incoming().diff(existing()).affectedKeys().hasOnly(['balance', 'updatedAt'])") &&
      walletBlock.includes('incoming().balance < existing().balance') &&
      walletBlock.includes('isVerifiedCinProvider()'),
    '/provider_wallets update debit action must require CIN-verified provider and balance decrement only'
  );
  assert.ok(
    walletBlock.includes("incoming().diff(existing()).affectedKeys().hasOnly(['priorityNeighborhoods', 'updatedAt'])") &&
      walletBlock.includes('existing().proPassExpiresAt > request.time'),
    '/provider_wallets priorityNeighborhoods update must require an active Pro Pass'
  );
  assert.ok(walletBlock.includes('allow delete: if false;'), '/provider_wallets must forbid deletes');

  // 3. /wallet_ledger/{txId} immutable append-only financial audit log
  const topupStart = rulesContent.indexOf('match /topup_requests/{reqId}');
  assert.ok(topupStart > ledgerStart, 'Missing /wallet_ledger/{txId} block');
  const ledgerBlock = rulesContent.slice(ledgerStart, topupStart);
  assert.ok(
    rulesContent.includes("(data.type == 'lead_unlock' && data.amount <= -1 && data.amount >= -5)") &&
      rulesContent.includes("(data.type == 'admin_adjustment' && data.amount != 0 && data.amount >= -1000 && data.amount <= 1000)") &&
      rulesContent.includes("(data.type != 'lead_unlock' && data.type != 'admin_adjustment' && data.amount >= 1 && data.amount <= 1000)"),
    'isValidWalletLedgerEntry must enforce strict sign-vs-type bounds (including signed admin_adjustment)'
  );
  assert.ok(
    ledgerBlock.includes('(existing().uid == request.auth.uid && isRegisteredProvider())') &&
      ledgerBlock.includes('resource.data.uid == request.auth.uid || isAdmin()'),
    '/wallet_ledger must restrict get to owning registered provider or admin and scope list without get()/exists()'
  );
  assert.ok(
    ledgerBlock.includes("txId == 'unlock_' + incoming().referenceId + '_' + request.auth.uid") &&
      ledgerBlock.includes('incoming().idempotencyKey == txId') &&
      ledgerBlock.includes('isVerifiedCinProvider()') &&
      ledgerBlock.includes('request.auth.uid in getAfter(/databases/$(database)/documents/leads/$(incoming().referenceId)).data.unlockedBy') &&
      ledgerBlock.includes('getAfter(/databases/$(database)/documents/provider_wallets/$(request.auth.uid)).data.balance =='),
    '/wallet_ledger lead_unlock create must atomically verify deterministic idempotency key, CIN badge, lead unlock, and wallet debit'
  );
  assert.ok(ledgerBlock.includes('allow update, delete: if false;'), '/wallet_ledger must be immutable (no update/delete)');

  // 4. /topup_requests/{reqId} cash-friendly top-up hardening
  const leadsStart = rulesContent.indexOf('match /leads/{leadId}');
  assert.ok(leadsStart > topupStart, 'Missing /leads/{leadId} block');
  const topupBlock = rulesContent.slice(topupStart, leadsStart);
  assert.ok(
    topupBlock.includes('(existing().uid == request.auth.uid && isRegisteredProvider())') &&
      topupBlock.includes('incoming().receiptUrl == existing().receiptUrl') &&
      topupBlock.includes("incoming().diff(existing()).affectedKeys().hasOnly(['status', 'rejectionReason', 'reviewedAt', 'reviewedBy'])") &&
      topupBlock.includes('allow delete: if false;'),
    '/topup_requests must isolate reads to owning registered provider/admin and lock admin review fields'
  );

  // 5. /leads/{leadId} & /leads/{leadId}/private/contact Master Gate
  const privateContactStart = rulesContent.indexOf('match /private/contact', leadsStart);
  assert.ok(privateContactStart > leadsStart, 'Missing /leads/{leadId}/private/contact block');
  const leadsBlock = rulesContent.slice(leadsStart, privateContactStart);
  const contactBlock = rulesContent.slice(privateContactStart);

  assert.ok(
    leadsBlock.includes('((!isClientPhoneOtpRequired() || existing().clientPhoneVerified == true) && isRegisteredProvider())') &&
      leadsBlock.includes('existsAfter(/databases/$(database)/documents/leads/$(leadId)/private/contact)') &&
      leadsBlock.includes('isVerifiedCinProvider()'),
    '/leads must gate provider reads/unlocks and require atomic private/contact creation'
  );
  assert.ok(
    rulesContent.includes("data.clientPhone.matches('^\\\\+212[5-7][0-9]{8}$')") &&
      rulesContent.includes("data.clientWhatsapp.matches('^\\\\+212[5-7][0-9]{8}$')"),
    'isValidLeadPrivateContact must validate Moroccan +212 phone and WhatsApp formats'
  );
  assert.ok(contactBlock.includes('allow list: if false;'), '/leads/{leadId}/private/contact must forbid list queries');
  assert.ok(
    contactBlock.includes('isActiveVerifiedUser()') &&
      contactBlock.includes('isVerifiedCinProvider()') &&
      contactBlock.includes("get(/databases/$(database)/documents/leads/$(leadId)).data.status == 'open'") &&
      contactBlock.includes("get(/databases/$(database)/documents/leads/$(leadId)).data.status == 'closed_to_quotes'") &&
      contactBlock.includes('request.auth.uid in get(/databases/$(database)/documents/leads/$(leadId)).data.unlockedBy') &&
      contactBlock.includes("!(request.auth.uid in get(/databases/$(database)/documents/leads/$(leadId)).data.get('refundedUids', []))"),
    '/leads/{leadId}/private/contact get must enforce Master Gate (active CIN-verified unlocked provider, non-refunded, open/closed_to_quotes lead)'
  );
  assert.ok(
    contactBlock.includes('existsAfter(/databases/$(database)/documents/leads/$(leadId))') &&
      contactBlock.includes('getAfter(/databases/$(database)/documents/leads/$(leadId)).data.clientId == request.auth.uid'),
    '/leads/{leadId}/private/contact create must verify parent lead ownership to block contact hijacking'
  );
  assert.ok(
    contactBlock.includes('allow delete: if isAdmin() && isValidId(leadId);'),
    '/leads/{leadId}/private/contact delete must be admin-only'
  );
});

test('Phase 1 Regression (1/3): Public /providers strips raw PII & isolates /providers/{uid}/private/profile to owner or admin', () => {
  const providerValidatorStart = rulesContent.indexOf('function isValidProviderProfile(data)');
  const providerPrivateValidatorStart = rulesContent.indexOf('function isValidProviderPrivateProfile(data)');
  assert.ok(providerValidatorStart > 0 && providerPrivateValidatorStart > providerValidatorStart);

  const publicProviderValidator = rulesContent.slice(providerValidatorStart, providerPrivateValidatorStart);
  assert.ok(publicProviderValidator.includes("'phoneMasked'"), 'Public provider schema must support phoneMasked');
  assert.equal(publicProviderValidator.includes("'phone',"), false, 'Public provider schema must not allow raw phone');
  assert.equal(publicProviderValidator.includes("'withdrawableBalanceMad'"), false, 'Public provider schema must not expose withdrawableBalanceMad');
  assert.equal(publicProviderValidator.includes("'cinRejectionReason'"), false, 'Public provider schema must not expose cinRejectionReason');
  assert.equal(publicProviderValidator.includes("'cinRejectionNote'"), false, 'Public provider schema must not expose cinRejectionNote');

  const providersMatchStart = rulesContent.indexOf('match /providers/{uid}');
  const privateMatchStart = rulesContent.indexOf('match /private/{docId}', providersMatchStart);
  assert.ok(providersMatchStart > 0 && privateMatchStart > providersMatchStart, 'Missing nested /providers/{uid}/private/{docId} rules block');
  const privateBlock = rulesContent.slice(privateMatchStart, privateMatchStart + 1400);
  assert.ok(
    privateBlock.includes("docId == 'profile'") &&
      privateBlock.includes('(request.auth.uid == uid || isAdmin())') &&
      privateBlock.includes('allow list: if false;'),
    '/providers/{uid}/private/profile must restrict get strictly to owner or admin and forbid list'
  );
  assert.ok(
    rulesContent.includes('incoming().amountMad <= get(/databases/$(database)/documents/providers/$(request.auth.uid)/private/profile).data.withdrawableBalanceMad'),
    '/withdrawals create must verify withdrawableBalanceMad from /providers/{uid}/private/profile'
  );
});

test('Phase 1 Regression (2/3): Non-providers cannot list /leads, and /notifications & Storage enforce booking/dispute participant checks', () => {
  const leadsStart = rulesContent.indexOf('match /leads/{leadId}');
  const privateContactStart = rulesContent.indexOf('match /private/contact', leadsStart);
  const leadsBlock = rulesContent.slice(leadsStart, privateContactStart);
  assert.ok(
    leadsBlock.includes('((!isClientPhoneOtpRequired() || resource.data.clientPhoneVerified == true) && isRegisteredProvider())'),
    '/leads allow list must require isRegisteredProvider() so clients/anonymous cannot enumerate leads'
  );

  assert.ok(
    rulesContent.includes('function isAuthorizedNotificationContext(data)'),
    '/notifications create must enforce active booking/job participant verification'
  );
  assert.ok(
    storageRulesContent.includes('function isDisputeParticipant(disputeId)') &&
      storageRulesContent.includes('isBookingParticipant(bookingId)') &&
      storageRulesContent.includes('isDisputeParticipant(disputeId)'),
    'storage.rules must enforce booking/dispute participant checks'
  );
});

test('Phase 1 Regression (3/3): /jobPosts forbids unmasked clientPhone and /leads blocks forged clientPhoneVerified: true', () => {
  const jobPostValidatorStart = rulesContent.indexOf('function isValidJobPost(data)');
  const jobPostValidatorEnd = rulesContent.indexOf('function isValidJobProposal(data)', jobPostValidatorStart);
  assert.ok(jobPostValidatorStart > 0 && jobPostValidatorEnd > jobPostValidatorStart);

  const jobPostValidator = rulesContent.slice(jobPostValidatorStart, jobPostValidatorEnd);
  assert.ok(
    jobPostValidator.includes("!('clientPhone' in data)") &&
      jobPostValidator.includes("'clientPhoneMasked'"),
    'isValidJobPost must reject unmasked clientPhone and require clientPhoneMasked'
  );

  const leadsStart = rulesContent.indexOf('match /leads/{leadId}');
  const privateContactStart = rulesContent.indexOf('match /private/contact', leadsStart);
  const leadsBlock = rulesContent.slice(leadsStart, privateContactStart);
  assert.ok(
    leadsBlock.includes('incoming().clientPhoneVerified == false') &&
      leadsBlock.includes("'phone_number' in request.auth.token && request.auth.token.phone_number != null"),
    '/leads create must forbid clientPhoneVerified: true unless verified by Firebase Phone Auth or Admin'
  );
});

test('Wave 0 Live Firebase Firestore Emulator Execution: AUD-001, AUD-002, AUD-003, AUD-004, AUD-005', async (t) => {
  const { spawn, spawnSync } = await import('node:child_process');
  const http = await import('node:http');
  const os = await import('node:os');

  const emulatorDir = path.join(os.homedir(), '.cache', 'firebase', 'emulators');
  const emulatorJars = fs.existsSync(emulatorDir)
    ? fs
        .readdirSync(emulatorDir)
        .filter((f) => /^cloud-firestore-emulator-v.*\.jar$/.test(f))
        .sort()
    : [];
  const jarPath =
    emulatorJars.length > 0
      ? path.join(emulatorDir, emulatorJars[emulatorJars.length - 1])
      : path.join(emulatorDir, 'cloud-firestore-emulator-v1.19.8.jar');
  const hasJar = fs.existsSync(jarPath);
  const hasJava = spawnSync('java', ['-version'], { stdio: 'ignore' }).status === 0;
  const requireEmulator =
    process.env.CI === 'true' || process.env.REQUIRE_FIRESTORE_EMULATOR === 'true';

  if (!hasJar || !hasJava) {
    const reason = !hasJar
      ? `Firestore Emulator JAR missing in ${emulatorDir}`
      : 'Java runtime (java) not found in PATH';
    if (requireEmulator) {
      assert.fail(`${reason}; live Firestore rules verification cannot be skipped in CI`);
    }
    t.skip(`${reason} — skipping live Firestore Emulator execution locally`);
    return;
  }

  const port = 8091;
  const projectId = 'serviceproviders-test';
  const dbBase = `/v1/projects/${projectId}/databases/(default)/documents`;

  const proc = spawn('java', [
    '-jar',
    jarPath,
    '--host',
    '127.0.0.1',
    '--port',
    String(port),
    '--rules',
    path.resolve(process.cwd(), 'firestore.rules'),
  ]);

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      proc.kill();
      reject(new Error('Timed out waiting for Firestore Emulator startup'));
    }, 10000);
    const onOut = (chunk: Buffer) => {
      if (chunk.toString().includes('Dev App Server is now running')) {
        clearTimeout(timer);
        resolve();
      }
    };
    proc.stdout.on('data', onOut);
    proc.stderr.on('data', onOut);
    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  t.after(() => {
    proc.kill();
  });

  function makeJwt(claims: {
    uid: string;
    email?: string;
    email_verified?: boolean;
    admin?: boolean;
    phoneVerifiedE164?: string;
  }): string {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: claims.uid,
        user_id: claims.uid,
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        email: claims.email ?? `${claims.uid}@test.ma`,
        email_verified: claims.email_verified ?? true,
        ...(claims.admin !== undefined ? { admin: claims.admin } : {}),
        ...(claims.phoneVerifiedE164 !== undefined
          ? { phoneVerifiedE164: claims.phoneVerifiedE164 }
          : {}),
      })
    ).toString('base64url');
    return `${header}.${payload}.`;
  }

  function toFirestoreValue(val: unknown): Record<string, unknown> {
    if (typeof val === 'string') return { stringValue: val };
    if (typeof val === 'boolean') return { booleanValue: val };
    if (typeof val === 'number') {
      return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
    }
    if (Array.isArray(val)) {
      return { arrayValue: { values: val.map((item) => toFirestoreValue(item)) } };
    }
    if (val && typeof val === 'object') {
      const fields: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val)) {
        fields[k] = toFirestoreValue(v);
      }
      return { mapValue: { fields } };
    }
    return { nullValue: null };
  }

  function buildDocFields(data: Record<string, unknown>): Record<string, unknown> {
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      fields[k] = toFirestoreValue(v);
    }
    return fields;
  }

  type BatchWriteOp =
    | {
        type?: 'update';
        docPath: string;
        data: Record<string, unknown>;
        requestTimeFields?: string[];
        rawTimestampFields?: Record<string, string>;
        currentDocumentExists?: boolean;
      }
    | {
        type: 'delete';
        docPath: string;
        currentDocumentExists?: boolean;
      };

  async function commitBatch(params: {
    token: string;
    ops: BatchWriteOp[];
  }): Promise<{ status: number; body: string }> {
    const writes: unknown[] = params.ops.map((op) => {
      if (op.type === 'delete') {
        return {
          delete: `projects/${projectId}/databases/(default)/documents/${op.docPath}`,
          ...(op.currentDocumentExists !== undefined
            ? { currentDocument: { exists: op.currentDocumentExists } }
            : {}),
        };
      }
      const fields = buildDocFields(op.data);
      if (op.rawTimestampFields) {
        for (const [k, iso] of Object.entries(op.rawTimestampFields)) {
          fields[k] = { timestampValue: iso };
        }
      }
      return {
        update: {
          name: `projects/${projectId}/databases/(default)/documents/${op.docPath}`,
          fields,
        },
        ...(op.requestTimeFields && op.requestTimeFields.length > 0
          ? {
              updateTransforms: op.requestTimeFields.map((fp) => ({
                fieldPath: fp,
                setToServerValue: 'REQUEST_TIME',
              })),
            }
          : {}),
        ...(op.currentDocumentExists !== undefined
          ? { currentDocument: { exists: op.currentDocumentExists } }
          : {}),
      };
    });

    return new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: `${dbBase}:commit`,
          method: 'POST',
          headers: {
            Authorization: `Bearer ${params.token}`,
            'Content-Type': 'application/json',
          },
        },
        (res) => {
          let body = '';
          res.on('data', (c) => (body += c));
          res.on('end', () => resolve({ status: res.statusCode ?? 500, body }));
        }
      );
      req.on('error', reject);
      req.write(JSON.stringify({ writes }));
      req.end();
    });
  }

  async function commitWrite(params: {
    token: string;
    docPath: string;
    data: Record<string, unknown>;
    requestTimeFields?: string[];
    rawTimestampFields?: Record<string, string>;
    currentDocumentExists?: boolean;
  }): Promise<{ status: number; body: string }> {
    return commitBatch({
      token: params.token,
      ops: [{ type: 'update', ...params }],
    });
  }

  async function getDocument(params: {
    token?: string;
    docPath: string;
  }): Promise<{ status: number; body: string }> {
    const headers: Record<string, string> = {};
    if (params.token) {
      headers.Authorization = `Bearer ${params.token}`;
    }
    return new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: `${dbBase}/${params.docPath}`,
          method: 'GET',
          headers,
        },
        (res) => {
          let body = '';
          res.on('data', (c) => (body += c));
          res.on('end', () => resolve({ status: res.statusCode ?? 500, body }));
        }
      );
      req.on('error', reject);
      req.end();
    });
  }

  const fixedCreatedIso = '2026-11-20T10:00:00Z';
  const clientToken = makeJwt({ uid: 'client1' });
  const providerToken = makeJwt({ uid: 'prov1' });
  const provider2Token = makeJwt({ uid: 'prov2' });
  const suspendedToken = makeJwt({ uid: 'susp1' });
  const adminToken = makeJwt({ uid: 'admin1', admin: true });

  // Seed initial users and provider with owner token
  const seedClient = await commitWrite({
    token: 'owner',
    docPath: 'users/client1',
    data: {
      uid: 'client1',
      role: 'client',
      fullName: 'Salma Bennani',
      phone: '+212661234567',
      city: 'Casablanca',
      neighborhood: 'Maârif',
      languagePref: 'fr',
      verifiedBadge: false,
      accountStatus: 'active',
    },
    rawTimestampFields: {
      createdAt: fixedCreatedIso,
      termsAcceptedAt: fixedCreatedIso,
    },
  });
  assert.equal(seedClient.status, 200, `Seed client failed: ${seedClient.body}`);

  const seedSuspended = await commitWrite({
    token: 'owner',
    docPath: 'users/susp1',
    data: {
      uid: 'susp1',
      role: 'client',
      fullName: 'Suspended User',
      phone: '+212661234568',
      city: 'Casablanca',
      neighborhood: 'Anfa',
      languagePref: 'fr',
      verifiedBadge: false,
      accountStatus: 'suspended',
    },
    rawTimestampFields: { createdAt: fixedCreatedIso },
  });
  assert.equal(seedSuspended.status, 200);

  const seedProviderUser = await commitWrite({
    token: 'owner',
    docPath: 'users/prov1',
    data: {
      uid: 'prov1',
      role: 'provider',
      fullName: 'Maâlem Karim',
      phone: '+212661987654',
      city: 'Casablanca',
      neighborhood: 'Maârif',
      languagePref: 'fr',
      verifiedBadge: true,
      accountStatus: 'active',
    },
    rawTimestampFields: { createdAt: fixedCreatedIso },
  });
  assert.equal(seedProviderUser.status, 200);

  const seedProvider = await commitWrite({
    token: 'owner',
    docPath: 'providers/prov1',
    data: {
      uid: 'prov1',
      fullNameFr: 'Maâlem Karim',
      fullNameAr: 'المعلم كريم',
      category: 'Plomberie',
      bioFr: 'Plombier professionnel certifié à Casablanca Maârif.',
      bioAr: 'سباك محترف ومعتمد في الدار البيضاء المعاريف.',
      hourlyRateMAD: 150,
      fixedVisitFeeMAD: 70,
      experienceYears: 8,
      skills: ['Plomberie'],
      portfolioImages: ['/src/assets/images/service_plumbing_repair_1794980477189.jpg'],
      ratingAvg: 5,
      reviewCount: 0,
      isAvailableNow: true,
      verifiedBadge: true,
      phoneMasked: '+212 661 ••• •54',
      location: { lat: 33.5883, lng: -7.6325, city: 'Casablanca', quartier: 'Maârif' },
    },
    rawTimestampFields: { createdAt: fixedCreatedIso, updatedAt: fixedCreatedIso },
  });
  assert.equal(seedProvider.status, 200);

  const seedProviderPrivate = await commitWrite({
    token: 'owner',
    docPath: 'providers/prov1/private/profile',
    data: {
      uid: 'prov1',
      phone: '+212661987654',
    },
    rawTimestampFields: { updatedAt: fixedCreatedIso },
  });
  assert.equal(seedProviderPrivate.status, 200);

  // --- AUD-001 (All 7 Conditions): Complete Live Emulator Withdrawal Lifecycle ---
  // Condition 5 & 6: COD provider (prov1, withdrawableBalanceMad unset/0) rejected when attempting payout
  const unauthorizedCodWithdrawal = await commitBatch({
    token: providerToken,
    ops: [
      {
        docPath: 'withdrawals/wd_prov1_cod',
        data: {
          providerId: 'prov1',
          providerName: 'Maâlem Karim',
          city: 'Casablanca',
          bankName: 'Attijariwafa Bank',
          ribMasked: '•••• 123456',
          amountMad: 500,
          status: 'pending',
        },
        requestTimeFields: ['createdAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'withdrawalLocks/prov1',
        data: {
          providerId: 'prov1',
          activeWithdrawalId: 'wd_prov1_cod',
        },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: false,
      },
    ],
  });
  assert.equal(
    unauthorizedCodWithdrawal.status,
    403,
    'AUD-001 (Cond 5 & 6): COD provider without platform-held withdrawableBalanceMad must be rejected'
  );

  // Condition 4: Provider cannot self-modify withdrawableBalanceMad on /providers/{uid} or /providers/{uid}/private/profile
  const selfInflateBalanceAttempt = await commitWrite({
    token: providerToken,
    docPath: 'providers/prov1',
    data: {
      uid: 'prov1',
      fullNameFr: 'Maâlem Karim',
      fullNameAr: 'المعلم كريم',
      category: 'Plomberie',
      bioFr: 'Plombier professionnel certifié à Casablanca Maârif.',
      bioAr: 'سباك محترف ومعتمد في الدار البيضاء المعاريف.',
      hourlyRateMAD: 150,
      fixedVisitFeeMAD: 70,
      experienceYears: 8,
      skills: ['Plomberie'],
      portfolioImages: ['/src/assets/images/service_plumbing_repair_1794980477189.jpg'],
      ratingAvg: 5,
      reviewCount: 0,
      isAvailableNow: true,
      verifiedBadge: true,
      phoneMasked: '+212 661 ••• •54',
      withdrawableBalanceMad: 5000,
      location: { lat: 33.5883, lng: -7.6325, city: 'Casablanca', quartier: 'Maârif' },
    },
    rawTimestampFields: { createdAt: fixedCreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    selfInflateBalanceAttempt.status,
    403,
    'AUD-001 (Cond 4): Provider must not be able to modify their own withdrawableBalanceMad on /providers'
  );

  const selfInflatePrivateBalanceAttempt = await commitWrite({
    token: providerToken,
    docPath: 'providers/prov1/private/profile',
    data: {
      uid: 'prov1',
      phone: '+212661987654',
      withdrawableBalanceMad: 5000,
    },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    selfInflatePrivateBalanceAttempt.status,
    403,
    'AUD-001 (Cond 4): Provider must not be able to modify their own withdrawableBalanceMad on /providers/{uid}/private/profile'
  );

  // Seed systemSettings/global (minWithdrawalMad: 250) and prov2 with server-assigned withdrawableBalanceMad: 900
  const seedSettings = await commitWrite({
    token: 'owner',
    docPath: 'systemSettings/global',
    data: {
      platformFeePct: 10,
      minWithdrawalMad: 250,
      autoRefundOnProviderCancel: true,
      requireKycForEscrowPayout: true,
      supportWhatsAppPhone: '+212661234567',
      updatedByEmail: 'admin1@test.ma',
    },
    rawTimestampFields: { updatedAt: fixedCreatedIso },
  });
  assert.equal(seedSettings.status, 200);

  await commitWrite({
    token: 'owner',
    docPath: 'users/prov2',
    data: {
      uid: 'prov2',
      role: 'provider',
      fullName: 'Maâlem Youssef',
      phone: '+212661112233',
      city: 'Rabat',
      neighborhood: 'Agdal',
      languagePref: 'fr',
      verifiedBadge: true,
      accountStatus: 'active',
    },
    rawTimestampFields: { createdAt: fixedCreatedIso },
  });
  await commitWrite({
    token: 'owner',
    docPath: 'providers/prov2',
    data: {
      uid: 'prov2',
      fullNameFr: 'Maâlem Youssef',
      fullNameAr: 'المعلم يوسف',
      category: 'Électricité',
      bioFr: 'Électricien bâtiment certifié à Rabat Agdal.',
      bioAr: 'كهربائي معتمد في الرباط أكدال.',
      hourlyRateMAD: 160,
      fixedVisitFeeMAD: 80,
      experienceYears: 10,
      skills: ['Électricité'],
      portfolioImages: ['/src/assets/images/service_plumbing_repair_1794980477189.jpg'],
      ratingAvg: 5,
      reviewCount: 0,
      isAvailableNow: true,
      verifiedBadge: true,
      phoneMasked: '+212 661 ••• •33',
      location: { lat: 34.0209, lng: -6.8416, city: 'Rabat', quartier: 'Agdal' },
    },
    rawTimestampFields: { createdAt: fixedCreatedIso, updatedAt: fixedCreatedIso },
  });
  await commitWrite({
    token: 'owner',
    docPath: 'providers/prov2/private/profile',
    data: {
      uid: 'prov2',
      phone: '+212661112233',
      withdrawableBalanceMad: 900,
    },
    rawTimestampFields: { updatedAt: fixedCreatedIso },
  });

  // Condition 7a: Below minWithdrawalMad (150 < 250) rejected by Firestore rules
  const belowMinWithdrawal = await commitBatch({
    token: provider2Token,
    ops: [
      {
        docPath: 'withdrawals/wd_prov2_low',
        data: {
          providerId: 'prov2',
          providerName: 'Maâlem Youssef',
          city: 'Rabat',
          bankName: 'CIH Bank',
          ribMasked: '•••• 654321',
          amountMad: 150,
          status: 'pending',
        },
        requestTimeFields: ['createdAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'withdrawalLocks/prov2',
        data: {
          providerId: 'prov2',
          activeWithdrawalId: 'wd_prov2_low',
        },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: false,
      },
    ],
  });
  assert.equal(
    belowMinWithdrawal.status,
    403,
    'AUD-001 (Cond 7a): Withdrawal below systemSettings.minWithdrawalMad (250) must be rejected'
  );

  // Condition 7b: Above withdrawableBalanceMad (1200 > 900) rejected by Firestore rules
  const aboveBalanceWithdrawal = await commitBatch({
    token: provider2Token,
    ops: [
      {
        docPath: 'withdrawals/wd_prov2_high',
        data: {
          providerId: 'prov2',
          providerName: 'Maâlem Youssef',
          city: 'Rabat',
          bankName: 'CIH Bank',
          ribMasked: '•••• 654321',
          amountMad: 1200,
          status: 'pending',
        },
        requestTimeFields: ['createdAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'withdrawalLocks/prov2',
        data: {
          providerId: 'prov2',
          activeWithdrawalId: 'wd_prov2_high',
        },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: false,
      },
    ],
  });
  assert.equal(
    aboveBalanceWithdrawal.status,
    403,
    'AUD-001 (Cond 7b): Withdrawal exceeding provider withdrawableBalanceMad (900) must be rejected'
  );

  // Condition 1: First valid pending withdrawal (wd_prov2_1 for 300 MAD) succeeds, and a second pending withdrawal while wd_prov2_1 is pending is rejected
  const firstWithdrawal = await commitBatch({
    token: provider2Token,
    ops: [
      {
        docPath: 'withdrawals/wd_prov2_1',
        data: {
          providerId: 'prov2',
          providerName: 'Maâlem Youssef',
          city: 'Rabat',
          bankName: 'CIH Bank',
          ribMasked: '•••• 654321',
          amountMad: 300,
          status: 'pending',
        },
        requestTimeFields: ['createdAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'withdrawalLocks/prov2',
        data: {
          providerId: 'prov2',
          activeWithdrawalId: 'wd_prov2_1',
        },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: false,
      },
    ],
  });
  assert.equal(
    firstWithdrawal.status,
    200,
    `AUD-001 (Cond 1): First valid withdrawal request must succeed: ${firstWithdrawal.body}`
  );
  const wd1CreatedIso =
    JSON.parse(firstWithdrawal.body).writeResults?.[0]?.transformResults?.[0]?.timestampValue ??
    fixedCreatedIso;

  const duplicatePendingWithdrawal = await commitBatch({
    token: provider2Token,
    ops: [
      {
        docPath: 'withdrawals/wd_prov2_dup',
        data: {
          providerId: 'prov2',
          providerName: 'Maâlem Youssef',
          city: 'Rabat',
          bankName: 'CIH Bank',
          ribMasked: '•••• 654321',
          amountMad: 300,
          status: 'pending',
        },
        requestTimeFields: ['createdAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'withdrawalLocks/prov2',
        data: {
          providerId: 'prov2',
          activeWithdrawalId: 'wd_prov2_dup',
        },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
    ],
  });
  assert.equal(
    duplicatePendingWithdrawal.status,
    403,
    'AUD-001 (Cond 1): Second withdrawal while wd_prov2_1 is still pending must be rejected'
  );

  // Condition 2a: Admin rejects wd_prov2_1 -> Provider can submit a new request wd_prov2_2
  const adminRejectWd1 = await commitWrite({
    token: adminToken,
    docPath: 'withdrawals/wd_prov2_1',
    data: {
      providerId: 'prov2',
      providerName: 'Maâlem Youssef',
      city: 'Rabat',
      bankName: 'CIH Bank',
      ribMasked: '•••• 654321',
      amountMad: 300,
      status: 'rejected',
      adminNote: 'RIB incomplet',
    },
    rawTimestampFields: { createdAt: wd1CreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(adminRejectWd1.status, 200);

  const secondWithdrawalAfterReject = await commitBatch({
    token: provider2Token,
    ops: [
      {
        docPath: 'withdrawals/wd_prov2_2',
        data: {
          providerId: 'prov2',
          providerName: 'Maâlem Youssef',
          city: 'Rabat',
          bankName: 'CIH Bank',
          ribMasked: '•••• 998877',
          amountMad: 300,
          status: 'pending',
        },
        requestTimeFields: ['createdAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'withdrawalLocks/prov2',
        data: {
          providerId: 'prov2',
          activeWithdrawalId: 'wd_prov2_2',
        },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
    ],
  });
  assert.equal(
    secondWithdrawalAfterReject.status,
    200,
    `AUD-001 (Cond 2a): New withdrawal after rejection must succeed: ${secondWithdrawalAfterReject.body}`
  );
  const wd2CreatedIso =
    JSON.parse(secondWithdrawalAfterReject.body).writeResults?.[0]?.transformResults?.[0]?.timestampValue ??
    fixedCreatedIso;

  // Condition 2b: Admin approves wd_prov2_2 (and decrements balance 900 -> 600) -> Provider can submit wd_prov2_3
  const adminApproveWd2 = await commitWrite({
    token: adminToken,
    docPath: 'withdrawals/wd_prov2_2',
    data: {
      providerId: 'prov2',
      providerName: 'Maâlem Youssef',
      city: 'Rabat',
      bankName: 'CIH Bank',
      ribMasked: '•••• 998877',
      amountMad: 300,
      status: 'approved',
      adminNote: 'Virement validé',
    },
    rawTimestampFields: { createdAt: wd2CreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(adminApproveWd2.status, 200);

  const thirdWithdrawalAfterApprove = await commitBatch({
    token: provider2Token,
    ops: [
      {
        docPath: 'withdrawals/wd_prov2_3',
        data: {
          providerId: 'prov2',
          providerName: 'Maâlem Youssef',
          city: 'Rabat',
          bankName: 'CIH Bank',
          ribMasked: '•••• 998877',
          amountMad: 250,
          status: 'pending',
        },
        requestTimeFields: ['createdAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'withdrawalLocks/prov2',
        data: {
          providerId: 'prov2',
          activeWithdrawalId: 'wd_prov2_3',
        },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
    ],
  });
  assert.equal(
    thirdWithdrawalAfterApprove.status,
    200,
    `AUD-001 (Cond 2b): New withdrawal after approval must succeed: ${thirdWithdrawalAfterApprove.body}`
  );
  const wd3CreatedIso =
    JSON.parse(thirdWithdrawalAfterApprove.body).writeResults?.[0]?.transformResults?.[0]?.timestampValue ??
    fixedCreatedIso;

  // Condition 2c: Admin marks wd_prov2_3 completed -> Provider can submit wd_prov2_4
  const adminCompleteWd3 = await commitWrite({
    token: adminToken,
    docPath: 'withdrawals/wd_prov2_3',
    data: {
      providerId: 'prov2',
      providerName: 'Maâlem Youssef',
      city: 'Rabat',
      bankName: 'CIH Bank',
      ribMasked: '•••• 998877',
      amountMad: 250,
      status: 'completed',
      adminNote: 'Virement exécuté',
    },
    rawTimestampFields: { createdAt: wd3CreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(adminCompleteWd3.status, 200);

  const fourthWithdrawalAfterComplete = await commitBatch({
    token: provider2Token,
    ops: [
      {
        docPath: 'withdrawals/wd_prov2_4',
        data: {
          providerId: 'prov2',
          providerName: 'Maâlem Youssef',
          city: 'Rabat',
          bankName: 'CIH Bank',
          ribMasked: '•••• 998877',
          amountMad: 250,
          status: 'pending',
        },
        requestTimeFields: ['createdAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'withdrawalLocks/prov2',
        data: {
          providerId: 'prov2',
          activeWithdrawalId: 'wd_prov2_4',
        },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
    ],
  });
  assert.equal(
    fourthWithdrawalAfterComplete.status,
    200,
    `AUD-001 (Cond 2c): New withdrawal after completed status must succeed: ${fourthWithdrawalAfterComplete.body}`
  );

  // Condition 3: Complete history of all 4 withdrawal requests is preserved and deletion is forbidden
  for (const [id, expectedStatus] of [
    ['wd_prov2_1', 'rejected'],
    ['wd_prov2_2', 'approved'],
    ['wd_prov2_3', 'completed'],
    ['wd_prov2_4', 'pending'],
  ] as const) {
    const docRes = await getDocument({ token: provider2Token, docPath: `withdrawals/${id}` });
    assert.equal(docRes.status, 200, `AUD-001 (Cond 3): Historical withdrawal ${id} must exist`);
    assert.ok(
      docRes.body.includes(`"stringValue": "${expectedStatus}"`),
      `AUD-001 (Cond 3): Historical withdrawal ${id} must retain status ${expectedStatus}`
    );
  }

  const deleteHistoryAttempt = await commitBatch({
    token: adminToken,
    ops: [{ type: 'delete', docPath: 'withdrawals/wd_prov2_1' }],
  });
  assert.equal(
    deleteHistoryAttempt.status,
    403,
    'AUD-001 (Cond 3): Withdrawal history records must be immutable against deletion'
  );

  // --- AUD-002: Client cmi_escrow booking creation rejected; cash_on_completion allowed ---
  const baseBookingData = {
    bookingRef: 'MK-TEST01',
    clientId: 'client1',
    clientName: 'Salma Bennani',
    clientPhone: '+212661234567',
    providerId: 'prov1',
    providerName: 'Maâlem Karim',
    providerPhone: '+212661987654',
    category: 'Plomberie',
    serviceType: 'Réparation fuite',
    city: 'Casablanca',
    neighborhood: 'Maârif',
    addressPin: 'Maârif, Casablanca',
    description: 'Fuite importante sous évier de cuisine.',
    preferredDate: '2026-11-28',
    preferredTimeSlot: '09:00 - 12:00',
    estimatedMad: 350,
    status: 'pending',
  };

  const cmiBookingAttempt = await commitWrite({
    token: clientToken,
    docPath: 'bookings/bk_cmi_1',
    data: {
      ...baseBookingData,
      paymentMethod: 'cmi_escrow',
      paymentStatus: 'escrow_held',
    },
    requestTimeFields: ['createdAt', 'updatedAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    cmiBookingAttempt.status,
    403,
    'AUD-002: Client attempt to create cmi_escrow booking must be rejected'
  );

  const codBookingAttempt = await commitWrite({
    token: clientToken,
    docPath: 'bookings/bk_cod_1',
    data: {
      ...baseBookingData,
      paymentMethod: 'cash_on_completion',
      paymentStatus: 'unpaid_cod',
    },
    requestTimeFields: ['createdAt', 'updatedAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    codBookingAttempt.status,
    200,
    `AUD-002: Client cash_on_completion booking creation must succeed: ${codBookingAttempt.body}`
  );

  // --- AUD-003: Suspended account blocked from creating bookings or updating own profile ---
  const suspendedBookingAttempt = await commitWrite({
    token: suspendedToken,
    docPath: 'bookings/bk_susp_1',
    data: {
      ...baseBookingData,
      clientId: 'susp1',
      paymentMethod: 'cash_on_completion',
      paymentStatus: 'unpaid_cod',
    },
    requestTimeFields: ['createdAt', 'updatedAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    suspendedBookingAttempt.status,
    403,
    'AUD-003: Suspended account must be blocked from creating bookings'
  );

  const suspendedSelfUnsuspend = await commitWrite({
    token: suspendedToken,
    docPath: 'users/susp1',
    data: {
      uid: 'susp1',
      role: 'client',
      fullName: 'Suspended User',
      phone: '+212661234568',
      city: 'Casablanca',
      neighborhood: 'Anfa',
      languagePref: 'fr',
      verifiedBadge: false,
      accountStatus: 'active',
    },
    rawTimestampFields: { createdAt: fixedCreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    suspendedSelfUnsuspend.status,
    403,
    'AUD-003: Suspended account must not be able to update or unsuspend itself'
  );

  // --- AUD-004: Active user with accountStatus & termsAcceptedAt can update profile; provider without prior completedJobs can update card ---
  const activeProfileSave = await commitWrite({
    token: clientToken,
    docPath: 'users/client1',
    data: {
      uid: 'client1',
      role: 'client',
      fullName: 'Salma Bennani Updated',
      phone: '+212661234567',
      city: 'Casablanca',
      neighborhood: 'Bourgogne',
      languagePref: 'fr',
      verifiedBadge: false,
      accountStatus: 'active',
    },
    rawTimestampFields: {
      createdAt: fixedCreatedIso,
      termsAcceptedAt: fixedCreatedIso,
    },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    activeProfileSave.status,
    200,
    `AUD-004: Active user preserving accountStatus & termsAcceptedAt must save cleanly: ${activeProfileSave.body}`
  );

  const providerCardSaveWithZeroCompleted = await commitWrite({
    token: providerToken,
    docPath: 'providers/prov1',
    data: {
      uid: 'prov1',
      fullNameFr: 'Maâlem Karim Pro',
      fullNameAr: 'المعلم كريم',
      category: 'Plomberie',
      bioFr: 'Plombier professionnel certifié à Casablanca Maârif.',
      bioAr: 'سباك محترف ومعتمد في الدار البيضاء المعاريف.',
      hourlyRateMAD: 180,
      fixedVisitFeeMAD: 70,
      experienceYears: 9,
      skills: ['Plomberie', 'Chauffe-eau'],
      portfolioImages: ['/src/assets/images/service_plumbing_repair_1794980477189.jpg'],
      ratingAvg: 5,
      reviewCount: 0,
      isAvailableNow: true,
      verifiedBadge: true,
      phoneMasked: '+212 661 ••• •54',
      completedJobs: 0,
      location: { lat: 33.5883, lng: -7.6325, city: 'Casablanca', quartier: 'Maârif' },
    },
    rawTimestampFields: { createdAt: fixedCreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    providerCardSaveWithZeroCompleted.status,
    200,
    `AUD-004: Provider saving card with completedJobs == 0 must succeed: ${providerCardSaveWithZeroCompleted.body}`
  );

  // --- AUD-005: Non-admin blocked from spoofing kyc_updated / system notifications; workflow notifications allowed ---
  const spoofedKycNotif = await commitWrite({
    token: clientToken,
    docPath: 'notifications/notif_spoof_1',
    data: {
      userId: 'prov1',
      actorId: 'client1',
      type: 'kyc_updated',
      titleFr: 'Fake KYC',
      titleAr: 'توثيق مزيف',
      bodyFr: 'Fake body',
      bodyAr: 'نص مزيف',
      linkPath: '/provider/dashboard',
      isRead: false,
    },
    requestTimeFields: ['createdAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    spoofedKycNotif.status,
    403,
    'AUD-005: Non-admin user must be rejected when creating kyc_updated notification'
  );

  const legitimateWorkflowNotif = await commitWrite({
    token: clientToken,
    docPath: 'notifications/notif_legit_1',
    data: {
      userId: 'prov1',
      actorId: 'client1',
      bookingId: 'bk_cod_1',
      type: 'booking_created',
      titleFr: 'Nouvelle demande',
      titleAr: 'طلب حجز جديد',
      bodyFr: 'Salma demande une intervention.',
      bodyAr: 'طلبت سلمى تدخلاً.',
      linkPath: '/provider/missions',
      isRead: false,
    },
    requestTimeFields: ['createdAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    legitimateWorkflowNotif.status,
    200,
    `AUD-005: Legitimate booking_created notification must succeed: ${legitimateWorkflowNotif.body}`
  );

  const adminKycNotif = await commitWrite({
    token: adminToken,
    docPath: 'notifications/notif_admin_1',
    data: {
      userId: 'prov1',
      actorId: 'admin1',
      type: 'kyc_updated',
      titleFr: 'Identité CIN vérifiée !',
      titleAr: 'تم التحقق من بطاقتك الوطنية!',
      bodyFr: 'Votre dossier CIN a été validé.',
      bodyAr: 'تمت المصادقة على ملف البطاقة الوطنية.',
      linkPath: '/provider/dashboard',
      isRead: false,
    },
    requestTimeFields: ['createdAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    adminKycNotif.status,
    200,
    `AUD-005: Admin creating kyc_updated notification must succeed: ${adminKycNotif.body}`
  );

  // --- AUD-006: Live Emulator Concurrency, Reschedule, Cancellation & Provider Rejection ---
  const client2Token = makeJwt({ uid: 'client2' });
  await commitWrite({
    token: 'owner',
    docPath: 'users/client2',
    data: {
      uid: 'client2',
      role: 'client',
      fullName: 'Omar Tazi',
      phone: '+212661445566',
      city: 'Casablanca',
      neighborhood: 'Gauthier',
      languagePref: 'fr',
      verifiedBadge: false,
      accountStatus: 'active',
    },
    rawTimestampFields: { createdAt: fixedCreatedIso },
  });

  const createInitialScheduleLock = await commitWrite({
    token: clientToken,
    docPath: 'scheduleLocks/prov1_2026-11-28_09001200',
    data: {
      providerId: 'prov1',
      clientId: 'client1',
      bookingId: 'bk_cod_1',
      preferredDate: '2026-11-28',
      preferredTimeSlot: '09:00 - 12:00',
    },
    requestTimeFields: ['createdAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    createInitialScheduleLock.status,
    200,
    `AUD-006: Client creating scheduleLock matching booking must succeed: ${createInitialScheduleLock.body}`
  );

  // Scenario 1: Two clients attempting the same provider slot concurrently (2026-11-28, 09:00 - 12:00)
  const concurrentSameSlotAttempt = await commitBatch({
    token: client2Token,
    ops: [
      {
        docPath: 'bookings/bk_client2_race',
        data: {
          ...baseBookingData,
          bookingRef: 'MK-RACE01',
          clientId: 'client2',
          clientName: 'Omar Tazi',
          clientPhone: '+212661445566',
          paymentMethod: 'cash_on_completion',
          paymentStatus: 'unpaid_cod',
        },
        requestTimeFields: ['createdAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'scheduleLocks/prov1_2026-11-28_09001200',
        data: {
          providerId: 'prov1',
          clientId: 'client2',
          bookingId: 'bk_client2_race',
          preferredDate: '2026-11-28',
          preferredTimeSlot: '09:00 - 12:00',
        },
        requestTimeFields: ['createdAt'],
        currentDocumentExists: false,
      },
    ],
  });
  assert.notEqual(
    concurrentSameSlotAttempt.status,
    200,
    'AUD-006 (Scenario 1): Second client attempting already-locked slot must fail atomic commit'
  );
  // Scenario 6 check: Failed transaction leaves no partial booking document
  const checkRolledBackRaceBooking = await getDocument({
    token: adminToken,
    docPath: 'bookings/bk_client2_race',
  });
  assert.equal(
    checkRolledBackRaceBooking.status,
    404,
    'AUD-006 (Scenario 6): Failed concurrent booking transaction must not persist partial booking'
  );

  // Client 2 books an open slot (2026-11-28, 14:00 - 17:00)
  const client2ValidBooking = await commitBatch({
    token: client2Token,
    ops: [
      {
        docPath: 'bookings/bk_client2_ok',
        data: {
          ...baseBookingData,
          bookingRef: 'MK-C2OK01',
          clientId: 'client2',
          clientName: 'Omar Tazi',
          clientPhone: '+212661445566',
          preferredDate: '2026-11-28',
          preferredTimeSlot: '14:00 - 17:00',
          paymentMethod: 'cash_on_completion',
          paymentStatus: 'unpaid_cod',
        },
        requestTimeFields: ['createdAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'scheduleLocks/prov1_2026-11-28_14001700',
        data: {
          providerId: 'prov1',
          clientId: 'client2',
          bookingId: 'bk_client2_ok',
          preferredDate: '2026-11-28',
          preferredTimeSlot: '14:00 - 17:00',
        },
        requestTimeFields: ['createdAt'],
        currentDocumentExists: false,
      },
    ],
  });
  assert.equal(client2ValidBooking.status, 200);
  const client2BookingCreatedIso =
    JSON.parse(client2ValidBooking.body).writeResults?.[0]?.transformResults?.[0]?.timestampValue ??
    fixedCreatedIso;

  // Scenario 2: Two simultaneous reschedules to the same new slot (2026-11-29, 14:00 - 17:00)
  // First reschedule (bk_cod_1 moves from 2026-11-28 09:00-12:00 -> 2026-11-29 14:00-17:00) succeeds atomically
  const codBookingCreatedIso =
    JSON.parse(codBookingAttempt.body).writeResults?.[0]?.transformResults?.[0]?.timestampValue ??
    fixedCreatedIso;
  const atomicReschedule1 = await commitBatch({
    token: providerToken,
    ops: [
      {
        docPath: 'bookings/bk_cod_1',
        data: {
          ...baseBookingData,
          paymentMethod: 'cash_on_completion',
          paymentStatus: 'unpaid_cod',
          preferredDate: '2026-11-29',
          preferredTimeSlot: '14:00 - 17:00',
          rescheduleNote: 'Reporté au lendemain après-midi',
        },
        rawTimestampFields: { createdAt: codBookingCreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
      {
        type: 'delete',
        docPath: 'scheduleLocks/prov1_2026-11-28_09001200',
        currentDocumentExists: true,
      },
      {
        docPath: 'scheduleLocks/prov1_2026-11-29_14001700',
        data: {
          providerId: 'prov1',
          clientId: 'client1',
          bookingId: 'bk_cod_1',
          preferredDate: '2026-11-29',
          preferredTimeSlot: '14:00 - 17:00',
        },
        requestTimeFields: ['createdAt'],
        currentDocumentExists: false,
      },
    ],
  });
  assert.equal(
    atomicReschedule1.status,
    200,
    `AUD-006 (Scenario 2a): First atomic reschedule must succeed: ${atomicReschedule1.body}`
  );

  // Second simultaneous reschedule (bk_client2_ok attempts to move to the same 2026-11-29 14:00-17:00 slot) fails atomically
  const conflictingReschedule2 = await commitBatch({
    token: client2Token,
    ops: [
      {
        docPath: 'bookings/bk_client2_ok',
        data: {
          ...baseBookingData,
          bookingRef: 'MK-C2OK01',
          clientId: 'client2',
          clientName: 'Omar Tazi',
          clientPhone: '+212661445566',
          preferredDate: '2026-11-29',
          preferredTimeSlot: '14:00 - 17:00',
          rescheduleNote: 'Conflit créneau',
          paymentMethod: 'cash_on_completion',
          paymentStatus: 'unpaid_cod',
        },
        rawTimestampFields: { createdAt: client2BookingCreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
      {
        type: 'delete',
        docPath: 'scheduleLocks/prov1_2026-11-28_14001700',
        currentDocumentExists: true,
      },
      {
        docPath: 'scheduleLocks/prov1_2026-11-29_14001700',
        data: {
          providerId: 'prov1',
          clientId: 'client2',
          bookingId: 'bk_client2_ok',
          preferredDate: '2026-11-29',
          preferredTimeSlot: '14:00 - 17:00',
        },
        requestTimeFields: ['createdAt'],
        currentDocumentExists: false,
      },
    ],
  });
  assert.notEqual(
    conflictingReschedule2.status,
    200,
    'AUD-006 (Scenario 2b): Competing reschedule to the same new slot must fail'
  );
  // Scenario 6 check: bk_client2_ok original lock is still intact after failed reschedule
  const checkOriginalLockIntact = await getDocument({
    token: client2Token,
    docPath: 'scheduleLocks/prov1_2026-11-28_14001700',
  });
  assert.equal(
    checkOriginalLockIntact.status,
    200,
    'AUD-006 (Scenario 6): Original scheduleLock must remain intact when a reschedule transaction fails'
  );

  // Scenario 5: Cancellation after a previous reschedule (live booking read derives new lock prov1_2026-11-29_14001700 and deletes it)
  const liveRescheduledBookingDoc = await getDocument({
    token: clientToken,
    docPath: 'bookings/bk_cod_1',
  });
  assert.equal(liveRescheduledBookingDoc.status, 200);
  const parsedLiveBooking = JSON.parse(liveRescheduledBookingDoc.body);
  const liveDate = parsedLiveBooking.fields.preferredDate.stringValue;
  const liveSlot = parsedLiveBooking.fields.preferredTimeSlot.stringValue;
  assert.equal(liveDate, '2026-11-29');
  assert.equal(liveSlot, '14:00 - 17:00');
  const derivedLiveLockPath = `scheduleLocks/prov1_${liveDate}_${liveSlot.replace(/[^0-9]/g, '')}`;

  const cancelAfterReschedule = await commitBatch({
    token: clientToken,
    ops: [
      {
        docPath: 'bookings/bk_cod_1',
        data: {
          ...baseBookingData,
          paymentMethod: 'cash_on_completion',
          paymentStatus: 'unpaid_cod',
          preferredDate: liveDate,
          preferredTimeSlot: liveSlot,
          rescheduleNote: 'Reporté au lendemain après-midi',
          status: 'cancelled',
          cancelledBy: 'client',
          cancellationReason: 'Empêchement personnel après report',
          providerPayoutMad: 0,
          platformFeeMad: 0,
          refundedClientMad: 0,
        },
        rawTimestampFields: { createdAt: codBookingCreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
      {
        type: 'delete',
        docPath: derivedLiveLockPath,
        currentDocumentExists: true,
      },
    ],
  });
  assert.equal(
    cancelAfterReschedule.status,
    200,
    `AUD-006 (Scenario 5): Cancellation after reschedule must succeed and delete current lock: ${cancelAfterReschedule.body}`
  );
  const verifyOldLockGone = await getDocument({
    token: clientToken,
    docPath: 'scheduleLocks/prov1_2026-11-28_09001200',
  });
  const verifyNewLockGone = await getDocument({
    token: clientToken,
    docPath: derivedLiveLockPath,
  });
  assert.equal(verifyOldLockGone.status, 404, 'Old lock must remain deleted');
  assert.equal(verifyNewLockGone.status, 404, 'Rescheduled lock must be deleted on cancellation');

  // Scenario 3: Cancellation racing with rescheduling (a reschedule arriving after cancellation is rejected with 403 and creates no lock)
  const rescheduleAfterCancelRace = await commitBatch({
    token: providerToken,
    ops: [
      {
        docPath: 'bookings/bk_cod_1',
        data: {
          ...baseBookingData,
          paymentMethod: 'cash_on_completion',
          paymentStatus: 'unpaid_cod',
          preferredDate: '2026-11-30',
          preferredTimeSlot: '09:00 - 12:00',
          rescheduleNote: 'Tentative tardive après annulation',
          status: 'cancelled',
          cancelledBy: 'client',
          cancellationReason: 'Empêchement personnel après report',
          providerPayoutMad: 0,
          platformFeeMad: 0,
          refundedClientMad: 0,
        },
        rawTimestampFields: { createdAt: codBookingCreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
      {
        docPath: 'scheduleLocks/prov1_2026-11-30_09001200',
        data: {
          providerId: 'prov1',
          clientId: 'client1',
          bookingId: 'bk_cod_1',
          preferredDate: '2026-11-30',
          preferredTimeSlot: '09:00 - 12:00',
        },
        requestTimeFields: ['createdAt'],
        currentDocumentExists: false,
      },
    ],
  });
  assert.equal(
    rescheduleAfterCancelRace.status,
    403,
    'AUD-006 (Scenario 3): Reschedule racing after cancellation must be rejected by Firestore rules'
  );
  const verifyNoOrphanLockOnRace = await getDocument({
    token: providerToken,
    docPath: 'scheduleLocks/prov1_2026-11-30_09001200',
  });
  assert.equal(
    verifyNoOrphanLockOnRace.status,
    404,
    'AUD-006 (Scenario 3 & 6): Failed reschedule race must not leave an orphaned scheduleLock'
  );

  // Scenario 4: Provider rejection of a pending booking releases its scheduleLock so another client can book that slot
  const providerRejectBooking = await commitBatch({
    token: providerToken,
    ops: [
      {
        docPath: 'bookings/bk_client2_ok',
        data: {
          ...baseBookingData,
          bookingRef: 'MK-C2OK01',
          clientId: 'client2',
          clientName: 'Omar Tazi',
          clientPhone: '+212661445566',
          preferredDate: '2026-11-28',
          preferredTimeSlot: '14:00 - 17:00',
          paymentMethod: 'cash_on_completion',
          paymentStatus: 'unpaid_cod',
          status: 'cancelled',
          cancelledBy: 'provider',
          cancellationReason: 'Indisponibilité signalée par le Maâlem',
          providerPayoutMad: 0,
          platformFeeMad: 0,
          refundedClientMad: 0,
        },
        rawTimestampFields: { createdAt: client2BookingCreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
      {
        type: 'delete',
        docPath: 'scheduleLocks/prov1_2026-11-28_14001700',
        currentDocumentExists: true,
      },
    ],
  });
  assert.equal(
    providerRejectBooking.status,
    200,
    `AUD-006 (Scenario 4a): Provider rejecting pending booking and releasing scheduleLock must succeed: ${providerRejectBooking.body}`
  );

  const rebookFreedSlotAfterProviderReject = await commitBatch({
    token: clientToken,
    ops: [
      {
        docPath: 'bookings/bk_rebooked_after_reject',
        data: {
          ...baseBookingData,
          bookingRef: 'MK-REBOOK1',
          preferredDate: '2026-11-28',
          preferredTimeSlot: '14:00 - 17:00',
          paymentMethod: 'cash_on_completion',
          paymentStatus: 'unpaid_cod',
        },
        requestTimeFields: ['createdAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'scheduleLocks/prov1_2026-11-28_14001700',
        data: {
          providerId: 'prov1',
          clientId: 'client1',
          bookingId: 'bk_rebooked_after_reject',
          preferredDate: '2026-11-28',
          preferredTimeSlot: '14:00 - 17:00',
        },
        requestTimeFields: ['createdAt'],
        currentDocumentExists: false,
      },
    ],
  });
  assert.equal(
    rebookFreedSlotAfterProviderReject.status,
    200,
    `AUD-006 (Scenario 4b): Another client booking the slot released by provider rejection must succeed: ${rebookFreedSlotAfterProviderReject.body}`
  );

  // --- AUD-007: Provider can withdraw and revise/resubmit proposal while job is open ---
  const seedJobPost = await commitWrite({
    token: 'owner',
    docPath: 'jobPosts/job_open_1',
    data: {
      jobRef: 'JOB-101',
      clientId: 'client1',
      clientName: 'Salma Bennani',
      clientPhoneMasked: '+212 661 ••• •67',
      category: 'Plomberie',
      title: 'Installation chauffe-eau',
      description: 'Installation complète chauffe-eau électrique 50L.',
      city: 'Casablanca',
      neighborhood: 'Maârif',
      preferredDate: '2026-11-30',
      preferredTimeSlot: '09:00 - 12:00',
      urgency: 'this_week',
      budgetMad: 400,
      status: 'open',
      proposalCount: 1,
    },
    rawTimestampFields: { createdAt: fixedCreatedIso, updatedAt: fixedCreatedIso },
  });
  assert.equal(seedJobPost.status, 200);

  const baseProposalData = {
    jobId: 'job_open_1',
    clientId: 'client1',
    providerId: 'prov1',
    providerName: 'Maâlem Karim Pro',
    providerPhone: '+212661987654',
    providerCategory: 'Plomberie',
    providerCity: 'Casablanca',
    providerRating: 5,
    providerVerified: true,
    proposedPriceMad: 350,
    laborCostMad: 250,
    materialsCostMad: 100,
    validUntilIso: '2026-12-05',
    warrantyNote: 'Garantie 30 jours main-d’œuvre',
    estimatedDuration: '2h',
    message: 'Disponible avec outillage complet et joints neufs.',
    status: 'pending',
  };

  const createProposal = await commitWrite({
    token: providerToken,
    docPath: 'jobPosts/job_open_1/proposals/prov1',
    data: baseProposalData,
    requestTimeFields: ['createdAt', 'updatedAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    createProposal.status,
    200,
    `AUD-007: Provider creating initial proposal must succeed: ${createProposal.body}`
  );
  const proposalCreatedIso =
    JSON.parse(createProposal.body).writeResults?.[0]?.transformResults?.[0]?.timestampValue ??
    fixedCreatedIso;

  // Provider withdraws proposal
  const withdrawProposal = await commitWrite({
    token: providerToken,
    docPath: 'jobPosts/job_open_1/proposals/prov1',
    data: {
      ...baseProposalData,
      status: 'withdrawn',
    },
    rawTimestampFields: { createdAt: proposalCreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    withdrawProposal.status,
    200,
    `AUD-007: Provider withdrawing proposal must succeed: ${withdrawProposal.body}`
  );

  // Provider revises price/breakdown and resubmits withdrawn proposal back to pending
  const reviseProposal = await commitWrite({
    token: providerToken,
    docPath: 'jobPosts/job_open_1/proposals/prov1',
    data: {
      ...baseProposalData,
      proposedPriceMad: 320,
      laborCostMad: 220,
      materialsCostMad: 100,
      message: 'Offre révisée avec remise fidélité.',
      status: 'pending',
    },
    rawTimestampFields: { createdAt: proposalCreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    reviseProposal.status,
    200,
    `AUD-007: Provider revising and resubmitting withdrawn proposal must succeed: ${reviseProposal.body}`
  );

  // --- SystemSettings: optional supportWhatsAppPhone ('') vs strict Moroccan phone & existing bounds ---
  const baseSystemSettings = {
    platformFeePct: 0,
    minWithdrawalMad: 200,
    autoRefundOnProviderCancel: true,
    requireKycForEscrowPayout: true,
    updatedByEmail: 'admin1@test.ma',
  };

  // 1. Empty supportWhatsAppPhone ('') accepted for admin
  const settingsEmptyPhone = await commitWrite({
    token: adminToken,
    docPath: 'systemSettings/global',
    data: {
      ...baseSystemSettings,
      supportWhatsAppPhone: '',
    },
    requestTimeFields: ['updatedAt'],
  });
  assert.equal(
    settingsEmptyPhone.status,
    200,
    `SystemSettings: Admin saving empty supportWhatsAppPhone must succeed: ${settingsEmptyPhone.body}`
  );

  // 2. Valid Moroccan supportWhatsAppPhone accepted for admin
  const settingsValidPhone = await commitWrite({
    token: adminToken,
    docPath: 'systemSettings/global',
    data: {
      ...baseSystemSettings,
      supportWhatsAppPhone: '+212661234567',
    },
    requestTimeFields: ['updatedAt'],
  });
  assert.equal(
    settingsValidPhone.status,
    200,
    `SystemSettings: Admin saving valid Moroccan supportWhatsAppPhone must succeed: ${settingsValidPhone.body}`
  );

  // 3. Invalid non-empty supportWhatsAppPhone values rejected by Firestore rules
  for (const invalidPhone of ['0661234567', '+33612345678', '+212123456789', 'abc', '   ']) {
    const settingsBadPhone = await commitWrite({
      token: adminToken,
      docPath: 'systemSettings/global',
      data: {
        ...baseSystemSettings,
        supportWhatsAppPhone: invalidPhone,
      },
      requestTimeFields: ['updatedAt'],
    });
    assert.equal(
      settingsBadPhone.status,
      403,
      `SystemSettings: Invalid non-empty supportWhatsAppPhone "${invalidPhone}" must be rejected`
    );
  }

  // 4. Existing systemSettings validations & admin-only RBAC remain strictly enforced
  const settingsOutOfRangeFee = await commitWrite({
    token: adminToken,
    docPath: 'systemSettings/global',
    data: {
      ...baseSystemSettings,
      platformFeePct: 55,
      supportWhatsAppPhone: '',
    },
    requestTimeFields: ['updatedAt'],
  });
  assert.equal(
    settingsOutOfRangeFee.status,
    403,
    'SystemSettings: platformFeePct > 50 must still be rejected'
  );

  const settingsLowMinWithdrawal = await commitWrite({
    token: adminToken,
    docPath: 'systemSettings/global',
    data: {
      ...baseSystemSettings,
      minWithdrawalMad: 25,
      supportWhatsAppPhone: '',
    },
    requestTimeFields: ['updatedAt'],
  });
  assert.equal(
    settingsLowMinWithdrawal.status,
    403,
    'SystemSettings: minWithdrawalMad < 50 must still be rejected'
  );

  const settingsExtraField = await commitWrite({
    token: adminToken,
    docPath: 'systemSettings/global',
    data: {
      ...baseSystemSettings,
      supportWhatsAppPhone: '',
      unexpectedExtraField: true,
    },
    requestTimeFields: ['updatedAt'],
  });
  assert.equal(
    settingsExtraField.status,
    403,
    'SystemSettings: Unexpected extra keys must still be rejected'
  );

  const settingsNonAdmin = await commitWrite({
    token: clientToken,
    docPath: 'systemSettings/global',
    data: {
      ...baseSystemSettings,
      supportWhatsAppPhone: '',
    },
    requestTimeFields: ['updatedAt'],
  });
  assert.equal(
    settingsNonAdmin.status,
    403,
    'SystemSettings: Non-admin write to /systemSettings/global must remain rejected'
  );

  // --- AUD-011: Law 09-08 termsAcceptedAt consent timestamp enforcement on /users/{uid} create ---
  const termsOkToken = makeJwt({ uid: 'u_terms_ok', email: 'termsok@test.ma' });
  const createUserWithTermsTs = await commitWrite({
    token: termsOkToken,
    docPath: 'users/u_terms_ok',
    data: {
      uid: 'u_terms_ok',
      role: 'client',
      fullName: 'Nadia Consent',
      phone: '+212661556677',
      city: 'Rabat',
      neighborhood: 'Agdal',
      languagePref: 'fr',
      verifiedBadge: false,
    },
    requestTimeFields: ['termsAcceptedAt', 'createdAt', 'updatedAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    createUserWithTermsTs.status,
    200,
    `AUD-011: Initial user creation with serverTimestamp termsAcceptedAt must succeed: ${createUserWithTermsTs.body}`
  );

  const termsForgedToken = makeJwt({ uid: 'u_terms_forged', email: 'termsforged@test.ma' });
  const createUserWithForgedTermsTs = await commitWrite({
    token: termsForgedToken,
    docPath: 'users/u_terms_forged',
    data: {
      uid: 'u_terms_forged',
      role: 'client',
      fullName: 'Forged Consent',
      phone: '+212661556678',
      city: 'Rabat',
      neighborhood: 'Agdal',
      languagePref: 'fr',
      verifiedBadge: false,
    },
    rawTimestampFields: { termsAcceptedAt: '2020-01-01T00:00:00.000Z' },
    requestTimeFields: ['createdAt', 'updatedAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    createUserWithForgedTermsTs.status,
    403,
    'AUD-011: Forged/backdated termsAcceptedAt timestamp on user create must be rejected'
  );

  // --- AUD-013: Atomic proposal acceptance + auto-rejection of competing pending proposals ---
  assert.equal(
    (
      await commitWrite({
        token: 'owner',
        docPath: 'users/prov2',
        data: {
          uid: 'prov2',
          role: 'provider',
          fullName: 'Maâlem Hassan Second',
          phone: '+212662112233',
          city: 'Casablanca',
          neighborhood: 'Anfa',
          languagePref: 'fr',
          verifiedBadge: true,
        },
        rawTimestampFields: { createdAt: fixedCreatedIso, updatedAt: fixedCreatedIso },
      })
    ).status,
    200
  );
  assert.equal(
    (
      await commitWrite({
        token: 'owner',
        docPath: 'providers/prov2',
        data: {
          uid: 'prov2',
          fullNameFr: 'Maâlem Hassan Second',
          fullNameAr: 'المعلم حسن الثاني',
          category: 'Plomberie',
          bioFr: 'Plombier qualifié à Casablanca disponible rapidement.',
          bioAr: 'رصاص مؤهل في الدار البيضاء متاح بسرعة.',
          hourlyRateMAD: 160,
          fixedVisitFeeMAD: 60,
          experienceYears: 7,
          skills: ['Plomberie'],
          portfolioImages: ['https://example.com/p2.jpg'],
          ratingAvg: 4.9,
          reviewCount: 4,
          isAvailableNow: true,
          verifiedBadge: true,
          phoneMasked: '+212 662 ••• •33',
          location: { lat: 33.5883, lng: -7.6325, city: 'Casablanca', quartier: 'Anfa' },
        },
        rawTimestampFields: { createdAt: fixedCreatedIso, updatedAt: fixedCreatedIso },
      })
    ).status,
    200
  );

  const aud13JobBase = {
    jobRef: 'JOB-AUD013',
    clientId: 'client1',
    clientName: 'Salma Client',
    clientPhoneMasked: '+212 661 ••• •67',
    title: 'Remplacement robinetterie cuisine',
    category: 'Plomberie',
    city: 'Casablanca',
    neighborhood: 'Maârif',
    description: 'Besoin de remplacer le mitigeur de cuisine qui fuit fortement.',
    budgetMad: 400,
    urgency: 'this_week',
    preferredDate: '2026-12-10',
    preferredTimeSlot: '09:00 - 12:00',
    status: 'open',
    proposalCount: 2,
  };
  assert.equal(
    (
      await commitWrite({
        token: 'owner',
        docPath: 'jobPosts/job_aud013',
        data: aud13JobBase,
        rawTimestampFields: { createdAt: fixedCreatedIso, updatedAt: fixedCreatedIso },
      })
    ).status,
    200
  );

  const prop1Aud13 = {
    ...baseProposalData,
    jobId: 'job_aud013',
    providerId: 'prov1',
    status: 'pending',
  };
  const prop2Aud13 = {
    ...baseProposalData,
    jobId: 'job_aud013',
    providerId: 'prov2',
    providerName: 'Maâlem Hassan Second',
    providerPhone: '+212662112233',
    proposedPriceMad: 380,
    laborCostMad: 280,
    materialsCostMad: 100,
    status: 'pending',
  };

  const p1Create = await commitWrite({
    token: providerToken,
    docPath: 'jobPosts/job_aud013/proposals/prov1',
    data: prop1Aud13,
    requestTimeFields: ['createdAt', 'updatedAt'],
    currentDocumentExists: false,
  });
  assert.equal(p1Create.status, 200, `AUD-013: Seed prov1 proposal failed: ${p1Create.body}`);
  const p1CreatedIso =
    JSON.parse(p1Create.body).writeResults?.[0]?.transformResults?.[0]?.timestampValue ??
    fixedCreatedIso;

  const p2Create = await commitWrite({
    token: provider2Token,
    docPath: 'jobPosts/job_aud013/proposals/prov2',
    data: prop2Aud13,
    requestTimeFields: ['createdAt', 'updatedAt'],
    currentDocumentExists: false,
  });
  assert.equal(p2Create.status, 200, `AUD-013: Seed prov2 proposal failed: ${p2Create.body}`);
  const p2CreatedIso =
    JSON.parse(p2Create.body).writeResults?.[0]?.transformResults?.[0]?.timestampValue ??
    fixedCreatedIso;

  // Standalone accept without atomically assigning jobPosts/job_aud013 must be rejected
  const standaloneAccept = await commitWrite({
    token: clientToken,
    docPath: 'jobPosts/job_aud013/proposals/prov1',
    data: { ...prop1Aud13, status: 'accepted' },
    rawTimestampFields: { createdAt: p1CreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    standaloneAccept.status,
    403,
    'AUD-013: Accepting a proposal without atomically assigning parent job must be rejected'
  );

  // Atomic acceptance batch (assigns job to prov1 + marks prov1 proposal accepted) succeeds
  const atomicAccept = await commitBatch({
    token: clientToken,
    ops: [
      {
        docPath: 'jobPosts/job_aud013',
        data: {
          ...aud13JobBase,
          status: 'assigned',
          assignedProviderId: 'prov1',
          assignedProviderName: prop1Aud13.providerName,
          assignedBookingId: 'bk_aud013',
        },
        rawTimestampFields: { createdAt: fixedCreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
      {
        docPath: 'jobPosts/job_aud013/proposals/prov1',
        data: { ...prop1Aud13, status: 'accepted' },
        rawTimestampFields: { createdAt: p1CreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
    ],
  });
  assert.equal(
    atomicAccept.status,
    200,
    `AUD-013: Atomic acceptance of winning proposal must succeed: ${atomicAccept.body}`
  );

  // Accepting competing proposal prov2 after job is already assigned must be rejected
  const doubleAcceptCompeting = await commitWrite({
    token: clientToken,
    docPath: 'jobPosts/job_aud013/proposals/prov2',
    data: { ...prop2Aud13, status: 'accepted' },
    rawTimestampFields: { createdAt: p2CreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    doubleAcceptCompeting.status,
    403,
    'AUD-013: Accepting competing proposal after job is assigned must be rejected'
  );

  // Auto-rejecting competing pending proposal prov2 after job assignment succeeds
  const autoRejectCompeting = await commitWrite({
    token: clientToken,
    docPath: 'jobPosts/job_aud013/proposals/prov2',
    data: { ...prop2Aud13, status: 'rejected' },
    rawTimestampFields: { createdAt: p2CreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    autoRejectCompeting.status,
    200,
    `AUD-013: Client auto-rejecting competing pending proposal after assignment must succeed: ${autoRejectCompeting.body}`
  );

  // --- AUD-019: Collection-group batch lookup on proposals (own providerId allowed, cross-provider denied) ---
  async function runCollectionGroupQuery(params: {
    token: string;
    providerIdFilter: string;
  }): Promise<{ status: number; body: string }> {
    const payload = JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'proposals', allDescendants: true }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'providerId' },
            op: 'EQUAL',
            value: { stringValue: params.providerIdFilter },
          },
        },
        limit: 50,
      },
    });
    return new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: `${dbBase}:runQuery`,
          method: 'POST',
          headers: {
            Authorization: `Bearer ${params.token}`,
            'Content-Type': 'application/json',
          },
        },
        (res) => {
          let body = '';
          res.on('data', (c) => (body += c));
          res.on('end', () => resolve({ status: res.statusCode ?? 500, body }));
        }
      );
      req.on('error', reject);
      req.write(payload);
      req.end();
    });
  }

  const ownProposalsCg = await runCollectionGroupQuery({
    token: providerToken,
    providerIdFilter: 'prov1',
  });
  assert.equal(
    ownProposalsCg.status,
    200,
    `AUD-019: Provider querying own proposals via collectionGroup must succeed: ${ownProposalsCg.body}`
  );
  assert.ok(
    ownProposalsCg.body.includes('jobPosts/job_aud013/proposals/prov1'),
    'AUD-019: Own collectionGroup query should return prov1 proposal'
  );

  const otherProposalsCg = await runCollectionGroupQuery({
    token: providerToken,
    providerIdFilter: 'prov2',
  });
  assert.equal(
    otherProposalsCg.status,
    403,
    'AUD-019: Provider querying another provider proposals via collectionGroup must be rejected'
  );

  // --- Booking Lifecycle E2E: pending -> accepted -> in_progress -> completed (Provider, Client, Legacy CMI) -> reviewed ---
  const lifecycleBookingBase = {
    bookingRef: 'MK-LIFE01',
    clientId: 'client1',
    clientName: 'Salma Bennani',
    clientPhone: '+212661234567',
    providerId: 'prov1',
    providerName: 'Maâlem Karim',
    providerPhone: '+212661987654',
    category: 'Plomberie',
    serviceType: 'Remplacement robinet',
    city: 'Casablanca',
    neighborhood: 'Maârif',
    addressPin: 'Rue 12, Maârif, Casablanca',
    description: 'Remplacement complet du robinet mélangeur de la cuisine.',
    preferredDate: '2026-12-05',
    preferredTimeSlot: '09:00 - 12:00',
    paymentMethod: 'cash_on_completion',
    paymentStatus: 'unpaid_cod',
    estimatedMad: 280,
    status: 'pending',
  };

  const lifeCreate = await commitWrite({
    token: clientToken,
    docPath: 'bookings/bk_life_1',
    data: lifecycleBookingBase,
    requestTimeFields: ['createdAt', 'updatedAt'],
    currentDocumentExists: false,
  });
  assert.equal(lifeCreate.status, 200, `Lifecycle create failed: ${lifeCreate.body}`);
  const lifeCreatedIso =
    JSON.parse(lifeCreate.body).writeResults?.[0]?.transformResults?.[0]?.timestampValue ??
    fixedCreatedIso;

  // Guard 1: Skipping pending -> completed must be rejected
  const skipToCompleted = await commitWrite({
    token: providerToken,
    docPath: 'bookings/bk_life_1',
    data: { ...lifecycleBookingBase, status: 'completed', paymentStatus: 'paid' },
    rawTimestampFields: { createdAt: lifeCreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    skipToCompleted.status,
    403,
    'Lifecycle guard: skipping directly from pending to completed must be rejected'
  );

  // Step 1 -> 2: Provider accepts (pending -> accepted)
  const lifeAccept = await commitWrite({
    token: providerToken,
    docPath: 'bookings/bk_life_1',
    data: { ...lifecycleBookingBase, status: 'accepted' },
    rawTimestampFields: { createdAt: lifeCreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(lifeAccept.status, 200, `Lifecycle accept failed: ${lifeAccept.body}`);

  // Step 2 -> 3: Provider starts (accepted -> in_progress)
  const lifeStart = await commitWrite({
    token: providerToken,
    docPath: 'bookings/bk_life_1',
    data: { ...lifecycleBookingBase, status: 'in_progress' },
    rawTimestampFields: { createdAt: lifeCreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(lifeStart.status, 200, `Lifecycle start failed: ${lifeStart.body}`);

  // Guard 2: Unauthorized third-party (prov2) cannot complete bk_life_1
  const thirdPartyComplete = await commitWrite({
    token: provider2Token,
    docPath: 'bookings/bk_life_1',
    data: { ...lifecycleBookingBase, status: 'completed', paymentStatus: 'paid' },
    rawTimestampFields: { createdAt: lifeCreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    thirdPartyComplete.status,
    403,
    'Lifecycle guard: unauthorized third-party must not be able to complete booking'
  );

  // Guard 3: Tampering with estimatedMad during completion must be rejected
  const tamperAmountComplete = await commitWrite({
    token: clientToken,
    docPath: 'bookings/bk_life_1',
    data: { ...lifecycleBookingBase, status: 'completed', paymentStatus: 'paid', estimatedMad: 999 },
    rawTimestampFields: { createdAt: lifeCreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    tamperAmountComplete.status,
    403,
    'Lifecycle guard: tampering with estimatedMad on completion must be rejected'
  );

  // Step 3 -> 4 (Provider atomic batch): in_progress -> completed + providers/prov1 completedJobs 0 -> 1
  const lifeProviderComplete = await commitBatch({
    token: providerToken,
    ops: [
      {
        docPath: 'bookings/bk_life_1',
        data: { ...lifecycleBookingBase, status: 'completed', paymentStatus: 'paid' },
        rawTimestampFields: { createdAt: lifeCreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
      {
        docPath: 'providers/prov1',
        data: {
          uid: 'prov1',
          fullNameFr: 'Maâlem Karim Pro',
          fullNameAr: 'المعلم كريم',
          category: 'Plomberie',
          bioFr: 'Plombier professionnel certifié à Casablanca Maârif.',
          bioAr: 'سباك محترف ومعتمد في الدار البيضاء المعاريف.',
          hourlyRateMAD: 180,
          fixedVisitFeeMAD: 70,
          experienceYears: 9,
          skills: ['Plomberie', 'Chauffe-eau'],
          portfolioImages: ['/src/assets/images/service_plumbing_repair_1794980477189.jpg'],
          ratingAvg: 5,
          reviewCount: 0,
          completedJobs: 1,
          lastCompletedBookingId: 'bk_life_1',
          isAvailableNow: true,
          verifiedBadge: true,
          phoneMasked: '+212 661 ••• •54',
          location: { lat: 33.5883, lng: -7.6325, city: 'Casablanca', quartier: 'Maârif' },
        },
        rawTimestampFields: { createdAt: fixedCreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
    ],
  });
  assert.equal(
    lifeProviderComplete.status,
    200,
    `Lifecycle provider atomic completion must succeed: ${lifeProviderComplete.body}`
  );

  // Step 4 -> 5 (Client atomic review): completed -> reviewed + reviews/bk_life_1 + providers/prov1 ratingAvg/reviewCount
  const lifeReview = await commitBatch({
    token: clientToken,
    ops: [
      {
        docPath: 'bookings/bk_life_1',
        data: {
          ...lifecycleBookingBase,
          status: 'reviewed',
          paymentStatus: 'paid',
          reviewRating: 5,
          reviewComment: 'Excellent travail rapide et propre, je recommande.',
        },
        rawTimestampFields: { createdAt: lifeCreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
      {
        docPath: 'reviews/bk_life_1',
        data: {
          bookingId: 'bk_life_1',
          providerId: 'prov1',
          clientId: 'client1',
          authorName: 'Salma Bennani',
          quartier: 'Maârif',
          rating: 5,
          comment: 'Excellent travail rapide et propre, je recommande.',
        },
        requestTimeFields: ['createdAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'providers/prov1',
        data: {
          uid: 'prov1',
          fullNameFr: 'Maâlem Karim Pro',
          fullNameAr: 'المعلم كريم',
          category: 'Plomberie',
          bioFr: 'Plombier professionnel certifié à Casablanca Maârif.',
          bioAr: 'سباك محترف ومعتمد في الدار البيضاء المعاريف.',
          hourlyRateMAD: 180,
          fixedVisitFeeMAD: 70,
          experienceYears: 9,
          skills: ['Plomberie', 'Chauffe-eau'],
          portfolioImages: ['/src/assets/images/service_plumbing_repair_1794980477189.jpg'],
          ratingAvg: 5,
          reviewCount: 1,
          completedJobs: 1,
          lastCompletedBookingId: 'bk_life_1',
          lastReviewBookingId: 'bk_life_1',
          isAvailableNow: true,
          verifiedBadge: true,
          phoneMasked: '+212 661 ••• •54',
          location: { lat: 33.5883, lng: -7.6325, city: 'Casablanca', quartier: 'Maârif' },
        },
        rawTimestampFields: { createdAt: fixedCreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
    ],
  });
  assert.equal(
    lifeReview.status,
    200,
    `Lifecycle atomic client review must succeed: ${lifeReview.body}`
  );

  // Dual-party completion: Client marks an in_progress COD booking completed so evaluation unlocks
  const clientCompBooking = {
    ...lifecycleBookingBase,
    bookingRef: 'MK-LIFE02',
    status: 'in_progress',
  };
  const seedClientComp = await commitWrite({
    token: 'owner',
    docPath: 'bookings/bk_life_client_comp',
    data: clientCompBooking,
    rawTimestampFields: { createdAt: fixedCreatedIso, updatedAt: fixedCreatedIso },
  });
  assert.equal(seedClientComp.status, 200);

  const clientCompleteRes = await commitWrite({
    token: clientToken,
    docPath: 'bookings/bk_life_client_comp',
    data: { ...clientCompBooking, status: 'completed', paymentStatus: 'paid' },
    rawTimestampFields: { createdAt: fixedCreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    clientCompleteRes.status,
    200,
    `Client-initiated in_progress -> completed must succeed: ${clientCompleteRes.body}`
  );

  // Legacy CMI escrow booking: in_progress -> completed preserves paymentStatus: 'escrow_held'
  const legacyCmiBooking = {
    ...lifecycleBookingBase,
    bookingRef: 'MK-CMI01',
    paymentMethod: 'cmi_escrow',
    paymentStatus: 'escrow_held',
    status: 'in_progress',
  };
  const seedLegacyCmi = await commitWrite({
    token: 'owner',
    docPath: 'bookings/bk_life_cmi',
    data: legacyCmiBooking,
    rawTimestampFields: { createdAt: fixedCreatedIso, updatedAt: fixedCreatedIso },
  });
  assert.equal(seedLegacyCmi.status, 200);

  const cmiCompleteRes = await commitWrite({
    token: providerToken,
    docPath: 'bookings/bk_life_cmi',
    data: { ...legacyCmiBooking, status: 'completed', paymentStatus: 'escrow_held' },
    rawTimestampFields: { createdAt: fixedCreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    cmiCompleteRes.status,
    200,
    `Legacy CMI escrow in_progress -> completed preserving escrow_held must succeed: ${cmiCompleteRes.body}`
  );

  // =========================================================================
  // Security, Firebase Rules & Data Integrity Hardening Regression Suite
  // =========================================================================

  // 1. Lock cinStatus ('not_submitted') and ofpptVerified (false) on non-admin /providers/{uid} create
  const newProvToken = makeJwt({ uid: 'prov_new_sec' });
  const seedNewProvUser = await commitWrite({
    token: 'owner',
    docPath: 'users/prov_new_sec',
    data: {
      uid: 'prov_new_sec',
      role: 'provider',
      fullName: 'Maâlem Nouveau',
      phone: '+212661778899',
      city: 'Casablanca',
      neighborhood: 'Anfa',
      languagePref: 'fr',
      verifiedBadge: false,
      accountStatus: 'active',
    },
    rawTimestampFields: { createdAt: fixedCreatedIso },
  });
  assert.equal(seedNewProvUser.status, 200);

  const baseNewProviderCard = {
    uid: 'prov_new_sec',
    fullNameFr: 'Maâlem Nouveau',
    fullNameAr: 'المعلم الجديد',
    category: 'Plomberie',
    bioFr: 'Plombier expérimenté disponible à Casablanca Anfa.',
    bioAr: 'سباك ذو خبرة متوفر في الدار البيضاء أنفا.',
    hourlyRateMAD: 150,
    fixedVisitFeeMAD: 70,
    experienceYears: 5,
    skills: ['Plomberie'],
    portfolioImages: ['/src/assets/images/service_plumbing_repair_1794980477189.jpg'],
    ratingAvg: 5,
    reviewCount: 0,
    isAvailableNow: true,
    verifiedBadge: false,
    phoneMasked: '+212 661 ••• •99',
    location: { lat: 33.5883, lng: -7.6325, city: 'Casablanca', quartier: 'Anfa' },
  };

  const spoofCinVerifiedCreate = await commitWrite({
    token: newProvToken,
    docPath: 'providers/prov_new_sec',
    data: { ...baseNewProviderCard, cinStatus: 'verified', ofpptVerified: false },
    requestTimeFields: ['createdAt', 'updatedAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    spoofCinVerifiedCreate.status,
    403,
    'Non-admin provider creation with cinStatus: "verified" must be denied'
  );

  const spoofOfpptTrueCreate = await commitWrite({
    token: newProvToken,
    docPath: 'providers/prov_new_sec',
    data: { ...baseNewProviderCard, cinStatus: 'not_submitted', ofpptVerified: true },
    requestTimeFields: ['createdAt', 'updatedAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    spoofOfpptTrueCreate.status,
    403,
    'Non-admin provider creation with ofpptVerified: true must be denied'
  );

  const legitNewProviderCreate = await commitWrite({
    token: newProvToken,
    docPath: 'providers/prov_new_sec',
    data: { ...baseNewProviderCard, cinStatus: 'not_submitted', ofpptVerified: false },
    requestTimeFields: ['createdAt', 'updatedAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    legitNewProviderCreate.status,
    200,
    `Legitimate provider creation with cinStatus: 'not_submitted' and ofpptVerified: false must succeed: ${legitNewProviderCreate.body}`
  );

  const newProvCreatedIso =
    JSON.parse(legitNewProviderCreate.body).writeResults?.[0]?.transformResults?.[0]?.timestampValue ??
    fixedCreatedIso;

  // 1B. Action 1C: Provider cannot flip cinStatus to 'pending' without an atomic providerDocuments/{uid} submission,
  // nor escalate to 'verified', but CAN atomically submit providerDocuments/{uid} + set cinStatus: 'pending'.
  const standaloneCinPendingAttempt = await commitWrite({
    token: newProvToken,
    docPath: 'providers/prov_new_sec',
    data: { ...baseNewProviderCard, cinStatus: 'pending', ofpptVerified: false },
    rawTimestampFields: { createdAt: newProvCreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    standaloneCinPendingAttempt.status,
    403,
    'Provider updating cinStatus to pending without an atomic providerDocuments submission must be denied'
  );

  const atomicKycSubmitBatch = await commitBatch({
    token: newProvToken,
    ops: [
      {
        type: 'update',
        docPath: 'providerDocuments/prov_new_sec',
        data: {
          uid: 'prov_new_sec',
          cinNumberMasked: 'BK••••56',
          cinFrontUrl: 'https://firebasestorage.googleapis.com/v0/b/test/o/kyc%2Ffront.jpg?alt=media',
          cinBackUrl: 'https://firebasestorage.googleapis.com/v0/b/test/o/kyc%2Fback.jpg?alt=media',
          status: 'submitted',
        },
        requestTimeFields: ['submittedAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        type: 'update',
        docPath: 'providers/prov_new_sec',
        data: { ...baseNewProviderCard, cinStatus: 'pending', ofpptVerified: false },
        rawTimestampFields: { createdAt: newProvCreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
    ],
  });
  assert.equal(
    atomicKycSubmitBatch.status,
    200,
    `Atomic KYC writeBatch (providerDocuments + providers.cinStatus='pending') must succeed: ${atomicKycSubmitBatch.body}`
  );

  // 2. Booking create must verify exists(/providers/$(incoming().providerId))
  const orphanProviderBooking = await commitWrite({
    token: clientToken,
    docPath: 'bookings/bk_ghost_provider',
    data: {
      ...baseBookingData,
      bookingRef: 'MK-GHOST1',
      providerId: 'non_existent_provider_uid',
      paymentMethod: 'cash_on_completion',
      paymentStatus: 'unpaid_cod',
    },
    requestTimeFields: ['createdAt', 'updatedAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    orphanProviderBooking.status,
    403,
    'Booking creation targeting a non-existent providerId must be denied'
  );

  // 3. Proposals on jobPosts require isVerifiedCinProvider() AND monetized lead unlock verification
  const seedMonetizedJobPost = await commitWrite({
    token: 'owner',
    docPath: 'jobPosts/job_monetized_1',
    data: {
      jobRef: 'JOB-M01',
      clientId: 'client1',
      clientName: 'Salma Bennani',
      clientPhoneMasked: '+212 661 ••• •67',
      category: 'Plomberie',
      title: 'Fuite tuyau principal',
      description: 'Intervention rapide demandée pour fuite importante dans la salle de bain.',
      city: 'Casablanca',
      neighborhood: 'Maârif',
      preferredDate: '2026-11-30',
      preferredTimeSlot: '09:00 - 12:00',
      urgency: 'urgent',
      budgetMad: 600,
      status: 'open',
      proposalCount: 0,
    },
    rawTimestampFields: { createdAt: fixedCreatedIso, updatedAt: fixedCreatedIso },
  });
  assert.equal(seedMonetizedJobPost.status, 200);

  const seedMonetizedLead = await commitWrite({
    token: 'owner',
    docPath: 'leads/job_monetized_1',
    data: {
      clientId: 'client1',
      jobRef: 'MLK-M1',
      title: 'Fuite tuyau principal',
      trade: 'Plomberie',
      city: 'Casablanca',
      neighborhood: 'Maârif',
      creditCost: 2,
      unlockedCount: 1,
      maxUnlocks: 3,
      unlockedBy: ['prov1'],
      unreachableFlags: [],
      refundedUids: [],
      status: 'open',
      clientPhoneVerified: true,
    },
    rawTimestampFields: { createdAt: fixedCreatedIso, updatedAt: fixedCreatedIso },
  });
  assert.equal(seedMonetizedLead.status, 200);

  // 3a. Unverified provider (prov_new_sec, verifiedBadge: false) cannot submit proposal
  const unverifiedProposalAttempt = await commitWrite({
    token: newProvToken,
    docPath: 'jobPosts/job_monetized_1/proposals/prov_new_sec',
    data: {
      ...baseProposalData,
      jobId: 'job_monetized_1',
      providerId: 'prov_new_sec',
      providerName: 'Maâlem Nouveau',
      providerPhone: '+212661778899',
      providerVerified: false,
    },
    requestTimeFields: ['createdAt', 'updatedAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    unverifiedProposalAttempt.status,
    403,
    'Unverified provider must not be allowed to submit proposals'
  );

  // 3b. Verified provider (prov2) who has NOT unlocked leads/job_monetized_1 cannot submit a free proposal
  const nonUnlockingProposalAttempt = await commitWrite({
    token: provider2Token,
    docPath: 'jobPosts/job_monetized_1/proposals/prov2',
    data: {
      ...baseProposalData,
      jobId: 'job_monetized_1',
      providerId: 'prov2',
      providerName: 'Maâlem Youssef',
      providerPhone: '+212661112233',
      providerCategory: 'Électricité',
      providerCity: 'Rabat',
      providerVerified: true,
    },
    requestTimeFields: ['createdAt', 'updatedAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    nonUnlockingProposalAttempt.status,
    403,
    'Verified provider who did not unlock the monetized lead must be denied free proposal submission'
  );

  // 3c. Verified provider (prov1) who HAS unlocked leads/job_monetized_1 CAN submit a proposal
  const unlockedProposalAttempt = await commitWrite({
    token: providerToken,
    docPath: 'jobPosts/job_monetized_1/proposals/prov1',
    data: {
      ...baseProposalData,
      jobId: 'job_monetized_1',
      providerId: 'prov1',
      providerName: 'Maâlem Karim Pro',
      providerVerified: true,
    },
    requestTimeFields: ['createdAt', 'updatedAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    unlockedProposalAttempt.status,
    200,
    `Verified provider who unlocked the monetized lead must be able to submit proposal: ${unlockedProposalAttempt.body}`
  );

  // 4. system_config/topup_instructions: anonymous & regular clients denied; registered provider & admin allowed; schema enforced
  const seedTopupConfig = await commitWrite({
    token: 'owner',
    docPath: 'system_config/topup_instructions',
    data: {
      bankName: 'CIH Bank',
      rib: '230 780 0001234567890123 45',
      supportWhatsAppPhone: '+212661234567',
      platformFeePct: 0,
    },
    rawTimestampFields: { updatedAt: fixedCreatedIso },
  });
  assert.equal(seedTopupConfig.status, 200);

  const anonTopupRead = await getDocument({ docPath: 'system_config/topup_instructions' });
  assert.equal(
    anonTopupRead.status,
    403,
    'Anonymous unauthenticated GET to system_config/topup_instructions must be denied'
  );

  const clientTopupRead = await getDocument({
    token: clientToken,
    docPath: 'system_config/topup_instructions',
  });
  assert.equal(
    clientTopupRead.status,
    403,
    'Regular non-provider client GET to system_config/topup_instructions must be denied'
  );

  const providerTopupRead = await getDocument({
    token: providerToken,
    docPath: 'system_config/topup_instructions',
  });
  assert.equal(
    providerTopupRead.status,
    200,
    `Registered provider GET to system_config/topup_instructions must succeed: ${providerTopupRead.body}`
  );

  const adminTopupRead = await getDocument({
    token: adminToken,
    docPath: 'system_config/topup_instructions',
  });
  assert.equal(
    adminTopupRead.status,
    200,
    `Admin GET to system_config/topup_instructions must succeed: ${adminTopupRead.body}`
  );

  const superAdminInvalidConfigWrite = await commitWrite({
    token: adminToken,
    docPath: 'system_config/topup_instructions',
    data: {
      bankName: 'CIH Bank',
      injectedShadowKey: 'not_allowed',
    },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    superAdminInvalidConfigWrite.status,
    403,
    'system_config write with unexpected schema keys must be denied'
  );

  const superAdminValidConfigWrite = await commitWrite({
    token: adminToken,
    docPath: 'system_config/topup_instructions',
    data: {
      bankName: 'Attijariwafa Bank',
      rib: '007 780 0001234567890123 45',
      supportWhatsAppPhone: '+212661000000',
      platformFeePct: 0,
      updatedByUid: 'admin1',
      updatedByEmail: 'admin1@test.ma',
    },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    superAdminValidConfigWrite.status,
    200,
    `Valid system_config/topup_instructions update by Super Admin must succeed: ${superAdminValidConfigWrite.body}`
  );

  // =========================================================================
  // Business Logic Hardening Live Emulator Suite
  // =========================================================================

  // 5A. Stage 1 default (requireClientPhoneOtp unset/false): Email/Google client lead with
  // clientPhoneVerified: false is readable & atomically unlockable by CIN-verified prov1,
  // and unlocks /leads/{leadId}/private/contact.
  const seedProv1WalletForStage1 = await commitWrite({
    token: 'owner',
    docPath: 'provider_wallets/prov1',
    data: {
      balance: 10,
      artisanRefCode: 'MK-1001A',
      welcomeBonusClaimed: true,
      totalPurchasedMAD: 100,
      proPassExpiresAt: null,
    },
    rawTimestampFields: { updatedAt: fixedCreatedIso },
  });
  assert.equal(seedProv1WalletForStage1.status, 200);

  const stage1LeadData = {
    clientId: 'client1',
    jobRef: 'JOB-STG1',
    title: 'Réparation fuite cuisine urgente',
    trade: 'Plomberie',
    city: 'Casablanca',
    neighborhood: 'Maârif',
    description: 'Fuite sous évier cuisine, besoin intervention rapide.',
    photos: [],
    budgetMad: 450,
    urgency: 'this_week',
    preferredDate: '2026-12-01',
    preferredTimeSlot: '09:00 - 12:00',
    creditCost: 2,
    unlockedCount: 0,
    maxUnlocks: 3,
    unlockedBy: [],
    unreachableFlags: [],
    refundedUids: [],
    status: 'open',
    clientPhoneVerified: false,
  };

  const clientCreateStage1Lead = await commitBatch({
    token: clientToken,
    ops: [
      {
        docPath: 'leads/lead_stage1_email',
        data: stage1LeadData,
        requestTimeFields: ['createdAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'leads/lead_stage1_email/private/contact',
        data: {
          clientId: 'client1',
          clientName: 'Salma Bennani',
          clientPhone: '+212661234567',
          clientWhatsapp: '+212661234567',
        },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: false,
      },
    ],
  });
  assert.equal(
    clientCreateStage1Lead.status,
    200,
    `Stage 1 Email/Google client creating lead with clientPhoneVerified: false must succeed: ${clientCreateStage1Lead.body}`
  );
  const stage1LeadCreatedIso =
    JSON.parse(clientCreateStage1Lead.body).writeResults?.[0]?.transformResults?.[0]?.timestampValue ??
    fixedCreatedIso;

  const prov1ReadStage1Lead = await getDocument({
    token: providerToken,
    docPath: 'leads/lead_stage1_email',
  });
  assert.equal(
    prov1ReadStage1Lead.status,
    200,
    `Stage 1 default must allow registered provider to GET email/Google lead: ${prov1ReadStage1Lead.body}`
  );

  const prov1UnlockStage1Lead = await commitBatch({
    token: providerToken,
    ops: [
      {
        docPath: 'provider_wallets/prov1',
        data: {
          balance: 8,
          artisanRefCode: 'MK-1001A',
          welcomeBonusClaimed: true,
          totalPurchasedMAD: 100,
          proPassExpiresAt: null,
        },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
      {
        docPath: 'wallet_ledger/unlock_lead_stage1_email_prov1',
        data: {
          uid: 'prov1',
          type: 'lead_unlock',
          amount: -2,
          referenceId: 'lead_stage1_email',
          idempotencyKey: 'unlock_lead_stage1_email_prov1',
          note: 'Déblocage contact #JOB-STG1',
        },
        requestTimeFields: ['createdAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'leads/lead_stage1_email',
        data: {
          ...stage1LeadData,
          unlockedCount: 1,
          unlockedBy: ['prov1'],
          unlockedAtByUid: { prov1: fixedCreatedIso },
          status: 'open',
        },
        rawTimestampFields: { createdAt: stage1LeadCreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
    ],
  });
  assert.equal(
    prov1UnlockStage1Lead.status,
    200,
    `Stage 1 default must allow CIN-verified provider to unlock email/Google lead atomically: ${prov1UnlockStage1Lead.body}`
  );

  const prov1ReadUnlockedContact = await getDocument({
    token: providerToken,
    docPath: 'leads/lead_stage1_email/private/contact',
  });
  assert.equal(
    prov1ReadUnlockedContact.status,
    200,
    `Unlocked CIN-verified provider must read private/contact after Stage 1 unlock: ${prov1ReadUnlockedContact.body}`
  );

  // 5B. Stage 2 strict (system_config/feature_flags.requireClientPhoneOtp == true):
  // unverified lead is denied on GET & unlock for providers.
  const enableStrictOtpFlag = await commitWrite({
    token: adminToken,
    docPath: 'system_config/feature_flags',
    data: {
      section: 'feature_flags',
      requireClientPhoneOtp: true,
      enableProPass: false,
      updatedByUid: 'admin1',
      updatedByEmail: 'admin1@test.ma',
    },
    requestTimeFields: ['updatedAt'],
  });
  assert.equal(
    enableStrictOtpFlag.status,
    200,
    `Super Admin enabling requireClientPhoneOtp feature flag must succeed: ${enableStrictOtpFlag.body}`
  );

  const seedStage2UnverifiedLead = await commitWrite({
    token: 'owner',
    docPath: 'leads/lead_stage2_unverified',
    data: { ...stage1LeadData, jobRef: 'JOB-STG2' },
    rawTimestampFields: { createdAt: fixedCreatedIso, updatedAt: fixedCreatedIso },
  });
  assert.equal(seedStage2UnverifiedLead.status, 200);

  const prov1DeniedUnderStrictOtp = await getDocument({
    token: providerToken,
    docPath: 'leads/lead_stage2_unverified',
  });
  assert.equal(
    prov1DeniedUnderStrictOtp.status,
    403,
    'Stage 2 requireClientPhoneOtp: true must deny provider GET on lead with clientPhoneVerified: false'
  );

  // 5C. /rate_limits/{bucketId} is strictly server-only (clients & admins denied via Firestore client SDK)
  const clientRateLimitWrite = await commitWrite({
    token: clientToken,
    docPath: 'rate_limits/rl_test_bucket',
    data: { timestampsMs: [1700000000000] },
  });
  assert.equal(clientRateLimitWrite.status, 403, 'Client write to /rate_limits must be denied');

  const adminRateLimitRead = await getDocument({
    token: adminToken,
    docPath: 'rate_limits/rl_test_bucket',
  });
  assert.equal(adminRateLimitRead.status, 403, 'Client SDK read to /rate_limits must be denied');

  // 5D. Dynamic system_config/pricing allows bounded custom topup pack amounts
  const seedDynamicPricing = await commitWrite({
    token: adminToken,
    docPath: 'system_config/pricing',
    data: {
      section: 'pricing',
      welcomeBonusCredits: 5,
      maxLeadUnlocks: 4,
      updatedByUid: 'admin1',
      updatedByEmail: 'admin1@test.ma',
    },
    requestTimeFields: ['updatedAt'],
  });
  assert.equal(seedDynamicPricing.status, 200);

  const dynamicPackTopup = await commitWrite({
    token: providerToken,
    docPath: 'topup_requests/req_dyn_pack_1',
    data: {
      uid: 'prov1',
      artisanRefCode: 'MK-1001A',
      packId: 'depart',
      amountMAD: 120,
      creditsToGrant: 12,
      method: 'virement',
      receiptUrl: null,
      status: 'pending',
      reviewedAt: null,
      reviewedBy: null,
    },
    requestTimeFields: ['createdAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    dynamicPackTopup.status,
    200,
    `Dynamic system_config/pricing topup pack tuple must succeed: ${dynamicPackTopup.body}`
  );

  // 5E. Atomic scheduleLocks/{lockId} deletion upon booking completion & atomic chat+conversation batch
  const lockId = 'prov1_2026-12-08_0900-1200';
  const seedLockBooking = await commitBatch({
    token: 'owner',
    ops: [
      {
        docPath: 'bookings/bk_lock_cleanup',
        data: {
          ...lifecycleBookingBase,
          bookingRef: 'MK-LOCK1',
          preferredDate: '2026-12-08',
          preferredTimeSlot: '09:00 - 12:00',
          status: 'in_progress',
        },
        rawTimestampFields: { createdAt: fixedCreatedIso, updatedAt: fixedCreatedIso },
      },
      {
        docPath: `scheduleLocks/${lockId}`,
        data: {
          providerId: 'prov1',
          bookingId: 'bk_lock_cleanup',
          clientId: 'client1',
          dateIso: '2026-12-08',
          timeSlot: '09:00 - 12:00',
        },
        rawTimestampFields: { createdAt: fixedCreatedIso },
      },
    ],
  });
  assert.equal(seedLockBooking.status, 200);

  const completeAndFreeLock = await commitBatch({
    token: providerToken,
    ops: [
      {
        docPath: 'bookings/bk_lock_cleanup',
        data: {
          ...lifecycleBookingBase,
          bookingRef: 'MK-LOCK1',
          preferredDate: '2026-12-08',
          preferredTimeSlot: '09:00 - 12:00',
          status: 'completed',
          paymentStatus: 'paid',
        },
        rawTimestampFields: { createdAt: fixedCreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
      {
        type: 'delete',
        docPath: `scheduleLocks/${lockId}`,
        currentDocumentExists: true,
      },
    ],
  });
  assert.equal(
    completeAndFreeLock.status,
    200,
    `Booking completion + scheduleLocks deletion in one atomic batch must succeed: ${completeAndFreeLock.body}`
  );

  // Client-initiated completion must also be allowed to free scheduleLocks/{lockId} atomically
  const clientLockId = 'prov1_2026-12-09_1400-1700';
  const seedClientLockBooking = await commitBatch({
    token: 'owner',
    ops: [
      {
        docPath: 'bookings/bk_lock_cleanup_client',
        data: {
          ...lifecycleBookingBase,
          bookingRef: 'MK-LOCK2',
          preferredDate: '2026-12-09',
          preferredTimeSlot: '14:00 - 17:00',
          status: 'in_progress',
        },
        rawTimestampFields: { createdAt: fixedCreatedIso, updatedAt: fixedCreatedIso },
      },
      {
        docPath: `scheduleLocks/${clientLockId}`,
        data: {
          providerId: 'prov1',
          bookingId: 'bk_lock_cleanup_client',
          clientId: 'client1',
          dateIso: '2026-12-09',
          timeSlot: '14:00 - 17:00',
        },
        rawTimestampFields: { createdAt: fixedCreatedIso },
      },
    ],
  });
  assert.equal(seedClientLockBooking.status, 200);

  const clientCompleteAndFreeLock = await commitBatch({
    token: clientToken,
    ops: [
      {
        docPath: 'bookings/bk_lock_cleanup_client',
        data: {
          ...lifecycleBookingBase,
          bookingRef: 'MK-LOCK2',
          preferredDate: '2026-12-09',
          preferredTimeSlot: '14:00 - 17:00',
          status: 'completed',
          paymentStatus: 'paid',
        },
        rawTimestampFields: { createdAt: fixedCreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
      {
        type: 'delete',
        docPath: `scheduleLocks/${clientLockId}`,
        currentDocumentExists: true,
      },
    ],
  });
  assert.equal(
    clientCompleteAndFreeLock.status,
    200,
    `Client booking completion + scheduleLocks deletion in one atomic batch must succeed: ${clientCompleteAndFreeLock.body}`
  );

  const atomicChatBatch = await commitBatch({
    token: clientToken,
    ops: [
      {
        docPath: 'chats/bk_lock_cleanup/messages/msg_atomic_1',
        data: {
          bookingId: 'bk_lock_cleanup',
          clientId: 'client1',
          providerId: 'prov1',
          senderId: 'client1',
          senderName: 'Salma Bennani',
          senderRole: 'client',
          text: 'Bonjour Maâlem, merci pour votre intervention !',
        },
        requestTimeFields: ['createdAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'conversations/bk_lock_cleanup',
        data: {
          bookingId: 'bk_lock_cleanup',
          clientId: 'client1',
          providerId: 'prov1',
          lastMessageText: 'Bonjour Maâlem, merci pour votre intervention !',
          lastSenderId: 'client1',
        },
        requestTimeFields: ['lastMessageAt', 'clientLastReadAt', 'updatedAt'],
        currentDocumentExists: false,
      },
    ],
  });
  assert.equal(
    atomicChatBatch.status,
    200,
    `Atomic chat message + conversations metadata batch must succeed: ${atomicChatBatch.body}`
  );

  // --- Market Readiness Phases 1-4 Live Emulator Security Rules ---
  // 1. Server-only collections (/phone_otp_challenges, /card_checkouts) denied to clients & admins
  const seedOtpChallenge = await commitWrite({
    token: 'owner',
    docPath: 'phone_otp_challenges/client1',
    data: { uid: 'client1', phoneE164: '+212661234567', attempts: 0 },
    rawTimestampFields: { updatedAt: fixedCreatedIso },
  });
  assert.equal(seedOtpChallenge.status, 200);

  const seedCardCheckout = await commitWrite({
    token: 'owner',
    docPath: 'card_checkouts/psp_test1',
    data: { sessionId: 'psp_test1', uid: 'prov1', status: 'pending' },
    rawTimestampFields: { createdAt: fixedCreatedIso, updatedAt: fixedCreatedIso },
  });
  assert.equal(seedCardCheckout.status, 200);

  for (const deniedRead of [
    { token: clientToken, docPath: 'phone_otp_challenges/client1' },
    { token: adminToken, docPath: 'phone_otp_challenges/client1' },
    { token: clientToken, docPath: 'card_checkouts/psp_test1' },
    { token: adminToken, docPath: 'card_checkouts/psp_test1' },
  ]) {
    const res = await getDocument(deniedRead);
    assert.equal(
      res.status,
      403,
      `Server-only doc ${deniedRead.docPath} read must return 403`
    );
  }

  const clientWriteOtpAttempt = await commitWrite({
    token: clientToken,
    docPath: 'phone_otp_challenges/client1',
    data: { uid: 'client1', phoneE164: '+212661234567', attempts: 0 },
    requestTimeFields: ['updatedAt'],
  });
  assert.equal(clientWriteOtpAttempt.status, 403);

  const adminWriteCheckoutAttempt = await commitWrite({
    token: adminToken,
    docPath: 'card_checkouts/psp_test2',
    data: { sessionId: 'psp_test2', uid: 'prov1', status: 'paid' },
    requestTimeFields: ['createdAt', 'updatedAt'],
  });
  assert.equal(adminWriteCheckoutAttempt.status, 403);

  // 2. phoneVerifiedE164 Custom Claim & clientSegment enforcement on /leads/{leadId}
  const clientOtpToken = makeJwt({
    uid: 'client1',
    phoneVerifiedE164: '+212661234567',
  });

  const baseLeadFields = {
    clientId: 'client1',
    jobRef: 'JOB-OTP1',
    title: 'Fuite robinet urgente',
    trade: 'Plomberie',
    city: 'Casablanca',
    neighborhood: 'Maârif',
    description: 'Fuite importante sous evier cuisine.',
    photos: [],
    budgetMad: 350,
    urgency: 'urgent',
    preferredDate: '2026-12-20',
    preferredTimeSlot: '09:00 - 12:00',
    creditCost: 2,
    unlockedCount: 0,
    maxUnlocks: 3,
    unlockedBy: [],
    status: 'open',
  };

  const baseJobPostFields = {
    jobRef: 'JOB-OTP1',
    clientId: 'client1',
    clientName: 'Salma Bennani',
    clientPhoneMasked: '+212 661 ••• •67',
    title: 'Fuite robinet urgente',
    category: 'Plomberie',
    city: 'Casablanca',
    neighborhood: 'Maârif',
    description: 'Fuite importante sous evier cuisine.',
    budgetMad: 350,
    urgency: 'urgent',
    preferredDate: '2026-12-20',
    preferredTimeSlot: '09:00 - 12:00',
    status: 'open',
    proposalCount: 0,
  };

  const baseContactFields = {
    clientId: 'client1',
    clientName: 'Salma Bennani',
    clientPhone: '+212661234567',
    clientWhatsapp: '+212661234567',
    exactAddress: '22 Rue Jura, Maârif',
  };

  // Unverified token spoofing clientPhoneVerified: true must fail
  const spoofedVerifiedLead = await commitBatch({
    token: clientToken,
    ops: [
      {
        docPath: 'leads/lead_otp_unverified',
        data: { ...baseLeadFields, clientPhoneVerified: true, clientSegment: 'household' },
        requestTimeFields: ['createdAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'leads/lead_otp_unverified/private/contact',
        data: baseContactFields,
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: false,
      },
    ],
  });
  assert.equal(
    spoofedVerifiedLead.status,
    403,
    'Client without phoneVerifiedE164 or phone_number claim must not create clientPhoneVerified: true lead'
  );

  // Invalid clientSegment must fail even with OTP claim
  const invalidSegmentLead = await commitBatch({
    token: clientOtpToken,
    ops: [
      {
        docPath: 'leads/lead_otp_bad_seg',
        data: { ...baseLeadFields, clientPhoneVerified: true, clientSegment: 'invalid_tier' },
        requestTimeFields: ['createdAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'leads/lead_otp_bad_seg/private/contact',
        data: baseContactFields,
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: false,
      },
    ],
  });
  assert.equal(invalidSegmentLead.status, 403);

  // Valid OTP claim + B2B syndic clientSegment succeeds atomically
  const validOtpB2bLead = await commitBatch({
    token: clientOtpToken,
    ops: [
      {
        docPath: 'jobPosts/lead_otp_ok',
        data: { ...baseJobPostFields, clientSegment: 'syndic' },
        requestTimeFields: ['createdAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'leads/lead_otp_ok',
        data: { ...baseLeadFields, clientPhoneVerified: true, clientSegment: 'syndic' },
        requestTimeFields: ['createdAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'leads/lead_otp_ok/private/contact',
        data: baseContactFields,
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: false,
      },
    ],
  });
  assert.equal(
    validOtpB2bLead.status,
    200,
    `OTP-verified client creating B2B lead + jobPost + contact must succeed: ${validOtpB2bLead.body}`
  );

  // 3. lead_unlocked notification rule allows registered provider for matching jobId
  const providerUnlockNotif = await commitWrite({
    token: providerToken,
    docPath: 'notifications/unlock_lead_otp_ok_prov1',
    data: {
      userId: 'client1',
      actorId: 'prov1',
      type: 'lead_unlocked',
      titleFr: 'Maâlem Karim est intéressé',
      titleAr: 'المعلم كريم مهتم',
      bodyFr: 'Un artisan CIN a débloqué votre demande.',
      bodyAr: 'قام معلم موثق بفتح طلبك.',
      linkPath: '/dashboard/client?tab=jobs',
      jobId: 'lead_otp_ok',
      isRead: false,
    },
    requestTimeFields: ['createdAt'],
    currentDocumentExists: false,
  });
  assert.equal(
    providerUnlockNotif.status,
    200,
    `Registered provider lead_unlocked notification must succeed: ${providerUnlockNotif.body}`
  );

  const nonProviderNotifAttempt = await commitWrite({
    token: makeJwt({ uid: 'client_random' }),
    docPath: 'notifications/unlock_lead_otp_ok_fake',
    data: {
      userId: 'client1',
      actorId: 'client_random',
      type: 'lead_unlocked',
      titleFr: 'Fake notif',
      titleAr: 'إشعار مزيف',
      bodyFr: 'Tentative non autorisée.',
      bodyAr: 'محاولة غير مصرح بها.',
      linkPath: '/dashboard/client?tab=jobs',
      jobId: 'lead_otp_ok',
      isRead: false,
    },
    requestTimeFields: ['createdAt'],
    currentDocumentExists: false,
  });
  assert.equal(nonProviderNotifAttempt.status, 403);

  // 4. Atomic Post-Lead "WhatsApp Escape" Hire & Review Batch
  const provSettleBase = {
    uid: 'prov_settle_1',
    fullNameFr: 'Maâlem Settle',
    fullNameAr: 'المعلم ستل',
    category: 'Plomberie',
    bioFr: 'Plombier professionnel certifié à Casablanca Maârif.',
    bioAr: 'سباك محترف ومعتمد في الدار البيضاء المعاريف.',
    hourlyRateMAD: 150,
    fixedVisitFeeMAD: 70,
    experienceYears: 8,
    skills: ['Plomberie'],
    portfolioImages: ['/src/assets/images/service_plumbing_repair_1794980477189.jpg'],
    ratingAvg: 4.5,
    reviewCount: 2,
    completedJobs: 2,
    isAvailableNow: true,
    verifiedBadge: true,
    phoneMasked: '+212 661 ••• •99',
    location: { lat: 33.5883, lng: -7.6325, city: 'Casablanca', quartier: 'Maârif' },
  };
  assert.equal(
    (
      await commitWrite({
        token: 'owner',
        docPath: 'providers/prov_settle_1',
        data: provSettleBase,
        rawTimestampFields: { createdAt: fixedCreatedIso, updatedAt: fixedCreatedIso },
      })
    ).status,
    200
  );
  assert.equal(
    (
      await commitWrite({
        token: 'owner',
        docPath: 'jobPosts/lead_settle_1',
        data: { ...baseJobPostFields, jobRef: 'JOB-STL1', title: 'Installation robinet' },
        rawTimestampFields: { createdAt: fixedCreatedIso, updatedAt: fixedCreatedIso },
      })
    ).status,
    200
  );
  assert.equal(
    (
      await commitWrite({
        token: 'owner',
        docPath: 'leads/lead_settle_1',
        data: {
          ...baseLeadFields,
          jobRef: 'JOB-STL1',
          title: 'Installation robinet',
          unlockedCount: 1,
          unlockedBy: ['prov_settle_1'],
          clientPhoneVerified: true,
        },
        rawTimestampFields: { createdAt: fixedCreatedIso, updatedAt: fixedCreatedIso },
      })
    ).status,
    200
  );

  // Spoofed close targeting non-unlocked provider prov1 must be rejected
  const spoofedLeadClose = await commitWrite({
    token: clientToken,
    docPath: 'leads/lead_settle_1',
    data: {
      ...baseLeadFields,
      jobRef: 'JOB-STL1',
      title: 'Installation robinet',
      unlockedCount: 1,
      unlockedBy: ['prov_settle_1'],
      clientPhoneVerified: true,
      status: 'closed',
      hiredProviderId: 'prov1',
      hiredBookingId: 'lead_lead_settle_1',
    },
    rawTimestampFields: { createdAt: fixedCreatedIso },
    requestTimeFields: ['updatedAt'],
    currentDocumentExists: true,
  });
  assert.equal(
    spoofedLeadClose.status,
    403,
    'Client must not be allowed to close lead citing a provider who did not unlock it'
  );

  const settleBatch = await commitBatch({
    token: clientToken,
    ops: [
      {
        docPath: 'leads/lead_settle_1',
        data: {
          ...baseLeadFields,
          jobRef: 'JOB-STL1',
          title: 'Installation robinet',
          unlockedCount: 1,
          unlockedBy: ['prov_settle_1'],
          clientPhoneVerified: true,
          status: 'closed',
          hiredProviderId: 'prov_settle_1',
          hiredBookingId: 'lead_lead_settle_1',
        },
        rawTimestampFields: { createdAt: fixedCreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
      {
        docPath: 'jobPosts/lead_settle_1',
        data: {
          ...baseJobPostFields,
          jobRef: 'JOB-STL1',
          title: 'Installation robinet',
          status: 'assigned',
          assignedProviderId: 'prov_settle_1',
          assignedProviderName: 'Maâlem Settle',
          assignedBookingId: 'lead_lead_settle_1',
        },
        rawTimestampFields: { createdAt: fixedCreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
      {
        docPath: 'bookings/lead_lead_settle_1',
        data: {
          bookingRef: 'JOB-STL1',
          leadId: 'lead_settle_1',
          clientId: 'client1',
          clientName: 'Salma Bennani',
          clientPhone: '+212661234567',
          providerId: 'prov_settle_1',
          providerName: 'Maâlem Settle',
          providerPhone: '',
          category: 'Plomberie',
          serviceType: 'Installation robinet',
          city: 'Casablanca',
          neighborhood: 'Maârif',
          addressPin: '22 Rue Jura, Maârif',
          description: 'Remplacement complet robinet cuisine.',
          preferredDate: '2026-12-20',
          preferredTimeSlot: '09:00 - 12:00',
          paymentMethod: 'cash_on_completion',
          paymentStatus: 'paid',
          estimatedMad: 350,
          status: 'reviewed',
          reviewRating: 5,
          reviewComment: 'Excellent service.',
        },
        requestTimeFields: ['createdAt', 'updatedAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'reviews/lead_lead_settle_1',
        data: {
          bookingId: 'lead_lead_settle_1',
          providerId: 'prov_settle_1',
          clientId: 'client1',
          authorName: 'Salma Bennani',
          quartier: 'Maârif',
          rating: 5,
          comment: 'Excellent service.',
        },
        requestTimeFields: ['createdAt'],
        currentDocumentExists: false,
      },
      {
        docPath: 'providers/prov_settle_1',
        data: {
          ...provSettleBase,
          ratingAvg: 4.7,
          reviewCount: 3,
          completedJobs: 3,
          lastCompletedBookingId: 'lead_lead_settle_1',
          lastReviewBookingId: 'lead_lead_settle_1',
        },
        rawTimestampFields: { createdAt: fixedCreatedIso },
        requestTimeFields: ['updatedAt'],
        currentDocumentExists: true,
      },
      {
        docPath: 'notifications/review_lead_lead_settle_1',
        data: {
          userId: 'prov_settle_1',
          actorId: 'client1',
          bookingId: 'lead_lead_settle_1',
          type: 'review_received',
          titleFr: 'Nouvel avis 5/5 reçu',
          titleAr: 'تقييم جديد 5/5',
          bodyFr: 'Salma Bennani a confirmé la mission.',
          bodyAr: 'أكدت سلمى إنجاز الخدمة.',
          linkPath: '/dashboard/provider?tab=overview',
          isRead: false,
        },
        requestTimeFields: ['createdAt'],
        currentDocumentExists: false,
      },
    ],
  });
  assert.equal(
    settleBatch.status,
    200,
    `Atomic post-lead hire & review settlement batch must succeed: ${settleBatch.body}`
  );
});

test('Lead Credit Monetization Rules, Storage Receipts & Composite Indexes: provider_wallets, wallet_ledger, topup_requests, leads, private/contact', () => {
  assert.ok(rulesContent.includes('function isValidProviderWallet(data)'));
  assert.ok(rulesContent.includes('match /provider_wallets/{uid}'));
  assert.ok(rulesContent.includes('function isValidWalletLedgerEntry(data)'));
  assert.ok(rulesContent.includes('match /wallet_ledger/{txId}'));
  assert.ok(rulesContent.includes('allow update, delete: if false;'));
  assert.ok(rulesContent.includes('function isValidTopupPackTuple(packId, amountMAD, creditsToGrant)'));
  assert.ok(rulesContent.includes('match /topup_requests/{reqId}'));
  assert.ok(rulesContent.includes('function isValidLead(data)'));
  assert.ok(rulesContent.includes('match /leads/{leadId}'));
  assert.ok(rulesContent.includes('match /private/contact'));
  assert.ok(rulesContent.includes("incoming().unlockedCount < existing().maxUnlocks ? incoming().status == 'open' : incoming().status == 'closed_to_quotes'"));
  assert.ok(rulesContent.includes("existsAfter(/databases/$(database)/documents/wallet_ledger/$('unlock_' + leadId + '_' + request.auth.uid))"));
  assert.ok(rulesContent.includes('match /rate_limits/{bucketId}'));

  // Private top-up receipt storage rule
  assert.ok(storageRulesContent.includes('match /topupReceipts/{uid}/{fileName}'));

  const indexesRaw = fs.readFileSync(path.resolve(import.meta.dirname, 'firestore.indexes.json'), 'utf8');
  const parsed = JSON.parse(indexesRaw) as { indexes: Array<{ collectionGroup: string }> };
  const groups = new Set(parsed.indexes.map((i) => i.collectionGroup));
  for (const col of ['wallet_ledger', 'topup_requests', 'leads']) {
    assert.ok(groups.has(col), `Missing composite index for ${col} in firestore.indexes.json`);
  }
});

test('Storage rules review photo lock & Law 09-08 pre-Auth Storage erasure order', () => {
  assert.ok(storageRulesContent.includes('function isBookingClient(bookingId)'));
  assert.ok(
    storageRulesContent.includes(
      'allow create, update: if isOwner(userId) && isBookingClient(bookingId) && isValidImageUpload();'
    ),
    'storage.rules must restrict /reviews/{bookingId}/{userId}/{fileName} uploads to the booking client'
  );
  assert.ok(
    storageRulesContent.includes(
      'allow delete: if (isOwner(userId) && isBookingClient(bookingId)) || isAdmin();'
    ),
    'storage.rules must allow booking client or admin to delete review photos'
  );

  const authHookSrc = fs.readFileSync(
    path.resolve(import.meta.dirname, 'src/hooks/useMarketplaceAuth.ts'),
    'utf8'
  );
  const storageEraseIdx = authHookSrc.indexOf('collectAccountStorageUrlsToDelete');
  const deleteObjectIdx = authHookSrc.indexOf('deleteObject(storageRef(storageInstance, url))');
  const serverDeleteIdx = authHookSrc.indexOf("fetch('/api/account/delete'");
  const authDeleteIdx = authHookSrc.indexOf('deleteCurrentAuthUser(');

  assert.ok(storageEraseIdx > 0, 'useMarketplaceAuth.ts must collect Storage URLs via collectAccountStorageUrlsToDelete');
  assert.ok(deleteObjectIdx > 0, 'useMarketplaceAuth.ts must delete collected Storage objects');
  assert.ok(serverDeleteIdx > deleteObjectIdx, 'Storage erasure must run strictly BEFORE /api/account/delete');
  assert.ok(authDeleteIdx > deleteObjectIdx, 'Storage erasure must run strictly BEFORE deleteCurrentAuthUser');
});
