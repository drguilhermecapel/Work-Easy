export const ZONE: string;

export interface DsFields {
  keyTag: number;
  algorithm: number;
  digestType: number;
  digest: string;
  record: string;
}

export interface DnssecResult {
  mode: 'check' | 'enable';
  zone: string;
  statusBefore: string;
  status: string;
  changed: boolean;
  ds: DsFields | null;
  parentDs: string[];
  parentMatches: boolean;
  resolverValidated: boolean;
  next: string;
}

export function dsFields(dnssec: unknown): DsFields | null;
export function publishedDs(options?: { request?: typeof fetch }): Promise<{ validated: boolean; records: string[] }>;
export function reconcileDnssec(
  env: Record<string, string | undefined>,
  options?: { enable?: boolean; request?: typeof fetch },
): Promise<DnssecResult>;
