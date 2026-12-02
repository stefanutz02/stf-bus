import type { KioskMe } from './useKiosk';
import { KioskSubHeader } from './KioskReport';

/** Planificatorul de călătorie – implementat în pasul următor */
export function KioskPlanner({ me, night, onClose }: { me: KioskMe; night: boolean; onClose: () => void }) {
  return (
    <>
      <KioskSubHeader title="Unde vrei să ajungi?" subtitle={`Pornești din ${me.stop.name}`} night={night} onClose={onClose} />
      <div className="flex-1 p-[2.2rem] text-[1.5rem] opacity-70">În curând.</div>
    </>
  );
}
