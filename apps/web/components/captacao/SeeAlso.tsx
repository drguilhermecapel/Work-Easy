import React from 'react';
import { Link } from 'react-router-dom';
import { card, linkClass } from './styles';
import type { StaticPageLink } from './content';
import { useCareLine } from './useCareLine';

/** Offered only to who can use the care line. */
const CARE_LINE = ['/cuidado', '/para-familias'];

/** The "Veja também" links of data/static-pages.json, as the prerendered page lists them. */
const SeeAlso: React.FC<{ links: StaticPageLink[] }> = ({ links }) => {
  const careLine = useCareLine();
  return (
    <nav aria-labelledby="ver-tambem" className={card}>
      <h2 id="ver-tambem" className="font-bold text-gray-800">
        Veja também
      </h2>
      <ul className="mt-2 text-sm">
        {links
          .filter(item => careLine || !CARE_LINE.includes(item.to))
          .map(item => (
            <li key={item.to}>
              <Link to={item.to} className={`inline-flex min-h-11 items-center ${linkClass}`}>
                {item.label}
              </Link>
            </li>
          ))}
      </ul>
    </nav>
  );
};

export default SeeAlso;
