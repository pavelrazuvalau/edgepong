import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { installMatchMedia, resetMatchMedia } from './test-utils/match-media';

beforeEach(() => {
  resetMatchMedia();
  installMatchMedia();
});

afterEach(() => {
  cleanup();
});
