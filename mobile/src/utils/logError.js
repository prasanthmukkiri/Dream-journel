// Lightweight error logging. Visible in dev, reported to Sentry when configured.
// Use in catch blocks where we recover but still want the failure recorded,
// instead of an empty `.catch(() => {})` that hides real bugs.
import { captureError } from '../config/sentry';

export function logError(context, error) {
  if (__DEV__) {
    // eslint-disable-next-line no-console
    console.warn(`[${context}]`, error?.message || error);
  }
  try {
    captureError(error instanceof Error ? error : new Error(String(error)), { context });
  } catch (_) { /* logging must never throw */ }
}
