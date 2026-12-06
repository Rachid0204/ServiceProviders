import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  formatByteSavingsSummary,
  generateWebpAssets,
  getWebpPresetForAsset,
  isWebpEligibleAsset,
  resolveWebpOutputPath,
  shouldRegenerateWebp,
} from './webpAssets.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

test('isWebpEligibleAsset accepts jpg/jpeg/png and rejects svg/webp/non-images', () => {
  assert.equal(isWebpEligibleAsset('hero_moroccan_craftsman.jpg'), true);
  assert.equal(isWebpEligibleAsset('service_plumbing.JPEG'), true);
  assert.equal(isWebpEligibleAsset('icons/icon_electric.png'), true);
  assert.equal(isWebpEligibleAsset('favicon.svg'), false);
  assert.equal(isWebpEligibleAsset('hero_moroccan_craftsman.webp'), false);
  assert.equal(isWebpEligibleAsset('readme.md'), false);
});

test('getWebpPresetForAsset classifies hero images, service icons, and general assets distinctly', () => {
  const heroPreset = getWebpPresetForAsset('hero_moroccan_craftsman_1794980476857.jpg');
  assert.equal(heroPreset.role, 'hero');
  assert.equal(heroPreset.maxWidth, 1280);
  assert.equal(heroPreset.quality, 80);

  const servicePreset = getWebpPresetForAsset('service_plumbing_repair_1794980477189.jpg');
  assert.equal(servicePreset.role, 'service');
  assert.equal(servicePreset.maxWidth, 800);
  assert.equal(servicePreset.quality, 78);

  const iconPreset = getWebpPresetForAsset('icons/plumbing.png');
  assert.equal(iconPreset.role, 'service');

  const generalPreset = getWebpPresetForAsset('team_photo.jpg', {
    general: { quality: 72 },
  });
  assert.equal(generalPreset.role, 'general');
  assert.equal(generalPreset.quality, 72);
});

test('resolveWebpOutputPath preserves nested folders and swaps extension to .webp', () => {
  const out = resolveWebpOutputPath(
    '/repo/src/assets/images/icons/service_hvac.png',
    '/repo/src/assets/images',
    '/repo/dist/src/assets/images'
  );
  assert.equal(out, '/repo/dist/src/assets/images/icons/service_hvac.webp');
});

test('generateWebpAssets converts hero and service JPEGs to smaller valid WebP files and skips unchanged files on second pass', async () => {
  const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'moul-webp-test-'));
  try {
    const srcImagesDir = path.join(ROOT, 'src/assets/images');
    const firstPass = await generateWebpAssets({
      sourceDir: srcImagesDir,
      outputDir: tmpOut,
    });

    assert.ok(firstPass.convertedCount >= 7, 'Expected all 7+ hero/service JPEGs converted');
    assert.equal(firstPass.skippedCount, 0);
    assert.ok(
      firstPass.totalWebpBytes > 0 && firstPass.totalWebpBytes < firstPass.totalOriginalBytes,
      `Expected WebP total (${firstPass.totalWebpBytes}) < JPEG total (${firstPass.totalOriginalBytes})`
    );
    assert.ok(firstPass.savingsPercent > 15, `Expected meaningful savings, got ${firstPass.savingsPercent.toFixed(1)}%`);

    // Verify real WebP RIFF/WEBP binary magic header on the hero image
    const heroWebp = path.join(tmpOut, 'hero_moroccan_craftsman_1794980476857.webp');
    assert.equal(fs.existsSync(heroWebp), true);
    const header = fs.readFileSync(heroWebp).subarray(0, 12);
    assert.equal(header.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(header.subarray(8, 12).toString('ascii'), 'WEBP');

    // Incremental mtime check skips already-fresh files
    assert.equal(
      shouldRegenerateWebp(
        path.join(srcImagesDir, 'hero_moroccan_craftsman_1794980476857.jpg'),
        heroWebp
      ),
      false
    );

    const secondPass = await generateWebpAssets({
      sourceDir: srcImagesDir,
      outputDir: tmpOut,
    });
    assert.equal(secondPass.convertedCount, 0);
    assert.equal(secondPass.skippedCount, firstPass.convertedCount);
    assert.ok(formatByteSavingsSummary(firstPass).includes('[webp-assets]'));
  } finally {
    fs.rmSync(tmpOut, { recursive: true, force: true });
  }
});
