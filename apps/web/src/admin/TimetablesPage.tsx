import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Copy, Plus, Wand2, X } from 'lucide-react';
import type { DayType, Direction, LineDto } from '@stfbus/shared';
import { DAY_TYPE_LABEL, generateDepartures } from '@stfbus/shared';
import { api } from '../lib/api';
import { useFetch } from '../lib/useFetch';
import { LineChip } from '../components/brand';
import { Button, EmptyState, Field, Input, useAction } from '../components/ui';
import { PageHeader } from './AdminLayout';
import clsx from '../lib/clsx';

interface TimetableRow {
  lineId: number;
  direction: Direction;
  dayType: DayType;
  departures: string[];
}

const DAY_TYPES: DayType[] = ['WEEKDAY', 'SATURDAY', 'SUNDAY'];

export function TimetablesPage() {
  const { data: lines } = useFetch<LineDto[]>('/api/lines');
  const [lineId, setLineId] = useState<number | null>(null);
  const { data: rows, reload } = useFetch<TimetableRow[]>(lineId ? `/api/lines/${lineId}/timetables` : null);
  const [dir, setDir] = useState<Direction>('OUTBOUND');
  const [day, setDay] = useState<DayType>('WEEKDAY');
  const [deps, setDeps] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [gen, setGen] = useState({ from: '05:30', to: '22:30', every: 15 });
  const [manual, setManual] = useState('');
  const { run, busy } = useAction();

  useEffect(() => {
    if (!lineId && lines?.length) setLineId(lines[0].id);
  }, [lines, lineId]);

  const saved = useMemo(() => rows?.find((r) => r.direction === dir && r.dayType === day)?.departures ?? [], [rows, dir, day]);
  useEffect(() => {
    setDeps(saved);
    setDirty(false);
  }, [saved]);

  const line = lines?.find((l) => l.id === lineId);
  const color = line ? (dir === 'OUTBOUND' ? line.colorOutbound : line.colorInbound) : '#14202B';
  const set = (d: string[]) => {
    setDeps([...new Set(d)].sort());
    setDirty(true);
  };

  const save = async (targets: { direction: Direction; dayType: DayType }[] = [{ direction: dir, dayType: day }]) => {
    if (!lineId) return;
    await run(async () => {
      for (const t of targets) await api.put('/api/timetables', { lineId, ...t, departures: deps });
    }, targets.length > 1 ? 'Orarul a fost copiat.' : 'Orarul a fost salvat.');
    setDirty(false);
    reload();
  };

  const count = (d: Direction, t: DayType) => rows?.find((r) => r.direction === d && r.dayType === t)?.departures.length ?? 0;

  // grupăm pe ore pentru afișare, ca un orar de stație
  const byHour = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const d of deps) m.set(d.slice(0, 2), [...(m.get(d.slice(0, 2)) ?? []), d.slice(3)]);
    return [...m.entries()];
  }, [deps]);

  if (lines && lines.length === 0)
    return (
      <div className="p-7">
        <EmptyState icon={<CalendarClock size={28} />} title="Adaugă mai întâi o linie">Orarele se definesc pe linie, sens și tip de zi.</EmptyState>
      </div>
    );

  return (
    <div className="pb-10">
      <PageHeader title="Orare" subtitle="Plecările de la capăt, pe tip de zi și pe sens. Simulatorul pornește autobuzele exact la aceste ore." />
      <div className="grid gap-6 px-7 lg:grid-cols-[280px_1fr]">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {lines?.map((l) => (
              <button key={l.id} onClick={() => setLineId(l.id)} className={clsx('rounded-[0.55rem] p-0.5', l.id === lineId ? 'ring-2 ring-granit' : 'opacity-60 hover:opacity-100')}>
                <LineChip code={l.code} color={l.colorOutbound} size="sm" />
              </button>
            ))}
          </div>
          {line && <p className="font-semibold">{line.name}</p>}
          <div className="overflow-hidden rounded-xl border border-linie bg-hartie">
            {(['OUTBOUND', 'INBOUND'] as Direction[]).map((d) => (
              <div key={d} className="border-b border-linie last:border-0">
                <div className="flex items-center gap-2 px-3 pt-2.5 text-sm font-bold">
                  <span className="size-2.5 rounded-full" style={{ background: line ? (d === 'OUTBOUND' ? line.colorOutbound : line.colorInbound) : '#000' }} />
                  {d === 'OUTBOUND' ? 'Tur' : 'Retur'}
                </div>
                {DAY_TYPES.map((t) => (
                  <button
                    key={t}
                    onClick={() => {
                      if (dirty && !confirm('Ai modificări nesalvate. Continui fără să salvezi?')) return;
                      setDir(d);
                      setDay(t);
                    }}
                    className={clsx('flex w-full items-center justify-between px-3 py-2 text-left text-[0.95rem]', d === dir && t === day ? 'bg-granit text-white' : 'hover:bg-ceata')}
                  >
                    <span>{DAY_TYPE_LABEL[t]}</span>
                    <span className="nums text-sm opacity-70">{count(d, t)} plecări</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-5">
          <div className="rounded-xl border border-linie bg-hartie p-4">
            <h2 className="mb-3 flex items-center gap-2 font-bold"><Wand2 size={17} /> Generare rapidă</h2>
            <div className="flex flex-wrap items-end gap-3">
              <span className="pb-2.5">La fiecare</span>
              <Field label="Minute" className="w-24">
                <Input type="number" min={1} max={180} value={gen.every} onChange={(e) => setGen({ ...gen, every: Number(e.target.value) })} />
              </Field>
              <span className="pb-2.5">între</span>
              <Field label="De la" className="w-32">
                <Input type="time" value={gen.from} onChange={(e) => setGen({ ...gen, from: e.target.value })} />
              </Field>
              <span className="pb-2.5">și</span>
              <Field label="Până la" className="w-32">
                <Input type="time" value={gen.to} onChange={(e) => setGen({ ...gen, to: e.target.value })} />
              </Field>
              <Button onClick={() => set([...deps, ...generateDepartures(gen.from, gen.to, gen.every)])}>Adaugă la orar</Button>
              <Button variant="ghost" onClick={() => set(generateDepartures(gen.from, gen.to, gen.every))}>Înlocuiește orarul</Button>
            </div>
          </div>

          <div className="rounded-xl border border-linie bg-hartie">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-linie px-4 py-3">
              <div className="flex items-center gap-3">
                {line && <LineChip code={line.code} color={color} />}
                <div>
                  <div className="font-bold">{dir === 'OUTBOUND' ? 'Tur' : 'Retur'} · {DAY_TYPE_LABEL[day]}</div>
                  <div className="text-sm text-piatra">{deps.length} plecări{dirty && ' · nesalvat'}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <form
                  className="flex gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (/^\d{1,2}:\d{2}$/.test(manual)) set([...deps, manual.padStart(5, '0')]);
                    setManual('');
                  }}
                >
                  <Input type="time" value={manual} onChange={(e) => setManual(e.target.value)} className="w-32" aria-label="Oră de plecare" />
                  <Button type="submit" icon={<Plus size={16} />}>Adaugă</Button>
                </form>
                {deps.length > 0 && <Button variant="ghost" onClick={() => set([])}>Golește</Button>}
              </div>
            </header>
            <div className="p-4">
              {deps.length === 0 ? (
                <p className="text-sm text-piatra">Nicio plecare. Folosește generarea rapidă sau adaugă orele manual.</p>
              ) : (
                <div className="divide-y divide-linie">
                  {byHour.map(([h, mins]) => (
                    <div key={h} className="flex items-center gap-4 py-1.5">
                      <span className="display nums w-10 text-xl font-extrabold">{h}</span>
                      <div className="flex flex-wrap gap-1">
                        {mins.map((m) => (
                          <button
                            key={m}
                            onClick={() => set(deps.filter((d) => d !== `${h}:${m}`))}
                            className="nums group inline-flex h-7 items-center gap-1 rounded-md px-2 text-sm font-semibold transition-colors hover:bg-caramida hover:text-white"
                            style={{ background: `${color}1f` }}
                            title="Apasă ca s-o ștergi"
                          >
                            {m}
                            <X size={12} className="hidden group-hover:block" />
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-linie px-4 py-3">
              <Button
                variant="ghost"
                icon={<Copy size={15} />}
                disabled={busy}
                onClick={() => save(DAY_TYPES.map((t) => ({ direction: dir, dayType: t })))}
                title="Salvează același orar pentru toate tipurile de zi, pe acest sens"
              >
                Folosește pentru toate zilele
              </Button>
              <Button variant="primary" disabled={busy || !dirty} onClick={() => save()}>Salvează orarul</Button>
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
}
