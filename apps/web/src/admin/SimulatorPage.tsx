import { Pause, Play, RotateCcw, Square } from 'lucide-react';
import type { SimStatusDto } from '@stfbus/shared';
import { api } from '../lib/api';
import { useFetch } from '../lib/useFetch';
import { useNetwork, useNow, useSystem, useVehicles } from '../lib/realtime';
import { fmtDelay, fmtTime } from '../lib/format';
import { MapView } from '../components/map/MapView';
import { RoutesLayer, StopsLayer } from '../components/map/layers';
import { VehiclesLayer } from '../components/map/VehiclesLayer';
import { LineChip } from '../components/brand';
import { Button, useAction } from '../components/ui';
import clsx from '../lib/clsx';

interface SimDetails extends SimStatusDto {
  buses: { vehicleId: number; fleetNumber: string; phase: string; direction: string; depMs: number | null }[];
}

const PHASE: Record<string, string> = { waiting: 'așteaptă plecarea', running: 'în mers', dwell: 'în stație', layover: 'pauză la capăt' };
const STATE: Record<SimStatusDto['state'], { label: string; cls: string }> = {
  running: { label: 'Rulează', cls: 'bg-brad text-white' },
  paused: { label: 'Pe pauză', cls: 'bg-santier text-granit' },
  stopped: { label: 'Oprit', cls: 'bg-ceata-2 text-granit' },
};

export function SimulatorPage() {
  const system = useSystem();
  const { data: details, reload } = useFetch<SimDetails>('/api/sim', 'none');
  const vehicles = useVehicles();
  const net = useNetwork();
  const { now } = useNow();
  const { run, busy } = useAction();
  const sim = system?.sim ?? details;

  const act = async (path: string, body?: unknown, ok?: string) => {
    await run(() => api.post(`/api/sim/${path}`, body), ok);
    reload();
  };

  const lineById = new Map((net?.lines ?? []).map((l) => [l.id, l]));
  const live = new Map(vehicles.map((v) => [v.vehicleId, v]));

  return (
    <div className="flex h-dvh">
      <aside className="flex w-[420px] shrink-0 flex-col border-r border-linie bg-hartie">
        <div className="border-b border-linie p-5">
          <h1 className="display text-2xl font-extrabold">Simulator GPS</h1>
          <p className="mt-1 text-sm text-piatra">
            Autobuzele pleacă din capăt la orele din orar, merg pe traseele active cu viteza ajustată la trafic și trimit poziția la
            <code className="mx-1 rounded bg-ceata px-1 text-[0.8rem]">/api/gps/ingest</code>, ca un GPS real.
          </p>
        </div>

        {sim && (
          <div className="space-y-5 border-b border-linie p-5">
            <div className="flex items-center justify-between">
              <span className={clsx('rounded-full px-3 py-1 text-sm font-bold', STATE[sim.state].cls)}>{STATE[sim.state].label}</span>
              <div className="text-right">
                <div className="display nums text-3xl font-extrabold">{fmtTime(now)}</div>
                <div className="text-xs text-piatra">{sim.speed > 1 ? `ceas accelerat ${sim.speed}×` : 'ora reală'}</div>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-2">
              <Button variant={sim.state === 'running' ? 'primary' : 'secondary'} icon={<Play size={16} />} disabled={busy} onClick={() => act('start', {}, 'Simulatorul rulează.')}>
                Start
              </Button>
              <Button icon={<Pause size={16} />} disabled={busy || sim.state !== 'running'} onClick={() => act('pause', {}, 'Simulatorul e pe pauză.')}>Pauză</Button>
              <Button icon={<Square size={14} />} disabled={busy || sim.state === 'stopped'} onClick={() => act('stop', {}, 'Simulatorul s-a oprit.')}>Stop</Button>
              <Button icon={<RotateCcw size={16} />} disabled={busy} onClick={() => act('reset', {}, 'Autobuzele au revenit la capete.')} title="Autobuzele revin la capete, ceasul la ora reală">Reset</Button>
            </div>
            <div>
              <div className="mb-1.5 text-sm font-semibold">Viteza simulării</div>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-ceata p-1">
                {[1, 5, 10].map((s) => (
                  <button
                    key={s}
                    onClick={() => act('speed', { speed: s })}
                    className={clsx('display h-10 rounded-lg text-lg font-extrabold', sim.speed === s ? 'bg-granit text-white' : 'text-piatra hover:text-granit')}
                  >
                    {s}×
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-piatra">La 5× și 10× tot sistemul (orare, ETA-uri, ecrane) folosește același ceas accelerat.</p>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg bg-ceata p-3"><dt className="text-piatra">Autobuze</dt><dd className="display nums text-2xl font-extrabold">{sim.vehicles}</dd></div>
              <div className="rounded-lg bg-ceata p-3"><dt className="text-piatra">Curse în desfășurare</dt><dd className="display nums text-2xl font-extrabold">{sim.activeTrips}</dd></div>
            </dl>
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {details?.buses.length === 0 && (
            <p className="p-5 text-sm text-piatra">
              Niciun autobuz activ asignat pe o linie cu traseu activ. Adaugă autobuze în secțiunea Autobuze sau rulează <code>npm run seed:demo</code>.
            </p>
          )}
          {details?.buses.map((b) => {
            const v = live.get(b.vehicleId);
            const line = v?.lineId ? lineById.get(v.lineId) : undefined;
            return (
              <div key={b.vehicleId} className="flex items-center gap-3 border-b border-linie px-5 py-3">
                {line ? <LineChip code={line.code} color={v?.color ?? line.colorOutbound} size="sm" /> : <span className="w-9" />}
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{b.fleetNumber}</div>
                  <div className="truncate text-xs text-piatra">
                    {PHASE[b.phase] ?? b.phase}
                    {b.phase === 'waiting' && b.depMs ? ` · pleacă la ${fmtTime(b.depMs)}` : ''}
                    {v?.headsign && b.phase !== 'waiting' ? ` · spre ${v.headsign}` : ''}
                  </div>
                </div>
                <div className="text-right text-sm">
                  <div className="nums font-semibold">{v ? `${v.speedKmh} km/h` : '—'}</div>
                  {v?.delayS != null && <div className={clsx('nums text-xs', v.delayS > 120 ? 'text-caramida' : 'text-piatra')}>{fmtDelay(v.delayS)}</div>}
                </div>
              </div>
            );
          })}
        </div>
      </aside>
      <div className="relative min-w-0 flex-1">
        <MapView className="absolute inset-0" zoom={14}>
          {net && <RoutesLayer variants={net.variants} lines={net.lines} />}
          {net && <StopsLayer stops={net.stops} labels={false} />}
          <VehiclesLayer vehicles={vehicles} />
        </MapView>
      </div>
    </div>
  );
}
