import { tela as t } from '../../../copy/corrida/tela';
import { externalLinkProps } from '../../../platform/external';

const OSM = externalLinkProps('https://www.openstreetmap.org/copyright');
const GEOAPIFY = externalLinkProps('https://www.geoapify.com/');

/**
 * The one privacy line of the single ride screen (plan CP-01). The full list (addresses, map, other apps,
 * credits) opens under "Saiba mais". The line carries the id the map button points to.
 */
export default function RidePrivacyNote({ withSearch = false }: { withSearch?: boolean }) {
  return <details className="journey-foot block">
    <summary className="cursor-pointer">
      <span id="journey-map-info">{t.privacidade}</span> <span className="font-semibold underline">{t.saibaMais}</span>
    </summary>
    <ul className="mt-2 list-disc space-y-1 pl-5">
      {t.privacidadeItens.map(item => <li key={item}>{item}</li>)}
    </ul>
    <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
      <span className="sr-only">{t.creditos}</span>
      {OSM && <a {...OSM}>{t.creditoOsm}</a>}
      {withSearch && GEOAPIFY && <a {...GEOAPIFY}>{t.creditoGeoapify}</a>}
    </p>
  </details>;
}
