import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { MapPin, Search, Signpost } from 'lucide-react';
import { useNetwork } from '../lib/realtime';
import { norm } from '../lib/format';
import { useGeocode } from '../kiosk/KioskPlanner';
import { LineChip } from '../components/brand';

/** Căutare stații, linii și locuri */
export function SearchPage() {
  const net = useNetwork();
  const [q, setQ] = useState('');
  const { results } = useGeocode(q.length >= 3 ? q : '');
  const nq = norm(q);

  const lines = useMemo(() => (net?.lines ?? []).filter((l) => !nq || norm(`${l.code} ${l.name}`).includes(nq)), [net, nq]);
  const stops = useMemo(() => {
    const seen = new Set<string>();
    return (net?.stops ?? [])
      .filter((s) => nq && norm(`${s.name} ${s.code}`).includes(nq))
      .filter((s) => (seen.has(s.name) ? false : (seen.add(s.name), true)))
      .slice(0, 12);
  }, [net, nq]);
  const places = results.filter((r) => r.kind !== 'stop');

  return (
    <div className="mx-auto max-w-2xl p-4">
      <div className="flex h-12 items-center gap-2.5 rounded-xl border-2 border-granit bg-hartie px-4">
        <Search size={19} className="text-piatra" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Stație, linie, stradă sau loc" className="h-full flex-1 bg-transparent text-lg outline-none" />
      </div>

      {lines.length > 0 && (
        <section className="mt-5">
          <h2 className="mb-2 text-sm font-semibold text-piatra">Linii</h2>
          <div className="space-y-1.5">
            {lines.map((l) => (
              <Link key={l.id} to={`/linie/${l.id}`} className="flex items-center gap-3 rounded-xl bg-hartie p-3">
                <LineChip code={l.code} color={l.colorOutbound} />
                <span className="font-semibold">{l.name}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {stops.length > 0 && (
        <section className="mt-5">
          <h2 className="mb-2 text-sm font-semibold text-piatra">Stații</h2>
          <div className="space-y-1.5">
            {stops.map((s) => (
              <Link key={s.id} to={`/statie/${s.id}`} className="flex items-center gap-3 rounded-xl bg-hartie p-3">
                <span className="flex size-9 items-center justify-center rounded-lg bg-santier"><Signpost size={17} /></span>
                <span className="font-semibold">{s.name}</span>
                <span className="ml-auto text-xs text-piatra">{s.code}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {places.length > 0 && (
        <section className="mt-5">
          <h2 className="mb-2 text-sm font-semibold text-piatra">Locuri – planifică drumul până acolo</h2>
          <div className="space-y-1.5">
            {places.map((p) => (
              <Link key={p.id} to={`/planifica?toLat=${p.lat}&toLng=${p.lng}&toName=${encodeURIComponent(p.name)}`} className="flex items-center gap-3 rounded-xl bg-hartie p-3">
                <span className="flex size-9 items-center justify-center rounded-lg bg-ceata-2"><MapPin size={17} /></span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{p.name}</span>
                  <span className="block truncate text-xs text-piatra">{p.detail}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {nq && !lines.length && !stops.length && !places.length && <p className="mt-6 text-center text-piatra">Niciun rezultat pentru „{q}”.</p>}
    </div>
  );
}
