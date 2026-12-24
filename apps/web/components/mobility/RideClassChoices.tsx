import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CarFront } from 'lucide-react';
import { RideOptionCard } from './RideOptionCard';
import { getClassOptions } from '../../services/rideLocalMap';
import { rideMarket, type ClassFeatureOption, type ClassMenu, type ClassNeeds } from '../../services/rideMarket';
import { formatCents } from '../../lib/money';
import { secondaryButton } from '../ui/classes';
import { APP_TIME_ZONE } from '../../lib/timezone';

const standards = { standard: 'padrão básico', comfort: 'padrão conforto', premium: 'padrão premium' };
const small = 'ml-2 w-20 rounded-lg border border-gray-300 bg-white p-1.5';
const button = secondaryButton;
// Same box as the unpressed button, so the row does not move when the order changes
const pressed = `${secondaryButton} border-primary text-primary`;
const sorts = { fare: 'Menor preço', approach: 'Menor tempo de chegada' };
type Sort = keyof typeof sorts;
const noNeeds: ClassNeeds = { seats: 1, luggage: 0, pets: false, electric: false, priority: false };

/** Features of a class in plain words. Keys the server did not send are left out. */
function features(c: ClassFeatureOption) {
  return [
    c.seats + (c.seats === 1 ? ' lugar' : ' lugares'),
    c.luggage === undefined ? '' : c.luggage === 0 ? 'sem mala' : c.luggage + (c.luggage === 1 ? ' mala' : ' malas'),
    c.standard ? standards[c.standard] : '',
    c.electric ? 'veículo elétrico' : '',
    c.pets ? 'aceita animal doméstico' : '',
    c.priority_wait_minutes != null
      ? 'prioridade: só é ofertada com chegada estimada em até ' + c.priority_wait_minutes + ' min'
      : '',
    c.tools ? 'espaço para equipamentos e bagagem' : '',
    c.accessible ? 'recursos de acessibilidade disponíveis' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

const selectable = (c: ClassFeatureOption) => c.available && c.fits !== false;
/**
 * The order of the list on the screen. Only the classes that can be chosen are reordered, by the fare or the
 * approach time the server sent (a class without an approach time goes after the ones that have it); the
 * others stay last, and ties and the unsorted list keep the order of the server.
 */
function ordered(list: ClassFeatureOption[], sort: Sort | null) {
  if (!sort) return list;
  const key = (c: ClassFeatureOption) => (sort === 'fare' ? c.fare_cents : (c.approach_minutes ?? Infinity));
  const rank = (a: ClassFeatureOption, b: ClassFeatureOption) => (key(a) === key(b) ? 0 : key(a) < key(b) ? -1 : 1);
  return [...list.filter(selectable).sort(rank), ...list.filter((c) => !selectable(c))];
}

/** Without informed needs the list is the plain class list; with them, the server says what fits. */
async function readClasses(route: string, departure: string | null, needs: ClassNeeds | null): Promise<ClassMenu> {
  if (needs) return rideMarket.classMenu(route, departure, needs);
  return { options: await getClassOptions(route, departure), alternative: null };
}

export function RideClassChoices({
  routeId,
  departure,
  selected,
  onSelect,
}: {
  routeId: string;
  departure: string | null;
  selected: string;
  onSelect: (code: string) => void;
}) {
  const [draft, setDraft] = useState<ClassNeeds>(noNeeds);
  // Order chosen on this screen; null keeps the order of the server.
  const [sort, setSort] = useState<Sort | null>(null);
  // Needs sent to the server; null until the passenger asks to check them.
  const [needs, setNeeds] = useState<ClassNeeds | null>(null);
  const [result, setResult] = useState<{
    route: string;
    departure: string | null;
    needs: ClassNeeds | null;
    options: ClassFeatureOption[] | null;
    alternative: string | null;
  }>();
  const choice = useRef({ selected, onSelect });
  useLayoutEffect(() => {
    choice.current = { selected, onSelect };
  });
  useEffect(() => {
    let active = true;
    if (routeId)
      void readClasses(routeId, departure, needs).then(
        (menu) => {
          if (!active) return;
          setResult({ route: routeId, departure, needs, options: menu.options, alternative: menu.alternative });
          // A class that stopped fitting is never kept: the passenger chooses again.
          const { selected: kept, onSelect: clear } = choice.current;
          if (kept && menu.options.some((c) => c.code === kept && c.fits === false)) clear('');
        },
        () => {
          if (active) setResult({ route: routeId, departure, needs, options: null, alternative: null });
        },
      );
    return () => {
      active = false;
    };
  }, [routeId, departure, needs]);
  if (!result || result.route !== routeId || result.departure !== departure) return null;
  const list = result.options;
  if (!list) return <p role="status">Não foi possível atualizar a capacidade disponível.</p>;
  if (!list.length) return null;
  const checking = result.needs !== needs;
  const misfits = result.needs && !checking ? list.filter((c) => c.fits === false) : [];
  const alternative = list.find((c) => c.code === result.alternative && c.fits !== false);
  const validDraft = draft.seats >= 1 && draft.seats <= 12 && draft.luggage >= 0 && draft.luggage <= 12;
  return (
    <fieldset className="space-y-2">
      <legend>Veículo e capacidade disponível</legend>
      <details className="rounded-lg border p-2">
        <summary>Informar passageiros, bagagem e preferências</summary>
        <div className="mt-2 space-y-2">
          <label className="block">
            Passageiros
            <input
              className={small}
              type="number"
              min="1"
              max="12"
              value={draft.seats}
              onChange={(e) => setDraft({ ...draft, seats: Number(e.target.value) })}
            />
          </label>
          <label className="block">
            Malas
            <input
              className={small}
              type="number"
              min="0"
              max="12"
              value={draft.luggage}
              onChange={(e) => setDraft({ ...draft, luggage: Number(e.target.value) })}
            />
          </label>
          <label className="block">
            <input type="checkbox" checked={draft.pets} onChange={(e) => setDraft({ ...draft, pets: e.target.checked })} />{' '}
            Levo animal doméstico
          </label>
          <label className="block">
            <input
              type="checkbox"
              checked={draft.electric}
              onChange={(e) => setDraft({ ...draft, electric: e.target.checked })}
            />{' '}
            Prefiro veículo elétrico
          </label>
          <label className="block">
            <input
              type="checkbox"
              checked={draft.priority}
              onChange={(e) => setDraft({ ...draft, priority: e.target.checked })}
            />{' '}
            Quero prioridade na chegada do motorista
          </label>
          <button
            type="button"
            className={button}
            disabled={checking || !validDraft}
            onClick={() => setNeeds({ ...draft })}
          >
            {checking ? 'Conferindo…' : 'Conferir classes compatíveis'}
          </button>
        </div>
      </details>
      <p className="text-sm">
        Cão-guia e animal de assistência viajam em qualquer classe, sem custo adicional e sem necessidade de declaração.
      </p>
      {list.length > 1 && (
        <div role="group" aria-label="Ordenar opções" className="flex flex-wrap items-center gap-2 text-sm">
          <span>Ordenar por</span>
          {(Object.keys(sorts) as Sort[]).map((key) => (
            <button
              key={key}
              type="button"
              className={sort === key ? pressed : button}
              aria-pressed={sort === key}
              onClick={() => setSort(sort === key ? null : key)}
            >
              {sorts[key]}
            </button>
          ))}
        </div>
      )}
      {ordered(list, sort).map((c) => (
        <RideOptionCard
          key={c.code}
          title={c.label}
          subtitle={features(c)}
          icon={<CarFront size={20} />}
          priceText={formatCents(c.fare_cents)}
          priceNote="antes dos adicionais"
          details={[
            ...(c.approach_minutes !== null ? [{ label: 'Chegada', value: c.approach_minutes + ' min estimados até o embarque' }] : []),
            ...(c.duration_minutes !== null ? [{ label: 'Duração', value: c.duration_minutes + ' min de percurso' }] : []),
          ]}
          disabled={!selectable(c)}
          disabledReason={[
            c.fits === false ? 'não comporta o que você informou' : '',
            c.available ? '' : 'sem motorista elegível nesta janela',
          ]
            .filter(Boolean)
            .join(' · ')}
          radio={{
            name: 'classe-' + routeId,
            value: c.code,
            required: true,
            checked: selected === c.code,
            onChange: () => onSelect(c.code),
          }}
        />
      ))}
      {misfits.length > 0 && (
        <div role="status" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
          {alternative ? (
            <>
              <p>
                O que você informou não cabe em {misfits.map((c) => c.label).join(', ')}. Alternativa indicada:{' '}
                {alternative.label} · {features(alternative)}, por {formatCents(alternative.fare_cents)} antes dos
                adicionais.
              </p>
              {selected === alternative.code ? (
                <p>Você escolheu {alternative.label}. A cotação usará esta classe e este preço.</p>
              ) : alternative.available ? (
                <button type="button" className={button} onClick={() => onSelect(alternative.code)}>
                  Escolher {alternative.label} por {formatCents(alternative.fare_cents)}
                </button>
              ) : (
                <p>Esta alternativa está sem motorista elegível nesta janela. Tente outro horário.</p>
              )}
              <p className="text-sm">Nada é trocado sem a sua escolha. Você também pode ajustar o que informou.</p>
            </>
          ) : (
            <p>
              {list.every((c) => c.fits === false)
                ? 'Nenhuma classe comporta o que você informou nesta janela. Ajuste as quantidades ou escolha outro horário.'
                : 'Parte das classes não comporta o que você informou. Escolha entre as que continuam habilitadas.'}
            </p>
          )}
        </div>
      )}
      <p className="text-sm">
        Estimativa consultada às{' '}
        {new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short', timeZone: APP_TIME_ZONE }).format(
          new Date(list[0].observed_at),
        )}{' '}
        (São Paulo). O motorista confirma após o aceite do preço final.
      </p>
    </fieldset>
  );
}
