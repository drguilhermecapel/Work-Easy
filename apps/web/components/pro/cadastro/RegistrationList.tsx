import React from 'react';
import { Link } from 'react-router-dom';
import { BriefcaseBusiness, FileText, MapPin, UserRound } from 'lucide-react';
import { meuCadastro as t } from '../../../copy/trabalho/meuCadastro';
import LargeChoice from '../../ui/LargeChoice';
import { simpleSecondaryButton } from '../../ui/classes';
import { useProvider } from '../proContext';
import { partHref } from './registration';

/** What can be changed after the registration was sent: a row for each part, with where it stands when that is known. */
const RegistrationList: React.FC<{ place?: string | null; allSent?: boolean; work?: string }> = ({ place, allSent, work }) => {
  const { provider } = useProvider();
  return (
    <section aria-labelledby="cad-mudar" className="space-y-3">
      <h2 id="cad-mudar" className="text-lg font-bold text-gray-800">{t.mudar}</h2>
      <LargeChoice to={partHref('servicos')} icon={<BriefcaseBusiness size={24} />} label={t.partes.servicos} description={work || undefined} />
      <LargeChoice to={partHref('nome')} icon={<UserRound size={24} />} label={t.partes.nome} description={provider.display_name} />
      <LargeChoice
        to={partHref('bairros')}
        icon={<MapPin size={24} />}
        label={t.partes.bairros}
        description={place === undefined ? undefined : place ?? t.faltaLugar}
      />
      <LargeChoice
        to={partHref('documentos')}
        icon={<FileText size={24} />}
        label={t.partes.documentos}
        description={allSent === undefined ? undefined : allSent ? t.tudoEnviado : t.faltaEnviar}
      />
      {provider.status === 'approved' && <Link to={`/p/${provider.slug}`} className={simpleSecondaryButton}>{t.verPagina}</Link>}
    </section>
  );
};

export default RegistrationList;
