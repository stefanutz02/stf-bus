import { BrowserRouter, Route, Routes } from 'react-router';
import { AuthProvider } from './lib/auth';
import { ToastProvider } from './components/ui';
import { AdminLayout } from './admin/AdminLayout';
import { LoginPage } from './admin/LoginPage';
import { LinesPage } from './admin/LinesPage';
import { StopsPage } from './admin/StopsPage';
import { RoutesPage } from './admin/RoutesPage';

export function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/admin/login" element={<LoginPage />} />
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<div className="p-7">Dispecerat</div>} />
              <Route path="linii" element={<LinesPage />} />
              <Route path="statii" element={<StopsPage />} />
              <Route path="trasee" element={<RoutesPage />} />
            </Route>
            <Route path="*" element={<div className="p-7">STFBus</div>} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
