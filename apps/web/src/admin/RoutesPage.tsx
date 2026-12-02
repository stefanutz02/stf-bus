import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, MousePointerClick, Plus, Repeat, Spline, Trash2, Wand2, X, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { Direction, LineDto, LngLat, RouteVariantDto, StopDto, ViaPoint } from '@stfbus/shared';
import { projectOnLine, readableTextOn } from '@stfbus/shared';
import { api } from '../lib/api';
import { useFetch } from '../lib/useFetch';
import { fmtDistance, fmtDuration } from '../lib/format';
import { MapView, fc, useGeoJsonLayer } from '../components/map/MapView';
import { FitBounds, RoutesLayer, StopsLayer } from '../components/map/layers';
import { DraggableMarker } from '../components/map/Markers';
import { LineChip } from '../components/brand';
import { Button, EmptyState, useAction, useToast } from '../components/ui';
import clsx from '../lib/clsx';

const DIRS: { id: Direction; label: string }[] = [
  { id: 'OUTBOUND', label: 'Tur' },
  { id: 'INBOUND', label: 'Retur' },
];

export function RoutesPage() {
  const { data: lines } = useFetch<LineDto[]>('/api/lines');
  const { data: stops } = useFetch<StopDto[]>('/api/stops');
  const [lineId, setLineId] = useState<number | null>(null);
  const [dir, setDir] = useState<Direction>('OUTBOUND');
  const { data: variants, reload: reloadVariants } = useFetch<RouteVariantDto[]>(lineId ? `/api/lines/${lineId}/variants` : null);
  const [stopIds, setStopIds] = useState<number[]>([]);
  const [vias, setVias] = useState<ViaPoint[]>([]);
  const [dirty, setDirty] = useState(false);
  const [viaMode, setViaMode] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const { run, busy } = useAction();
  const toast = useToast();

  useEffect(() => {
    if (!lineId && lines?.length) setLineId(lines[0].id);
  }, [lines, lineId]);

  const line = lines?.find((l) => l.id === lineId) ?? null;
  const normal = (d: Direction) => variants?.find((v) => v.kind === 'NORMAL' && v.direction === d) ?? null;
  const current = normal(dir);
  const color = line ? (dir === 'OUTBOUND' ? line.colorOutbound : line.colorInbound) : '#14202B';
  const stopMap = useMemo(() => new Map((stops ?? []).map((s) => [s.id, s])), [stops]);

  // la schimbarea liniei / sensului încărcăm lista salvată
  useEffect(() => {
    setStopIds(current?.stops.map((s) => s.stopId) ?? []);
    setVias(current?.viaPoints ?? []);
    setDirty(false);
    setWarning(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, current?.updatedAt, lineId, dir]);

  const edit = (next: number[]) => {
    setStopIds(next);
    setDirty(true);
  };

  const onStopClick = useCallback(
    (s: StopDto) => {
      if (viaMode) return;
      setStopIds((ids) => {
        if (ids[ids.length - 1] === s.id) return ids;
        return [...ids, s.id];
      });
      setDirty(true);
    },
    [viaMode],
  );

  const onMapClick = useCallback(
    (p: { lat: number; lng: number }) => {
      if (!viaMode) return;
      // inserăm punctul după stația care îl precede pe traseu
      let afterIndex = Math.max(0, stopIds.length - 2);
      if (current?.geometry && current.stops.length === stopIds.length) {
        const proj = projectOnLine(current.geometry, [p.lng, p.lat]);
        const idx = current.stops.findLastIndex((s) => (s.distanceM ?? 0) <= proj.along);
        afterIndex = Math.max(0, Math.min(stopIds.length - 2, idx));
      }
      setVias((v) => [...v, { afterIndex, lat: p.lat, lng: p.lng }]);
      setDirty(true);
      setViaMode(false);
    },
    [viaMode, stopIds, current],
  );

  const saveAndRoute = async () => {
    if (!lineId) return;
    const r = await run(async () => {
      await api.put(`/api/lines/${lineId}/variants/${dir}`, { stopIds, viaPoints: vias });
      const saved = (await api.get<RouteVariantDto[]>(`/api/lines/${lineId}/variants`)).find((v) => v.kind === 'NORMAL' && v.direction === dir)!;
      return api.post<{ variant: RouteVariantDto; provider: string; warning: string | null }>(`/api/variants/${saved.id}/route`, {});
    });
    if (r) {
      setWarning(r.warning);
      toast('ok', `Traseul ${dir === 'OUTBOUND' ? 'tur' : 'retur'} a fost calculat (${providerLabel(r.provider)}).`);
      await reloadVariants();
      setDirty(false);
    }
  };

  const setStatus = async (status: 'ACTIVE' | 'DRAFT') => {
    if (!current) return;
    await run(() => api.post(`/api/variants/${current.id}/status`, { status }), status === 'ACTIVE' ? 'Traseul e activ: apare pe hartă și în simulator.' : 'Traseul a trecut pe ciornă.');
    reloadVariants();
  };

  const reverseFromOther = () => {
    const other = normal(dir === 'OUTBOUND' ? 'INBOUND' : 'OUTBOUND');
    if (!other) return;
    edit(other.stops.map((s) => s.stopId).reverse());
    toast('info', 'Am pus stațiile în ordine inversă. Înlocuiește-le cu stațiile de pe partea cealaltă a străzii unde e cazul.');
  };

  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= stopIds.length) return;
    const n = [...stopIds];
    [n[i], n[j]] = [n[j], n[i]];
    edit(n);
  };

  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const lineVariants = (variants ?? []).filter((v) => v.kind === 'NORMAL');
  const fitPts: LngLat[] = current?.geometry ?? stopIds.map((id) => stopMap.get(id)).filter(Boolean).map((s) => [s!.lng, s!.lat] as LngLat);

  if (lines && lines.length === 0)
    return (
      <div className="p-7">
        <EmptyState icon={<Spline size={28} />} title="Adaugă mai întâi o linie" action={<a href="/admin/linii"><Button variant="primary">Mergi la Linii</Button></a>}>
          Traseele se construiesc pentru fiecare linie, pe tur și pe retur.
        </EmptyState>
      </div>
    );

  return (
    <div className="flex h-dvh">
      <aside className="flex w-[420px] shrink-0 flex-col border-r border-linie bg-hartie">
        <div className="border-b border-linie p-4">
          <h1 className="display text-2xl font-extrabold">Trasee</h1>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {lines?.map((l) => (
              <button key={l.id} onClick={() => setLineId(l.id)} className={clsx('rounded-[0.55rem] p-0.5 transition-shadow', l.id === lineId ? 'ring-2 ring-granit' : 'opacity-60 hover:opacity-100')}>
                <LineChip code={l.code} color={l.colorOutbound} size="sm" />
              </button>
            ))}
          </div>
          {line && <p className="mt-2 font-semibold">{line.name}</p>}
          <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-ceata p-1">
            {DIRS.map((d) => {
              const c = line ? (d.id === 'OUTBOUND' ? line.colorOutbound : line.colorInbound) : '#14202B';
              const active = d.id === dir;
              const v = normal(d.id);
              return (
                <button
                  key={d.id}
                  onClick={() => setDir(d.id)}
                  className={clsx('flex h-10 items-center justify-center gap-2 rounded-lg font-semibold transition-colors', active ? 'shadow-sm' : 'text-piatra hover:text-granit')}
                  style={active ? { background: c, color: readableTextOn(c) } : undefined}
                >
                  {!active && <span className="size-2.5 rounded-full" style={{ background: c }} />}
                  {d.label}
                  {v?.status === 'ACTIVE' && <CheckCircle2 size={15} />}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="flex items-center justify-between px-4 pb-2 pt-4">
            <h2 className="font-bold">Stații în ordine ({stopIds.length})</h2>
            {normal(dir === 'OUTBOUND' ? 'INBOUND' : 'OUTBOUND') && (
              <Button size="sm" variant="ghost" icon={<Repeat size={14} />} onClick={reverseFromOther}>
                Inversează din {dir === 'OUTBOUND' ? 'retur' : 'tur'}
              </Button>
            )}
          </div>
          {stopIds.length === 0 && (
            <p className="mx-4 rounded-lg border border-dashed border-linie p-4 text-sm text-piatra">
              Apasă pe stațiile de pe hartă în ordinea în care trece autobuzul, de la capătul de plecare până la capătul de sosire.
            </p>
          )}
          <ol className="px-2">
            {stopIds.map((id, i) => {
              const s = stopMap.get(id);
              return (
                <li
                  key={`${id}-${i}`}
                  draggable
                  onDragStart={() => setDragIdx(i)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIdx == null || dragIdx === i) return;
                    const n = [...stopIds];
                    const [x] = n.splice(dragIdx, 1);
                    n.splice(i, 0, x);
                    edit(n);
                    setDragIdx(null);
                  }}
                  className="group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-ceata"
                >
                  <GripVertical size={15} className="cursor-grab text-piatra-2" />
                  <span className="nums flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold" style={{ background: color, color: readableTextOn(color) }}>
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{s?.name ?? `Stația #${id}`}</span>
                  {i === 0 && <span className="text-xs text-piatra">capăt plecare</span>}
                  {i === stopIds.length - 1 && i > 0 && <span className="text-xs text-piatra">capăt sosire</span>}
                  <span className="hidden gap-0.5 group-hover:flex">
                    <button onClick={() => move(i, -1)} className="rounded p-1 hover:bg-hartie" aria-label="Mută mai sus"><ArrowUp size={14} /></button>
                    <button onClick={() => move(i, 1)} className="rounded p-1 hover:bg-hartie" aria-label="Mută mai jos"><ArrowDown size={14} /></button>
                    <button onClick={() => edit(stopIds.filter((_, k) => k !== i))} className="rounded p-1 text-caramida hover:bg-hartie" aria-label="Scoate"><X size={14} /></button>
                  </span>
                </li>
              );
            })}
          </ol>

          <div className="mt-4 border-t border-linie px-4 py-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">Puncte de trecere</h2>
              <Button size="sm" variant={viaMode ? 'signal' : 'secondary'} icon={viaMode ? <MousePointerClick size={14} /> : <Plus size={14} />} onClick={() => setViaMode((m) => !m)} disabled={stopIds.length < 2}>
                {viaMode ? 'Apasă pe hartă' : 'Adaugă'}
              </Button>
            </div>
            <p className="mt-1 text-sm text-piatra">Dacă ruta automată nu e cea reală, pune un punct pe strada pe care merge de fapt autobuzul și trage-l unde trebuie.</p>
            {vias.map((v, i) => (
              <div key={i} className="mt-2 flex items-center gap-2 text-sm">
                <span className="size-3 rotate-45 border-2 border-granit bg-santier" />
                <span className="flex-1">după „{stopMap.get(stopIds[v.afterIndex])?.name ?? '?'}”</span>
                <button onClick={() => { setVias(vias.filter((_, k) => k !== i)); setDirty(true); }} className="rounded p-1 text-caramida hover:bg-ceata" aria-label="Șterge punctul"><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        </div>

        <footer className="space-y-3 border-t border-linie p-4">
          {current?.geometry && (
            <div className="flex items-center justify-between text-sm">
              <span className="text-piatra">
                {fmtDistance(current.lengthM ?? 0)} · aprox. {fmtDuration((current.lengthM ?? 0) / (28 / 3.6) + current.stops.length * 20)} · {providerLabel(current.routingProvider)}
              </span>
              <span className={clsx('rounded-full px-2 py-0.5 text-xs font-bold', current.status === 'ACTIVE' ? 'bg-brad/12 text-brad' : 'bg-santier/40 text-granit')}>
                {current.status === 'ACTIVE' ? 'Activ' : 'Ciornă'}
              </span>
            </div>
          )}
          {(warning || current?.routingProvider === 'straight') && (
            <p className="flex gap-2 rounded-lg bg-santier/30 p-2.5 text-sm font-semibold">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              {warning ?? 'Traseul e desenat în linii drepte. Recalculează când serviciul de rutare e disponibil.'}
            </p>
          )}
          <div className="flex gap-2">
            <Button variant="primary" className="flex-1" icon={<Wand2 size={17} />} onClick={saveAndRoute} disabled={busy || stopIds.length < 2}>
              {busy ? 'Se calculează…' : dirty || !current?.geometry ? 'Salvează și calculează traseul' : 'Recalculează traseul'}
            </Button>
            {current?.geometry && !dirty && (
              current.status === 'ACTIVE' ? (
                <Button onClick={() => setStatus('DRAFT')}>Ciornă</Button>
              ) : (
                <Button variant="signal" onClick={() => setStatus('ACTIVE')}>Activează</Button>
              )
            )}
          </div>
        </footer>
      </aside>

      <div className="relative min-w-0 flex-1">
        <MapView className="absolute inset-0" zoom={14} onClick={onMapClick} cursor={viaMode ? 'crosshair' : undefined}>
          {line && <RoutesLayer variants={lineVariants} lines={[line]} highlightVariantId={current?.id ?? -1} />}
          <StopsLayer stops={stops ?? []} onClick={onStopClick} />
          <SequenceLayer stops={stopIds.map((id) => stopMap.get(id)).filter(Boolean) as StopDto[]} color={color} />
          {vias.map((v, i) => (
            <DraggableMarker
              key={i}
              lat={v.lat}
              lng={v.lng}
              color="#14202B"
              size={22}
              label="Punct de trecere"
              onDragEnd={(p) => {
                setVias((list) => list.map((x, k) => (k === i ? { ...x, ...p } : x)));
                setDirty(true);
              }}
            />
          ))}
          <FitBounds points={fitPts} fitKey={`${lineId}-${dir}-${current?.id ?? 'n'}`} padding={80} />
        </MapView>
        {!viaMode && (
          <div className="pointer-events-none absolute left-4 top-4 rounded-xl bg-granit/90 px-3.5 py-2.5 text-sm text-white shadow-float">
            Apasă pe stații ca să le adaugi la {dir === 'OUTBOUND' ? 'tur' : 'retur'}.
          </div>
        )}
      </div>
    </div>
  );
}

/** Numerele de ordine ale stațiilor pe traseul editat */
function SequenceLayer({ stops, color }: { stops: StopDto[]; color: string }) {
  const data = useMemo(
    () =>
      fc(
        stops.map((s, i) => ({
          type: 'Feature' as const,
          properties: { n: String(i + 1) },
          geometry: { type: 'Point' as const, coordinates: [s.lng, s.lat] },
        })),
      ),
    [stops],
  );
  useGeoJsonLayer('stf-seq', data, () => [
    {
      id: 'stf-seq-circle',
      type: 'circle',
      source: 'stf-seq',
      paint: { 'circle-radius': 11, 'circle-color': '#14202B', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2, 'circle-translate': [14, -14] },
    },
    {
      id: 'stf-seq-text',
      type: 'symbol',
      source: 'stf-seq',
      layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-allow-overlap': true, 'text-offset': [1.27, -1.27] },
      paint: { 'text-color': '#fff' },
    },
  ]);
  void color;
  return null;
}

function providerLabel(p: string | null | undefined) {
  return p === 'openrouteservice' ? 'OpenRouteService' : p === 'osrm' ? 'OSRM' : p === 'valhalla' ? 'Valhalla' : p === 'straight' ? 'linii drepte' : '—';
}
