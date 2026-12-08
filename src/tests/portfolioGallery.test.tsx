import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { BeforeAfterSlider } from '../components/BeforeAfterSlider.tsx';
import { PortfolioGalleryShowcase } from '../components/PortfolioGalleryShowcase.tsx';
import { ProviderCardPhotosSection } from '../components/dashboards/ProviderCardMediaSkills.tsx';
import { ProviderCard } from '../components/ProviderCard.tsx';
import { ToastProvider } from '../components/ToastProvider.tsx';
import { TRANSLATIONS } from '../i18n/translations.ts';
import type { VettedProvider } from '../utils/marketplace.ts';
import type { PortfolioGalleryItem } from '../utils/portfolioGallery.ts';

const SAMPLE_PROVIDER: VettedProvider = {
  uid: 'maalem-karim-casa',
  id: 'maalem-karim-casa',
  fullNameFr: 'Maâlem Karim Benali',
  fullNameAr: 'المعلم كريم بنعلي',
  category: 'Peinture',
  bioFr: 'Peintre décorateur à Casablanca spécialisé en enduits lisses et Khayal.',
  bioAr: 'معلم صباغة وديكور بالدار البيضاء.',
  hourlyRateMAD: 150,
  fixedVisitFeeMAD: 60,
  experienceYears: 11,
  skills: ['Peinture Khayal', 'Enduit lisse'],
  skillsAr: ['ديكور خيال', 'صقل الجدران'],
  portfolioImages: [
    'https://example.com/after-1.jpg',
    'https://example.com/after-2.jpg',
  ],
  portfolioGallery: [
    {
      id: 'item-ba-1',
      kind: 'before_after',
      imageUrl: 'https://example.com/after-1.jpg',
      beforeImageUrl: 'https://example.com/before-1.jpg',
      caption: 'Rénovation complète salon marocain Khayal',
      quartier: 'Maârif',
    },
    {
      id: 'item-work-2',
      kind: 'work',
      imageUrl: 'https://example.com/work-2.jpg',
      caption: 'Pose carrelage zellige cuisine',
      quartier: 'Gauthier',
    },
  ],
  ratingAvg: 4.9,
  reviewCount: 28,
  isAvailableNow: true,
  verifiedBadge: true,
  cinVerified: true,
  cinNumberMasked: 'BK••••44',
  diplomaFr: 'OFPPT Peinture Bâtiment',
  diplomaAr: 'مكتب التكوين المهني',
  completedJobs: 140,
  responseMinutes: 20,
  phone: '+212661234567',
  location: {
    lat: 33.5883,
    lng: -7.6325,
    city: 'Casablanca',
    quartier: 'Maârif',
    quartierAr: 'المعاريف',
  },
  reviews: [],
};

describe('Before/After Portfolio Gallery ("Mes Réalisations")', () => {
  it('BeforeAfterSlider updates clip-path via range slider and quick buttons in FR & AR', () => {
    const { rerender } = render(
      <BeforeAfterSlider
        beforeUrl="https://example.com/before.jpg"
        afterUrl="https://example.com/after.jpg"
        alt="Carrelage salon"
        lang="fr"
      />
    );

    const range = screen.getByTestId('before-after-range') as HTMLInputElement;
    const overlay = screen.getByTestId('before-after-overlay');
    expect(range.value).toBe('50');
    expect(overlay.style.clipPath).toMatch(/^inset\(0(px)? 50% 0(px)? 0(px)?\)$/);

    fireEvent.change(range, { target: { value: '80' } });
    expect(range.value).toBe('80');
    expect(overlay.style.clipPath).toMatch(/^inset\(0(px)? 20% 0(px)? 0(px)?\)$/);

    fireEvent.click(screen.getByRole('button', { name: 'Après' }));
    expect(range.value).toBe('0');

    fireEvent.click(screen.getByRole('button', { name: 'Avant' }));
    expect(range.value).toBe('100');

    rerender(
      <BeforeAfterSlider
        beforeUrl="https://example.com/before.jpg"
        afterUrl="https://example.com/after.jpg"
        alt="تركيب زليج"
        lang="ar"
      />
    );
    expect(screen.getByRole('button', { name: 'قبل' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'بعد' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'مقارنة' })).toBeInTheDocument();
  });

  it('PortfolioGalleryShowcase renders Before/After cards, opens lightbox, navigates, and closes on Escape', () => {
    render(<PortfolioGalleryShowcase provider={SAMPLE_PROVIDER} lang="fr" />);

    expect(screen.getByTestId('portfolio-gallery-showcase')).toBeInTheDocument();
    expect(screen.getByTestId('portfolio-total-photos-stat')).toHaveTextContent('3 photos');
    expect(screen.getByTestId('portfolio-ba-count-stat')).toHaveTextContent('1 Avant/Après');
    expect(screen.getByTestId('portfolio-before-after-card')).toBeInTheDocument();
    expect(screen.getByTestId('portfolio-work-card')).toBeInTheDocument();
    expect(
      screen.getByText('Rénovation complète salon marocain Khayal')
    ).toBeInTheDocument();

    // Open lightbox from second item
    fireEvent.click(
      screen.getByRole('button', {
        name: /Agrandir la réalisation — Pose carrelage zellige cuisine/i,
      })
    );
    expect(screen.getByTestId('portfolio-lightbox-modal')).toBeInTheDocument();
    expect(screen.getByText(/2 \/ 2/)).toBeInTheDocument();

    // Navigate to first item (Before/After slider inside lightbox)
    fireEvent.click(screen.getByRole('button', { name: 'Réalisation précédente' }));
    expect(screen.getByTestId('portfolio-lightbox-slider')).toBeInTheDocument();

    // Close with Escape
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('portfolio-lightbox-modal')).not.toBeInTheDocument();
  });

  it('ProviderCardPhotosSection enforces 8-photo cap and triggers caption, cover, remove-before, and delete callbacks', () => {
    const items: PortfolioGalleryItem[] = [
      {
        id: 'ba-1',
        kind: 'before_after',
        imageUrl: 'https://example.com/a1.jpg',
        beforeImageUrl: 'https://example.com/b1.jpg',
        caption: 'Chantier 1',
      },
      {
        id: 'ba-2',
        kind: 'before_after',
        imageUrl: 'https://example.com/a2.jpg',
        beforeImageUrl: 'https://example.com/b2.jpg',
      },
      {
        id: 'ba-3',
        kind: 'before_after',
        imageUrl: 'https://example.com/a3.jpg',
        beforeImageUrl: 'https://example.com/b3.jpg',
      },
      {
        id: 'ba-4',
        kind: 'before_after',
        imageUrl: 'https://example.com/a4.jpg',
        beforeImageUrl: 'https://example.com/b4.jpg',
      },
    ];

    const onUploadPhoto = vi.fn(async () => {});
    const onAttachBeforePhoto = vi.fn(async () => {});
    const onRemoveBeforePhoto = vi.fn();
    const onUpdateCaption = vi.fn();
    const onSetCoverItem = vi.fn();
    const onRemoveItem = vi.fn();

    render(
      <ProviderCardPhotosSection
        lang="fr"
        t={TRANSLATIONS.fr}
        galleryItems={items}
        isUploadingPhoto={false}
        uploadingBeforeItemId={null}
        onUploadPhoto={onUploadPhoto}
        onAttachBeforePhoto={onAttachBeforePhoto}
        onRemoveBeforePhoto={onRemoveBeforePhoto}
        onUpdateCaption={onUpdateCaption}
        onSetCoverItem={onSetCoverItem}
        onRemoveItem={onRemoveItem}
      />
    );

    expect(screen.getByTestId('portfolio-studio-counter')).toHaveTextContent('8/8 photos');
    expect(screen.getByTestId('portfolio-multi-upload-input')).toBeDisabled();

    // Update caption on first item
    const captionInputs = screen.getAllByPlaceholderText(/Décrivez le chantier/i);
    fireEvent.change(captionInputs[0], { target: { value: 'Zellige Fès Maârif' } });
    expect(onUpdateCaption).toHaveBeenCalledWith('ba-1', 'Zellige Fès Maârif');

    // Set second item as cover
    const coverBtns = screen.getAllByRole('button', { name: 'Mettre en une' });
    fireEvent.click(coverBtns[0]);
    expect(onSetCoverItem).toHaveBeenCalledWith('ba-2');

    // Remove Avant photo on first item
    const removeBeforeBtns = screen.getAllByRole('button', { name: 'Retirer Avant' });
    fireEvent.click(removeBeforeBtns[0]);
    expect(onRemoveBeforePhoto).toHaveBeenCalledWith('ba-1');

    // Delete first realization
    const deleteBtns = screen.getAllByRole('button', { name: TRANSLATIONS.fr.removePhotoBtn });
    fireEvent.click(deleteBtns[0]);
    expect(onRemoveItem).toHaveBeenCalledWith('ba-1');
  });

  it('ProviderCard displays visual-proof realizations count with Before/After badge line', () => {
    render(
      <ToastProvider>
        <ProviderCard
          provider={SAMPLE_PROVIDER}
          lang="fr"
          t={TRANSLATIONS.fr}
          onViewDetails={() => {}}
          onBookProvider={() => {}}
        />
      </ToastProvider>
    );

    expect(screen.getByTestId('provider-portfolio-proof')).toHaveTextContent(
      '3 photos · 1 Avant/Après'
    );
  });
});
