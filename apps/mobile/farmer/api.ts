import {
  apiRequest,
  type Coordinates,
  type FarmerOverview,
  type RequestInput,
  type TransportRequest,
  type RequestMatchPreview,
  type FarmerRoadPreview,
  type FarmerOptimizedPreview,
  type TransportOffer,
  type RequestDetail,
} from '../src/auth/client.ts';
export type {
  FarmerOverview,
  RequestInput,
  TransportRequest,
  RequestMatchPreview,
  FarmerRoadPreview,
  FarmerOptimizedPreview,
  TransportOffer,
  RequestDetail,
} from '../src/auth/client.ts';
export const farmerOverview = (token: string) =>
  apiRequest<FarmerOverview>('/api/farmer/overview', 'GET', undefined, token);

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

export const farmerRequestMatches = (token: string, id: string) =>
  apiRequest<RequestMatchPreview>(
    '/api/farmer/requests/' + encodeURIComponent(id) + '/matches',
    'GET',
    undefined,
    token,
  );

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

export const createFarmerOffer = (token: string, requestId: string, vehicleId: string, maxFare?: number) =>
  apiRequest<{ offer: TransportOffer }>(
    '/api/farmer/requests/' + encodeURIComponent(requestId) + '/offers',
    'POST',
    { vehicleId, maxFare },
    token,
  );

export const requestDriver = (
  token: string,
  id: string,
  vehicleId: string,
  revision: number,
  maxFare?: number,
) =>
  apiRequest<{ offer: TransportOffer }>(
    '/api/farmer/requests/' + encodeURIComponent(id) + '/direct',
    'POST',
    { vehicleId, revision, maxFare },
    token,
  );

export const withdrawDirect = (token: string, id: string, offerId: string, revision: number) =>
  apiRequest<{ request: TransportRequest }>(
    '/api/farmer/requests/' + encodeURIComponent(id) + '/direct/withdraw',
    'POST',
    { offerId, revision },
    token,
  );

export const answerProposal = (token: string, id: string, decision: 'accept' | 'decline', maxFare?: number) =>
  apiRequest<{ decision: string }>(
    '/api/farmer/proposals/' + encodeURIComponent(id) + '/' + decision,
    'POST',
    { maxFare },
    token,
  );

export const archiveFarmerRequest = (token: string, id: string, revision: number) =>
  apiRequest<{ request: TransportRequest }>(
    '/api/farmer/requests/' + encodeURIComponent(id) + '/archive',
    'POST',
    { revision },
    token,
  );

export const completePickupPins = (
  token: string,
  id: string,
  body: {
    revision: number;
    pickupCoordinates?: Coordinates;
    marketCoordinates?: Coordinates;
  },
) =>
  apiRequest<{ request: TransportRequest }>(
    '/api/farmer/requests/' + encodeURIComponent(id) + '/pins',
    'POST',
    body,
    token,
  );
