// Past bookings for the Terminverwaltung, in blocks (section «Vergangene Buchungen»)
// Protected like every /admin route in hooks.server.ts
import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { loadPastBookings } from '$lib/server/adminPastBookings';

export const GET: RequestHandler = async ({ url, fetch }) => {
	const offset = Number(url.searchParams.get('ab') ?? 0);
	if (!Number.isInteger(offset) || offset < 0) error(400, 'ab ungültig');
	return json(await loadPastBookings(fetch, offset));
};
