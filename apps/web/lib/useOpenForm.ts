import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useWhenHere } from './whenHere';

const toTop = () => {
  document.documentElement.scrollTop = 0;
};

/**
 * A form that takes the place of its list (/pro/orcamentos#novo): it is an entry of the history of its own, so the
 * phone's Back returns to the list, where it was, instead of leaving the page. `open` is '' while the list shows.
 */
export const useOpenForm = () => {
  const navigate = useNavigate();
  const { pathname, hash, state, key } = useLocation();
  const whenHere = useWhenHere();
  // The router changes the address a moment after the tap, and the phone only opens the keyboard within it
  const [ahead, setAhead] = useState<string | null>(null);
  const address = hash.slice(1);
  if (ahead === address) setAhead(null);
  // What was saved is told at the top of the list, and the browser takes a list back to where it was
  const told = useRef(false);
  useEffect(() => {
    if (address || !told.current) return;
    told.current = false;
    const frame = requestAnimationFrame(toTop);
    return () => cancelAnimationFrame(frame);
  }, [address]);
  return {
    open: ahead ?? address,
    show: (id: string) => {
      setAhead(id);
      navigate(`#${id}`, { state: { daqui: true } });
      // After it, so that the entry of the list keeps the place it was at
      toTop();
    },
    // What was being saved may end after the person left the form
    close: ({ saved = false } = {}) =>
      whenHere(() => {
        told.current = saved;
        setAhead('');
        // Back to the entry of the list; a form opened from outside has none before it
        if ((state as { daqui?: boolean } | null)?.daqui) navigate(-1);
        else navigate(pathname, { replace: true });
      }, { at: key }),
  };
};
