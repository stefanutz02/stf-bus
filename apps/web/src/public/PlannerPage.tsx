import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ArrowUpDown, Crosshair, MapPin, Search, Signpost, X } from 'lucide-react';
import type { GeocodeResult, PlanResult } from '@stfbus/shared';
import { api } from '../lib/api';
import { MapView } from '../components/map/MapView';
import { FitBounds } from '../components/map/layers';
import { LegSteps, OptionSummary, PlanLayer, optionPoints } from '../components/plan/PlanParts';
import { useGeocode } from '../kiosk/KioskPlanner';
import { Button } from '../components/ui';
import clsx from '../lib/clsx';

type Place = { name: string; lat: number; lng: number; stopId?: number };

const toParams = (prefix: 'from' | 'to', p: Place) => {
  const o: Record<string, string> = { [`${prefix}Lat`]: String(p.lat), [`${prefix}Lng`]: String(p.lng), [`${prefix}Name`]: p.name };
  if (p.stopId) o[`${prefix}Stop`] = String(p.stopId);
  return o;
};

function fromParams(sp: URLSearchParams, prefix: 'from' | 'to'): Place | null {
  const lat = Number(sp.get(`${prefix}Lat`));
  const lng = Number(sp.get(`${prefix}Lng`));
  const stop = sp.get(`${prefix}Stop`);
  const name = sp.get(`${prefix}Name`) ?? '';
  if (stop && !sp.get(`${prefix}Lat`)) return { name: name || 'Stație', lat: 0, lng: 0, stopId: Number(stop) };
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (!lat && !lng)) return null;
  return { name, lat, lng, stopId: stop ? Number(stop) : undefined };
}

/** Planificator public: din locația mea sau din orice stație, până la destinație */
export function PlannerPage() {
  const [sp, setSp] = useSearchParams();
  const [from, setFrom] = useState<Place | null>(() => fromParams(sp, 'from'));
  const [to, setTo] = useState<Place | null>(() => fromParams(sp, 'to'));
  const [editing, setEditing] = useState<'from' | 'to' | null>(null);
  const [plan, setPlan] = useState<PlanResult | null>(null);
  const [sel, setSel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (!from || !to) return;
    setPlan(null);
    setError(null);
    const p = new URLSearchParams({ ...toParams('from', from), ...toParams('to', to) });
    if (from.stopId && !from.lat) p.delete('fromLat');
    setSp(p, { replace: true });
    api
      .get<PlanResult>(`/api/plan?${p}`, 'none')
      .then((r) => {
        setPlan(r);
        setSel(0);
        if (!from.lat) setFrom({ ...from, ...r.from });
      })
      .catch((e) => setError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from?.lat, from?.lng, from?.stopId, to?.lat, to?.lng, to?.stopId]);

  const locate = () => {
    if (!navigator.geolocation) return setError('Browserul nu permite localizarea.');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setFrom({ name: 'Locația mea', lat: pos.coords.latitude, lng: pos.coords.longitude });
        setEditing(null);
      },
      () => {
        setLocating(false);
        setError('Nu am primit acces la locație. Alege o stație de plecare.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const opt = plan?.options[sel] ?? null;

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <div className="flex min-h-0 flex-col lg:w-[440px] lg:shrink-0 lg:border-r lg:border-linie">
        <div className="space-y-2 bg-hartie p-4">
          <h1 className="display text-2xl font-extrabold">Planifică o călătorie</h1>
          <div className="relative space-y-2">
            <PlaceField label="De la" place={from} placeholder="Locația mea sau o stație" active={editing === 'from'} onClick={() => setEditing('from')} onClear={() => setFrom(null)} />
            <PlaceField label="Până la" place={to} placeholder="Unde vrei să ajungi?" active={editing === 'to'} onClick={() => setEditing('to')} onClear={() => setTo(null)} />
            <button
              className="absolute right-12 top-1/2 -translate-y-1/2 rounded-full border border-linie bg-hartie p-1.5 hover:border-piatra-2"
              aria-label="Inversează"
              onClick={() => {
                setFrom(to);
                setTo(from);
              }}
            >
              <ArrowUpDown size={16} />
            </button>
          </div>
          {editing && (
            <PlaceSearch
              onPick={(p) => {
                if (editing === 'from') setFrom(p);
                else setTo(p);
                setEditing(null);
              }}
              onCancel={() => setEditing(null)}
              extra={
                editing === 'from' && (
                  <button onClick={locate} className="flex w-full items-center gap-3 border-b border-linie px-1 py-3 text-left font-semibold">
                    <span className="flex size-9 items-center justify-center rounded-lg bg-granit text-white"><Crosshair size={18} /></span>
                    {locating ? 'Te localizez…' : 'Folosește locația mea'}
                  </button>
                )
              }
            />
          )}
        </div>
        {!editing && (
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {!from || !to ? (
              <p className="text-sm text-piatra">Alege de unde pleci și unde vrei să ajungi. Îți arătăm rutele directe și cu o schimbare, cu timpii live.</p>
            ) : (
              <>
                {!plan && !error && <p className="text-piatra">Caut variantele…</p>}
                {error && <p className="font-semibold text-caramida">{error}</p>}
                {plan?.note && <p>{plan.note}</p>}
                <div className="space-y-2.5">
                  {plan?.options.map((o, i) => (
                    <button key={o.id} onClick={() => setSel(i)} className={clsx('block w-full rounded-xl border-2 bg-hartie p-3.5 text-left', i === sel ? 'border-granit' : 'border-linie')}>
                      <OptionSummary option={o} />
                      {i === sel && <div className="mt-3 border-t border-linie pt-3 text-[0.95rem]"><LegSteps option={o} /></div>}
                    </button>
                  ))}
                </div>
                {plan && !plan.liveTraffic && plan.options.length > 0 && <p className="mt-3 text-xs text-piatra">Estimare fără trafic live.</p>}
              </>
            )}
          </div>
        )}
      </div>
      <div className="relative min-h-[40vh] flex-1">
        <MapView className="absolute inset-0" zoom={13}>
          <PlanLayer option={opt} />
          <FitBounds points={optionPoints(opt)} fitKey={`${opt?.id ?? 'none'}`} padding={50} />
        </MapView>
      </div>
    </div>
  );
}

function PlaceField({ label, place, placeholder, active, onClick, onClear }: { label: string; place: Place | null; placeholder: string; active: boolean; onClick: () => void; onClear: () => void }) {
  return (
    <div className={clsx('flex h-12 items-center gap-2 rounded-xl border bg-ceata/50 pl-3 pr-2', active ? 'border-granit' : 'border-linie')}>
      <span className="w-14 shrink-0 text-xs font-semibold text-piatra">{label}</span>
      <button className="min-w-0 flex-1 truncate text-left font-semibold" onClick={onClick}>
        {place?.name || <span className="font-normal text-piatra-2">{placeholder}</span>}
      </button>
      {place && (
        <button onClick={onClear} className="rounded p-1 text-piatra hover:bg-ceata-2" aria-label={`Golește ${label}`}>
          <X size={16} />
        </button>
      )}
    </div>
  );
}

function PlaceSearch({ onPick, onCancel, extra }: { onPick: (p: Place) => void; onCancel: () => void; extra?: React.ReactNode }) {
  const [q, setQ] = useState('');
  const { results, loading } = useGeocode(q);
  const pick = (r: GeocodeResult) => onPick({ name: r.name, lat: r.lat, lng: r.lng, stopId: r.stopId });
  const sorted = useMemo(() => results, [results]);
  return (
    <div className="rounded-xl border border-linie bg-hartie">
      <div className="flex items-center gap-2 border-b border-linie px-3">
        <Search size={17} className="text-piatra" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Stație, stradă sau loc" className="h-11 flex-1 bg-transparent outline-none" />
        <Button size="sm" variant="ghost" onClick={onCancel}>Renunță</Button>
      </div>
      <div className="max-h-[50vh] overflow-y-auto px-2">
        {extra}
        {sorted.map((r) => (
          <button key={r.id} onClick={() => pick(r)} className="flex w-full items-center gap-3 border-b border-linie px-1 py-2.5 text-left last:border-0">
            <span className={clsx('flex size-9 shrink-0 items-center justify-center rounded-lg', r.kind === 'stop' ? 'bg-santier' : 'bg-ceata-2')}>
              {r.kind === 'stop' ? <Signpost size={17} /> : <MapPin size={17} />}
            </span>
            <span className="min-w-0">
              <span className="block truncate font-semibold">{r.name}</span>
              <span className="block truncate text-xs text-piatra">{r.detail}</span>
            </span>
          </button>
        ))}
        {q.length >= 2 && !loading && results.length === 0 && <p className="p-3 text-sm text-piatra">Niciun rezultat în Piatra Neamț.</p>}
      </div>
    </div>
  );
}
