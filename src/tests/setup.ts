import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { loadUiCopy } from '../i18n/uiCopy.ts';

// Preload FR and AR dynamic UI copy chunks once for synchronous unit/component tests
await Promise.all([loadUiCopy('fr'), loadUiCopy('ar')]);

afterEach(() => {
  cleanup();
});
