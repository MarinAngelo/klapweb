/**
 * Is a domain name still registrable? (checkout «Gewünschter Domainname»)
 *
 * RDAP of the registry (no provider, no key): 200 = registered, 404 = free.
 * Servers: IANA bootstrap (data.iana.org/rdap/dns.json) + .ch/.li (SWITCH, not in the bootstrap).
 * Endings without RDAP: whois of the registry where the answer is clear (.de: DENIC «Status:
 * free / connect»), otherwise DNS — nameservers = registered, otherwise «unbekannt».
 * Only the domain name leaves the server, no customer data.
 */
import { resolveNs } from 'node:dns/promises';
import { connect } from 'node:net';
import { domainToASCII } from 'node:url';

export type DomainStatus = 'frei' | 'vergeben' | 'unbekannt';

const EXTRA_RDAP: Record<string, string> = {
	ch: 'https://rdap.nic.ch/',
	li: 'https://rdap.nic.ch/'
};
const TIMEOUT_MS = 5000;
const RESULT_TTL_MS = 10 * 60_000;
const BOOTSTRAP_TTL_MS = 24 * 60 * 60_000;

let bootstrap: { at: number; servers: Map<string, string> } | null = null;
const results = new Map<string, { at: number; status: DomainStatus }>();

async function rdapServer(tld: string, fetch: typeof globalThis.fetch): Promise<string | null> {
	if (EXTRA_RDAP[tld]) return EXTRA_RDAP[tld];
	if (!bootstrap || Date.now() - bootstrap.at > BOOTSTRAP_TTL_MS) {
		try {
			const resp = await fetch('https://data.iana.org/rdap/dns.json', {
				signal: AbortSignal.timeout(TIMEOUT_MS)
			});
			const json = (await resp.json()) as { services: Array<[string[], string[]]> };
			const servers = new Map<string, string>();
			for (const [tlds, urls] of json.services)
				for (const t of tlds) if (urls[0]) servers.set(t, urls[0]);
			bootstrap = { at: Date.now(), servers };
		} catch {
			return null;
		}
	}
	return bootstrap.servers.get(tld) ?? null;
}

/** Whois servers with an unambiguous answer (port 43) */
const WHOIS: Record<string, { host: string; free: RegExp; taken: RegExp }> = {
	de: { host: 'whois.denic.de', free: /^Status:\s*free/im, taken: /^Status:\s*connect/im }
};

function byWhois(domain: string, tld: string): Promise<DomainStatus | null> {
	const server = WHOIS[tld];
	if (!server) return Promise.resolve(null);
	return new Promise((resolve) => {
		let answer = '';
		const socket = connect(43, server.host, () => socket.write(`${domain}\r\n`));
		socket.setTimeout(TIMEOUT_MS, () => {
			socket.destroy();
			resolve(null);
		});
		socket.on('data', (chunk) => (answer += chunk.toString()));
		socket.on('error', () => resolve(null));
		socket.on('end', () =>
			resolve(server.free.test(answer) ? 'frei' : server.taken.test(answer) ? 'vergeben' : null)
		);
	});
}

async function byDns(domain: string): Promise<DomainStatus> {
	try {
		const ns = await resolveNs(domain);
		return ns.length ? 'vergeben' : 'unbekannt';
	} catch {
		// NXDOMAIN does not prove the name is free (reserved, without nameservers …)
		return 'unbekannt';
	}
}

/** Status of a cleaned domain name («beispiel.ch», see normalizeDomain) */
export async function domainStatus(
	domain: string,
	fetch: typeof globalThis.fetch = globalThis.fetch
): Promise<DomainStatus> {
	const ascii = domainToASCII(domain); // umlauts → punycode (xn--…)
	if (!ascii) return 'unbekannt';
	const cached = results.get(ascii);
	if (cached && Date.now() - cached.at < RESULT_TTL_MS) return cached.status;

	const tld = ascii.split('.').pop() ?? '';
	const server = await rdapServer(tld, fetch);
	let status: DomainStatus = 'unbekannt';
	if (server) {
		try {
			const resp = await fetch(`${server.replace(/\/?$/, '/')}domain/${ascii}`, {
				headers: { accept: 'application/rdap+json' },
				signal: AbortSignal.timeout(TIMEOUT_MS)
			});
			status = resp.status === 200 ? 'vergeben' : resp.status === 404 ? 'frei' : await byDns(ascii);
		} catch {
			status = await byDns(ascii);
		}
	} else {
		status = (await byWhois(ascii, tld)) ?? (await byDns(ascii));
	}
	results.set(ascii, { at: Date.now(), status });
	return status;
}
