import { apiRequest, type Board } from '../src/auth/client.ts';
export type { Board } from '../src/auth/client.ts';
export const requestBoard = (token: string) =>
  apiRequest<Board>('/api/admin/requests', 'GET', undefined, token);

export const rides = (token: string) =>
  apiRequest<{ trips: import('../src/auth/client.ts').Trip[] }>('/api/admin/rides', 'GET', undefined, token);
export type Review = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  district: string;
  role: string;
  vehicles: { plate: string; type: string; kg: number }[];
};
export const reviews = (token: string) =>
  apiRequest<{ reviews: Review[]; strict: boolean }>('/api/admin/reviews', 'GET', undefined, token);
export const decide = (token: string, id: string, decision: 'approved' | 'rejected') =>
  apiRequest<{ review: string }>(
    '/api/admin/reviews',
    'POST',
    { id, decision, checked: decision === 'approved' },
    token,
  );
