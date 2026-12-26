/**
 * Foto-Storage für Aufgaben (Vorher/Nachher) via Netlify Blobs.
 * Key-Format: {annahmeId}/vorher|nachher — Bildtyp beim Ausliefern aus dem Inhalt (safeImage.ts).
 */
import { getBlobStore } from '$lib/server/blobStore';
import { env } from '$env/dynamic/private';

export type FotoArt = 'vorher' | 'nachher';

function getFotoStore() {
	const siteID = env.NETLIFY_SITE_ID;
	const token = env.NETLIFY_TOKEN;
	if (!siteID || !token) throw new Error('Netlify Blobs: NETLIFY_SITE_ID oder NETLIFY_TOKEN fehlt');
	return getBlobStore({ name: 'aufgaben_fotos', siteID, token });
}

export async function saveAufgabeFoto(
	annahmeId: string,
	art: FotoArt,
	file: File
): Promise<string> {
	const store = getFotoStore();
	const buf = await file.arrayBuffer();
	await store.set(`${annahmeId}/${art}`, buf);
	// ?v= als Cache-Buster, sonst zeigt der Browser nach Ersetzen das alte Bild
	return `/api/aufgabe-foto?id=${encodeURIComponent(annahmeId)}&art=${art}&v=${Date.now()}`;
}

export async function getAufgabeFoto(annahmeId: string, art: FotoArt): Promise<ArrayBuffer | null> {
	return getFotoStore().get(`${annahmeId}/${art}`, { type: 'arrayBuffer' });
}
