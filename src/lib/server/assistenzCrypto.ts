/**
 * Additional encryption of sensitive Assistenz fields (AHV number, IBAN) in Netlify Blobs —
 * on top of Netlify's storage encryption: whoever reads the store (Netlify account, token, backup)
 * sees only ciphertext. Decrypted only on the server, for the admin pages.
 *
 * AES-256-GCM, key `ASSISTENZ_ENCRYPTION_KEY` (32 bytes, base64: `openssl rand -base64 32`), the
 * same in `.env` and Netlify. Stored value: `enc:v1:<iv>:<tag>:<ciphertext>` (base64), the field
 * name is bound as additional data (a value cannot be moved to another field).
 *
 * No key → values are stored in plain text (admin pages show a warning). Key lost or changed →
 * encrypted values can no longer be read: keep the key safe (password manager).
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '$env/dynamic/private';

const PREFIX = 'enc:v1:';

/** Fields encrypted wherever person details are stored (persons, applications) */
export const ENCRYPTED_FIELDS = ['ahvNr', 'bank'] as const;

function key(): Buffer | null {
	const raw = env.ASSISTENZ_ENCRYPTION_KEY?.trim();
	if (!raw) return null;
	const buf = Buffer.from(raw, 'base64');
	if (buf.length !== 32) {
		throw new Error(
			'ASSISTENZ_ENCRYPTION_KEY muss 32 Bytes (base64) lang sein: openssl rand -base64 32'
		);
	}
	return buf;
}

/** Encryption set up (key present)? */
export const encryptionActive = () => !!env.ASSISTENZ_ENCRYPTION_KEY?.trim();

export const isEncrypted = (value: unknown) =>
	typeof value === 'string' && value.startsWith(PREFIX);

/** Encrypts a value (no key → unchanged; already encrypted → unchanged) */
export function encryptValue(value: string, field: string): string {
	const k = key();
	if (!k || !value || isEncrypted(value)) return value;
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', k, iv);
	cipher.setAAD(Buffer.from(field));
	const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
	const tag = cipher.getAuthTag();
	return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${data.toString('base64')}`;
}

/** Decrypts a value (plain text → unchanged). Throws when the key is missing or wrong */
export function decryptValue(value: string, field: string): string {
	if (!isEncrypted(value)) return value;
	const k = key();
	if (!k) {
		throw new Error(
			'ASSISTENZ_ENCRYPTION_KEY fehlt — verschlüsselte Assistenz-Daten können nicht gelesen werden.'
		);
	}
	const [iv, tag, data] = value.slice(PREFIX.length).split(':');
	try {
		const decipher = createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64'));
		decipher.setAAD(Buffer.from(field));
		decipher.setAuthTag(Buffer.from(tag, 'base64'));
		return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString(
			'utf8'
		);
	} catch {
		throw new Error(
			'ASSISTENZ_ENCRYPTION_KEY ist falsch — verschlüsselte Assistenz-Daten können nicht gelesen werden.'
		);
	}
}

type WithDetails = Partial<Record<(typeof ENCRYPTED_FIELDS)[number], string>>;

/** Copy with the sensitive fields encrypted */
export function encryptDetails<T extends WithDetails>(obj: T): T {
	const copy = { ...obj };
	for (const f of ENCRYPTED_FIELDS) if (copy[f]) copy[f] = encryptValue(copy[f] as string, f);
	return copy;
}

/** Copy with the sensitive fields decrypted */
export function decryptDetails<T extends WithDetails>(obj: T): T {
	const copy = { ...obj };
	for (const f of ENCRYPTED_FIELDS) if (copy[f]) copy[f] = decryptValue(copy[f] as string, f);
	return copy;
}

/** Any sensitive field still in plain text although a key is set (→ re-save once) */
export const needsEncryption = (obj: WithDetails) =>
	encryptionActive() && ENCRYPTED_FIELDS.some((f) => obj[f] && !isEncrypted(obj[f]));

const FILE_MAGIC = Buffer.from('KLAPENC1');

/**
 * Encrypts a file (contract PDF, signed scan): MAGIC + iv + tag + ciphertext.
 * No key → unchanged (plain bytes).
 */
export function encryptBytes(data: Uint8Array, context: string): Uint8Array {
	const k = key();
	if (!k) return data;
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', k, iv);
	cipher.setAAD(Buffer.from(context));
	const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
	return Buffer.concat([FILE_MAGIC, iv, cipher.getAuthTag(), encrypted]);
}

/** Decrypts a file from encryptBytes (plain bytes → unchanged). Throws on missing/wrong key */
export function decryptBytes(data: Uint8Array, context: string): Uint8Array {
	const buf = Buffer.from(data);
	if (!buf.subarray(0, FILE_MAGIC.length).equals(FILE_MAGIC)) return data;
	const k = key();
	if (!k)
		throw new Error(
			'ASSISTENZ_ENCRYPTION_KEY fehlt — verschlüsselte Datei kann nicht gelesen werden.'
		);
	const at = FILE_MAGIC.length;
	try {
		const decipher = createDecipheriv('aes-256-gcm', k, buf.subarray(at, at + 12));
		decipher.setAAD(Buffer.from(context));
		decipher.setAuthTag(buf.subarray(at + 12, at + 28));
		return Buffer.concat([decipher.update(buf.subarray(at + 28)), decipher.final()]);
	} catch {
		throw new Error(
			'ASSISTENZ_ENCRYPTION_KEY ist falsch — verschlüsselte Datei kann nicht gelesen werden.'
		);
	}
}
