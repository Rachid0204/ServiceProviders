import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import type { User } from 'firebase/auth';
import { TRANSLATIONS } from '../i18n/translations';
import {
  buildStructuredQuery,
  buildStructuredAggregationQuery,
  type FirestoreRestClient,
} from '../server/firestoreRestClient';
import { fetchServerOverviewMetrics } from '../server/adminEngine';

// Mock storageUpload to spy on uploadMarketplacePhoto while keeping real validateImageFile + revokePreviewObjectUrl
const mockUploadMarketplacePhoto = vi.fn();
vi.mock('../utils/storageUpload', async () => {
  const actual = await vi.importActual<typeof import('../utils/storageUpload')>(
    '../utils/storageUpload'
  );
  return {
    ...actual,
    uploadMarketplacePhoto: (...args: unknown[]) => mockUploadMarketplacePhoto(...args),
  };
});

// Mock firebase/firestore for hook-level Phase 3 tests
const mockGetDoc = vi.fn();
const mockGetDocs = vi.fn();
const mockSetDoc = vi.fn();
const mockOnSnapshot = vi.fn();

vi.mock('firebase/firestore', async () => {
  const actual = await vi.importActual<typeof import('firebase/firestore')>('firebase/firestore');
  return {
    ...actual,
    doc: (...args: unknown[]) => ({ __path: args.slice(1).join('/') }),
    collection: (...args: unknown[]) => ({ __collection: args.slice(1).join('/') }),
    query: (target: unknown, ...constraints: unknown[]) => ({ target, constraints }),
    where: (field: string, op: string, value: unknown) => ({ type: 'where', field, op, value }),
    orderBy: (field: string, dir = 'asc') => ({ type: 'orderBy', field, dir }),
    limit: (n: number) => ({ type: 'limit', n }),
    serverTimestamp: () => '__SERVER_TS__',
    getDoc: (...args: unknown[]) => mockGetDoc(...args),
    getDocs: (...args: unknown[]) => mockGetDocs(...args),
    setDoc: (...args: unknown[]) => mockSetDoc(...args),
    onSnapshot: (...args: unknown[]) => mockOnSnapshot(...args),
  };
});

import { PostJobModal } from '../components/PostJobModal';
import { useAdminAccess } from '../hooks/useAdminAccess';
import { useProviderWallet } from '../hooks/useProviderWallet';

function createFakeUser(overrides?: Partial<User>): User {
  return {
    uid: 'user-phase3-1',
    email: 'client@example.ma',
    emailVerified: true,
    isAnonymous: false,
    displayName: 'Youssef Benali',
    providerData: [{ providerId: 'password' }],
    getIdTokenResult: vi.fn().mockResolvedValue({ claims: {} }),
    getIdToken: vi.fn().mockResolvedValue('fake-token'),
    ...overrides,
  } as unknown as User;
}

describe('Phase 3 Hardening — Deferred Photo Uploads, Zero Read Churn & Server Aggregations', () => {
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    vi.clearAllMocks();
    let blobSeq = 0;
    URL.createObjectURL = vi.fn(() => `blob:http://localhost:3000/staged-${++blobSeq}`);
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
  });

  it('PostJobModal stages photos locally on Step 2, revokes URLs on removal, and uploads ONLY on final Step 3 submit', async () => {
    mockUploadMarketplacePhoto.mockResolvedValue({
      url: 'https://firebasestorage.googleapis.com/v0/b/test/o/job-photo-1.jpg',
      uploadedToStorage: true,
    });
    const onCreateJobPost = vi.fn().mockResolvedValue('MLK-9001');
    const firebaseUser = createFakeUser();

    render(
      <PostJobModal
        lang="fr"
        t={TRANSLATIONS.fr}
        firebaseUser={firebaseUser}
        userProfile={null}
        onCreateJobPost={onCreateJobPost}
        onClose={vi.fn()}
      />
    );

    // Step 1: fill title & description
    fireEvent.change(screen.getByTestId('post-job-title-input'), {
      target: { value: 'Fuite tuyau cuisine' },
    });
    fireEvent.change(screen.getByTestId('post-job-description-input'), {
      target: { value: 'Fuite persistante sous le siphon de la cuisine depuis ce matin.' },
    });
    fireEvent.click(screen.getByTestId('post-job-next-btn'));

    // Step 2: select 2 valid images
    const file1 = new File(['img-bytes-1'], 'fuite-1.jpg', { type: 'image/jpeg' });
    const file2 = new File(['img-bytes-2'], 'fuite-2.png', { type: 'image/png' });
    const fileInput = screen.getByTestId('post-job-photo-input') as HTMLInputElement;

    fireEvent.change(fileInput, { target: { files: [file1, file2] } });

    // CRITICAL: zero Storage uploads triggered on selection!
    expect(mockUploadMarketplacePhoto).not.toHaveBeenCalled();
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
    expect(screen.getByText('2/3')).toBeInTheDocument();

    const previewImgs = screen.getAllByRole('img');
    expect(previewImgs).toHaveLength(2);
    expect(previewImgs[0].getAttribute('src')).toBe('blob:http://localhost:3000/staged-1');
    expect(previewImgs[1].getAttribute('src')).toBe('blob:http://localhost:3000/staged-2');

    // Remove the first photo -> revokes its blob preview URL without touching Storage
    const removeButtons = screen.getAllByRole('button', { name: TRANSLATIONS.fr.removePhotoBtn });
    fireEvent.click(removeButtons[0]);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost:3000/staged-1');
    expect(screen.getByText('1/3')).toBeInTheDocument();
    expect(mockUploadMarketplacePhoto).not.toHaveBeenCalled();

    // Fill neighborhood and move to Step 3
    fireEvent.change(screen.getByTestId('post-job-neighborhood-input'), {
      target: { value: 'Maarif' },
    });
    fireEvent.click(screen.getByTestId('post-job-next-btn'));

    // Still zero Storage uploads before final submit
    expect(mockUploadMarketplacePhoto).not.toHaveBeenCalled();

    // Step 3: fill phone & submit
    fireEvent.change(screen.getByTestId('post-job-phone-input'), {
      target: { value: '+212661234567' },
    });
    fireEvent.click(screen.getByTestId('post-job-submit-btn'));

    await waitFor(() => {
      expect(mockUploadMarketplacePhoto).toHaveBeenCalledTimes(1);
      expect(onCreateJobPost).toHaveBeenCalledTimes(1);
    });

    expect(mockUploadMarketplacePhoto).toHaveBeenCalledWith(
      expect.objectContaining({
        file: file2,
        scope: 'jobPosts',
        userId: firebaseUser.uid,
        lang: 'fr',
      })
    );
    expect(onCreateJobPost).toHaveBeenCalledWith(
      expect.objectContaining({
        problemPhotoUrl: 'https://firebasestorage.googleapis.com/v0/b/test/o/job-photo-1.jpg',
        problemPhotoUrls: ['https://firebasestorage.googleapis.com/v0/b/test/o/job-photo-1.jpg'],
      })
    );
  });

  it('useAdminAccess checks Custom Claims + /admins/{uid} without ever probing admin_audit_logs', async () => {
    mockGetDoc.mockResolvedValue({ exists: () => false });
    const normalUser = createFakeUser({
      uid: 'regular-user-1',
      getIdTokenResult: vi.fn().mockResolvedValue({ claims: { role: 'client' } }),
    });

    function Probe({ user }: { user: User }) {
      const { hasAdminAccess, isCheckingAdmin } = useAdminAccess(user, true);
      return (
        <div data-testid="admin-probe">
          {isCheckingAdmin ? 'checking' : hasAdminAccess ? 'admin' : 'non-admin'}
        </div>
      );
    }

    const { rerender } = render(<Probe user={normalUser} />);

    await waitFor(() => {
      expect(screen.getByTestId('admin-probe').textContent).toBe('non-admin');
    });

    expect(mockGetDocs).not.toHaveBeenCalled();
    expect(mockGetDoc).toHaveBeenCalledTimes(1);
    expect(mockGetDoc).toHaveBeenCalledWith({ __path: 'admins/regular-user-1' });

    // Custom Claim admin (`admin: true`) resolves immediately without even hitting Firestore
    mockGetDoc.mockClear();
    const claimAdmin = createFakeUser({
      uid: 'claim-admin-1',
      getIdTokenResult: vi.fn().mockResolvedValue({ claims: { admin: true } }),
    });
    rerender(<Probe user={claimAdmin} />);

    await waitFor(() => {
      expect(screen.getByTestId('admin-probe').textContent).toBe('admin');
    });
    expect(mockGetDoc).not.toHaveBeenCalled();
    expect(mockGetDocs).not.toHaveBeenCalled();

    // Custom Claim admin (`adminRole: 'super_admin'`) also resolves immediately without hitting Firestore
    mockGetDoc.mockClear();
    const roleClaimAdmin = createFakeUser({
      uid: 'role-claim-admin-1',
      getIdTokenResult: vi.fn().mockResolvedValue({ claims: { adminRole: 'super_admin' } }),
    });
    rerender(<Probe user={roleClaimAdmin} />);

    await waitFor(() => {
      expect(screen.getByTestId('admin-probe').textContent).toBe('admin');
    });
    expect(mockGetDoc).not.toHaveBeenCalled();

    // /admins/{uid} doc hit also resolves admin without probing admin_audit_logs
    mockGetDoc.mockResolvedValueOnce({ exists: () => true });
    const docAdmin = createFakeUser({
      uid: 'doc-admin-1',
      getIdTokenResult: vi.fn().mockResolvedValue({ claims: {} }),
    });
    rerender(<Probe user={docAdmin} />);

    await waitFor(() => {
      expect(screen.getByTestId('admin-probe').textContent).toBe('admin');
    });
    expect(mockGetDoc).toHaveBeenCalledWith({ __path: 'admins/doc-admin-1' });
    expect(mockGetDocs).not.toHaveBeenCalled();
  });

  it('useAdminAccess does not flash non-admin when transitioning from signed-out to signed-in admin', async () => {
    const states: string[] = [];
    let resolveToken!: (val: { claims: Record<string, unknown> }) => void;
    const pendingTokenPromise = new Promise<{ claims: Record<string, unknown> }>((resolve) => {
      resolveToken = resolve;
    });

    function TransitionProbe({ user }: { user: User | null }) {
      const { hasAdminAccess, isCheckingAdmin } = useAdminAccess(user, true);
      const label = isCheckingAdmin ? 'checking' : hasAdminAccess ? 'admin' : 'non-admin';
      states.push(label);
      return <div data-testid="transition-probe">{label}</div>;
    }

    const { rerender } = render(<TransitionProbe user={null} />);
    expect(screen.getByTestId('transition-probe').textContent).toBe('non-admin');
    states.length = 0;

    const incomingAdmin = createFakeUser({
      uid: 'transition-admin-1',
      getIdTokenResult: vi.fn().mockReturnValue(pendingTokenPromise),
    });
    rerender(<TransitionProbe user={incomingAdmin} />);

    // Must synchronously enter 'checking' before async claim check completes (never flash 'non-admin')
    expect(screen.getByTestId('transition-probe').textContent).toBe('checking');
    expect(states).not.toContain('non-admin');

    resolveToken({ claims: { admin: true } });
    await waitFor(() => {
      expect(screen.getByTestId('transition-probe').textContent).toBe('admin');
    });
  });

  it('useProviderWallet does not call setDoc inside onSnapshot and caches unlocked private contact reads across snapshots', async () => {
    const providerUser = createFakeUser({ uid: 'prov-wallet-1' });
    const snapshotCallbacks: Record<string, (snap: unknown) => void> = {};

    mockGetDoc.mockImplementation(async (ref: { __path?: string }) => {
      if (ref.__path === 'provider_wallets/prov-wallet-1') {
        return { exists: () => true, data: () => ({ balance: 10 }) };
      }
      if (ref.__path === 'leads/lead-1/private/contact') {
        return {
          exists: () => true,
          data: () => ({ clientName: 'Karim', clientPhone: '+212661112233' }),
        };
      }
      return { exists: () => false, data: () => undefined };
    });

    mockOnSnapshot.mockImplementation((target: unknown, onNext: (snap: unknown) => void) => {
      const t = target as { __path?: string; target?: { __collection?: string } };
      const key = t.__path ?? t.target?.__collection ?? 'unknown';
      snapshotCallbacks[key] = onNext;
      return vi.fn();
    });

    function WalletProbe() {
      const { unlockedContactsByLeadId } = useProviderWallet({
        firebaseUser: providerUser,
        authReady: true,
        isVerified: true,
        enabled: true,
      });
      return (
        <div data-testid="unlocked-phone">
          {unlockedContactsByLeadId['lead-1']?.clientPhone ?? 'none'}
        </div>
      );
    }

    render(<WalletProbe />);

    // Wallet snapshot fires with non-existent doc: MUST NOT call setDoc inside onSnapshot
    await act(async () => {
      snapshotCallbacks['provider_wallets/prov-wallet-1']?.({
        exists: () => false,
        data: () => undefined,
      });
    });
    expect(mockSetDoc).not.toHaveBeenCalled();

    // First leads snapshot with unlocked lead-1 -> hydrates private contact once
    const leadSnap = {
      docs: [
        {
          id: 'lead-1',
          data: () => ({
            clientId: 'cli-1',
            title: 'Installation chauffe-eau',
            unlockedBy: ['prov-wallet-1'],
            clientPhoneVerified: true,
            createdAt: '2026-06-15T10:00:00.000Z',
          }),
        },
      ],
    };

    await act(async () => {
      snapshotCallbacks['leads']?.(leadSnap);
    });

    await waitFor(() => {
      expect(screen.getByTestId('unlocked-phone').textContent).toBe('+212661112233');
    });

    // Fire leads snapshot two more times -> cached lead-1 MUST NOT re-trigger getDoc!
    await act(async () => {
      snapshotCallbacks['leads']?.(leadSnap);
      snapshotCallbacks['leads']?.(leadSnap);
    });

    const contactGetCalls = mockGetDoc.mock.calls.filter(
      ([arg]) => (arg as { __path?: string })?.__path === 'leads/lead-1/private/contact'
    );
    expect(contactGetCalls).toHaveLength(1);
  });

  it('Firestore structured query & aggregation builders and fetchServerOverviewMetrics avoid full-collection listDocuments scans', async () => {
    const q = buildStructuredQuery(
      'providers',
      [
        { field: 'category', value: 'Plomberie' },
        { field: 'location.city', value: 'Casablanca' },
        { field: 'cinStatus', value: 'verified' },
      ],
      { limit: 30, orderBy: [{ field: 'createdAt', direction: 'DESCENDING' }] }
    );
    expect(q.from).toEqual([{ collectionId: 'providers' }]);
    expect(q.limit).toBe(30);
    expect((q.where as { compositeFilter?: { op: string; filters: unknown[] } }).compositeFilter?.op).toBe('AND');
    expect((q.where as { compositeFilter?: { filters: unknown[] } }).compositeFilter?.filters).toHaveLength(3);

    const aggQ = buildStructuredAggregationQuery(
      'topup_requests',
      [
        { alias: 'approvedCount', type: 'count' },
        { alias: 'approvedSumMad', type: 'sum', field: 'amountMAD' },
      ],
      [{ field: 'status', value: 'approved' }]
    );
    expect(aggQ.aggregations).toEqual([
      { alias: 'approvedCount', count: {} },
      { alias: 'approvedSumMad', sum: { field: { fieldPath: 'amountMAD' } } },
    ]);

    const listDocumentsSpy = vi.fn(() => {
      throw new Error('listDocuments must NOT be called by fetchServerOverviewMetrics');
    });
    const runAggregationQuerySpy = vi.fn(async (collectionId: string, aggs: Array<{ alias: string }>) => {
      const out: Record<string, number> = {};
      for (const a of aggs) {
        if (a.alias === 'verifiedCount') out[a.alias] = 42;
        else if (a.alias === 'availableCount') out[a.alias] = 17;
        else if (a.alias === 'proPassActiveCount') out[a.alias] = 3;
        else if (a.alias === 'approvedCount') out[a.alias] = 12;
        else if (a.alias === 'approvedSumMad') out[a.alias] = 2400;
        else if (a.alias === 'pendingCount') out[a.alias] = 4;
        else if (a.alias === 'pendingCinCount') out[a.alias] = 6;
        else if (a.alias === 'totalLeads') out[a.alias] = 88;
        else out[a.alias] = collectionId ? 0 : 0;
      }
      return out;
    });
    const runQuerySpy = vi.fn(async () => []);

    const fakeRestClient = {
      listDocuments: listDocumentsSpy,
      runAggregationQuery: runAggregationQuerySpy,
      runQuery: runQuerySpy,
      getDocument: vi.fn(async (docPath: string) => ({
        exists: false,
        path: docPath,
        data: null,
      })),
    } as unknown as FirestoreRestClient;

    const overview = await fetchServerOverviewMetrics(fakeRestClient, 'all');
    expect(listDocumentsSpy).not.toHaveBeenCalled();
    expect(runAggregationQuerySpy).toHaveBeenCalledTimes(7);
    expect(overview.kpis.verifiedProvidersCount).toBe(42);
    expect(overview.kpis.availableNowProvidersCount).toBe(17);
    expect(overview.kpis.proPassActiveCount).toBe(3);
    expect(overview.kpis.approvedTopupsCount).toBe(12);
    expect(overview.kpis.leadsPublished).toBe(88);
    expect(overview.sla.pendingTopupsTotal).toBe(4);
    expect(overview.sla.pendingCinTotal).toBe(6);
  });
});
