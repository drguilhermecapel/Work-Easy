import { db, unwrapMaybe } from './client';

// Plan SC-07: interest per city outside São Paulo. A visitor only adds 1 to the city's counter; the waiting list
// needs an account. The city key is the state plus a slug of the name, made by the database.

export interface CityAnswer {
  uf: string;
  city_slug: string;
  /** True for the city served today (São Paulo, SP): nothing is counted. */
  served: boolean;
  created?: boolean;
}

const asAnswer = (raw: unknown): CityAnswer => {
  const value = (raw ?? {}) as Record<string, unknown>;
  return {
    uf: String(value.uf ?? ''),
    city_slug: String(value.city_slug ?? ''),
    served: value.served === true,
    ...(typeof value.created === 'boolean' ? { created: value.created } : {}),
  };
};

export const registerCityInterest = async (uf: string, city: string): Promise<CityAnswer> =>
  asAnswer(unwrapMaybe<unknown>(await db().rpc('register_city_interest', { p_uf: uf, p_city: city })));

export const joinCityWaitlist = async (uf: string, city: string): Promise<CityAnswer> =>
  asAnswer(unwrapMaybe<unknown>(await db().rpc('join_city_waitlist', { p_uf: uf, p_city: city })));
