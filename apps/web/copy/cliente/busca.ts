// Words of the search exits (plan SC-02): the ride shortcut and what a search with no result offers.
// Convention in docs/arquitetura/textos.md: one module per screen, stable keys, no sentence built by concatenation.

export const busca = {
  ride: {
    title: 'Procurando uma corrida?',
    action: 'Pedir uma corrida',
  },
  empty: {
    /** The words typed go in by position, never by concatenating a sentence. */
    title: (query: string) => `Não achamos um serviço para "${query}".`,
    lead: 'Você pode seguir por um destes caminhos:',
    describe: 'Conte com suas palavras',
    describeHint: 'Vamos levar o que você escreveu para o pedido.',
    person: 'Falar com uma pessoa',
    personHint: 'Abre o WhatsApp da equipe WorkEasy.',
    all: 'Ver todos os serviços',
    /** The message prepared for WhatsApp; nothing is sent until the person taps send. */
    personMessage: (query: string) => `Olá! Procurei "${query}" no WorkEasy e não achei o serviço. Podem me ajudar?`,
  },
} as const;
