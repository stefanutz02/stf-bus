import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Activity, AlertTriangle, ChevronRight, Gauge, MonitorSmartphone, Radio, TrafficCone } from 'lucide-react';
import type { VehicleLiveDto } from '@stfbus/shared';
import { useFetch } from '../lib/useFetch';
import { useNetwork, useNow, useSystem, useVehicles } from '../lib/realtime';
import { fmtDelay, fmtTime, timeAgo } from '../lib/format';
import { MapView } from '../components/map/MapView';
import { RoutesLayer, StopsLayer } from '../components/map/layers';
import { VehiclesLayer } from '../components/map/VehiclesLayer';
import { LineChip } from '../components/brand';
import { useReports, VerdictBadge } from './ReportsPage';
import type { KioskRow } from './KiosksPage';
import clsx from '../lib/clsx';

/** Dispeceratul: harta live, întârzieri, rapoarte, ecrane, trafic */
export function DashboardPage() {
  const net = useNetwork();
  const vehicles = useVehicles();
  const system = useSystem();
  const { now } = useNow();
  const { data: reports } = useReports();
  const { data: kiosks } = useFetch<KioskRow[]>('/api/kiosks');
  const [focus, setFocus] = useState<VehicleLiveDto | null>(null);

  const onRoute = vehicles.filter((v) => v.variantId != null);
  const delayed = useMemo(() => [...onRoute].filter((v) => v.delayS != null).sort((a, b) => (b.delayS ?? 0) - (a.delayS ?? 0)), [onRoute]);
  const avgDelay = delayed.length ? delayed.reduce((s, v) => s + (v.delayS ?? 0), 0) / delayed.length : null;
  const kOnline = kiosks?.filter((k) => k.online).length ?? 0;
  const kActive = kiosks?.filter((k) => !k.revokedAt).length ?? 0;
  const traffic = system?.traffic;
  const sim = system?.sim;
  const alerts = reports?.aggregates.filter((a) => a.alert).length ?? 0;

  return (
    <div className="grid h-dvh grid-cols-[1fr_380px]">
      <div className="relative min-w-0">
        <MapView className="absolute inset-0" zoom={13.5}>
          {net && <RoutesLayer variants={net.variants} lines={net.lines} />}
          {net && <StopsLayer stops={net.stops} labels={false} minzoom={14} />}
          <VehiclesLayer vehicles={vehicles} onClick={setFocus} highlightLineId={focus?.lineId ?? null} />
        </MapView>
        <div className="pointer-events-none absolute left-4 top-4 grid grid-cols-4 gap-2">
          <Stat icon={<Radio size={16} />} label="Autobuze live" value={`${onRoute.length}`} sub={`${vehicles.length} cu GPS`} />
          <Stat icon={<Activity size={16} />} label="Întârziere medie" value={avgDelay == null ? '—' : fmtDelay(avgDelay) ?? '—'} tone={avgDelay != null && avgDelay > 180 ? 'bad' : undefined} />
          <Stat icon={<MonitorSmartphone size={16} />} label="Ecrane online" value={`${kOnline}/${kActive}`} tone={kActive > 0 && kOnline < kActive ? 'bad' : undefined} />
          <Stat icon={<AlertTriangle size={16} />} label="Alerte „nu a venit”" value={`${alerts}`} tone={alerts > 0 ? 'bad' : undefined} />
        </div>
        {focus && (
          <div className="absolute bottom-4 left-4 flex items-center gap-3 rounded-xl bg-hartie px-4 py-3 shadow-float">
            {focus.lineCode && <LineChip code={focus.lineCode} color={focus.color ?? '#14202B'} />}
            <div>
              <div className="font-semibold">Autobuzul {focus.fleetNumber} {focus.headsign && `spre ${focus.headsign}`}</div>
              <div className="text-sm text-piatra">{vehicles.find((v) => v.vehicleId === focus.vehicleId)?.speedKmh ?? 0} km/h · {fmtDelay(focus.delayS) ?? 'fără orar'}</div>
            </div>
            <button className="ml-2 text-sm text-piatra underline" onClick={() => setFocus(null)}>închide</button>
          </div>
        )}
      </div>

      <aside className="overflow-y-auto border-l border-linie bg-hartie">
        <div className="border-b border-linie p-5">
          <div className="flex items-baseline justify-between">
            <h1 className="display text-2xl font-extrabold">Dispecerat</h1>
            <span className="display-narrow nums text-2xl font-black">{fmtTime(now)}</span>
          </div>
          {sim && (
            <Link to="/admin/simulator" className="mt-2 flex items-center gap-2 text-sm text-piatra hover:text-granit">
              <Gauge size={15} /> Simulator: {sim.state === 'running' ? `rulează${sim.speed > 1 ? ` ${sim.speed}×` : ''}` : sim.state === 'paused' ? 'pe pauză' : 'oprit'} · {sim.activeTrips} curse
              <ChevronRight size={14} />
            </Link>
          )}
        </div>

        {net && <SetupChecklist hasLines={net.lines.length > 0} hasStops={net.stops.length > 0} hasRoutes={net.variants.length > 0} hasBuses={(sim?.vehicles ?? 0) > 0} />}

        <Section title="Trafic" icon={<TrafficCone size={16} />}>
          {traffic && (
            <div className={clsx('rounded-lg p-3 text-sm', traffic.live ? 'bg-brad/10' : 'bg-santier/30')}>
              <div className="flex items-center gap-2 font-semibold">
                <span className={clsx('size-2.5 rounded-full', traffic.live ? 'live-dot bg-brad-viu' : 'bg-piatra-2')} />
                {traffic.live ? `Live · ${traffic.provider}` : 'Estimare fără trafic live'}
              </div>
              <p className="mt-1 text-piatra">{traffic.message}</p>
              {traffic.configured && (
                <p className="nums mt-1 text-xs text-piatra">
                  {traffic.requestsToday}/{traffic.dailyBudget} cereri azi · {traffic.sampledPoints} puncte · {traffic.incidents} incidente
                </p>
              )}
            </div>
          )}
        </Section>

        <Section title="Cele mai mari întârzieri" icon={<Activity size={16} />}>
          {delayed.length === 0 && <p className="text-sm text-piatra">Niciun autobuz cu cursă potrivită pe orar acum.</p>}
          {delayed.slice(0, 6).map((v) => (
            <button key={v.vehicleId} onClick={() => setFocus(v)} className="flex w-full items-center gap-3 py-1.5 text-left">
              {v.lineCode && <LineChip code={v.lineCode} color={v.color ?? '#14202B'} size="sm" />}
              <span className="min-w-0 flex-1 truncate text-sm">{v.fleetNumber} · spre {v.headsign}</span>
              <span className={clsx('nums text-sm font-bold', (v.delayS ?? 0) > 180 ? 'text-caramida' : 'text-piatra')}>{fmtDelay(v.delayS)}</span>
            </button>
          ))}
        </Section>

        <Section title="Semnalări recente" icon={<AlertTriangle size={16} />} link="/admin/rapoarte">
          {reports?.reports.length === 0 && <p className="text-sm text-piatra">Nicio semnalare în ultimele 24 de ore.</p>}
          {reports?.reports.slice(0, 5).map((r) => (
            <div key={r.id} className="py-1.5">
              <div className="flex items-center gap-2 text-sm">
                <LineChip code={r.lineCode} color={r.color} size="sm" />
                <span className="min-w-0 flex-1 truncate font-semibold">{r.stopName}</span>
                <span className="text-xs text-piatra">{timeAgo(r.createdAt, now)}</span>
              </div>
              <div className="mt-0.5 pl-11"><VerdictBadge v={r.gpsVerdict} /></div>
            </div>
          ))}
        </Section>

        <Section title="Ecrane din stații" icon={<MonitorSmartphone size={16} />} link="/admin/kiosk">
          {kiosks?.filter((k) => !k.revokedAt).length === 0 && <p className="text-sm text-piatra">Niciun ecran configurat.</p>}
          {kiosks?.filter((k) => !k.revokedAt).slice(0, 6).map((k) => (
            <div key={k.id} className="flex items-center gap-2 py-1 text-sm">
              <span className={clsx('size-2.5 rounded-full', k.online ? 'bg-brad-viu' : 'bg-caramida')} />
              <span className="min-w-0 flex-1 truncate">{k.stopName}</span>
              <span className="text-xs text-piatra">{k.online ? 'online' : timeAgo(k.lastHeartbeatAt)}</span>
            </div>
          ))}
        </Section>
      </aside>
    </div>
  );
}

/** Pașii de pornire, cât timp rețeaua e incompletă (baza pornește goală) */
function SetupChecklist({ hasLines, hasStops, hasRoutes, hasBuses }: { hasLines: boolean; hasStops: boolean; hasRoutes: boolean; hasBuses: boolean }) {
  if (hasLines && hasStops && hasRoutes && hasBuses) return null;
  const steps = [
    { done: hasLines, label: 'Adaugă liniile și culorile lor', to: '/admin/linii' },
    { done: hasStops, label: 'Pune stațiile pe hartă', to: '/admin/statii' },
    { done: hasRoutes, label: 'Construiește și activează traseele', to: '/admin/trasee' },
    { done: false, label: 'Completează orarele', to: '/admin/orare' },
    { done: hasBuses, label: 'Adaugă autobuze pe linii', to: '/admin/autobuze' },
  ];
  return (
    <section className="border-b border-linie bg-santier/20 px-5 py-4">
      <h2 className="font-bold">Pornire</h2>
      <p className="mt-0.5 text-sm text-piatra">Simulatorul pornește autobuzele imediat ce există trasee active, orare și autobuze.</p>
      <ol className="mt-3 space-y-1.5">
        {steps.map((s, i) => (
          <li key={s.to}>
            <Link to={s.to} className="flex items-center gap-2.5 text-sm">
              <span className={clsx('flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold', s.done ? 'bg-brad text-white' : 'border-2 border-granit/30')}>
                {s.done ? '✓' : i + 1}
              </span>
              <span className={clsx(s.done && 'text-piatra line-through')}>{s.label}</span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Stat({ icon, label, value, sub, tone }: { icon: React.ReactNode; label: string; value: string; sub?: string; tone?: 'bad' }) {
  return (
    <div className="pointer-events-auto min-w-36 rounded-xl bg-hartie px-3.5 py-2.5 shadow-float">
      <div className="flex items-center gap-1.5 text-xs text-piatra">{icon}{label}</div>
      <div className={clsx('display nums text-2xl font-black', tone === 'bad' && 'text-caramida')}>{value}</div>
      {sub && <div className="text-xs text-piatra">{sub}</div>}
    </div>
  );
}

function Section({ title, icon, link, children }: { title: string; icon: React.ReactNode; link?: string; children: React.ReactNode }) {
  return (
    <section className="border-b border-linie px-5 py-4">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-bold">{icon}{title}</h2>
        {link && <Link to={link} className="flex items-center text-sm text-piatra hover:text-granit">toate <ChevronRight size={14} /></Link>}
      </div>
      {children}
    </section>
  );
}
