import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// Unit tests never open a Supabase Realtime socket: .env may point at the real project, and a socket left
// open after a test ends fails the run with an unhandled error. Pages reload through their own API mocks.
vi.mock('@/hooks/use-realtime', () => ({ useRealtimeInvalidate: () => {} }));

// jsdom cannot provide the browser top layer or focus containment. Keep visibility
// semantics for component tests; the local Chrome check verifies Escape/focus behavior.
HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new Event('close')); };

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
});
