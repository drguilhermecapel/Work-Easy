import React from 'react';
import { features } from '../../config/features';
import CaptacaoPage from '../../components/captacao/CaptacaoPage';
import { ConciergeLink, CtaLink } from '../../components/captacao/Cta';
import FactsNote from '../../components/captacao/FactsNote';
import SeeAlso from '../../components/captacao/SeeAlso';
import { staticPage } from '../../components/captacao/content';
import { BulletList, Faq, Hero, Notice, Section, Steps } from '../../components/captacao/ui';
import { useCareLine } from '../../components/captacao/useCareLine';
import { usePlatformFacts } from '../../components/captacao/usePlatformFacts';
import { familias as t, perguntas } from '../../copy/cliente/captacao';

const entry = staticPage('/para-familias');
// The four paragraphs of data/static-pages.json, each inside the question it answers
const [intro, shiftLead, limitLead, notLead] = entry.paragraphs;

const CONCIERGE_MESSAGE = 'Olá! Quero conversar sobre a linha de cuidado do WorkEasy.';

const STEPS = [
  {
    title: 'Cadastre a casa e a pessoa cuidada',
    text: 'Informe onde é a casa e, da pessoa cuidada, o primeiro nome, o ano de nascimento, preferências do dia a dia e um contato de emergência. Não há campo para doenças, remédios ou exames.',
  },
  {
    title: 'Crie o plantão',
    text: 'Escolha o dia e os horários de início e de fim, no horário de Brasília, e o valor combinado para o plantão inteiro. Se o fim for antes do início, o plantão termina no dia seguinte.',
  },
  {
    title: 'Ofereça a cuidadores aprovados',
    text: 'Busque cuidadores aprovados, os mais perto primeiro, e envie a oferta a quem você escolher. O primeiro que aceitar fica com o plantão, e as outras ofertas expiram.',
  },
  {
    title: 'Acompanhe',
    text: 'Veja quem aceitou, a entrada e a saída registradas e, depois do plantão, o relatório do dia. A família pode cancelar o plantão; se o cuidador cancelar, ele volta a ficar aberto.',
  },
];

const NOT_ITEMS = [
  'Não é serviço de saúde: sem procedimentos de enfermagem, sem medicamentos e sem diagnósticos.',
  'Não é atendimento de emergência.',
  'Não tem campos para doenças, remédios, doses, exames ou sintomas. Combine esses cuidados direto com o cuidador, fora do app.',
  'Não recebe nem repassa o pagamento do plantão: o acerto do valor combinado é direto entre a família e o cuidador.',
  'Não registra vínculo de emprego nem calcula encargos.',
  'Não garante a conduta do cuidador: a aprovação pela equipe confere os documentos da ocupação e não substitui a conversa, as referências e a decisão da família.',
];

/** The weekly limit, explained without taking a side: what the app does, what the family can do, and that this is not legal advice. */
const LimitDetail: React.FC<{ laborLockDays: number | null; loading: boolean }> = ({ laborLockDays, loading }) => (
  <>
    <p>
      {loading ? (
        'Carregando o limite…'
      ) : laborLockDays !== null ? (
        <>
          Hoje, o limite é de{' '}
          <strong>
            {laborLockDays} {laborLockDays === 1 ? 'dia diferente' : 'dias diferentes'}
          </strong>{' '}
          por semana, de segunda a domingo, com o mesmo cuidador para esta família.
        </>
      ) : (
        'O limite de dias diferentes por semana, de segunda a domingo, com o mesmo cuidador para esta família é definido pela plataforma.'
      )}{' '}
      Plantões cancelados não contam.
    </p>
    <p>
      Quando o limite é atingido, o plantão não é confirmado para aquele cuidador. A família pode oferecê-lo a outro cuidador, escolher outra semana ou
      contratar diretamente, fora do WorkEasy. Nesse caso a plataforma não registra o vínculo nem calcula encargos.
    </p>
    <p>Isto não é orientação jurídica. Para decidir sobre a contratação direta, procure um contador ou advogado trabalhista.</p>
  </>
);

/** Says first what a family can do today; how the line works opens by its question, for who can use it and for search engines. */
const ParaFamilias: React.FC = () => {
  const { facts, loading } = usePlatformFacts();
  const careLine = useCareLine();
  const demo = !features.backendEnabled;

  const questions = [
    { question: t.linha, answer: <p>{intro}</p> },
    { question: t.plantao, answer: <Steps items={STEPS} /> },
    {
      question: t.registro,
      answer: (
        <>
          <p>{shiftLead}</p>
          <p>
            O cuidador registra a entrada e a saída no app, perto do horário do plantão. A localização do aparelho é opcional: sem ela, o registro vale do
            mesmo jeito.
          </p>
          <p>O relatório do dia é um texto do cuidador, com refeições, atividades, humor e observações. Não é informação de saúde nem laudo.</p>
        </>
      ),
    },
    {
      question: t.limite,
      answer: (
        <>
          <p>{limitLead}</p>
          <LimitDetail laborLockDays={facts.laborLockDays} loading={loading} />
          <FactsNote facts={facts} loading={loading} />
        </>
      ),
    },
    {
      question: 'Como se paga o plantão?',
      answer: (
        <p>
          O valor do plantão é combinado entre a família e o cuidador e aparece no plantão. O WorkEasy não recebe nem repassa esse pagamento: o acerto é
          direto entre vocês.
        </p>
      ),
    },
    {
      question: 'O que a equipe confere antes de aprovar um cuidador?',
      answer: (
        <p>
          Os documentos que a regra da ocupação pede, como documento com foto e certidão de antecedentes criminais. Isso não substitui a conversa,
          as referências e a decisão da família.
        </p>
      ),
    },
    {
      question: t.saude,
      answer: (
        <>
          <p>{notLead}</p>
          <BulletList items={NOT_ITEMS} />
        </>
      ),
    },
  ];

  return (
    <CaptacaoPage entry={entry}>
      <Hero title={entry.h1} lead={`${t.oQueE} ${careLine ? t.aberta : t.fechada}`}>
        <div className="flex flex-col sm:flex-row gap-3">
          {careLine ? (
            <CtaLink to="/cuidado">{t.pedirPlantao}</CtaLink>
          ) : (
            <CtaLink to="/pedido?servico=cuidador-de-idosos">{t.pedirCuidador}</CtaLink>
          )}
          <ConciergeLink message={CONCIERGE_MESSAGE} />
        </div>
        <Notice tone="alert">
          <strong>{t.emergencia}</strong> {t.emergenciaTexto}
        </Notice>
        {demo && (
          <Notice>Nesta versão de demonstração a linha de cuidado ainda não funciona: nada é guardado aqui.</Notice>
        )}
      </Hero>

      <Section id="cuidado-perguntas" title={perguntas}>
        <Faq items={questions} />
      </Section>

      <SeeAlso links={entry.links} />
    </CaptacaoPage>
  );
};

export default ParaFamilias;
