export function isRetryableTxError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: string }).code ?? '';
  const message = (error as { message?: string }).message ?? '';
  return /P2034|P2002|40001|40P01/i.test(code) || /write conflict|deadlock|could not serialize/i.test(message);
}

export async function withSerializableRetry<T>(fn: () => Promise<T>, retries = 4): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < retries; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const isUniqueConflict = (error as { code?: string })?.code === 'P2002' && /activeSeatKey/i.test((error as { message?: string }).message ?? '');
      const retryable = isRetryableTxError(error) || isUniqueConflict;
      if (!retryable || attempt === retries - 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, 35 * 2 ** attempt));
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Transaction failed');
}
