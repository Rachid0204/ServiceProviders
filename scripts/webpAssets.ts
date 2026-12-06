import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Plugin } from 'vite';

export const WEBP_ELIGIBLE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png']);

export type WebpAssetRole = 'hero' | 'service' | 'general';

export interface WebpEncodingPreset {
  role: WebpAssetRole;
  quality: number;
  effort: number;
  maxWidth: number;
  lossless?: boolean;
}

export interface WebpConvertedFileReport {
  sourcePath: string;
  outputPath: string;
  relativePath: string;
  role: WebpAssetRole;
  originalBytes: number;
  webpBytes: number;
  bytesSaved: number;
  skipped: boolean;
}

export interface WebpGenerationSummary {
  convertedCount: number;
  skippedCount: number;
  totalOriginalBytes: number;
  totalWebpBytes: number;
  bytesSaved: number;
  savingsPercent: number;
  files: WebpConvertedFileReport[];
}

export interface GenerateWebpAssetsOptions {
  sourceDir: string;
  outputDir?: string;
  force?: boolean;
  /** Optional custom preset overrides per asset role */
  presets?: Partial<Record<WebpAssetRole, Partial<WebpEncodingPreset>>>;
}

const DEFAULT_PRESETS: Record<WebpAssetRole, WebpEncodingPreset> = {
  hero: {
    role: 'hero',
    quality: 80,
    effort: 5,
    maxWidth: 1280,
  },
  service: {
    role: 'service',
    quality: 78,
    effort: 5,
    maxWidth: 800,
  },
  general: {
    role: 'general',
    quality: 80,
    effort: 4,
    maxWidth: 1200,
  },
};

/**
 * Returns true if the given file path has a raster extension eligible for WebP conversion.
 * SVG vector assets and existing WebP files are skipped automatically.
 */
export function isWebpEligibleAsset(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return WEBP_ELIGIBLE_EXTENSIONS.has(ext);
}

/**
 * Classifies an image asset by filename/subpath to select an optimal WebP encoding preset.
 * - Hero images (`hero_*`, `banner_*`): higher resolution cap (1280px), crisp LCP quality (80)
 * - Service icons & trade imagery (`service_*`, `icon_*`, `icons/*`): compact cap (800px), quality 78
 * - General images: balanced default (1200px, quality 80)
 */
export function getWebpPresetForAsset(
  relativePath: string,
  overrides?: Partial<Record<WebpAssetRole, Partial<WebpEncodingPreset>>>
): WebpEncodingPreset {
  const normalized = relativePath.replace(/\\/g, '/').toLowerCase();
  const paddedPath = `/${normalized.replace(/^\/+/, '')}`;
  const baseName = path.basename(normalized);

  let role: WebpAssetRole = 'general';
  if (
    baseName.startsWith('hero_') ||
    baseName.startsWith('hero-') ||
    baseName.startsWith('banner_') ||
    paddedPath.includes('/hero/')
  ) {
    role = 'hero';
  } else if (
    baseName.startsWith('service_') ||
    baseName.startsWith('service-') ||
    baseName.startsWith('icon_') ||
    baseName.startsWith('icon-') ||
    paddedPath.includes('/icons/') ||
    paddedPath.includes('/services/')
  ) {
    role = 'service';
  }

  return {
    ...DEFAULT_PRESETS[role],
    ...(overrides?.[role] ?? {}),
    role,
  };
}

/**
 * Computes the destination `.webp` file path corresponding to a source raster image.
 */
export function resolveWebpOutputPath(
  sourcePath: string,
  sourceDir: string,
  outputDir: string
): string {
  const rel = path.relative(sourceDir, sourcePath);
  const parsed = path.parse(rel);
  return path.join(outputDir, parsed.dir, `${parsed.name}.webp`);
}

/**
 * Determines whether a `.webp` target must be generated (missing, forced, or stale mtime).
 */
export function shouldRegenerateWebp(
  sourcePath: string,
  targetPath: string,
  force = false
): boolean {
  if (force) return true;
  if (!fs.existsSync(targetPath)) return true;

  const srcStat = fs.statSync(sourcePath);
  const dstStat = fs.statSync(targetPath);
  return srcStat.mtimeMs > dstStat.mtimeMs || dstStat.size === 0;
}

/**
 * Recursively discovers all eligible raster image files inside `sourceDir`.
 */
export function collectWebpSourceFiles(sourceDir: string): string[] {
  if (!fs.existsSync(sourceDir)) {
    return [];
  }

  const results: string[] = [];
  const walk = (dir: string) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && isWebpEligibleAsset(fullPath)) {
        results.push(fullPath);
      }
    }
  };
  walk(sourceDir);
  return results.sort();
}

/**
 * Formats a concise human-readable build summary of WebP savings.
 */
export function formatByteSavingsSummary(summary: WebpGenerationSummary): string {
  const origKb = (summary.totalOriginalBytes / 1024).toFixed(1);
  const webpKb = (summary.totalWebpBytes / 1024).toFixed(1);
  const savedKb = (summary.bytesSaved / 1024).toFixed(1);
  return `[webp-assets] ${summary.convertedCount} converted, ${summary.skippedCount} cached — ${origKb} kB -> ${webpKb} kB (saved ${savedKb} kB / ${summary.savingsPercent.toFixed(1)}%)`;
}

/**
 * Converts a single image buffer or file path to WebP using sharp and the appropriate asset preset.
 */
export async function encodeImageToWebpBuffer(
  sourcePath: string,
  relativePath: string,
  overrides?: Partial<Record<WebpAssetRole, Partial<WebpEncodingPreset>>>
): Promise<{ buffer: Buffer; preset: WebpEncodingPreset }> {
  const { default: sharp } = await import('sharp');
  const preset = getWebpPresetForAsset(relativePath, overrides);

  const pipeline = sharp(sourcePath).rotate().resize({
    width: preset.maxWidth,
    withoutEnlargement: true,
    fit: 'inside',
  });

  const buffer = await pipeline
    .webp({
      quality: preset.quality,
      effort: preset.effort,
      lossless: preset.lossless ?? false,
      smartSubsample: true,
    })
    .toBuffer();

  return { buffer, preset };
}

/**
 * Generates `.webp` versions of all eligible hero images and service icons/imagery
 * in `sourceDir`, writing them alongside originals in `outputDir` (defaults to `sourceDir`).
 */
export async function generateWebpAssets(
  options: GenerateWebpAssetsOptions
): Promise<WebpGenerationSummary> {
  const sourceDir = path.resolve(options.sourceDir);
  const outputDir = path.resolve(options.outputDir ?? options.sourceDir);
  const force = Boolean(options.force);

  const sourceFiles = collectWebpSourceFiles(sourceDir);
  const files: WebpConvertedFileReport[] = [];

  let convertedCount = 0;
  let skippedCount = 0;
  let totalOriginalBytes = 0;
  let totalWebpBytes = 0;

  for (const sourcePath of sourceFiles) {
    const relativePath = path.relative(sourceDir, sourcePath).replace(/\\/g, '/');
    const outputPath = resolveWebpOutputPath(sourcePath, sourceDir, outputDir);
    const originalBytes = fs.statSync(sourcePath).size;
    const preset = getWebpPresetForAsset(relativePath, options.presets);

    let webpBytes = 0;
    let skipped = false;

    if (!shouldRegenerateWebp(sourcePath, outputPath, force)) {
      webpBytes = fs.statSync(outputPath).size;
      skipped = true;
      skippedCount += 1;
    } else {
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      const { buffer } = await encodeImageToWebpBuffer(sourcePath, relativePath, options.presets);
      fs.writeFileSync(outputPath, buffer);
      webpBytes = buffer.byteLength;
      convertedCount += 1;
    }

    totalOriginalBytes += originalBytes;
    totalWebpBytes += webpBytes;

    files.push({
      sourcePath,
      outputPath,
      relativePath,
      role: preset.role,
      originalBytes,
      webpBytes,
      bytesSaved: originalBytes - webpBytes,
      skipped,
    });
  }

  const bytesSaved = totalOriginalBytes - totalWebpBytes;
  const savingsPercent =
    totalOriginalBytes > 0 ? (bytesSaved / totalOriginalBytes) * 100 : 0;

  return {
    convertedCount,
    skippedCount,
    totalOriginalBytes,
    totalWebpBytes,
    bytesSaved,
    savingsPercent,
    files,
  };
}

export interface WebpAssetsVitePluginOptions {
  rootDir: string;
  /** Relative source directory of hero images and service icons/imagery */
  sourceRelativeDir?: string;
  /** Relative output directory inside `dist/` */
  distRelativeDir?: string;
  /** Optional additional directories (e.g. public/assets/icons) */
  extraDirs?: Array<{ sourceRelativeDir: string; distRelativeDir: string }>;
}

/**
 * Vite plugin that:
 *  1. In `vite build` (`closeBundle`): generates WebP siblings for all hero & service images in `dist/`.
 *  2. In `vite dev` (`configureServer`): serves `.webp` variants on-the-fly with mtime caching so local dev
 *     exercises real WebP `<picture>` delivery without committing duplicate `.webp` binaries to `src/`.
 */
export function createWebpAssetsVitePlugin(options: WebpAssetsVitePluginOptions): Plugin {
  const sourceRelativeDir = options.sourceRelativeDir ?? 'src/assets/images';
  const distRelativeDir = options.distRelativeDir ?? 'src/assets/images';
  const dirPairs = [
    { sourceRelativeDir, distRelativeDir },
    ...(options.extraDirs ?? []),
  ];

  const devMemoryCache = new Map<string, { mtimeMs: number; buffer: Buffer }>();

  return {
    name: 'generate-webp-assets',

    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = (req.url || '').split('?')[0];
        if (!rawUrl.endsWith('.webp')) {
          next();
          return;
        }

        const cleanUrl = rawUrl.replace(/^\/+/, '');
        const matchedPair = dirPairs.find((pair) => {
          const normalizedPrefix = pair.sourceRelativeDir.replace(/^\/+|\/+$/g, '') + '/';
          return cleanUrl.startsWith(normalizedPrefix);
        });

        if (!matchedPair) {
          next();
          return;
        }

        const sourceRoot = path.resolve(options.rootDir, matchedPair.sourceRelativeDir);
        const relWithoutExt = cleanUrl
          .slice(matchedPair.sourceRelativeDir.replace(/^\/+|\/+$/g, '').length + 1)
          .replace(/\.webp$/i, '');

        let matchedSource: string | null = null;
        for (const ext of WEBP_ELIGIBLE_EXTENSIONS) {
          const candidate = path.resolve(sourceRoot, `${relWithoutExt}${ext}`);
          if (candidate.startsWith(sourceRoot + path.sep) && fs.existsSync(candidate)) {
            matchedSource = candidate;
            break;
          }
        }

        if (!matchedSource) {
          next();
          return;
        }

        try {
          const stat = fs.statSync(matchedSource);
          const cached = devMemoryCache.get(matchedSource);
          let buffer: Buffer;

          if (cached && cached.mtimeMs === stat.mtimeMs) {
            buffer = cached.buffer;
          } else {
            const relativePath = path.relative(sourceRoot, matchedSource).replace(/\\/g, '/');
            const encoded = await encodeImageToWebpBuffer(matchedSource, relativePath);
            buffer = encoded.buffer;
            devMemoryCache.set(matchedSource, { mtimeMs: stat.mtimeMs, buffer });
          }

          res.statusCode = 200;
          res.setHeader('Content-Type', 'image/webp');
          res.setHeader('Cache-Control', 'public, max-age=3600');
          res.end(buffer);
        } catch (err) {
          next(err);
        }
      });
    },

    async closeBundle(error?: Error) {
      if (error) {
        return;
      }
      const distDir = path.resolve(options.rootDir, 'dist');
      if (!fs.existsSync(distDir)) {
        return;
      }

      for (const pair of dirPairs) {
        const srcDir = path.resolve(options.rootDir, pair.sourceRelativeDir);
        const outDir = path.resolve(distDir, pair.distRelativeDir);
        if (!fs.existsSync(srcDir)) {
          continue;
        }
        const summary = await generateWebpAssets({
          sourceDir: srcDir,
          outputDir: outDir,
        });
        if (summary.files.length > 0) {
          console.log(formatByteSavingsSummary(summary));
        }
      }
    },
  };
}

// Allow running directly via CLI: `tsx scripts/webpAssets.ts [--out=dist/src/assets/images] [--force]`
const isDirectExecution =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  const args = process.argv.slice(2);
  const outArg = args.find((a) => a.startsWith('--out='))?.slice('--out='.length);
  const srcArg = args.find((a) => a.startsWith('--src='))?.slice('--src='.length);
  const force = args.includes('--force');

  const rootDir = process.cwd();
  const sourceDir = path.resolve(rootDir, srcArg || 'src/assets/images');
  const outputDir = path.resolve(rootDir, outArg || 'dist/src/assets/images');

  generateWebpAssets({ sourceDir, outputDir, force })
    .then((summary) => {
      console.log(formatByteSavingsSummary(summary));
    })
    .catch((err) => {
      console.error('[webp-assets] Failed to generate WebP assets:', err);
      process.exit(1);
    });
}
