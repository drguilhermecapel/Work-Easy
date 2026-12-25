// Words of the search on the Home, on /search and on /categorias (plan SC-02): the answers, the way to the rides and
// what a search with no result offers. Convention in docs/arquitetura/textos.md: one module per screen, stable keys,
// no sentence built by concatenation.

export const busca = {
  searching: 'Procurando…',
  /** The search itself did not arrive: a weak network, most of the time. */
  offline: 'Não deu para carregar. Confira sua internet.',
  retry: 'Tentar de novo',
  answers: 'Você quis dizer:',
  /** The name of that list for a screen reader. */
  found: 'Serviços encontrados',
  /** The same, heard by who does not see the list; the names go in by position. */
  heard: (names: string) => `Você quis dizer: ${names}.`,
  more: 'Ver mais',
  all: 'Ver todos os serviços',
  ride: {
    open: { label: 'Pedir uma corrida', hint: 'Veja se já há motoristas perto de você' },
    closed: { label: 'Corrida', hint: 'Ainda não temos motoristas' },
  },
  empty: {
    /** The words typed go in by position, never by concatenating a sentence. */
    title: (query: string) => `Não achamos um serviço para "${query}".`,
    /** On /categorias, where the list of every service stays under the answer. */
    listBelow: 'Escolha na lista abaixo.',
    /** Only on the old request form, which keeps the words as the description. */
    describe: 'Conte com suas palavras',
    person: 'Falar com uma pessoa no WhatsApp',
    /** The message prepared for WhatsApp; nothing is sent until the person taps send. */
    personMessage: (query: string) => `Olá! Procurei "${query}" no WorkEasy e não achei o serviço. Podem me ajudar?`,
  },
} as const;
