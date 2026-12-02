import { useMemo, useState } from 'react';
import { Bus, Copy, History, KeyRound, Plus, Trash2, Pencil } from 'lucide-react';
import type { LineDto, LngLat } from '@stfbus/shared';
import { api } from '../lib/api';
import { useFetch } from '../lib/useFetch';
import { fmtTime } from '../lib/format';
import { LineChip } from '../components/brand';
import { Button, EmptyState, Field, Input, Modal, Select, useAction, useToast } from '../components/ui';
import { MapView, fc, useGeoJsonLayer } from '../components/map/MapView';
import { FitBounds } from '../components/map/layers';
import { PageHeader } from './AdminLayout';

export interface VehicleRow {
  id: number;
  fleetNumber: string;
  plate: string;
  lineId: number | null;
  gpsDeviceId: string;
  gpsToken: string;
  status: 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE';
}

const STATUS: Record<VehicleRow['status'], string> = { ACTIVE: 'În serviciu', MAINTENANCE: 'În service', INACTIVE: 'Retras' };

export function VehiclesPage() {
  const { data: vehicles, reload } = useFetch<VehicleRow[]>('/api/vehicles');
  const { data: lines } = useFetch<LineDto[]>('/api/lines');
  const [draft, setDraft] = useState<Partial<VehicleRow> | null>(null);
  const [history, setHistory] = useState<VehicleRow | null>(null);
  const { run, busy } = useAction();
  const toast = useToast();
  const lineMap = useMemo(() => new Map((lines ?? []).map((l) => [l.id, l])), [lines]);

  const save = async () => {
    if (!draft) return;
    const body = { fleetNumber: draft.fleetNumber, plate: draft.plate, lineId: draft.lineId ?? null, gpsDeviceId: draft.gpsDeviceId || undefined, status: draft.status ?? 'ACTIVE' };
    const r = await run(() => (draft.id ? api.patch(`/api/vehicles/${draft.id}`, body) : api.post('/api/vehicles', body)), draft.id ? 'Autobuzul a fost salvat.' : 'Autobuzul a fost adăugat.');
    if (r) {
      setDraft(null);
      reload();
    }
  };

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    toast('ok', 'Copiat.');
  };

  return (
    <div className="pb-10">
      <PageHeader
        title="Autobuze"
        subtitle="Fiecare autobuz are un dispozitiv GPS cu un token propriu. Simulatorul folosește aceleași token-uri ca un GPS real."
        actions={<Button variant="primary" icon={<Plus size={18} />} onClick={() => setDraft({ status: 'ACTIVE', lineId: lines?.[0]?.id ?? null })}>Autobuz nou</Button>}
      />
      <div className="px-7">
        {vehicles && vehicles.length === 0 && (
          <EmptyState icon={<Bus size={28} />} title="Niciun autobuz încă">
            Adaugă autobuzele și asignează-le pe linii. Simulatorul le va porni din capătul liniei, la orele din orar.
          </EmptyState>
        )}
        {vehicles && vehicles.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-linie bg-hartie">
            <table className="w-full text-left">
              <thead className="border-b border-linie bg-ceata/60 text-sm text-piatra">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Nr. parc</th>
                  <th className="px-4 py-2.5 font-semibold">Înmatriculare</th>
                  <th className="px-4 py-2.5 font-semibold">Linie</th>
                  <th className="px-4 py-2.5 font-semibold">Dispozitiv GPS</th>
                  <th className="px-4 py-2.5 font-semibold">Stare</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {vehicles.map((v) => {
                  const l = v.lineId ? lineMap.get(v.lineId) : null;
                  return (
                    <tr key={v.id} className="border-b border-linie last:border-0">
                      <td className="display px-4 py-3 text-lg font-extrabold">{v.fleetNumber}</td>
                      <td className="nums px-4 py-3">{v.plate}</td>
                      <td className="px-4 py-3">{l ? <LineChip code={l.code} color={l.colorOutbound} size="sm" /> : <span className="text-piatra">neasignat</span>}</td>
                      <td className="px-4 py-3 text-sm">
                        <div className="font-semibold">{v.gpsDeviceId}</div>
                        <button onClick={() => copy(v.gpsToken)} className="inline-flex items-center gap-1 text-piatra hover:text-granit" title="Copiază token-ul">
                          <KeyRound size={13} /> {v.gpsToken.slice(0, 8)}… <Copy size={12} />
                        </button>
                      </td>
                      <td className="px-4 py-3 text-sm">{STATUS[v.status]}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1">
                          <Button size="sm" variant="ghost" icon={<History size={15} />} onClick={() => setHistory(v)}>Istoric</Button>
                          <Button size="sm" variant="ghost" icon={<Pencil size={15} />} onClick={() => setDraft(v)}>Editează</Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-caramida"
                            icon={<Trash2 size={15} />}
                            aria-label="Șterge"
                            onClick={async () => {
                              if (!confirm(`Ștergi autobuzul ${v.fleetNumber}?`)) return;
                              await run(() => api.del(`/api/vehicles/${v.id}`), 'Autobuzul a fost șters.');
                              reload();
                            }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={!!draft}
        onClose={() => setDraft(null)}
        title={draft?.id ? `Autobuzul ${draft.fleetNumber}` : 'Autobuz nou'}
        footer={
          <>
            {draft?.id && (
              <Button
                variant="ghost"
                className="mr-auto"
                icon={<KeyRound size={15} />}
                onClick={async () => {
                  if (!confirm('Generezi un token nou? Dispozitivul GPS va trebui reconfigurat.')) return;
                  await run(() => api.post(`/api/vehicles/${draft.id}/regenerate-token`), 'Token nou generat.');
                  reload();
                  setDraft(null);
                }}
              >
                Token nou
              </Button>
            )}
            <Button variant="ghost" onClick={() => setDraft(null)}>Renunță</Button>
            <Button variant="primary" onClick={save} disabled={busy || !draft?.fleetNumber || !draft?.plate}>{draft?.id ? 'Salvează' : 'Adaugă autobuzul'}</Button>
          </>
        }
      >
        {draft && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Număr de parc">
              <Input value={draft.fleetNumber ?? ''} onChange={(e) => setDraft({ ...draft, fleetNumber: e.target.value })} placeholder="ex. 104" />
            </Field>
            <Field label="Număr de înmatriculare">
              <Input value={draft.plate ?? ''} onChange={(e) => setDraft({ ...draft, plate: e.target.value.toUpperCase() })} placeholder="NT 10 STF" />
            </Field>
            <Field label="Linie">
              <Select value={draft.lineId ?? ''} onChange={(e) => setDraft({ ...draft, lineId: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Neasignat</option>
                {lines?.map((l) => <option key={l.id} value={l.id}>{l.code} · {l.name}</option>)}
              </Select>
            </Field>
            <Field label="Stare">
              <Select value={draft.status ?? 'ACTIVE'} onChange={(e) => setDraft({ ...draft, status: e.target.value as VehicleRow['status'] })}>
                {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="ID dispozitiv GPS" hint="Gol = GPS-<nr. parc>" className="sm:col-span-2">
              <Input value={draft.gpsDeviceId ?? ''} onChange={(e) => setDraft({ ...draft, gpsDeviceId: e.target.value })} />
            </Field>
          </div>
        )}
      </Modal>

      <Modal open={!!history} onClose={() => setHistory(null)} title={`Istoricul autobuzului ${history?.fleetNumber ?? ''}`} wide>
        {history && <HistoryMap vehicle={history} color={history.lineId ? lineMap.get(history.lineId)?.colorOutbound ?? '#14202B' : '#14202B'} />}
      </Modal>
    </div>
  );
}

function HistoryMap({ vehicle, color }: { vehicle: VehicleRow; color: string }) {
  const from = useMemo(() => new Date(Date.now() - 3 * 3600e3).toISOString(), []);
  const { data } = useFetch<{ lat: number; lng: number; at: string; speedKmh: number }[]>(`/api/vehicles/${vehicle.id}/history?from=${from}`);
  const pts: LngLat[] = (data ?? []).map((p) => [p.lng, p.lat]);
  return (
    <div>
      <p className="mb-3 text-sm text-piatra">
        {data?.length ? `${data.length} poziții în ultimele 3 ore · ultima la ${fmtTime(data[data.length - 1].at)}` : 'Nicio poziție înregistrată în ultimele 3 ore.'}
      </p>
      <MapView className="h-[420px] overflow-hidden rounded-xl" zoom={13}>
        <Track pts={pts} color={color} />
        <FitBounds points={pts} fitKey={pts.length} />
      </MapView>
    </div>
  );
}

function Track({ pts, color }: { pts: LngLat[]; color: string }) {
  const data = useMemo(() => fc(pts.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts } }] : []), [pts]);
  useGeoJsonLayer('stf-track', data, () => [
    { id: 'stf-track-line', type: 'line', source: 'stf-track', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': 4 } },
  ]);
  return null;
}
