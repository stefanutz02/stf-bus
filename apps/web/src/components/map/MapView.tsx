import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import * as maplibregl from 'maplibre-gl';
import type * as GeoJSON from 'geojson';
import type { Map as MlMap, StyleSpecification } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

// Vite împachetează worker-ul MapLibre separat (merge și în build-ul de producție)
maplibregl.setWorkerUrl(workerUrl);
import { PIATRA_NEAMT_CENTER } from '@stfbus/shared';
import clsx from '../../lib/clsx';
import { registerMapImages } from './images';

/** Hărți vectoriale OpenStreetMap fără cheie (OpenFreeMap); cu rezervă raster OSM */
const STYLE_DAY = 'https://tiles.openfreemap.org/styles/positron';
const STYLE_NIGHT = 'https://tiles.openfreemap.org/styles/dark';
const RASTER_FALLBACK: StyleSpecification = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
      maxzoom: 19,
    },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
};

interface MapCtxValue {
  map: MlMap | null;
  /** crește la fiecare (re)încărcare a stilului – straturile se re-adaugă */
  styleVersion: number;
}
const MapCtx = createContext<MapCtxValue>({ map: null, styleVersion: 0 });
export const useMap = () => useContext(MapCtx);

export interface MapViewProps {
  className?: string;
  dark?: boolean;
  center?: [number, number];
  zoom?: number;
  onClick?: (lngLat: { lat: number; lng: number }, e: maplibregl.MapMouseEvent) => void;
  onReady?: (map: MlMap) => void;
  children?: ReactNode;
  cursor?: string;
  attribution?: boolean;
  interactive?: boolean;
}

export function MapView({ className, dark = false, center, zoom = 13, onClick, onReady, children, cursor, attribution = true, interactive = true }: MapViewProps) {
  const el = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MlMap | null>(null);
  const [styleVersion, setStyleVersion] = useState(0);
  const clickRef = useRef(onClick);
  clickRef.current = onClick;
  const fellBack = useRef(false);

  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({
      container: el.current,
      style: dark ? STYLE_NIGHT : STYLE_DAY,
      center: center ?? [PIATRA_NEAMT_CENTER.lng, PIATRA_NEAMT_CENTER.lat],
      zoom,
      attributionControl: attribution ? { compact: true } : false,
      interactive,
      dragRotate: false,
      pitchWithRotate: false,
    });
    m.touchZoomRotate.disableRotation();
    if (interactive) m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    registerMapImages(m);
    m.on('style.load', () => setStyleVersion((v) => v + 1));
    m.on('error', (e) => {
      // dacă stilul vectorial nu se încarcă (fără internet către OpenFreeMap), trecem pe raster OSM
      const msg = String((e as unknown as { error?: { message?: string } }).error?.message ?? '');
      if (!fellBack.current && !m.isStyleLoaded() && /style|fetch|Failed/i.test(msg)) {
        fellBack.current = true;
        m.setStyle(RASTER_FALLBACK);
      }
    });
    // amânăm click-ul general ca straturile (stații, autobuze) să-l poată „consuma” întâi
    m.on('click', (e) =>
      setTimeout(() => {
        if ((e.originalEvent as MouseEvent & { stfHandled?: boolean }).stfHandled) return;
        clickRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }, e);
      }, 0),
    );
    m.once('load', () => {
      setMap(m);
      onReady?.(m);
    });
    return () => m.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Zi / noapte: schimbăm stilul, straturile noastre se re-adaugă la `style.load`
  const firstDark = useRef(dark);
  useEffect(() => {
    if (!map) return;
    if (firstDark.current === dark) return;
    firstDark.current = dark;
    if (!fellBack.current) map.setStyle(dark ? STYLE_NIGHT : STYLE_DAY);
  }, [dark, map]);

  useEffect(() => {
    if (map) map.getCanvas().style.cursor = cursor ?? '';
  }, [cursor, map]);

  return (
    <div className={clsx(!/\b(absolute|fixed)\b/.test(className ?? '') && 'relative', className)}>
      {/* stil inline: CSS-ul MapLibre (.maplibregl-map { position: relative }) ar bate utilitarele Tailwind */}
      <div ref={el} style={{ position: "absolute", inset: 0 }} />
      <MapCtx.Provider value={{ map, styleVersion }}>{map && children}</MapCtx.Provider>
    </div>
  );
}

/**
 * Sursă GeoJSON + straturi, re-create automat după schimbarea stilului.
 * `layers` se citesc doar la creare; `data` se actualizează eficient.
 */
export function useGeoJsonLayer(
  id: string,
  data: GeoJSON.FeatureCollection,
  layers: maplibregl.LayerSpecification[] | (() => maplibregl.LayerSpecification[]),
  beforeId?: string,
) {
  const { map, styleVersion } = useMap();
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    if (!map) return;
    const add = () => {
      if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: dataRef.current });
      const specs = typeof layers === 'function' ? layers() : layers;
      for (const l of specs) if (!map.getLayer(l.id)) map.addLayer(l, beforeId && map.getLayer(beforeId) ? beforeId : undefined);
    };
    if (map.isStyleLoaded()) add();
    else map.once('idle', add);
    return () => {
      if (!map.getStyle()) return;
      const specs = typeof layers === 'function' ? layers() : layers;
      for (const l of specs) if (map.getLayer(l.id)) map.removeLayer(l.id);
      if (map.getSource(id)) map.removeSource(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, styleVersion, id]);

  useEffect(() => {
    const src = map?.getSource(id) as maplibregl.GeoJSONSource | undefined;
    src?.setData(data);
  }, [map, id, data, styleVersion]);
}

export const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
