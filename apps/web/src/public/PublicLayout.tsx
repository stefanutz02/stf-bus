import { NavLink, Outlet } from 'react-router';
import { Map, Search, Route as RouteIcon, Star, WifiOff } from 'lucide-react';
import { Logo } from '../components/brand';
import { useConnected } from '../lib/realtime';
import clsx from '../lib/clsx';

const TABS = [
  { to: '/', label: 'Hartă', icon: Map, end: true },
  { to: '/cauta', label: 'Caută', icon: Search },
  { to: '/planifica', label: 'Traseu', icon: RouteIcon },
  { to: '/favorite', label: 'Favorite', icon: Star },
];

/** Aplicația publică: mobil întâi – bara de file jos; pe desktop, sus */
export function PublicLayout() {
  const connected = useConnected();
  return (
    <div className="flex h-dvh flex-col bg-ceata">
      <header className="hidden items-center justify-between border-b border-linie bg-hartie px-5 py-3 md:flex">
        <Logo sub="Autobuze în Piatra Neamț" />
        <nav className="flex gap-1">
          {TABS.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.end}
              className={({ isActive }) => clsx('flex h-10 items-center gap-2 rounded-lg px-3.5 font-semibold', isActive ? 'bg-granit text-white' : 'text-granit-2 hover:bg-ceata')}
            >
              <t.icon size={18} /> {t.label}
            </NavLink>
          ))}
        </nav>
      </header>
      {!connected && (
        <div className="flex items-center justify-center gap-2 bg-caramida px-3 py-1.5 text-sm font-semibold text-white">
          <WifiOff size={15} /> Fără conexiune la timp real. Se reîncearcă…
        </div>
      )}
      <main className="relative min-h-0 flex-1 overflow-y-auto">
        <Outlet />
      </main>
      <nav className="grid grid-cols-4 border-t border-linie bg-hartie pb-[env(safe-area-inset-bottom)] md:hidden">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) => clsx('flex h-16 flex-col items-center justify-center gap-1 text-xs font-semibold', isActive ? 'text-granit' : 'text-piatra')}
          >
            {({ isActive }) => (
              <>
                <span className={clsx('flex h-7 w-12 items-center justify-center rounded-full transition-colors', isActive && 'bg-santier')}>
                  <t.icon size={20} strokeWidth={isActive ? 2.5 : 2} />
                </span>
                {t.label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
