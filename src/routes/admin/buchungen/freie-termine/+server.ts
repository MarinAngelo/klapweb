// Further free appointments for the Terminverwaltung (loaded while scrolling / «Springe zu»)
// Protected like every /admin route in hooks.server.ts
import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { FREE_SLOT_BLOCK_DAYS, addDays, loadFreeSlotRange } from '$lib/server/adminFreeSlots';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const GET: RequestHandler = async ({ url, fetch }) => {
	const from = url.searchParams.get('von') ?? '';
	if (!ISO_DATE.test(from)) error(400, 'von fehlt');
	const until = url.searchParams.get('bis') || addDays(from, FREE_SLOT_BLOCK_DAYS);
	if (!ISO_DATE.test(until) || until <= from) error(400, 'bis ungültig');
	return json(await loadFreeSlotRange(fetch, from, until));
};
