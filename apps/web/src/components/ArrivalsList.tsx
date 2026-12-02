import { Construction } from 'lucide-react';
import type { StopArrivalsDto } from '@stfbus/shared';
import { fmtTime } from '../lib/format';
import { LineChip, LiveBadge } from './brand';
import clsx from '../lib/clsx';

/** Lista de sosiri pentru aplicația publică (aceleași date ca pe ecranul din stație) */
export function ArrivalsList({ data, now, limit = 10, compact = false }: { data: StopArrivalsDto | null; now: number; limit?: number; compact?: boolean }) {
  if (!data) return <p className="py-6 text-center text-piatra">Se încarcă sosirile…</p>;
  const list = data.arrivals.filter((a) => Date.parse(a.etaAt) > now - 30e3).slice(0, limit);
  return (
    <div>
      {data.detours.map((d) => (
        <div key={d.variantId} className="mb-2 flex gap-2.5 rounded-xl bg-santier px-3 py-2.5 text-sm text-granit">
          <Construction size={18} className="mt-0.5 shrink-0" />
          <p>
            <b>Linia {d.lineCode} circulă deviat</b>
            {d.reason && ` – ${d.reason}`}
            {d.validTo && `, până la ${fmtTime(d.validTo)}`}.{d.stopSuspended && <b> Nu oprește aici.</b>}
          </p>
        </div>
      ))}
      {list.length === 0 && <p className="py-6 text-center text-piatra">Nicio sosire în următoarele două ore.</p>}
      <ul>
        {list.map((a) => {
          const secs = Math.max(0, (Date.parse(a.etaAt) - now) / 1000);
          const mins = Math.round(secs / 60);
          return (
            <li key={a.key} className={clsx('flex items-center gap-3 border-b border-linie last:border-0', compact ? 'py-2' : 'py-2.5')}>
              <LineChip code={a.lineCode} color={a.color} size={compact ? 'sm' : 'md'} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold">{a.headsign}</div>
                <div className="flex items-center gap-2.5 whitespace-nowrap text-xs">
                  <LiveBadge live={a.live} />
                  {a.delayS != null && a.delayS >= 120 && <span className="font-bold text-caramida">+{Math.round(a.delayS / 60)} min</span>}
                  {a.isDetour && <span className="rounded bg-santier px-1 font-bold">deviat</span>}
                </div>
              </div>
              <div className="shrink-0 text-right">
                {secs < 45 ? (
                  <span className="display text-lg font-black text-brad">acum</span>
                ) : mins >= 60 ? (
                  <span className="display-narrow nums text-2xl font-black">{fmtTime(a.etaAt)}</span>
                ) : (
                  <span className="flex items-baseline gap-0.5">
                    <span className="display-narrow nums text-[1.75rem] font-black leading-none">{mins}</span>
                    <span className="text-xs font-semibold text-piatra">min</span>
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {!data.trafficLive && list.some((a) => a.live) && <p className="mt-2 text-xs text-piatra">Estimare fără trafic live.</p>}
    </div>
  );
}
