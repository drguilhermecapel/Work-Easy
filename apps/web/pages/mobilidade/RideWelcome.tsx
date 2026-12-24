import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowLeftRight, ArrowRight, CarFront, Check, ChevronDown, Clock3, IdCard, MapPin, Route, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatCents } from '../../lib/money';
import { rideEntryPath } from '../../lib/rideEntry';
import example from '../../maps/saude-example.json';
import SampleMapPreview from '../../components/mobility/SampleMapPreview';
import { externalLinkProps } from '../../platform/external';
import './ride-welcome.css';

// Points from the bundled Saúde OpenStreetMap extract. Only the Italianinho → Oggi route is measured.
const stops = {
  italianinho: { label: 'Italianinho VB', address: 'Rua Miguel Estefno, 316', lat: -23.6206567, lng: -46.6367045 },
  oggi: { label: 'Oggi Sorvetes', address: 'Saúde, São Paulo', lat: -23.6179524, lng: -46.6355272 },
  alcatrazes: { label: 'Rua dos Alcatrazes, 114', address: 'Saúde, São Paulo', lat: -23.6193529, lng: -46.6361331 },
  'sao-joao': { label: 'São João Águas', address: 'Rua Carneiro da Cunha, 609', lat: -23.6183789, lng: -46.6353077 },
};
type StopId = keyof typeof stops;
type Stage = 'welcome' | 'planning' | 'quoted' | 'accepted' | 'declined';
const stopIds = Object.keys(stops) as StopId[];
const OSM = externalLinkProps('https://www.openstreetmap.org/copyright');
const samplePath: [number, number][] = example.coordinates.map(([lng, lat]) => [lng, lat]);
const meters = Math.round(example.meters).toLocaleString('pt-BR');
const minutes = Math.ceil(example.seconds / 60);
const outwardCents = 3000;
const returnCents = 2500;

function TripMap({ origin, destination, measured }: { origin: StopId; destination: StopId; measured: boolean }) {
  return <div className="ride-entry-map">
    <div className="ride-entry-location"><MapPin size={16} aria-hidden="true" /> Saúde, São Paulo</div>
    <figure className="ride-map-surface relative" aria-label={`Mapa do exemplo: ${stops[origin].label} até ${stops[destination].label}`}>
      <SampleMapPreview points={[stops[origin], stops[destination]]} route={measured ? samplePath : []} />
      <figcaption className="absolute bottom-1 right-1 rounded bg-white/95 px-1.5 text-xs text-slate-700">
        <a className="underline" {...OSM}>© Colaboradores do OpenStreetMap</a>
      </figcaption>
    </figure>
  </div>;
}

function TripStops({ origin, destination, measured }: { origin: StopId; destination: StopId; measured: boolean }) {
  return <section className="ride-entry-trip" aria-label="Trajeto de exemplo">
    <div className="ride-entry-trip-heading">
      <h2>Trajeto de exemplo</h2>
      {measured && <span><Clock3 size={14} aria-hidden="true" /> {minutes} min · {meters} m</span>}
    </div>
    <ol className="ride-entry-stops">
      {[origin, destination].map((id, index) => <li key={id}>
        <span aria-hidden="true" className={'ride-entry-point ' + (index ? 'is-destination' : 'is-origin')} />
        <div><span className="ride-entry-caption">{index ? 'Destino' : 'Embarque'}</span>
          <strong>{stops[id].label}</strong><small>{stops[id].address}</small></div>
      </li>)}
    </ol>
  </section>;
}

/** `rideDestination`: the search text of the Home's ride entry, kept in the sign-in link so it comes back after the login. */
export default function RideWelcome({ signedIn = false, rehearsal = false, rideDestination = '' }: { signedIn?: boolean; rehearsal?: boolean; rideDestination?: string }) {
  const [stage, setStage] = useState<Stage>('welcome');
  const [origin, setOrigin] = useState<StopId>('italianinho');
  const [destination, setDestination] = useState<StopId>('oggi');
  const [back, setBack] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const previousStage = useRef(stage);
  useEffect(() => {
    if (previousStage.current !== stage) {
      previousStage.current = stage;
      panel.current?.querySelector<HTMLElement>('[data-stage-focus]')?.focus({ preventScroll: true });
    }
  }, [stage]);
  const measured = origin === 'italianinho' && destination === 'oggi';
  const total = outwardCents + (back ? returnCents : 0);
  const breakdown: [string, number][] = [['Ida', outwardCents]];
  if (back) breakdown.push(['Retorno', returnCents]);
  breakdown.push(['Extras', 0], ['Comissão do exemplo (10%)', total / 10], ['Motorista', total * 9 / 10]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (origin !== destination) setStage('quoted');
  }
  function restart() {
    setOrigin('italianinho');
    setDestination('oggi');
    setBack(false);
    setStage('welcome');
  }
  function pointField(label: string, value: StopId, other: StopId, set: (next: StopId) => void) {
    return <label className="ride-entry-field">
      <span className={'ride-entry-point ' + (label === 'Embarque' ? 'is-origin' : 'is-destination')} aria-hidden="true" />
      <span className="ride-entry-field-text"><span>{label}</span>
        <select aria-label={label} value={value} onChange={event => {
          const next = event.target.value as StopId;
          if (next !== other && stopIds.includes(next)) set(next);
        }}>
          {stopIds.map(id => <option key={id} value={id} disabled={id === other}>{stops[id].label}</option>)}
        </select>
      </span><ChevronDown size={17} aria-hidden="true" />
    </label>;
  }
  return <section className="ride-entry" aria-label={rehearsal ? 'Demonstração de mobilidade' : 'Planejamento de corrida'}>
    <TripMap origin={origin} destination={destination} measured={measured} />
    <div className="ride-entry-sheet" ref={panel}>
      <div className="ride-entry-handle" aria-hidden="true" />
      <div className="ride-entry-content">
        {stage === 'welcome' ? <>
          <header className="ride-entry-header">
            <span className="ride-entry-kicker"><CarFront size={18} aria-hidden="true" /> Passageiro</span>
            <h1>{rehearsal ? 'Ensaio de corrida' : signedIn ? 'Corridas' : 'Sua corrida'}</h1>
            {signedIn && <p>Novas cotações estão indisponíveis neste ambiente.</p>}
            <p>Explore um trajeto de exemplo na Saúde, em São Paulo.</p>
          </header>
          <button type="button" className="ride-entry-search" onClick={() => setStage('planning')}
            data-stage-focus>
            <Search size={24} strokeWidth={2.2} aria-hidden="true" />
            <span>Para onde?</span>
            <span className="ride-entry-arrow"><ArrowRight size={20} aria-hidden="true" /></span>
          </button>
          <TripStops origin={origin} destination={destination} measured={measured} />
        </> : stage === 'planning' ? <>
          <button type="button" className="ride-entry-back" onClick={() => setStage('welcome')}><ArrowLeft size={16} aria-hidden="true" /> Voltar</button>
          <header className="ride-entry-header">
            <h1 tabIndex={-1} data-stage-focus>Seu trajeto</h1>
            <p>Escolha os pontos do catálogo de exemplo da Saúde.</p>
          </header>
          <form className="ride-entry-form" aria-label="Trajeto de exemplo" onSubmit={submit}>
            <div className="ride-entry-fields">
              {pointField('Embarque', origin, destination, setOrigin)}
              {pointField('Destino', destination, origin, setDestination)}
            </div>
            <div className="ride-entry-options">
              <label><input type="checkbox" checked={back} onChange={e => setBack(e.target.checked)} /> Incluir retorno ao ponto A</label>
              <button type="button" title="Inverter embarque e destino" aria-label="Inverter embarque e destino" onClick={() => {
                setOrigin(destination); setDestination(origin);
              }}><ArrowLeftRight size={18} aria-hidden="true" /></button>
            </div>
            <button type="submit" className="ride-entry-primary">Ver cotação fictícia <ArrowRight size={19} aria-hidden="true" /></button>
          </form>
        </> : <>
          <button type="button" className="ride-entry-back" onClick={() => setStage('planning')}><ArrowLeft size={16} aria-hidden="true" /> Alterar trajeto</button>
          <div className="ride-entry-fare">
            <div><h1 tabIndex={-1} data-stage-focus={stage === 'quoted' ? true : undefined}>Cotação fictícia</h1>
              <p>Cliente pagaria <strong>{formatCents(total)}</strong></p></div>
            <span className="ride-entry-car"><CarFront size={31} strokeWidth={1.65} aria-hidden="true" /></span>
          </div>
          <p className="ride-entry-estimate">Tarifa fixa do exemplo{back ? ' de ida e volta' : ' de ida'}. Nenhuma corrida ou cobrança será criada.</p>
          <TripStops origin={origin} destination={destination} measured={measured} />
          <details className="ride-entry-breakdown"><summary>Composição do preço <ChevronDown size={15} aria-hidden="true" /></summary>
            <dl>{breakdown.map(([label, cents]) =>
              <div key={label}><dt>{label}</dt><dd>{formatCents(cents)}</dd></div>)}</dl>
          </details>
          {rehearsal && (stage === 'quoted'
            ? <div className="ride-entry-decisions"><button type="button" className="ride-entry-primary" onClick={() => setStage('accepted')}>Ensaiar aceite <Check size={19} aria-hidden="true" /></button>
                <button type="button" className="ride-entry-secondary" onClick={() => setStage('declined')}>Ensaiar recusa</button></div>
            : <div className="ride-entry-decisions">
                <p role="status" tabIndex={-1} data-stage-focus>{stage === 'accepted' ? 'Aceite fictício concluído.' : 'Transporte recusado no ensaio. O prestador pode combinar outro trajeto.'}</p>
                <button type="button" className="ride-entry-secondary" onClick={restart}>Reiniciar ensaio</button>
              </div>)}
        </>}
        <footer className="ride-entry-actions">
          {signedIn
            ? <Link className="ride-entry-secondary" to="/corridas/modalidades"><Route size={18} aria-hidden="true" /> Ver modalidades e disponibilidade</Link>
            : <Link className={stage === 'quoted' && !rehearsal ? 'ride-entry-primary' : 'ride-entry-login'} to={`/entrar?next=${encodeURIComponent(rideEntryPath(rideDestination))}`}>
                Entrar para pedir uma corrida <ArrowRight size={17} aria-hidden="true" /></Link>}
          <Link className="ride-entry-driver" to={signedIn ? '/corridas/motorista' : '/entrar?next=%2Fcorridas%2Fmotorista'}>
            <IdCard size={18} aria-hidden="true" /> Sou motorista
          </Link>
        </footer>
      </div>
    </div>
  </section>;
}
