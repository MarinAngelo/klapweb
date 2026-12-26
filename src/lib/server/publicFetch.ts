/**
 * Loads an address chosen by strangers (link preview, favicon) without giving them access to
 * internal addresses of the server (SSRF).
 *
 * The IP address is checked, not the name: in the DNS lookup of the connection itself, so a name
 * pointing to an internal address (also one that changes between check and connection) is refused.
 * Every redirect goes through the same check. fetch() cannot do this → node:http(s).
 */
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import type { Readable } from 'node:stream';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';

const MAX_REDIRECTS = 5;

const internal = new BlockList();
for (const [net, prefix] of [
	['0.0.0.0', 8],
	['10.0.0.0', 8],
	['100.64.0.0', 10], // shared address space (carrier, cloud)
	['127.0.0.0', 8],
	['169.254.0.0', 16], // link-local, cloud metadata
	['172.16.0.0', 12],
	['192.0.0.0', 24],
	['192.0.2.0', 24],
	['192.168.0.0', 16],
	['198.18.0.0', 15],
	['198.51.100.0', 24],
	['203.0.113.0', 24],
	['224.0.0.0', 4], // multicast
	['240.0.0.0', 4]
] as const) {
	internal.addSubnet(net, prefix, 'ipv4');
}
// IPv6 ranges inside 2000::/3 that are internal or can wrap an IPv4 address
internal.addSubnet('2001::', 23, 'ipv6'); // Teredo and other special purposes
internal.addSubnet('2001:db8::', 32, 'ipv6');
internal.addSubnet('2002::', 16, 'ipv6'); // 6to4
const globalIpv6 = new BlockList();
globalIpv6.addSubnet('2000::', 3, 'ipv6');

/** Address in the public internet? Everything unknown counts as internal. */
export function isPublicAddress(address: string): boolean {
	const version = isIP(address);
	if (version === 4) return !internal.check(address, 'ipv4');
	// IPv6: only global unicast; ::1, fc00::/7, fe80::/10, ::ffff:… and 64:ff9b::/96 are outside
	return version === 6 && globalIpv6.check(address, 'ipv6') && !internal.check(address, 'ipv6');
}

/** The target is not in the public internet (or not http/https on the standard port) */
export class BlockedTargetError extends Error {}

type Policy = { address: (address: string) => boolean; port: (port: string) => boolean };
const PUBLIC_ONLY: Policy = { address: isPublicAddress, port: (port) => port === '' };

export type PublicResponse = {
	ok: boolean;
	status: number;
	/** Address after redirects */
	url: string;
	contentType: string;
	/** Empty if not ok or too large */
	data: Uint8Array;
	/** More than `maxBytes` (with `truncate`: data holds the first part) */
	tooLarge: boolean;
};

type Options = {
	headers?: Record<string, string>;
	/** For everything together, incl. redirects and body */
	timeoutMs: number;
	/** After decompression */
	maxBytes: number;
	/** Too large → keep the first `maxBytes` (page head) instead of nothing */
	truncate?: boolean;
	/** Tests only (local server) */
	policy?: Policy;
};

const checkedLookup =
	(policy: Policy): LookupFunction =>
	(hostname, options, callback) => {
		dnsLookup(hostname, { ...options, all: true }, (error, addresses: LookupAddress[]) => {
			if (!error && !(addresses.length && addresses.every((a) => policy.address(a.address)))) {
				error = new BlockedTargetError(`Internal address: ${hostname}`);
			}
			if (error) return callback(error, []);
			if (options.all) return callback(null, addresses);
			callback(null, addresses[0].address, addresses[0].family);
		});
	};

function checkUrl(url: URL, policy: Policy): void {
	const host = url.hostname.replace(/^\[|\]$/g, '');
	if (
		!['http:', 'https:'].includes(url.protocol) ||
		!policy.port(url.port) ||
		url.username ||
		url.password ||
		// IP address instead of a name: there is no DNS lookup that could check it
		(isIP(host) && !policy.address(host))
	) {
		throw new BlockedTargetError(`Target not allowed: ${url.origin}`);
	}
}

function open(
	url: URL,
	headers: Record<string, string>,
	policy: Policy,
	signal: AbortSignal
): Promise<http.IncomingMessage> {
	return new Promise((resolve, reject) => {
		(url.protocol === 'https:' ? https : http)
			.get(
				url,
				{
					headers: { 'Accept-Encoding': 'gzip, deflate, br', ...headers },
					lookup: checkedLookup(policy),
					// No shared connections: each one is opened with its own check
					agent: false,
					signal
				},
				resolve
			)
			.on('error', reject);
	});
}

function decoded(res: http.IncomingMessage): Readable {
	const encoding = res.headers['content-encoding']?.trim().toLowerCase();
	const decoder =
		encoding === 'gzip' || encoding === 'x-gzip'
			? createGunzip()
			: encoding === 'br'
				? createBrotliDecompress()
				: encoding === 'deflate'
					? createInflate()
					: null;
	if (!decoder) return res;
	res.on('error', (error) => decoder.destroy(error));
	return res.pipe(decoder);
}

/** GET; throws on blocked targets (BlockedTargetError), network errors and timeout */
export async function publicFetch(target: string, options: Options): Promise<PublicResponse> {
	const { headers = {}, timeoutMs, maxBytes, truncate = false, policy = PUBLIC_ONLY } = options;
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(new Error('Timeout')), timeoutMs);
	try {
		let url = new URL(target);
		for (let redirects = 0; ; redirects++) {
			checkUrl(url, policy);
			const res = await open(url, headers, policy, controller.signal);
			try {
				const status = res.statusCode ?? 0;
				if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
					if (redirects >= MAX_REDIRECTS) throw new Error('Too many redirects');
					url = new URL(res.headers.location, url);
					continue;
				}
				const ok = status >= 200 && status < 300;
				const chunks: Buffer[] = [];
				let size = 0;
				let tooLarge = false;
				if (ok) {
					for await (const chunk of decoded(res)) {
						chunks.push(chunk);
						size += chunk.length;
						if (size > maxBytes) {
							tooLarge = true;
							break;
						}
					}
				}
				const data =
					tooLarge && !truncate
						? new Uint8Array()
						: new Uint8Array(Buffer.concat(chunks).subarray(0, maxBytes));
				const contentType = (res.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
				return { ok, status, url: url.href, contentType, data, tooLarge };
			} finally {
				res.on('error', () => {});
				res.destroy();
			}
		}
	} finally {
		clearTimeout(timer);
	}
}
