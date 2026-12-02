import { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, CircleHelp, MessageSquareWarning, XCircle } from 'lucide-react';
import { useFetch } from '../lib/useFetch';
import { useSystem } from '../lib/realtime';
import { fmtDateTime, fmtTime } from '../lib/format';
import { LineChip } from '../components/brand';
import { EmptyState } from '../components/ui';
import { PageHeader } from './AdminLayout';
import clsx from '../lib/clsx';

export interface ReportRow {
  id: number;
  lineCode: string;
  color: string;
  stopName: string;
  direction: string | null;
  expectedAt: string | null;
  createdAt: string;
  source: 'KIOSK' | 'PUBLIC';
  gpsVerdict: 'BUS_SEEN' | 'NO_BUS' | 'UNKNOWN' | null;
  gpsDetail: string | null;
}
export interface ReportAggregate {
  key: string;
  lineCode: string;
  color: string;
  stopName: string;
  direction: string | null;
  expectedAt: string | null;
  count: number;
  alert: boolean;
  gpsVerdict: 'BUS_SEEN' | 'NO_BUS' | 'UNKNOWN';
  gpsDetail: string | null;
  lastAt: string;
}
export interface ReportsResponse {
  reports: ReportRow[];
  aggregates: ReportAggregate[];
  threshold: number;
}

export function VerdictBadge({ v }: { v: ReportRow['gpsVerdict'] }) {
  if (v === 'BUS_SEEN') return <span className="inline-flex items-center gap-1 text-sm font-semibold text-brad"><CheckCircle2 size={15} /> Autobuzul a trecut</span>;
  if (v === 'NO_BUS') return <span className="inline-flex items-center gap-1 text-sm font-semibold text-caramida"><XCircle size={15} /> Niciun autobuz pe GPS</span>;
  return <span className="inline-flex items-center gap-1 text-sm text-piatra"><CircleHelp size={15} /> Fără date GPS</span>;
}

/** Reîncarcă datele când serverul anunță un raport nou */
export function useReports() {
  const r = useFetch<ReportsResponse>('/api/reports?hours=24');
  const system = useSystem();
  useEffect(() => {
    void r.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [system]);
  return r;
}

export function ReportsPage() {
  const { data } = useReports();
  const alerts = data?.aggregates.filter((a) => a.alert) ?? [];

  return (
    <div className="pb-10">
      <PageHeader
        title="„Autobuzul nu a venit”"
        subtitle={`Semnalări din stații și din aplicație, în ultimele 24 de ore. ${data?.threshold ?? 3} sau mai multe pentru aceeași cursă devin alertă. Fiecare e verificată cu pozițiile GPS.`}
      />
      <div className="space-y-6 px-7">
        {alerts.length > 0 && (
          <section>
            <h2 className="mb-2 font-bold">Alerte</h2>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {alerts.map((a) => (
                <div key={a.key} className="flex overflow-hidden rounded-xl border border-caramida/40 bg-hartie">
                  <div className="w-2 bg-caramida" />
                  <div className="flex-1 p-4">
                    <div className="flex items-center gap-2">
                      <AlertTriangle size={18} className="text-caramida" />
                      <LineChip code={a.lineCode} color={a.color} size="sm" />
                      <span className="font-bold">{a.count} semnalări</span>
                    </div>
                    <p className="mt-2 font-semibold">{a.stopName}</p>
                    <p className="text-sm text-piatra">Cursa de la {a.expectedAt ? fmtTime(a.expectedAt) : '—'}, ultima semnalare la {fmtTime(a.lastAt)}</p>
                    <div className="mt-2"><VerdictBadge v={a.gpsVerdict} /></div>
                    {a.gpsDetail && <p className="mt-0.5 text-xs text-piatra">{a.gpsDetail}</p>}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {data && data.reports.length === 0 && (
          <EmptyState icon={<MessageSquareWarning size={28} />} title="Nicio semnalare în ultimele 24 de ore">
            Călătorii pot semnala de pe ecranul din stație sau din pagina stației, în aplicație.
          </EmptyState>
        )}

        {data && data.reports.length > 0 && (
          <section>
            <h2 className="mb-2 font-bold">Toate semnalările</h2>
            <div className="overflow-hidden rounded-xl border border-linie bg-hartie">
              <table className="w-full text-left">
                <thead className="border-b border-linie bg-ceata/60 text-sm text-piatra">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Când</th>
                    <th className="px-4 py-2.5 font-semibold">Linia</th>
                    <th className="px-4 py-2.5 font-semibold">Stația</th>
                    <th className="px-4 py-2.5 font-semibold">Cursa așteptată</th>
                    <th className="px-4 py-2.5 font-semibold">Sursă</th>
                    <th className="px-4 py-2.5 font-semibold">Corelare GPS</th>
                  </tr>
                </thead>
                <tbody>
                  {data.reports.map((r) => (
                    <tr key={r.id} className={clsx('border-b border-linie last:border-0', r.gpsVerdict === 'NO_BUS' && 'bg-caramida/[0.04]')}>
                      <td className="nums px-4 py-3 text-sm">{fmtDateTime(r.createdAt)}</td>
                      <td className="px-4 py-3"><LineChip code={r.lineCode} color={r.color} size="sm" /></td>
                      <td className="px-4 py-3 font-semibold">{r.stopName}</td>
                      <td className="nums px-4 py-3 text-sm">{r.expectedAt ? fmtTime(r.expectedAt) : '—'}</td>
                      <td className="px-4 py-3 text-sm">{r.source === 'KIOSK' ? 'Ecran stație' : 'Aplicație'}</td>
                      <td className="px-4 py-3" title={r.gpsDetail ?? ''}><VerdictBadge v={r.gpsVerdict} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
