import { useMemo } from 'react';
import { Footprints, ChevronRight } from 'lucide-react';
import type { LngLat, PlanOption } from '@stfbus/shared';
import { readableTextOn } from '@stfbus/shared';
import { fmtDistance, fmtDuration, fmtTime } from '../../lib/format';
import { fc, useGeoJsonLayer } from '../map/MapView';
import { LiveBadge } from '../brand';
import clsx from '../../lib/clsx';

/** Rezumatul unei variante: [mers] › [M1] › [M2] */
export function LegChain({ option, big = false }: { option: PlanOption; big?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-[0.35em]">
      {option.legs.map((l, i) => (
        <span key={i} className="flex items-center gap-[0.35em]">
          {i > 0 && <ChevronRight className="size-[1em] opacity-40" />}
          {l.kind === 'walk' ? (
            <span className="flex items-center gap-[0.2em] opacity-75">
              <Footprints className="size-[1.1em]" />
              <span className="nums text-[0.85em]">{Math.max(1, Math.round(l.durationS / 60))}′</span>
            </span>
          ) : (
            <span
              className={clsx('display inline-flex items-center justify-center rounded-[0.3em] px-[0.4em] font-black', big ? 'h-[1.7em] min-w-[2.6em]' : 'h-[1.5em] min-w-[2.3em]')}
              style={{ background: l.color, color: readableTextOn(l.color ?? '#000') }}
            >
              {l.lineCode}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

/** Pașii detaliați ai unei variante */
export function LegSteps({ option, dark = false }: { option: PlanOption; dark?: boolean }) {
  return (
    <ol className="relative space-y-[0.9em]">
      {option.legs.map((l, i) => (
        <li key={i} className="flex gap-[0.8em]">
          <div className="flex w-[2.4em] shrink-0 flex-col items-center">
            {l.kind === 'walk' ? (
              <span className={clsx('flex size-[2em] items-center justify-center rounded-full', dark ? 'bg-white/10' : 'bg-ceata-2')}>
                <Footprints className="size-[1.1em]" />
              </span>
            ) : (
              <span className="display flex h-[1.8em] min-w-[2.4em] items-center justify-center rounded-[0.3em] px-[0.3em] text-[0.95em] font-black" style={{ background: l.color, color: readableTextOn(l.color ?? '#000') }}>
                {l.lineCode}
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1 pb-[0.2em]">
            {l.kind === 'walk' ? (
              <p>
                Mergi pe jos {fmtDistance(l.distanceM)} ({fmtDuration(l.durationS)}) până la <b>{l.to.name}</b>
              </p>
            ) : (
              <>
                <p>
                  Urci în <b>{l.lineCode}</b> spre {l.headsign} la <b className="nums">{fmtTime(l.departAt)}</b>
                  {l.waitS != null && l.waitS > 60 && <span className="opacity-70"> (aștepți {fmtDuration(l.waitS)})</span>}
                </p>
                <p className="mt-[0.15em] opacity-75">
                  din {l.from.name} · {l.stopsCount} {l.stopsCount === 1 ? 'stație' : 'stații'} · cobori la <b className="opacity-100">{l.to.name}</b> la <span className="nums">{fmtTime(l.arriveAt)}</span>
                </p>
                <div className="mt-[0.2em] text-[0.85em]"><LiveBadge live={!!l.live} dark={dark} label /></div>
              </>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function OptionSummary({ option }: { option: PlanOption }) {
  const bus = option.legs.find((l) => l.kind === 'bus');
  return (
    <div className="flex items-center justify-between gap-[1em]">
      <div className="min-w-0">
        <LegChain option={option} />
        <div className="mt-[0.35em] text-[0.85em] opacity-70">
          {option.transfers === 0 ? (bus ? 'Direct' : 'Pe jos') : `${option.transfers} schimbare`}
          {option.walkM > 0 && ` · ${fmtDistance(option.walkM)} pe jos`}
          {bus && ` · pleacă la ${fmtTime(bus.departAt)}`}
        </div>
      </div>
      <div className="shrink-0 text-right">
        <div className="display nums text-[1.6em] font-black leading-none">{fmtDuration(option.totalS)}</div>
        <div className="nums text-[0.85em] opacity-70">ajungi {fmtTime(option.arriveAt)}</div>
      </div>
    </div>
  );
}

/** Straturile de hartă pentru o variantă: autobuz colorat, pe jos punctat */
export function PlanLayer({ option, dark = false }: { option: PlanOption | null; dark?: boolean }) {
  const data = useMemo(
    () =>
      fc(
        option
          ? [
              ...option.legs.map((l) => ({
                type: 'Feature' as const,
                properties: { kind: l.kind, color: l.color ?? '#14202B' },
                geometry: { type: 'LineString' as const, coordinates: l.geometry },
              })),
              ...option.legs
                .filter((l) => l.kind === 'bus')
                .flatMap((l) => [l.from, l.to])
                .map((p) => ({ type: 'Feature' as const, properties: { kind: 'stop', color: '#fff' }, geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] } })),
              { type: 'Feature' as const, properties: { kind: 'end', color: '#C8401F' }, geometry: { type: 'Point' as const, coordinates: [option.legs.at(-1)!.to.lng, option.legs.at(-1)!.to.lat] } },
              { type: 'Feature' as const, properties: { kind: 'start', color: '#14202B' }, geometry: { type: 'Point' as const, coordinates: [option.legs[0].from.lng, option.legs[0].from.lat] } },
            ]
          : [],
      ),
    [option],
  );
  useGeoJsonLayer('stf-plan', data, () => [
    { id: 'stf-plan-casing', type: 'line', source: 'stf-plan', filter: ['==', ['get', 'kind'], 'bus'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': dark ? '#0F2230' : '#fff', 'line-width': 11 } },
    { id: 'stf-plan-bus', type: 'line', source: 'stf-plan', filter: ['==', ['get', 'kind'], 'bus'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 6.5 } },
    { id: 'stf-plan-walk', type: 'line', source: 'stf-plan', filter: ['==', ['get', 'kind'], 'walk'], layout: { 'line-cap': 'round' }, paint: { 'line-color': dark ? '#fff' : '#14202B', 'line-width': 3.5, 'line-dasharray': [0.1, 2] } },
    { id: 'stf-plan-stops', type: 'circle', source: 'stf-plan', filter: ['==', ['get', 'kind'], 'stop'], paint: { 'circle-radius': 6, 'circle-color': '#fff', 'circle-stroke-color': '#14202B', 'circle-stroke-width': 3 } },
    { id: 'stf-plan-ends', type: 'circle', source: 'stf-plan', filter: ['in', ['get', 'kind'], ['literal', ['start', 'end']]], paint: { 'circle-radius': 9, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } },
  ]);
  return null;
}

export function optionPoints(o: PlanOption | null): LngLat[] {
  return o ? o.legs.flatMap((l) => l.geometry) : [];
}
