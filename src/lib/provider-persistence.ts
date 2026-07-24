const DEFAULT_ATTEMPTS = 5;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * External providers cannot participate in our database transaction. Once a
 * provider returns a result/request id, retry the durable write before giving
 * up so a brief database interruption does not invite a duplicate submission.
 */
export async function persistProviderResultWithRetry<T>(
  operation: () => Promise<T | null>,
  attempts = DEFAULT_ATTEMPTS,
): Promise<T | null> {
  const safeAttempts = Math.max(1, Math.floor(attempts));
  for (let attempt = 0; attempt < safeAttempts; attempt += 1) {
    const saved = await operation();
    if (saved) return saved;
    if (attempt + 1 < safeAttempts) {
      await delay(Math.min(1_500, 150 * 2 ** attempt));
    }
  }
  return null;
}
