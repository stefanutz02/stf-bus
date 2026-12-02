import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Moon, Search, Sun, TriangleAlert, WifiOff, MessageSquareWarning, Construction } from 'lucide-react';
import type { ArrivalDto, StopArrivalsDto } from '@stfbus/shared';
import { readableTextOn } from '@stfbus/shared';
import { useConnected, useNow, useStopArrivals } from '../lib/realtime';
import { api } from '../lib/api';
import { fmtTime } from '../lib/format';
import { LiveBadge, LogoMark } from '../components/brand';
import { cacheArrivals, useIdleReset, useKioskIdentity, useKioskMode, useKioskScale, useNightMode, type KioskMe } from './useKiosk';
import { KioskPlanner } from './KioskPlanner';
import { KioskReport } from './KioskReport';
import clsx from '../lib/clsx';

type View = 'home' | 'plan' | 'report';

export function KioskScreen() {
  useKioskScale();
  useKioskMode();
  const { me, state } = useKioskIdentity();
  const { now, speed } = useNow();
  const autoNight = useNightMode(me?.stop.lat, me?.stop.lng, now);
  // ?tema=zi / ?tema=noapte forțează modul (pentru prezentări și verificări); implicit după apus
  const forced = new URLSearchParams(window.location.search).get('tema');
  const night = forced === 'zi' ? false : forced === 'noapte' ? true : autoNight;
  const [view, setView] = useState<View>('home');
  const [viewKey, setViewKey] = useState(0);
  useIdleReset(60_000, () => {
    setView('home');
    setViewKey((k) => k + 1);
  });

  if (state === 'unconfigured') return <KioskMessage title="Ecran neconfigurat" text="Un administrator trebuie să aleagă stația pentru acest ecran." action={<Link to="/kiosk/setup" className="underline">Configurează ecranul</Link>} />;
  if (state === 'revoked') return <KioskMessage title="Ecran dezactivat" text="Acest ecran a fost revocat din administrare. Contactează operatorul pentru reconfigurare." action={<Link to="/kiosk/setup" className="underline">Reconfigurează</Link>} />;
  if (!me) return <KioskMessage title="Se pornește…" text="Se conectează la server." />;

  return (
    <div className={clsx('min-h-dvh select-none', night ? 'dark bg-[#081520]' : 'bg-ceata-2')}>
      <div
        className={clsx('relative mx-auto flex h-dvh flex-col overflow-hidden', night ? 'bg-bistrita text-white' : 'bg-ceata text-granit')}
        style={{ width: 'min(100vw, calc(100dvh * 9 / 16))' }}
      >
        {view === 'home' && <Home me={me} now={now} night={night} offline={state === 'offline'} speed={speed} onPlan={() => setView('plan')} onReport={() => setView('report')} />}
        {view === 'plan' && <KioskPlanner key={viewKey} me={me} night={night} onClose={() => setView('home')} />}
        {view === 'report' && <KioskReport key={viewKey} me={me} night={night} onClose={() => setView('home')} />}
      </div>
    </div>
  );
}

function Home({ me, now, night, offline, speed, onPlan, onReport }: { me: KioskMe; now: number; night: boolean; offline: boolean; speed: number; onPlan: () => void; onReport: () => void }) {
  const { data: live, updatedAt } = useStopArrivals(me.stop.id, 'kiosk');
  const connected = useConnected();
  const data = useMemo(() => cacheArrivals(live), [live]);
  const stale = !connected || offline || (updatedAt > 0 && Date.now() - updatedAt > 60e3);
  const arrivals = (data?.arrivals ?? []).filter((a) => Date.parse(a.etaAt) > now - 30e3).slice(0, 8);

  return (
    <>
      <header className={clsx('px-[2.2rem] pb-[1.6rem] pt-[2rem]', night ? 'bg-bistrita-2' : 'bg-hartie')}>
        <div className="flex items-start justify-between gap-6">
          <div className="min-w-0">
            <div className="flex items-center gap-[0.6rem] text-[1.05rem] opacity-70">
              <LogoMark size={28} className="shrink-0" />
              <span>Stația {me.stop.code}</span>
            </div>
            <h1 className={clsx('display mt-[0.5rem] font-black leading-[0.98]', me.stop.name.length > 16 ? 'text-[2.5rem]' : 'text-[3.1rem]')}>{me.stop.name}</h1>
          </div>
          <div className="shrink-0 text-right">
            <div className="display-narrow nums text-[4.4rem] font-black leading-none">{fmtTime(now)}</div>
            <Weather lat={me.stop.lat} lng={me.stop.lng} night={night} />
          </div>
        </div>
        {me.lines.length > 0 && (
          <div className="mt-[1.1rem] flex flex-wrap gap-[0.5rem]">
            {me.lines.map((l) => (
              <span key={l.id} className="display inline-flex h-[2.2rem] min-w-[3.4rem] items-center justify-center rounded-[0.45rem] px-[0.6rem] text-[1.25rem] font-black" style={{ background: l.color, color: readableTextOn(l.color) }}>
                {l.code}
              </span>
            ))}
          </div>
        )}
      </header>

      {data?.detours.map((d) => (
        <div key={d.variantId} className="flex items-stretch bg-santier text-granit">
          <div className="hazard-edge w-[1.1rem] shrink-0" />
          <div className="flex items-start gap-[1rem] px-[1.6rem] py-[1.1rem]">
            <Construction className="mt-[0.2rem] size-[2rem] shrink-0" />
            <p className="text-[1.3rem] leading-snug">
              <b>Linia {d.lineCode} circulă deviat</b>
              {d.reason && ` – ${d.reason}`}
              {d.validTo && `, până la ${fmtTime(d.validTo)}`}.
              {d.stopSuspended && <b> Nu oprește în această stație.</b>}
            </p>
          </div>
        </div>
      ))}

      {stale && (
        <div className={clsx('flex items-center gap-[0.8rem] px-[2.2rem] py-[0.7rem] text-[1.05rem] font-semibold', night ? 'bg-caramida/30' : 'bg-caramida/12 text-caramida')}>
          <WifiOff className="size-[1.4rem]" />
          Fără conexiune – afișăm ultimele date{updatedAt ? ` (${fmtTime(updatedAt)})` : ''}. Se reîncearcă automat.
        </div>
      )}

      <section className="flex min-h-0 flex-1 flex-col px-[2.2rem] pt-[1.4rem]">
        <h2 className="text-[1.15rem] font-semibold opacity-65">Următoarele sosiri</h2>
        <ol className="mt-[0.4rem] min-h-0 flex-1 overflow-hidden">
          {arrivals.map((a, i) => (
            <ArrivalRow key={a.key} a={a} now={now} night={night} first={i === 0} />
          ))}
          {data && arrivals.length === 0 && (
            <li className="py-[3rem] text-[1.6rem] opacity-70">Nicio sosire în următoarele două ore.</li>
          )}
        </ol>
      </section>

      <footer className="space-y-[0.9rem] px-[2.2rem] pb-[1.6rem] pt-[1rem]">
        <button onClick={onPlan} className="flex h-[5.2rem] w-full items-center gap-[1.1rem] rounded-[1.1rem] bg-santier px-[1.6rem] text-left text-granit shadow-[inset_0_-0.3rem_0_rgb(0_0_0/0.15)] active:translate-y-[2px]">
          <Search className="size-[2.1rem] shrink-0" strokeWidth={2.6} />
          <span className="display text-[1.75rem] font-black">Unde vrei să ajungi?</span>
        </button>
        <button onClick={onReport} className={clsx('flex h-[4.2rem] w-full items-center justify-center gap-[0.8rem] rounded-[1.1rem] border-[0.16rem] text-[1.35rem] font-bold active:translate-y-[2px]', night ? 'border-white/25' : 'border-granit/20 bg-hartie')}>
          <MessageSquareWarning className="size-[1.7rem]" /> Autobuzul nu a venit
        </button>
        <div className="flex items-center justify-between text-[0.95rem] opacity-60">
          <span>{data?.trafficLive ? 'Estimări cu trafic live' : 'Estimare fără trafic live'}</span>
          {speed > 1 ? <span>Simulare {speed}×</span> : <span>Se actualizează automat</span>}
        </div>
      </footer>
    </>
  );
}

function ArrivalRow({ a, now, night, first }: { a: ArrivalDto; now: number; night: boolean; first: boolean }) {
  const secs = Math.max(0, (Date.parse(a.etaAt) - now) / 1000);
  const mins = Math.round(secs / 60);
  const late = a.delayS != null && a.delayS >= 120;
  const showClock = mins >= 60;
  return (
    <li className={clsx('flex items-center gap-[1.1rem] border-b py-[0.75rem]', night ? 'border-white/10' : 'border-granit/10')}>
      <span
        className={clsx('display flex h-[3.9rem] min-w-[5.6rem] shrink-0 items-center justify-center rounded-[0.7rem] px-[0.6rem] font-black', a.lineCode.length > 3 ? 'text-[1.45rem]' : 'text-[2.2rem]')}
        style={{ background: a.color, color: readableTextOn(a.color), boxShadow: 'inset 0 -0.25rem 0 rgb(0 0 0 / 0.18)' }}
      >
        {a.lineCode}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[1.65rem] font-bold leading-tight">{a.headsign}</div>
        <div className="mt-[0.2rem] flex items-center gap-x-[0.9rem] whitespace-nowrap text-[1.05rem]">
          <LiveBadge live={a.live} dark={night} />
          {a.live && a.scheduledAt && <span className="opacity-70">orar {fmtTime(a.scheduledAt)}</span>}
          {late && <span className={clsx('font-bold', night ? 'text-[#FF8A6B]' : 'text-caramida')}>+{Math.round(a.delayS! / 60)} min</span>}
          {a.isDetour && <span className="rounded bg-santier px-[0.4rem] font-bold text-granit">deviat</span>}
        </div>
      </div>
      <div className="shrink-0 text-right">
        {secs < 45 ? (
          <span className={clsx('display text-[2.6rem] font-black', night ? 'text-santier' : 'text-brad')}>acum</span>
        ) : showClock ? (
          <span className="display-narrow nums text-[3rem] font-black">{fmtTime(a.etaAt)}</span>
        ) : (
          <span className="flex items-baseline gap-[0.3rem]">
            <span className={clsx('display-narrow nums font-black leading-none', first ? 'text-[4.3rem]' : 'text-[3.6rem]', first && night && 'text-santier')}>{mins}</span>
            <span className="text-[1.3rem] font-semibold opacity-70">min</span>
          </span>
        )}
      </div>
    </li>
  );
}

function Weather({ lat, lng, night }: { lat: number; lng: number; night: boolean }) {
  const [w, setW] = useState<{ temperatureC: number; code: number; isDay: boolean; label: string } | null>(null);
  useEffect(() => {
    const load = () => api.get<typeof w>(`/api/weather?lat=${lat}&lng=${lng}`, 'none').then(setW).catch(() => {});
    load();
    const t = setInterval(load, 15 * 60e3);
    return () => clearInterval(t);
  }, [lat, lng]);
  if (!w) return null;
  const c = w.code;
  const Icon =
    c === 0 ? (w.isDay ? Sun : Moon) : c <= 2 ? CloudSun : c === 3 ? Cloud : c <= 48 ? CloudFog : c >= 95 ? CloudLightning : (c >= 71 && c <= 77) || c === 85 || c === 86 ? CloudSnow : CloudRain;
  return (
    <div className={clsx('mt-[0.4rem] flex items-center justify-end gap-[0.5rem] text-[1.4rem] font-semibold', night ? 'text-white/80' : 'text-granit/75')} title={w.label}>
      <Icon className="size-[1.7rem]" />
      <span className="nums">{w.temperatureC}°</span>
    </div>
  );
}

function KioskMessage({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  useKioskScale();
  return (
    <div className="flex min-h-dvh items-center justify-center bg-bistrita p-[3rem] text-white">
      <div className="max-w-[40rem] text-center">
        <TriangleAlert className="mx-auto mb-[1.5rem] size-[4rem] text-santier" />
        <h1 className="display text-[2.8rem] font-black">{title}</h1>
        <p className="mt-[1rem] text-[1.4rem] text-white/75">{text}</p>
        {action && <div className="mt-[2rem] text-[1.2rem]">{action}</div>}
      </div>
    </div>
  );
}

export type { StopArrivalsDto };
