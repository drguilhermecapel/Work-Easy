import { Link } from 'react-router-dom';
import { MapPinOff } from 'lucide-react';
import { simpleSecondaryButton } from '../../ui/classes';
import { tela as t } from '../../../copy/corrida/tela';
import RideMoreOptions from './RideMoreOptions';
import RideNotifyMe from './RideNotifyMe';

/**
 * The WorkEasy network takes no rides here yet (plan CP-01, DD235). Says so plainly, before any address is asked;
 * the main action is "Avise-me" (plan CP-03), and whoever wants to drive finds the way under "Mais opções".
 */
export default function RideNoNetwork({ guest }: { guest: boolean }) {
  return <>
    <section aria-labelledby="corrida-sem-rede" className="mx-auto w-full max-w-xl space-y-4 px-4 py-8">
      <MapPinOff aria-hidden="true" size={40} className="text-primary" />
      <h2 id="corrida-sem-rede" className="text-2xl font-bold text-gray-800">{t.semRedeTitulo}</h2>
      <p role="status" className="text-base text-gray-700">{t.semRedeTexto}</p>
      <p className="text-base text-gray-700">{t.semRedeDepois}</p>
      <RideNotifyMe guest={guest} primary />
      <Link to="/" className={simpleSecondaryButton}>{t.voltarInicio}</Link>
    </section>
    <RideMoreOptions guest={guest} />
  </>;
}
