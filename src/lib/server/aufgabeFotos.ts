/**
 * Foto-Storage für Aufgaben (Vorher/Nachher) via Netlify Blobs.
 * Key-Format: {annahmeId}/vorher|nachher — Bildtyp beim Ausliefern aus dem Inhalt (safeImage.ts).
 */
import { getBlobStore } from '$lib/server/blobStore';

export type FotoArt = 'vorher' | 'nachher';

function getFotoStore() {
	return getBlobStore('aufgaben_fotos');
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
