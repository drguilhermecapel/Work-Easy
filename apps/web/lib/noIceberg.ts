/**
 * Stands in for "iceberg-js" (vite.config.ts). The Storage client of Supabase brings it for tables of analytics, which
 * this app does not have, and every first visit would download it.
 */
export class IcebergRestCatalog {
  constructor() {
    throw new Error('iceberg-js is not part of this app (lib/noIceberg.ts)');
  }
}
