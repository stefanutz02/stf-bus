import { NavLink, Navigate, Outlet, useLocation } from 'react-router';
import {
  LayoutDashboard, Route as RouteIcon, MapPin, Spline, Construction, CalendarClock, Bus, Gauge, MonitorSmartphone, MessageSquareWarning, LogOut, ExternalLink,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { Logo } from '../components/brand';
import clsx from '../lib/clsx';

const NAV = [
  { group: null, items: [{ to: '/admin', label: 'Dispecerat', icon: LayoutDashboard, end: true }] },
  {
    group: 'Rețea',
    items: [
      { to: '/admin/linii', label: 'Linii', icon: RouteIcon },
      { to: '/admin/statii', label: 'Stații', icon: MapPin },
      { to: '/admin/trasee', label: 'Trasee', icon: Spline },
      { to: '/admin/devieri', label: 'Devieri', icon: Construction },
      { to: '/admin/orare', label: 'Orare', icon: CalendarClock },
    ],
  },
  {
    group: 'Flotă',
    items: [
      { to: '/admin/autobuze', label: 'Autobuze', icon: Bus },
      { to: '/admin/simulator', label: 'Simulator GPS', icon: Gauge },
    ],
  },
  {
    group: 'Stații inteligente și călători',
    items: [
      { to: '/admin/kiosk', label: 'Ecrane din stații', icon: MonitorSmartphone },
      { to: '/admin/rapoarte', label: '„Nu a venit”', icon: MessageSquareWarning },
    ],
  },
];

export function AdminLayout() {
  const { user, ready, logout } = useAuth();
  const loc = useLocation();
  if (!ready) return null;
  if (!user) return <Navigate to={`/admin/login?next=${encodeURIComponent(loc.pathname)}`} replace />;

  return (
    <div className="flex h-dvh overflow-hidden bg-ceata">
      <aside className="flex w-60 shrink-0 flex-col bg-granit text-white">
        <div className="px-4 pb-4 pt-5">
          <Logo dark sub="Administrare rețea" />
        </div>
        <nav className="flex-1 overflow-y-auto px-2.5 pb-4">
          {NAV.map((g) => (
            <div key={g.group ?? 'main'} className="mt-3 first:mt-0">
              {g.group && <div className="px-2.5 pb-1.5 pt-2 text-xs text-white/45">{g.group}</div>}
              {g.items.map((it) => (
                <NavLink
                  key={it.to}
                  to={it.to}
                  end={'end' in it ? it.end : false}
                  className={({ isActive }) =>
                    clsx(
                      'group relative flex h-10 items-center gap-3 rounded-lg px-2.5 text-[0.95rem] transition-colors',
                      isActive ? 'bg-white/10 font-semibold text-white' : 'text-white/72 hover:bg-white/5 hover:text-white',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && <span className="absolute -left-2.5 h-5 w-1 rounded-r bg-santier" />}
                      <it.icon size={18} strokeWidth={isActive ? 2.4 : 2} />
                      {it.label}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="border-t border-white/10 p-3 text-sm">
          <div className="flex gap-1.5 px-1 pb-3">
            <a href="/" target="_blank" className="inline-flex items-center gap-1 text-white/60 hover:text-white">
              Aplicația publică <ExternalLink size={13} />
            </a>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-2">
            <div className="min-w-0">
              <div className="truncate font-semibold">{user.name}</div>
              <div className="truncate text-xs text-white/50">{user.email}</div>
            </div>
            <button onClick={logout} className="rounded-md p-1.5 text-white/60 hover:bg-white/10 hover:text-white" aria-label="Deconectare" title="Deconectare">
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto">
        <Outlet />
      </main>
    </div>
  );
}

/** Antetul unei pagini de admin */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 px-7 pb-5 pt-7">
      <div>
        <h1 className="display text-[1.9rem] font-extrabold leading-tight">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-piatra">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}
