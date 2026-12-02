import { useCallback, useMemo, useState } from 'react';
import { MapPin, Plus, Search, Trash2, X, Umbrella, MonitorSmartphone, MousePointerClick } from 'lucide-react';
import type { StopDto } from '@stfbus/shared';
import { api } from '../lib/api';
import { useFetch } from '../lib/useFetch';
import { norm } from '../lib/format';
import { MapView } from '../components/map/MapView';
import { StopsLayer } from '../components/map/layers';
import { DraggableMarker } from '../components/map/Markers';
import { BearingDial } from '../components/BearingDial';
import { Button, Field, Input, Toggle, useAction } from '../components/ui';
import clsx from '../lib/clsx';

type Draft = Omit<StopDto, 'id' | 'code' | 'isTemporary'> & { id?: number; code?: string; isTemporary?: boolean };

export function StopsPage() {
  const { data: stops, reload } = useFetch<StopDto[]>('/api/stops');
  const [q, setQ] = useState('');
  const [addMode, setAddMode] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const { run, busy } = useAction();

  const filtered = useMemo(() => (stops ?? []).filter((s) => !q || norm(`${s.name} ${s.code}`).includes(norm(q))), [stops, q]);
  // stația editată se afișează ca marcaj trasabil, nu în stratul comun
  const layerStops = useMemo(() => (stops ?? []).filter((s) => s.id !== draft?.id), [stops, draft?.id]);

  const onMapClick = useCallback(
    (p: { lat: number; lng: number }) => {
      if (!addMode) return;
      setDraft({ name: '', lat: p.lat, lng: p.lng, bearing: null, streetSide: 'right', hasShelter: false, hasSmartScreen: false, active: true, notes: null });
      setAddMode(false);
    },
    [addMode],
  );

  const save = async () => {
    if (!draft) return;
    const { id, isTemporary: _t, ...body } = draft;
    const r = await run(
      () => (id ? api.patch<StopDto>(`/api/stops/${id}`, body) : api.post<StopDto>('/api/stops', body)),
      id ? 'Stația a fost salvată.' : 'Stația a fost adăugată.',
    );
    if (r) {
      await reload();
      setDraft({ ...r });
    }
  };

  const remove = async () => {
    if (!draft?.id || !confirm(`Ștergi stația „${draft.name}”? Va fi scoasă și din trasee.`)) return;
    await run(() => api.del(`/api/stops/${draft.id}`), 'Stația a fost ștearsă.');
    setDraft(null);
    reload();
  };

  const bulk = async (patch: Record<string, unknown>, del = false) => {
    if (del && !confirm(`Ștergi ${checked.size} stații?`)) return;
    await run(() => api.post('/api/stops/bulk', { ids: [...checked], patch, delete: del }), del ? 'Stațiile au fost șterse.' : 'Stațiile au fost actualizate.');
    setChecked(new Set());
    reload();
  };

  const toggleCheck = (id: number) =>
    setChecked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="flex h-dvh">
      <div className="relative min-w-0 flex-1">
        <MapView className="absolute inset-0" zoom={14} onClick={onMapClick} cursor={addMode ? 'crosshair' : undefined}>
          <StopsLayer stops={layerStops} onClick={(s) => !addMode && setDraft({ ...s })} />
          {draft && (
            <DraggableMarker
              lat={draft.lat}
              lng={draft.lng}
              bearing={draft.bearing}
              size={34}
              onDragEnd={(p) => setDraft((d) => (d ? { ...d, ...p } : d))}
            />
          )}
        </MapView>
        <div className="pointer-events-none absolute left-4 top-4 flex gap-2">
          <Button
            variant={addMode ? 'signal' : 'primary'}
            className="pointer-events-auto shadow-float"
            icon={addMode ? <MousePointerClick size={18} /> : <Plus size={18} />}
            onClick={() => setAddMode((m) => !m)}
          >
            {addMode ? 'Apasă pe hartă unde e stația' : 'Adaugă stație'}
          </Button>
          {addMode && (
            <Button className="pointer-events-auto shadow-float" onClick={() => setAddMode(false)}>Renunță</Button>
          )}
        </div>
      </div>

      <aside className="flex w-[400px] shrink-0 flex-col border-l border-linie bg-hartie">
        {draft ? (
          <StopEditor draft={draft} onChange={setDraft} onClose={() => setDraft(null)} onSave={save} onDelete={remove} busy={busy} />
        ) : (
          <>
            <div className="border-b border-linie p-4">
              <h1 className="display text-2xl font-extrabold">Stații</h1>
              <p className="mt-1 text-sm text-piatra">
                {stops?.length ?? 0} stații. Apasă pe o stație ca s-o editezi; trage marcajul ca s-o muți exact.
              </p>
              <div className="relative mt-3">
                <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-piatra" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Caută după nume sau cod" className="pl-9" />
              </div>
            </div>
            {checked.size > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-linie bg-santier/25 px-4 py-2.5 text-sm">
                <span className="mr-1 font-semibold">{checked.size} selectate</span>
                <Button size="sm" onClick={() => bulk({ hasShelter: true })}>Cu copertină</Button>
                <Button size="sm" onClick={() => bulk({ hasSmartScreen: true })}>Cu ecran</Button>
                <Button size="sm" onClick={() => bulk({ active: false })}>Dezactivează</Button>
                <Button size="sm" onClick={() => bulk({ active: true })}>Activează</Button>
                <Button size="sm" variant="danger" icon={<Trash2 size={14} />} onClick={() => bulk({}, true)}>Șterge</Button>
                <button className="ml-auto text-piatra" onClick={() => setChecked(new Set())} aria-label="Golește selecția"><X size={16} /></button>
              </div>
            )}
            <ul className="flex-1 overflow-y-auto">
              {filtered.map((s) => (
                <li key={s.id} className="flex items-center gap-3 border-b border-linie px-4 py-2.5 hover:bg-ceata/50">
                  <input type="checkbox" checked={checked.has(s.id)} onChange={() => toggleCheck(s.id)} className="size-4 accent-granit" aria-label={`Selectează ${s.name}`} />
                  <button className="min-w-0 flex-1 text-left" onClick={() => setDraft({ ...s })}>
                    <div className={clsx('truncate font-semibold', !s.active && 'text-piatra line-through')}>{s.name}</div>
                    <div className="flex items-center gap-2 text-xs text-piatra">
                      <span>{s.code}</span>
                      {s.isTemporary && <span className="rounded bg-santier px-1 font-semibold text-granit">temporară</span>}
                      {s.bearing == null && <span className="text-caramida">fără direcție</span>}
                    </div>
                  </button>
                  <div className="flex gap-1.5 text-piatra">
                    {s.hasShelter && <Umbrella size={15} aria-label="Copertină" />}
                    {s.hasSmartScreen && <MonitorSmartphone size={15} aria-label="Ecran inteligent" />}
                  </div>
                </li>
              ))}
              {stops && stops.length === 0 && (
                <li className="p-5 text-sm text-piatra">
                  <MapPin className="mb-2" />
                  Nicio stație încă. Apasă „Adaugă stație”, apoi pe hartă, exact unde oprește autobuzul.
                </li>
              )}
            </ul>
          </>
        )}
      </aside>
    </div>
  );
}

function StopEditor({ draft, onChange, onClose, onSave, onDelete, busy }: { draft: Draft; onChange: (d: Draft) => void; onClose: () => void; onSave: () => void; onDelete: () => void; busy: boolean }) {
  return (
    <div className="flex h-full flex-col">
      <header className="flex items-start justify-between gap-3 border-b border-linie p-4">
        <div>
          <div className="text-sm text-piatra">{draft.id ? `Stația ${draft.code}` : 'Stație nouă'}</div>
          <h2 className="display text-xl font-extrabold">{draft.name || 'Fără nume'}</h2>
        </div>
        <button onClick={onClose} className="rounded-md p-1 text-piatra hover:bg-ceata" aria-label="Închide"><X size={20} /></button>
      </header>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <Field label="Nume">
          <Input autoFocus value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} placeholder="ex. Piața Ștefan cel Mare" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Cod scurt" hint="Gol = automat (S001…)">
            <Input value={draft.code ?? ''} onChange={(e) => onChange({ ...draft, code: e.target.value.toUpperCase() })} maxLength={12} />
          </Field>
          <Field label="Poziție">
            <div className="nums flex h-10 items-center text-sm text-piatra">{draft.lat.toFixed(5)}, {draft.lng.toFixed(5)}</div>
          </Field>
        </div>
        <Field label="Direcția de mers">
          <BearingDial value={draft.bearing} onChange={(bearing) => onChange({ ...draft, bearing })} />
        </Field>
        <Field label="Partea străzii">
          <div className="grid grid-cols-2 gap-2">
            {(['right', 'left'] as const).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => onChange({ ...draft, streetSide: side })}
                className={clsx('h-10 rounded-lg border font-semibold', draft.streetSide === side ? 'border-granit bg-granit text-white' : 'border-linie hover:border-piatra-2')}
              >
                {side === 'right' ? 'Dreapta' : 'Stânga'}
              </button>
            ))}
          </div>
        </Field>
        <div className="space-y-1 rounded-lg border border-linie px-3 py-2">
          <Toggle checked={draft.hasShelter} onChange={(hasShelter) => onChange({ ...draft, hasShelter })} label="Copertină" />
          <Toggle checked={draft.hasSmartScreen} onChange={(hasSmartScreen) => onChange({ ...draft, hasSmartScreen })} label="Ecran inteligent" />
          <Toggle checked={draft.active} onChange={(active) => onChange({ ...draft, active })} label="Stație activă" />
        </div>
        <Field label="Note interne">
          <Input value={draft.notes ?? ''} onChange={(e) => onChange({ ...draft, notes: e.target.value || null })} />
        </Field>
      </div>
      <footer className="flex items-center gap-2 border-t border-linie p-4">
        {draft.id && <Button variant="danger" icon={<Trash2 size={16} />} onClick={onDelete}>Șterge</Button>}
        <Button variant="primary" className="ml-auto" disabled={busy || draft.name.trim().length < 2} onClick={onSave}>
          {draft.id ? 'Salvează stația' : 'Adaugă stația'}
        </Button>
      </footer>
    </div>
  );
}
