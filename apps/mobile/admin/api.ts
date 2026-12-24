import { apiRequest, type Board } from '../src/auth/client.ts';
export type { Board } from '../src/auth/client.ts';
export const requestBoard = (token: string) =>
  apiRequest<Board>('/api/admin/requests', 'GET', undefined, token);
