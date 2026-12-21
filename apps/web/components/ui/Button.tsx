import React from 'react';
import { dangerButton, primaryButton, secondaryButton, simpleButton, simpleSecondaryButton } from './classes';

/** `simple`: the 48 px, 16 px main button of the new screens (plan FD-06); `simpleSecondary`, its quieter twin. */
const byVariant = { primary: primaryButton, secondary: secondaryButton, danger: dangerButton, simple: simpleButton, simpleSecondary: simpleSecondaryButton };

/** Button with the shared looks; every native button prop passes through, and it never submits a form unless asked. */
const Button: React.FC<React.ComponentProps<'button'> & { variant?: keyof typeof byVariant }> = ({
  variant = 'primary',
  type = 'button',
  className = '',
  ...rest
}) => <button type={type} className={`${byVariant[variant]} ${className}`.trim()} {...rest} />;

export default Button;
