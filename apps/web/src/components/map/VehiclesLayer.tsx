import { useEffect, useRef } from 'react';
import type * as maplibregl from 'maplibre-gl';
import type { VehicleLiveDto } from '@stfbus/shared';
import { readableTextOn } from '@stfbus/shared';
import { fc, useGeoJsonLayer, useMap } from './MapView';

// referință stabilă: datele reale vin din bucla de animație, nu din randare
const EMPTY = fc([]);

interface Anim {
  from: [number, number];
  to: [number, number];
  start: number;
  v: VehicleLiveDto;
}

/**
 * Autobuzele live: un vârf de săgeată în culoarea liniei, rotit în sensul de mers,
 * cu codul liniei. Pozițiile se interpolează lin între actualizări (1/s).
 */
export function VehiclesLayer({
  vehicles,
  onClick,
  highlightLineId,
  dark = false,
  scale = 1,
}: {
  vehicles: VehicleLiveDto[];
  onClick?: (v: VehicleLiveDto) => void;
  highlightLineId?: number | null;
  dark?: boolean;
  scale?: number;
}) {
  const { map } = useMap();
  const anims = useRef(new Map<number, Anim>());

  useGeoJsonLayer('stf-vehicles', EMPTY, () => [
    {
      id: 'stf-vehicles-icon',
      type: 'symbol',
      source: 'stf-vehicles',
      layout: {
        'icon-image': 'stf-bus',
        'icon-rotate': ['get', 'bearing'],
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.75 * scale, 15, 1.1 * scale],
        'text-field': ['get', 'code'],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 11, ['case', ['>', ['length', ['get', 'code']], 3], 6 * scale, 8 * scale], 15, ['case', ['>', ['length', ['get', 'code']], 3], 7.5 * scale, 10.5 * scale]],
        'text-allow-overlap': true,
        'text-ignore-placement': true,
        'text-offset': [0, 0.1],
      },
      paint: {
        'icon-color': ['get', 'color'],
        'icon-halo-color': dark ? '#0F2230' : '#FFFFFF',
        'icon-halo-width': 2,
        'icon-opacity': ['case', ['==', ['get', 'dim'], 1], 0.3, 1],
        'text-color': ['get', 'textColor'],
        'text-opacity': ['case', ['==', ['get', 'dim'], 1], 0.3, 1],
      },
    },
  ]);

  // ținte noi la fiecare actualizare
  useEffect(() => {
    const now = performance.now();
    const next = new Map<number, Anim>();
    for (const v of vehicles) {
      const prev = anims.current.get(v.vehicleId);
      const cur = prev ? currentPos(prev, now) : ([v.lng, v.lat] as [number, number]);
      // salt mare (ex. reset simulator): fără animație
      const far = Math.abs(cur[0] - v.lng) + Math.abs(cur[1] - v.lat) > 0.01;
      next.set(v.vehicleId, { from: far ? [v.lng, v.lat] : cur, to: [v.lng, v.lat], start: now, v });
    }
    anims.current = next;
  }, [vehicles]);

  // bucla de animație (~30 fps)
  useEffect(() => {
    if (!map) return;
    let raf = 0;
    let last = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (t - last < 33) return;
      last = t;
      const src = map.getSource('stf-vehicles') as maplibregl.GeoJSONSource | undefined;
      if (!src) return;
      src.setData(
        fc(
          [...anims.current.values()].map((a) => {
            const color = a.v.color ?? '#14202B';
            return {
              type: 'Feature',
              id: a.v.vehicleId,
              properties: {
                id: a.v.vehicleId,
                bearing: a.v.bearing,
                color,
                textColor: readableTextOn(color),
                code: a.v.lineCode ?? '',
                dim: highlightLineId != null && a.v.lineId !== highlightLineId ? 1 : 0,
              },
              geometry: { type: 'Point', coordinates: currentPos(a, t) },
            };
          }),
        ),
      );
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [map, highlightLineId]);

  useEffect(() => {
    if (!map || !onClick) return;
    const click = (e: maplibregl.MapLayerMouseEvent) => {
      const id = e.features?.[0]?.properties?.id;
      const a = anims.current.get(Number(id));
      if (a) {
        (e.originalEvent as MouseEvent & { stfHandled?: boolean }).stfHandled = true;
        onClick(a.v);
      }
    };
    const enter = () => (map.getCanvas().style.cursor = 'pointer');
    const leave = () => (map.getCanvas().style.cursor = '');
    map.on('click', 'stf-vehicles-icon', click);
    map.on('mouseenter', 'stf-vehicles-icon', enter);
    map.on('mouseleave', 'stf-vehicles-icon', leave);
    return () => {
      map.off('click', 'stf-vehicles-icon', click);
      map.off('mouseenter', 'stf-vehicles-icon', enter);
      map.off('mouseleave', 'stf-vehicles-icon', leave);
    };
  }, [map, onClick]);

  return null;
}

function currentPos(a: Anim, now: number): [number, number] {
  const k = Math.min(1, (now - a.start) / 1000);
  return [a.from[0] + (a.to[0] - a.from[0]) * k, a.from[1] + (a.to[1] - a.from[1]) * k];
}
