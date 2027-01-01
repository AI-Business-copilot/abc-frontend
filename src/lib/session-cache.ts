/**
 * In-memory caches that belong to the signed-in session. Each registers how to empty itself; signing out or another user
 * signing in empties them all, so nothing read for one session is shown in the next.
 */
const clears = new Set<() => void>();

export function registerSessionCache(clear: () => void) {
  clears.add(clear);
}

export function clearSessionCaches() {
  for (const clear of clears) clear();
}
