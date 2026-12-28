import {
  apiRequest,
  type Coordinates,
  type Vehicle,
  type DriverOverview,
  type DriverAvailability,
  type EligibilityResult,
  type TransportOffer,
  type Board,
  type Plan,
  type Trip,
} from '../src/auth/client.ts';
export type {
  Coordinates,
  Vehicle,
  DriverOverview,
  DriverAvailability,
  EligibilityResult,
  TransportOffer,
  Board,
  Plan,
  Trip,
} from '../src/auth/client.ts';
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

export const driverAvailability = (token: string) =>
  apiRequest<{ availability: DriverAvailability[] }>('/api/driver/availability', 'GET', undefined, token);

export const saveDriverAvailability = (
  token: string,
  vehicleId: string,
  body: {
    date: string;
    allDay?: boolean;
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

export const driverOffers = (token: string) =>
  apiRequest<{ offers: TransportOffer[]; alertsEnabled: boolean }>(
    '/api/driver/offers',
    'GET',
    undefined,
    token,
  );

export const decideDriverOffer = (token: string, id: string, decision: 'accept' | 'decline') =>
  apiRequest<{ offer: TransportOffer; trip?: { id: string; status: string } }>(
    '/api/driver/offers/' + encodeURIComponent(id) + '/' + decision,
    'POST',
    undefined,
    token,
  );

export const reviewRoute = (token: string, id: string) =>
  apiRequest<{ plan: Plan }>(
    '/api/driver/offers/' + encodeURIComponent(id) + '/route?single=1',
    'POST',
    {},
    token,
  );

export const acceptRoute = (token: string, id: string) =>
  apiRequest<{ trip: { id: string } }>(
    '/api/driver/plans/' + encodeURIComponent(id) + '/accept',
    'POST',
    {},
    token,
  );

export const driverTrips = (token: string) =>
  apiRequest<{
    trips: Trip[];
    driverCode?: string;
    invitations?: (Pick<
      Trip,
      | 'id'
      | 'plate'
      | 'ownerName'
      | 'pickupDate'
      | 'plannedDeparture'
      | 'marketName'
      | 'revision'
      | 'weightKg'
    > & { stops: number })[];
  }>('/api/driver/trips', 'GET', undefined, token);

export const confirmStop = (token: string, id: string, requestId?: string, actualKg?: number) =>
  apiRequest<{ trip: { id: string; status: string } }>(
    '/api/driver/trips/' +
      encodeURIComponent(id) +
      (requestId ? '/pickups/' + encodeURIComponent(requestId) + '/confirm' : '/deliver'),
    'POST',
    { actualKg },
    token,
  );
export const requestBoard = (token: string, origin?: Coordinates) =>
  origin
    ? apiRequest<Board>('/api/driver/requests/nearby', 'POST', { origin }, token)
    : apiRequest<Board>('/api/driver/requests', 'GET', undefined, token);

export const reviewPickup = (token: string, requestId: string, vehicleId: string, selected: Selection[]) =>
  apiRequest<{ plan: Plan }>(
    '/api/driver/requests/' +
      encodeURIComponent(requestId) +
      '/vehicles/' +
      encodeURIComponent(vehicleId) +
      '/route',
    'POST',
    { selected },
    token,
  );

export const registerAlerts = (token: string, device: string | null) =>
  apiRequest<{ enabled: boolean }>('/api/driver/notifications', 'POST', { token: device }, token);
export type GPSFix = { point: Coordinates; accuracy: number | null; timestamp: number; mocked?: boolean };
export const sharePosition = (token: string, id: string, fix: GPSFix | null) =>
  apiRequest<{
    location: import('../src/auth/client.ts').Position | null;
    gate?: import('../src/auth/client.ts').StopGate;
  }>(
    '/api/driver/trips/' + encodeURIComponent(id) + '/location',
    'POST',
    fix ?? { point: null },
    token,
  );
export type PracticeTrip = Omit<Trip, 'status'> & { status: 'preview'; line: [number, number][] };
export const updateSchedule = (token: string, id: string, revision: number, loadMinutes: number) =>
  apiRequest<{ updated: number }>(
    '/api/driver/trips/' + encodeURIComponent(id) + '/schedule',
    'POST',
    { revision, loadMinutes },
    token,
  );
export const previewRide = (token: string, id: string, revision: number, loadMinutes: number) =>
  apiRequest<{ preview: PracticeTrip }>(
    '/api/driver/trips/' + encodeURIComponent(id) + '/preview',
    'POST',
    { revision, loadMinutes },
    token,
  );
export const changeOperator = (
  token: string,
  id: string,
  revision: number,
  action: 'invite' | 'accept' | 'decline' | 'release',
  code?: string,
) =>
  apiRequest<{ changed: boolean }>(
    '/api/driver/trips/' + encodeURIComponent(id) + '/operator',
    'POST',
    { action, revision, code },
    token,
  );

export const routeShape = (token: string, id: string) =>
  apiRequest<{ line: [number, number][]; revision: number; offset?: number; origin?: Coordinates }>(
    '/api/driver/trips/' + encodeURIComponent(id) + '/shape',
    'GET',
    undefined,
    token,
  );

export const proposePickup = (
  token: string,
  id: string,
  vehicleId: string,
  revision: number,
  pendingPins = false,
) =>
  apiRequest<{ id: string }>(
    '/api/driver/requests/' + encodeURIComponent(id) + '/propose',
    'POST',
    { vehicleId, revision, pendingPins },
    token,
  );
export const startRide = (
  token: string,
  id: string,
  body: { revision: number; loadMinutes: number } & GPSFix,
) =>
  apiRequest<{ tripId: string }>(
    '/api/driver/trips/' + encodeURIComponent(id) + '/start',
    'POST',
    body,
    token,
  );
export const arriveAt = (token: string, id: string, requestId: string) =>
  apiRequest<{ arrivedAt: string }>(
    '/api/driver/trips/' + encodeURIComponent(id) + '/pickups/' + encodeURIComponent(requestId) + '/arrive',
    'POST',
    {},
    token,
  );
export const ownTrip = (token: string, id: string) =>
  apiRequest<{ trip: Trip }>('/api/driver/trips/' + encodeURIComponent(id), 'GET', undefined, token);

export type Selection = { id: string; revision: number };
export type RouteOption = Pick<
  Plan,
  | 'vehicleId'
  | 'plate'
  | 'pickupDate'
  | 'startName'
  | 'marketName'
  | 'capacityKg'
  | 'weightKg'
  | 'distanceMeters'
  | 'durationSeconds'
  | 'savedMeters'
> & {
  plannedDeparture?: string;
  seed: string;
  vehicleType?: string;
  bodyType?: string;
  checkedAll?: boolean;
  loadMinutes?: number;
  live?: boolean;
  loadedCount?: number;
  tripId?: string;
  total: number;
  farmerCount: number;
  handling: string;
  marketLegMeters: number;
  stops: (Selection & {
    farmerName?: string;
    suggestedAt?: string;
    action: 'review' | 'offer' | 'sent' | 'booked';
    pickupName: string | null;
    productName: string;
    category: string;
    quantityKg: number;
    legMeters: number;
  })[];
};
export type PendingLoad = {
  vehicleId: string;
  plate: string;
  tripId?: string;
  marketName: string;
  date: string;
  capacityKg: number;
  remainingKg: number;
  weightKg: number;
  total: number;
  bookedCount: number;
  items: Selection[];
};
export const routeOptions = (
  token: string,
  page = 0,
  manual?: { vehicleId: string; selected: Selection[] },
  vehicleType?: Vehicle['vehicleType'],
) =>
  apiRequest<{
    alongRoute?: {
      extraMeters: number;
      extraSeconds: number;
      requestId: string;
      revision: number;
      vehicleId: string;
      tripId: string;
      plate: string;
      destination: string;
      date: string;
    }[];
    pendingLoads: PendingLoad[];
    routes: RouteOption[];
    issues?: { requestId: string; revision: number; vehicleId: string; reason: string }[];
    unavailable: number;
    limited: boolean;
    page: number;
    pages: number;
  }>(
    '/api/driver/pools' + (page ? '?page=' + page : ''),
    'POST',
    manual ?? { includeSolo: true, vehicleType },
    token,
  );
