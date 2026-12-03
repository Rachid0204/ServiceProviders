import {
  DEFAULT_CATEGORY_IMAGE,
  isSafeImageUrl,
  type ServiceCategory,
  type VettedProvider,
} from './marketplace.ts';

export const MIN_RECOMMENDED_PORTFOLIO_PHOTOS = 4;
export const MAX_PORTFOLIO_PHOTOS = 8;
export const MAX_PORTFOLIO_CAPTION_LENGTH = 140;
export const MAX_PORTFOLIO_QUARTIER_LENGTH = 80;

export type PortfolioGalleryKind = 'work' | 'before_after';

export interface PortfolioGalleryItem {
  id: string;
  imageUrl: string;
  beforeImageUrl?: string;
  caption?: string;
  quartier?: string;
  kind: PortfolioGalleryKind;
}

const VALID_ITEM_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const DEFAULT_IMAGES_SET = new Set<string>(Object.values(DEFAULT_CATEGORY_IMAGE));

export function generatePortfolioItemId(prefix = 'real'): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'real';
  return `${safePrefix}-${randomPart}`.slice(0, 64);
}

/**
 * Counts total uploaded photos across a portfolio gallery:
 * - Standalone completed job photo (`work`): 1 photo
 * - Before/After pair (`before_after` with `beforeImageUrl`): 2 photos
 */
export function countPortfolioPhotos(items: readonly PortfolioGalleryItem[]): number {
  let total = 0;
  for (const item of items) {
    if (!item?.imageUrl) continue;
    total += item.kind === 'before_after' && item.beforeImageUrl ? 2 : 1;
  }
  return total;
}

/**
 * Checks whether adding `additionalPhotos` (1 for standalone photo, 1 for attaching an "Avant"
 * photo to an existing item, or 2 for a new Before/After pair) stays within the 8-photo cap.
 */
export function canAddPortfolioPhotos(
  items: readonly PortfolioGalleryItem[],
  additionalPhotos = 1
): boolean {
  const safeDelta = Math.max(1, Math.round(additionalPhotos));
  return countPortfolioPhotos(items) + safeDelta <= MAX_PORTFOLIO_PHOTOS;
}

export function getRemainingPortfolioPhotoSlots(items: readonly PortfolioGalleryItem[]): number {
  return Math.max(0, MAX_PORTFOLIO_PHOTOS - countPortfolioPhotos(items));
}

/**
 * Sanitizes and bounds a raw `portfolioGallery` array so it strictly conforms to
 * `firestore.rules` (max 8 items, max 8 total photos, safe HTTPS or bundled image URLs,
 * valid IDs, bounded captions & quartiers).
 */
export function sanitizePortfolioGallery(
  rawItems: readonly Partial<PortfolioGalleryItem>[] | undefined | null,
  options: { allowBlob?: boolean } = {}
): PortfolioGalleryItem[] {
  if (!Array.isArray(rawItems)) return [];
  const allowBlob = Boolean(options.allowBlob);
  const cleaned: PortfolioGalleryItem[] = [];
  const seenIds = new Set<string>();
  const seenPrimaryUrls = new Set<string>();
  let usedPhotos = 0;

  for (let i = 0; i < rawItems.length; i++) {
    const raw = rawItems[i];
    if (!raw || typeof raw !== 'object') continue;
    const imageUrl = typeof raw.imageUrl === 'string' ? raw.imageUrl.trim() : '';
    if (!isSafeImageUrl(imageUrl, allowBlob) || seenPrimaryUrls.has(imageUrl)) {
      continue;
    }

    const rawBefore =
      typeof raw.beforeImageUrl === 'string' ? raw.beforeImageUrl.trim() : '';
    const hasValidBefore =
      rawBefore.length > 0 &&
      rawBefore !== imageUrl &&
      isSafeImageUrl(rawBefore, allowBlob);

    // Ensure total photo count stays within MAX_PORTFOLIO_PHOTOS (8)
    let attachBefore = hasValidBefore;
    if (usedPhotos + (attachBefore ? 2 : 1) > MAX_PORTFOLIO_PHOTOS) {
      if (attachBefore && usedPhotos + 1 <= MAX_PORTFOLIO_PHOTOS) {
        attachBefore = false;
      } else {
        break;
      }
    }

    const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
    let id = VALID_ITEM_ID_RE.test(rawId) ? rawId : `real-${i + 1}`;
    while (seenIds.has(id)) {
      id = `${id.slice(0, 56)}-${cleaned.length + 1}`;
    }

    const caption =
      typeof raw.caption === 'string'
        ? raw.caption.trim().replace(/\s+/g, ' ').slice(0, MAX_PORTFOLIO_CAPTION_LENGTH)
        : '';
    const quartier =
      typeof raw.quartier === 'string'
        ? raw.quartier.trim().replace(/\s+/g, ' ').slice(0, MAX_PORTFOLIO_QUARTIER_LENGTH)
        : '';

    const item: PortfolioGalleryItem = {
      id,
      imageUrl,
      kind: attachBefore ? 'before_after' : 'work',
      ...(attachBefore ? { beforeImageUrl: rawBefore } : {}),
      ...(caption ? { caption } : {}),
      ...(quartier ? { quartier } : {}),
    };

    seenIds.add(id);
    seenPrimaryUrls.add(imageUrl);
    cleaned.push(item);
    usedPhotos += attachBefore ? 2 : 1;

    if (cleaned.length >= MAX_PORTFOLIO_PHOTOS || usedPhotos >= MAX_PORTFOLIO_PHOTOS) {
      break;
    }
  }

  return cleaned;
}

/**
 * Resolves a Maâlem's unified gallery items:
 * - Uses structured `portfolioGallery` when present.
 * - Falls back gracefully to legacy `portfolioImages` so existing profiles work seamlessly.
 */
export function resolveProviderPortfolioGallery(
  provider: Pick<VettedProvider, 'portfolioImages' | 'portfolioGallery' | 'location'>,
  options: { allowBlob?: boolean } = {}
): PortfolioGalleryItem[] {
  const structured = sanitizePortfolioGallery(provider.portfolioGallery, options);
  if (structured.length > 0) {
    return structured;
  }

  const allowBlob = Boolean(options.allowBlob);
  const legacyImages = Array.isArray(provider.portfolioImages)
    ? provider.portfolioImages.filter((u) => isSafeImageUrl(u, allowBlob))
    : [];

  return legacyImages.slice(0, MAX_PORTFOLIO_PHOTOS).map((url, idx) => ({
    id: `photo-${idx + 1}`,
    imageUrl: url,
    kind: 'work' as const,
    ...(provider.location?.quartier ? { quartier: provider.location.quartier.slice(0, 80) } : {}),
  }));
}

/**
 * Derives the flat `portfolioImages: string[]` (1..8 URLs) from a structured gallery
 * while preserving the cover photo at index 0 and guaranteeing at least 1 safe fallback URL.
 */
export function deriveCoverPortfolioImages(
  gallery: readonly PortfolioGalleryItem[],
  category: ServiceCategory,
  options: { allowBlob?: boolean } = {}
): string[] {
  const allowBlob = Boolean(options.allowBlob);
  const urls: string[] = [];
  for (const item of gallery) {
    if (isSafeImageUrl(item.imageUrl, allowBlob) && !urls.includes(item.imageUrl)) {
      urls.push(item.imageUrl);
    }
    if (urls.length >= MAX_PORTFOLIO_PHOTOS) break;
  }
  return urls.length > 0 ? urls : [DEFAULT_CATEGORY_IMAGE[category]];
}

export function reorderCoverPortfolioItem(
  items: readonly PortfolioGalleryItem[],
  itemId: string
): PortfolioGalleryItem[] {
  const target = items.find((item) => item.id === itemId);
  if (!target) return [...items];
  return [target, ...items.filter((item) => item.id !== itemId)];
}

export interface PortfolioGalleryStats {
  totalPhotos: number;
  itemCount: number;
  beforeAfterCount: number;
  hasCustomPhotos: boolean;
  meetsRecommendedMin: boolean;
}

export function isDefaultStockCategoryImage(url: string): boolean {
  return DEFAULT_IMAGES_SET.has(url);
}

/**
 * Summarizes a Maâlem's visual proof metrics for cards, completeness meters, and public profiles.
 */
export function getPortfolioGalleryStats(
  provider: Pick<VettedProvider, 'portfolioImages' | 'portfolioGallery' | 'location'>
): PortfolioGalleryStats {
  const gallery = resolveProviderPortfolioGallery(provider);
  const nonDefaultItems = gallery.filter(
    (item) =>
      !isDefaultStockCategoryImage(item.imageUrl) ||
      Boolean(item.beforeImageUrl && !isDefaultStockCategoryImage(item.beforeImageUrl))
  );
  const totalPhotos = countPortfolioPhotos(gallery);
  const beforeAfterCount = gallery.filter(
    (item) => item.kind === 'before_after' && Boolean(item.beforeImageUrl)
  ).length;
  const hasCustomPhotos = nonDefaultItems.length > 0;
  const meetsRecommendedMin = totalPhotos >= MIN_RECOMMENDED_PORTFOLIO_PHOTOS;

  return {
    totalPhotos,
    itemCount: gallery.length,
    beforeAfterCount,
    hasCustomPhotos,
    meetsRecommendedMin,
  };
}

export function clampComparisonPercent(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(0, Math.min(100, Math.round(value)));
}
