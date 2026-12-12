import React, { ReactNode } from 'react';
import { cardClass } from './classes';

/** Rounded white panel. */
const Card: React.FC<{
  children: ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'li';
  /** id of the heading that names a section. */
  labelledBy?: string;
}> = ({ children, className = '', as: Tag = 'div', labelledBy }) => (
  <Tag className={`${cardClass} ${className}`} aria-labelledby={labelledBy}>
    {children}
  </Tag>
);

export default Card;
