import React from 'react';
import { dangerButton, primaryButton, secondaryButton } from './classes';

const byVariant = { primary: primaryButton, secondary: secondaryButton, danger: dangerButton };

/** Button with the shared looks; every native button prop passes through, and it never submits a form unless asked. */
const Button: React.FC<React.ComponentProps<'button'> & { variant?: keyof typeof byVariant }> = ({
  variant = 'primary',
  type = 'button',
  className = '',
  ...rest
}) => <button type={type} className={`${byVariant[variant]} ${className}`.trim()} {...rest} />;

export default Button;
