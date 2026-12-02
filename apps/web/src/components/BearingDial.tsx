import { useRef } from 'react';
import { RotateCw } from 'lucide-react';

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SV', 'V', 'NV'];

/** Cadran pentru direcția de mers a stației (0° = nord). Trage sau apasă pe cerc. */
export function BearingDial({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const ref = useRef<SVGSVGElement>(null);

  const setFromEvent = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    const deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
    onChange(Math.round(((deg + 360) % 360) / 5) * 5);
  };

  const label = value == null ? 'nesetată' : `${Math.round(value)}° (${POINTS[Math.round(value / 45) % 8]})`;
  return (
    <div className="flex items-center gap-4">
      <svg
        ref={ref}
        viewBox="0 0 100 100"
        className="size-28 shrink-0 cursor-crosshair touch-none select-none"
        onPointerDown={(e) => {
          (e.target as Element).setPointerCapture?.(e.pointerId);
          setFromEvent(e);
        }}
        onPointerMove={(e) => e.buttons === 1 && setFromEvent(e)}
        role="slider"
        aria-label="Direcția de mers"
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={value ?? undefined}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') onChange(((value ?? 0) + 5) % 360);
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') onChange(((value ?? 0) + 355) % 360);
        }}
      >
        <circle cx="50" cy="50" r="46" fill="#EEF2F4" stroke="#CDD6DC" strokeWidth="2" />
        {Array.from({ length: 36 }, (_, i) => (
          <line
            key={i}
            x1="50" y1="6" x2="50" y2={i % 9 === 0 ? 14 : 10}
            stroke="#8A98A3" strokeWidth={i % 9 === 0 ? 2 : 1}
            transform={`rotate(${i * 10} 50 50)`}
          />
        ))}
        <text x="50" y="25" textAnchor="middle" fontSize="10" fontWeight="700" fill="#5B6B78">N</text>
        {value != null && (
          <g transform={`rotate(${value} 50 50)`} style={{ transition: 'transform 120ms' }}>
            <line x1="50" y1="50" x2="50" y2="20" stroke="#C8401F" strokeWidth="5" strokeLinecap="round" />
            <path d="M50 10 L59 24 L41 24 Z" fill="#C8401F" />
          </g>
        )}
        <circle cx="50" cy="50" r="7" fill="#fff" stroke="#14202B" strokeWidth="3" />
      </svg>
      <div className="space-y-2 text-sm">
        <div className="font-semibold">{label}</div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className="inline-flex items-center gap-1 rounded-md border border-linie px-2 py-1 hover:border-piatra-2" onClick={() => onChange(((value ?? 0) + 180) % 360)}>
            <RotateCw size={13} /> Inversează
          </button>
          {value != null && (
            <button type="button" className="rounded-md px-2 py-1 text-piatra hover:bg-ceata" onClick={() => onChange(null)}>
              Fără direcție
            </button>
          )}
        </div>
        <p className="max-w-[12rem] text-xs text-piatra">Săgeata arată încotro merge autobuzul când oprește aici.</p>
      </div>
    </div>
  );
}
