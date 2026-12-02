import type * as maplibregl from 'maplibre-gl';
import { useEffect, useMemo } from 'react';
import type { LineDto, LngLat, RouteVariantDto, StopDto } from '@stfbus/shared';
import { fc, useGeoJsonLayer, useMap } from './MapView';

/**
 * Traseele: linie groasă în culoarea sensului, cu „cămașă” albă dedesubt –
 * se citesc pe harta de zi și pe cea de noapte. Tur și retur sunt decalate
 * ușor (line-offset) ca să se vadă amândouă pe aceeași stradă.
 */
export function RoutesLayer({
  id = 'stf-routes',
  variants,
  lines,
  highlightLineId,
  highlightVariantId,
  dashed = false,
  widthScale = 1,
  dark = false,
}: {
  id?: string;
  variants: RouteVariantDto[];
  lines: LineDto[];
  highlightLineId?: number | null;
  highlightVariantId?: number | null;
  dashed?: boolean;
  widthScale?: number;
  dark?: boolean;
}) {
  const data = useMemo(() => {
    const lineMap = new Map(lines.map((l) => [l.id, l]));
    return fc(
      variants
        .filter((v) => v.geometry && v.geometry.length > 1)
        .map((v) => {
          const l = lineMap.get(v.lineId);
          const color = l ? (v.direction === 'OUTBOUND' ? l.colorOutbound : l.colorInbound) : '#5B6B78';
          const dim =
            (highlightLineId != null && v.lineId !== highlightLineId) ||
            (highlightVariantId != null && v.id !== highlightVariantId);
          return {
            type: 'Feature' as const,
            properties: { color, dim: dim ? 1 : 0, detour: v.kind === 'DETOUR' ? 1 : 0, dir: v.direction === 'OUTBOUND' ? 1 : -1 },
            geometry: { type: 'LineString' as const, coordinates: v.geometry! },
          };
        }),
    );
  }, [variants, lines, highlightLineId, highlightVariantId]);

  const w = widthScale;
  useGeoJsonLayer(id, data, () => [
    {
      id: `${id}-casing`,
      type: 'line',
      source: id,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': dark ? '#0F2230' : '#FFFFFF',
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 4 * w, 15, 10 * w, 18, 16 * w],
        'line-offset': ['interpolate', ['linear'], ['zoom'], 12, 0, 16, ['*', ['get', 'dir'], 4 * w]],
        'line-opacity': ['case', ['==', ['get', 'dim'], 1], 0.35, 1],
      },
    },
    {
      id: `${id}-line`,
      type: 'line',
      source: id,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.2 * w, 15, 5.5 * w, 18, 10 * w],
        'line-offset': ['interpolate', ['linear'], ['zoom'], 12, 0, 16, ['*', ['get', 'dir'], 4 * w]],
        'line-opacity': ['case', ['==', ['get', 'dim'], 1], 0.22, 1],
        ...(dashed ? { 'line-dasharray': [1.4, 1.2] } : {}),
      },
    },
  ]);
  return null;
}

/** Stațiile: săgeată în sensul de mers dacă e setat, altfel punct; etichetă la zoom mare */
export function StopsLayer({
  id = 'stf-stops',
  stops,
  selectedId,
  onClick,
  labels = true,
  dark = false,
  minzoom = 12,
}: {
  id?: string;
  stops: StopDto[];
  selectedId?: number | null;
  onClick?: (stop: StopDto) => void;
  labels?: boolean;
  dark?: boolean;
  minzoom?: number;
}) {
  const { map } = useMap();
  const data = useMemo(
    () =>
      fc(
        stops.map((s) => ({
          type: 'Feature' as const,
          id: s.id,
          properties: {
            id: s.id,
            name: s.name,
            bearing: s.bearing ?? 0,
            icon:
              s.id === selectedId
                ? 'stf-stop-arrow-sel'
                : s.bearing != null
                  ? 'stf-stop-arrow'
                  : s.isTemporary
                    ? 'stf-stop-dot-temp'
                    : 'stf-stop-dot',
          },
          geometry: { type: 'Point' as const, coordinates: [s.lng, s.lat] as LngLat },
        })),
      ),
    [stops, selectedId],
  );

  useGeoJsonLayer(id, data, () => [
    {
      id: `${id}-icon`,
      type: 'symbol',
      source: id,
      minzoom,
      layout: {
        'icon-image': ['get', 'icon'],
        'icon-rotate': ['get', 'bearing'],
        'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true,
        'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.7, 16, 1.05],
        ...(labels
          ? {
              'text-field': ['step', ['zoom'], '', 15, ['get', 'name']],
              'text-font': ['Noto Sans Bold'],
              'text-size': 12,
              'text-offset': [0, 1.35],
              'text-anchor': 'top',
              'text-optional': true,
            }
          : {}),
      },
      paint: {
        'text-color': dark ? '#FFFFFF' : '#14202B',
        'text-halo-color': dark ? '#0F2230' : '#FFFFFF',
        'text-halo-width': 1.6,
      },
    },
  ]);

  useEffect(() => {
    if (!map || !onClick) return;
    const layer = `${id}-icon`;
    const click = (e: maplibregl.MapLayerMouseEvent) => {
      const f = e.features?.[0];
      const stop = f && stops.find((s) => s.id === f.properties?.id);
      if (stop) {
        e.preventDefault();
        (e.originalEvent as MouseEvent & { stfHandled?: boolean }).stfHandled = true;
        onClick(stop);
      }
    };
    const enter = () => (map.getCanvas().style.cursor = 'pointer');
    const leave = () => (map.getCanvas().style.cursor = '');
    map.on('click', layer, click);
    map.on('mouseenter', layer, enter);
    map.on('mouseleave', layer, leave);
    return () => {
      map.off('click', layer, click);
      map.off('mouseenter', layer, enter);
      map.off('mouseleave', layer, leave);
    };
  }, [map, id, stops, onClick]);
  return null;
}

/** Ajustează harta să cuprindă punctele date (o singură dată pe cheie) */
export function FitBounds({ points, fitKey, padding = 60 }: { points: LngLat[]; fitKey: string | number; padding?: number }) {
  const { map } = useMap();
  useEffect(() => {
    if (!map || points.length === 0) return;
    if (points.length === 1) {
      map.easeTo({ center: points[0], zoom: Math.max(map.getZoom(), 15) });
      return;
    }
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const [x, y] of points) {
      w = Math.min(w, x); s = Math.min(s, y); e = Math.max(e, x); n = Math.max(n, y);
    }
    map.fitBounds([[w, s], [e, n]], { padding, maxZoom: 16, duration: 600 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, fitKey]);
  return null;
}
