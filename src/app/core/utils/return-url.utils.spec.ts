import { describe, expect, it } from 'vitest';
import { DEFAULT_RETURN_URL, safeReturnUrl } from './return-url.utils';

describe('safeReturnUrl', () => {
  it('keeps a path within the app, query and all', () => {
    expect(safeReturnUrl('/schedule')).toBe('/schedule');
    expect(safeReturnUrl('/sessions/12?tab=roll')).toBe('/sessions/12?tab=roll');
  });

  it('refuses anything that would leave the app', () => {
    for (const url of [
      'https://evil.example',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      '/\t/evil.example',
      'schedule',
    ]) {
      expect(safeReturnUrl(url)).toBe(DEFAULT_RETURN_URL);
    }
  });

  it('falls back when there is nothing usable', () => {
    expect(safeReturnUrl(undefined)).toBe(DEFAULT_RETURN_URL);
    expect(safeReturnUrl(['/a', '/b'])).toBe(DEFAULT_RETURN_URL);
    expect(safeReturnUrl('')).toBe(DEFAULT_RETURN_URL);
    expect(safeReturnUrl('/login?returnUrl=/x')).toBe(DEFAULT_RETURN_URL);
  });
});
