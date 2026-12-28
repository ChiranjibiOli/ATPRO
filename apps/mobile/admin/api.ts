import { apiRequest, type Board } from '../src/auth/client.ts';
export type { Board } from '../src/auth/client.ts';
export const requestBoard = (token: string) =>
  apiRequest<Board>('/api/admin/requests', 'GET', undefined, token);

export const rides = (token: string) =>
  apiRequest<{ trips: import('../src/auth/client.ts').Trip[] }>('/api/admin/rides', 'GET', undefined, token);
export const reviewDocuments = (token: string, id: string) =>
  apiRequest<{ documents: { label: string; photo: string }[] }>(
    '/api/admin/reviews/' + encodeURIComponent(id) + '/documents',
    'GET',
    undefined,
    token,
  );
export type Review = {
  hasPhotos?: boolean;
  submittedAt: string;
  checklist: string[];
  id: string;
  name: string;
  email: string;
  phone?: string;
  district: string;
  role: string;
  vehicles: { plate: string; type: string; body: string; kg: number }[];
};
export const reviews = (token: string) =>
  apiRequest<{ reviews: Review[]; strict: boolean; requirePhone: boolean }>(
    '/api/admin/reviews',
    'GET',
    undefined,
    token,
  );
export const decide = (token: string, id: string, decision: 'approved' | 'rejected', feedback?: string) =>
  apiRequest<{ review: string }>(
    '/api/admin/reviews',
    'POST',
    { id, decision, feedback, checked: decision === 'approved' },
    token,
  );

export type ManagedRole = 'farmer' | 'driver';
export type ManagedUser = {
  id: string;
  name: string;
  role: ManagedRole;
  email: string;
  district?: string;
  phone?: string;
  review?: string;
  createdAt?: string;
  verified: boolean;
  active: boolean;
  records: number;
  vehicles: number;
};
export type WorkKind =
  | 'requests'
  | 'trips'
  | 'vehicles'
  | 'schedules'
  | 'offers'
  | 'proposals'
  | 'notifications';
export type WorkEntry = {
  id: string;
  title: string;
  status?: string;
  details: { label: string; value: string }[];
  canDelete: boolean;
  note?: string;
};
type Account = { account: ManagedUser; groups: Record<WorkKind, WorkEntry[]>; version: string };
const usersUrl = '/api/admin/users';
const userUrl = (id: string) => usersUrl + '/' + encodeURIComponent(id);
export const users = (token: string) =>
  apiRequest<{ users: ManagedUser[] }>(usersUrl, 'GET', undefined, token);
export const userDetails = (token: string, id: string) =>
  apiRequest<Account>(userUrl(id), 'GET', undefined, token);
export const manageAccount = (token: string, id: string, version: string, action: 'clear' | 'remove') =>
  apiRequest<{ message: string }>(userUrl(id) + '/' + action, 'POST', { confirm: id, version }, token);
export const removeWork = (token: string, userId: string, version: string, kind: WorkKind, id: string) =>
  apiRequest<{ message: string }>(
    userUrl(userId) + '/records/remove',
    'POST',
    { kind, id, confirm: userId, version },
    token,
  );
