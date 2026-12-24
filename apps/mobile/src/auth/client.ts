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
export const register = (body: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
  role: 'farmer' | 'driver';
}) => apiRequest<{ user: AuthUser }>('/api/auth/register', 'POST', body);
export const login = (body: { email: string; password: string; role?: UserRole }) =>
  apiRequest<LoginResult>('/api/auth/login', 'POST', body);
export const me = (token: string) => apiRequest<{ user: AuthUser }>('/api/auth/me', 'GET', undefined, token);
export const logout = (token: string) =>
  apiRequest<{ message: string }>('/api/auth/logout', 'POST', undefined, token);

export type FarmerOverview = {
  user: AuthUser;
  summary: { totalRequests: number; pendingRequests: number; activeTrips: number };
};
export const farmerOverview = (token: string) =>
  apiRequest<FarmerOverview>('/api/farmer/overview', 'GET', undefined, token);

export type Coordinates = { latitude: number; longitude: number };
export type RequestInput = {
  productName: string;
  category: 'vegetable' | 'fruit' | 'grain' | 'other';
  handling: 'standard' | 'fragile' | 'chilled';
  quantityKg: number;
  publishPickup?: boolean;
  pickupAddress: string;
  pickupCoordinates?: Coordinates | null;
  marketCoordinates?: Coordinates | null;
  marketName: string;
  pickupDate: string;
  pickupTime: string;
  maxTransitHours: number;
};
export type TransportRequest = Omit<RequestInput, 'pickupDate' | 'pickupTime'> & {
  id: string;
  farmerId: string;
  pickupAt: string;
  createdAt: string;
  status: 'pending' | 'cancelled' | 'assigned' | 'in_transit' | 'delivered';
  revision: number;
  updatedAt?: string;
};
export const createFarmerRequest = (token: string, body: RequestInput) =>
  apiRequest<{ request: TransportRequest }>('/api/farmer/requests', 'POST', body, token);
export const farmerRequests = (token: string) =>
  apiRequest<{ requests: TransportRequest[] }>('/api/farmer/requests', 'GET', undefined, token);
export const farmerRequestDetail = (token: string, id: string) =>
  apiRequest<RequestDetail>('/api/farmer/requests/' + encodeURIComponent(id), 'GET', undefined, token);
export const updateFarmerRequest = (token: string, id: string, revision: number, body: RequestInput) =>
  apiRequest<{ request: TransportRequest }>(
    '/api/farmer/requests/' + encodeURIComponent(id),
    'PATCH',
    { ...body, revision },
    token,
  );
export const cancelFarmerRequest = (token: string, id: string, revision: number) =>
  apiRequest<{ request: TransportRequest }>(
    '/api/farmer/requests/' + encodeURIComponent(id) + '/cancel',
    'POST',
    { revision },
    token,
  );

export type Vehicle = {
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
export const driverOverview = (token: string) =>
  apiRequest<DriverOverview>('/api/driver/overview', 'GET', undefined, token);
export const registerVehicle = (
  token: string,
  body: {
    registrationPlate: string;
    vehicleType: Vehicle['vehicleType'];
    bodyType: Vehicle['bodyType'];
    maximumWeightKg: number;
    maximumVolumeM3?: number;
  },
) => apiRequest<{ vehicle: Vehicle }>('/api/driver/vehicles', 'POST', body, token);

export type DriverAvailability = {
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
export const driverAvailability = (token: string) =>
  apiRequest<{ availability: DriverAvailability[] }>('/api/driver/availability', 'GET', undefined, token);
export const saveDriverAvailability = (
  token: string,
  vehicleId: string,
  body: {
    date: string;
    startTime: string;
    endTime: string;
    startAddress: string;
    startCoordinates?: Coordinates | null;
  },
) =>
  apiRequest<{ availability: DriverAvailability }>(
    '/api/driver/vehicles/' + encodeURIComponent(vehicleId) + '/availability',
    'POST',
    body,
    token,
  );
export const previewDriverEligibility = (
  token: string,
  vehicleId: string,
  body: { date: string; time: string; weightKg: number },
) =>
  apiRequest<EligibilityResult>(
    '/api/driver/vehicles/' +
      encodeURIComponent(vehicleId) +
      '/eligibility?' +
      'date=' +
      encodeURIComponent(body.date) +
      '&time=' +
      encodeURIComponent(body.time) +
      '&weightKg=' +
      encodeURIComponent(String(body.weightKg)),
    'GET',
    undefined,
    token,
  );

export type RequestMatchPreview = {
  requestId: string;
  group: { marketName: string; pickupDate: string; pendingRequestCount: number; totalWeightKg: number };
  candidates: Array<{
    vehicleId: string;
    vehicleType: Vehicle['vehicleType'];
    bodyType: Vehicle['bodyType'];
    maximumWeightKg: number;
    startPinned?: boolean;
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
export const farmerRequestMatches = (token: string, id: string) =>
  apiRequest<RequestMatchPreview>(
    '/api/farmer/requests/' + encodeURIComponent(id) + '/matches',
    'GET',
    undefined,
    token,
  );

/** Single-Farmer fixed-endpoint road preview, never a booking or optimized multi-stop trip. */
export type FarmerRoadPreview =
  | { ready: false; reasons: string[]; vehicleId: string | null }
  | {
      ready: true;
      vehicleId: string;
      vehicleType: Vehicle['vehicleType'];
      legs: Array<{ from: string; to: string; distanceMeters: number; durationSeconds: number }>;
      totalDistanceMeters: number;
      totalDurationSeconds: number;
      note: string;
    };
export const farmerRoadPreview = (token: string, id: string, vehicleId?: string) =>
  apiRequest<FarmerRoadPreview>(
    '/api/farmer/requests/' +
      encodeURIComponent(id) +
      '/route-preview' +
      (vehicleId ? '?vehicleId=' + encodeURIComponent(vehicleId) : ''),
    'GET',
    undefined,
    token,
  );

/** Read-only multi-Farmer route summary. Never contains other Farmers' locations or IDs. */
export type FarmerOptimizedPreview =
  | { ready: false; reasons: string[]; vehicleId: string | null }
  | {
      ready: true;
      vehicleId: string;
      vehicleType: Vehicle['vehicleType'];
      pickupCount: number;
      ownPickupPosition: number;
      excludedRequestCount: number;
      totalWeightKg: number;
      totalDistanceMeters: number;
      totalDurationSeconds: number;
      distanceSavedMeters: number;
      note: string;
    };
export const farmerOptimizedPreview = (token: string, id: string, vehicleId?: string) =>
  apiRequest<FarmerOptimizedPreview>(
    '/api/farmer/requests/' +
      encodeURIComponent(id) +
      '/optimized-preview' +
      (vehicleId ? '?vehicleId=' + encodeURIComponent(vehicleId) : ''),
    'GET',
    undefined,
    token,
  );

// Single-request offers only; server decides feasibility and Driver owns decisions.
export type TransportOffer = {
  id: string;
  requestId: string;
  vehicleId: string;
  productName?: string;
  pickupName?: string | null;
  pickupAt?: string;
  vehicleType?: string;
  status: 'proposed' | 'accepted' | 'declined' | 'expired' | 'unavailable';
  marketName: string;
  pickupDate: string;
  weightKg: number;
  distanceMeters: number;
  durationSeconds: number;
  expiresAt: string;
  createdAt: string;
};
export const createFarmerOffer = (token: string, requestId: string, vehicleId: string) =>
  apiRequest<{ offer: TransportOffer }>(
    '/api/farmer/requests/' + encodeURIComponent(requestId) + '/offers',
    'POST',
    { vehicleId },
    token,
  );
export const driverOffers = (token: string) =>
  apiRequest<{ offers: TransportOffer[] }>('/api/driver/offers', 'GET', undefined, token);
export const decideDriverOffer = (token: string, id: string, decision: 'accept' | 'decline') =>
  apiRequest<{ offer: TransportOffer; trip?: { id: string; status: string } }>(
    '/api/driver/offers/' + encodeURIComponent(id) + '/' + decision,
    'POST',
    undefined,
    token,
  );

export type RequestDetail = {
  request: TransportRequest;
  offers: TransportOffer[];
  progress: null | { sequence: number; status: string; driverName?: string; totalStops: number };
};
export type Listing = Pick<
  TransportRequest,
  | 'id'
  | 'productName'
  | 'category'
  | 'quantityKg'
  | 'handling'
  | 'pickupAt'
  | 'marketName'
  | 'status'
  | 'maxTransitHours'
> & { pickupName: string | null; farmerName?: string };
export type Board = {
  requests: Listing[];
  summary?: { farmers: number; drivers: number; vehicles: number; activeTrips: number };
};
export type Plan = {
  planId: string;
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
  stops: (Listing & { estimatedAt: string })[];
};
export type Trip = {
  id: string;
  vehicleId: string;
  pickupDate: string;
  marketName: string;
  status: 'accepted' | 'in_transit' | 'completed';
  distanceMeters: number;
  durationSeconds: number;
  startName?: string;
  savedMeters?: number;
  estimatedDelivery?: string;
  marketPoint?: Coordinates | null;
  stops: Array<{
    requestId: string;
    sequence: number;
    status: 'pending_pickup' | 'picked_up' | 'delivered';
    weightKg: number;
    productName: string;
    farmerName?: string;
    estimatedAt?: string;
    pickupName?: string;
    pickupAt?: string;
    handling?: string;
    point?: Coordinates | null;
  }>;
};
export const requestBoard = (token: string, role: 'admin' | 'driver') =>
  apiRequest<Board>('/api/' + role + '/requests', 'GET', undefined, token);
export const reviewRoute = (token: string, id: string) =>
  apiRequest<{ plan: Plan }>('/api/driver/offers/' + encodeURIComponent(id) + '/route', 'POST', {}, token);
export const acceptRoute = (token: string, id: string) =>
  apiRequest<{ trip: { id: string } }>(
    '/api/driver/plans/' + encodeURIComponent(id) + '/accept',
    'POST',
    {},
    token,
  );
export const driverTrips = (token: string) =>
  apiRequest<{ trips: Trip[] }>('/api/driver/trips', 'GET', undefined, token);
export const confirmStop = (token: string, id: string, requestId?: string) =>
  apiRequest<{ trip: { id: string; status: string } }>(
    '/api/driver/trips/' +
      encodeURIComponent(id) +
      (requestId ? '/pickups/' + encodeURIComponent(requestId) + '/confirm' : '/deliver'),
    'POST',
    {},
    token,
  );
