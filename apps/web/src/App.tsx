import { BrowserRouter, Route, Routes } from 'react-router';
import { AuthProvider } from './lib/auth';
import { ToastProvider } from './components/ui';
import { AdminLayout } from './admin/AdminLayout';
import { LoginPage } from './admin/LoginPage';
import { LinesPage } from './admin/LinesPage';
import { StopsPage } from './admin/StopsPage';
import { RoutesPage } from './admin/RoutesPage';
import { TimetablesPage } from './admin/TimetablesPage';
import { VehiclesPage } from './admin/VehiclesPage';
import { SimulatorPage } from './admin/SimulatorPage';
import { DetoursPage } from './admin/DetoursPage';
import { KiosksPage } from './admin/KiosksPage';
import { ReportsPage } from './admin/ReportsPage';
import { DashboardPage } from './admin/DashboardPage';
import { KioskSetup } from './kiosk/KioskSetup';
import { KioskScreen } from './kiosk/KioskScreen';
import { PublicLayout } from './public/PublicLayout';
import { MapHome } from './public/MapHome';
import { StopPage } from './public/StopPage';
import { LinePage } from './public/LinePage';
import { SearchPage } from './public/SearchPage';
import { FavoritesPage } from './public/FavoritesPage';
import { PlannerPage } from './public/PlannerPage';

export function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            {/* Aplicația publică */}
            <Route element={<PublicLayout />}>
              <Route index element={<MapHome />} />
              <Route path="cauta" element={<SearchPage />} />
              <Route path="planifica" element={<div className="absolute inset-0"><PlannerPage /></div>} />
              <Route path="favorite" element={<FavoritesPage />} />
              <Route path="statie/:id" element={<StopPage />} />
              <Route path="linie/:id" element={<LinePage />} />
            </Route>

            {/* Ecranul din stație */}
            <Route path="/kiosk/setup" element={<KioskSetup />} />
            <Route path="/kiosk" element={<KioskScreen />} />

            {/* Administrare */}
            <Route path="/admin/login" element={<LoginPage />} />
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<DashboardPage />} />
              <Route path="linii" element={<LinesPage />} />
              <Route path="statii" element={<StopsPage />} />
              <Route path="trasee" element={<RoutesPage />} />
              <Route path="orare" element={<TimetablesPage />} />
              <Route path="autobuze" element={<VehiclesPage />} />
              <Route path="simulator" element={<SimulatorPage />} />
              <Route path="devieri" element={<DetoursPage />} />
              <Route path="kiosk" element={<KiosksPage />} />
              <Route path="rapoarte" element={<ReportsPage />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}

function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="display text-5xl font-black">404</p>
      <p className="text-piatra">Pagina nu există.</p>
      <a href="/" className="font-semibold underline">Înapoi la hartă</a>
    </div>
  );
}
