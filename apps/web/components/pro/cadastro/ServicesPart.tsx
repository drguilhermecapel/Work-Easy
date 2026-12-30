import React, { useState } from 'react';
import { BriefcaseBusiness } from 'lucide-react';
import { findActiveOccupation, findOccupation } from '../../../catalog';
import { MAX_OTHER_SERVICES } from '../../../config/basicServices';
import { loadPublicSettings } from '../../../config/features';
import { cadastroRapido } from '../../../copy/trabalho/cadastro';
import { meuCadastro } from '../../../copy/trabalho/meuCadastro';
import { useAsync } from '../../../lib/useAsync';
import { getPolicies, listMyOccupations, saveMyOccupations, type ProviderOccupationRow, type RegistryAnswer } from '../../../services/providers';
import OccupationPicker from '../../catalog/OccupationPicker';
import ErrorAlert from '../../ErrorAlert';
import PageStatus from '../../PageStatus';
import ActionBar from '../../ui/ActionBar';
import Button from '../../ui/Button';
import LinkButton from '../../ui/LinkButton';
import OptionButton from '../../ui/OptionButton';
import ClosedServicesNote from '../ClosedServicesNote';
import OtherServicesField from '../OtherServicesField';
import RegistryField from '../RegistryField';
import { useProvider } from '../proContext';

const t = meuCadastro.servicos;
const NO_REGISTRY: RegistryAnswer = { number: '', uf: '' };

const nameOf = (slug: string): string => findOccupation(slug)?.name ?? slug;
const namesOf = (slugs: readonly string[]): string => slugs.map(nameOf).join(', ');

/** The main service and the others of who already registered (DD252). They are saved together, or not at all. */
const Services: React.FC<{ saved: readonly ProviderOccupationRow[]; onSaved: () => void }> = ({ saved, onSaved }) => {
  const { provider } = useProvider();
  const [main, setMain] = useState(() => (saved.find(item => item.is_primary) ?? saved[0])?.occupation_slug ?? '');
  const [others, setOthers] = useState<string[]>(() => saved.map(item => item.occupation_slug).filter(slug => slug !== main));
  const [registries, setRegistries] = useState<Record<string, RegistryAnswer>>({});
  const [listOpen, setListOpen] = useState(false);
  const [state, setState] = useState<'editing' | 'saving'>('editing');
  const [missing, setMissing] = useState('');
  const [error, setError] = useState<unknown>(null);
  const settings = useAsync(loadPublicSettings, 'public-settings');

  const before = saved.map(item => item.occupation_slug);
  const chosen = [main, ...others].filter(Boolean);
  const entering = chosen.filter(slug => !before.includes(slug));
  const leaving = before.filter(slug => !chosen.includes(slug));
  /** What is said of a service that left the list: the main one it became part of (DD253), or only that it left. */
  const goneNote = (slug: string): string | undefined => {
    const now = findActiveOccupation(slug);
    if (now?.slug === slug) return undefined;
    return now ? t.juntou(now.name) : t.saiu;
  };
  const policies = useAsync(() => getPolicies(entering), entering.join());
  const asking = entering.filter(slug => policies.data?.[slug]?.requiresRegistry);

  const change = () => {
    setState('editing');
    setMissing('');
    setError(null);
  };

  const makeMain = (slug: string) => {
    change();
    // The one of before becomes one of the others: changing the main service never takes a service away
    const next = [main, ...others].filter(item => item && item !== slug);
    if (next.length > MAX_OTHER_SERVICES) {
      setMissing(cadastroRapido.outrosLimite);
      return;
    }
    setMain(slug);
    setOthers(next);
    setListOpen(false);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (state === 'saving') return;
    if (!main) {
      setMissing(t.faltaPrincipal);
      return;
    }
    setState('saving');
    setError(null);
    try {
      // Tapped before the rules of a new service arrived: wait for them, or its number would never be asked
      const rules = policies.data ?? (await getPolicies(entering));
      const numbered = entering.filter(slug => rules[slug]?.requiresRegistry);
      const incomplete = numbered.find(slug => !registries[slug]?.number.trim() || !registries[slug]?.uf);
      if (incomplete) {
        if (!policies.data) policies.reload();
        setMissing(t.faltaRegistro(nameOf(incomplete)));
        setState('editing');
        return;
      }
      await saveMyOccupations(main, others, Object.fromEntries(numbered.map(slug => [slug, registries[slug]])));
      onSaved();
    } catch (err) {
      setError(err);
      setState('editing');
    }
  };

  return (
    <form onSubmit={save} noValidate aria-label={meuCadastro.partes.servicos} className="space-y-6">
      <section aria-labelledby="cad-principal" className="space-y-3">
        <h3 id="cad-principal" className="text-base font-semibold text-gray-800">{t.principal}</h3>
        <p className="text-base text-gray-700">{t.principalAjuda}</p>
        <ul aria-labelledby="cad-principal" className="space-y-2">
          {chosen.map(slug => (
            <li key={slug}>
              <OptionButton
                selected={slug === main}
                icon={<BriefcaseBusiness size={20} aria-hidden="true" className="shrink-0 text-gray-500" />}
                note={goneNote(slug)}
                onClick={() => { if (slug !== main) makeMain(slug); }}
              >
                {nameOf(slug)}
              </OptionButton>
            </li>
          ))}
        </ul>
        <LinkButton className="text-base" aria-expanded={listOpen} aria-controls="cad-principal-lista" onClick={() => setListOpen(!listOpen)}>
          {listOpen ? cadastroRapido.fecharLista : t.outraPrincipal}
        </LinkButton>
        {listOpen && (
          <div id="cad-principal-lista">
            <OccupationPicker id="cad-principal-completa" audience="profissional" label={cadastroRapido.listaRotulo} onSelect={item => makeMain(item.slug)} />
          </div>
        )}
      </section>

      <section aria-labelledby="cad-outros" className="space-y-3">
        <h3 id="cad-outros" className="text-base font-semibold text-gray-800">{t.outros}</h3>
        <p className="text-base text-gray-700">{t.outrosAjuda}</p>
        <OtherServicesField id="cad-outros" main={main} value={others} onChange={next => { change(); setOthers(next); }} />
      </section>

      {asking.map(slug => {
        const answer = registries[slug] ?? NO_REGISTRY;
        const set = (part: Partial<RegistryAnswer>) => {
          change();
          setRegistries({ ...registries, [slug]: { ...answer, ...part } });
        };
        return (
          <section key={slug} aria-labelledby={`cad-registro-${slug}`} className="space-y-3">
            <h3 id={`cad-registro-${slug}`} className="text-base font-semibold text-gray-800">{t.registroDe(nameOf(slug))}</h3>
            <RegistryField
              id={`cad-numero-${slug}`}
              name={policies.data?.[slug]?.registryName || policies.data?.[slug]?.regulatorBody || ''}
              number={answer.number}
              uf={answer.uf}
              without={t.semRegistro}
              onNumber={number => set({ number })}
              onUf={uf => set({ uf })}
            />
          </section>
        );
      })}

      <ClosedServicesNote services={chosen} featured={settings.data?.featuredOccupations ?? []} />
      {leaving.length > 0 && <p role="status" className="rounded-xl bg-amber-50 p-4 text-base text-amber-900">{t.sai(namesOf(leaving))}</p>}
      {provider.status === 'approved' && entering.length > 0 && <p className="text-base text-gray-700">{t.entra(namesOf(entering))}</p>}

      <ActionBar className="-mb-4 rounded-b-2xl">
        <ErrorAlert error={policies.error} withAction onRetry={policies.reload} />
        <ErrorAlert error={error} />
        {missing && <p role="alert" className="text-base font-medium text-red-700">{missing}</p>}
        <Button variant="simple" type="submit" disabled={state === 'saving'}>
          {state === 'saving' ? meuCadastro.nome.salvando : meuCadastro.nome.salvar}
        </Button>
      </ActionBar>
    </form>
  );
};

const ServicesPart: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const { provider, refresh } = useProvider();
  const occupations = useAsync(() => listMyOccupations(provider.id), provider.id);
  const [saved, setSaved] = useState(false);

  if (saved) return <p role="status" className="text-base font-semibold text-green-800">{meuCadastro.nome.salvo}</p>;
  if (!occupations.data) {
    return occupations.error ? <ErrorAlert error={occupations.error} withAction onRetry={occupations.reload} /> : <PageStatus />;
  }
  // The database refuses any change while the team looks at the registration, or while it is suspended
  if (provider.status !== 'draft' && provider.status !== 'approved') {
    return (
      <div className="space-y-2 text-base text-gray-700">
        <p>{meuCadastro.oQueFaz(namesOf(occupations.data.map(item => item.occupation_slug)))}</p>
        <p>{t.emAnalise}</p>
      </div>
    );
  }
  return (
    <Services
      saved={occupations.data}
      onSaved={() => {
        setSaved(true);
        refresh();
        onDone();
      }}
    />
  );
};

export default ServicesPart;
