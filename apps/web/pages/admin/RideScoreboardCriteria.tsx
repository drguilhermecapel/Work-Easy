import { useState } from 'react';
import { dangerButton } from '../../components/admin/styles';
import { useModeAction } from '../../components/mobility/modes/modeState';
import { o17Scoreboard, type CriterionInput, type ScoreMarket, type ScorePlatform, type Scoreboard } from '../../services/o17Scoreboard';
import { allCriteria, criterionLabel, MARKET_OPTIONS, MARKETS, PLATFORM_OPTIONS, PLATFORMS } from './rideScoreboardFormat';
import { FormFrame, Problem, SelectField, TextField } from './rideScoreboardUi';

// The local denominator: criteria saved while their journey is a draft, the freeze act, and the
// exclusion for inapplicability, always with its reason.

type Props = { board: Scoreboard; reload: () => void };
const marketOptions = MARKET_OPTIONS.map((m) => [m, MARKETS[m]] as [string, string]);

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
      <SaveCriterion {...props} />
      <Freeze {...props} />
      <Exclude {...props} />
    </div>
  );
}
