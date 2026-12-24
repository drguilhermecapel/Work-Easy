// Anonymous limit of a public Edge Function (plan CP-02). The caller's address never leaves this function:
// it is reduced to a salted SHA-256 digest that also carries the day, so the stored value cannot be turned
// back into an address and two days of the same caller do not match.

/**
 * The caller's address, or null when none is known. The edge network writes cf-connecting-ip itself, while a caller
 * can send an x-forwarded-for of their own, which would give each call a new limit: it is only the fallback.
 */
export function callerAddress(req: Request): string | null {
  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const address = req.headers.get('cf-connecting-ip')?.trim() || forwarded || req.headers.get('x-real-ip')?.trim();
  return address && address.length <= 64 ? address : null;
}

/** 64 hex characters: SHA-256 of salt, day and address. Null without an address or a salt. */
export async function publicLimitKey(req: Request, salt: string | undefined, day: string): Promise<string | null> {
  const address = callerAddress(req);
  if (!address || !salt) return null;
  const bytes = new TextEncoder().encode(`${salt}\u0000${day}\u0000${address}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
}
