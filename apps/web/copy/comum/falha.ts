// The last screen a person sees when a page breaks (components/ErrorBoundary.tsx), and the notice over a page that is
// still readable (lib/staticHandoff.ts).

export const falha = {
  titulo: 'Algo não funcionou como esperado',
  texto: 'Recarregue a página para continuar. Se o problema continuar, tente de novo mais tarde.',
  recarregar: 'Recarregar página',
  /** The file of the page did not arrive. */
  semArquivo: 'Não deu para carregar',
  semArquivoTexto: 'Confira a sua internet e toque em "Tentar de novo".',
  tentar: 'Tentar de novo',
  parte: 'Parte do site não carregou. Você pode continuar lendo ou recarregar a página.',
} as const;
