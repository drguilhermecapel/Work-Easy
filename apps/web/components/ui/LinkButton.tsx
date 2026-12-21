import React from 'react';

/**
 * An action that reads like a link ("Ler os Termos de Uso", "Enviar de novo") but stays on the screen (plan FD-06
 * kit). 44 px tall so a finger hits it; every native button prop passes through, and it never submits a form.
 */
const LinkButton: React.FC<React.ComponentProps<'button'>> = ({ type = 'button', className = '', ...rest }) => (
  <button type={type} className={`min-h-11 text-primary underline disabled:opacity-50 ${className}`.trim()} {...rest} />
);

export default LinkButton;
