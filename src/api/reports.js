import { request } from './client';

export async function getReport({ from, to, serviceId }) {
  const params = new URLSearchParams({ from, to });
  if (serviceId) params.set('serviceId', serviceId);
  return request('GET', `/reports?${params.toString()}`);
}