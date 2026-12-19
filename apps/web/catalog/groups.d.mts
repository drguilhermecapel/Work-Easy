export interface Family<T> {
  key: string;
  name: string;
  items: T[];
}

export function groupAreas<T extends { slug: string; name: string }>(areas: T[]): Array<{ slug: string; name: string; areas: T[] }>;
export function groupFamilies<T extends { name: string; family: string; areaSlug: string }>(occupations: T[]): Family<T>[];
