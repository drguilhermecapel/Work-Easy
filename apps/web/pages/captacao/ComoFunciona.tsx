import React from 'react';
import { Link } from 'react-router-dom';
import { features } from '../../config/features';
import CaptacaoPage from '../../components/captacao/CaptacaoPage';
import { ConciergeLink, CtaLink } from '../../components/captacao/Cta';
import FactsNote from '../../components/captacao/FactsNote';
import SeeAlso from '../../components/captacao/SeeAlso';
import { staticPage } from '../../components/captacao/content';
import { linkClass } from '../../components/captacao/styles';
import { BulletList, Faq, Hero, Notice, Section, Steps } from '../../components/captacao/ui';
import { usePlatformFacts } from '../../components/captacao/usePlatformFacts';
import { comoFunciona as t, perguntas } from '../../copy/cliente/captacao';

const entry = staticPage('/como-funciona');
// The four paragraphs of data/static-pages.json, each inside the question it answers
const [intro, payLead, rulesLead, notLead] = entry.paragraphs;

const CONCIERGE_MESSAGE = 'Olá! Quero fazer um pedido pelo WorkEasy.';

const RULES = [
  'O que se pede de quem presta o serviço: documentos, registro no conselho, antecedentes.',
  'Se a profissão é regulamentada e qual conselho cuida dela.',
  'Se o serviço admite comissão. O cliente paga o valor combinado, sem acréscimo de comissão.',
  'Se a regra já foi conferida ou ainda está a confirmar com advogado.',
];

const NOT_ITEMS = [
  'Não escolhe o profissional por você.',
  'Não fixa preços: o valor é proposto pelo profissional e aceito por você.',
  'Não garante que haverá proposta, nem quantas serão, nem em quanto tempo.',
  'Não executa o serviço: ele é combinado e feito entre você e o profissional.',
];

const demoNotice = (hasConcierge: boolean): string =>
  hasConcierge
    ? 'Nesta versão de demonstração o pedido vira uma mensagem de WhatsApp para a equipe, que responde por lá.'
    : 'Nesta versão de demonstração o pedido online ainda não está disponível.';

/** The way to start comes first and the steps fit in few words; everything else opens by its question. */
const ComoFunciona: React.FC = () => {
  const { facts, loading } = usePlatformFacts();
  const demo = !features.backendEnabled;

  const questions = [
    { question: t.paraQuem, answer: <p>{intro}</p> },
    {
      question: t.quantas,
      answer: (
        <>
          <p>{t.limite(loading ? null : facts.proposalLimit)}</p>
          <p>{t.quantasTexto}</p>
          <FactsNote facts={facts} loading={loading} />
        </>
      ),
    },
    {
      question: t.pagar,
      answer: (
        <>
          {t.pagarTexto.map(line => <p key={line}>{line}</p>)}
          <p>{payLead}</p>
        </>
      ),
    },
    { question: t.nota, answer: t.notaTexto.map(line => <p key={line}>{line}</p>) },
    {
      question: t.regras,
      answer: (
        <>
          <p>{rulesLead}</p>
          <p>{t.regrasPagina}</p>
          <BulletList items={RULES} />
          <p>
            Veja um exemplo na página de{' '}
            <Link to="/servicos/diarista" className={linkClass}>
              Diarista
            </Link>
            , em &quot;Ver detalhes deste serviço&quot;.
          </p>
        </>
      ),
    },
    {
      question: t.naoFaz,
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
      <Hero title={entry.h1} lead={t.resumo}>
        <div className="flex flex-col sm:flex-row gap-3">
          <CtaLink to="/pedido">{t.pedir}</CtaLink>
          <ConciergeLink message={CONCIERGE_MESSAGE} />
        </div>
        {demo && <Notice>{demoNotice(features.conciergeWhatsApp !== null)}</Notice>}
      </Hero>

      <Section id="como-passos" title={t.passosTitulo}>
        <Steps items={[...t.passos]} />
      </Section>

      <Section id="como-perguntas" title={perguntas}>
        <Faq items={questions} />
      </Section>

      <SeeAlso links={entry.links} />
    </CaptacaoPage>
  );
};

export default ComoFunciona;
