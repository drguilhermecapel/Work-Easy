import React, { Suspense, lazy } from 'react';
import Loading from '../components/ui/Loading';
import { useJourney } from '../lib/useJourney';
import HomeSimples from './HomeSimples';

// The Home is one question (plan SC-03). The one from before loads only for who asked for it (DD237).
const HomeAntiga = lazy(() => import('./HomeAntiga'));

const Home: React.FC = () =>
  useJourney('cliente').isNew ? (
    <HomeSimples />
  ) : (
    <Suspense fallback={<Loading />}>
      <HomeAntiga />
    </Suspense>
  );

export default Home;
