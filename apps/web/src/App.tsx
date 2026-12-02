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
import { KioskSetup } from './kiosk/KioskSetup';
import { KioskScreen } from './kiosk/KioskScreen';
import { PlannerPage } from './public/PlannerPage';

export function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/admin/login" element={<LoginPage />} />
            <Route path="/kiosk/setup" element={<KioskSetup />} />
            <Route path="/kiosk" element={<KioskScreen />} />
            <Route path="/planifica" element={<div className="h-dvh"><PlannerPage /></div>} />
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<div className="p-7">Dispecerat</div>} />
              <Route path="linii" element={<LinesPage />} />
              <Route path="statii" element={<StopsPage />} />
              <Route path="trasee" element={<RoutesPage />} />
              <Route path="orare" element={<TimetablesPage />} />
              <Route path="autobuze" element={<VehiclesPage />} />
              <Route path="simulator" element={<SimulatorPage />} />
              <Route path="devieri" element={<DetoursPage />} />
              <Route path="kiosk" element={<KiosksPage />} />
            </Route>
            <Route path="*" element={<div className="p-7">STFBus</div>} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
