import React, { useRef } from 'react';
import { busca } from '../../copy/cliente/busca';
import Button from '../ui/Button';

/** The file of the search did not arrive: says that, and never that the service does not exist. */
const SearchOffline: React.FC<{ waiting: boolean; onRetry: () => void }> = ({ waiting, onRetry }) => {
  const tried = useRef(false);
  const again = () => {
    // Some browsers remember that a file failed until the page is opened again
    if (tried.current) return window.location.reload();
    tried.current = true;
    onRetry();
  };
  return (
    <div role="alert" className="space-y-3">
      <p className="text-base font-semibold text-gray-800">{busca.offline}</p>
      <Button variant="simpleSecondary" disabled={waiting} onClick={again}>{waiting ? busca.searching : busca.retry}</Button>
    </div>
  );
};

export default SearchOffline;
