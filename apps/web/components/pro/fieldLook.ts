import { simpleInput } from '../ui/classes';

/** A field of a simple form: with a mistake its edge turns red, besides the sentence under it. */
export const fieldLook = (error: string | null | undefined): string => (error ? `${simpleInput} border-red-500` : simpleInput);
