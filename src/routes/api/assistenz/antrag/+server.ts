import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { FEATURE_ASSISTENZ } from '$lib/server/features';
import { saveAntrag } from '$lib/server/assistenzAntraege';
import { antragNotifyMail } from '$lib/server/assistenzMails';
import { getMailFrom, getNotifyTo } from '$lib/server/mailFrom';

/**
 * Personal details of a new assistant from the Formular variation «Personalien Assistenz».
 * Stored as application; an admin approves it in /admin/assistenz/antraege (→ person).
 *
 * Body: { anrede?, vorname, nachname, email, anstellung, adresse, adresszusatz?, plz, ort, ahvNr, bank, website? }
 * + privacy: true (checkbox «Ich akzeptiere die Datenschutzbestimmungen»), `website` = honeypot
 * → { ok } | { error: i18n key }
 */

export const prerender = false;

// Simple rate limit per IP (in-memory, per instance)
const RATE_WINDOW_MS = 60 * 60_000;
const RATE_MAX = 5;
const requestLog = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
	const now = Date.now();
	const recent = (requestLog.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
	recent.push(now);
	requestLog.set(ip, recent);
	return recent.length > RATE_MAX;
}

export async function POST({ request, getClientAddress, fetch, url }) {
	if (!FEATURE_ASSISTENZ) return json({ error: 'unavailable' }, { status: 404 });

	const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!body) return json({ error: 'Die Angaben konnten nicht gesendet werden.' }, { status: 400 });
	// Bots fill the hidden field: pretend success, store nothing
	if (body.website) return json({ ok: true });
	if (rateLimited(getClientAddress())) {
		return json({ error: 'Zu viele Anfragen. Bitte später erneut versuchen.' }, { status: 429 });
	}

	if (body.privacy !== true) {
		return json({ error: 'Bitte die Datenschutzbestimmungen akzeptieren.' }, { status: 400 });
	}

	let error: string | null;
	try {
		error = await saveAntrag(body);
	} catch (e) {
		console.error('[assistenz] Antrag konnte nicht gespeichert werden:', e);
		return json({ error: 'Die Angaben konnten nicht gesendet werden.' }, { status: 500 });
	}
	if (error) return json({ error }, { status: 400 });

	// Notify the operator (name only, never AHV number/bank)
	try {
		const resendKey = env.RESEND_API_KEY;
		const [from, to] = await Promise.all([getMailFrom(fetch), getNotifyTo(fetch)]);
		if (resendKey && from && to) {
			const name = `${String(body.vorname ?? '').trim()} ${String(body.nachname ?? '').trim()}`;
			const mail = antragNotifyMail({
				name: name.trim(),
				adminLink: `${url.origin}/admin/assistenz/antraege`
			});
			const { Resend } = await import('resend');
			const { error: mailError } = await new Resend(resendKey).emails.send({ from, to, ...mail });
			if (mailError) console.error('[assistenz] Benachrichtigung fehlgeschlagen:', mailError);
		}
	} catch (e) {
		console.error('[assistenz] Benachrichtigung fehlgeschlagen:', e);
	}
	return json({ ok: true });
}
