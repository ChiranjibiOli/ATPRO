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
    rate?: number;
    fullLoad?: number;
  },
) => apiRequest<{ vehicle: Vehicle }>('/api/driver/vehicles', 'POST', body, token);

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

export const confirmStop = (token: string, id: string, requestId?: string, actualKg?: number) =>
  apiRequest<{ trip: { id: string; status: string } }>(
    '/api/driver/trips/' +
      encodeURIComponent(id) +
      (requestId ? '/pickups/' + encodeURIComponent(requestId) + '/confirm' : '/deliver'),
    'POST',
    { actualKg },
    token,
  );
export const requestBoard = (token: string) =>
  apiRequest<Board>('/api/driver/requests', 'GET', undefined, token);

export const reviewPickup = (token: string, requestId: string, vehicleId: string) =>
  apiRequest<{ plan: Plan }>(
    '/api/driver/requests/' +
      encodeURIComponent(requestId) +
      '/vehicles/' +
      encodeURIComponent(vehicleId) +
      '/route',
    'POST',
    {},
    token,
  );

export const registerAlerts = (token: string, device: string | null) =>
  apiRequest<{ enabled: boolean }>('/api/driver/notifications', 'POST', { token: device }, token);
export const sharePosition = (token: string, id: string, point: Coordinates | null) =>
  apiRequest<{ location: import('../src/auth/client.ts').Position | null }>(
    '/api/driver/trips/' + encodeURIComponent(id) + '/location',
    'POST',
    { point },
    token,
  );
export const routeShape = (token: string, id: string) =>
  apiRequest<{ line: [number, number][]; revision: number }>(
    '/api/driver/trips/' + encodeURIComponent(id) + '/shape',
    'GET',
    undefined,
    token,
  );

export const proposePickup = (token: string, id: string, vehicleId: string, revision: number) =>
  apiRequest<{ id: string }>(
    '/api/driver/requests/' + encodeURIComponent(id) + '/propose',
    'POST',
    { vehicleId, revision },
    token,
  );
export const startRide = (
  token: string,
  id: string,
  body: { revision: number; rate: number; fullLoad: number; loadMinutes: number; point?: Coordinates },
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
export const publishPrices = (token: string, id: string, fullLoad: number, rate: number) =>
  apiRequest<{ vehicle: Vehicle }>(
    '/api/driver/vehicles/' + encodeURIComponent(id) + '/prices',
    'POST',
    { fullLoad, rate },
    token,
  );
