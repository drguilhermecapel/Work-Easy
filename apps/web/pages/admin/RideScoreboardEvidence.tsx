import { useState } from 'react';
import { toInstant, useModeAction } from '../../components/mobility/modes/modeState';
import { o17Scoreboard, type ProofEnvironment, type ScorePlatform, type Scoreboard } from '../../services/o17Scoreboard';
import { allCriteria, criterionLabel, PLATFORM_OPTIONS, PLATFORMS } from './rideScoreboardFormat';
import { DateField, FormFrame, Problem, SelectField, TextField } from './rideScoreboardUi';

// Result 1 (technical acceptance per PAR), result 2 (external proof of a frozen criterion) and
// result 3 (commercial availability of the same slice, only after a live proof).

type Props = { board: Scoreboard; reload: () => void };

function Acceptance({ board, reload }: Props) {
  const action = useModeAction(reload);
  const [par, setPar] = useState('');
  const [sha, setSha] = useState('');
  const [test, setTest] = useState('');
  const [platform, setPlatform] = useState('');
  const [observed, setObserved] = useState('');
  const [problem, setProblem] = useState('');
  function submit() {
    if (!par || !platform) return setProblem('Escolha o ID e a plataforma.');
    if (!/^[0-9a-f]{40}$/i.test(sha.trim())) return setProblem('Informe o SHA completo, com 40 caracteres.');
    setProblem('');
    const input = { par, gitSha: sha.trim().toLowerCase(), testRef: test.trim(), platform: platform as ScorePlatform, observed: observed.trim() };
    void action.run('acceptance:' + JSON.stringify(input), async (key) => {
      await o17Scoreboard.recordAcceptance(input, key);
      return `Aceite técnico de ${par} registrado.`;
    });
  }
  return (
    <FormFrame
      id="placar-aceite"
      title="Registrar aceite técnico"
      intro="O aceite identifica o SHA, o teste, a plataforma e o resultado observado. Sozinho, não credita o placar global."
      busy={action.busy}
      save="Registrar aceite"
      onSubmit={submit}
      message={
        <>
          <Problem text={problem} />
          {action.message}
        </>
      }
    >
      <SelectField id="aceite-par" label="ID do roteiro" value={par} onChange={setPar} options={board.pars.map((p) => [p.id, `${p.id} · ${p.title}`])} />
      <TextField id="aceite-sha" label="SHA do commit" value={sha} onChange={setSha} max={40} />
      <TextField id="aceite-teste" label="Referência do teste" value={test} onChange={setTest} />
      <SelectField id="aceite-plataforma" label="Plataforma" value={platform} onChange={setPlatform} options={PLATFORM_OPTIONS.map((p) => [p, PLATFORMS[p]])} />
      <TextField id="aceite-resultado" label="Resultado observado" value={observed} onChange={setObserved} max={300} />
    </FormFrame>
  );
}

function Proof({ board, reload }: Props) {
  const action = useModeAction(reload);
  const frozen = allCriteria(board).filter((c) => c.frozen && !c.excluded);
  // A live proof is only taken in a live deployment (the server refuses it otherwise).
  const liveDeployment = board.environment === 'live';
  const environments: [string, string][] = liveDeployment ? [['simulation', 'Ensaio'], ['live', 'Ambiente real']] : [['simulation', 'Ensaio']];
  const [criterion, setCriterion] = useState('');
  const [environment, setEnvironment] = useState('');
  const [role, setRole] = useState('');
  const [doc, setDoc] = useState('');
  const [day, setDay] = useState('');
  const [hash, setHash] = useState('');
  const [problem, setProblem] = useState('');
  function submit() {
    if (!criterion || !environment || !day) return setProblem('Escolha o critério, o ambiente e a data da prova.');
    if (environment === 'live' && !liveDeployment) return setProblem('Implantação de ensaio: registre a prova como ensaio.');
    if (hash.trim() && !/^[0-9a-f]{64}$/i.test(hash.trim())) return setProblem('O resumo do documento tem 64 caracteres hexadecimais.');
    setProblem('');
    const input = {
      criterion,
      environment: environment as ProofEnvironment,
      responsibleRole: role.trim(),
      documentRef: doc.trim(),
      provedOn: day,
      documentSha256: hash.trim().toLowerCase() || null,
    };
    void action.run('proof:' + JSON.stringify(input), async (key) => {
      await o17Scoreboard.recordProof(input, key);
      return environment === 'live' ? 'Prova do ambiente real registrada.' : 'Prova de ensaio registrada; ela não credita o placar global.';
    });
  }
  return (
    <FormFrame
      id="placar-prova"
      title="Registrar prova externa"
      intro="A prova vale só para o critério e o recorte escolhidos, e só depois do congelamento do denominador. Prova de ensaio aparece no painel, mas não credita o placar global."
      busy={action.busy}
      save="Registrar prova"
      onSubmit={submit}
      message={
        <>
          <Problem text={problem} />
          {action.message}
        </>
      }
    >
      <SelectField id="prova-criterio" label="Critério congelado" value={criterion} onChange={setCriterion} options={frozen.map((c) => [c.id, criterionLabel(c)])} />
      <SelectField id="prova-ambiente" label="Ambiente" value={environment} onChange={setEnvironment} options={environments} />
      {!liveDeployment && (
        <p id="prova-ambiente-nota" className="text-sm text-gray-600">
          Implantação de ensaio: aqui só se registra prova de ensaio. A opção Ambiente real aparece apenas numa implantação
          real, onde a prova do ambiente real é registrada.
        </p>
      )}
      <TextField id="prova-papel" label="Papel responsável" value={role} onChange={setRole} max={80} hint="O papel, não o nome. Por exemplo Jurídico local." />
      <TextField id="prova-documento" label="Referência do documento" value={doc} onChange={setDoc} />
      <DateField id="prova-data" label="Data da prova" value={day} onChange={setDay} />
      <TextField id="prova-resumo" label="Resumo SHA-256 do documento (opcional)" value={hash} onChange={setHash} max={64} required={false} />
    </FormFrame>
  );
}

function Availability({ board, reload }: Props) {
  const action = useModeAction(reload);
  const proved = allCriteria(board).filter((c) => c.live_proof && !c.excluded);
  const [criterion, setCriterion] = useState('');
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const [support, setSupport] = useState('');
  const [trip, setTrip] = useState('');
  const [problem, setProblem] = useState('');
  function submit() {
    const start = toInstant(from);
    const end = toInstant(until);
    if (!criterion) return setProblem('Escolha o critério com prova do ambiente real.');
    if (!start || !end || Date.parse(end) <= Date.parse(start)) return setProblem('Informe o início e um fim posterior do intervalo autorizado.');
    setProblem('');
    const input = { criterion, authorizedFrom: start, authorizedUntil: end, supportHours: support.trim(), firstRealTripOn: trip || null };
    void action.run('availability:' + JSON.stringify(input), async (key) => {
      await o17Scoreboard.recordAvailability(input, key);
      return 'Disponibilidade comercial registrada para o recorte do critério.';
    });
  }
  return (
    <FormFrame
      id="placar-disponibilidade"
      title="Registrar disponibilidade comercial"
      intro="Só um critério com prova do ambiente real recebe intervalo autorizado. A data da primeira viagem real é registrada à parte e pode ficar em branco."
      busy={action.busy}
      save="Registrar disponibilidade"
      onSubmit={submit}
      message={
        <>
          <Problem text={problem} />
          {action.message}
        </>
      }
    >
      <SelectField id="disp-criterio" label="Critério com prova real" value={criterion} onChange={setCriterion} options={proved.map((c) => [c.id, criterionLabel(c)])} />
      <DateField id="disp-inicio" label="Início do intervalo autorizado (São Paulo)" type="datetime-local" value={from} onChange={setFrom} />
      <DateField id="disp-fim" label="Fim do intervalo autorizado (São Paulo)" type="datetime-local" value={until} onChange={setUntil} />
      <TextField id="disp-suporte" label="Horário de suporte" value={support} onChange={setSupport} max={120} />
      <DateField id="disp-viagem" label="Data da primeira viagem real (opcional)" value={trip} onChange={setTrip} required={false} />
    </FormFrame>
  );
}

export default function RideScoreboardEvidence(props: Props) {
  return (
    <div className="space-y-8">
      <Acceptance {...props} />
      <Proof {...props} />
      <Availability {...props} />
    </div>
  );
}
