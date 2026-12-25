import React, { useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { dangerButton, primaryButton, secondaryButton, simpleButton, simpleSecondaryButton } from './classes';

/** `simple`: the 48 px, 16 px main button of the new screens (plan FD-06); `simpleSecondary`, its quieter twin. */
const byVariant = { primary: primaryButton, secondary: secondaryButton, danger: dangerButton, simple: simpleButton, simpleSecondary: simpleSecondaryButton };

/** Button with the shared looks; every native button prop passes through, and it never submits a form unless asked. */
const Button: React.FC<React.ComponentProps<'button'> & { variant?: keyof typeof byVariant }> = ({
  variant = 'primary',
  type = 'button',
  className = '',
  ref,
  ...rest
}) => {
  const own = useRef<HTMLButtonElement>(null);
  const held = useRef(false);
  useImperativeHandle(ref, () => own.current!);
  // Off while it works, a button drops the focus: once on again it takes it back, unless something else has it
  useLayoutEffect(() => {
    if (rest.disabled) held.current ||= document.activeElement === own.current;
    else {
      if (held.current && document.activeElement === document.body) own.current?.focus({ preventScroll: true });
      held.current = false;
    }
  }, [rest.disabled]);
  return <button ref={own} type={type} className={`${byVariant[variant]} ${className}`.trim()} {...rest} />;
};

export default Button;
