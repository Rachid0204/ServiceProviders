import React from 'react';
import { getLocalWebpUrl } from '../utils/imageSources.ts';

export interface OptimizedPictureProps
  extends React.ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  alt: string;
  pictureClassName?: string;
}

/**
 * Progressive `<picture>` wrapper that serves build-generated WebP variants
 * for local hero images and service icons/imagery, with automatic fallback to
 * the original JPEG/PNG for legacy browsers and external user-uploaded photos.
 */
export const OptimizedPicture: React.FC<OptimizedPictureProps> = ({
  src,
  alt,
  pictureClassName,
  ...imgProps
}) => {
  const webpSrc = getLocalWebpUrl(src);

  if (!webpSrc) {
    return <img src={src} alt={alt} {...imgProps} />;
  }

  return (
    <picture className={pictureClassName}>
      <source srcSet={webpSrc} type="image/webp" />
      <img src={src} alt={alt} {...imgProps} />
    </picture>
  );
};
