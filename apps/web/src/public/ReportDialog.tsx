import { useState } from 'react';
import { MessageSquareWarning } from 'lucide-react';
import type { StopArrivalsDto } from '@stfbus/shared';
import { useNow } from '../lib/realtime';
import { cooldownLeft, reportChoices, sendReport } from '../lib/report';
import { LineChip } from '../components/brand';
import { Modal, useToast } from '../components/ui';

/** Semnalare „autobuzul nu a venit” din aplicația publică */
export function ReportButton({ stopId, arrivals }: { stopId: number; arrivals: StopArrivalsDto | null }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { now } = useNow();
  const toast = useToast();
  const choices = reportChoices(arrivals, now);

  return (
    <>
      <button onClick={() => setOpen(true)} className="inline-flex h-11 items-center gap-2 rounded-xl border border-linie bg-hartie px-4 font-semibold">
        <MessageSquareWarning size={17} /> Autobuzul nu a venit
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Autobuzul nu a venit">
        <p className="text-sm text-piatra">Alege linia pe care o așteptai. Dispeceratul verifică raportul cu poziția GPS a autobuzelor.</p>
        <div className="mt-3 space-y-2">
          {choices.map((c) => {
            const left = cooldownLeft(stopId, c.lineId);
            return (
              <button
                key={c.key}
                disabled={busy || left > 0}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await sendReport(stopId, c, 'none');
                    toast('ok', `Mulțumim! Am trimis semnalarea pentru ${c.lineCode}.`);
                    setOpen(false);
                  } catch (e) {
                    toast('error', (e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="flex w-full items-center gap-3 rounded-xl border border-linie p-3 text-left hover:border-piatra-2 disabled:opacity-50"
              >
                <LineChip code={c.lineCode} color={c.color} />
                <span className="flex-1 font-semibold">spre {c.headsign}</span>
                {left > 0 && <span className="text-xs text-piatra">semnalat · {left} min</span>}
              </button>
            );
          })}
          {choices.length === 0 && <p className="text-sm">Nicio linie programată acum în această stație.</p>}
        </div>
      </Modal>
    </>
  );
}
