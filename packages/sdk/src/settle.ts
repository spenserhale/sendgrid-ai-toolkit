import { serializeError } from "./errors.js";
import type { DiagnoseSourceError } from "./types.js";

/** Outcome of one per-source check; failures are kept, never treated as empty. */
export type Settled<T> = { ok: true; value: T } | { ok: false; error: DiagnoseSourceError };

export async function settle<T>(
  source: DiagnoseSourceError["source"],
  promise: Promise<T>,
): Promise<Settled<T>> {
  try {
    return { ok: true, value: await promise };
  } catch (err) {
    return { ok: false, error: { source, error: serializeError(err) } };
  }
}

export function valueOr<T>(result: Settled<T>, fallback: T, errors: DiagnoseSourceError[]): T {
  if (result.ok) return result.value;
  errors.push(result.error);
  return fallback;
}
