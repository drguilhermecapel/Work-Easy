import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, MessageCircle } from 'lucide-react';
import { findActiveOccupation } from '../../catalog';
import OccupationPicker from '../../components/catalog/OccupationPicker';
import { features } from '../../config/features';
import { DEFAULT_CITY, METRO_ZONE, LOCAL_NEIGHBORHOODS } from '../../config/neighborhoods';
import { currentMarket } from '../../lib/market';
import { clearRequestDraft, readRequestDraft, saveRequestDraft } from '../../lib/requestDraft';
import { DESCRIPTION_MAX, DESCRIPTION_MIN } from '../../services/requests';
import BackendNotice from '../../components/BackendNotice';
import { externalLinkProps } from '../../platform/external';
import { buildConciergeMessage, conciergeLink } from './concierge';
import { cardClassRoomy, inputClass } from '../../components/ui/classes';

const STEPS = ['O que você precisa', 'Onde', 'Descrição e quando', 'Contato'] as const;
/** The field each step validates: it takes the focus when the step is refused. */
const FIELD_OF_STEP = ['pedido-busca', 'pedido-bairro', 'pedido-descricao'] as const;

interface Draft {
  occupationSlug: string;
  /** Slug of the local list. */
  neighborhood: string;
  description: string;
  when: string;
  urgent: boolean;
}

interface NeighborhoodOption {
  value: string;
  name: string;
  zone: string;
}

const EMPTY_DRAFT: Draft = { occupationSlug: '', neighborhood: '', description: '', when: '', urgent: false };

/** The stored draft, keeping only fields of the right type. */
const readDraft = (): Partial<Draft> => {
  const stored = readRequestDraft();
  const draft: Partial<Draft> = {};
  for (const key of ['occupationSlug', 'neighborhood', 'description', 'when'] as const) {
    if (typeof stored[key] === 'string') draft[key] = stored[key];
  }
  if (typeof stored.urgent === 'boolean') draft.urgent = stored.urgent;
  return draft;
};

const initialDraft = (servico: string | null): Draft => {
  const stored = { ...EMPTY_DRAFT, ...readDraft() };
  const fromLink = findActiveOccupation(servico);
  return fromLink ? { ...stored, occupationSlug: fromLink.slug } : stored;
};

const LOCAL_OPTIONS: NeighborhoodOption[] = LOCAL_NEIGHBORHOODS.map(n => ({ value: n.slug, name: n.name, zone: n.zone }));

const groupByZone = (options: NeighborhoodOption[]): Array<[zone: string, options: NeighborhoodOption[]]> => {
  const groups = new Map<string, NeighborhoodOption[]>();
  for (const option of options) {
    const zone = option.zone || 'Outros';
    groups.set(zone, [...(groups.get(zone) ?? []), option]);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, currentMarket().locale));
};
const ZONES = groupByZone(LOCAL_OPTIONS);

const primaryButton =
  'inline-flex items-center justify-center gap-2 bg-primary text-white text-sm font-semibold rounded-xl px-4 py-3 hover:bg-primary-strong disabled:opacity-50 disabled:cursor-not-allowed';
const secondaryButton =
  'inline-flex items-center justify-center gap-1 bg-white border border-gray-200 text-gray-700 text-sm font-semibold rounded-xl px-4 py-3 hover:bg-gray-50';

/**
 * /pedido of a build without a backend: the answers become a WhatsApp message to the operation. Nothing is sent until
 * the person taps send there. With a backend the request is pages/cliente/PedidoGuiado.tsx.
 */
const PedidoConcierge: React.FC = () => {
  const [params] = useSearchParams();
  const conciergeNumber = features.conciergeWhatsApp;

  const [draft, setDraft] = useState<Draft>(() => initialDraft(params.get('servico')));
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [stepError, setStepError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => saveRequestDraft(draft), [draft]);

  useEffect(() => {
    if (step > 0) headingRef.current?.focus();
  }, [step]);

  if (!conciergeNumber) {
    const chosen = findActiveOccupation(draft.occupationSlug);
    return (
      <BackendNotice title="Pedido online ainda não disponível">
        <p>Nesta versão de demonstração, ainda não é possível fazer pedidos pelo app.</p>
        <p>Você pode conhecer as categorias e as regras de cada serviço enquanto isso.</p>
        {chosen && (
          <p>
            <Link to={`/search?q=${encodeURIComponent(chosen.name)}`} className="text-primary underline">
              Ver profissionais de demonstração de {chosen.name}
            </Link>
          </p>
        )}
      </BackendNotice>
    );
  }

  const occupation = findActiveOccupation(draft.occupationSlug);
  const neighborhood = LOCAL_OPTIONS.find(o => o.value === draft.neighborhood);
  const update = (changes: Partial<Draft>) => setDraft(d => ({ ...d, ...changes }));
  const descriptionLength = draft.description.trim().length;

  const validate = (index: number): string | null => {
    if (index === 0 && !occupation) return 'Escolha o serviço que você precisa.';
    if (index === 1 && !neighborhood) return 'Escolha onde o serviço será feito.';
    if (index === 2 && (descriptionLength < DESCRIPTION_MIN || descriptionLength > DESCRIPTION_MAX))
      return `Descreva o que precisa com ${DESCRIPTION_MIN} a ${DESCRIPTION_MAX} caracteres.`;
    return null;
  };

  const goNext = (event: React.FormEvent) => {
    event.preventDefault();
    const problem = validate(step);
    setStepError(problem);
    if (problem) document.getElementById(FIELD_OF_STEP[step])?.focus();
    else setStep(s => Math.min(s + 1, STEPS.length - 1));
  };

  const goBack = () => {
    setStepError(null);
    setStep(s => Math.max(s - 1, 0));
  };

  const whatsappHref =
    occupation && neighborhood
      ? conciergeLink(
          conciergeNumber,
          buildConciergeMessage({
            occupationName: occupation.name,
            neighborhoodName: neighborhood.name,
            city: neighborhood.zone === METRO_ZONE ? METRO_ZONE : DEFAULT_CITY,
            description: draft.description,
            when: draft.when,
            urgent: draft.urgent,
            name,
          }),
        )
      : null;
  const whatsappLink = externalLinkProps(whatsappHref);

  const backButton =
    step > 0 ? (
      <button type="button" className={secondaryButton} onClick={goBack}>
        <ChevronLeft size={16} aria-hidden="true" /> Voltar
      </button>
    ) : (
      <span />
    );

  const stepAlert = stepError ? (
    <p id="pedido-erro" role="alert" className="text-sm text-red-700 bg-red-50 border border-red-100 rounded-lg p-3">
      {stepError}
    </p>
  ) : null;

  return (
    <div className="max-w-xl mx-auto px-4 py-8 space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-gray-800">Pedir um serviço</h1>
        <p className="text-sm text-gray-500 mt-1">
          Conte o que você precisa. O pedido vai pelo WhatsApp para a operação do WorkEasy.
        </p>
      </header>

      <ol className="grid grid-cols-4 gap-1.5" aria-label="Etapas do pedido">
        {STEPS.map((label, index) => (
          <li key={label} aria-current={index === step ? 'step' : undefined} className="min-w-0">
            <span className={`block h-1.5 rounded-full ${index <= step ? 'bg-primary' : 'bg-gray-200'}`} aria-hidden="true" />
            <span className={`block text-xs mt-1 truncate ${index === step ? 'text-primary font-semibold' : 'text-gray-500'}`}>
              {index + 1}. {label}
            </span>
          </li>
        ))}
      </ol>

      <section className={cardClassRoomy}>
        <h2 ref={headingRef} tabIndex={-1} className="font-bold text-gray-800 mb-4 outline-hidden">
          Etapa {step + 1} de {STEPS.length}: {STEPS[step]}
        </h2>

        {step === 0 && (
          <form onSubmit={goNext} className="space-y-4" noValidate>
            <OccupationPicker
              id="pedido-busca"
              label={occupation ? 'Trocar o serviço' : 'O que você precisa?'}
              selected={occupation?.slug ?? ''}
              errorId={stepError ? 'pedido-erro' : undefined}
              onSelect={item => {
                update({ occupationSlug: item.slug });
                setStepError(null);
              }}
              onDescribe={description => update({ description })}
            />
            {stepAlert}
            <div className="flex justify-between gap-3">
              {backButton}
              <button type="submit" className={primaryButton}>Continuar</button>
            </div>
          </form>
        )}

        {step === 1 && (
          <form onSubmit={goNext} className="space-y-4" noValidate>
            <div>
              <label htmlFor="pedido-bairro" className="block text-sm font-medium text-gray-700 mb-1">
                Onde o serviço será feito (bairro de {DEFAULT_CITY} ou cidade da região)
              </label>
              <select
                id="pedido-bairro"
                className={inputClass}
                value={neighborhood ? draft.neighborhood : ''}
                aria-invalid={stepError ? true : undefined}
                aria-describedby={stepError ? 'pedido-erro' : undefined}
                onChange={e => {
                  update({ neighborhood: e.target.value });
                  setStepError(null);
                }}
              >
                <option value="">Escolha o bairro ou a cidade</option>
                {ZONES.map(([zone, list]) => (
                  <optgroup key={zone} label={['Norte', 'Sul', 'Leste', 'Oeste'].includes(zone) ? `Zona ${zone}` : zone}>
                    {list.map(o => (
                      <option key={o.value} value={o.value}>{o.name}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
            {stepAlert}
            <div className="flex justify-between gap-3">
              {backButton}
              <button type="submit" className={primaryButton}>Continuar</button>
            </div>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={goNext} className="space-y-4" noValidate>
            <div>
              <label htmlFor="pedido-descricao" className="block text-sm font-medium text-gray-700 mb-1">
                Descreva o que você precisa
              </label>
              <textarea
                id="pedido-descricao"
                className={`${inputClass} min-h-32`}
                maxLength={DESCRIPTION_MAX}
                placeholder="Ex.: limpeza de apartamento de 2 quartos, com janelas."
                value={draft.description}
                onChange={e => update({ description: e.target.value })}
                aria-invalid={stepError ? true : undefined}
                aria-describedby={stepError ? 'pedido-descricao-ajuda pedido-erro' : 'pedido-descricao-ajuda'}
              />
              <p id="pedido-descricao-ajuda" className="text-xs text-gray-500 mt-1">
                {descriptionLength}/{DESCRIPTION_MAX} caracteres, mínimo {DESCRIPTION_MIN}. Não coloque telefone, endereço completo
                nem dados de saúde.
              </p>
            </div>
            <div>
              <label htmlFor="pedido-quando" className="block text-sm font-medium text-gray-700 mb-1">
                Quando? <span className="font-normal text-gray-500">(opcional)</span>
              </label>
              <input
                id="pedido-quando"
                className={inputClass}
                maxLength={200}
                placeholder="Ex.: sábado de manhã, ou a partir de 20/10"
                value={draft.when}
                onChange={e => update({ when: e.target.value })}
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={draft.urgent} onChange={e => update({ urgent: e.target.checked })} />
              É urgente
            </label>
            {stepAlert}
            <div className="flex justify-between gap-3">
              {backButton}
              <button type="submit" className={primaryButton}>Continuar</button>
            </div>
          </form>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <dl className="text-sm grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 bg-gray-50 rounded-xl p-3">
              <dt className="text-gray-500">Serviço</dt>
              <dd className="text-gray-800">{occupation?.name}</dd>
              <dt className="text-gray-500">Onde</dt>
              <dd className="text-gray-800">{neighborhood?.name}</dd>
              {draft.when.trim() && (
                <>
                  <dt className="text-gray-500">Quando</dt>
                  <dd className="text-gray-800">{draft.when}</dd>
                </>
              )}
              {draft.urgent && (
                <>
                  <dt className="text-gray-500">Urgência</dt>
                  <dd className="text-gray-800">Urgente</dd>
                </>
              )}
              <dt className="text-gray-500">Descrição</dt>
              <dd className="text-gray-800 whitespace-pre-line break-words">{draft.description.trim()}</dd>
            </dl>

            <div>
              <label htmlFor="pedido-nome" className="block text-sm font-medium text-gray-700 mb-1">
                Como podemos te chamar? <span className="font-normal text-gray-500">(opcional)</span>
              </label>
              <input
                id="pedido-nome"
                className={inputClass}
                autoComplete="given-name"
                value={name}
                onChange={e => setName(e.target.value)}
              />
            </div>
            <p className="text-sm text-gray-600">
              O botão abre o WhatsApp com a mensagem pronta para a operação do WorkEasy. Nada é enviado até você tocar em
              enviar no WhatsApp. A operação responde pelo WhatsApp.
            </p>
            <div className="flex justify-between gap-3">
              {backButton}
              {whatsappLink && (
                <a {...whatsappLink} className={primaryButton} onClick={clearRequestDraft}>
                  <MessageCircle size={16} aria-hidden="true" /> Abrir o WhatsApp
                </a>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

export default PedidoConcierge;
