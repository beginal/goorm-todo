import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';

interface Props {
  anchor: HTMLElement;
  onClose: () => void;
  onSelect: (colorVar: string) => void;
  selected?: string | null;
}

export function TagColorPicker({ anchor, onClose, onSelect, selected }: Props) {
  const colors = useMemo(() => Array.from({ length: 10 }, (_, i) => `--tag-${i}`), []);
  const [position, setPosition] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  useEffect(() => {
    const rect = anchor.getBoundingClientRect();
    const approxWidth = 220;
    const approxHeight = 120;

    const preferredTop = rect.bottom + 8;
    const preferredLeft = rect.left;

    const top =
      preferredTop + approxHeight > window.innerHeight
        ? Math.max(8, rect.top - approxHeight - 8)
        : Math.max(8, preferredTop);
    const left = Math.min(Math.max(8, preferredLeft), window.innerWidth - approxWidth - 8);

    setPosition({ top, left });
  }, [anchor]);

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div
        className="fixed z-50 border border-border bg-background shadow-lg rounded-lg p-2 grid grid-cols-5 gap-2 w-[220px] animate-in fade-in zoom-in-95 duration-100"
        style={{ top: position.top, left: position.left }}
      >
        {colors.map((c) => (
          <button
            key={c}
            className={clsx(
              'w-7 h-7 rounded-full border border-transparent hover:scale-110 transition-transform cursor-pointer',
              selected === c && 'ring-2 ring-primary ring-offset-2 ring-offset-background'
            )}
            style={{ backgroundColor: `var(${c})` }}
            onClick={() => onSelect(c)}
            title={c}
          />
        ))}
      </div>
    </>
  );
}

