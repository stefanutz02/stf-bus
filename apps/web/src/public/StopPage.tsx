import { Link, useParams } from 'react-router';
import { ArrowLeft, Navigation, Star, Umbrella, MonitorSmartphone } from 'lucide-react';
import type { StopDto } from '@stfbus/shared';
import { useFetch } from '../lib/useFetch';
import { useNow, useStopArrivals } from '../lib/realtime';
import { useFavorites } from '../lib/favorites';
import { MapView } from '../components/map/MapView';
import { StopsLayer } from '../components/map/layers';
import { LineChip } from '../components/brand';
import { ArrivalsList } from '../components/ArrivalsList';
import { ReportButton } from './ReportDialog';

type StopDetail = StopDto & { lines: { id: number; code: string; color: string; direction: string }[] };

export function StopPage() {
  const id = Number(useParams().id);
  const { data: stop, error } = useFetch<StopDetail>(`/api/stops/${id}`, 'none');
  const { data } = useStopArrivals(id);
  const { now } = useNow();
  const fav = useFavorites();
  if (error) return <p className="p-6">{error}</p>;
  if (!stop) return null;
  const lines = [...new Map(stop.lines.map((l) => [l.id, l])).values()];

  return (
    <div className="mx-auto max-w-2xl pb-8">
      <div className="relative h-44 md:h-56">
        <MapView className="absolute inset-0" zoom={16} center={[stop.lng, stop.lat]} interactive={false} attribution={false}>
          <StopsLayer stops={[stop]} selectedId={stop.id} labels={false} />
        </MapView>
        <Link to="/" className="absolute left-3 top-3 flex size-10 items-center justify-center rounded-full bg-hartie shadow-float" aria-label="Înapoi la hartă">
          <ArrowLeft size={20} />
        </Link>
      </div>
      <div className="-mt-6 relative rounded-t-2xl bg-ceata px-4 pt-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm text-piatra">
              Stația {stop.code}
              {stop.hasShelter && <Umbrella size={14} aria-label="Copertină" />}
              {stop.hasSmartScreen && <MonitorSmartphone size={14} aria-label="Ecran inteligent" />}
            </div>
            <h1 className="display text-[1.75rem] font-extrabold leading-tight">{stop.name}</h1>
          </div>
          <button onClick={() => fav.toggleStop(stop.id)} className="mt-1 flex size-11 items-center justify-center rounded-xl bg-hartie" aria-label="Favorite">
            <Star size={22} className={fav.isStop(stop.id) ? 'fill-santier text-granit' : 'text-piatra'} />
          </button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {lines.map((l) => (
            <Link key={l.id} to={`/linie/${l.id}`}><LineChip code={l.code} color={l.color} size="sm" /></Link>
          ))}
        </div>
        <section className="mt-4 rounded-2xl bg-hartie px-4 py-2">
          <ArrivalsList data={data} now={now} limit={12} />
        </section>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link to={`/planifica?fromStop=${stop.id}`} className="inline-flex h-11 items-center gap-2 rounded-xl bg-granit px-4 font-semibold text-white">
            <Navigation size={17} /> Planifică de aici
          </Link>
          <ReportButton stopId={stop.id} arrivals={data} />
        </div>
      </div>
    </div>
  );
}
