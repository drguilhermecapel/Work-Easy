import { Link } from 'react-router-dom';
import { MapPinOff } from 'lucide-react';
import { simpleSecondaryButton } from '../../ui/classes';
import { tela as t } from '../../../copy/corrida/tela';

/**
 * No WorkEasy network and no other app open here (plan CP-01). Says so plainly and gives one way out;
 * CP-03 adds "Avise-me" and the other apps to this same screen.
 */
export default function RideNoNetwork() {
  return <section aria-labelledby="corrida-sem-rede" className="mx-auto w-full max-w-xl space-y-4 px-4 py-8">
    <MapPinOff aria-hidden="true" size={40} className="text-primary" />
    <h2 id="corrida-sem-rede" className="text-2xl font-bold text-gray-800">{t.semRedeTitulo}</h2>
    <p role="status" className="text-base text-gray-700">{t.semRedeTexto}</p>
    <p className="text-base text-gray-700">{t.semRedeDepois}</p>
    <Link to="/" className={simpleSecondaryButton}>{t.voltarInicio}</Link>
  </section>;
}
