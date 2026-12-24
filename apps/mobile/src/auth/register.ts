import { apiRequest, type AuthUser } from './client.ts';
export const register = (body: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
  role: 'farmer' | 'driver';
}) => apiRequest<{ user: AuthUser }>('/api/auth/register', 'POST', body);
