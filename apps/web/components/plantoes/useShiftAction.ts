import { useState } from 'react';
import { teamAction } from '../../services/teamShifts';
import { useToast } from '../ui/useToast';

/** Each form keeps its own error and busy state. The parent owns the shared dashboard. */
export const useShiftAction = (refresh: () => void) => {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = async (action: string, data: Parameters<typeof teamAction>[1], success: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await teamAction(action, data);
      toast.show(success, { tone: 'success' });
      refresh();
      return result;
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
};
