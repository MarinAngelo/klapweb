/**
 * Images from strangers (uploads, other websites) served under our own address.
 * The type is read from the file itself, never from the file name or the declared type:
 * an SVG or HTML file would run scripts with the rights of this website.
 */
export type SafeImageType = 'image/jpeg' | 'image/png' | 'image/webp';

/** For `accept` in file inputs and the Accept header */
export const SAFE_IMAGE_TYPES: SafeImageType[] = ['image/jpeg', 'image/png', 'image/webp'];

const startsWith = (data: Uint8Array, bytes: number[], offset = 0) =>
	bytes.every((byte, i) => data[offset + i] === byte);

/** JPEG, PNG or WebP by signature, everything else (SVG, GIF, HEIC, HTML …) → null */
export function safeImageType(data: Uint8Array): SafeImageType | null {
	if (startsWith(data, [0xff, 0xd8, 0xff])) return 'image/jpeg';
	if (startsWith(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
	// «RIFF» + size + «WEBP»
	if (startsWith(data, [0x52, 0x49, 0x46, 0x46]) && startsWith(data, [0x57, 0x45, 0x42, 0x50], 8)) {
		return 'image/webp';
	}
	return null;
}

/** Response for an image, or null if the data is not one of the allowed types */
export function safeImageResponse(data: Uint8Array, cacheControl: string): Response | null {
	const type = safeImageType(data);
	if (!type) return null;
	return new Response(data as BodyInit, {
		headers: {
			'Content-Type': type,
			'Cache-Control': cacheControl,
			// Second line of defence: never interpreted as a page, not embeddable by other websites
			'X-Content-Type-Options': 'nosniff',
			'Content-Security-Policy': "default-src 'none'; sandbox",
			'Cross-Origin-Resource-Policy': 'same-origin'
		}
	});
}

/** Reads a response up to `maxBytes`; larger → null (the declared length may be missing or wrong) */
export async function readLimited(res: Response, maxBytes: number): Promise<Uint8Array | null> {
	if (Number(res.headers.get('Content-Length')) > maxBytes) {
		await res.body?.cancel();
		return null;
	}
	const reader = res.body?.getReader();
	if (!reader) return new Uint8Array();
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > maxBytes) {
			await reader.cancel();
			return null;
		}
		chunks.push(value);
	}
	const data = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		data.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return data;
}
