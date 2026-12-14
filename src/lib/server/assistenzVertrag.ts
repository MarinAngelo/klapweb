/**
 * Employment contracts of assistants: PDF from the template (assistenzVertrag.ts), documents per
 * person (generated + signed upload), personal download link for the assistant, mail.
 *
 * Store `assistenz`:
 *   vertrag-<personId>          → { docs: VertragDoc[] }
 *   vertragdatei-<docId>        → file (encrypted, assistenzCrypto.encryptBytes)
 *   vertraglink-<sha256(token)> → { personId, docId, expiresAt } (download link, 30 days)
 *   unterschrift-arbeitgeber    → signature image of the employer (encrypted, PNG/JPEG)
 * Files contain AHV numbers and IBAN → never as mail attachment, never in logs.
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { env } from '$env/dynamic/private';
import { datumCh } from '$lib/assistenz';
import {
	DEFAULT_VERTRAG,
	fillVorlage,
	vertragTokens,
	type VertragAngaben
} from '$lib/assistenzVertrag';
import { getAssistenzStore, loadConfig } from '$lib/server/assistenz';
import { decryptBytes, encryptBytes } from '$lib/server/assistenzCrypto';
import { vertragMail } from '$lib/server/assistenzMails';
import { renderVertragPdf, type SignatureImage } from '$lib/server/assistenzVertragPdf';
import { getMailFrom, getTextStyle } from '$lib/server/mailFrom';

export type VertragDoc = {
	id: string;
	typ: 'erstellt' | 'unterschrieben';
	createdAt: string;
	fileName: string;
	contentType: string;
	/** Contract details used (typ «erstellt») */
	angaben?: VertragAngaben;
	/** Signature image of the employer inserted (typ «erstellt») */
	arbeitgeberSigniert?: boolean;
	/** Mail with download link sent */
	sentAt?: string;
	sentTo?: string;
};

const LINK_DAYS = 30;
const MAX_UPLOAD = 10 * 1024 * 1024;
const DOC_ID_RE = /^[0-9a-f]{12}$/;
export const isValidDocId = (v: unknown): v is string => typeof v === 'string' && DOC_ID_RE.test(v);

const docsKey = (personId: string) => `vertrag-${personId}`;
const fileKey = (docId: string) => `vertragdatei-${docId}`;
const linkKey = (token: string) =>
	`vertraglink-${createHash('sha256').update(`vertrag:${token}`).digest('hex')}`;

export async function listVertragDocs(personId: string): Promise<VertragDoc[]> {
	const stored = (await getAssistenzStore().get(docsKey(personId), { type: 'json' })) as {
		docs?: VertragDoc[];
	} | null;
	return stored?.docs ?? [];
}

async function saveDocs(personId: string, docs: VertragDoc[]) {
	await getAssistenzStore().setJSON(docsKey(personId), { docs });
}

async function storeFile(doc: VertragDoc, data: Uint8Array) {
	const encrypted = encryptBytes(data, `vertrag:${doc.id}`);
	// Copy into a plain ArrayBuffer (Blob does not accept a possibly shared buffer)
	await getAssistenzStore().set(fileKey(doc.id), new Blob([Uint8Array.from(encrypted)]));
}

export async function loadVertragFile(
	personId: string,
	docId: string
): Promise<{ doc: VertragDoc; data: Uint8Array } | null> {
	const doc = (await listVertragDocs(personId)).find((d) => d.id === docId);
	if (!doc) return null;
	const raw = await getAssistenzStore().get(fileKey(docId), { type: 'arrayBuffer' });
	if (!raw) return null;
	return { doc, data: decryptBytes(new Uint8Array(raw), `vertrag:${docId}`) };
}

export async function deleteVertragDoc(personId: string, docId: string) {
	const docs = await listVertragDocs(personId);
	await saveDocs(
		personId,
		docs.filter((d) => d.id !== docId)
	);
	await getAssistenzStore().delete(fileKey(docId));
}

// ── Signature of the employer ───────────────────────────────────────────

const SIGNATURE_KEY = 'unterschrift-arbeitgeber';
const SIGNATURE_CONTEXT = 'unterschrift:arbeitgeber';
const MAX_SIGNATURE = 2 * 1024 * 1024;

/** PNG or JPEG by its first bytes (the browser's type is not trusted) */
function imageType(data: Uint8Array): 'image/png' | 'image/jpeg' | null {
	if (data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47) {
		return 'image/png';
	}
	if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'image/jpeg';
	return null;
}

export async function loadSignatur(): Promise<SignatureImage | null> {
	const raw = await getAssistenzStore().get(SIGNATURE_KEY, { type: 'arrayBuffer' });
	if (!raw) return null;
	const data = decryptBytes(new Uint8Array(raw), SIGNATURE_CONTEXT);
	const contentType = imageType(data);
	return contentType ? { data, contentType } : null;
}

/** Signature image (PNG/JPEG, max. 2 MB) for all future contracts; i18n error key or null */
export async function saveSignatur(file: File): Promise<string | null> {
	if (!file || !file.size) return 'Bitte eine Datei wählen.';
	if (file.size > MAX_SIGNATURE) return 'Das Bild ist zu gross (max. 2 MB).';
	const data = new Uint8Array(await file.arrayBuffer());
	if (!imageType(data)) return 'Nur PNG oder JPG möglich.';
	const encrypted = encryptBytes(data, SIGNATURE_CONTEXT);
	await getAssistenzStore().set(SIGNATURE_KEY, new Blob([Uint8Array.from(encrypted)]));
	return null;
}

export async function deleteSignatur() {
	await getAssistenzStore().delete(SIGNATURE_KEY);
}

/** Contract details missing for a contract (i18n error key) or null */
export function angabenError(angaben: Partial<VertragAngaben>): string | null {
	if (!angaben.beginn || !/^\d{4}-\d{2}-\d{2}$/.test(angaben.beginn)) {
		return 'Bitte den Beginn des Arbeitsverhältnisses eingeben.';
	}
	return null;
}

export function parseAngaben(form: Record<string, unknown>): VertragAngaben {
	const t = (v: unknown) =>
		String(v ?? '')
			.trim()
			.slice(0, 120);
	return {
		beginn: t(form.beginn),
		probezeit: t(form.probezeit),
		arbeitszeitTag: t(form.arbeitszeitTag),
		naechte: t(form.naechte)
	};
}

/** Creates the contract PDF from the template and stores it as document of the person */
export async function createVertrag(
	personId: string,
	angaben: VertragAngaben
): Promise<{ doc: VertragDoc } | { error: string }> {
	const error = angabenError(angaben);
	if (error) return { error };
	const config = await loadConfig();
	const person = config.personen.find((p) => p.id === personId);
	if (!person) return { error: 'Person nicht gefunden.' };
	const text = fillVorlage(
		config.vertragVorlage || DEFAULT_VERTRAG,
		vertragTokens(person, config.arbeitgeber ?? {}, angaben, config)
	);
	const signatur = await loadSignatur();
	const pdf = await renderVertragPdf(text, { arbeitgeberSignatur: signatur });
	const name = [person.vorname, person.nachname].filter(Boolean).join('_') || person.name;
	const doc: VertragDoc = {
		id: randomUUID().replace(/-/g, '').slice(0, 12),
		typ: 'erstellt',
		createdAt: new Date().toISOString(),
		fileName: `Arbeitsvertrag_${name.replace(/[^\p{L}\p{N}_-]+/gu, '_')}.pdf`,
		contentType: 'application/pdf',
		angaben,
		arbeitgeberSigniert: !!signatur
	};
	await storeFile(doc, pdf);
	await saveDocs(personId, [...(await listVertragDocs(personId)), doc]);
	return { doc };
}

/** Signed contract (PDF or image) uploaded in the admin */
export async function uploadSigned(personId: string, file: File): Promise<string | null> {
	if (!file || !file.size) return 'Bitte eine Datei wählen.';
	if (file.size > MAX_UPLOAD) return 'Die Datei ist zu gross (max. 10 MB).';
	if (!/^(application\/pdf|image\/(jpeg|png|webp|heic))$/.test(file.type)) {
		return 'Nur PDF oder Bild (JPG, PNG) möglich.';
	}
	const doc: VertragDoc = {
		id: randomUUID().replace(/-/g, '').slice(0, 12),
		typ: 'unterschrieben',
		createdAt: new Date().toISOString(),
		fileName: file.name.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 100) || 'Vertrag',
		contentType: file.type
	};
	await storeFile(doc, new Uint8Array(await file.arrayBuffer()));
	await saveDocs(personId, [...(await listVertragDocs(personId)), doc]);
	return null;
}

/**
 * Sends the download link of a generated contract to the person's e-mail address.
 * Returns an i18n error key or null.
 */
export async function sendVertrag(
	personId: string,
	docId: string,
	origin: string,
	fetchFn?: typeof fetch
): Promise<string | null> {
	const config = await loadConfig();
	const person = config.personen.find((p) => p.id === personId);
	if (!person) return 'Person nicht gefunden.';
	if (!person.email) return 'Die Person hat keine E-Mail-Adresse.';
	const docs = await listVertragDocs(personId);
	const doc = docs.find((d) => d.id === docId && d.typ === 'erstellt');
	if (!doc) return 'Vertrag nicht gefunden.';

	const resendKey = env.RESEND_API_KEY;
	const [from, style] = await Promise.all([getMailFrom(fetchFn), getTextStyle(fetchFn)]);
	if (!resendKey || !from) return 'E-Mail-Versand ist nicht eingerichtet.';

	const token = randomBytes(32).toString('base64url');
	const expiresAt = new Date(Date.now() + LINK_DAYS * 24 * 60 * 60_000);
	await getAssistenzStore().setJSON(linkKey(token), {
		personId,
		docId,
		expiresAt: expiresAt.toISOString()
	});

	const mail = vertragMail({
		name: [person.vorname, person.nachname].filter(Boolean).join(' ') || person.name,
		link: `${origin}/assistenz/vertrag/${token}`,
		gueltigBis: datumCh(expiresAt.toISOString().slice(0, 10)),
		arbeitgeber: config.arbeitgeber?.name,
		signiert: !!doc.arbeitgeberSigniert,
		style
	});
	const { Resend } = await import('resend');
	const { error } = await new Resend(resendKey).emails.send({ from, to: person.email, ...mail });
	if (error) {
		console.error('[assistenz] Vertrags-Mail fehlgeschlagen:', error);
		return 'Die E-Mail konnte nicht gesendet werden.';
	}
	await saveDocs(
		personId,
		docs.map((d) =>
			d.id === docId ? { ...d, sentAt: new Date().toISOString(), sentTo: person.email } : d
		)
	);
	return null;
}

/** File behind a download link, null = unknown or expired */
export async function vertragByToken(
	token: string
): Promise<{ doc: VertragDoc; data: Uint8Array } | null> {
	if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
	const link = (await getAssistenzStore().get(linkKey(token), { type: 'json' })) as {
		personId: string;
		docId: string;
		expiresAt: string;
	} | null;
	if (!link || Date.parse(link.expiresAt) < Date.now()) return null;
	return loadVertragFile(link.personId, link.docId);
}
