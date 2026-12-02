import { Link } from 'react-router';
import { ChevronRight, Star } from 'lucide-react';
import { useFavorites } from '../lib/favorites';
import { useNetwork, useNow, useStopArrivals } from '../lib/realtime';
import { LineChip } from '../components/brand';
import { ArrivalsList } from '../components/ArrivalsList';

export function FavoritesPage() {
  const fav = useFavorites();
  const net = useNetwork();
  const lines = (net?.lines ?? []).filter((l) => fav.lines.includes(l.id));
  const stops = (net?.stops ?? []).filter((s) => fav.stops.includes(s.id));

  return (
    <div className="mx-auto max-w-2xl p-4">
      <h1 className="display text-2xl font-extrabold">Favorite</h1>
      <p className="mt-1 text-sm text-piatra">Salvate doar pe acest telefon. Apasă steaua de pe pagina unei stații sau a unei linii.</p>
      {stops.length === 0 && lines.length === 0 && (
        <div className="mt-8 flex flex-col items-center gap-2 text-center text-piatra">
          <Star size={36} />
          <p>Nicio stație sau linie favorită încă.</p>
          <Link to="/cauta" className="font-semibold text-granit underline">Caută o stație</Link>
        </div>
      )}
      {stops.map((s) => (
        <FavStop key={s.id} id={s.id} name={s.name} />
      ))}
      {lines.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 text-sm font-semibold text-piatra">Linii</h2>
          <div className="space-y-1.5">
            {lines.map((l) => (
              <Link key={l.id} to={`/linie/${l.id}`} className="flex items-center gap-3 rounded-xl bg-hartie p-3">
                <LineChip code={l.code} color={l.colorOutbound} />
                <span className="font-semibold">{l.name}</span>
                <ChevronRight size={18} className="ml-auto text-piatra" />
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function FavStop({ id, name }: { id: number; name: string }) {
  const { data } = useStopArrivals(id);
  const { now } = useNow();
  return (
    <section className="mt-4 rounded-2xl bg-hartie p-4">
      <Link to={`/statie/${id}`} className="flex items-center justify-between">
        <h2 className="display text-lg font-extrabold">{name}</h2>
        <ChevronRight size={18} className="text-piatra" />
      </Link>
      <ArrivalsList data={data} now={now} limit={3} compact />
    </section>
  );
}
