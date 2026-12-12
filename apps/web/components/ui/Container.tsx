import React, { ReactNode } from 'react';

const widths = { narrow: 'max-w-3xl', wide: 'max-w-7xl' };

/** Centred page wrapper with the paddings most pages use (max-w-3xl mx-auto px-4 py-8). */
const Container: React.FC<{ children: ReactNode; width?: keyof typeof widths; className?: string }> = ({
  children,
  width = 'narrow',
  className = '',
}) => <div className={`${widths[width]} mx-auto px-4 py-8 ${className}`.trim()}>{children}</div>;

export default Container;
