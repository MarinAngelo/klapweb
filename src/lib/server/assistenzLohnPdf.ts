/**
 * PDF of a monthly payslip (Lohnabrechnung) of an assistant, layout like the employer's previous
 * payslips: sender top left, title + recipient right, table Text | Einheit | Ansatz | Betrag.
 * Only pdf-lib — testable on its own. Contains AHV number and IBAN → never as attachment.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { LohnPosition } from '$lib/assistenzLohn';

const MM = 72 / 25.4;
const PAGE_W = 210 * MM;
const PAGE_H = 297 * MM;
const LEFT = 16 * MM;
const RIGHT = 194 * MM;
const RIGHT_BLOCK = 120 * MM;
/** Right edges of the columns «Einheit» and «Ansatz», left edge of «Zusatztext» */
const COL_ZUSATZ = 80 * MM;
const COL_EINHEIT = 139 * MM;
const COL_ANSATZ = 164 * MM;
const SIZE = 10;
const ROW = 13;

export type LohnPdfDaten = {
	/** Address lines of the employer ('' = empty line) */
	absender: string[];
	/** Address lines of the assistant ('' = empty line) */
	empfaenger: string[];
	/** e.g. «November 2026» */
	monat: string;
	/** Swiss date, e.g. 01.12.26 */
	abrechnungsdatum: string;
	ahvNr?: string;
	positionen: LohnPosition[];
	netto: string;
	iban?: string;
};

/** Standard fonts know only WinAnsi */
const winAnsi = (text: string) =>
	text.replace(/[‘’]/g, "'").replace(/[^\x20-\x7E\xA0-\xFF„“”–—…€•]/g, '?');

export async function renderLohnPdf(d: LohnPdfDaten): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	doc.setTitle(`Lohnabrechnung ${d.monat}`);
	const font = await doc.embedFont(StandardFonts.Helvetica);
	const bold = await doc.embedFont(StandardFonts.HelveticaBold);
	const black = rgb(0, 0, 0);
	const page: PDFPage = doc.addPage([PAGE_W, PAGE_H]);

	const text = (s: string, x: number, y: number, f: PDFFont = font) =>
		page.drawText(winAnsi(s), { x, y, size: SIZE, font: f, color: black });
	const right = (s: string, x: number, y: number, f: PDFFont = font) =>
		text(s, x - f.widthOfTextAtSize(winAnsi(s), SIZE), y, f);
	const line = (y: number, thickness: number) =>
		page.drawLine({ start: { x: LEFT, y }, end: { x: RIGHT, y }, thickness, color: black });

	// Sender top left, title top right
	let y = PAGE_H - 27 * MM;
	d.absender.forEach((l, i) => l && text(l, LEFT, y - i * ROW));
	text('Lohnabrechnung', RIGHT_BLOCK, y, bold);
	text(d.monat, RIGHT_BLOCK, y - ROW, bold);

	// Recipient (window position right)
	y = PAGE_H - 50 * MM;
	d.empfaenger.forEach((l, i) => l && text(l, RIGHT_BLOCK, y - i * ROW));

	y = PAGE_H - 100 * MM;
	text('Abrechnungsdatum', LEFT, y);
	text(d.abrechnungsdatum, LEFT + 40 * MM, y);
	if (d.ahvNr) {
		y -= ROW;
		text('AHV-Nr.', LEFT, y);
		text(d.ahvNr, LEFT + 40 * MM, y);
	}

	// Table header
	y -= 2.2 * ROW;
	text('Text', LEFT, y, bold);
	text('Zusatztext', COL_ZUSATZ, y, bold);
	right('Einheit', COL_EINHEIT, y, bold);
	right('Ansatz', COL_ANSATZ, y, bold);
	right('Betrag', RIGHT, y, bold);
	line(y - 3, 1.2);
	y -= 0.6 * ROW;

	for (const p of d.positionen) {
		y -= p.abstand ? 2 * ROW : ROW;
		const f = p.bold ? bold : font;
		text(p.text, LEFT, y, f);
		if (p.zusatz) text(p.zusatz, COL_ZUSATZ, y, f);
		if (p.einheit) right(p.einheit, COL_EINHEIT, y, f);
		if (p.ansatz) right(p.ansatz, COL_ANSATZ, y, f);
		if (p.betrag) right(p.betrag, RIGHT, y, f);
	}

	// Net wage between two lines
	y -= 1.6 * ROW;
	line(y + ROW - 2, 0.6);
	text('Nettolohn', LEFT, y, bold);
	const nettoX = RIGHT - bold.widthOfTextAtSize(winAnsi(d.netto), SIZE);
	right('CHF', nettoX - 4 * MM, y, bold);
	right(d.netto, RIGHT, y, bold);
	line(y - 4, 1.2);

	if (d.iban) {
		y -= 2 * ROW;
		text('Der Betrag wird wie folgt überwiesen:', LEFT, y);
		text(d.iban, LEFT + 70 * MM, y);
	}

	y -= 5 * ROW;
	text('Bitte Lohnabrechnung sofort überprüfen und Unstimmigkeiten melden. Danke.', LEFT, y);
	return doc.save();
}
