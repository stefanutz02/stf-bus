// Tipuri comune între server și web.

export type Direction = 'OUTBOUND' | 'INBOUND'; // tur / retur
export type VariantKind = 'NORMAL' | 'DETOUR';
export type VariantStatus = 'DRAFT' | 'ACTIVE' | 'EXPIRED' | 'ARCHIVED';
export type DayType = 'WEEKDAY' | 'SATURDAY' | 'SUNDAY';
export type VehicleStatus = 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE';
export type PositionSource = 'simulator' | 'gps';
export type ReportSource = 'KIOSK' | 'PUBLIC';
export type StreetSide = 'right' | 'left';
export type ClosureStatus = 'DRAFT' | 'APPLIED' | 'EXPIRED' | 'CANCELLED';

/** [lng, lat] – ordinea GeoJSON */
export type LngLat = [number, number];

export interface LineDto {
  id: number;
  code: string;
  name: string;
  colorOutbound: string;
  colorInbound: string;
  active: boolean;
}

export interface StopDto {
  id: number;
  name: string;
  code: string;
  lat: number;
  lng: number;
  bearing: number | null;
  streetSide: StreetSide;
  hasShelter: boolean;
  hasSmartScreen: boolean;
  isTemporary: boolean;
  active: boolean;
  notes: string | null;
}

export interface ViaPoint {
  /** punctul se inserează după stația cu acest index (0-based) în lista ordonată */
  afterIndex: number;
  lat: number;
  lng: number;
}

export interface VariantStopDto {
  stopId: number;
  seq: number;
  distanceM: number | null;
}

export interface RouteVariantDto {
  id: number;
  lineId: number;
  direction: Direction;
  kind: VariantKind;
  status: VariantStatus;
  reason: string | null;
  validFrom: string | null;
  validTo: string | null;
  geometry: LngLat[] | null;
  lengthM: number | null;
  durationS: number | null;
  viaPoints: ViaPoint[];
  routingProvider: string | null;
  closureId: number | null;
  baseVariantId: number | null;
  suspendedStopIds: number[];
  stops: VariantStopDto[];
  updatedAt: string;
}

/** Rețeaua publică: tot ce trebuie pentru hartă, într-un singur răspuns */
export interface NetworkDto {
  lines: LineDto[];
  stops: StopDto[];
  /** doar variantele active ACUM (normale sau devieri în vigoare) */
  variants: RouteVariantDto[];
  generatedAt: string;
}

export interface VehicleLiveDto {
  vehicleId: number;
  fleetNumber: string;
  lineId: number | null;
  lineCode: string | null;
  direction: Direction | null;
  variantId: number | null;
  color: string | null;
  lat: number;
  lng: number;
  bearing: number;
  speedKmh: number;
  source: PositionSource;
  /** întârziere față de orar, în secunde (pozitiv = întârziat) */
  delayS: number | null;
  /** distanța parcursă pe variantă (m) */
  progressM: number | null;
  nextStopId: number | null;
  headsign: string | null;
  updatedAt: string;
}

export interface ArrivalDto {
  key: string;
  lineId: number;
  lineCode: string;
  color: string;
  direction: Direction;
  variantId: number;
  headsign: string;
  /** momentul estimat al sosirii (ISO, ceasul sistemului) */
  etaAt: string;
  etaS: number;
  /** ora din orar pentru această cursă, dacă se cunoaște */
  scheduledAt: string | null;
  delayS: number | null;
  live: boolean;
  vehicleId: number | null;
  fleetNumber: string | null;
  isDetour: boolean;
  /** true dacă ETA-ul folosește trafic live (TomTom); false = profil orar de rezervă */
  liveTraffic: boolean;
}

export interface StopArrivalsDto {
  stopId: number;
  generatedAt: string;
  arrivals: ArrivalDto[];
  detours: DetourNoticeDto[];
  trafficLive: boolean;
}

export interface DetourNoticeDto {
  variantId: number;
  lineId: number;
  lineCode: string;
  direction: Direction;
  reason: string | null;
  validTo: string | null;
  stopSuspended: boolean;
}

export interface TrafficStatusDto {
  provider: string;
  live: boolean;
  configured: boolean;
  lastUpdateAt: string | null;
  lastError: string | null;
  sampledPoints: number;
  requestsToday: number;
  dailyBudget: number;
  refreshIntervalS: number;
  incidents: number;
  message: string;
}

export interface SimStatusDto {
  state: 'running' | 'paused' | 'stopped';
  speed: number;
  vehicles: number;
  activeTrips: number;
  clock: string;
  startedAt: string | null;
}

export interface ClockDto {
  now: string;
  speed: number;
  simulated: boolean;
}

export interface PlanLeg {
  kind: 'walk' | 'bus';
  from: { name: string; lat: number; lng: number; stopId?: number };
  to: { name: string; lat: number; lng: number; stopId?: number };
  durationS: number;
  distanceM: number;
  departAt: string;
  arriveAt: string;
  lineId?: number;
  lineCode?: string;
  color?: string;
  direction?: Direction;
  headsign?: string;
  variantId?: number;
  stopsCount?: number;
  waitS?: number;
  live?: boolean;
  geometry: LngLat[];
}

export interface PlanOption {
  id: string;
  transfers: number;
  totalS: number;
  walkM: number;
  departAt: string;
  arriveAt: string;
  legs: PlanLeg[];
}

export interface PlanResult {
  from: { name: string; lat: number; lng: number };
  to: { name: string; lat: number; lng: number };
  options: PlanOption[];
  liveTraffic: boolean;
  note: string | null;
}

export interface GeocodeResult {
  id: string;
  kind: 'stop' | 'place' | 'street' | 'poi';
  name: string;
  detail: string;
  lat: number;
  lng: number;
  stopId?: number;
}

/** Contractul pentru GPS-uri reale și simulator: POST /api/gps/ingest */
export interface GpsIngestPosition {
  deviceId: string;
  lat: number;
  lng: number;
  speedKmh?: number;
  bearing?: number;
  /** ISO 8601; dacă lipsește, se folosește ora serverului */
  timestamp?: string;
}

export interface GpsIngestBody extends Partial<GpsIngestPosition> {
  source?: PositionSource;
  positions?: GpsIngestPosition[];
}
