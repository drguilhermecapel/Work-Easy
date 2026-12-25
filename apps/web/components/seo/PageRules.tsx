import React, { use, useState } from 'react';
import { loadAreaPolicies } from '../../catalog';
import SearchOffline from '../catalog/SearchOffline';

type Rules = Awaited<ReturnType<typeof loadAreaPolicies>>;

/** One answer for each area: a page that waits with `use` asks again on every try to draw itself. */
const answers = new Map<string, Promise<Rules | null>>();
/** An answer that failed is kept only this long: the next visit asks for the file again. */
const FORGET_MS = 5_000;

const rulesOf = (areaSlug: string): Promise<Rules | null> => {
  let answer = answers.get(areaSlug);
  if (!answer) {
    answer = loadAreaPolicies(areaSlug).catch(() => {
      setTimeout(() => answers.delete(areaSlug), FORGET_MS);
      return null;
    });
    answers.set(areaSlug, answer);
  }
  return answer;
};

/**
 * The rules of the services of an area, inside the closed "Ver detalhes" of a page. When their file does not arrive the
 * page still works: that part says so, and the error screen never takes the place of the whole page.
 */
const PageRules: React.FC<{ areaSlug: string; children: (rules: Rules) => React.ReactNode }> = ({ areaSlug, children }) => {
  const [, draw] = useState(0);
  const rules = use(rulesOf(areaSlug));
  if (rules) return children(rules);
  const again = () => {
    answers.delete(areaSlug);
    draw(times => times + 1);
  };
  return <SearchOffline waiting={false} onRetry={again} />;
};

export default PageRules;
