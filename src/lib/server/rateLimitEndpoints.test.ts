/** Every public function that sends mails or costs money refuses with 429 and sends nothing */
import { beforeEach, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ calls: [] as string[], mails: 0 }));

vi.mock('$lib/server/rateLimit', () => ({
	isRateLimited: async (scope: string, ip: string) => {
		h.calls.push(`${scope} ${ip}`);
		return true;
	}
}));
vi.mock('$lib/server/features', async (original) => ({
	...((await original()) as object),
	FEATURE_KUNDENKONTO: true,
	FEATURE_NEWSLETTER: true,
	FEATURE_CHATBOT: true,
	FEATURE_ASSISTENZ: true,
	FEATURE_ECOMMERCE: true
}));
vi.mock('$lib/server/chatUsage', async (original) => ({
	...((await original()) as object),
	isOverBudget: async () => false
}));
vi.mock('resend', () => ({
	Resend: class {
		emails = { send: async () => (h.mails++, { data: {}, error: null }) };
	}
}));

const email = 'test@example.ch';
const json = (path: string, scope: string, body: unknown) => ({ path, scope, body, form: false });
const form = (path: string, scope: string, body: Record<string, string>, action = 'default') => ({
	path,
	scope,
	body,
	form: true,
	action
});

const routes = import.meta.glob([
	'/src/routes/api/**/+server.ts',
	'/src/routes/konto/*/+page.server.ts'
]) as Record<string, () => Promise<any>>;

const address = { vorname: 'A', nachname: 'B', email, adresse: 'C 1', plz: '8000', ort: 'Zürich' };

beforeEach(() => {
	h.calls.length = 0;
	h.mails = 0;
});

it.each([
	form('/konto/registrierung', 'konto_registrierung', { name: 'A', email }),
	form('/konto/passwort-reset', 'konto_passwort', { email }, 'request'),
	json('/api/newsletter/anmelden', 'newsletter', { email, consent: true }),
	json('/api/checkout/kunde-code', 'kunde_code', { email }),
	json('/api/buche-termin', 'termin', { terminId: 'x', name: 'A', email, agbAccepted: true }),
	json('/api/buche-ressource', 'ressource', {
		ressourceUid: 'x',
		von: '2027-05-01',
		bis: '2027-05-03',
		personen: 2,
		name: 'A',
		email,
		telefon: '1'
	}),
	json('/api/form', 'formular', {}),
	json('/api/assistenz/antrag', 'assistenz_antrag', { privacy: true }),
	json('/api/chat', 'chat', { messages: [{ role: 'user', content: 'Hallo' }] }),
	json('/api/invoice', 'checkout', { data: address, labels: {}, serviceKey: 'x' })
])('$path', async ({ path, scope, body, form, ...rest }) => {
	const module = await routes[`/src/routes${path}/+${form ? 'page.server' : 'server'}.ts`]();
	const url = new URL(`https://x.ch${path}`);
	const event = {
		request: new Request(url, {
			method: 'POST',
			body: form ? new URLSearchParams(body as Record<string, string>) : JSON.stringify(body)
		}),
		url,
		fetch: async () => new Response('{}'),
		cookies: { get: () => undefined },
		getClientAddress: () => '1.2.3.4'
	};
	const res = await (form ? module.actions[(rest as any).action] : module.POST)(event);
	expect(res.status).toBe(429);
	expect(h.calls).toEqual([`${scope} 1.2.3.4`]);
	expect(h.mails).toBe(0);
});
