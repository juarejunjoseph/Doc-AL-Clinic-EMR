import type { ClinicAccountUser } from '../types/clinic.ts';

let memorySessionToken: string | null = null;
let memoryUser: ClinicAccountUser | null = null;

export function setClinicSession(token: string | null, user: ClinicAccountUser | null): void {
  memorySessionToken = token;
  memoryUser = user;
}

export function getClinicSessionToken(): string | null {
  return memorySessionToken;
}

export function getClinicSessionUser(): ClinicAccountUser | null {
  return memoryUser;
}

export function clearClinicSession(): void {
  memorySessionToken = null;
  memoryUser = null;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (!memorySessionToken) {
    throw new Error('Please sign in first.');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${memorySessionToken}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
