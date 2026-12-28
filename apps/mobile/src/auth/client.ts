export type UserRole = 'farmer' | 'driver' | 'admin';
export type AuthUser = { id: string; name: string; email: string; role: UserRole };
export type LoginResult = { user: AuthUser; token: string; expiresAt: string };
export class ApiError extends Error {
  status: number;
  fields?: Record<string, string>;
  constructor(status: number, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}
export function apiBase() {
  const url = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (!url)
    throw new ApiError(
      0,
      'API address is not configured. Set EXPO_PUBLIC_API_URL to your laptop LAN address.',
    );
  return url.replace(/\/$/, '');
}
export async function apiRequest<T>(
  path: string,
  method: 'GET' | 'POST' | 'PATCH',
  body?: object,
  token?: string,
): Promise<T> {
  const url = apiBase() + path;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);
  let response: Response;
  try {
    response = await fetch(url, {
      signal: controller.signal,
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Cannot reach ATPRO. Check Wi-Fi and the API, then refresh before retrying.');
  } finally {
    clearTimeout(timer);
  }
  let data: any;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(response.status, 'Unexpected server response.');
  }
  if (!response.ok) throw new ApiError(response.status, data.error ?? 'Request failed.', data.fields);
  return data as T;
}

export const login = (body: { email: string; password: string; role: UserRole }) =>
  apiRequest<LoginResult>('/api/auth/login', 'POST', body);
export const me = (token: string) => apiRequest<{ user: AuthUser }>('/api/auth/me', 'GET', undefined, token);
export const logout = (token: string) =>
  apiRequest<{ message: string }>('/api/auth/logout', 'POST', undefined, token);

export type FarmerOverview = {
  user: AuthUser;
  summary: { totalRequests: number; pendingRequests: number; activeTrips: number };
};

export type Coordinates = { latitude: number; longitude: number };
export type VehicleSummary = {
  plate?: string;
  vehicleType?: string;
  bodyType?: string;
  capacityKg?: number;
};
export type RequestInput = {
  pickupMode?: 'any' | 'range' | 'hour';
  pickupEndTime?: string;
  shareDate?:boolean;
  maxTruckKg?:number|null;
  productName: string;
  category: 'vegetable' | 'fruit' | 'grain' | 'other';
  handling: 'standard' | 'fragile' | 'chilled';
  quantityKg: number;
  publishPickup?: boolean;
  allowProposals?: boolean;
  openMatching?: boolean;
  odor?: 'neutral' | 'strong_odor' | 'odor_sensitive';
  deliveryTime?: string;
  pickupAddress: string;
  pickupCoordinates?: Coordinates | null;
  marketCoordinates?: Coordinates | null;
  marketName: string;
  pickupDate: string;
  pickupTime?: string;
  maxTransitHours: number;
};
export type FareShare = {emptyCost?:number;farmerTotal?:number;farmerCount?:number;fullLoad?:number;emptyKg?:number;weightKg:number;perKg:number;share:number;loadCost:number;distanceCost:number};
export type FareTotal = {fareMode?:'shared';emptyKg?:number;farmerCount?:number;total:number;perKg:number;fullLoad:number};
export type HistoryEntry = {id:string;status:'delivered'|'cancelled';productName:string;quantityKg:number;marketName:string;at:string;fare?:number};
export type TransportRequest = Omit<RequestInput, 'pickupDate' | 'pickupTime' | 'deliveryTime'> & {
  fareMode?:'shared';
  proposalCount?: number;
  canReschedule?: boolean;
  canCancel?:boolean;
  archivedAt?:string;
  pickupUntil?: string | null;
  driverUpdate?: VehicleSummary & {
    suggestedAt?: string;
    name: string;
    rideStatus?: Trip['status'];
    status: TransportOffer['status'] | 'needs_shift';
  };
  deliverBy?: string | null;
  onBoard?: boolean;
  id: string;
  farmerId: string;
  pickupAt: string;
  createdAt: string;
  status: 'pending' | 'cancelled' | 'assigned' | 'in_transit' | 'delivered';
  revision: number;
  updatedAt?: string;
};

export type Vehicle = {
  approved?: boolean;
  perKg?: number;
  fullLoad?: number;
  id: string;
  driverId: string;
  registrationPlate: string;
  vehicleType: 'bike' | 'mini_truck' | 'truck';
  bodyType: 'open' | 'covered' | 'refrigerated';
  maximumWeightKg: number;
  maximumVolumeM3: number | null;
  status: 'registered';
  createdAt: string;
};
export type DriverOverview = { user: AuthUser; summary: { totalVehicles: number }; vehicles: Vehicle[] };

export type DriverAvailability = {
  allDay?: boolean;
  vehicleId: string;
  driverId: string;
  date: string;
  startTime: string;
  endTime: string;
  startAddress: string;
  startCoordinates?: Coordinates | null;
  updatedAt: string;
};
export type EligibilityResult = {
  vehicleId: string;
  eligible: boolean;
  reasons: string[];
  checks: { weightWithinLimit: boolean; availabilityCoversTime: boolean };
  note: string;
};

export type RequestMatchPreview = {
  requestId: string;
  group: { marketName: string; pickupDate: string; pendingRequestCount: number; totalWeightKg: number };
  candidates: Array<{
    plate?: string;
    vehicleId: string;
    vehicleType: Vehicle['vehicleType'];
    bodyType: Vehicle['bodyType'];
    maximumWeightKg: number;
    driverName?: string;
    canRequest?: boolean;
    verified?: boolean;
    perKg?: number;
    fullLoad?: number;
    shift?: { from: string; until: string } | null;
    startPinned?: boolean;
    remainingWeightKg?: number;
    joiningTrip?: boolean;
    bookedPickups?:number;
    bookedFarmers?:number;
    bookedKg?:number;
    quote?:FareShare;
    eligible: boolean;
    reasons: string[];
  }>;
  allocation: {
    assignedRequestCount: number;
    unassignedRequestCount: number;
    assignedWeightKg: number;
    unassignedWeightKg: number;
    vehicles: Array<{
      vehicleId: string;
      allocatedRequestCount: number;
      allocatedWeightKg: number;
      remainingWeightKg: number;
    }>;
    note: string;
  };
  note: string;
};

export type FarmerRoadPreview =
  | { ready: false; explanation?: string; reasons: string[]; vehicleId: string | null }
  | {
      ready: true;
      vehicleId: string;
      vehicleType: Vehicle['vehicleType'];
      legs: Array<{ from: string; to: string; distanceMeters: number; durationSeconds: number }>;
      totalDistanceMeters: number;
      totalDurationSeconds: number;
      note: string;
    };

export type FarmerOptimizedPreview =
  | { ready: false; explanation?: string; reasons: string[]; vehicleId: string | null }
  | {
      ready: true;
      vehicleId: string;
      vehicleType: Vehicle['vehicleType'];
      pickupCount: number;
      fare?: FareShare;
      ownPickupPosition: number;
      excludedRequestCount: number;
      totalWeightKg: number;
      totalDistanceMeters: number;
      totalDurationSeconds: number;
      distanceSavedMeters: number;
      note: string;
    };

export type TransportOffer = VehicleSummary & {
  reason?: string;
  category?: string;
  handling?: string;
  pickupMode?: string;
  pickupUntil?: string | null;
  fullLoad?:number;
  direct?: boolean;
  farmerVerified?: boolean;
  needsShift?: boolean;
  farmerName?: string;
  driverName?: string;
  id: string;
  requestId: string;
  vehicleId: string;
  productName?: string;
  pickupName?: string | null;
  pickupAt?: string;
  vehicleType?: string;
  status: 'proposed' | 'accepted' | 'declined' | 'expired' | 'unavailable' | 'withdrawn';
  marketName: string;
  pickupDate: string;
  weightKg: number;
  distanceMeters?: number;
  durationSeconds?: number;
  expiresAt: string;
  createdAt: string;
};

export type Position = { point: Coordinates; updatedAt: string };
export type TripProgress = VehicleSummary & {
  vehicleId?:string;emptyCost?:number;farmerTotal?:number;
  plannedShare?:FareShare;
  needsReplan?:boolean;
  tripId?: string;
  rideStatus?: Trip['status'];
  startedAt?: string;
  arrivedAt?: string;
  loadedKg?: number;
  capacityKg?: number;
  actualKg?: number;
  cost?: number;
  share?: number;
  perKg?: number;
  fullLoad?: number;
  distanceCost?: number;
  loadCost?: number;
  carriedMeters?: number;
  location?: Position | null;
  sequence: number;
  driverName?: string;
  totalStops: number;
  suggestedAt?:string;
  suggestedDelivery?:string;
  estimatedAt?: string;
  estimatedDelivery?: string;
  weightKg?: number;
  distanceMeters?: number;
  savedMeters?: number;
};
export type RequestDetail = {
  savedMarketPin?: Coordinates;
  request: TransportRequest;
  proposals?: {
    plate?: string;
    pendingPins?: boolean;
    id: string;
    vehicleId?: string;
    driverName: string;
    vehicleType: string;
    bodyType: string;
    capacityKg: number;
    perKg?: number;
    fullLoad?: number;
    verified?: boolean;
    quote?:FareShare;
  }[];
  offers: TransportOffer[];
  progress: null | (TripProgress & { status: string });
};
export type Listing = Pick<
  TransportRequest,
  | 'id'
  | 'productName'
  | 'category'
  | 'quantityKg'
  | 'handling'
  | 'pickupAt'
  | 'pickupMode'
  | 'pickupUntil'
  | 'marketName'
  | 'status'
  | 'maxTransitHours'
> & {
  pickupName: string | null;
  fareMode?:'shared';
  missingPins?: ('pickup' | 'market')[];
  revision?: number;
  allowProposals?: boolean;
  farmerVerified?: boolean;
  distanceToPickup?:number;
  distanceSource?:'gps'|'shift';
  farmerName?: string;
  farmerId?: string;
  windowEndsAt?: string;
  deliverBy?: string | null;
  odor?: RequestInput['odor'];
  openMatching?: boolean;
  onBoard?: boolean;
  trip?: TripProgress | null;
  matches?: Array<VehicleSummary & {
    vehicleId: string;
    plate: string;
    remainingKg?: number;
    invited?: boolean;
    extending?: boolean;
    extendingTripId?: string;
    fullLoad?:number;
    canPropose?: boolean;
    sent?: boolean;
    reason?: string;
  }>;
};
export type Board = {
  vehicles?:Pick<Vehicle,'id'|'registrationPlate'|'vehicleType'|'bodyType'|'maximumWeightKg'>[];
  readyForAlerts?:boolean;
  needsApproval?: boolean;
  requests: Listing[];
  invitationCount?: number;
  latestRequest?: TransportOffer | null;
  vehicleCount?: number;
  summary?: { farmers: number; drivers: number; vehicles: number; activeTrips: number };
};
export type Plan = VehicleSummary & {
  plannedDeparture?: string;
  checkedAll?:boolean;
  exactFallback?:boolean;
  live?: boolean;
  loadedKg?: number;
  loadedCount?: number;
  planId: string;
  farmerCount?:number;
  plannedLoadMinutes?:number;
  fare?:FareTotal;
  existingCount: number;
  plate: string;
  remainingKg: number;
  separateMeters: number;
  mergedMeters: number;
  expiresAt: string;
  marketName: string;
  startName: string;
  pickupDate: string;
  vehicleId: string;
  distanceMeters: number;
  durationSeconds: number;
  weightKg: number;
  capacityKg: number;
  savedMeters: number;
  twoOptMeters: number;
  excludedCount: number;
  drivingSeconds: number;
  estimatedDelivery: string;
  marketLegMeters?: number;
  stops: (Listing & { legMeters?: number; estimatedAt: string; booked: boolean; quote?:FareShare })[];
};
export type StopGate = {
  allowed: boolean;
  reason?: string;
  action?: 'arrive' | 'load' | 'deliver';
  requestId?: string | null;
  radiusMeters: number;
  distanceMeters?: number;
  accuracy?: number;
  expiresAt?: number;
};
export type Trip = VehicleSummary & {
  gate?: StopGate;
  owner?: boolean;
  canDrive?: boolean;
  delegated?: boolean;
  ownerName?: string;
  invitationName?: string;
  plannedDeparture?: string;
  fareMode?:'shared';
  departAt?:string;
  suggestedDelivery?:string;
  shiftStart?: string;
  shiftEnd?: string;
  departure?: 'ready'|'later'|'expired'|'busy'|'missing';
  replannedAt?:string;
  historyEdited?: boolean;
  farmerCount?:number;
  plannedFare?:FareTotal;
  plannedLoadMinutes?:number;
  needsReplan?: boolean;
  driverName?: string;
  capacityKg?: number;
  startedAt?: string;
  loadedKg?: number;
  drivingSeconds?: number;
  cost?: number;
  perKg?: number;
  fullLoad?: number;
  loadMinutes?: number;
  speedKmh?: number;
  startPoint?: Coordinates | null;
  revision: number;
  location?: Position | null;
  id: string;
  vehicleId: string;
  pickupDate: string;
  marketName: string;
  status: 'accepted' | 'in_transit' | 'completed';
  distanceMeters: number;
  durationSeconds: number;
  weightKg?: number;
  remainingKg?: number;
  twoOptMeters?: number;
  startName?: string;
  savedMeters?: number;
  estimatedDelivery?: string;
  marketPoint?: Coordinates | null;
  stops: Array<{
    requestId: string;
    sequence: number;
    actualKg?: number;
    arrivedAt?: string;
    pickedUpAt?: string;
    share?: number;
    emptyCost?:number;
    plannedShare?:FareShare;
    status: 'pending_pickup' | 'picked_up' | 'delivered';
    weightKg: number;
    productName: string;
    farmerName?: string;
    suggestedAt?:string;
    estimatedAt?: string;
    pickupName?: string;
    pickupAt?: string;
    pickupMode?: string;
    pickupUntil?: string | null;
    category?: string;
    handling?: string;
    point?: Coordinates | null;
  }>;
};
