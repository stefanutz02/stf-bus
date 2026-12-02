import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ChevronRight, Search, Star, X } from 'lucide-react';
import type { StopDto, VehicleLiveDto } from '@stfbus/shared';
import { useNetwork, useNow, useStopArrivals, useVehicles } from '../lib/realtime';
import { useFavorites } from '../lib/favorites';
import { fmtDelay } from '../lib/format';
import { MapView } from '../components/map/MapView';
import { RoutesLayer, StopsLayer } from '../components/map/layers';
import { VehiclesLayer } from '../components/map/VehiclesLayer';
import { LineChip, LiveBadge } from '../components/brand';
import { ArrivalsList } from '../components/ArrivalsList';
import clsx from '../lib/clsx';

/** Pagina principală: harta cu toate autobuzele în timp real */
export function MapHome() {
  const net = useNetwork();
  const vehicles = useVehicles();
  const nav = useNavigate();
  const [lineFilter, setLineFilter] = useState<number | null>(null);
  const [stop, setStop] = useState<StopDto | null>(null);
  const [vehicle, setVehicle] = useState<VehicleLiveDto | null>(null);

  const onStop = useCallback((s: StopDto) => {
    setVehicle(null);
    setStop(s);
  }, []);
  const onVehicle = useCallback((v: VehicleLiveDto) => {
    setStop(null);
    setVehicle(v);
  }, []);

  const variants = net?.variants.filter((v) => lineFilter == null || v.lineId === lineFilter) ?? [];
  const liveVehicle = vehicle ? vehicles.find((v) => v.vehicleId === vehicle.vehicleId) ?? vehicle : null;

  return (
    <div className="absolute inset-0">
      <MapView className="absolute inset-0" zoom={13.4} onClick={() => { setStop(null); setVehicle(null); }}>
        {net && <RoutesLayer variants={variants} lines={net.lines} />}
        {net && <StopsLayer stops={net.stops} onClick={onStop} selectedId={stop?.id} minzoom={13} />}
        <VehiclesLayer vehicles={vehicles} onClick={onVehicle} highlightLineId={lineFilter} />
      </MapView>

      <div className="pointer-events-none absolute inset-x-0 top-0 space-y-2 p-3">
        <button onClick={() => nav('/cauta')} className="pointer-events-auto flex h-12 w-full max-w-md items-center gap-2.5 rounded-xl bg-hartie px-4 text-left text-piatra shadow-float">
          <Search size={19} /> Caută stație sau linie
        </button>
        {net && net.lines.length > 0 && (
          <div className="pointer-events-auto flex max-w-full gap-1.5 overflow-x-auto pb-1">
            <button
              onClick={() => setLineFilter(null)}
              className={clsx('h-8 shrink-0 rounded-lg px-3 text-sm font-semibold shadow-float', lineFilter == null ? 'bg-granit text-white' : 'bg-hartie')}
            >
              Toate
            </button>
            {net.lines.map((l) => (
              <button key={l.id} onClick={() => setLineFilter(lineFilter === l.id ? null : l.id)} className={clsx('shrink-0 rounded-[0.55rem] shadow-float', lineFilter != null && lineFilter !== l.id && 'opacity-50')}>
                <LineChip code={l.code} color={l.colorOutbound} />
              </button>
            ))}
          </div>
        )}
      </div>

      {net && net.variants.length === 0 && (
        <div className="absolute inset-x-3 bottom-3 rounded-2xl bg-hartie p-4 shadow-float md:left-4 md:right-auto md:w-[380px]">
          <p className="font-bold">Rețeaua nu are încă trasee active</p>
          <p className="mt-1 text-sm text-piatra">
            Liniile, stațiile și orarele se introduc din administrare. Pentru o demonstrație rapidă rulează <code className="rounded bg-ceata px-1">npm run seed:demo</code>.
          </p>
        </div>
      )}
      {stop && <StopSheet stop={stop} onClose={() => setStop(null)} />}
      {liveVehicle && (
        <Sheet onClose={() => setVehicle(null)}>
          <div className="flex items-center gap-3">
            {liveVehicle.lineCode && <LineChip code={liveVehicle.lineCode} color={liveVehicle.color ?? '#14202B'} size="lg" />}
            <div className="min-w-0 flex-1">
              <div className="truncate text-lg font-bold">{liveVehicle.headsign ? `spre ${liveVehicle.headsign}` : 'În afara traseului'}</div>
              <div className="flex items-center gap-3 text-sm text-piatra">
                <LiveBadge live />
                <span>autobuzul {liveVehicle.fleetNumber}</span>
                <span className="nums">{liveVehicle.speedKmh} km/h</span>
                {liveVehicle.delayS != null && <span className={clsx('font-semibold', liveVehicle.delayS > 120 && 'text-caramida')}>{fmtDelay(liveVehicle.delayS)}</span>}
              </div>
            </div>
          </div>
          {liveVehicle.nextStopId && net && (
            <p className="mt-3 text-sm">
              Următoarea stație: <b>{net.stops.find((s) => s.id === liveVehicle.nextStopId)?.name}</b>
            </p>
          )}
          {liveVehicle.lineId && (
            <Link to={`/linie/${liveVehicle.lineId}`} className="mt-3 inline-flex items-center gap-1 font-semibold">
              Vezi linia <ChevronRight size={16} />
            </Link>
          )}
        </Sheet>
      )}
    </div>
  );
}

export function Sheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="rise-in absolute inset-x-0 bottom-0 z-10 max-h-[60%] overflow-y-auto rounded-t-2xl bg-hartie p-4 shadow-float md:bottom-4 md:left-4 md:right-auto md:w-[400px] md:rounded-2xl">
      <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-linie md:hidden" />
      <button onClick={onClose} className="absolute right-3 top-3 rounded-full p-1.5 text-piatra hover:bg-ceata" aria-label="Închide">
        <X size={18} />
      </button>
      {children}
    </div>
  );
}

function StopSheet({ stop, onClose }: { stop: StopDto; onClose: () => void }) {
  const { data } = useStopArrivals(stop.id);
  const { now } = useNow();
  const fav = useFavorites();
  return (
    <Sheet onClose={onClose}>
      <div className="flex items-start justify-between gap-3 pr-8">
        <div>
          <div className="text-xs text-piatra">Stația {stop.code}</div>
          <h2 className="display text-xl font-extrabold leading-tight">{stop.name}</h2>
        </div>
        <button onClick={() => fav.toggleStop(stop.id)} className="rounded-lg p-1.5 hover:bg-ceata" aria-label={fav.isStop(stop.id) ? 'Scoate de la favorite' : 'Adaugă la favorite'}>
          <Star size={22} className={fav.isStop(stop.id) ? 'fill-santier text-granit' : 'text-piatra'} />
        </button>
      </div>
      <div className="mt-2">
        <ArrivalsList data={data} now={now} limit={5} compact />
      </div>
      <Link to={`/statie/${stop.id}`} className="mt-3 inline-flex items-center gap-1 font-semibold">
        Toate sosirile <ChevronRight size={16} />
      </Link>
    </Sheet>
  );
}
