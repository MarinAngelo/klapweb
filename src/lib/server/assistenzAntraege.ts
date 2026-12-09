/**
 * Applications of new assistants (Formular variation «Personalien Assistenz» → /api/assistenz/antrag).
 * Stored in the store `assistenz` under `antrag-<timestamp>-<id>` until an admin approves them
 * (→ person in «Personen & Sätze», new or existing) or rejects them (deleted).
 * Sensitive (AHV number, bank) → stored encrypted (assistenzCrypto.ts), never in mails or logs.
 */
import { randomUUID } from 'node:crypto';
import { ANSTELLUNGEN, ANTRAG_REQUIRED, type AssistenzAntrag, type Person } from '$lib/assistenz';
import {
	addPerson,
	getAssistenzStore,
	loadConfig,
	parseDetails,
	updatePerson
} from '$lib/server/assistenz';
import { decryptDetails, encryptDetails } from '$lib/server/assistenzCrypto';

const PREFIX = 'antrag-';
const ID_RE = /^antrag-\d+-[0-9a-f]{8}$/;
export const isValidAntragId = (v: unknown): v is string => typeof v === 'string' && ID_RE.test(v);

/** Checks and stores an application. Returns an i18n error key or null */
export async function saveAntrag(form: Record<string, unknown>): Promise<string | null> {
	const details = parseDetails(form);
	if ('error' in details) return details.error;
	if (ANTRAG_REQUIRED.some((key) => !details[key])) return 'Bitte alle Pflichtfelder ausfüllen.';
	const anstellung = String(form.anstellung ?? '');
	if (!(ANSTELLUNGEN as readonly string[]).includes(anstellung)) {
		return 'Bitte alle Pflichtfelder ausfüllen.';
	}
	const antrag: AssistenzAntrag = {
		id: `${PREFIX}${Date.now()}-${randomUUID().slice(0, 8)}`,
		createdAt: new Date().toISOString(),
		details,
		anstellung
	};
	await getAssistenzStore().setJSON(antrag.id, { ...antrag, details: encryptDetails(details) });
	return null;
}

/** Open applications, oldest first */
export async function listAntraege(): Promise<AssistenzAntrag[]> {
	const store = getAssistenzStore();
	const { blobs } = await store.list({ prefix: PREFIX });
	const list = await Promise.all(
		blobs.map((b) => store.get(b.key, { type: 'json' }) as Promise<AssistenzAntrag | null>)
	);
	return list
		.filter((a): a is AssistenzAntrag => !!a)
		.map((a) => ({ ...a, details: decryptDetails(a.details) }))
		.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function countAntraege(): Promise<number> {
	const { blobs } = await getAssistenzStore().list({ prefix: PREFIX });
	return blobs.length;
}

export async function deleteAntrag(id: string) {
	await getAssistenzStore().delete(id);
}

/**
 * Approve: details from the admin form (corrections allowed) → new person (`personId` = 'neu',
 * with name, Anstellung, Aktiv ab) or details of an existing person (rest of the person kept).
 * Returns the person id or an i18n error key; the application is deleted only on success.
 */
export async function approveAntrag(
	id: string,
	form: Record<string, unknown>
): Promise<{ error: string } | { personId: string }> {
	const exists = await getAssistenzStore().get(id);
	if (!exists) return { error: 'Antrag nicht gefunden.' };

	let personId: string;
	if (form.personId === 'neu') {
		const result = await addPerson(form);
		if ('error' in result) return result;
		personId = result.id;
	} else {
		const person = (await loadConfig()).personen.find((p) => p.id === form.personId);
		if (!person) return { error: 'Person nicht gefunden.' };
		const keep: Pick<Person, 'name' | 'anstellung' | 'aktivAb' | 'aktivBis' | 'ferien'> = {
			name: person.name,
			anstellung: person.anstellung,
			aktivAb: person.aktivAb,
			aktivBis: person.aktivBis,
			ferien: person.ferien
		};
		const error = await updatePerson(person.id, { ...form, ...keep });
		if (error) return { error };
		personId = person.id;
	}
	await deleteAntrag(id);
	return { personId };
}
