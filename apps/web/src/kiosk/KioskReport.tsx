import { ArrowLeft } from 'lucide-react';
import type { KioskMe } from './useKiosk';
import clsx from '../lib/clsx';

export function KioskSubHeader({ title, subtitle, night, onClose }: { title: string; subtitle?: string; night: boolean; onClose: () => void }) {
  return (
    <header className={clsx('flex items-center gap-[1.2rem] px-[1.6rem] py-[1.4rem]', night ? 'bg-bistrita-2' : 'bg-hartie')}>
      <button onClick={onClose} className={clsx('flex size-[4.4rem] shrink-0 items-center justify-center rounded-[1rem]', night ? 'bg-white/10' : 'bg-ceata')} aria-label="Înapoi">
        <ArrowLeft className="size-[2.2rem]" strokeWidth={2.6} />
      </button>
      <div className="min-w-0">
        <h1 className="display truncate text-[1.85rem] font-black leading-tight">{title}</h1>
        {subtitle && <p className="truncate text-[1.15rem] opacity-70">{subtitle}</p>}
      </div>
    </header>
  );
}

/** Raportul „autobuzul nu a venit” – implementat în pasul dedicat */
export function KioskReport({ me, night, onClose }: { me: KioskMe; night: boolean; onClose: () => void }) {
  return (
    <>
      <KioskSubHeader title="Autobuzul nu a venit" subtitle={me.stop.name} night={night} onClose={onClose} />
      <div className="flex-1 p-[2.2rem] text-[1.5rem] opacity-70">În curând.</div>
    </>
  );
}
