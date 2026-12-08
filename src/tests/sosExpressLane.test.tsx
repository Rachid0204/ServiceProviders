import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { User } from 'firebase/auth';
import { PostJobModal } from '../components/PostJobModal.tsx';
import { ProviderCard } from '../components/ProviderCard.tsx';
import { ProviderLeadsTab } from '../components/dashboards/ProviderLeadsTab.tsx';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type { JobPostRecord, UserProfileRecord, VettedProvider } from '../utils/marketplace.ts';

const mockUser = {
  uid: 'client-sos-1',
  displayName: 'Nadia Alaoui',
  email: 'nadia@example.com',
  emailVerified: true,
} as unknown as User;

const mockProfile: UserProfileRecord = {
  uid: 'client-sos-1',
  fullName: 'Nadia Alaoui',
  phone: '+212661234567',
  city: 'Casablanca',
  neighborhood: 'Maârif',
  role: 'client',
  languagePref: 'fr',
  verifiedBadge: false,
};

const makeProvider = (overrides: Partial<VettedProvider> & { id: string }): VettedProvider =>
  ({
    uid: overrides.id,
    fullNameFr: 'Maâlem Karim',
    fullNameAr: 'المعلم كريم',
    category: 'Plomberie',
    bioFr: 'Plombier certifié.',
    bioAr: 'سباك معتمد.',
    hourlyRateMAD: 150,
    fixedVisitFeeMAD: 60,
    experienceYears: 7,
    completedJobs: 32,
    responseMinutes: 15,
    skills: ['Plomberie'],
    skillsAr: ['السباكة'],
    portfolioImages: ['https://example.com/p.jpg'],
    ratingAvg: 4.9,
    reviewCount: 18,
    isAvailableNow: true,
    verifiedBadge: true,
    cinVerified: true,
    cinNumberMasked: 'BK ••••42',
    diplomaFr: 'OFPPT',
    diplomaAr: 'دبلوم',
    whatsappAlertsOptIn: true,
    phone: '+212661998877',
    location: {
      city: 'Casablanca',
      quartier: 'Maârif',
      lat: 33.5883,
      lng: -7.6325,
    },
    reviews: [],
    ...overrides,
  }) as VettedProvider;

const makeJob = (overrides: Partial<JobPostRecord> & { id: string }): JobPostRecord =>
  ({
    jobRef: 'MLK-2041',
    clientId: 'client-other',
    clientName: 'Yasmine Idrissi',
    clientPhone: '+212662001122',
    title: 'Fuite urgente chauffe-eau',
    category: 'Plomberie',
    city: 'Casablanca',
    neighborhood: 'Maârif',
    description: 'Le chauffe-eau fuit abondamment depuis ce matin.',
    budgetMad: 350,
    urgency: 'urgent',
    preferredDate: '2026-12-04',
    preferredTimeSlot: '09:00 - 12:00',
    status: 'open',
    proposalCount: 0,
    createdAtIso: '2026-12-04T08:00:00.000Z',
    ...overrides,
  }) as JobPostRecord;

describe('SOS Dépannage Express Lane — PostJobModal urgency pairing', () => {
  const sampleProviders: VettedProvider[] = [
    makeProvider({
      id: 'prov-casa-online',
      fullNameFr: 'Maâlem Rachid SOS',
      fullNameAr: 'المعلم رشيد السريع',
      isAvailableNow: true,
      responseMinutes: 15,
      location: { city: 'Casablanca', quartier: 'Maârif', lat: 33.58, lng: -7.63 },
    }),
    makeProvider({
      id: 'prov-casa-offline',
      fullNameFr: 'Maâlem Hors-Ligne',
      isAvailableNow: false,
      responseMinutes: 10,
      location: { city: 'Casablanca', quartier: 'Maârif', lat: 33.58, lng: -7.63 },
    }),
    makeProvider({
      id: 'prov-rabat-online',
      fullNameFr: 'Maâlem Rabat Online',
      isAvailableNow: true,
      responseMinutes: 20,
      location: { city: 'Rabat', quartier: 'Agdal', lat: 34.0, lng: -6.85 },
    }),
  ];

  it('shows live Disponible maintenant artisans in Step 2 for Urgent 24h, hides on flexible, updates on city switch, and triggers 1-tap booking', () => {
    const onDirectBook = vi.fn();

    render(
      <PostJobModal
        lang="fr"
        t={TRANSLATIONS.fr}
        firebaseUser={mockUser}
        userProfile={mockProfile}
        providers={sampleProviders}
        onBookSosProviderDirectly={onDirectBook}
        onCreateJobPost={vi.fn(async () => 'MLK-9999')}
        onClose={vi.fn()}
      />
    );

    // Fill Step 1 and advance to Step 2
    fireEvent.change(screen.getByTestId('post-job-title-input'), {
      target: { value: 'Fuite urgente sous évier' },
    });
    fireEvent.change(screen.getByTestId('post-job-description-input'), {
      target: { value: 'Besoin d’un plombier rapidement pour réparer une fuite d’eau.' },
    });
    fireEvent.click(screen.getByTestId('post-job-next-btn'));

    // Step 2: Urgent 24h is active by default and displays only the online Casablanca plumber
    // Below credible count threshold (< 10), shows qualitative label without leaking "1 Maâlem"
    expect(screen.getByTestId('post-job-sos-express-panel')).toBeTruthy();
    const onlineCountText = screen.getByTestId('post-job-sos-online-count').textContent ?? '';
    expect(onlineCountText).toContain('Maâlems « Disponible maintenant » prêts');
    expect(onlineCountText).not.toContain('1 Maâlem');
    expect(screen.getByTestId('post-job-sos-provider-prov-casa-online')).toBeTruthy();
    expect(screen.queryByTestId('post-job-sos-provider-prov-casa-offline')).toBeNull();

    // Direct booking CTA passes the live artisan cleanly
    fireEvent.click(screen.getByTestId('post-job-sos-direct-book-prov-casa-online'));
    expect(onDirectBook).toHaveBeenCalledTimes(1);
    expect(onDirectBook.mock.calls[0][0].id).toBe('prov-casa-online');

    // Switching city to Fes (0 online pros) renders honest empty notice
    fireEvent.change(screen.getByLabelText(/Ville/i), { target: { value: 'Fes' } });
    expect(screen.getByTestId('post-job-sos-empty-notice')).toBeTruthy();

    // Switching back to Casablanca and toggling to Flexible hides SOS panel
    fireEvent.change(screen.getByLabelText(/Ville/i), { target: { value: 'Casablanca' } });
    expect(screen.getByTestId('post-job-sos-provider-prov-casa-online')).toBeTruthy();

    fireEvent.click(screen.getByTestId('post-job-urgency-flexible'));
    expect(screen.queryByTestId('post-job-sos-express-panel')).toBeNull();

    // Switch back to Urgent 24h and advance to Step 3 to verify qualitative SOS summary line
    fireEvent.click(screen.getByTestId('post-job-urgency-urgent'));
    fireEvent.click(screen.getByTestId('post-job-next-btn'));
    const summaryText = screen.getByTestId('post-job-summary-sos-lane').textContent ?? '';
    expect(summaryText).toContain('Voie Express SOS active');
    expect(summaryText).not.toContain('1 Maâlem');
  });

  it('displays exact online provider count once supply reaches 10+ Maâlems', () => {
    const tenOnlineProviders: VettedProvider[] = Array.from({ length: 10 }, (_, idx) =>
      makeProvider({
        id: `prov-casa-${idx + 1}`,
        fullNameFr: `Maâlem Casa ${idx + 1}`,
        isAvailableNow: true,
        location: { city: 'Casablanca', quartier: 'Maârif', lat: 33.58, lng: -7.63 },
      })
    );

    render(
      <PostJobModal
        lang="fr"
        t={TRANSLATIONS.fr}
        firebaseUser={mockUser}
        userProfile={mockProfile}
        providers={tenOnlineProviders}
        onCreateJobPost={vi.fn(async () => 'MLK-9999')}
        onClose={vi.fn()}
      />
    );

    fireEvent.change(screen.getByTestId('post-job-title-input'), {
      target: { value: 'Fuite urgente sous évier' },
    });
    fireEvent.change(screen.getByTestId('post-job-description-input'), {
      target: { value: 'Besoin d’un plombier rapidement pour réparer une fuite d’eau.' },
    });
    fireEvent.click(screen.getByTestId('post-job-next-btn'));

    expect(screen.getByTestId('post-job-sos-online-count').textContent).toContain(
      '10 Maâlems « Disponible maintenant »'
    );
  });

  it('renders the SOS Express Lane panel cleanly in Arabic RTL', () => {
    render(
      <PostJobModal
        lang="ar"
        t={TRANSLATIONS.ar}
        firebaseUser={mockUser}
        userProfile={mockProfile}
        providers={sampleProviders}
        onCreateJobPost={vi.fn(async () => 'MLK-9999')}
        onClose={vi.fn()}
      />
    );

    fireEvent.change(screen.getByTestId('post-job-title-input'), {
      target: { value: 'تسرب ماء عاجل بالمطبخ' },
    });
    fireEvent.change(screen.getByTestId('post-job-description-input'), {
      target: { value: 'أحتاج سباكاً بشكل مستعجل لإصلاح تسرب ماء تحت المغسلة اليوم.' },
    });
    fireEvent.click(screen.getByTestId('post-job-next-btn'));

    const panel = screen.getByTestId('post-job-sos-express-panel');
    expect(panel.textContent).toContain('المسار السريع للتدخل الاستعجالي');
    expect(panel.textContent).toContain('المعلم رشيد السريع');
  });
});

describe('SOS Dépannage Express Lane — ProviderLeadsTab live toggle integration', () => {
  const jobs: JobPostRecord[] = [
    makeJob({
      id: 'job-planned',
      title: 'Installation robinet jardin',
      urgency: 'flexible',
      city: 'Casablanca',
      category: 'Plomberie',
    }),
    makeJob({
      id: 'job-urgent',
      title: 'Fuite urgente tuyau principal',
      urgency: 'urgent',
      city: 'Casablanca',
      category: 'Plomberie',
    }),
  ];

  it('pins Urgent 24h leads at top and displays active SOS bar when Disponible maintenant is ON', () => {
    const onlineProvider = makeProvider({
      id: 'prov-me-1',
      isAvailableNow: true,
      category: 'Plomberie',
      location: { city: 'Casablanca', quartier: 'Maârif', lat: 33.58, lng: -7.63 },
    });

    const { container } = render(
      <ProviderLeadsTab
        lang="fr"
        t={TRANSLATIONS.fr}
        currentUid="prov-me-1"
        ownProvider={onlineProvider}
        openJobPosts={jobs}
        myProposalsByJobId={{}}
        onSubmitJobProposal={vi.fn(async () => undefined)}
        onWithdrawJobProposal={vi.fn(async () => undefined)}
      />
    );

    const sosBar = screen.getByTestId('provider-sos-express-bar');
    expect(sosBar.textContent).toContain('Voie Express SOS Dépannage active');
    expect(screen.getByTestId('provider-sos-urgent-count').textContent).toContain('1');
    expect(screen.getByTestId('lead-sos-express-job-urgent')).toBeTruthy();
    expect(screen.queryByTestId('lead-sos-express-job-planned')).toBeNull();

    // Verify urgent lead card is pinned ahead of planned lead card in DOM order
    const cards = Array.from(container.querySelectorAll('[data-testid^="lead-card-"]'));
    expect(cards.map((el) => el.getAttribute('data-testid'))).toEqual([
      'lead-card-job-urgent',
      'lead-card-job-planned',
    ]);

    // Clicking "Voir les urgences (1)" filters to only urgent leads
    fireEvent.click(screen.getByTestId('provider-sos-filter-urgent-btn'));
    expect(screen.getByTestId('lead-card-job-urgent')).toBeTruthy();
    expect(screen.queryByTestId('lead-card-job-planned')).toBeNull();
  });

  it('shows paused SOS bar with 1-tap Activate Disponible maintenant CTA when offline', () => {
    const offlineProvider = makeProvider({
      id: 'prov-me-2',
      isAvailableNow: false,
      category: 'Plomberie',
      location: { city: 'Casablanca', quartier: 'Maârif', lat: 33.58, lng: -7.63 },
    });
    const onToggle = vi.fn();

    render(
      <ProviderLeadsTab
        lang="fr"
        t={TRANSLATIONS.fr}
        currentUid="prov-me-2"
        ownProvider={offlineProvider}
        openJobPosts={jobs}
        myProposalsByJobId={{}}
        onToggleProviderAvailability={onToggle}
        onSubmitJobProposal={vi.fn(async () => undefined)}
        onWithdrawJobProposal={vi.fn(async () => undefined)}
      />
    );

    const sosBar = screen.getByTestId('provider-sos-express-bar');
    expect(sosBar.textContent).toContain('en pause');
    const activateBtn = screen.getByTestId('provider-sos-activate-btn');
    fireEvent.click(activateBtn);
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledWith(offlineProvider);
  });

  it('omits the Min DH minimum budget filter from the leads filter drawer and keeps low-budget leads visible', () => {
    const provider = makeProvider({
      id: 'prov-me-3',
      isAvailableNow: true,
      category: 'Plomberie',
      location: { city: 'Casablanca', quartier: 'Maârif', lat: 33.58, lng: -7.63 },
    });

    const lowBudgetLead = makeJob({
      id: 'job-low-budget',
      title: 'Robinet qui goutte (budget inconnu)',
      budgetMad: 50,
      city: 'Casablanca',
      category: 'Plomberie',
    });

    render(
      <ProviderLeadsTab
        lang="fr"
        t={TRANSLATIONS.fr}
        currentUid="prov-me-3"
        ownProvider={provider}
        openJobPosts={[lowBudgetLead]}
        myProposalsByJobId={{}}
        onSubmitJobProposal={vi.fn(async () => undefined)}
        onWithdrawJobProposal={vi.fn(async () => undefined)}
      />
    );

    expect(screen.getByTestId('lead-card-job-low-budget')).toBeTruthy();

    // Open advanced filters drawer and confirm no Min DH / Budget minimum input exists
    fireEvent.click(screen.getByTestId('leads-filters-drawer-btn'));
    const drawer = screen.getByTestId('leads-filters-drawer');
    expect(drawer.textContent).not.toMatch(/Budget minimum|Min DH/i);
    expect(drawer.querySelector('input[type="number"]')).toBeNull();
  });
});

describe('ProviderCard honest SLA discipline', () => {
  it('omits response-time SLA when responseMinutes is unmeasured even if isAvailableNow is true', () => {
    const unmeasuredProvider = makeProvider({
      id: 'prov-no-sla',
      isAvailableNow: true,
      responseMinutes: undefined,
    });

    const { container } = render(
      <ProviderCard
        provider={unmeasuredProvider}
        lang="fr"
        t={TRANSLATIONS.fr}
        onViewDetails={vi.fn()}
        onBookProvider={vi.fn()}
      />
    );

    expect(screen.queryByTestId('provider-response-time')).toBeNull();
    expect(container.textContent).not.toContain('25 min');
  });

  it('displays measured response time only when real responseMinutes data exists', () => {
    const measuredProvider = makeProvider({
      id: 'prov-measured',
      isAvailableNow: true,
      responseMinutes: 18,
    });

    render(
      <ProviderCard
        provider={measuredProvider}
        lang="fr"
        t={TRANSLATIONS.fr}
        onViewDetails={vi.fn()}
        onBookProvider={vi.fn()}
      />
    );

    expect(screen.getByTestId('provider-response-time').textContent).toContain('~18 min');
  });
});
