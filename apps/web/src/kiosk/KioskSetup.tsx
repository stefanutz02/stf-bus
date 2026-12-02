import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { CheckCircle2, MonitorSmartphone, Search } from 'lucide-react';
import type { StopDto } from '@stfbus/shared';
import { api, tokens } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useFetch } from '../lib/useFetch';
import { norm } from '../lib/format';
import { LoginForm } from '../admin/LoginPage';
import { LogoMark } from '../components/brand';
import { Button, Field, Input, useAction } from '../components/ui';
import { KIOSK_CACHE } from './useKiosk';
import clsx from '../lib/clsx';

/**
 * /kiosk/setup – configurarea unui ecran din stație.
 * 1. autentificare admin; 2. alegerea stației; 3. token permanent salvat pe dispozitiv.
 */
export function KioskSetup() {
  const { user, ready } = useAuth();
  const nav = useNavigate();
  const [stopId, setStopId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [q, setQ] = useState('');
  const { run, busy } = useAction();
  const { data: stops } = useFetch<StopDto[]>(user ? '/api/stops' : null);
  const configured = !!tokens.kiosk;

  const list = useMemo(() => (stops ?? []).filter((s) => s.active && (!q || norm(`${s.name} ${s.code}`).includes(norm(q)))), [stops, q]);
  const chosen = stops?.find((s) => s.id === stopId);

  const configure = async () => {
    if (!stopId) return;
    const r = await run(() => api.post<{ token: string }>('/api/kiosks', { stopId, name: name || undefined }));
    if (r) {
      tokens.kiosk = r.token;
      localStorage.removeItem(KIOSK_CACHE);
      nav('/kiosk', { replace: true });
    }
  };

  if (!ready) return null;
  return (
    <div className="min-h-dvh bg-ceata">
      <div className="mx-auto max-w-xl px-5 py-10">
        <div className="flex items-center gap-3">
          <LogoMark size={44} />
          <div>
            <h1 className="display text-2xl font-extrabold">Configurare ecran de stație</h1>
            <p className="text-piatra">Ecranul va afișa mereu stația aleasă, și după restart.</p>
          </div>
        </div>

        {configured && (
          <div className="mt-6 flex items-start gap-3 rounded-xl border border-linie bg-hartie p-4">
            <CheckCircle2 className="mt-0.5 shrink-0 text-brad" />
            <div className="flex-1 text-sm">
              Acest dispozitiv este deja configurat. Dacă alegi altă stație, se generează un token nou; pe cel vechi îl poți revoca din administrare.
              <div className="mt-2"><Button size="sm" onClick={() => nav('/kiosk')}>Deschide ecranul</Button></div>
            </div>
          </div>
        )}

        <ol className="mt-8 space-y-6">
          <li className="rounded-2xl border border-linie bg-hartie p-5">
            <h2 className="mb-3 font-bold">1. Autentificare administrator</h2>
            {user ? <p className="text-sm text-piatra">Autentificat ca <b className="text-granit">{user.name}</b> ({user.email}).</p> : <LoginForm compact onDone={() => {}} />}
          </li>

          <li className={clsx('rounded-2xl border border-linie bg-hartie p-5', !user && 'opacity-50')}>
            <h2 className="mb-3 font-bold">2. Alege stația</h2>
            {user && (
              <>
                <div className="relative">
                  <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-piatra" />
                  <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Caută stația" className="pl-9" />
                </div>
                <ul className="mt-2 max-h-72 overflow-y-auto rounded-lg border border-linie">
                  {list.map((s) => (
                    <li key={s.id}>
                      <button
                        onClick={() => setStopId(s.id)}
                        className={clsx('flex w-full items-center justify-between px-3 py-2.5 text-left', s.id === stopId ? 'bg-granit text-white' : 'hover:bg-ceata')}
                      >
                        <span className="font-semibold">{s.name}</span>
                        <span className={clsx('text-xs', s.id === stopId ? 'text-white/70' : 'text-piatra')}>{s.code}{s.hasSmartScreen && ' · are ecran'}</span>
                      </button>
                    </li>
                  ))}
                  {list.length === 0 && <li className="p-3 text-sm text-piatra">Nicio stație găsită.</li>}
                </ul>
              </>
            )}
          </li>

          <li className={clsx('rounded-2xl border border-linie bg-hartie p-5', !chosen && 'opacity-50')}>
            <h2 className="mb-3 font-bold">3. Activează ecranul</h2>
            <Field label="Numele dispozitivului (opțional)">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={chosen ? `Ecran ${chosen.name}` : ''} disabled={!chosen} />
            </Field>
            <Button variant="primary" size="lg" className="mt-4 w-full" icon={<MonitorSmartphone size={18} />} disabled={!chosen || busy} onClick={configure}>
              {chosen ? `Afișează „${chosen.name}” pe acest ecran` : 'Alege mai întâi stația'}
            </Button>
            <p className="mt-2 text-xs text-piatra">Token-ul nu expiră. Se poate revoca oricând din Administrare → Ecrane din stații.</p>
          </li>
        </ol>
      </div>
    </div>
  );
}
