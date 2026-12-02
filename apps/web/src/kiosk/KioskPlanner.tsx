import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Building2, MapPin, Search, Signpost, Smartphone } from 'lucide-react';
import type { GeocodeResult, PlanResult } from '@stfbus/shared';
import { api } from '../lib/api';
import { MapView } from '../components/map/MapView';
import { FitBounds } from '../components/map/layers';
import { LegSteps, OptionSummary, PlanLayer, optionPoints } from '../components/plan/PlanParts';
import { OnScreenKeyboard } from './OnScreenKeyboard';
import { KioskSubHeader } from './KioskReport';
import type { KioskMe } from './useKiosk';
import clsx from '../lib/clsx';

export function useGeocode(q: string) {
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    setLoading(true);
    const t = setTimeout(() => {
      api
        .get<GeocodeResult[]>(`/api/geocode?q=${encodeURIComponent(q.trim())}`, 'none')
        .then(setResults)
        .catch(() => setResults([]))
        .finally(() => setLoading(false));
    }, 450);
    return () => clearTimeout(t);
  }, [q]);
  return { results, loading };
}

export const planUrl = (fromStopId: number, to: GeocodeResult) =>
  `/api/plan?fromStop=${fromStopId}&toLat=${to.lat}&toLng=${to.lng}&toName=${encodeURIComponent(to.name)}${to.stopId ? `&toStop=${to.stopId}` : ''}`;

/** „Unde vrei să ajungi?” pe ecranul din stație */
export function KioskPlanner({ me, night, onClose }: { me: KioskMe; night: boolean; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [dest, setDest] = useState<GeocodeResult | null>(null);
  const [plan, setPlan] = useState<PlanResult | null>(null);
  const [sel, setSel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const { results, loading } = useGeocode(dest ? '' : q);

  useEffect(() => {
    if (!dest) return;
    setPlan(null);
    setError(null);
    api
      .get<PlanResult>(planUrl(me.stop.id, dest), 'none')
      .then((p) => {
        setPlan(p);
        setSel(0);
      })
      .catch((e) => setError((e as Error).message));
  }, [dest, me.stop.id]);

  if (dest) {
    const opt = plan?.options[sel] ?? null;
    return (
      <>
        <KioskSubHeader title={dest.name} subtitle={`Din ${me.stop.name}`} night={night} onClose={() => setDest(null)} />
        <div className="relative h-[24rem] shrink-0">
          <MapView className="absolute inset-0" dark={night} zoom={14} center={[me.stop.lng, me.stop.lat]} attribution={false}>
            <PlanLayer option={opt} dark={night} />
            <FitBounds points={optionPoints(opt)} fitKey={`${dest.id}-${sel}-${!!plan}`} padding={40} />
          </MapView>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-[1.8rem] py-[1.2rem] text-[1.35rem]">
          {!plan && !error && <p className="py-[2rem] opacity-70">Caut cele mai bune variante…</p>}
          {error && <p className="py-[2rem] font-semibold text-caramida">{error}</p>}
          {plan?.note && <p className="py-[1.5rem]">{plan.note}</p>}
          <div className="space-y-[0.7rem]">
            {plan?.options.slice(0, 3).map((o, i) => (
              <button
                key={o.id}
                onClick={() => setSel(i)}
                className={clsx(
                  'block w-full rounded-[1rem] border-[0.16rem] p-[1.1rem] text-left',
                  i === sel ? (night ? 'border-santier bg-white/8' : 'border-granit bg-hartie') : night ? 'border-white/12' : 'border-granit/12 bg-hartie/60',
                )}
              >
                <OptionSummary option={o} />
                {i === sel && (
                  <div className={clsx('mt-[1rem] border-t pt-[1rem] text-[1.15rem]', night ? 'border-white/12' : 'border-granit/10')}>
                    <LegSteps option={o} dark={night} />
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
        {plan && plan.options.length > 0 && <QrFooter stopId={me.stop.id} dest={dest} night={night} publicUrl={me.publicAppUrl} />}
      </>
    );
  }

  return (
    <>
      <KioskSubHeader title="Unde vrei să ajungi?" subtitle={`Pornești din ${me.stop.name}`} night={night} onClose={onClose} />
      <div className="px-[1.8rem] pt-[1.2rem]">
        <div className={clsx('flex h-[5rem] items-center gap-[1rem] rounded-[1rem] border-[0.18rem] px-[1.3rem]', night ? 'border-santier bg-white/5' : 'border-granit bg-hartie')}>
          <Search className="size-[2rem] shrink-0 opacity-60" />
          <span className={clsx('truncate text-[1.9rem]', !q && 'opacity-45')}>{q || 'Stație, stradă sau loc'}</span>
          <span className="h-[2.2rem] w-[0.16rem] animate-pulse bg-current" />
        </div>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto px-[1.8rem] py-[0.8rem]">
        {results.map((r) => (
          <li key={r.id}>
            <button onClick={() => setDest(r)} className={clsx('flex w-full items-center gap-[1rem] border-b py-[0.9rem] text-left', night ? 'border-white/10' : 'border-granit/10')}>
              <span className={clsx('flex size-[3.2rem] shrink-0 items-center justify-center rounded-[0.7rem]', r.kind === 'stop' ? 'bg-santier text-granit' : night ? 'bg-white/10' : 'bg-ceata-2')}>
                {r.kind === 'stop' ? <Signpost className="size-[1.7rem]" /> : r.kind === 'street' ? <MapPin className="size-[1.7rem]" /> : <Building2 className="size-[1.7rem]" />}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[1.55rem] font-bold">{r.name}</span>
                <span className="block truncate text-[1.1rem] opacity-65">{r.detail}</span>
              </span>
            </button>
          </li>
        ))}
        {q.length >= 2 && !loading && results.length === 0 && <li className="py-[1.5rem] text-[1.3rem] opacity-70">Niciun rezultat în Piatra Neamț pentru „{q}”.</li>}
        {q.length < 2 && <li className="py-[1.5rem] text-[1.3rem] opacity-60">Scrie numele unei stații, al unei străzi sau al unui loc (spital, gară, liceu…).</li>}
      </ul>
      <OnScreenKeyboard night={night} onKey={(k) => setQ((s) => (s + k).slice(0, 40))} onBackspace={() => setQ((s) => s.slice(0, -1))} onClear={() => setQ('')} />
    </>
  );
}

function QrFooter({ stopId, dest, night, publicUrl }: { stopId: number; dest: GeocodeResult; night: boolean; publicUrl: string | null }) {
  const url = useMemo(() => {
    const base = publicUrl || window.location.origin;
    const p = new URLSearchParams({ fromStop: String(stopId), toLat: dest.lat.toFixed(6), toLng: dest.lng.toFixed(6), toName: dest.name });
    if (dest.stopId) p.set('toStop', String(dest.stopId));
    return `${base}/planifica?${p}`;
  }, [stopId, dest, publicUrl]);
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#14202B', light: '#FFFFFF' } }).then(setSvg);
  }, [url]);
  return (
    <div className={clsx('flex items-center gap-[1.4rem] px-[1.8rem] py-[1.2rem]', night ? 'bg-bistrita-2' : 'bg-hartie')}>
      <div className="size-[8.5rem] shrink-0 overflow-hidden rounded-[0.6rem] bg-white p-[0.3rem]" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="text-[1.3rem]">
        <div className="flex items-center gap-[0.5rem] font-bold"><Smartphone className="size-[1.6rem]" /> Continuă pe telefon</div>
        <p className="mt-[0.3rem] opacity-70">Scanează codul ca să ai traseul cu tine, cu sosirile live.</p>
      </div>
    </div>
  );
}
