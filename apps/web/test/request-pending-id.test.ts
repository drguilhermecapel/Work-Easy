import { beforeEach, describe, expect, it } from 'vitest';
import { clearPendingRequestId, pendingRequestId } from '../lib/requestDraft';

const answers = ['diarista', 'nb-1', 'Limpar a casa'];

describe('the id a request is sent with', () => {
  beforeEach(() => localStorage.clear());

  it('is the same for the same answers, and another for other answers', () => {
    const id = pendingRequestId('user-1', answers);
    expect(pendingRequestId('user-1', answers)).toBe(id);
    expect(pendingRequestId('user-1', ['diarista', 'nb-1', 'Passar roupa'])).not.toBe(id);
  });

  it('keeps no text of the request on the device, and leaves when it was sent', () => {
    const id = pendingRequestId('user-1', answers);
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/Limpar|diarista/);
    clearPendingRequestId('user-1', id);
    expect(localStorage).toHaveLength(0);
  });
});
