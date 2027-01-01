import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

import { clearSessionCaches } from '@/lib/session-cache';

// Unit tests never open a Supabase Realtime socket: .env may point at the real project, and a socket left
// open after a test ends fails the run with an unhandled error. Pages reload through their own API mocks.
vi.mock('@/hooks/use-realtime', () => ({ useRealtimeInvalidate: () => {} }));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
  // What a session kept in memory (the last forecast read per product) does not carry into the next test.
  clearSessionCaches();
});
