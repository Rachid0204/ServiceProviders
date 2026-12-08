import { interpolateCopy, uiText } from '../../i18n/uiCopy.ts';
import React from 'react';
import { Camera, CheckCircle2, Columns2, Plus, Trash2, X } from 'lucide-react';
import {
  CATEGORY_SUGGESTED_SKILLS,
  type LanguageCode,
  type ServiceCategory,
} from '../../utils/marketplace.ts';
import {
  MAX_PORTFOLIO_CAPTION_LENGTH,
  MAX_PORTFOLIO_PHOTOS,
  MIN_RECOMMENDED_PORTFOLIO_PHOTOS,
  countPortfolioPhotos,
  getRemainingPortfolioPhotoSlots,
  type PortfolioGalleryItem,
} from '../../utils/portfolioGallery.ts';
import type { Translations } from '../../i18n/translations.ts';
import { BeforeAfterSlider } from '../BeforeAfterSlider.tsx';

interface ProviderCardPhotosSectionProps {
  lang: LanguageCode;
  t: Translations;
  galleryItems: PortfolioGalleryItem[];
  isUploadingPhoto: boolean;
  uploadingBeforeItemId: string | null;
  onUploadPhoto: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  onAttachBeforePhoto: (
    itemId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => Promise<void>;
  onRemoveBeforePhoto: (itemId: string) => void;
  onUpdateCaption: (itemId: string, caption: string) => void;
  onSetCoverItem: (itemId: string) => void;
  onRemoveItem: (itemId: string) => void;
}

export const ProviderCardPhotosSection: React.FC<ProviderCardPhotosSectionProps> = ({
  lang,
  t,
  galleryItems,
  isUploadingPhoto,
  uploadingBeforeItemId,
  onUploadPhoto,
  onAttachBeforePhoto,
  onRemoveBeforePhoto,
  onUpdateCaption,
  onSetCoverItem,
  onRemoveItem,
}) => {
  const isAr = lang === 'ar';
  const ux = uiText(isAr).ux;
  const totalPhotos = countPortfolioPhotos(galleryItems);
  const remainingSlots = getRemainingPortfolioPhotoSlots(galleryItems);
  const meetsRecommended = totalPhotos >= MIN_RECOMMENDED_PORTFOLIO_PHOTOS;
  const progressPercent = Math.min(100, Math.round((totalPhotos / MAX_PORTFOLIO_PHOTOS) * 100));

  return (
    <div data-testid="provider-portfolio-studio" className="space-y-3.5">
      {/* Header & Multi-File Upload CTA */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5 max-w-md">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900">{ux.portfolioSectionTitle}</h2>
            <span
              data-testid="portfolio-studio-counter"
              className={`px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums ${
                meetsRecommended
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-50 text-amber-800 border border-amber-200'
              }`}
            >
              {interpolateCopy(ux.portfolioPhotoCounter, {
                v0: totalPhotos,
                v1: MAX_PORTFOLIO_PHOTOS,
              })}
            </span>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">{ux.portfolioSectionSubtitle}</p>
        </div>

        <label
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors ${
            isUploadingPhoto || remainingSlots === 0
              ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
              : 'text-white bg-emerald-700 hover:bg-emerald-800 cursor-pointer'
          }`}
        >
          <Camera className="w-4 h-4" />
          <span>{isUploadingPhoto ? uiText(isAr).common.upload : ux.portfolioAddPhotosBtn}</span>
          <input
            type="file"
            accept="image/*"
            multiple
            data-testid="portfolio-multi-upload-input"
            disabled={isUploadingPhoto || remainingSlots === 0}
            onChange={onUploadPhoto}
            className="hidden"
          />
        </label>
      </div>

      {/* 4–8 Photos Visual Proof Progress Bar */}
      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
        <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              meetsRecommended ? 'bg-emerald-600' : 'bg-amber-500'
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <p
          className={`text-[11px] flex items-center gap-1.5 ${
            meetsRecommended ? 'text-emerald-800 font-semibold' : 'text-slate-600'
          }`}
        >
          {meetsRecommended && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />}
          <span>{meetsRecommended ? ux.portfolioRecommendedMet : ux.portfolioRecommendedHint}</span>
        </p>
      </div>

      {/* Empty State or Realizations Editor Grid */}
      {galleryItems.length === 0 ? (
        <div
          data-testid="portfolio-studio-empty"
          className="p-5 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 text-center space-y-1.5"
        >
          <Camera className="w-6 h-6 text-slate-400 mx-auto" />
          <p className="text-xs text-slate-600">{ux.portfolioEmptyStudioHint}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {galleryItems.map((item, idx) => {
            const hasBefore = item.kind === 'before_after' && Boolean(item.beforeImageUrl);
            const isUploadingThisBefore = uploadingBeforeItemId === item.id;
            const canAttachBefore = hasBefore || remainingSlots >= 1;

            return (
              <div
                key={item.id}
                data-testid={`portfolio-studio-item-${item.id}`}
                className={`rounded-xl border-2 bg-white p-2.5 space-y-2.5 ${
                  idx === 0 ? 'border-emerald-600' : 'border-slate-200'
                }`}
              >
                {/* Photo or Interactive Before/After Preview */}
                {hasBefore && item.beforeImageUrl ? (
                  <BeforeAfterSlider
                    beforeUrl={item.beforeImageUrl}
                    afterUrl={item.imageUrl}
                    alt={item.caption || `Réalisation ${idx + 1}`}
                    lang={lang}
                    compact
                    testId={`studio-ba-preview-${item.id}`}
                  />
                ) : (
                  <div className="relative aspect-4/3 rounded-lg overflow-hidden bg-slate-100 border border-slate-200">
                    <img
                      src={item.imageUrl}
                      alt={item.caption || `Photo ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                {/* Action Strip: Cover + Attach/Remove Avant + Delete */}
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {idx === 0 ? (
                      <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-700 text-white rounded-md">
                        {uiText(isAr).provider.couverture}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSetCoverItem(item.id)}
                        className="px-2 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-800 hover:bg-emerald-700 hover:text-white rounded-md transition-colors cursor-pointer"
                      >
                        {uiText(isAr).provider.mettreEnUne}
                      </button>
                    )}

                    <label
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-md transition-colors ${
                        !canAttachBefore || isUploadingThisBefore
                          ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 cursor-pointer'
                      }`}
                    >
                      <Columns2 className="w-3 h-3 shrink-0" />
                      <span>
                        {isUploadingThisBefore
                          ? uiText(isAr).common.upload
                          : hasBefore
                          ? ux.portfolioReplaceBeforeBtn
                          : ux.portfolioAddBeforeBtn}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        data-testid={`portfolio-before-upload-${item.id}`}
                        disabled={!canAttachBefore || isUploadingThisBefore}
                        onChange={(e) => onAttachBeforePhoto(item.id, e)}
                        className="hidden"
                      />
                    </label>

                    {hasBefore && (
                      <button
                        type="button"
                        onClick={() => onRemoveBeforePhoto(item.id)}
                        aria-label={ux.portfolioRemoveBeforeBtn}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 bg-slate-100 hover:bg-rose-50 hover:text-rose-700 rounded-md transition-colors cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                        <span>{ux.portfolioRemoveBeforeBtn}</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemoveItem(item.id)}
                    aria-label={t.removePhotoBtn}
                    className="p-1.5 rounded-md bg-slate-100 text-slate-600 hover:bg-rose-600 hover:text-white transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Editable Job Caption */}
                <input
                  type="text"
                  maxLength={MAX_PORTFOLIO_CAPTION_LENGTH}
                  value={item.caption || ''}
                  onChange={(e) => onUpdateCaption(item.id, e.target.value)}
                  placeholder={ux.portfolioCaptionPlaceholder}
                  aria-label={ux.portfolioCaptionPlaceholder}
                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface ProviderCardSkillsSectionProps {
  lang: LanguageCode;
  cardCategory: ServiceCategory;
  cardSkills: string[];
  setCardSkills: React.Dispatch<React.SetStateAction<string[]>>;
  newSkillInput: string;
  setNewSkillInput: (v: string) => void;
  onAddSkill: (skillText?: string) => void;
}

export const ProviderCardSkillsSection: React.FC<ProviderCardSkillsSectionProps> = ({
  lang,
  cardCategory,
  cardSkills,
  setCardSkills,
  newSkillInput,
  setNewSkillInput,
  onAddSkill,
}) => {
  const isAr = lang === 'ar';
  return (
    <div className="space-y-2">
      <label className="block text-xs font-semibold text-slate-700">
        {uiText(isAr).provider.prestationsCompetencesMax10}
      </label>
      <div className="flex flex-wrap gap-1.5">
        {cardSkills.map((skill) => (
          <span
            key={skill}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium rounded-lg"
          >
            <span>{skill}</span>
            <button
              type="button"
              onClick={() => setCardSkills((prev) => prev.filter((s) => s !== skill))}
              className="text-emerald-700 hover:text-rose-600 cursor-pointer"
              aria-label={interpolateCopy(uiText(isAr).ux.removeSkillAria, { v0: skill })}
            >
              ×
            </button>
          </span>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        <span className="text-[11px] text-slate-500">
          {uiText(isAr).provider.suggestions}
        </span>
        {CATEGORY_SUGGESTED_SKILLS[cardCategory]
          .filter((s) => !cardSkills.includes(s))
          .map((sug) => (
            <button
              key={sug}
              type="button"
              onClick={() => onAddSkill(sug)}
              className="px-2 py-0.5 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md cursor-pointer"
            >
              + {sug}
            </button>
          ))}
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          maxLength={64}
          value={newSkillInput}
          onChange={(e) => setNewSkillInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onAddSkill();
            }
          }}
          placeholder={uiText(isAr).provider.ajouterUneCompetence}
          className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
        />
        <button
          type="button"
          onClick={() => onAddSkill()}
          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{uiText(isAr).provider.ajouter}</span>
        </button>
      </div>
    </div>
  );
};
