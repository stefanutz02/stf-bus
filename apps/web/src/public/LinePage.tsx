import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArrowLeft, Bus, Star } from 'lucide-react';
import type { DayType, Direction, LngLat } from '@stfbus/shared';
import { DAY_TYPE_LABEL, dayTypeOf, readableTextOn } from '@stfbus/shared';
import { useFetch } from '../lib/useFetch';
import { useNetwork, useNow, useVehicles } from '../lib/realtime';
import { useFavorites } from '../lib/favorites';
import { fmtDelay } from '../lib/format';
import { MapView } from '../components/map/MapView';
import { FitBounds, RoutesLayer, StopsLayer } from '../components/map/layers';
import { VehiclesLayer } from '../components/map/VehiclesLayer';
import { LineChip } from '../components/brand';
import clsx from '../lib/clsx';

interface TimetableRow { direction: Direction; dayType: DayType; departures: string[] }

export function LinePage() {
  const id = Number(useParams().id);
  const net = useNetwork();
  const vehicles = useVehicles();
  const { now } = useNow(30_000);
  const fav = useFavorites();
  const [dir, setDir] = useState<Direction>('OUTBOUND');
  const [day, setDay] = useState<DayType>(() => dayTypeOf(new Date()));
  const { data: timetables } = useFetch<TimetableRow[]>(`/api/lines/${id}/timetables`, 'none');

  const line = net?.lines.find((l) => l.id === id);
  const variants = useMemo(() => net?.variants.filter((v) => v.lineId === id) ?? [], [net, id]);
  const v = variants.find((x) => x.direction === dir) ?? variants[0];
  const color = line && v ? (v.direction === 'OUTBOUND' ? line.colorOutbound : line.colorInbound) : '#14202B';
  const stopMap = useMemo(() => new Map((net?.stops ?? []).map((s) => [s.id, s])), [net]);
  const lineVehicles = vehicles.filter((x) => x.lineId === id);
  const onVariant = lineVehicles.filter((x) => x.variantId === v?.id && x.progressM != null);

  if (!net) return null;
  if (!line) return <p className="p-6">Linia nu există sau nu este activă.</p>;
  const deps = timetables?.find((t) => t.direction === (v?.direction ?? dir) && t.dayType === day)?.departures ?? [];
  // Map păstrează ordinea orelor („05” înainte de „10”; un obiect ar sorta cheile numerice)
  const byHour = deps.reduce((m, d) => m.set(d.slice(0, 2), [...(m.get(d.slice(0, 2)) ?? []), d.slice(3)]), new Map<string, string[]>());
  const nowHH = new Date(now).toLocaleTimeString('ro-RO', { hour: '2-digit', timeZone: 'Europe/Bucharest' }).slice(0, 2);

  return (
    <div className="mx-auto max-w-5xl pb-10 md:grid md:grid-cols-[1fr_1fr] md:gap-6 md:p-5">
      <div>
        <div className="flex items-center gap-3 px-4 pt-4 md:px-0">
          <Link to="/" className="flex size-10 items-center justify-center rounded-full bg-hartie" aria-label="Înapoi"><ArrowLeft size={20} /></Link>
          <LineChip code={line.code} color={color} size="lg" />
          <h1 className="display min-w-0 flex-1 text-xl font-extrabold leading-tight">{line.name}</h1>
          <button onClick={() => fav.toggleLine(id)} className="flex size-11 items-center justify-center rounded-xl bg-hartie" aria-label="Favorite">
            <Star size={22} className={fav.isLine(id) ? 'fill-santier text-granit' : 'text-piatra'} />
          </button>
        </div>

        <div className="mx-4 mt-4 grid grid-cols-2 gap-1 rounded-xl bg-hartie p-1 md:mx-0">
          {variants
            .slice()
            .sort((a, b) => a.direction.localeCompare(b.direction) * -1)
            .map((x) => {
              const c = x.direction === 'OUTBOUND' ? line.colorOutbound : line.colorInbound;
              const last = stopMap.get(x.stops[x.stops.length - 1]?.stopId);
              const active = x.id === v?.id;
              return (
                <button key={x.id} onClick={() => setDir(x.direction)} className={clsx('rounded-lg px-2 py-2 text-left text-sm font-semibold', !active && 'text-piatra')} style={active ? { background: c, color: readableTextOn(c) } : undefined}>
                  spre {last?.name ?? '—'}
                  {x.kind === 'DETOUR' && <span className="ml-1 rounded bg-santier px-1 text-xs text-granit">deviat</span>}
                </button>
              );
            })}
        </div>

        {v && (
          <ol className="mx-4 mt-4 rounded-2xl bg-hartie px-4 py-3 md:mx-0">
            {v.stops
              .filter((s) => !v.suspendedStopIds.includes(s.stopId))
              .map((s, i, arr) => {
                const st = stopMap.get(s.stopId);
                const next = arr[i + 1];
                const busesHere = onVariant.filter((x) => x.progressM! >= (s.distanceM ?? 0) && (!next || x.progressM! < (next.distanceM ?? Infinity)));
                return (
                  <li key={s.seq} className="relative flex min-h-12 gap-3">
                    <div className="relative flex w-5 shrink-0 justify-center">
                      {i < arr.length - 1 && <span className="absolute top-3 h-full w-1.5" style={{ background: color }} />}
                      <span className="relative z-[1] mt-2 size-4 rounded-full border-[3px] bg-white" style={{ borderColor: color }} />
                    </div>
                    <div className="min-w-0 flex-1 pb-2">
                      <Link to={`/statie/${s.stopId}`} className={clsx('block pt-1 font-semibold', (i === 0 || i === arr.length - 1) && 'display font-extrabold')}>
                        {st?.name}
                      </Link>
                      {busesHere.map((b) => (
                        <div key={b.vehicleId} className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-granit px-2.5 py-0.5 text-xs font-semibold text-white">
                          <Bus size={13} /> {b.fleetNumber} · {b.speedKmh} km/h {b.delayS != null && `· ${fmtDelay(b.delayS)}`}
                        </div>
                      ))}
                    </div>
                  </li>
                );
              })}
          </ol>
        )}
        {v && v.suspendedStopIds.length > 0 && (
          <p className="mx-4 mt-2 text-sm text-piatra md:mx-0">Ocolite din cauza devierii: {v.suspendedStopIds.map((sid) => stopMap.get(sid)?.name).filter(Boolean).join(', ')}.</p>
        )}
      </div>

      <div>
        <div className="relative mx-4 mt-4 h-72 overflow-hidden rounded-2xl md:mx-0 md:mt-0 md:h-96">
          <MapView className="absolute inset-0" zoom={13}>
            {v && <RoutesLayer variants={[v]} lines={[line]} />}
            {v && <StopsLayer stops={v.stops.map((s) => stopMap.get(s.stopId)!).filter(Boolean)} labels={false} />}
            <VehiclesLayer vehicles={lineVehicles} />
            <FitBounds points={(v?.geometry ?? []) as LngLat[]} fitKey={v?.id ?? 0} padding={30} />
          </MapView>
        </div>

        <section className="mx-4 mt-4 rounded-2xl bg-hartie p-4 md:mx-0">
          <h2 className="font-bold">Orar de plecare de la capăt</h2>
          <div className="mt-2 flex gap-1 overflow-x-auto">
            {(['WEEKDAY', 'SATURDAY', 'SUNDAY'] as DayType[]).map((t) => (
              <button key={t} onClick={() => setDay(t)} className={clsx('shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold', t === day ? 'bg-granit text-white' : 'bg-ceata')}>
                {DAY_TYPE_LABEL[t]}
              </button>
            ))}
          </div>
          {deps.length === 0 ? (
            <p className="mt-3 text-sm text-piatra">Nu există plecări în această zi.</p>
          ) : (
            <div className="mt-3 divide-y divide-linie">
              {[...byHour.entries()].map(([h, mins]) => (
                <div key={h} className={clsx('flex gap-4 py-1.5', h === nowHH && day === dayTypeOf(new Date(now)) && 'rounded bg-santier/25')}>
                  <span className="display nums w-8 text-lg font-extrabold">{h}</span>
                  <span className="nums flex flex-wrap gap-x-3 gap-y-0.5 pt-0.5 text-[0.95rem]">{mins.map((m) => <span key={m}>{m}</span>)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
