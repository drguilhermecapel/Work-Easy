import React, { ReactNode, useId, useRef } from 'react';

export interface TabItem {
  id: string;
  label: string;
  content: ReactNode;
}

/**
 * Tabs with the keyboard of the ARIA pattern (plan FD-06): only the chosen tab is in the Tab order, the arrows move
 * between tabs, Home and End go to the first and the last, and each panel is named by its tab.
 */
const Tabs: React.FC<{ label: string; items: readonly TabItem[]; value: string; onChange: (id: string) => void }> = ({
  label,
  items,
  value,
  onChange,
}) => {
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = Math.max(0, items.findIndex(item => item.id === value));

  const moveTo = (index: number) => {
    const next = (index + items.length) % items.length;
    onChange(items[next].id);
    refs.current[next]?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const keys: Record<string, number> = { ArrowRight: current + 1, ArrowLeft: current - 1, Home: 0, End: items.length - 1 };
    if (!(event.key in keys)) return;
    event.preventDefault();
    moveTo(keys[event.key]);
  };

  return (
    <div>
      <div role="tablist" aria-label={label} className="flex gap-1 border-b border-gray-200" onKeyDown={onKeyDown}>
        {items.map((item, index) => {
          const selected = index === current;
          return (
            <button
              key={item.id}
              ref={element => {
                refs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`${base}-aba-${item.id}`}
              aria-selected={selected}
              aria-controls={`${base}-painel-${item.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(item.id)}
              className={`min-h-12 flex-1 border-b-2 px-3 text-base ${
                selected ? 'border-primary font-bold text-primary' : 'border-transparent font-medium text-gray-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      {items.map((item, index) => (
        <div
          key={item.id}
          role="tabpanel"
          id={`${base}-painel-${item.id}`}
          aria-labelledby={`${base}-aba-${item.id}`}
          hidden={index !== current}
          tabIndex={0}
          className="pt-4"
        >
          {index === current && item.content}
        </div>
      ))}
    </div>
  );
};

export default Tabs;
