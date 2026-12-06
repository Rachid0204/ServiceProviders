/**
 * Client-side helper to resolve build-generated WebP counterparts for local hero
 * images and service category imagery/icons while leaving external URLs untouched.
 */

const LOCAL_WEBP_ASSET_PREFIXES = ['/src/assets/images/'] as const;
const RASTER_EXT_RE = /\.(jpe?g|png)$/i;

/**
 * Returns the build-generated `.webp` URL for a local hero or service raster asset,
 * or `null` if the URL is external, a data/blob URI, an SVG, or already WebP.
 */
export function getLocalWebpUrl(src: string | undefined | null): string | null {
  if (!src) return null;
  const trimmed = src.trim();
  if (!trimmed) return null;

  const queryIndex = trimmed.indexOf('?');
  const hashIndex = trimmed.indexOf('#');
  const cutIndex =
    queryIndex === -1
      ? hashIndex
      : hashIndex === -1
      ? queryIndex
      : Math.min(queryIndex, hashIndex);

  const pathname = cutIndex === -1 ? trimmed : trimmed.slice(0, cutIndex);
  const suffix = cutIndex === -1 ? '' : trimmed.slice(cutIndex);

  const isLocalAsset = LOCAL_WEBP_ASSET_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix)
  );
  if (!isLocalAsset) return null;
  if (!RASTER_EXT_RE.test(pathname)) return null;

  return `${pathname.replace(RASTER_EXT_RE, '.webp')}${suffix}`;
}
