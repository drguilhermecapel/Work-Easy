import React from 'react';
import type { Occupation } from '../../catalog/types';
import { busca } from '../../copy/cliente/busca';

/** Seen while the search is still arriving; after that only heard, since the answers are on the screen. */
const SearchStatus: React.FC<{ waiting: boolean; services: readonly Occupation[] }> = ({ waiting, services }) => (
  <p role="status" className={waiting ? 'text-base text-gray-600' : 'sr-only'}>
    {waiting ? busca.searching : services.length > 0 ? busca.heard(services.map(({ name }) => name).join(', ')) : ''}
  </p>
);

export default SearchStatus;
