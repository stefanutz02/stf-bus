// WebSocket (Socket.IO): poziții live, ceas, stare sistem și sosiri pe stație.
//
// Evenimente server → client:
//   vehicles        VehicleLiveDto[]  (la fiecare secundă)
//   clock           ClockDto          (la 5 s și la schimbare)
//   system          { sim, traffic }  (la schimbare)
//   network         –                 (rețeaua s-a schimbat: reîncarcă /api/network)
//   arrivals        StopArrivalsDto   (pentru stațiile la care s-a abonat clientul)
// Client → server:
//   subscribe:stop  stopId   /   unsubscribe:stop stopId
import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { tracker } from './services/tracker';
import { simulator } from './services/simulator';
import { traffic } from './services/traffic';
import { bus } from './events';
import { clock } from './clock';

export type ArrivalsProvider = (stopId: number) => Promise<unknown>;
let arrivalsProvider: ArrivalsProvider | null = null;
export const setArrivalsProvider = (p: ArrivalsProvider) => (arrivalsProvider = p);

export function attachRealtime(server: HttpServer) {
  const io = new Server(server, { cors: { origin: true }, path: '/socket.io' });

  io.on('connection', (socket) => {
    socket.emit('clock', clock.dto());
    socket.emit('system', { sim: simulator.status(), traffic: traffic.status() });
    tracker.liveDtos().then((v) => socket.emit('vehicles', v));
    socket.on('subscribe:stop', async (stopId: number) => {
      if (typeof stopId !== 'number') return;
      socket.join(`stop:${stopId}`);
      if (arrivalsProvider) socket.emit('arrivals', await arrivalsProvider(stopId));
    });
    socket.on('unsubscribe:stop', (stopId: number) => socket.leave(`stop:${stopId}`));
  });

  // poziții la fiecare secundă
  setInterval(async () => {
    if (io.engine.clientsCount === 0) return;
    io.emit('vehicles', await tracker.liveDtos());
  }, 1000).unref();

  setInterval(() => io.emit('clock', clock.dto()), 5000).unref();

  // sosiri: fiecare cameră de stație primește actualizări la 5 s
  setInterval(async () => {
    if (!arrivalsProvider) return;
    for (const room of io.sockets.adapter.rooms.keys()) {
      if (!room.startsWith('stop:')) continue;
      const stopId = Number(room.slice(5));
      try {
        io.to(room).emit('arrivals', await arrivalsProvider(stopId));
      } catch {
        /* stație ștearsă */
      }
    }
  }, 5000).unref();

  bus.on('system:changed', () => {
    io.emit('system', { sim: simulator.status(), traffic: traffic.status() });
    io.emit('clock', clock.dto());
  });
  bus.on('network:changed', () => io.emit('network'));
  return io;
}
