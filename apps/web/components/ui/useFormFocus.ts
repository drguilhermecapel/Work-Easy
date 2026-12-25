import { useEffect, type RefObject } from 'react';

const WRONG = 'input[aria-invalid], select[aria-invalid], textarea[aria-invalid], button[aria-invalid], [aria-invalid] input';

/**
 * Where a form puts the person. Opened by a tap (`opened`), the keyboard comes without another one, what was there is
 * ready to be replaced and, on a small phone, the page goes up until the form is on the screen. Sent with something
 * missing (`attempts`), it goes to the first mistake, also when it is under "Mais opções", in the middle of the screen:
 * left to itself the browser stops at the edge, under the bar.
 */
export const useFormFocus = (form: RefObject<HTMLElement | null>, opened: boolean, attempts: number): void => {
  useEffect(() => {
    if (!opened) return;
    const field = form.current?.querySelector<HTMLInputElement>('input:not([type="radio"])');
    field?.focus({ preventScroll: true });
    field?.select();
    form.current?.scrollIntoView?.({ block: 'nearest' });
  }, [form, opened]);
  useEffect(() => {
    if (attempts === 0) return;
    const field = form.current?.querySelector<HTMLElement>(WRONG);
    const folded = field?.closest('details');
    if (folded) folded.open = true;
    field?.focus({ preventScroll: true });
    field?.scrollIntoView?.({ block: 'center' });
  }, [form, attempts]);
};
