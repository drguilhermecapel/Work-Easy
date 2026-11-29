import { useEffect, useState } from 'react';
import { rideTaxiMoto } from '../../../../services/rideTaxiMoto';
import { TaxiRouteRefusal } from './TaxiRouteRefusal';

/**
 * Shown on an accepted leg of the driver page. Only a taxi leg assigned to the caller, before
 * departure, has the refusal; any other leg answers not_allowed and nothing is shown.
 */
export default function TaxiRefusalSlot({ legId, onDone }: { legId: string; onDone?: () => void }) {
  const [mayRefuse, setMayRefuse] = useState(false);
  useEffect(() => {
    let live = true;
    rideTaxiMoto.state(legId).then(
      (state) => live && setMayRefuse(state.may_refuse),
      () => live && setMayRefuse(false),
    );
    return () => {
      live = false;
    };
  }, [legId]);
  return mayRefuse ? <TaxiRouteRefusal legId={legId} onDone={onDone} /> : null;
}
