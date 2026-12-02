import { EventEmitter } from 'node:events';

/**
 * Magistrala internă de evenimente.
 *  - network:changed  – linii/stații/variante modificate (se reîncarcă cache-ul)
 *  - traffic:updated  – factori de trafic noi
 *  - position         – poziție GPS nouă procesată
 *  - system:changed   – stare simulator / trafic / kiosk
 */
export const bus = new EventEmitter();
bus.setMaxListeners(50);
