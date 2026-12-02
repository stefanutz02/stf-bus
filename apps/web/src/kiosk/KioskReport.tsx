import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { readableTextOn } from '@stfbus/shared';
import type { KioskMe } from './useKiosk';
import { useNow, useStopArrivals } from '../lib/realtime';
import { cooldownLeft, reportChoices, sendReport, type ReportChoice } from '../lib/report';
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

/** „Autobuzul nu a venit” – raport trimis dispeceratului, cu protecție la spam */
export function KioskReport({ me, night, onClose }: { me: KioskMe; night: boolean; onClose: () => void }) {
  const { data } = useStopArrivals(me.stop.id, 'kiosk');
  const { now } = useNow();
  const [sent, setSent] = useState<ReportChoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const choices = reportChoices(data, now);

  useEffect(() => {
    if (!sent) return;
    const t = setTimeout(onClose, 7000);
    return () => clearTimeout(t);
  }, [sent, onClose]);

  const send = async (c: ReportChoice) => {
    setBusy(true);
    setError(null);
    try {
      await sendReport(me.stop.id, c, 'kiosk');
      setSent(c);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-[3rem] text-center">
        <CheckCircle2 className={clsx('size-[7rem]', night ? 'text-brad-viu' : 'text-brad')} strokeWidth={2.2} />
        <h1 className="display mt-[1.6rem] text-[2.6rem] font-black">Mulțumim!</h1>
        <p className="mt-[0.8rem] text-[1.5rem] opacity-80">
          Am trimis dispeceratului că linia <b>{sent.lineCode}</b> spre {sent.headsign} nu a venit în stația {me.stop.name}.
        </p>
        <button onClick={onClose} className={clsx('mt-[2.4rem] h-[4.4rem] rounded-[1rem] px-[2.4rem] text-[1.4rem] font-bold', night ? 'bg-white/12' : 'bg-hartie')}>
          Înapoi la sosiri
        </button>
      </div>
    );
  }

  return (
    <>
      <KioskSubHeader title="Autobuzul nu a venit" subtitle={me.stop.name} night={night} onClose={onClose} />
      <div className="min-h-0 flex-1 overflow-y-auto px-[1.8rem] py-[1.4rem]">
        <p className="text-[1.45rem]">Ce linie așteptai? Raportul ajunge la dispecerat și e verificat cu poziția GPS a autobuzelor.</p>
        {error && <p className="mt-[1rem] rounded-[0.8rem] bg-caramida/20 p-[1rem] text-[1.2rem] font-semibold">{error}</p>}
        <div className="mt-[1.4rem] space-y-[0.8rem]">
          {choices.map((c) => {
            const left = cooldownLeft(me.stop.id, c.lineId);
            return (
              <button
                key={c.key}
                disabled={busy || left > 0}
                onClick={() => send(c)}
                className={clsx('flex h-[6rem] w-full items-center gap-[1.2rem] rounded-[1rem] px-[1.2rem] text-left disabled:opacity-45', night ? 'bg-white/8' : 'bg-hartie')}
              >
                <span className="display flex h-[4rem] min-w-[5.6rem] items-center justify-center rounded-[0.6rem] px-[0.6rem] text-[1.6rem] font-black" style={{ background: c.color, color: readableTextOn(c.color) }}>
                  {c.lineCode}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[1.6rem] font-bold">spre {c.headsign}</span>
                  {left > 0 && <span className="block text-[1.1rem] opacity-70">Semnalat deja. Poți raporta din nou peste {left} min.</span>}
                </span>
              </button>
            );
          })}
          {data && choices.length === 0 && <p className="text-[1.3rem] opacity-70">Nicio linie programată acum în această stație.</p>}
        </div>
      </div>
    </>
  );
}
