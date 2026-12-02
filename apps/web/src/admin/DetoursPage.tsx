import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Construction, Hexagon, MapPinned, Undo2, X, Ban, CheckCircle2 } from 'lucide-react';
import type { Direction, LngLat, RouteVariantDto } from '@stfbus/shared';
import { api } from '../lib/api';
import { useFetch } from '../lib/useFetch';
import { useNetwork, useNow } from '../lib/realtime';
import { fmtDateTime, fmtDistance } from '../lib/format';
import { MapView, fc, useGeoJsonLayer } from '../components/map/MapView';
import { FitBounds, RoutesLayer } from '../components/map/layers';
import { LineChip } from '../components/brand';
import { Button, Field, Input, useAction, useToast } from '../components/ui';
import clsx from '../lib/clsx';

interface ClosureRow {
  id: number;
  name: string;
  reason: string | null;
  kind: 'POLYGON' | 'STREET';
  ring: LngLat[];
  validFrom: string;
  validTo: string;
  status: 'DRAFT' | 'APPLIED' | 'EXPIRED' | 'CANCELLED';
  detours: RouteVariantDto[];
}

interface StopRef { id: number; name: string; code: string; lat: number; lng: number }
interface StopOnDetour extends StopRef { alongM: number; servedBy: string[] }
interface Affected {
  variantId: number;
  lineId: number;
  lineCode: string;
  lineName: string;
  direction: Direction;
  color: string;
  normalGeometry: LngLat[];
  detourGeometry: LngLat[] | null;
  normalLengthM: number;
  detourLengthM: number | null;
  suspendedStops: StopRef[];
  stopsOnDetour: StopOnDetour[];
  provider: string | null;
  warning: string | null;
  error: string | null;
}
interface Proposal { closureId: number; affected: Affected[]; checkedVariants: number }

type Mode = { kind: 'idle' } | { kind: 'draw-polygon'; pts: LngLat[] } | { kind: 'draw-street'; pts: LngLat[]; ring: LngLat[] | null; path: LngLat[] | null };

const toLocalInput = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function DetoursPage() {
  const { data: closures, reload } = useFetch<ClosureRow[]>('/api/closures');
  const net = useNetwork();
  const { now } = useNow(30_000);
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const [form, setForm] = useState({ name: '', reason: '', from: '', to: '' });
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [choices, setChoices] = useState<Record<number, { accept: boolean; extra: Record<number, boolean> }>>({});
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [focusVariant, setFocusVariant] = useState<number | null>(null);
  const { run, busy } = useAction();
  const toast = useToast();

  const selected = closures?.find((c) => c.id === selectedId) ?? null;

  const startNew = (kind: 'draw-polygon' | 'draw-street') => {
    setSelectedId(null);
    setProposal(null);
    setForm({ name: '', reason: '', from: toLocalInput(now), to: toLocalInput(now + 4 * 3600e3) });
    setMode(kind === 'draw-polygon' ? { kind, pts: [] } : { kind, pts: [], ring: null, path: null });
  };

  const onMapClick = useCallback(
    async (p: { lat: number; lng: number }) => {
      if (mode.kind === 'draw-polygon') setMode({ ...mode, pts: [...mode.pts, [p.lng, p.lat]] });
      if (mode.kind === 'draw-street' && mode.pts.length < 2) {
        const pts: LngLat[] = [...mode.pts, [p.lng, p.lat]];
        setMode({ ...mode, pts });
        if (pts.length === 2) {
          const r = await run(() => api.post<{ ring: LngLat[]; path: LngLat[] }>('/api/closures/street-preview', { from: pts[0], to: pts[1] }));
          if (r) setMode({ kind: 'draw-street', pts, ring: r.ring, path: r.path });
        }
      }
    },
    [mode, run],
  );

  const ring: LngLat[] | null =
    mode.kind === 'draw-polygon' ? (mode.pts.length >= 3 ? [...mode.pts, mode.pts[0]] : null) : mode.kind === 'draw-street' ? mode.ring : null;

  const initChoices = (p: Proposal) => {
    const c: typeof choices = {};
    for (const a of p.affected) {
      c[a.variantId] = { accept: !a.error, extra: Object.fromEntries(a.stopsOnDetour.map((s) => [s.id, true])) };
    }
    setChoices(c);
    setFocusVariant(p.affected.find((a) => !a.error)?.variantId ?? null);
  };

  const createAndAnalyze = async () => {
    if (!ring) return;
    const r = await run(() =>
      api.post<{ id: number; proposal: Proposal }>('/api/closures', {
        name: form.name,
        reason: form.reason || null,
        kind: mode.kind === 'draw-street' ? 'STREET' : 'POLYGON',
        ring,
        validFrom: new Date(form.from).toISOString(),
        validTo: new Date(form.to).toISOString(),
      }),
    );
    if (r) {
      setMode({ kind: 'idle' });
      setProposal(r.proposal);
      initChoices(r.proposal);
      setSelectedId(r.id);
      reload();
      if (r.proposal.affected.length === 0) toast('info', 'Nicio linie activă nu trece prin această zonă.');
    }
  };

  const openClosure = async (c: ClosureRow) => {
    setMode({ kind: 'idle' });
    setSelectedId(c.id);
    setProposal(null);
    if (c.status === 'DRAFT') {
      const p = await run(() => api.get<Proposal>(`/api/closures/${c.id}/proposal`));
      if (p) {
        setProposal(p);
        initChoices(p);
      }
    }
  };

  const apply = async () => {
    if (!proposal) return;
    const body = {
      choices: proposal.affected
        .filter((a) => choices[a.variantId]?.accept && !a.error)
        .map((a) => ({
          variantId: a.variantId,
          extraStopIds: a.stopsOnDetour.filter((s) => choices[a.variantId].extra[s.id]).map((s) => s.id),
        })),
    };
    const r = await run(() => api.post(`/api/closures/${proposal.closureId}/apply`, body), 'Devierea a fost aplicată. Autobuzele și ecranele folosesc ruta ocolitoare.');
    if (r) {
      setProposal(null);
      reload();
    }
  };

  const cancel = async (c: ClosureRow) => {
    if (!confirm(`Anulezi închiderea „${c.name}”? Liniile revin imediat pe traseul normal.`)) return;
    await run(() => api.post(`/api/closures/${c.id}/cancel`), 'Liniile au revenit pe traseul normal.');
    reload();
  };

  const remove = async (c: ClosureRow) => {
    if (!confirm(`Ștergi închiderea „${c.name}”?`)) return;
    await run(() => api.del(`/api/closures/${c.id}`), 'Închiderea a fost ștearsă.');
    setSelectedId(null);
    setProposal(null);
    reload();
  };

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMode({ kind: 'idle' });
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);

  const statusOf = (c: ClosureRow) => {
    if (c.status === 'APPLIED') return Date.parse(c.validFrom) > now ? { label: 'Programată', cls: 'bg-santier/50' } : { label: 'Activă', cls: 'bg-santier' };
    return { DRAFT: { label: 'Ciornă', cls: 'bg-ceata-2' }, EXPIRED: { label: 'Expirată', cls: 'bg-ceata-2 text-piatra' }, CANCELLED: { label: 'Anulată', cls: 'bg-ceata-2 text-piatra' } }[c.status] ?? { label: c.status, cls: '' };
  };

  const focus = proposal?.affected.find((a) => a.variantId === focusVariant) ?? null;
  const fitPts: LngLat[] = focus?.detourGeometry ?? ring ?? selected?.ring ?? [];

  return (
    <div className="flex h-dvh">
      <aside className="flex w-[440px] shrink-0 flex-col border-r border-linie bg-hartie">
        <div className="border-b border-linie p-4">
          <h1 className="display text-2xl font-extrabold">Devieri</h1>
          <p className="mt-1 text-sm text-piatra">Desenează zona închisă sau alege tronsonul de stradă. Sistemul găsește liniile afectate și propune ruta ocolitoare, care sare peste stațiile din zonă și oprește doar în stații existente. Nu se aplică nimic până nu aprobi.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button variant={mode.kind === 'draw-polygon' ? 'signal' : 'primary'} icon={<Hexagon size={16} />} onClick={() => startNew('draw-polygon')}>Zonă închisă</Button>
            <Button variant={mode.kind === 'draw-street' ? 'signal' : 'secondary'} icon={<MapPinned size={16} />} onClick={() => startNew('draw-street')}>Tronson de stradă</Button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {mode.kind !== 'idle' && (
            <div className="space-y-3 border-b border-linie bg-santier/15 p-4">
              <p className="text-sm font-semibold">
                {mode.kind === 'draw-polygon'
                  ? mode.pts.length < 3
                    ? `Apasă pe hartă colțurile zonei (${mode.pts.length}/3 minim).`
                    : `${mode.pts.length} colțuri. Mai poți adăuga sau completezi detaliile.`
                  : mode.pts.length < 2
                    ? `Apasă pe începutul și pe sfârșitul tronsonului închis (${mode.pts.length}/2).`
                    : 'Tronsonul a fost găsit pe stradă.'}
              </p>
              {mode.kind === 'draw-polygon' && mode.pts.length > 0 && (
                <Button size="sm" variant="ghost" icon={<Undo2 size={14} />} onClick={() => setMode({ ...mode, pts: mode.pts.slice(0, -1) })}>Anulează ultimul colț</Button>
              )}
              <Field label="Nume">
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="ex. Centrul închis" />
              </Field>
              <Field label="Motiv (apare pe ecrane)">
                <Input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="ex. Festivalul Cetății" />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="De la"><Input type="datetime-local" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} /></Field>
                <Field label="Până la"><Input type="datetime-local" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} /></Field>
              </div>
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => setMode({ kind: 'idle' })}>Renunță</Button>
                <Button variant="primary" className="flex-1" disabled={busy || !ring || form.name.trim().length < 2} onClick={createAndAnalyze}>
                  {busy ? 'Se analizează…' : 'Găsește liniile afectate'}
                </Button>
              </div>
            </div>
          )}

          {proposal && (
            <div className="border-b border-linie p-4">
              <h2 className="font-bold">Propunere de deviere</h2>
              <p className="mb-3 text-sm text-piatra">
                {proposal.affected.length} {proposal.affected.length === 1 ? 'variantă afectată' : 'variante afectate'} din {proposal.checkedVariants} verificate.
              </p>
              <div className="space-y-3">
                {proposal.affected.map((a) => {
                  const ch = choices[a.variantId];
                  return (
                    <div
                      key={a.variantId}
                      className={clsx('rounded-xl border p-3 transition-colors', focusVariant === a.variantId ? 'border-granit' : 'border-linie')}
                      onMouseEnter={() => setFocusVariant(a.variantId)}
                    >
                      <label className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          className="size-4 accent-granit"
                          disabled={!!a.error}
                          checked={!!ch?.accept}
                          onChange={(e) => setChoices({ ...choices, [a.variantId]: { ...ch, accept: e.target.checked } })}
                        />
                        <LineChip code={a.lineCode} color={a.color} size="sm" />
                        <span className="font-semibold">{a.direction === 'OUTBOUND' ? 'Tur' : 'Retur'}</span>
                        {a.detourLengthM != null && (
                          <span className="nums ml-auto text-sm text-piatra">
                            {fmtDistance(a.normalLengthM)} → <b className="text-granit">{fmtDistance(a.detourLengthM)}</b>
                          </span>
                        )}
                      </label>
                      {a.error && <p className="mt-2 flex gap-1.5 text-sm font-semibold text-caramida"><AlertTriangle size={15} className="mt-0.5 shrink-0" />{a.error}</p>}
                      {a.warning && <p className="mt-2 text-xs text-piatra">{a.warning}</p>}
                      {a.suspendedStops.length > 0 && (
                        <div className="mt-2 text-sm">
                          <span className="text-piatra">Stații ocolite (nu se oprește): </span>
                          <span className="font-semibold text-caramida">{a.suspendedStops.map((s) => s.name).join(', ')}</span>
                        </div>
                      )}
                      {!a.error && (
                        <div className="mt-2 space-y-1">
                          <div className="text-sm text-piatra">
                            {a.stopsOnDetour.length > 0
                              ? 'Oprește și în stațiile existente de pe ruta ocolitoare:'
                              : 'Nu există alte stații pe ruta ocolitoare; autobuzul oprește doar în stațiile proprii rămase.'}
                          </div>
                          {a.stopsOnDetour.map((s) => (
                            <label key={s.id} className="flex items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                className="size-4 accent-granit"
                                checked={!!ch?.extra[s.id]}
                                onChange={(e) => setChoices({ ...choices, [a.variantId]: { ...ch, extra: { ...ch.extra, [s.id]: e.target.checked } } })}
                              />
                              <span className="font-semibold">{s.name}</span>
                              <span className="text-xs text-piatra">{s.code}{s.servedBy.length > 0 && ` · ${s.servedBy.join(', ')}`}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {proposal.affected.some((a) => !a.error) && (
                <Button variant="signal" size="lg" className="mt-4 w-full" icon={<Construction size={18} />} disabled={busy || !Object.values(choices).some((c) => c.accept)} onClick={apply}>
                  Aplică devierea
                </Button>
              )}
              <p className="mt-2 text-xs text-piatra">La sfârșitul intervalului liniile revin automat pe traseul normal.</p>
            </div>
          )}

          <ul>
            {closures?.map((c) => {
              const st = statusOf(c);
              return (
                <li key={c.id} className={clsx('border-b border-linie', selectedId === c.id && 'bg-ceata/60')}>
                  <button className="w-full px-4 py-3 text-left" onClick={() => openClosure(c)}>
                    <div className="flex items-center gap-2">
                      <span className={clsx('rounded-full px-2 py-0.5 text-xs font-bold text-granit', st.cls)}>{st.label}</span>
                      <span className="font-semibold">{c.name}</span>
                    </div>
                    <div className="mt-1 text-sm text-piatra">
                      {fmtDateTime(c.validFrom)} – {fmtDateTime(c.validTo)}
                      {c.reason && ` · ${c.reason}`}
                    </div>
                    {c.detours.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {c.detours.map((d) => {
                          const l = net?.lines.find((x) => x.id === d.lineId);
                          return l ? <LineChip key={d.id} code={l.code} color={d.direction === 'OUTBOUND' ? l.colorOutbound : l.colorInbound} size="sm" muted={d.status !== 'ACTIVE'} /> : null;
                        })}
                      </div>
                    )}
                  </button>
                  {selectedId === c.id && (
                    <div className="flex gap-2 px-4 pb-3">
                      {c.status === 'APPLIED' && <Button size="sm" variant="danger" icon={<Ban size={14} />} onClick={() => cancel(c)}>Anulează devierea</Button>}
                      {c.status !== 'APPLIED' && <Button size="sm" variant="ghost" icon={<X size={14} />} onClick={() => remove(c)}>Șterge</Button>}
                    </div>
                  )}
                </li>
              );
            })}
            {closures?.length === 0 && mode.kind === 'idle' && (
              <li className="p-5 text-sm text-piatra">
                <CheckCircle2 className="mb-2 text-brad" /> Nicio închidere. Toate liniile circulă pe traseul normal.
              </li>
            )}
          </ul>
        </div>
      </aside>

      <div className="relative min-w-0 flex-1">
        <MapView className="absolute inset-0" zoom={14} onClick={onMapClick} cursor={mode.kind !== 'idle' ? 'crosshair' : undefined}>
          {net && <RoutesLayer variants={net.variants} lines={net.lines} highlightVariantId={focus ? -1 : undefined} />}
          {(closures ?? []).filter((c) => c.status === 'APPLIED' || c.id === selectedId).map((c) => (
            <ClosureArea key={c.id} id={`stf-closure-${c.id}`} ring={c.ring} />
          ))}
          {ring && <ClosureArea id="stf-closure-draft" ring={ring} />}
          {mode.kind === 'draw-polygon' && <DraftVertices pts={mode.pts} />}
          {mode.kind === 'draw-street' && <DraftVertices pts={mode.pts} />}
          {focus && <Comparison a={focus} />}
          <FitBounds points={fitPts} fitKey={`${selectedId}-${focusVariant}-${proposal?.closureId}`} padding={90} />
        </MapView>
        {focus && (
          <div className="pointer-events-none absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-5 whitespace-nowrap rounded-xl bg-hartie px-4 py-2.5 text-sm shadow-float">
            <span className="flex items-center gap-2"><span className="h-1 w-8 rounded-full border-t-[3px] border-dashed border-piatra" />Traseu normal</span>
            <span className="flex items-center gap-2"><span className="h-1.5 w-8 rounded-full" style={{ background: focus.color }} />Ruta ocolitoare</span>
            <span className="flex items-center gap-2"><span className="size-3 rounded-full border-[3px] border-granit bg-white" />Oprește aici</span>
            <span className="flex items-center gap-2"><span className="display font-black text-caramida">×</span>Stație ocolită</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** Zona închisă: galben de șantier cu contur granit */
function ClosureArea({ id, ring }: { id: string; ring: LngLat[] }) {
  const data = useMemo(() => fc([{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }]), [ring]);
  useGeoJsonLayer(id, data, () => [
    { id: `${id}-fill`, type: 'fill', source: id, paint: { 'fill-color': '#FFC930', 'fill-opacity': 0.35 } },
    { id: `${id}-line`, type: 'line', source: id, paint: { 'line-color': '#14202B', 'line-width': 2.5, 'line-dasharray': [2, 1.5] } },
  ]);
  return null;
}

function DraftVertices({ pts }: { pts: LngLat[] }) {
  const data = useMemo(() => fc(pts.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } }))), [pts]);
  useGeoJsonLayer('stf-draft-pts', data, () => [
    { id: 'stf-draft-pts-c', type: 'circle', source: 'stf-draft-pts', paint: { 'circle-radius': 6, 'circle-color': '#FFC930', 'circle-stroke-color': '#14202B', 'circle-stroke-width': 2.5 } },
  ]);
  return null;
}

/** Normal (punctat, gri) vs. ocolire (culoarea liniei), stații ocolite și stații existente pe ocolire */
function Comparison({ a }: { a: Affected }) {
  const data = useMemo(
    () =>
      fc([
        { type: 'Feature', properties: { k: 'normal' }, geometry: { type: 'LineString', coordinates: a.normalGeometry } },
        ...(a.detourGeometry ? [{ type: 'Feature' as const, properties: { k: 'detour', color: a.color }, geometry: { type: 'LineString' as const, coordinates: a.detourGeometry } }] : []),
        ...a.stopsOnDetour.map((t) => ({ type: 'Feature' as const, properties: { k: 'extra' }, geometry: { type: 'Point' as const, coordinates: [t.lng, t.lat] } })),
        ...a.suspendedStops.map((t) => ({ type: 'Feature' as const, properties: { k: 'susp' }, geometry: { type: 'Point' as const, coordinates: [t.lng, t.lat] } })),
      ]),
    [a],
  );
  useGeoJsonLayer('stf-cmp', data, () => [
    { id: 'stf-cmp-normal', type: 'line', source: 'stf-cmp', filter: ['==', ['get', 'k'], 'normal'], paint: { 'line-color': '#5B6B78', 'line-width': 4, 'line-dasharray': [1.2, 1.2] } },
    { id: 'stf-cmp-detour-casing', type: 'line', source: 'stf-cmp', filter: ['==', ['get', 'k'], 'detour'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 10 } },
    { id: 'stf-cmp-detour', type: 'line', source: 'stf-cmp', filter: ['==', ['get', 'k'], 'detour'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 6 } },
    { id: 'stf-cmp-extra', type: 'circle', source: 'stf-cmp', filter: ['==', ['get', 'k'], 'extra'], paint: { 'circle-radius': 7, 'circle-color': '#FFFFFF', 'circle-stroke-color': '#14202B', 'circle-stroke-width': 3 } },
    { id: 'stf-cmp-susp', type: 'symbol', source: 'stf-cmp', filter: ['==', ['get', 'k'], 'susp'], layout: { 'text-field': '×', 'text-font': ['Noto Sans Bold'], 'text-size': 26, 'text-allow-overlap': true }, paint: { 'text-color': '#C8401F', 'text-halo-color': '#FFFFFF', 'text-halo-width': 2 } },
  ]);
  return null;
}

