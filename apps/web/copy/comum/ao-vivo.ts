import { plural } from '../plural';

// Texts of the live line of the waiting screens (components/ui/LiveStatus.tsx, plan FD-07).
export const aoVivo = {
  sozinha: 'Esta tela se atualiza sozinha.',
  semInternet: 'Sem internet agora. A tela volta a se atualizar quando a conexão voltar.',
  agora: 'Atualizado agora.',
  segundos: (n: number) => plural(n, { one: 'Atualizado há # segundo.', other: 'Atualizado há # segundos.' }),
  minutos: (n: number) => plural(n, { one: 'Atualizado há # minuto.', other: 'Atualizado há # minutos.' }),
} as const;
