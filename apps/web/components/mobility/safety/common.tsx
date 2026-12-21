import { useSyncExternalStore, type ReactNode } from 'react';
import { activeUiSize, setUiSize, subscribeUiSize } from '../../../lib/uiSize';
import { label } from './state';
import { secondaryButton } from '../../admin/styles';

export function Options({ codes }: { codes: string[] }) {
  return (
    <>
      {codes.map((code) => (
        <option value={code} key={code}>
          {label(code)}
        </option>
      ))}
    </>
  );
}
export function TaskButton({
  children,
  onClick,
  disabled = false,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button type="button" className={secondaryButton} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}
/** The ride screens' own way to "Letras e botões maiores": the same switch as the footer (lib/uiSize.ts). */
export function RideDisplayMode() {
  const simple = useSyncExternalStore(subscribeUiSize, activeUiSize, () => 'normal' as const) === 'large';
  return (
    <div className="mx-auto max-w-3xl px-4 pt-3">
      <button aria-pressed={simple} type="button" className={secondaryButton} onClick={() => setUiSize(simple ? 'normal' : 'large')}>
        Modo simplificado {simple ? 'ativado' : 'desativado'}
      </button>
    </div>
  );
}
