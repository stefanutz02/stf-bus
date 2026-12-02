import { useState } from 'react';
import { Plus, Pencil, Trash2, AlertTriangle, CheckCircle2, Route as RouteIcon } from 'lucide-react';
import type { LineDto } from '@stfbus/shared';
import { checkLineColor, colorDistance, LINE_PALETTE } from '@stfbus/shared';
import { api } from '../lib/api';
import { useFetch } from '../lib/useFetch';
import { LineChip } from '../components/brand';
import { Button, EmptyState, Field, Input, Modal, Toggle, useAction } from '../components/ui';
import { PageHeader } from './AdminLayout';
import clsx from '../lib/clsx';

type Draft = Omit<LineDto, 'id'> & { id?: number };

export function LinesPage() {
  const { data: lines, reload } = useFetch<LineDto[]>('/api/lines');
  const [draft, setDraft] = useState<Draft | null>(null);
  const { run, busy } = useAction();

  const newDraft = (): Draft => {
    const used = new Set((lines ?? []).flatMap((l) => [l.colorOutbound, l.colorInbound]));
    const free = LINE_PALETTE.filter((c) => !used.has(c));
    const nextNum = (lines ?? []).reduce((m, l) => Math.max(m, Number(l.code.replace(/\D/g, '')) || 0), 0) + 1;
    return { code: `M${nextNum}`, name: '', colorOutbound: free[0] ?? '#E4002B', colorInbound: free[1] ?? '#0057B8', active: true };
  };

  const save = async () => {
    if (!draft) return;
    const { id, ...body } = draft;
    const r = await run(
      () => (id ? api.patch<LineDto & { warnings: string[] }>(`/api/lines/${id}`, body) : api.post<LineDto & { warnings: string[] }>('/api/lines', body)),
      id ? 'Linia a fost salvată.' : `Linia ${body.code.toUpperCase()} a fost adăugată.`,
    );
    if (r) {
      setDraft(null);
      reload();
    }
  };

  const remove = async (l: LineDto) => {
    if (!confirm(`Ștergi linia ${l.code}? Se șterg și traseele, orarele și rapoartele ei.`)) return;
    await run(() => api.del(`/api/lines/${l.id}`), `Linia ${l.code} a fost ștearsă.`);
    reload();
  };

  return (
    <div className="pb-10">
      <PageHeader
        title="Linii"
        subtitle="Fiecare linie are o culoare pentru tur și una pentru retur. Le vei vedea pe hartă, pe ecranele din stații și în aplicație."
        actions={<Button variant="primary" icon={<Plus size={18} />} onClick={() => setDraft(newDraft())}>Linie nouă</Button>}
      />
      <div className="px-7">
        {lines && lines.length === 0 && (
          <EmptyState
            icon={<RouteIcon size={28} />}
            title="Nicio linie încă"
            action={<Button variant="primary" icon={<Plus size={18} />} onClick={() => setDraft(newDraft())}>Adaugă prima linie</Button>}
          >
            Începe cu liniile (M1, M2, M3…), apoi pune stațiile pe hartă și construiește traseele.
          </EmptyState>
        )}
        {lines && lines.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-linie bg-hartie">
            <table className="w-full text-left">
              <thead className="border-b border-linie bg-ceata/60 text-sm text-piatra">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Linie</th>
                  <th className="px-4 py-2.5 font-semibold">Nume</th>
                  <th className="px-4 py-2.5 font-semibold">Tur</th>
                  <th className="px-4 py-2.5 font-semibold">Retur</th>
                  <th className="px-4 py-2.5 font-semibold">Stare</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.id} className="border-b border-linie last:border-0 hover:bg-ceata/40">
                    <td className="px-4 py-3"><LineChip code={l.code} color={l.colorOutbound} /></td>
                    <td className="px-4 py-3 font-semibold">{l.name}</td>
                    <td className="px-4 py-3"><ColorSwatch color={l.colorOutbound} /></td>
                    <td className="px-4 py-3"><ColorSwatch color={l.colorInbound} /></td>
                    <td className="px-4 py-3">
                      <span className={clsx('rounded-full px-2.5 py-0.5 text-sm font-semibold', l.active ? 'bg-brad/10 text-brad' : 'bg-ceata-2 text-piatra')}>
                        {l.active ? 'Activă' : 'Inactivă'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <Button size="sm" variant="ghost" icon={<Pencil size={15} />} onClick={() => setDraft({ ...l })}>Editează</Button>
                        <Button size="sm" variant="ghost" className="text-caramida" icon={<Trash2 size={15} />} onClick={() => remove(l)} aria-label={`Șterge ${l.code}`} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={!!draft}
        onClose={() => setDraft(null)}
        title={draft?.id ? `Editează linia ${draft.code}` : 'Linie nouă'}
        wide
        footer={
          <>
            <Button variant="ghost" onClick={() => setDraft(null)}>Renunță</Button>
            <Button variant="primary" disabled={busy || !draft?.name.trim() || !draft?.code.trim()} onClick={save}>
              {draft?.id ? 'Salvează linia' : 'Adaugă linia'}
            </Button>
          </>
        }
      >
        {draft && <LineForm draft={draft} onChange={setDraft} />}
      </Modal>
    </div>
  );
}

function ColorSwatch({ color }: { color: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-piatra">
      <span className="size-4 rounded" style={{ background: color }} />
      {color.toUpperCase()}
    </span>
  );
}

function LineForm({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  const tooSimilar = colorDistance(draft.colorOutbound, draft.colorInbound) < 80;
  return (
    <div className="grid gap-5 sm:grid-cols-[1fr_1.2fr]">
      <div className="space-y-4">
        <Field label="Cod" hint="Scurt, ca pe autobuz: M1, M2, 10, E3…">
          <Input value={draft.code} maxLength={8} onChange={(e) => onChange({ ...draft, code: e.target.value.toUpperCase() })} />
        </Field>
        <Field label="Nume" hint="Capetele de linie, de exemplu „Bl. 40 – Borzogheanu”">
          <Input value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} placeholder="Capăt 1 – Capăt 2" />
        </Field>
        <Toggle checked={draft.active} onChange={(active) => onChange({ ...draft, active })} label="Linie activă" description="Liniile inactive nu apar public și nu circulă în simulator." />
      </div>
      <div className="space-y-4">
        <ColorPicker label="Culoare tur" value={draft.colorOutbound} onChange={(colorOutbound) => onChange({ ...draft, colorOutbound })} code={draft.code} />
        <ColorPicker label="Culoare retur" value={draft.colorInbound} onChange={(colorInbound) => onChange({ ...draft, colorInbound })} code={draft.code} />
        {tooSimilar && (
          <p className="flex items-start gap-2 rounded-lg bg-caramida/10 px-3 py-2 text-sm font-semibold text-caramida">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" /> Turul și returul trebuie să aibă culori distincte, ca să se deosebească pe hartă.
          </p>
        )}
      </div>
    </div>
  );
}

function ColorPicker({ label, value, onChange, code }: { label: string; value: string; onChange: (c: string) => void; code: string }) {
  const check = checkLineColor(value);
  return (
    <div>
      <div className="mb-1.5 text-sm font-semibold text-granit-2">{label}</div>
      <div className="flex flex-wrap items-center gap-1.5">
        {LINE_PALETTE.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c)}
            className={clsx('size-7 rounded-md transition-transform hover:scale-110', c === value && 'ring-2 ring-granit ring-offset-2')}
            style={{ background: c }}
            aria-label={`Culoare ${c}`}
          />
        ))}
        <label className="relative ml-1 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-linie px-2 text-xs font-semibold">
          <input type="color" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} className="absolute inset-0 cursor-pointer opacity-0" />
          <span className="size-3.5 rounded-sm" style={{ background: value }} /> Altă culoare
        </label>
      </div>
      <div className="mt-2.5 flex items-center gap-3">
        <div className="flex items-center gap-2 rounded-lg bg-[#F2EFE9] px-2.5 py-2">
          <LineChip code={code || 'M1'} color={value} size="sm" />
          <span className="h-1.5 w-12 rounded-full" style={{ background: value }} />
        </div>
        <div className="flex items-center gap-2 rounded-lg bg-bistrita px-2.5 py-2">
          <LineChip code={code || 'M1'} color={value} size="sm" />
          <span className="h-1.5 w-12 rounded-full" style={{ background: value }} />
        </div>
        {check.ok ? (
          <span className="flex items-center gap-1 text-sm font-semibold text-brad"><CheckCircle2 size={16} /> Contrast bun</span>
        ) : (
          <span className="text-sm font-semibold text-caramida" title={check.warnings.join('\n')}>
            <AlertTriangle size={16} className="mr-1 inline" />
            {check.warnings[0]}
          </span>
        )}
      </div>
    </div>
  );
}
