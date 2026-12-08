import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TRANSLATIONS } from '../i18n/translations.ts';
import { VETTED_PROVIDERS } from '../data/providers.ts';
import { PostJobModal } from '../components/PostJobModal.tsx';
import { ProviderWhatsAppAlertBar } from '../components/dashboards/ProviderWhatsAppAlertBar.tsx';
import { ProviderLeadsTab } from '../components/dashboards/ProviderLeadsTab.tsx';
import type {
  JobPostRecord,
  UserProfileRecord,
  VettedProvider,
} from '../utils/marketplace.ts';
import type {
  LeadAlertDispatchSummary,
  LeadAlertRecord,
} from '../utils/whatsappLeadAlerts.ts';
import type { User } from 'firebase/auth';

const MOCK_USER = {
  uid: 'client-user-1',
  email: 'client@example.com',
  displayName: 'Salma Bennani',
  emailVerified: true,
} as unknown as User;

const MOCK_CLIENT_PROFILE: UserProfileRecord = {
  uid: 'client-user-1',
  role: 'client',
  fullName: 'Salma Bennani',
  phone: '+212661234567',
  city: 'Casablanca',
  neighborhood: 'Bernoussi',
  languagePref: 'fr',
  verifiedBadge: false,
  updatedAt: '2026-12-01',
};

const MOCK_PROVIDER: VettedProvider = {
  ...VETTED_PROVIDERS[0],
  id: 'prov-bernoussi-1',
  uid: 'prov-bernoussi-1',
  fullNameFr: 'Maâlem Hassan',
  fullNameAr: 'المعلم حسن',
  category: 'Plomberie',
  hourlyRateMAD: 160,
  fixedVisitFeeMAD: 60,
  verifiedBadge: true,
  isAvailableNow: true,
  whatsappAlertsOptIn: true,
  phone: '+212661998877',
  location: {
    city: 'Casablanca',
    quartier: 'Bernoussi',
    lat: 33.61,
    lng: -7.5,
  },
};

const SAMPLE_JOBS: JobPostRecord[] = [
  {
    id: 'job-alert-99',
    jobRef: 'JOB-9901',
    clientId: 'client-other-1',
    clientName: 'Nadia Tazi',
    clientPhone: '+212661000111',
    title: 'Fuite urgente sous lavabo salle de bain',
    category: 'Électricité', // Different trade to verify deep-link bypasses default smart filter
    city: 'Rabat',
    neighborhood: 'Agdal',
    description: 'Besoin intervention rapide avec remplacement du siphon.',
    budgetMad: 320,
    urgency: 'urgent',
    preferredDate: '2026-12-05',
    preferredTimeSlot: '09:00 - 12:00',
    status: 'open',
    proposalCount: 0,
    createdAtIso: '2026-12-02',
  },
];

const SAMPLE_ALERTS: LeadAlertRecord[] = [
  {
    id: 'job-alert-99_prov-bernoussi-1',
    jobId: 'job-alert-99',
    jobRef: 'JOB-9901',
    clientId: 'client-other-1',
    providerId: 'prov-bernoussi-1',
    providerName: 'Maâlem Hassan',
    providerPhoneMasked: '+212 661 ••• 877',
    category: 'Plomberie',
    city: 'Casablanca',
    neighborhood: 'Bernoussi',
    jobTitle: 'Fuite urgente sous lavabo salle de bain',
    budgetMad: 320,
    urgency: 'urgent',
    preferredDate: '2026-12-05',
    preferredTimeSlot: '09:00 - 12:00',
    photoCount: 1,
    matchScope: 'neighborhood',
    channel: 'whatsapp_deeplink',
    deliveryStatus: 'queued',
    quotePath: '/provider/jobs?jobId=job-alert-99&quote=1',
    createdAtIso: '2026-12-02T10:00:00.000Z',
    createdAtMs: Date.now(),
  },
];

describe('WhatsApp Notification & Lead-Alert Loop UI', () => {
  it('shows matched neighborhood Maâlems and 1-tap WhatsApp quote links in PostJobModal confirmation', async () => {
    const dispatchSummary: LeadAlertDispatchSummary = {
      jobId: 'job-created-1',
      jobRef: 'JOB-5544',
      gatewayConfigured: false,
      gatewayProvider: null,
      totalMatched: 1,
      neighborhoodMatches: 1,
      sentCount: 0,
      queuedCount: 1,
      results: [
        {
          providerId: 'prov-bernoussi-1',
          providerName: 'Maâlem Hassan',
          phoneMasked: '+212 661 ••• 877',
          matchScope: 'neighborhood',
          channel: 'whatsapp_deeplink',
          deliveryStatus: 'queued',
          quotePath: '/provider/jobs?jobId=job-created-1&quote=1',
          quoteUrl: 'https://moul-lkhedma.ma/provider/jobs?jobId=job-created-1&quote=1',
          whatsappDeeplink:
            'https://wa.me/212661998877?text=Bonjour%20Ma%C3%A2lem%20Hassan',
          messagePreview: 'Bonjour Maâlem Hassan',
        },
      ],
    };

    const onCreateJobPost = vi.fn().mockResolvedValue('JOB-5544');

    render(
      <PostJobModal
        lang="fr"
        t={TRANSLATIONS.fr}
        firebaseUser={MOCK_USER}
        userProfile={MOCK_CLIENT_PROFILE}
        onCreateJobPost={onCreateJobPost}
        lastLeadAlertDispatch={dispatchSummary}
        onClose={vi.fn()}
      />
    );

    // Step 1: Fill title + description and continue
    fireEvent.change(screen.getByTestId('post-job-title-input'), {
      target: { value: 'Réparation fuite cuisine Bernoussi' },
    });
    fireEvent.change(screen.getByTestId('post-job-description-input'), {
      target: { value: 'Tuyau qui fuit sous le robinet depuis ce matin.' },
    });
    fireEvent.click(screen.getByTestId('post-job-next-btn'));

    // Step 2: Neighborhood is prefilled from profile -> continue
    fireEvent.click(screen.getByTestId('post-job-next-btn'));

    // Step 3: Submit job
    fireEvent.click(screen.getByTestId('post-job-submit-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('post-job-whatsapp-alerts-card')).toBeTruthy();
    });

    expect(screen.getByText(/Alerte WhatsApp déclenchée pour 1 Maâlem/)).toBeTruthy();
    expect(screen.getByText(/1 dans votre quartier/)).toBeTruthy();
    const waLink = screen.getByTestId('post-job-wa-link-prov-bernoussi-1') as HTMLAnchorElement;
    expect(waLink.href).toContain('https://wa.me/212661998877');
  });

  it('lets a Maâlem pause/enable alerts, preview a live test WhatsApp alert, and jump to a recent lead', async () => {
    const onToggle = vi.fn().mockResolvedValue(undefined);
    const onJump = vi.fn();
    const onTest = vi.fn().mockResolvedValue({
      gatewayConfigured: false,
      gatewayProvider: null,
      channel: 'whatsapp_deeplink' as const,
      deliveryStatus: 'queued' as const,
      quoteUrl: 'https://moul-lkhedma.ma/provider/jobs?jobId=job-test-preview&quote=1',
      whatsappDeeplink: 'https://wa.me/212661998877?text=Test',
      messagePreview: 'Bonjour Maâlem Hassan\n👉 https://moul-lkhedma.ma/provider/jobs?jobId=job-test-preview&quote=1',
    });

    render(
      <ProviderWhatsAppAlertBar
        lang="fr"
        t={TRANSLATIONS.fr}
        ownProvider={MOCK_PROVIDER}
        leadAlerts={SAMPLE_ALERTS}
        openJobIds={new Set(['job-alert-99'])}
        onToggleWhatsappAlerts={onToggle}
        onTestWhatsappAlert={onTest}
        onJumpToLead={onJump}
      />
    );

    expect(screen.getByTestId('whatsapp-alert-status-badge').textContent).toContain(
      'Alertes WhatsApp actives'
    );

    // Toggle pause
    fireEvent.click(screen.getByTestId('whatsapp-alert-toggle-btn'));
    await waitFor(() => expect(onToggle).toHaveBeenCalledWith(MOCK_PROVIDER));

    // Trigger test alert preview
    fireEvent.click(screen.getByTestId('whatsapp-alert-test-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('whatsapp-alert-test-preview')).toBeTruthy();
    });
    expect(screen.getByTestId('whatsapp-alert-test-preview').textContent).toContain(
      'quote=1'
    );

    // Jump to recent lead alert
    fireEvent.click(screen.getByTestId('lead-alert-jump-job-alert-99'));
    expect(onJump).toHaveBeenCalledWith('job-alert-99');
  });

  it('pins deep-linked ?jobId=...&quote=1 lead above smart filters, auto-opens quote composer, and marks alert opened', async () => {
    const onMarkOpened = vi.fn();

    render(
      <ProviderLeadsTab
        lang="fr"
        t={TRANSLATIONS.fr}
        currentUid={MOCK_PROVIDER.uid!}
        ownProvider={MOCK_PROVIDER}
        openJobPosts={SAMPLE_JOBS}
        myProposalsByJobId={{}}
        highlightedJobId="job-alert-99"
        autoOpenQuote={true}
        leadAlerts={SAMPLE_ALERTS}
        onMarkLeadAlertOpened={onMarkOpened}
        onSubmitJobProposal={vi.fn()}
        onWithdrawJobProposal={vi.fn()}
      />
    );

    // Deep-linked job is rendered even though provider's default smart filter is Plomberie/Casablanca
    expect(screen.getByTestId('lead-card-job-alert-99')).toBeTruthy();
    expect(screen.getByTestId('whatsapp-deeplink-lead-banner')).toBeTruthy();

    await waitFor(() => {
      expect(onMarkOpened).toHaveBeenCalledWith('job-alert-99');
    });

    // Quote composer should be auto-opened with labor cost input pre-populated
    const laborInput = screen.getByLabelText(/Main-d’œuvre/i) as HTMLInputElement;
    expect(laborInput.value).toBe('320');
  });

  it('renders natural Arabic labels in RTL mode on ProviderWhatsAppAlertBar', () => {
    render(
      <ProviderWhatsAppAlertBar
        lang="ar"
        t={TRANSLATIONS.ar}
        ownProvider={{ ...MOCK_PROVIDER, whatsappAlertsOptIn: false }}
        leadAlerts={[]}
        openJobIds={new Set()}
        onJumpToLead={vi.fn()}
      />
    );

    expect(screen.getByTestId('whatsapp-alert-status-badge').textContent).toContain(
      'تنبيهات واتساب متوقفة مؤقتاً'
    );
  });
});
