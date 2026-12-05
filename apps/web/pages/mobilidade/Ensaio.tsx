import { useState } from 'react';
import { ArrowRight, CarFront } from 'lucide-react';
import { formatCents } from '../../lib/money';
import { RideExampleMap, RideExampleStops } from './RideWelcome';

const primary = 'inline-flex min-h-12 items-center justify-between gap-4 rounded-xl bg-primary px-5 py-3 font-bold text-white hover:bg-[#2b46cc]';
const secondary = 'rounded-xl border border-gray-300 px-4 py-2 font-semibold';

export default function Ensaio() {
  const [back, setBack] = useState(false);
  const [status, setStatus] = useState<'draft' | 'quoted' | 'accepted' | 'declined'>('draft');
  const total = back ? 5500 : 3000;
  return <section className="bg-[#edf2f7] px-4 py-7 text-slate-900 sm:px-8 sm:py-12 lg:py-16">
    <div className="mx-auto grid max-w-7xl items-center gap-6 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:gap-14">
      <div className="min-w-0 space-y-5">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-700"><CarFront aria-hidden="true" size={19} className="text-primary" /> WorkEasy Mobilidade</p>
        <h1 className="text-5xl leading-[1.02] font-extrabold tracking-tight sm:text-6xl">Ensaio de corrida</h1>
        <p className="text-sm leading-relaxed text-slate-700">Experimente um trajeto de exemplo com valores fictícios. Nenhuma corrida ou cobrança será criada.</p>
        <RideExampleStops />
        <div className="space-y-4">
          {status === 'draft' && <>
            <label className="flex gap-2"><input type="checkbox" checked={back} onChange={e => setBack(e.target.checked)} /> Incluir retorno ao ponto A</label>
            <button className={primary} onClick={() => setStatus('quoted')}>Ver cotação fictícia <ArrowRight size={20} aria-hidden="true" /></button>
          </>}
          {status !== 'draft' && <>
            <p>Ida: {formatCents(3000)}. {back && <>Retorno: {formatCents(2500)}.</>} Extras: {formatCents(0)}.</p>
            <p>Cliente pagaria {formatCents(total)}. No exemplo com comissão de 10%, a plataforma receberia {formatCents(total / 10)} e o motorista, {formatCents(total * 9 / 10)}.</p>
            {status === 'quoted' ? <div className="flex flex-wrap gap-2">
              <button className={primary} onClick={() => setStatus('accepted')}>Ensaiar aceite</button>
              <button className={secondary} onClick={() => setStatus('declined')}>Ensaiar recusa</button>
            </div> : <>
              <p role="status">{status === 'accepted' ? 'Aceite fictício concluído.' : 'Transporte recusado no ensaio. O prestador pode combinar outro trajeto.'}</p>
              <button className={secondary} onClick={() => { setBack(false); setStatus('draft'); }}>Reiniciar ensaio</button>
            </>}
          </>}
        </div>
      </div>
      <RideExampleMap />
    </div>
  </section>;
}
