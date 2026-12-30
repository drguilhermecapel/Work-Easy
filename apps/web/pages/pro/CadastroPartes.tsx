import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import DocumentsPart from '../../components/pro/cadastro/DocumentsPart';
import NamePart from '../../components/pro/cadastro/NamePart';
import PlacePart from '../../components/pro/cadastro/PlacePart';
import RegistrationHelp from '../../components/pro/cadastro/RegistrationHelp';
import RegistryPart from '../../components/pro/cadastro/RegistryPart';
import ServicesPart from '../../components/pro/cadastro/ServicesPart';
import { REGISTRATION, type RegistrationPart } from '../../components/pro/cadastro/registration';
import { cardClassCompact } from '../../components/ui/classes';
import LinkButton from '../../components/ui/LinkButton';
import { simpleScope } from '../../components/ui/simpleScope';
import { kit } from '../../copy/comum/kit';
import { meuCadastro } from '../../copy/trabalho/meuCadastro';
import { stillAt, useWhenHere } from '../../lib/whenHere';

const PARTS: Record<RegistrationPart, React.FC<{ onDone: () => void }>> = {
  servicos: ServicesPart,
  nome: NamePart,
  bairros: PlacePart,
  documentos: DocumentsPart,
  registro: RegistryPart,
};

/** One part of the registration on a screen of its own (/pro/cadastro?parte=bairros). */
const CadastroPartes: React.FC<{ part: RegistrationPart }> = ({ part }) => {
  const navigate = useNavigate();
  const { key } = useLocation();
  // Opened from another screen, not by an address typed or a link outside the app
  const [came] = useState(key !== 'default');
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (came) title.current?.focus();
  }, [came, part]);
  const whenHere = useWhenHere();
  // Back to where the person was; without that, the registration itself
  const leave = () => {
    if (key === 'default') navigate(REGISTRATION, { replace: true });
    else navigate(-1);
  };
  const Part = PARTS[part];
  return (
    <div className={`mx-auto max-w-xl space-y-4 ${simpleScope}`}>
      <LinkButton className="inline-flex items-center gap-2 text-base" onClick={() => { if (stillAt(key)) leave(); }}>
        <ArrowLeft size={20} aria-hidden="true" /> {kit.back}
      </LinkButton>
      <section aria-labelledby="cad-parte" className={`${cardClassCompact} space-y-4`}>
        <h2 id="cad-parte" ref={title} tabIndex={-1} className="text-lg font-bold text-gray-800 focus:outline-hidden">{meuCadastro.partes[part]}</h2>
        {/* What was being saved may end after they left */}
        <Part onDone={() => whenHere(leave)} />
      </section>
      <RegistrationHelp />
    </div>
  );
};

export default CadastroPartes;
