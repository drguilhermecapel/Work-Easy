import { findOccupation } from '../../catalog';
import { groupFamilies } from '../../catalog/groups.mjs';

type Option = string | { slug: string; name: string };

/** Only group the choices authorized by the caller. Unknown database slugs
 * stay selectable while an older client waits for a new catalog. */
export default function OccupationOptions({ occupations }: { occupations: readonly Option[] }) {
  const choices = occupations.map(item => {
    const slug = typeof item === 'string' ? item : item.slug;
    const occupation = findOccupation(slug);
    return {
      slug,
      name: typeof item === 'string' ? occupation?.name ?? item : item.name,
      family: occupation?.family ?? 'Outros serviços',
      areaSlug: occupation?.areaSlug ?? '',
    };
  }).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

  return groupFamilies(choices)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    .map(group => (
      <optgroup key={group.key} label={group.name}>
        {group.items.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}
      </optgroup>
    ));
}
