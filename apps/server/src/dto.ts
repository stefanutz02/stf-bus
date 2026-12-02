import type { Line, Stop, RouteVariant, RouteVariantStop } from '@prisma/client';
import type { Direction, LineDto, RouteVariantDto, StopDto, StreetSide, VariantKind, VariantStatus } from '@stfbus/shared';
import { parseJson } from './db';

export const lineDto = (l: Line): LineDto => ({
  id: l.id,
  code: l.code,
  name: l.name,
  colorOutbound: l.colorOutbound,
  colorInbound: l.colorInbound,
  active: l.active,
});

export const stopDto = (s: Stop): StopDto => ({
  id: s.id,
  name: s.name,
  code: s.code,
  lat: s.lat,
  lng: s.lng,
  bearing: s.bearing,
  streetSide: (s.streetSide as StreetSide) ?? 'right',
  hasShelter: s.hasShelter,
  hasSmartScreen: s.hasSmartScreen,
  isTemporary: s.isTemporary,
  active: s.active,
  notes: s.notes,
});

export const variantDto = (v: RouteVariant & { stops?: RouteVariantStop[] }): RouteVariantDto => ({
  id: v.id,
  lineId: v.lineId,
  direction: v.direction as Direction,
  kind: v.kind as VariantKind,
  status: v.status as VariantStatus,
  reason: v.reason,
  validFrom: v.validFrom?.toISOString() ?? null,
  validTo: v.validTo?.toISOString() ?? null,
  geometry: parseJson(v.geometry, null),
  lengthM: v.lengthM,
  durationS: v.durationS,
  viaPoints: parseJson(v.viaPoints, []),
  routingProvider: v.routingProvider,
  closureId: v.closureId,
  baseVariantId: v.baseVariantId,
  suspendedStopIds: parseJson(v.suspendedStopIds, []),
  stops: (v.stops ?? [])
    .slice()
    .sort((a, b) => a.seq - b.seq)
    .map((s) => ({ stopId: s.stopId, seq: s.seq, distanceM: s.distanceM })),
  updatedAt: v.updatedAt.toISOString(),
});
