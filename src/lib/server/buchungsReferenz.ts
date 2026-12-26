/**
 * Booking reference entered by a guest (check-in/out, tasks): the only way to look it up in public
 * endpoints. The code is a secret without a login, so wrong codes are limited per IP like the
 * logins (loginThrottle.ts, scope `booking_ref`). A correct code does not reset the counter:
 * otherwise a guesser could reset it with a booking of their own.
 */
import { getBuchungByReferenz, type RessourceBuchung } from './ressourceBuchungen';
import { referenceFailed, referenceLockedMinutes } from './loginThrottle';

/** Message key while locked (translations.ts) */
export const REFERENCE_LOCKED = 'Zu viele Fehlversuche. Bitte später erneut versuchen.';

type Lookup =
	| { buchung: RessourceBuchung; response?: undefined }
	/** null = unknown reference (each endpoint has its own 404) */
	| { buchung: null; response?: Response };

/** `response` = 429 to return as it is; throws if the booking store is not reachable */
export async function lookupReferenz(referenz: unknown, ip: string): Promise<Lookup> {
	const lockedMinutes = await referenceLockedMinutes(ip);
	if (lockedMinutes) {
		return {
			buchung: null,
			response: new Response(
				JSON.stringify({ error: REFERENCE_LOCKED, code: 'LOCKED', lockedMinutes }),
				{ status: 429, headers: { 'Content-Type': 'application/json' } }
			)
		};
	}
	const value = typeof referenz === 'string' ? referenz.trim() : '';
	const buchung = value ? await getBuchungByReferenz(value) : null;
	if (!buchung) {
		if (value) await referenceFailed(ip);
		return { buchung: null };
	}
	return { buchung };
}
