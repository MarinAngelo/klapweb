/**
 * PDF of an employment contract from the filled template (markup: src/lib/assistenzVertrag.ts).
 * No server imports — testable on its own.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';

const MM = 72 / 25.4;
const PAGE_W = 210 * MM;
const PAGE_H = 297 * MM;
const MARGIN_X = 25 * MM;
const MARGIN_TOP = 25 * MM;
const MARGIN_BOTTOM = 22 * MM;
const WIDTH = PAGE_W - 2 * MARGIN_X;

/** Standard fonts know only WinAnsi: keep „“–… (in WinAnsi), replace the rest */
const winAnsi = (text: string) =>
	text
		.replace(/[‘’]/g, "'")
		.replace(/[☒☑✓✔]/g, 'x')
		.replace(/[^\x20-\x7E\xA0-\xFF„“”–—…€•]/g, '?');

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
	const lines: string[] = [];
	let line = '';
	for (const word of text.split(/\s+/)) {
		const candidate = line ? `${line} ${word}` : word;
		if (line && font.widthOfTextAtSize(candidate, size) > maxWidth) {
			lines.push(line);
			line = word;
		} else line = candidate;
	}
	lines.push(line);
	return lines;
}

/** Signature image of the employer (PNG or JPEG), placed above its signature line */
export type SignatureImage = { data: Uint8Array; contentType: string };

/** Renders the filled template (markup see assistenzVertrag.ts) as A4 PDF */
export async function renderVertragPdf(
	text: string,
	options: { arbeitgeberSignatur?: SignatureImage | null } = {}
): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	doc.setTitle('Arbeitsvertrag');
	const font = await doc.embedFont(StandardFonts.Helvetica);
	const bold = await doc.embedFont(StandardFonts.HelveticaBold);
	const sig = options.arbeitgeberSignatur;
	const signature = sig
		? sig.contentType === 'image/png'
			? await doc.embedPng(sig.data)
			: await doc.embedJpg(sig.data)
		: null;
	const black = rgb(0, 0, 0);
	let page: PDFPage = doc.addPage([PAGE_W, PAGE_H]);
	let y = PAGE_H - MARGIN_TOP;

	const ensure = (height: number) => {
		if (y - height < MARGIN_BOTTOM) {
			page = doc.addPage([PAGE_W, PAGE_H]);
			y = PAGE_H - MARGIN_TOP;
		}
	};
	const draw = (s: string, x: number, size: number, f: PDFFont) =>
		page.drawText(winAnsi(s), { x, y, size, font: f, color: black });
	const centered = (s: string, size: number, f: PDFFont) => {
		for (const l of wrap(winAnsi(s), f, size, WIDTH)) {
			ensure(size * 1.45);
			y -= size * 1.45;
			draw(l, MARGIN_X + (WIDTH - f.widthOfTextAtSize(l, size)) / 2, size, f);
		}
	};
	const paragraph = (s: string, size: number, f: PDFFont, indent = 0) => {
		for (const l of wrap(winAnsi(s), f, size, WIDTH - indent)) {
			ensure(size * 1.5);
			y -= size * 1.5;
			draw(l, MARGIN_X + indent, size, f);
		}
	};

	let tableRow = 0;
	for (const raw of text.split('\n')) {
		const line = raw.trimEnd();
		if (!line.startsWith('|')) tableRow = 0;
		if (!line.trim()) {
			y -= 8;
		} else if (line.startsWith('# ')) {
			y -= 6;
			centered(line.slice(2), 16, bold);
			y -= 6;
		} else if (line.startsWith('^^ ')) {
			centered(line.slice(3), 10.5, bold);
		} else if (line.startsWith('^ ')) {
			centered(line.slice(2), 10.5, font);
		} else if (line.startsWith('## ')) {
			ensure(40);
			y -= 6;
			paragraph(line.slice(3), 11, bold);
		} else if (/^\[[ xX]\] /.test(line)) {
			ensure(16);
			y -= 15;
			page.drawRectangle({
				x: MARGIN_X,
				y: y - 1,
				width: 8,
				height: 8,
				borderColor: black,
				borderWidth: 0.7
			});
			if (/^\[[xX]\]/.test(line)) {
				page.drawLine({
					start: { x: MARGIN_X, y: y - 1 },
					end: { x: MARGIN_X + 8, y: y + 7 },
					thickness: 0.7
				});
				page.drawLine({
					start: { x: MARGIN_X, y: y + 7 },
					end: { x: MARGIN_X + 8, y: y - 1 },
					thickness: 0.7
				});
			}
			draw(line.slice(4), MARGIN_X + 14, 10.5, font);
		} else if (line.startsWith('|')) {
			const cells = line
				.replace(/^\||\|$/g, '')
				.split('|')
				.map((c) => c.trim());
			const first = WIDTH * 0.28;
			const rest = (WIDTH - first) / Math.max(cells.length - 1, 1);
			ensure(16);
			y -= 15;
			const f = tableRow === 0 ? bold : font;
			cells.forEach((cell, i) => {
				const x = i === 0 ? MARGIN_X : MARGIN_X + first + (i - 1) * rest;
				const max = (i === 0 ? first : rest) - 4;
				// Shrink long cells instead of cutting them off
				let size = 9.5;
				while (size > 7 && f.widthOfTextAtSize(winAnsi(cell), size) > max) size -= 0.25;
				let s = winAnsi(cell);
				while (s && f.widthOfTextAtSize(s, size) > max) s = s.slice(0, -1);
				draw(s, x, size, f);
			});
			tableRow++;
		} else if (line.trim() === '[Unterschriften]') {
			ensure(80);
			y -= 60;
			const half = WIDTH / 2;
			for (const [i, label] of ['Assistenzperson', 'Arbeitgebende Person'].entries()) {
				const x = MARGIN_X + i * half;
				if (i === 1 && signature) {
					// Fit into the space above the line (max. 50 pt high, line width)
					const scale = Math.min(50 / signature.height, (half - 20) / signature.width);
					page.drawImage(signature, {
						x,
						y: y + 2,
						width: signature.width * scale,
						height: signature.height * scale
					});
				}
				page.drawLine({ start: { x, y }, end: { x: x + half - 20, y }, thickness: 0.6 });
				page.drawText(label, { x, y: y - 13, size: 10, font, color: black });
			}
			y -= 20;
		} else {
			paragraph(line, 10.5, font);
		}
	}
	return doc.save();
}
