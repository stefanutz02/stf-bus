import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import { useMap } from './MapView';

/** Marcaj trasabil (drag) – pentru stația selectată sau puncte de trecere */
export function DraggableMarker({
  lat,
  lng,
  onDragEnd,
  color = '#C8401F',
  bearing,
  label,
  size = 26,
}: {
  lat: number;
  lng: number;
  onDragEnd: (p: { lat: number; lng: number }) => void;
  color?: string;
  bearing?: number | null;
  label?: string;
  size?: number;
}) {
  const { map } = useMap();
  const marker = useRef<maplibregl.Marker | null>(null);
  const cb = useRef(onDragEnd);
  cb.current = onDragEnd;

  useEffect(() => {
    if (!map) return;
    const el = document.createElement('div');
    el.style.cssText = `width:${size}px;height:${size}px;cursor:grab;`;
    el.innerHTML = markerSvg(color, bearing ?? null, size);
    if (label) el.title = label;
    const m = new maplibregl.Marker({ element: el, draggable: true }).setLngLat([lng, lat]).addTo(map);
    m.on('dragend', () => {
      const p = m.getLngLat();
      cb.current({ lat: p.lat, lng: p.lng });
    });
    marker.current = m;
    return () => {
      m.remove();
      marker.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, color, size, label]);

  useEffect(() => {
    marker.current?.setLngLat([lng, lat]);
  }, [lat, lng]);

  useEffect(() => {
    const el = marker.current?.getElement();
    if (el) el.innerHTML = markerSvg(color, bearing ?? null, size);
  }, [bearing, color, size]);

  return null;
}

function markerSvg(color: string, bearing: number | null, size: number) {
  const arrow =
    bearing != null
      ? `<g transform="rotate(${bearing} 20 20)"><path d="M20 0 L28 12 L12 12 Z" fill="${color}"/></g>`
      : '';
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" style="overflow:visible;filter:drop-shadow(0 2px 3px rgb(0 0 0/.35))">${arrow}<circle cx="20" cy="20" r="11" fill="#fff" stroke="${color}" stroke-width="5"/></svg>`;
}

/** Marcaj simplu, nemișcabil (ex. „Ești aici”) */
export function StaticMarker({ lat, lng, html, anchor = 'center' }: { lat: number; lng: number; html: string; anchor?: maplibregl.PositionAnchor }) {
  const { map } = useMap();
  useEffect(() => {
    if (!map) return;
    const el = document.createElement('div');
    el.innerHTML = html;
    const m = new maplibregl.Marker({ element: el, anchor }).setLngLat([lng, lat]).addTo(map);
    return () => {
      m.remove();
    };
  }, [map, lat, lng, html, anchor]);
  return null;
}
