import { readableTextOn } from '@stfbus/shared';
import clsx from '../lib/clsx';

/** Semnul STFBus: un traseu în formă de S între două stații, pe o plăcuță */
export function LogoMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden>
      <rect width="48" height="48" rx="11" fill="#14202B" />
      <path
        d="M34 13H20.5a7 7 0 0 0 0 14h7a7 7 0 0 1 0 14H14"
        fill="none"
        stroke="#FFC930"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <circle cx="34" cy="13" r="4.2" fill="#fff" stroke="#14202B" strokeWidth="2" />
      <circle cx="14" cy="41" r="4.2" fill="#fff" stroke="#14202B" strokeWidth="2" />
    </svg>
  );
}

export function Logo({ dark = false, sub }: { dark?: boolean; sub?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark size={34} />
      <div className="leading-none">
        <div className={clsx('display text-[1.35rem] font-black', dark ? 'text-white' : 'text-granit')}>STFBus</div>
        {sub && <div className={clsx('mt-1 text-xs', dark ? 'text-white/60' : 'text-piatra')}>{sub}</div>}
      </div>
    </div>
  );
}

/**
 * Plăcuța de linie – elementul central al identității.
 * Codul liniei în Archivo lățit, pe culoarea sensului.
 */
export function LineChip({
  code,
  color,
  size = 'md',
  className,
  muted = false,
}: {
  code: string;
  color: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  muted?: boolean;
}) {
  const fg = readableTextOn(color);
  const sizes = {
    sm: 'h-6 min-w-9 px-1.5 text-[0.8rem] rounded-[0.35rem]',
    md: 'h-8 min-w-12 px-2 text-base rounded-plate',
    lg: 'h-12 min-w-17 px-3 text-2xl rounded-[0.6rem]',
    xl: 'h-[5.5rem] min-w-[8.5rem] px-4 text-[3.2rem] rounded-[0.9rem]',
  } as const;
  return (
    <span
      className={clsx(
        'display inline-flex shrink-0 items-center justify-center font-black leading-none',
        sizes[size],
        muted && 'opacity-45',
        className,
      )}
      style={{ background: color, color: fg, boxShadow: `inset 0 -3px 0 rgb(0 0 0 / 0.18)` }}
    >
      {code}
    </span>
  );
}

/** Indicator live (GPS) vs. din orar */
export function LiveBadge({ live, dark = false, label = true }: { live: boolean; dark?: boolean; label?: boolean }) {
  return live ? (
    <span className={clsx('inline-flex items-center gap-1.5 font-semibold', dark ? 'text-brad-viu' : 'text-brad')}>
      <span className="live-dot inline-block size-2.5 rounded-full bg-brad-viu" />
      {label && 'GPS'}
    </span>
  ) : (
    <span className={clsx('inline-flex items-center gap-1.5', dark ? 'text-white/55' : 'text-piatra')}>
      <span className={clsx('inline-block size-2.5 rounded-full border-2', dark ? 'border-white/45' : 'border-piatra-2')} />
      {label && 'din orar'}
    </span>
  );
}
