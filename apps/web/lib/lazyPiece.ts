import { createElement, lazy, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { captureError } from './observability';

/**
 * A piece of a screen that loads later. When its file does not arrive, `instead` takes its place, never the error screen
 * (as a function, it gets the props of the piece and a way to ask for the file again). React keeps the first answer of `lazy` for good, so what takes its
 * place asks for the file again each time it opens.
 */
export const lazyPiece = <P extends object>(load: () => Promise<{ default: ComponentType<P> }>, instead: ReactNode | ((props: P, retry: () => void) => ReactNode) = null) => {
  const Instead = (props: P): ReactNode => {
    const [piece, setPiece] = useState<{ default: ComponentType<P> }>();
    const ask = () => void load().then(setPiece, () => undefined);
    useEffect(ask, []);
    if (piece) return createElement(piece.default, props);
    return typeof instead === 'function' ? instead(props, ask) : instead;
  };
  return lazy(() =>
    load().catch((error: unknown): { default: ComponentType<P> } => {
      captureError(error);
      return { default: Instead };
    }),
  );
};
