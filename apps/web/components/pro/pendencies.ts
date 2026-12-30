import type { ProviderDocumentRow } from '../../services/providers';
import type { ProviderRow } from '../../services/types';

/**
 * The provider may remove one of its documents only while the registration is a draft and nobody
 * has reviewed the document yet. The database refuses the delete in any other case, so the screen
 * offers the button only here.
 */
export const canRemoveDocument = (provider: Pick<ProviderRow, 'status'>, document: Pick<ProviderDocumentRow, 'status'>): boolean =>
  provider.status === 'draft' && document.status === 'submitted';
