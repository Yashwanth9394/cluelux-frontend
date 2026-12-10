const VISITOR_KEY = 'cluelux_visitor_id';

/**
 * A random id made once per device, used only so the backend can count people
 * instead of page loads. It is not tied to a name, email or Google account.
 */
export function getVisitorId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_KEY);
    if (existing) return existing;
  } catch {
    // Storage blocked: fall through to a throwaway id for this page load.
  }
  const id = newId();
  try {
    localStorage.setItem(VISITOR_KEY, id);
  } catch {
    // Not persisted; the backend just counts this load as its own visitor.
  }
  return id;
}

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
