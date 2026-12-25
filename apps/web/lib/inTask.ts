/** Screens where a person is in the middle of something: asking, waiting, signing in, working, driving, their account. */
export const inTask = (pathname: string): boolean =>
  /^\/(pedido|pedidos|orcamento|agendar|meus-servicos|atendimentos|entrar|conta|pro|motorista|corridas)(\/|$)/.test(pathname);
