import { describe, expect, it } from 'vitest';
import {
  AppError,
  DATABASE_ERROR_CODES,
  ERROR_MESSAGES,
  errorMessage,
  toAppError,
  toAppErrorAsync,
} from '../../lib/errors';

describe('lib/errors', () => {
  it('has a pt-BR sentence for every database code of the contract', () => {
    for (const code of DATABASE_ERROR_CODES) {
      expect(ERROR_MESSAGES[code]).toMatch(/\S{3,}/);
      expect(ERROR_MESSAGES[code]).not.toContain(code);
    }
  });

  it('reads every database code raised as the message, and no code of the app itself', () => {
    for (const code of DATABASE_ERROR_CODES) expect(toAppError({ code: 'P0001', message: `${code}: 3` }).code).toBe(code);
    expect(toAppError({ code: 'P0001', message: 'already_paid: 3' }).code).toBe('unknown');
  });

  it('translates rules raised by the database (P0001 with the code as message)', () => {
    const error = toAppError({ code: 'P0001', message: 'labor_lock', details: null, hint: null });
    expect(error).toBeInstanceOf(AppError);
    expect(error.code).toBe('labor_lock');
    expect(error.message).toMatch(/LC 150\/2015/);
    expect(toAppError({ code: 'P0001', message: 'proposal_limit: 3' }).code).toBe('proposal_limit');
    expect(toAppError({ code: 'P0001', message: 'not_allowed_extra' }).code).toBe('unknown');
  });

  it('maps Postgres and PostgREST codes', () => {
    expect(toAppError({ code: '23P01', message: 'conflicting key value violates exclusion constraint' }).code).toBe('slot_unavailable');
    expect(toAppError({ code: '42501', message: 'new row violates row-level security policy' }).code).toBe('permission_denied');
    expect(toAppError({ code: '23505', message: 'duplicate key' }).code).toBe('duplicate');
    expect(toAppError({ code: '23514', message: 'check constraint' }).code).toBe('invalid_input');
    expect(toAppError({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }).code).toBe('not_found');
    expect(toAppError({ code: 'PGRST301', message: 'JWT expired' }).code).toBe('session_expired');
  });

  it('maps Supabase Auth errors', () => {
    expect(toAppError({ name: 'AuthApiError', code: 'otp_expired', status: 403, message: 'Token has expired or is invalid' }).code).toBe(
      'otp_invalid',
    );
    expect(toAppError({ name: 'AuthApiError', code: 'over_email_send_rate_limit', status: 429 }).code).toBe('rate_limited');
    expect(toAppError({ name: 'AuthApiError', code: 'phone_provider_disabled', status: 400 }).code).toBe('sms_unavailable');
    expect(toAppError({ name: 'AuthApiError', status: 429, message: 'x' }).code).toBe('rate_limited');
    expect(toAppError({ name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 }).code).toBe('network');
  });

  it('does not blame the internet when the sign-in service answers that it failed', () => {
    const answered = (status: number) => toAppError({ name: 'AuthRetryableFetchError', message: 'Database error finding user', status }).code;
    expect(answered(500)).toBe('server_error');
    expect(answered(503)).toBe('function_unavailable');
  });

  it('maps network failures and keeps AppError as is', () => {
    expect(toAppError(new TypeError('Failed to fetch')).code).toBe('network');
    expect(toAppError({ name: 'FunctionsFetchError', message: 'Failed to send a request' }).code).toBe('network');
    expect(toAppError({ name: 'FunctionsRelayError', message: 'Relay Error' }).code).toBe('function_unavailable');
    const original = new AppError('backend_disabled');
    expect(toAppError(original)).toBe(original);
    expect(toAppError(undefined).code).toBe('unknown');
    expect(errorMessage(new Error('internal stack trace'))).toBe(ERROR_MESSAGES.unknown);
  });

  // Same envelope as supabase/functions/_shared/http.ts (errorResponse)
  const functionFailure = (status: number, code: string, message = 'Mensagem da função.') => ({
    name: 'FunctionsHttpError',
    message: 'Edge Function returned a non-2xx status code',
    context: new Response(JSON.stringify({ ok: false, error: { code, message } }), { status }),
  });

  it('distinguishes a timed out function call from a network failure in the SDK', async () => {
    const failure = (name: string) => ({ name: 'FunctionsFetchError', context: new DOMException('Failed to fetch', name) });
    expect((await toAppErrorAsync(failure('AbortError'))).code).toBe('timeout');
    expect((await toAppErrorAsync(failure('TimeoutError'))).code).toBe('timeout');
    expect((await toAppErrorAsync(failure('NetworkError'))).code).toBe('network');
  });

  it('reads our code from the Edge Function error body { ok: false, error: { code, message } }', async () => {
    const cases: Array<[status: number, code: string, expected: string]> = [
      [403, 'not_allowed', 'not_allowed'],
      [400, 'confirmation_required', 'invalid_input'],
      [400, 'invalid_json', 'invalid_input'],
      [400, 'invalid_input', 'invalid_input'],
      [400, 'profile_incomplete', 'profile_incomplete'],
      [400, 'cpf_cnpj_required', 'cpf_cnpj_required'],
      [401, 'unauthorized', 'not_authenticated'],
      [401, 'invalid_token', 'not_authenticated'],
      [403, 'pro_required', 'pro_required'],
      [404, 'not_found', 'not_found'],
      [409, 'labor_lock', 'labor_lock'],
      [503, 'payments_not_configured', 'not_configured'],
      [503, 'assist_not_configured', 'not_configured'],
      [502, 'upstream_error', 'function_unavailable'],
      [503, 'provider_unavailable', 'provider_unavailable'],
      [429, 'provider_rate_limited', 'provider_rate_limited'],
      [504, 'provider_timeout', 'provider_timeout'],
      [504, 'upstream_timeout', 'timeout'],
      [500, 'internal', 'server_error'],
      [500, 'auth_delete_failed', 'auth_delete_failed'],
    ];
    for (const [status, code, expected] of cases) {
      expect((await toAppErrorAsync(functionFailure(status, code))).code, code).toBe(expected);
    }
    expect(ERROR_MESSAGES.not_configured).toMatch(/ainda não está disponível/);
  });

  it('translates the rules of the database and the conflicts of the Edge Functions that used to read as "duplicate"', async () => {
    for (const code of [
      'slug_taken', 'quote_items_invalid', 'checkin_window', 'booking_limit', 'request_limit',
      'availability_limit', 'availability_overlap', 'offer_limit', 'free_proposal_limit',
    ]) {
      const error = toAppError({ code: 'P0001', message: code });
      expect(error.code, code).toBe(code);
      expect(error.message, code).not.toContain(code);
    }
    const conflicts = [
      'already_subscribed', 'no_subscription', 'provider_payment_account_missing', 'payment_key_missing',
      'booking_not_chargeable', 'quote_not_accepted', 'already_paid', 'booking_not_canceled',
    ];
    for (const code of conflicts) {
      const error = await toAppErrorAsync(functionFailure(409, code));
      expect(error.code, code).toBe(code);
      expect(error.message, code).toMatch(/\S{3,}/);
      expect(error.message, code).not.toContain(code);
    }
    // converted before its response was read: the async variant still finds the code
    const early = toAppError(functionFailure(409, 'already_paid'));
    expect(early.code).toBe('unknown');
    expect((await toAppErrorAsync(early)).code).toBe('already_paid');
  });

  it('translates the rules of the limits of November into the sentence the user can act on', () => {
    const cases: Array<[code: string, sentence: RegExp]> = [
      ['shift_too_long', /^Um plantão dura no máximo 60 dias corridos\./],
      ['offer_declined', /^Este cuidador recusou este plantão e não pode ser convidado de novo\./],
      ['household_has_shifts', /^Esta casa tem plantões e não pode ser apagada\. Se não vai mais usar a casa, basta não criar novos plantões nela\./],
      ['client_has_history', /^Este cliente tem atendimentos ou orçamentos e não pode ser apagado da lista\. O histórico precisa ficar\./],
      ['cpf_cnpj_invalid', /^CPF ou CNPJ inválido\. Confira os números\./],
      ['quote_daily_limit', /^Você já criou o máximo de 30 orçamentos hoje\. O limite renova à meia-noite/],
      ['request_daily_limit', /^Você já criou o máximo de 20 pedidos hoje, e pedidos cancelados também contam\. O limite renova à meia-noite/],
      ['consent_daily_limit', /^Você já registrou o máximo de 20 consentimentos desta finalidade hoje\. O limite renova à meia-noite/],
      ['quote_items_invalid', /descrição de até 500 caracteres/],
      ['data_request_limit', /^Você já tem solicitações pendentes deste tipo\. Aguarde a resolução antes de pedir outra\./],
      ['storage_not_empty', /arquivos enviados na sua conta/],
      ['request_limit', /^Você já tem 5 pedidos abertos\. Aguarde uma resposta ou o vencimento de um deles para criar outro\./],
      ['booking_limit', /pedidos cancelados com ele contam por 24 horas\./],
      ['availability_limit', /^Você já tem o máximo de 50 janelas de horário\./],
      ['availability_overlap', /^Este horário se sobrepõe a outro do mesmo dia da semana\./],
      ['offer_limit', /Para convidar mais, crie outro plantão/],
    ];
    for (const [code, sentence] of cases) {
      const error = toAppError({ code: 'P0001', message: code, details: null, hint: null });
      expect(error.code, code).toBe(code);
      expect(error.message, code).toMatch(sentence);
      expect(error.message, code).not.toContain(code);
    }
  });

  it('does not tell the client to cancel a request, since the client screens have no button for it', () => {
    expect(ERROR_MESSAGES.request_limit).not.toMatch(/cancele/i);
  });

  it('falls back to the HTTP status for unknown codes or bodies that are not JSON', async () => {
    expect((await toAppErrorAsync(functionFailure(409, 'some_new_conflict'))).code).toBe('duplicate');
    const plain = await toAppErrorAsync({ name: 'FunctionsHttpError', message: 'non-2xx', context: new Response('oops', { status: 503 }) });
    expect(plain.code).toBe('function_unavailable');
  });

  it('reads the error object of a 2xx { ok: false } answer', () => {
    expect(toAppError({ error: { code: 'quote_expired', message: 'x' } }).code).toBe('quote_expired');
    expect(toAppError({ error: { code: 'payments_not_configured', message: 'x' } }).code).toBe('not_configured');
  });

  it('never shows the raw error text', () => {
    const error = toAppError({ code: 'XX000', message: 'relation "requests" does not exist' });
    expect(error.message).toBe(ERROR_MESSAGES.unknown);
    expect(error.detail).toBe('relation "requests" does not exist');
  });
});
