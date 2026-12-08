import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { renderHook } from '@testing-library/react';

const capturedQueries: Array<{ col: string; field: string; value: unknown }> = [];
let activeListeners = 0;

vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, col: string) => ({ __col: col }),
  where: (field: string, _op: string, value: unknown) => ({ __where: true, field, value }),
  orderBy: () => ({ __orderBy: true }),
  limit: () => ({ __limit: true }),
  query: (colRef: { __col: string }, ...constraints: Array<{ __where?: boolean; field?: string; value?: unknown }>) => {
    for (const c of constraints) {
      if (c && c.__where && c.field) {
        capturedQueries.push({ col: colRef.__col, field: c.field, value: c.value });
      }
    }
    return { col: colRef.__col, constraints };
  },
  onSnapshot: () => {
    activeListeners += 1;
    return () => {
      activeListeners = Math.max(0, activeListeners - 1);
    };
  },
  doc: (_db: unknown, col: string, id: string) => ({ __doc: `${col}/${id}` }),
  setDoc: vi.fn(),
  addDoc: vi.fn(),
  serverTimestamp: () => 'SERVER_TS',
}));

vi.mock('../firebase.ts', () => ({
  db: {},
}));

import type { User } from 'firebase/auth';
import { useConversations } from '../hooks/useConversations.ts';
import { useDisputes } from '../hooks/useDisputes.ts';
import { ErrorBoundary } from '../components/ErrorBoundary.tsx';

function BoomComponent(): React.ReactElement {
  throw new Error('Synthetic modal crash');
}

const mockClientUser = {
  uid: 'client-uid-1',
  email: 'client@example.com',
  emailVerified: true,
} as unknown as User;
const mockProviderUser = {
  uid: 'provider-uid-1',
  email: 'provider@example.com',
  emailVerified: true,
} as unknown as User;

describe('Phase 4 Performance & Resilience Hardening', () => {
  beforeEach(() => {
    capturedQueries.length = 0;
    activeListeners = 0;
    document.documentElement.setAttribute('lang', 'fr');
    document.documentElement.setAttribute('dir', 'ltr');
  });

  it('pure Client session attaches zero providerId listeners in useConversations', () => {
    renderHook(() => useConversations(mockClientUser, true, true, false));

    const providerQueries = capturedQueries.filter((q) => q.field === 'providerId');
    const clientQueries = capturedQueries.filter((q) => q.field === 'clientId');
    expect(clientQueries).toHaveLength(1);
    expect(providerQueries).toHaveLength(0);
    expect(activeListeners).toBe(1);
  });

  it('Provider session attaches both clientId and providerId listeners in useConversations', () => {
    renderHook(() => useConversations(mockProviderUser, true, true, true));

    const providerQueries = capturedQueries.filter((q) => q.field === 'providerId');
    const clientQueries = capturedQueries.filter((q) => q.field === 'clientId');
    expect(clientQueries).toHaveLength(1);
    expect(providerQueries).toHaveLength(1);
    expect(activeListeners).toBe(2);
  });

  it('useDisputes attaches zero listeners when lazy-disabled and zero providerId listeners for pure Clients', () => {
    renderHook(() => useDisputes(mockClientUser, true, true, 'fr', false, false));
    expect(capturedQueries).toHaveLength(0);
    expect(activeListeners).toBe(0);

    renderHook(() => useDisputes(mockClientUser, true, true, 'fr', false, true));
    expect(capturedQueries.filter((q) => q.field === 'clientId')).toHaveLength(1);
    expect(capturedQueries.filter((q) => q.field === 'providerId')).toHaveLength(0);
    expect(activeListeners).toBe(1);
  });

  it('ErrorBoundary renders Retour à l’accueil (FR) and Arabic Home label on Home link', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { unmount } = render(
      <ErrorBoundary variant="section">
        <BoomComponent />
      </ErrorBoundary>
    );

    const homeLinkFr = screen.getByRole('link');
    expect(homeLinkFr.getAttribute('href')).toBe('/');
    expect(homeLinkFr.textContent).toContain('Retour');
    expect(homeLinkFr.textContent).not.toContain('Explorer les Maâlems');
    unmount();

    document.documentElement.setAttribute('lang', 'ar');
    document.documentElement.setAttribute('dir', 'rtl');
    render(
      <ErrorBoundary variant="section">
        <BoomComponent />
      </ErrorBoundary>
    );
    const homeLinkAr = screen.getByRole('link');
    expect(homeLinkAr.textContent).toContain('العودة');

    spy.mockRestore();
  });
});
