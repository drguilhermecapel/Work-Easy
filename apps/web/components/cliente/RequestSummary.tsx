import React from 'react';
import { pedido as t } from '../../copy/cliente/pedido';

/**
 * The answers of the guided request before it is sent. The whole line is a button back to its question, and a line
 * without an answer says so: whoever sees something wrong touches the wrong thing itself.
 */
const RequestSummary: React.FC<{
  service: string;
  place: string;
  when: string;
  missingId?: string;
  onChange: (question: string) => void;
}> = ({ service, place, when, missingId, onChange }) => {
  const lines = [
    { question: 'oque', text: t.resumo.servico, value: service },
    { question: 'onde', text: t.resumo.bairro, value: place },
    { question: 'quando', text: t.resumo.quando, value: when },
  ];
  return (
    <ul className="space-y-2">
      {lines.map(({ question, text, value }) => (
        <li key={question}>
          <button
            type="button"
            aria-label={value ? text.mudar(value) : text.falta}
            aria-describedby={value ? undefined : missingId}
            onClick={() => onChange(question)}
            className="flex w-full min-h-12 items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-2 text-left text-base hover:border-primary"
          >
            <span className="min-w-0">
              <span className="block text-gray-600">{text.nome}</span>
              <span className={`block font-semibold ${value ? 'text-gray-800' : 'text-red-700'}`}>{value || text.falta}</span>
            </span>
            <span className="shrink-0 font-semibold text-primary underline">{t.mudar}</span>
          </button>
        </li>
      ))}
    </ul>
  );
};

export default RequestSummary;
