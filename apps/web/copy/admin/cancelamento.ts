// What the rule decided about a cancelled ride, in the manual review (plan DM-13).
export const cancelamento = {
  quem: { passenger: 'O passageiro cancelou.', driver: 'O motorista cancelou.', no_show: 'O motorista disse que o passageiro não apareceu.' },
  taxa: (valor: string) => `Taxa pela regra: ${valor}.`,
  horas: (aceite: string, chegada: string, espera: string, fim: string) =>
    `Aceite: ${aceite}. Chegada: ${chegada}. Fim da espera: ${espera}. Encerrada: ${fim}.`,
  distancia: (metros: number) => `O motorista estava a ${metros} metros do embarque.`,
  semDistancia: 'Sem posição recente do motorista naquele momento.',
  semRegistro: 'sem registro',
} as const;
