import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../lib/auth';
import { LogoMark } from '../components/brand';
import { Button, Field, Input } from '../components/ui';

/** Autentificare admin – folosită și de configurarea kiosk-ului */
export function LoginForm({ onDone, compact = false }: { onDone: () => void; compact?: boolean }) {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Email">
        <Input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={compact ? '' : 'h-12'} />
      </Field>
      <Field label="Parolă" error={error}>
        <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={compact ? '' : 'h-12'} />
      </Field>
      <Button variant="primary" size="lg" className="w-full" disabled={busy}>
        {busy ? 'Se verifică…' : 'Intră în cont'}
      </Button>
    </form>
  );
}

export function LoginPage() {
  const nav = useNavigate();
  const [sp] = useSearchParams();
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(420px,520px)]">
      <div className="relative hidden overflow-hidden bg-bistrita lg:block">
        <RouteArt />
        <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-bistrita via-bistrita/85 to-transparent" />
        <div className="absolute bottom-10 left-10 max-w-md text-white">
          <p className="display text-4xl font-black leading-[1.05]">Rețeaua de autobuze din Piatra Neamț, într-un singur loc.</p>
          <p className="mt-4 text-white/65">Linii, stații, trasee, orare, devieri și ecranele din stații. Concept demonstrativ.</p>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <LogoMark size={48} />
          <h1 className="display mt-6 text-3xl font-extrabold">Administrare STFBus</h1>
          <p className="mb-8 mt-2 text-piatra">Intră cu contul de administrator.</p>
          <LoginForm onDone={() => nav(sp.get('next') || '/admin', { replace: true })} />
        </div>
      </div>
    </div>
  );
}

/** Ilustrație: trasee colorate care se intersectează, ca o schemă de rețea */
function RouteArt() {
  const routes = [
    { d: 'M-20 140 C 180 140, 220 300, 420 300 S 700 220, 900 260', c: '#E4002B' },
    { d: 'M-20 420 C 160 420, 260 260, 460 250 S 720 380, 900 360', c: '#0057B8' },
    { d: 'M120 -20 C 140 200, 300 330, 330 520 S 420 760, 520 900', c: '#00965E' },
    { d: 'M600 -20 C 560 160, 420 260, 440 420 S 300 700, 260 900', c: '#F2A900' },
  ];
  return (
    <svg className="absolute inset-0 size-full" viewBox="0 0 800 800" preserveAspectRatio="xMidYMid slice" aria-hidden>
      {routes.map((r, i) => (
        <g key={i}>
          <path d={r.d} fill="none" stroke="#0F2230" strokeWidth="22" strokeLinecap="round" />
          <path d={r.d} fill="none" stroke={r.c} strokeWidth="12" strokeLinecap="round" />
        </g>
      ))}
      {[[330, 296], [436, 252], [446, 398], [205, 200]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="11" fill="#fff" stroke="#0F2230" strokeWidth="5" />
      ))}
    </svg>
  );
}
