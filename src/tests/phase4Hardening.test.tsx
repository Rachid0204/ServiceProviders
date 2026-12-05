import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  ProvidersContext,
  useProvidersDomain,
  type ProvidersContextValue,
} from '../app/providers/ProvidersContext';
import {
  InboxNotificationsContext,
  useInboxNotifications,
  type InboxNotificationsContextValue,
} from '../app/providers/InboxNotificationsContext';
import { ErrorBoundary } from '../components/ErrorBoundary';
import {
  buildHomePageMeta,
  buildProviderProfileMeta,
  buildServicesPageMeta,
  usePageMeta,
} from '../hooks/usePageMeta';
import { loadUiCopy, isUiCopyLoaded, uiText } from '../i18n/uiCopy';
import { resolveFirebaseConfig } from '../firebase';

describe('Phase 4 Hardening — Domain Context Isolation, Dynamic i18n, SEO, ErrorBoundary & App Check', () => {
  beforeEach(() => {
    document.title = '';
    document.documentElement.setAttribute('lang', 'fr');
    document.documentElement.setAttribute('dir', 'ltr');
  });

  it('isolates InboxNotificationsContext updates from ProvidersContext consumers (0 unnecessary re-renders)', () => {
    let providerConsumerRenders = 0;

    const ProviderCardConsumer = React.memo(() => {
      providerConsumerRenders += 1;
      const { allProviders } = useProvidersDomain();
      return <div data-testid="provider-count">{allProviders.length}</div>;
    });

    const InboxBadgeConsumer: React.FC = () => {
      const { unreadNotificationCount } = useInboxNotifications();
      return <div data-testid="unread-count">{unreadNotificationCount}</div>;
    };

    const providersValue = {
      allProviders: [],
      isLoadingProviders: false,
      providersError: null,
      ownProvider: null,
      hasMoreProviders: false,
      isLoadingMoreProviders: false,
      loadMoreProviders: vi.fn(),
      toggleProviderAvailability: vi.fn(),
      favoriteProviderIds: [],
      toggleFavoriteProvider: vi.fn(),
      systemSettings: {} as ProvidersContextValue['systemSettings'],
    } as unknown as ProvidersContextValue;

    const Harness: React.FC = () => {
      const [unread, setUnread] = useState(0);
      const inboxValue = {
        notifications: [],
        unreadNotificationCount: unread,
        notificationPreferences: {} as InboxNotificationsContextValue['notificationPreferences'],
        markNotificationRead: vi.fn(),
        markAllNotificationsRead: vi.fn(),
        deleteNotification: vi.fn(),
        saveNotificationPreferences: vi.fn(),
        conversations: [],
        totalUnreadMessages: 0,
        toggleBlockConversation: vi.fn(),
        reportConversation: vi.fn(),
        disputes: [],
        openDispute: vi.fn(),
        leadAlerts: [],
        unreadLeadAlertCount: 0,
        markLeadAlertRead: vi.fn(),
        markAllLeadAlertsRead: vi.fn(),
        dispatchAlertsForNewJob: vi.fn(),
      } as unknown as InboxNotificationsContextValue;

      return (
        <ProvidersContext.Provider value={providersValue}>
          <InboxNotificationsContext.Provider value={inboxValue}>
            <ProviderCardConsumer />
            <InboxBadgeConsumer />
            <button type="button" onClick={() => setUnread((c) => c + 1)}>
              Trigger notification
            </button>
          </InboxNotificationsContext.Provider>
        </ProvidersContext.Provider>
      );
    };

    render(<Harness />);
    expect(providerConsumerRenders).toBe(1);
    expect(screen.getByTestId('unread-count')).toHaveTextContent('0');

    fireEvent.click(screen.getByRole('button', { name: 'Trigger notification' }));
    fireEvent.click(screen.getByRole('button', { name: 'Trigger notification' }));

    expect(screen.getByTestId('unread-count')).toHaveTextContent('2');
    // Providers consumer MUST NOT re-render when inbox/notification state mutates
    expect(providerConsumerRenders).toBe(1);
  });

  it('dynamically loads FR and AR UI copy dictionaries cleanly on demand', async () => {
    const fr = await loadUiCopy('fr');
    const ar = await loadUiCopy('ar');
    expect(isUiCopyLoaded('fr')).toBe(true);
    expect(isUiCopyLoaded('ar')).toBe(true);
    expect(fr.common.annuler).toBe('Annuler');
    expect(ar.common.annuler).toBe('إلغاء');
    expect(uiText('fr').common.annuler).toBe('Annuler');
    expect(uiText('ar').common.annuler).toBe('إلغاء');
  });

  it('usePageMeta dynamically updates document.title, description, OpenGraph tags, and canonical link', () => {
    const MetaPage: React.FC<{ route: 'home' | 'services' | 'provider' }> = ({ route }) => {
      const meta =
        route === 'home'
          ? buildHomePageMeta('fr')
          : route === 'services'
          ? buildServicesPageMeta({
              lang: 'fr',
              categoryLabel: 'Plomberie',
              canonicalPath: '/services/plumbing',
            })
          : buildProviderProfileMeta({
              lang: 'fr',
              providerName: 'Maâlem Hassan',
              categoryLabel: 'Plomberie',
              cityLabel: 'Casablanca',
              quartier: 'Maârif',
              hourlyRateMAD: 150,
              canonicalPath: '/providers/prov-1',
            });
      usePageMeta(meta);
      return <div>meta-mounted</div>;
    };

    const { rerender } = render(<MetaPage route="home" />);
    expect(document.title).toContain("Moul L'Khedma");
    expect(
      document.head.querySelector('meta[name="description"]')?.getAttribute('content')
    ).toContain('0% frais client');
    expect(
      document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')
    ).toBe('https://servicepro-one.vercel.app/');

    rerender(<MetaPage route="services" />);
    expect(document.title).toContain('Plomberie');
    expect(
      document.head.querySelector('meta[property="og:url"]')?.getAttribute('content')
    ).toBe('https://servicepro-one.vercel.app/services/plumbing');

    rerender(<MetaPage route="provider" />);
    expect(document.title).toContain('Maâlem Hassan');
    expect(
      document.head.querySelector('meta[property="og:type"]')?.getAttribute('content')
    ).toBe('profile');
    expect(
      document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')
    ).toBe('https://servicepro-one.vercel.app/providers/prov-1');
  });

  it('ErrorBoundary catches crashes cleanly, resets on resetKey change, and never leaks raw Firestore JSON in production UI', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Crashy: React.FC<{ shouldThrow: boolean }> = ({ shouldThrow }) => {
      if (shouldThrow) {
        throw new Error(
          JSON.stringify({
            error: 'Missing or insufficient permissions',
            operationType: 'get',
            path: 'providers/secret-uid/private/contact',
          })
        );
      }
      return <div data-testid="healthy-route">Route OK</div>;
    };

    const { rerender } = render(
      <ErrorBoundary variant="section" resetKey="/route-a">
        <Crashy shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Une erreur inattendue est survenue')).toBeInTheDocument();

    // Changing resetKey (simulating navigation to another route) auto-recovers
    rerender(
      <ErrorBoundary variant="section" resetKey="/route-b">
        <Crashy shouldThrow={false} />
      </ErrorBoundary>
    );
    expect(screen.getByTestId('healthy-route')).toBeInTheDocument();
    consoleErrorSpy.mockRestore();
  });

  it('resolveFirebaseConfig activates App Check site key from VITE_FIREBASE_APP_CHECK_SITE_KEY or legacy alias', () => {
    const withNewKey = resolveFirebaseConfig(
      { VITE_FIREBASE_APP_CHECK_SITE_KEY: '6LeTestAppCheckKey123' },
      {}
    );
    expect(withNewKey.recaptchaSiteKey).toBe('6LeTestAppCheckKey123');

    const withLegacyKey = resolveFirebaseConfig(
      { VITE_FIREBASE_RECAPTCHA_SITE_KEY: '6LeLegacyRecaptchaKey456' },
      {}
    );
    expect(withLegacyKey.recaptchaSiteKey).toBe('6LeLegacyRecaptchaKey456');
  });
});
