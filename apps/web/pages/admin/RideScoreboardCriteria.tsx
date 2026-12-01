import { useState } from 'react';
import { dangerButton } from '../../components/admin/styles';
import { useModeAction } from '../../components/mobility/modes/modeState';
import { firstWindowDraft } from '../../lib/o17FirstWindow';
import { o17Scoreboard, type CriterionInput, type ScoreMarket, type ScorePlatform, type Scoreboard } from '../../services/o17Scoreboard';
import { allCriteria, criterionLabel, MARKET_OPTIONS, MARKETS, PLATFORM_OPTIONS, PLATFORMS } from './rideScoreboardFormat';
import { FormFrame, Problem, SelectField, TextField } from './rideScoreboardUi';

// The local denominator: criteria saved while their journey is a draft, the freeze act, and the
// exclusion for inapplicability, always with its reason.

type Props = { board: Scoreboard; reload: () => void };
const marketOptions = MARKET_OPTIONS.map((m) => [m, MARKETS[m]] as [string, string]);

function PilotDraft({ board, reload }: Props) {
  const action = useModeAction(reload);
  const [market, setMarket] = useState<ScoreMarket | ''>('');
  const [platform, setPlatform] = useState<ScorePlatform | ''>('');
  const [submitted, setSubmitted] = useState('');
  const draft = market && platform ? firstWindowDraft(board, market, platform) : null;
  const blocked = !draft || !!draft.journey?.freeze || draft.conflicts.length > 0 || draft.missing.length === 0;
  const intent = `first-window:${market}:${platform}`;
  const confirmedAfterTimeout = (action.failed === 'network' || action.failed === 'timeout') &&
    draft?.matched === 25 && draft.conflicts.length === 0;
  function submit() {
    if (!market || !platform || blocked) return;
    setSubmitted(intent);
    void action.run(intent, async (key) => {
      const result = await o17Scoreboard.prepareFirstWindow(market, platform, key);
      return `${MARKETS[market]} · ${PLATFORMS[platform]} · ${result.added} incluídos e ${result.existing} já cadastrados.`;
    });
  }
  return (
    <FormFrame id="placar-primeira-janela" title="Preparar primeira janela de São Paulo"
      intro="Prepare a lista de 25 critérios para o automóvel econômico. O ato do turno identifica o corredor, a janela e o Pix homologado. O congelamento é uma ação separada e abrange todas as plataformas da jornada."
      busy={action.busy} disabled={blocked} save="Preparar critérios faltantes" onSubmit={submit}
      message={submitted === intent && (confirmedAfterTimeout
        ? <p role="status">A consulta ao placar confirmou os 25 critérios deste recorte.</p>
        : action.message)}>
      <fieldset disabled={action.busy} className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
        <legend className="sr-only">Recorte da primeira janela</legend>
        <SelectField id="piloto-jornada" label="Jornada do piloto" value={market}
          onChange={(value) => setMarket(value as ScoreMarket | '')} options={marketOptions} />
        <SelectField id="piloto-plataforma" label="Plataforma do piloto" value={platform}
          onChange={(value) => setPlatform(value as ScorePlatform | '')}
          options={PLATFORM_OPTIONS.map((value) => [value, PLATFORMS[value]])} />
      </fieldset>
      {draft && (
        <div className="space-y-2 text-sm text-gray-700 sm:col-span-2">
          <p>{draft.matched} de 25 critérios correspondem ao roteiro. {draft.missing.length} aguardam cadastro. A jornada tem {draft.journey?.denominator ?? 0} critérios no denominador.</p>
          {platform === 'todas' && <p>Registre as evidências de Android e iOS separadamente, identificando cada aparelho e versão no ensaio.</p>}
          {draft.journey?.freeze && <p>O denominador desta jornada já está congelado.</p>}
          {draft.conflicts.length > 0 && (
            <div>
              <p>Revise os registros abaixo em “Salvar critério local”. O preparo preserva o limite de 25 por jornada e as exclusões já registradas.</p>
              <ul className="list-disc pl-5">{draft.conflicts.map((c) =>
                <li key={c.id}>{criterionLabel(c)}{c.excluded && ' · excluído'}</li>)}</ul>
            </div>
          )}
          <details>
            <summary className="cursor-pointer font-medium">Conferir os 25 critérios da jornada</summary>
            <ul className="mt-2 space-y-1">{draft.rows.map((r) => (
              <li key={r.par}>{r.par} · {r.subcapability} · {r.matches ? 'Cadastrado' : r.existing.length ? 'Revisar' : 'Faltante'}</li>
            ))}</ul>
          </details>
        </div>
      )}
    </FormFrame>
  );
}

function SaveCriterion({ board, reload }: Props) {
  const action = useModeAction(reload);
  const drafts = allCriteria(board).filter((c) => !c.frozen);
  const [editing, setEditing] = useState('');
  const [par, setPar] = useState('');
  const [sub, setSub] = useState('');
  const [country, setCountry] = useState('BR');
  const [city, setCity] = useState('');
  const [market, setMarket] = useState('');
  const [platform, setPlatform] = useState('');
  const [modality, setModality] = useState('');
  const [problem, setProblem] = useState('');
  function pick(id: string) {
    setEditing(id);
    const c = drafts.find((x) => x.id === id);
    if (!c) return;
    setPar(c.par_id);
    setSub(c.subcapability);
    setCountry(c.country);
    setCity(c.city);
    setMarket(c.market);
    setPlatform(c.platform);
    setModality(c.modality ?? '');
  }
  function submit() {
    if (!par || !market || !platform) return setProblem('Escolha o ID, o mercado e a plataforma.');
    setProblem('');
    const input: CriterionInput = {
      criterion: editing || null,
      par,
      subcapability: sub.trim(),
      country: country.trim().toUpperCase(),
      city: city.trim(),
      market: market as ScoreMarket,
      platform: platform as ScorePlatform,
      modality: modality.trim() || null,
    };
    void action.run('criterion:' + JSON.stringify(input), async (key) => {
      await o17Scoreboard.saveCriterion(input, key);
      return `Critério ${par} · ${input.subcapability} salvo no rascunho de ${input.city}.`;
    });
  }
  const remove = () => {
    const id = editing;
    void action.run('remove:' + id, async (key) => {
      await o17Scoreboard.removeCriterion(id, key);
      setEditing('');
      return 'Critério retirado do rascunho.';
    });
  };
  return (
    <FormFrame
      id="placar-criterio"
      title="Salvar critério local"
      intro="Um critério combina o ID, a subcapacidade e o recorte autorizado. Só jornadas ainda não congeladas aceitam critérios novos, alterados ou retirados."
      busy={action.busy}
      save="Salvar critério"
      onSubmit={submit}
      message={
        <>
          <Problem text={problem} />
          {action.message}
        </>
      }
      extra={
        editing ? (
          <button type="button" className={dangerButton} disabled={action.busy} onClick={remove}>
            Retirar critério
          </button>
        ) : null
      }
    >
      <SelectField id="criterio-rascunho" label="Critério em rascunho" value={editing} onChange={pick} empty="Novo critério" options={drafts.map((c) => [c.id, criterionLabel(c)])} />
      <SelectField id="criterio-par" label="ID do roteiro" value={par} onChange={setPar} options={board.pars.map((p) => [p.id, `${p.id} · ${p.title}`])} />
      <TextField id="criterio-sub" label="Subcapacidade" value={sub} onChange={setSub} max={120} />
      <TextField id="criterio-pais" label="País (sigla de duas letras)" value={country} onChange={setCountry} max={2} />
      <TextField id="criterio-cidade" label="Cidade" value={city} onChange={setCity} max={80} />
      <SelectField id="criterio-mercado" label="Mercado" value={market} onChange={setMarket} options={marketOptions} />
      <SelectField id="criterio-plataforma" label="Plataforma" value={platform} onChange={setPlatform} options={PLATFORM_OPTIONS.map((p) => [p, PLATFORMS[p]])} />
      <TextField id="criterio-modalidade" label="Código da modalidade (opcional)" value={modality} onChange={setModality} max={40} required={false} hint="Por exemplo taxi ou moto. Deixe em branco quando vale para todas." />
    </FormFrame>
  );
}

function Freeze({ reload }: Props) {
  const action = useModeAction(reload);
  const [country, setCountry] = useState('BR');
  const [city, setCity] = useState('');
  const [market, setMarket] = useState('');
  const [reference, setReference] = useState('');
  const [problem, setProblem] = useState('');
  function submit() {
    if (!market) return setProblem('Escolha o mercado da jornada.');
    setProblem('');
    const input = { country: country.trim().toUpperCase(), city: city.trim(), market: market as ScoreMarket, reference: reference.trim() };
    void action.run('freeze:' + JSON.stringify(input), async (key) => {
      const act = await o17Scoreboard.freeze(input, key);
      return `Denominador de ${act.city} congelado com ${act.criteria} critérios.`;
    });
  }
  return (
    <FormFrame
      id="placar-congelar"
      title="Congelar denominador"
      intro="O ato congela os critérios da jornada antes do ensaio. Depois dele, nenhum critério entra, muda ou sai; só a exclusão com motivo continua possível."
      busy={action.busy}
      save="Congelar denominador"
      onSubmit={submit}
      message={
        <>
          <Problem text={problem} />
          {action.message}
        </>
      }
    >
      <TextField id="congelar-pais" label="País (sigla de duas letras)" value={country} onChange={setCountry} max={2} />
      <TextField id="congelar-cidade" label="Cidade" value={city} onChange={setCity} max={80} />
      <SelectField id="congelar-mercado" label="Mercado" value={market} onChange={setMarket} options={marketOptions} />
      <TextField id="congelar-ato" label="Referência do ato de congelamento" value={reference} onChange={setReference} />
    </FormFrame>
  );
}

function Exclude({ board, reload }: Props) {
  const action = useModeAction(reload);
  const open = allCriteria(board).filter((c) => !c.excluded);
  const [criterion, setCriterion] = useState('');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  function submit() {
    if (!criterion) return setProblem('Escolha o critério.');
    if (reason.trim().length < 4) return setProblem('Informe o motivo da inaplicabilidade, com pelo menos 4 caracteres.');
    setProblem('');
    const text = reason.trim();
    void action.run(`exclude:${criterion}:${text}`, async (key) => {
      await o17Scoreboard.exclude(criterion, text, key);
      return 'Critério excluído por inaplicabilidade, com o motivo registrado.';
    });
  }
  return (
    <FormFrame
      id="placar-excluir"
      title="Excluir critério por inaplicabilidade"
      intro="A exclusão tira o critério do denominador, não pode ser desfeita e fica na auditoria com o motivo. Dependência bloqueada não é motivo de exclusão: ela continua no denominador."
      busy={action.busy}
      save="Excluir critério"
      onSubmit={submit}
      message={
        <>
          <Problem text={problem} />
          {action.message}
        </>
      }
    >
      <SelectField id="excluir-criterio" label="Critério" value={criterion} onChange={setCriterion} options={open.map((c) => [c.id, criterionLabel(c)])} />
      <TextField id="excluir-motivo" label="Motivo da exclusão" value={reason} onChange={setReason} max={300} hint="Sem nomes nem dados pessoais. De 4 a 300 caracteres." />
    </FormFrame>
  );
}

export default function RideScoreboardCriteria(props: Props) {
  return (
    <div className="space-y-8">
      <PilotDraft {...props} />
      <SaveCriterion {...props} />
      <Freeze {...props} />
      <Exclude {...props} />
    </div>
  );
}
