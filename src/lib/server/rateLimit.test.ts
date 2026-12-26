import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
	data: new Map<string, string>(),
	mode: 'ok' as 'ok' | 'down' | 'hang'
}));

vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('$env/dynamic/private', () => ({
	env: { NETLIFY_SITE_ID: 's', NETLIFY_TOKEN: 't', ADMIN_SECRET: 'x', MAIL_CAPTURE_DIR: '/tmp/x' }
}));
vi.mock('$lib/server/blobStore', () => {
	const tick = async () => {
		if (h.mode === 'down') throw new Error('Store down');
		if (h.mode === 'hang') await new Promise(() => {});
		await Promise.resolve();
	};
	return {
		getBlobStore: () => ({
			set: async (key: string, value: string) => {
				await tick();
				h.data.set(key, value);
			},
			delete: async (key: string) => {
				await tick();
				h.data.delete(key);
			},
			list: async ({ prefix }: { prefix: string }) => {
				await tick();
				return {
					blobs: [...h.data.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key }))
				};
			}
		})
	};
});

/** New server instance: empty memory, same store */
async function instance() {
	vi.resetModules();
	return (await import('./rateLimit')).isRateLimited;
}
const count = (results: boolean[]) => results.filter((limited) => !limited).length;

beforeEach(() => {
	h.data.clear();
	h.mode = 'ok';
	vi.useFakeTimers({ now: new Date('2027-01-04T10:00:00Z') });
	vi.spyOn(Math, 'random').mockReturnValue(0.9);
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('isRateLimited', () => {
	it('zählt über mehrere Server-Instanzen', async () => {
		const results: boolean[] = [];
		for (let i = 0; i < 13; i++) {
			results.push(await (await instance())('checkout', '1.2.3.4'));
			vi.advanceTimersByTime(1000);
		}
		expect(results).toEqual([...Array(10).fill(false), true, true, true]);
	});

	it('gleichzeitige Anfragen auf vielen Instanzen: genau das Limit kommt durch', async () => {
		const instances = [];
		for (let i = 0; i < 40; i++) instances.push(await instance());
		expect(count(await Promise.all(instances.map((f) => f('checkout', '1.2.3.4'))))).toBe(10);
	});

	it('nach dem Zeitfenster wieder frei, abgelehnte Anfragen verlängern nicht', async () => {
		const limited = await instance();
		for (let i = 0; i < 5; i++) await limited('assistenz_antrag', '1.2.3.4');
		vi.advanceTimersByTime(59 * 60_000);
		expect(await (await instance())('assistenz_antrag', '1.2.3.4')).toBe(true);
		vi.advanceTimersByTime(60_000);
		expect(await (await instance())('assistenz_antrag', '1.2.3.4')).toBe(false);
		expect(h.data.size).toBe(1); // expired entries removed
	});

	it('getrennt nach Besucher und Funktion, IPv6 pro /64-Netz', async () => {
		const limited = await instance();
		for (let i = 0; i < 10; i++) await limited('checkout', `2001:db8:1:2::${i + 1}`);
		expect(await limited('checkout', '2001:db8:1:2:ffff::9')).toBe(true);
		expect(await limited('checkout', '2001:db8:1:3::1')).toBe(false);
		expect(await limited('chat', '2001:db8:1:2::1')).toBe(false);
	});

	it('IP steht nie im Speicher', async () => {
		await (
			await instance()
		)('chat', '1.2.3.4');
		expect([...h.data.keys()].join()).not.toContain('1.2.3.4');
	});

	it('räumt abgelaufene Einträge anderer Besucher auf', async () => {
		await (
			await instance()
		)('chat', '5.6.7.8');
		vi.advanceTimersByTime(11 * 60_000);
		vi.mocked(Math.random).mockReturnValue(0);
		await (
			await instance()
		)('chat', '1.2.3.4');
		expect(h.data.size).toBe(1);
	});

	it('Speicher nicht erreichbar: Anfragen möglich, Limit pro Instanz bleibt', async () => {
		h.mode = 'down';
		const limited = await instance();
		const results: boolean[] = [];
		for (let i = 0; i < 12; i++) results.push(await limited('checkout', '1.2.3.4'));
		expect(count(results)).toBe(10);
	});

	it('Speicher hängt: nach 4 Sekunden geht es weiter', async () => {
		h.mode = 'hang';
		const result = (await instance())('chat', '1.2.3.4');
		await vi.advanceTimersByTimeAsync(4000);
		expect(await result).toBe(false);
	});
});
