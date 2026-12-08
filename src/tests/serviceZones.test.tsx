import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TRANSLATIONS } from '../i18n/translations.ts';
import { ToastProvider } from '../components/ToastProvider.tsx';
import { ProviderCard } from '../components/ProviderCard.tsx';
import { ProviderServiceZonesPicker } from '../components/dashboards/ProviderServiceZonesPicker.tsx';
import { ProviderLeadsTab } from '../components/dashboards/ProviderLeadsTab.tsx';
import type { JobPostRecord, VettedProvider } from '../utils/marketplace.ts';

const BERNOUSSI_PLUMBER: VettedProvider = {
  uid: 'maalem-bernoussi',
  id: 'maalem-bernoussi',
  fullNameFr: 'Maâlem Driss Bernoussi',
  fullNameAr: 'المعلم إدريس البرنوصي',
  category: 'Plomberie',
  bioFr: 'Plombier sanitaire basé à Sidi Bernoussi, Casablanca.',
  bioAr: 'معلم سباكة بسيدي البرنوصي الدار البيضاء.',
  hourlyRateMAD: 150,
  fixedVisitFeeMAD: 60,
  experienceYears: 12,
  skills: ['Détection de fuite', 'Chauffe-eau'],
  skillsAr: ['كشف التسربات'],
  portfolioImages: ['/src/assets/images/service_plumbing_repair_1794980477189.jpg'],
  ratingAvg: 4.9,
  reviewCount: 40,
  isAvailableNow: true,
  verifiedBadge: true,
  cinVerified: true,
  cinNumberMasked: 'BK••••84',
  diplomaFr: 'OFPPT Casablanca',
  diplomaAr: 'التكوين المهني',
  completedJobs: 180,
  responseMinutes: 18,
  phone: '+212661428910',
  whatsappAlertsOptIn: true,
  serviceNeighborhoods: ['Bernoussi', 'Aïn Sebaâ', 'Sidi Moumen'],
  serviceRadiusKm: 6,
  location: {
    lat: 33.6119,
    lng: -7.4981,
    city: 'Casablanca',
    quartier: 'Bernoussi',
    quartierAr: 'سيدي البرنوصي',
  },
  reviews: [],
};

const OPEN_JOBS: JobPostRecord[] = [
  {
    id: 'job-ain-sebaa',
    jobRef: 'OFF-101',
    clientId: 'client-1',
    clientName: 'Salma B.',
    clientPhone: '+212661000001',
    title: 'Fuite tuyau cuisine Aïn Sebaâ',
    category: 'Plomberie',
    city: 'Casablanca',
    neighborhood: 'Aïn Sebaâ',
    description: 'Fuite active sous l’évier de la cuisine, intervention rapide demandée.',
    budgetMad: 350,
    urgency: 'urgent',
    preferredDate: '2026-12-10',
    preferredTimeSlot: '09:00 - 12:00',
    status: 'open',
    proposalCount: 0,
    createdAtIso: '2026-12-03T10:00:00.000Z',
  },
  {
    id: 'job-ain-diab',
    jobRef: 'OFF-102',
    clientId: 'client-2',
    clientName: 'Youssef K.',
    clientPhone: '+212661000002',
    title: 'Petit joint robinet Aïn Diab',
    category: 'Plomberie',
    city: 'Casablanca',
    neighborhood: 'Aïn Diab',
    description: 'Remplacement d’un joint de robinet dans la salle de bain à Aïn Diab.',
    budgetMad: 200,
    urgency: 'flexible',
    preferredDate: '2026-12-12',
    preferredTimeSlot: '14:00 - 17:00',
    status: 'open',
    proposalCount: 1,
    createdAtIso: '2026-12-03T09:00:00.000Z',
  },
];

const PickerHarness: React.FC<{ lang?: 'fr' | 'ar'; initialZones?: string[] }> = ({
  lang = 'fr',
  initialZones = ['Bernoussi', 'Aïn Sebaâ', 'Sidi Moumen'],
}) => {
  const [zones, setZones] = useState<string[]>(initialZones);
  const [radiusKm, setRadiusKm] = useState<number>(8);
  return (
    <ProviderServiceZonesPicker
      lang={lang}
      city="Casablanca"
      selectedZones={zones}
      onChangeZones={setZones}
      radiusKm={radiusKm}
      onChangeRadiusKm={setRadiusKm}
    />
  );
};

describe('Neighborhood (Quartier) Service Zones UX', () => {
  it('lets artisans toggle 3-5 neighborhoods, enforces the 5-neighborhood cap, supports custom quartiers & km radius', () => {
    render(<PickerHarness />);

    expect(screen.getByTestId('service-zones-counter')).toHaveTextContent('3/5 quartiers');
    expect(screen.getByTestId('zone-chip-Bernoussi')).toHaveAttribute('aria-pressed', 'true');

    // Add 2 more neighborhoods to hit the 5-quartier maximum
    fireEvent.click(screen.getByTestId('zone-chip-Hay Mohammadi'));
    fireEvent.click(screen.getByTestId('zone-chip-Maârif'));
    expect(screen.getByTestId('service-zones-counter')).toHaveTextContent('5/5 quartiers');

    // 6th unselected neighborhood should be disabled
    expect(screen.getByTestId('zone-chip-Aïn Diab')).toBeDisabled();

    // Remove one neighborhood and add a custom quartier
    fireEvent.click(screen.getByTestId('zone-chip-Maârif'));
    expect(screen.getByTestId('service-zones-counter')).toHaveTextContent('4/5 quartiers');
    fireEvent.change(screen.getByTestId('service-zones-custom-input'), {
      target: { value: 'Derb Sultan' },
    });
    fireEvent.click(screen.getByTestId('service-zones-add-btn'));
    expect(screen.getByTestId('service-zones-counter')).toHaveTextContent('5/5 quartiers');
    expect(screen.getByText('Derb Sultan')).toBeInTheDocument();

    // Change service radius to 5 km
    fireEvent.click(screen.getByTestId('radius-option-5'));
    expect(screen.getByTestId('radius-option-5')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('service-zones-summary')).toHaveTextContent('5 km');
  });

  it('renders natural Moroccan Arabic neighborhood labels & km units when lang="ar"', () => {
    render(<PickerHarness lang="ar" initialZones={['Bernoussi', 'Aïn Sebaâ']} />);
    expect(screen.getByTestId('zone-chip-Bernoussi')).toHaveTextContent('سيدي البرنوصي');
    expect(screen.getByTestId('zone-chip-Aïn Sebaâ')).toHaveTextContent('عين السبع');
    expect(screen.getByTestId('radius-option-8')).toHaveTextContent('8 كلم');
  });

  it('filters out unprofitable cross-town Aïn Diab leads by default when Ma zone chip is active and shows them when toggled off', () => {
    render(
      <ProviderLeadsTab
        lang="fr"
        t={TRANSLATIONS.fr}
        currentUid={BERNOUSSI_PLUMBER.uid}
        ownProvider={BERNOUSSI_PLUMBER}
        openJobPosts={OPEN_JOBS}
        myProposalsByJobId={{}}
        onSubmitJobProposal={vi.fn(async () => {})}
        onWithdrawJobProposal={vi.fn(async () => {})}
      />
    );

    const zoneChip = screen.getByTestId('lead-chip-zone');
    expect(zoneChip).toHaveAttribute('aria-pressed', 'true');

    // Nearby Aïn Sebaâ lead is visible with in-zone badge
    expect(screen.getByTestId('lead-card-job-ain-sebaa')).toBeInTheDocument();
    expect(screen.getByTestId('lead-zone-badge-job-ain-sebaa')).toHaveTextContent('Dans votre zone');

    // Cross-town Aïn Diab lead is hidden while Ma zone is active
    expect(screen.queryByTestId('lead-card-job-ain-diab')).not.toBeInTheDocument();

    // Toggling Ma zone off expands to whole city and reveals Aïn Diab labeled Hors zone
    fireEvent.click(zoneChip);
    expect(zoneChip).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('lead-card-job-ain-diab')).toBeInTheDocument();
    expect(screen.getByTestId('lead-zone-badge-job-ain-diab')).toHaveTextContent('Hors zone');
  });

  it('shows covered service neighborhoods and km radius clearly on ProviderCard', () => {
    render(
      <ToastProvider>
        <ProviderCard
          provider={BERNOUSSI_PLUMBER}
          lang="fr"
          t={TRANSLATIONS.fr}
          onViewDetails={vi.fn()}
          onBookProvider={vi.fn()}
        />
      </ToastProvider>
    );

    const zonesLine = screen.getByTestId('provider-service-zones');
    expect(zonesLine).toHaveTextContent('Bernoussi, Aïn Sebaâ +1 · ≤ 6 km');
  });
});
