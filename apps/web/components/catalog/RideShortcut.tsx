import React from 'react';
import { CarFront } from 'lucide-react';
import { busca } from '../../copy/cliente/busca';
import { rideEntryPath } from '../../lib/rideEntry';
import { useRideNetwork } from '../../lib/useRideNetwork';
import LargeChoice from '../ui/LargeChoice';

/**
 * The way to the rides, the same on the Home and in a search that asks for one ("táxi", "me leva no hospital"). It
 * says whether there are drivers before anyone taps it (DD235), and never sends the words typed as a destination.
 */
const RideShortcut: React.FC = () => {
  const { open } = useRideNetwork();
  const { label, hint } = open ? busca.ride.open : busca.ride.closed;
  return <LargeChoice to={rideEntryPath('')} icon={<CarFront size={24} />} label={label} description={hint} />;
};

export default RideShortcut;
