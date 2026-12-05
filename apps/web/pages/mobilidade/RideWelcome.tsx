import { lazy, Suspense } from 'react';
import { ArrowRight, CarFront, Circle, MapPin, Square, Timer } from 'lucide-react';
import { Link } from 'react-router-dom';
import route from '../../maps/saude-example.json';

const LocalRideMap = lazy(() => import('../../components/mobility/LocalRideMap'));
const examplePoints = [
  { label: 'Italianinho VB', lat: -23.6206567, lng: -46.6367045 },
  { label: 'Oggi Sorvetes', lat: -23.6179524, lng: -46.6355272 },
];
const examplePath: [number, number][] = route.coordinates.map(([lng, lat]) => [lng, lat]);

export function RideExampleMap() {
  return <section aria-label="Trajeto de exemplo" className="min-w-0 self-start overflow-hidden rounded-[1.75rem] border border-slate-200 bg-white shadow-sm">
    <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
      <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <MapPin size={17} aria-hidden="true" className="text-primary" /> Saúde, São Paulo
      </p>
      <p className="text-xs font-medium text-slate-600">Trajeto de exemplo</p>
    </header>
    <Suspense fallback={<div className="grid h-64 place-items-center bg-[#e8eeed] text-sm text-slate-700 sm:h-80 lg:h-[26rem]">Carregando mapa…</div>}>
      <LocalRideMap featured label="Mapa de um trajeto de exemplo na Saúde" points={examplePoints} route={examplePath} />
    </Suspense>
  </section>;
}

export function RideExampleStops() {
  return <dl aria-label="Pontos do trajeto de exemplo" className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
    {examplePoints.map(({ label }, index) => (
      <div key={label} className="flex items-center gap-4 px-4 py-3 [&+&]:border-t [&+&]:border-slate-200">
        {index === 0
          ? <Circle size={16} strokeWidth={3} aria-hidden="true" className="shrink-0 text-primary" />
          : <Square size={14} fill="currentColor" aria-hidden="true" className="shrink-0 text-slate-900" />}
        <div className="min-w-0">
          <dt className="text-xs font-medium text-slate-600">{index === 0 ? 'Embarque' : 'Destino'}</dt>
          <dd className="font-semibold text-slate-900">{label}</dd>
        </div>
      </div>
    ))}
  </dl>;
}

export default function RideWelcome({ signedIn = false }: { signedIn?: boolean }) {
  return <section className="bg-[#edf2f7] px-4 py-7 text-slate-900 sm:px-8 sm:py-12 lg:py-16">
    <div className="mx-auto grid max-w-7xl items-center gap-6 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:gap-14">
      <div className="min-w-0 space-y-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
          <CarFront size={19} aria-hidden="true" className="text-primary" /> WorkEasy Mobilidade
        </div>
        <h1 className="text-5xl leading-[1.02] font-extrabold tracking-tight sm:text-6xl lg:text-7xl">{signedIn ? 'Corridas' : 'Para onde vamos?'}</h1>
        <p className="max-w-sm text-base leading-relaxed text-slate-700">{signedIn
          ? 'Novas cotações estão indisponíveis neste ambiente.'
          : 'Planeje seu embarque e destino. Entre para consultar as opções disponíveis na sua conta.'}</p>
        <RideExampleStops />
        {signedIn
          ? <Link to="/corridas/modalidades" className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary underline underline-offset-4">Ver modalidades e disponibilidade <ArrowRight size={16} aria-hidden="true" /></Link>
          : <Link to="/entrar?next=%2Fcorridas" className="inline-flex min-h-12 w-full items-center justify-between gap-4 rounded-xl bg-primary px-5 py-3 font-bold text-white hover:bg-[#2b46cc] sm:w-auto">
              Entrar para consultar corridas <ArrowRight size={20} aria-hidden="true" />
            </Link>}
        <p className="flex items-start gap-2 text-sm text-slate-600">
          <Timer size={17} aria-hidden="true" className="mt-0.5 shrink-0" />
          Exemplo de percurso de {Math.round(route.meters).toLocaleString('pt-BR')} m em cerca de {Math.ceil(route.seconds / 60)} min.
        </p>
      </div>
      <RideExampleMap />
    </div>
  </section>;
}
