import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, CalendarClock, ChevronDown, ClipboardList, FileText, Send, UserRound } from 'lucide-react';
import { features } from '../../config/features';
import CaptacaoPage from '../../components/captacao/CaptacaoPage';
import { ConciergeLink, CtaLink } from '../../components/captacao/Cta';
import FactsNote from '../../components/captacao/FactsNote';
import SeeAlso from '../../components/captacao/SeeAlso';
import { staticPage } from '../../components/captacao/content';
import { proRows } from '../../components/captacao/copy';
import { linkClass } from '../../components/captacao/styles';
import { BulletList, FactList, FeatureGrid, InfoCard, Notice, Section, Steps } from '../../components/captacao/ui';
import WorkDoor from '../../components/captacao/WorkDoor';
import { documentos } from '../../copy/trabalho/documentos';
import { porta } from '../../copy/trabalho/porta';
import { usePlatformFacts } from '../../components/captacao/usePlatformFacts';
import { captureSignupSource } from '../../lib/signupSource';

const entry = staticPage('/para-profissionais');
// The four paragraphs of data/static-pages.json open the page and its three text sections, in this order
const [intro, feesLead, onboardingLead, limitsLead] = entry.paragraphs;

const CONCIERGE_MESSAGE = 'Olá! Quero saber como me cadastrar como profissional no WorkEasy.';

const FREE_TOOLS = [
  {
    icon: Briefcase,
    title: 'Página própria',
    text: 'Um endereço seu no WorkEasy, com serviços, bairros atendidos e horários. Ela aparece depois da aprovação do cadastro.',
  },
  {
    icon: ClipboardList,
    title: 'Serviços e preços',
    text: 'Cadastre o que você faz e o seu preço: por hora, por visita ou por serviço, como a sua profissão permite.',
  },
  {
    icon: CalendarClock,
    title: 'Agenda e horários',
    text: 'Diga os dias e as horas em que você pode. O cliente pede um horário e você aceita ou recusa.',
  },
  {
    icon: Send,
    title: 'Pedidos e propostas',
    text: 'Veja os pedidos nos bairros em que você atende e responda com o seu preço. Quem só enviou proposta não vê o telefone do cliente.',
  },
  {
    icon: FileText,
    title: 'Orçamentos',
    text: 'Monte o orçamento e mande um link. O cliente aceita ou recusa pelo celular. Também dá para imprimir ou salvar em PDF.',
  },
  {
    icon: UserRound,
    title: 'Clientes',
    text: 'Guarde nome, contato e anotações dos seus clientes, inclusive dos que vieram de fora do WorkEasy.',
  },
];

const NOT_PROMISED = [
  'Não promete clientes, quantidade de pedidos nem renda.',
  'Não garante que um cliente vá fechar ou pagar um serviço.',
  'Não vende posição nas buscas. Onde a regra da ocupação permite, a nota conta para quem tem pelo menos três avaliações publicadas; nas demais ocupações, a ordem muda por dia.',
  'Não cuida da sua contabilidade, dos seus impostos nem das exigências do seu conselho.',
  'Não executa o serviço: o que você combina e faz com o cliente é entre vocês.',
];

const ParaProfissionais: React.FC = () => {
  const { facts, loading } = usePlatformFacts();
  const demo = !features.backendEnabled;
  // The QR card and the messages of the field kit point here with ?origem=<canal> (plan LO-07)
  useEffect(() => {
    captureSignupSource(window.location.search, window.location.hash);
  }, []);

  return (
    <CaptacaoPage entry={entry}>
      <WorkDoor title={entry.h1} />
      {demo && (
        <Notice>Nesta versão de demonstração o cadastro de profissional ainda não funciona: o botão leva a uma tela que explica isso.</Notice>
      )}

      {/* Plan QT-01: the long page stays whole for search engines and for the caveats, folded under one summary. */}
      <details className="[&[open]>summary>svg:last-child]:rotate-180">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 text-base font-semibold text-primary [&::-webkit-details-marker]:hidden">
          <span className="flex-1">{porta.saibaMais}</span>
          <ChevronDown size={20} aria-hidden="true" className="shrink-0" />
        </summary>
        <div className="mt-6 space-y-10">
          <p className="text-base text-gray-700 leading-relaxed max-w-3xl">{intro}</p>
          <div className="flex flex-wrap gap-3">
            <CtaLink to="/pro/cadastro">Criar meu cadastro</CtaLink>
            <ConciergeLink message={CONCIERGE_MESSAGE} />
          </div>

          <Section id="pro-gratis" title="Ferramentas sem mensalidade">
            <FeatureGrid items={FREE_TOOLS} />
          </Section>

          <Section id="pro-recebimentos" title="Recebimentos e comissões" lead={feesLead}>
            <FactList busy={loading} rows={proRows(facts, loading)} />
            <FactsNote facts={facts} loading={loading} />
          </Section>

          <Section id="pro-cadastro" title="Como funciona o cadastro" lead={onboardingLead}>
            <Steps items={porta.passos.map(({ titulo, texto }) => ({ title: titulo, text: texto }))} />
            <div className="grid md:grid-cols-2 gap-3">
              <InfoCard title={porta.documentosTitulo}>
                <p>{porta.documentosTexto}</p>
                <BulletList items={Object.values(documentos.nomes)} />
              </InfoCard>
              <InfoCard title={porta.registroTitulo}>
                {porta.registroTexto.map(line => <p key={line}>{line}</p>)}
              </InfoCard>
            </div>
            <p className="text-sm text-gray-700">
              Veja um exemplo na página de{' '}
              <Link to="/servicos/diarista" className={linkClass}>
                Diarista
              </Link>
              , em &quot;Ver detalhes deste serviço&quot;.
            </p>
          </Section>

          <Section id="pro-limites" title="O que o WorkEasy não promete" lead={limitsLead}>
            <BulletList items={NOT_PROMISED} />
          </Section>

          <Section id="pro-comecar" title="Pronto para começar?">
            <p className="text-sm text-gray-700">São 4 perguntas e, depois, as fotos dos seus documentos.</p>
            <div className="flex flex-wrap gap-3">
              <CtaLink to="/pro/cadastro">Criar meu cadastro</CtaLink>
              <ConciergeLink message={CONCIERGE_MESSAGE} />
            </div>
          </Section>

        </div>
      </details>

      <SeeAlso links={entry.links} />
    </CaptacaoPage>
  );
};

export default ParaProfissionais;
