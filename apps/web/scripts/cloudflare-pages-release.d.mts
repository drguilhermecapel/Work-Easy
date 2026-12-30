export function verifyPagesProject(env: Record<string, string>, request?: typeof fetch): Promise<void>;
export function verifyPublicRevision(site: string, commit: string, request?: typeof fetch): Promise<void>;
export function verifyPublicAssets(site: string, options?: {
  dir?: string; request?: typeof fetch; waitMs?: number; pauseMs?: number; parallel?: number;
}): Promise<number>;
