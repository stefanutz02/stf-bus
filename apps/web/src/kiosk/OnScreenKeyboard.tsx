import { Delete, Space } from 'lucide-react';
import clsx from '../lib/clsx';

const ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'ă'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', 'â', 'î', 'ș'],
];

/** Tastatură pe ecran, cu diacriticele românești, ținte de atingere mari */
export function OnScreenKeyboard({ onKey, onBackspace, onClear, night }: { onKey: (k: string) => void; onBackspace: () => void; onClear: () => void; night: boolean }) {
  const key = clsx(
    'flex h-[4.1rem] flex-1 items-center justify-center rounded-[0.6rem] text-[1.75rem] font-semibold active:scale-95 transition-transform',
    night ? 'bg-white/12 active:bg-white/25' : 'bg-hartie shadow-[inset_0_-0.18rem_0_rgb(20_32_43/0.12)] active:bg-ceata-2',
  );
  return (
    <div className={clsx('space-y-[0.45rem] px-[1rem] pb-[1.2rem] pt-[0.8rem]', night ? 'bg-black/25' : 'bg-ceata-2')}>
      {ROWS.map((row, r) => (
        <div key={r} className="flex gap-[0.45rem]">
          {row.map((k) => (
            <button key={k} className={key} onClick={() => onKey(k)}>
              {k}
            </button>
          ))}
        </div>
      ))}
      <div className="flex gap-[0.45rem]">
        <button className={clsx(key, 'flex-[1.4] text-[1.2rem]')} onClick={onClear}>Șterge tot</button>
        <button className={clsx(key, 'flex-[0.6]')} onClick={() => onKey('ț')}>ț</button>
        <button className={clsx(key, 'flex-[0.6]')} onClick={() => onKey('-')}>-</button>
        <button className={clsx(key, 'flex-[3]')} onClick={() => onKey(' ')} aria-label="Spațiu"><Space className="size-[1.8rem]" /></button>
        <button className={clsx(key, 'flex-[1.4]')} onClick={onBackspace} aria-label="Șterge"><Delete className="size-[1.9rem]" /></button>
      </div>
    </div>
  );
}
