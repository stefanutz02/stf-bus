// Înregistrează service worker-ul (doar în build-ul de producție)
import { registerSW } from 'virtual:pwa-register';

if (import.meta.env.PROD) registerSW({ immediate: true });
