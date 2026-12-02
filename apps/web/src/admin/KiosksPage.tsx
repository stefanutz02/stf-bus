import { Ban, ExternalLink, MonitorSmartphone, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useFetch } from '../lib/useFetch';
import { fmtDateTime, timeAgo } from '../lib/format';
import { Button, EmptyState, useAction } from '../components/ui';
import { PageHeader } from './AdminLayout';
import clsx from '../lib/clsx';

export interface KioskRow {
  id: number;
  name: string;
  stopId: number;
  stopName: string;
  stopCode: string;
  createdAt: string;
  revokedAt: string | null;
  lastHeartbeatAt: string | null;
  online: boolean;
  lastIp: string | null;
  userAgent: string | null;
}

export function KiosksPage() {
  const { data: kiosks, reload } = useFetch<KioskRow[]>('/api/kiosks');
  const { run } = useAction();

  return (
    <div className="pb-10">
      <PageHeader
        title="Ecrane din stații"
        subtitle="Fiecare ecran are un token permanent, legat de o stație. Ecranul trimite un semnal la fiecare minut; peste 2,5 minute fără semnal apare ca offline."
        actions={
          <a href="/kiosk/setup" target="_blank" rel="noreferrer">
            <Button variant="primary" icon={<ExternalLink size={16} />}>Configurează un ecran</Button>
          </a>
        }
      />
      <div className="px-7">
        {kiosks?.length === 0 && (
          <EmptyState icon={<MonitorSmartphone size={28} />} title="Niciun ecran configurat">
            Deschide <code>/kiosk/setup</code> pe dispozitivul din stație, autentifică-te și alege stația.
          </EmptyState>
        )}
        {kiosks && kiosks.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-linie bg-hartie">
            <table className="w-full text-left">
              <thead className="border-b border-linie bg-ceata/60 text-sm text-piatra">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Stare</th>
                  <th className="px-4 py-2.5 font-semibold">Ecran</th>
                  <th className="px-4 py-2.5 font-semibold">Stația</th>
                  <th className="px-4 py-2.5 font-semibold">Ultimul semnal</th>
                  <th className="px-4 py-2.5 font-semibold">Configurat</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {kiosks.map((k) => (
                  <tr key={k.id} className="border-b border-linie last:border-0">
                    <td className="px-4 py-3">
                      <span
                        className={clsx(
                          'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-bold',
                          k.revokedAt ? 'bg-ceata-2 text-piatra' : k.online ? 'bg-brad/12 text-brad' : 'bg-caramida/10 text-caramida',
                        )}
                      >
                        <span className={clsx('size-2 rounded-full', k.revokedAt ? 'bg-piatra-2' : k.online ? 'live-dot bg-brad-viu' : 'bg-caramida')} />
                        {k.revokedAt ? 'Revocat' : k.online ? 'Online' : 'Offline'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{k.name}</div>
                      <div className="max-w-[16rem] truncate text-xs text-piatra" title={k.userAgent ?? ''}>{k.lastIp ?? '—'}</div>
                    </td>
                    <td className="px-4 py-3">{k.stopName} <span className="text-sm text-piatra">{k.stopCode}</span></td>
                    <td className="px-4 py-3 text-sm">{timeAgo(k.lastHeartbeatAt)}</td>
                    <td className="px-4 py-3 text-sm text-piatra">{fmtDateTime(k.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      {!k.revokedAt ? (
                        <Button
                          size="sm"
                          variant="danger"
                          icon={<Ban size={14} />}
                          onClick={async () => {
                            if (!confirm(`Revoci token-ul ecranului „${k.name}”? Ecranul se va opri și va trebui reconfigurat.`)) return;
                            await run(() => api.post(`/api/kiosks/${k.id}/revoke`), 'Token revocat.');
                            reload();
                          }}
                        >
                          Revocă
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<Trash2 size={14} />}
                          onClick={async () => {
                            await run(() => api.del(`/api/kiosks/${k.id}`), 'Ecranul a fost șters din listă.');
                            reload();
                          }}
                        >
                          Șterge
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
