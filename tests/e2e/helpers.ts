/**
 * Shared helpers for the e2e tests: captured mails (MAIL_CAPTURE_DIR), admin login,
 * rows of the «Terminverwaltung», bookings like the form does them.
 */
import { expect, type Browser, type Page } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

export type Mail = {
	to: string | string[];
	subject: string;
	text?: string;
	html?: string;
	attachments?: { filename: string; size: number }[];
	capturedAt: string;
};

const MAIL_DIR = process.env.E2E_MAIL_DIR!;

/** Mails captured since `since` (ISO) */
export function mails(since: string): Mail[] {
	let files: string[] = [];
	try {
		files = readdirSync(MAIL_DIR).filter((f) => f.endsWith('.json'));
	} catch {
		return [];
	}
	return files
		.map((f) => JSON.parse(readFileSync(join(MAIL_DIR, f), 'utf8')) as Mail)
		.filter((m) => m.capturedAt >= since)
		.sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
}
export const toList = (m: Mail) =>
	(Array.isArray(m.to) ? m.to : [m.to]).map((a) => a.toLowerCase());
export const isTo = (addr: string) => (m: Mail) => toList(m).includes(addr.toLowerCase());
export const body = (m: Mail) => `${m.subject}\n${m.text ?? ''}\n${m.html ?? ''}`;

/** Mails are sent fire-and-forget after the response → wait until n have arrived */
export async function waitForMails(since: string, filter: (m: Mail) => boolean, n = 1) {
	let found: Mail[] = [];
	await expect
		.poll(() => (found = mails(since).filter(filter)).length, { timeout: 20_000 })
		.toBeGreaterThanOrEqual(n);
	return found;
}

export async function login(browser: Browser) {
	const page = await browser.newPage();
	page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Test-Nachricht E2E' : undefined));
	// Terminverwaltung: accordions «Gesperrte» and «Freie Termine» open (state in localStorage)
	await page.addInitScript(() =>
		localStorage.setItem('klap_admin_buchungen_open', JSON.stringify(['gesperrt', 'frei']))
	);
	const since = new Date().toISOString();
	await page.goto('/admin');
	await page.locator('input[type="password"]').fill(process.env.E2E_ADMIN_SECRET!);
	await page.locator('input[type="password"]').press('Enter');
	// New device: code by mail (not in the tests without mail delivery)
	const code = page.locator('input[name="code"]');
	await expect(code.or(page.locator('.admin-header'))).toBeVisible();
	if (await code.isVisible()) {
		const [mail] = await waitForMails(since, (m) => m.subject.includes('Admin-Bereich'));
		await code.fill(/\b\d{6}\b/.exec(mail.text ?? '')![0]);
		await code.press('Enter');
	}
	await page.waitForURL('**/admin/dashboard');
	return page;
}

/** Local date/time in Zurich `minutes` from now, time rounded up to `step` minutes */
export function zurichIn(minutes: number, step = 1) {
	const t = new Date(Math.ceil((Date.now() + minutes * 60_000) / (step * 60_000)) * step * 60_000);
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat('en-CA', {
			timeZone: 'Europe/Zurich',
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: 'h23'
		})
			.formatToParts(t)
			.map((p) => [p.type, p.value])
	);
	const date = `${parts.year}-${parts.month}-${parts.day}`;
	return {
		date,
		label: `${parts.day}.${parts.month}.${parts.year}`,
		time: `${parts.hour}:${parts.minute}`,
		at: t
	};
}

export function terminverwaltung(admin: Page) {
	const open = async () => {
		await admin.goto('/admin/buchungen');
		await admin.waitForLoadState('networkidle');
	};
	const section = (title: string) =>
		admin.locator('section.admin-card', { has: admin.locator('h2', { hasText: title }) });
	const freeRow = (label: string, time: string) =>
		section('Freie Termine')
			.locator('tr', { hasText: label })
			.filter({ hasText: `${time}–` });
	const bookedRow = (name: string) => section('Gebuchte Termine').locator('tr', { hasText: name });
	const blockedRow = (label: string, time: string) =>
		section('Gesperrte Termine')
			.locator('tr', { hasText: label })
			.filter({ hasText: `${time}–` });

	/** Clicks a form button (dialogs accepted) and reloads the page */
	const act = async (button: ReturnType<Page['locator']>) => {
		await button.click();
		await admin.waitForLoadState('networkidle');
		await open();
	};

	async function addSlot(date: string, time: string, offer: string | string[]) {
		await open();
		// click again until hydrated and open (the button toggles the form)
		await expect(async () => {
			if (!(await admin.locator('#add-datum').isVisible()))
				await admin.getByRole('button', { name: /Termin hinzufügen/ }).click();
			await expect(admin.locator('#add-datum')).toBeVisible({ timeout: 1000 });
		}).toPass({ timeout: 20_000 });
		await admin.fill('#add-datum', date);
		await admin.fill('#add-startzeit', time);
		for (const o of [offer].flat()) {
			await admin.locator(`input[name="angebot"][value="${o}"]`).check();
		}
		await admin.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
	}

	async function slotId(label: string, time: string) {
		await open();
		return (await freeRow(label, time).locator('input[name="slotId"]').getAttribute('value'))!;
	}

	/** Removes bookings with `namePart` and the given admin slots (also blocked ones) */
	async function cleanup(namePart: string, slots: { label: string; time: string }[]) {
		await open();
		for (let i = 0; i < 20 && (await bookedRow(namePart).count()); i++) {
			await act(bookedRow(namePart).first().getByRole('button', { name: 'Löschen' }));
		}
		for (const { label, time } of slots) {
			while (await blockedRow(label, time).count()) {
				await act(blockedRow(label, time).first().getByRole('button', { name: 'Freigeben' }));
			}
			while (await freeRow(label, time).getByRole('button', { name: 'Entfernen' }).count()) {
				await act(freeRow(label, time).first().getByRole('button', { name: 'Entfernen' }));
			}
		}
		// Slots already past are no longer listed with «Entfernen» → remove them in the store
		const keys = new Set(
			slots.map(({ label, time }) => `${label.split('.').reverse().join('-')} ${time}`)
		);
		await deleteFromStore('termine_admin', (r) => keys.has(`${r.datum} ${r.startzeit}`));
	}

	return { open, section, freeRow, bookedRow, blockedRow, act, addSlot, slotId, cleanup };
}

/** Deletes customers (Admin › Kunden) whose row matches */
export async function deleteCustomers(admin: Page, match: RegExp) {
	if (!(await admin.goto('/admin/kunden').then((r) => r?.ok()))) return;
	await admin.waitForLoadState('networkidle');
	const row = () => admin.locator('tr', { hasText: match });
	for (let i = 0; i < 20 && (await row().count()); i++) {
		await row().first().getByRole('button', { name: 'Löschen' }).click();
		await admin.waitForLoadState('networkidle');
		await admin.goto('/admin/kunden');
		await admin.waitForLoadState('networkidle');
	}
}

/** Booking like the form does it (JSON to /api/buche-termin), from the visitor's side */
export async function bookViaApi(
	page: Page,
	data: { terminId: string; name: string; email: string } & Record<string, unknown>
) {
	return page.evaluate(async (data) => {
		const r = await fetch('/api/buche-termin', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ agbAccepted: true, fields: {}, fieldLabels: {}, ...data })
		});
		return { status: r.status, body: await r.json().catch(() => ({})) };
	}, data);
}

/** Text of a PDF made by pdf-lib (Flate streams, hex strings in Tj/TJ) */
export function pdfText(pdf: Buffer): string {
	const out: string[] = [];
	const raw = pdf.toString('latin1');
	const re = /stream\r?\n/g;
	let m: RegExpExecArray | null;
	while ((m = re.exec(raw))) {
		const start = m.index + m[0].length;
		const end = raw.indexOf('endstream', start);
		const chunk = pdf.subarray(start, end);
		let content: string;
		try {
			content = inflateSync(chunk).toString('latin1');
		} catch {
			content = chunk.toString('latin1');
		}
		for (const h of content.matchAll(/<([0-9A-Fa-f\s]+)>\s*Tj/g)) {
			out.push(Buffer.from(h[1].replace(/\s/g, ''), 'hex').toString('latin1'));
		}
		for (const s of content.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)) out.push(s[1]);
	}
	return out.join('\n');
}

/** Blob store of .env (test store) — for test data the admin cannot remove */
async function testStore(name: string) {
	const { getStore } = await import('@netlify/blobs');
	const env = Object.fromEntries(
		readFileSync('.env', 'utf8')
			.split('\n')
			.filter((l) => /^\w+=/.test(l))
			.map((l) => {
				const i = l.indexOf('=');
				return [
					l.slice(0, i),
					l
						.slice(i + 1)
						.trim()
						.replace(/^["']|["']$/g, '')
				];
			})
	);
	// Same region as the server (getBlobStore, slicemachine.config.json «blobRegion»), else
	// test data lands in us-east-2 and the admin never sees it
	const region =
		JSON.parse(readFileSync('slicemachine.config.json', 'utf8')).blobRegion || 'us-east-2';
	return getStore({
		name,
		siteID: env.NETLIFY_SITE_ID,
		token: env.NETLIFY_TOKEN,
		consistency: 'strong',
		region
	} as Parameters<typeof getStore>[0]);
}

/** Deletes every entry of a store whose record matches */
export async function deleteFromStore(
	name: string,
	match: (record: Record<string, unknown>) => boolean
) {
	const store = await testStore(name);
	const { blobs } = await store.list();
	for (const { key } of blobs) {
		const record = (await store.get(key, { type: 'json' }).catch(() => null)) as Record<
			string,
			unknown
		> | null;
		if (record && match(record)) await store.delete(key);
	}
}

/**
 * Bookings of past appointments are not listed in the admin (no «Löschen») → remove test
 * bookings (name with `namePart`) directly from the store
 */
export const deletePastTestBookings = (namePart: string) =>
	deleteFromStore('buchungen', (r) => String(r.name ?? '').includes(namePart));

/** Entries of a store whose record matches (read only) */
export async function readFromStore(
	name: string,
	match: (record: Record<string, unknown>) => boolean
) {
	const store = await testStore(name);
	const { blobs } = await store.list();
	const out: Record<string, unknown>[] = [];
	for (const { key } of blobs) {
		const record = (await store.get(key, { type: 'json' }).catch(() => null)) as Record<
			string,
			unknown
		> | null;
		if (record && match(record)) out.push(record);
	}
	return out;
}

/** Writes a record into a store of the test store (test data the UI cannot create quickly) */
export async function writeToStore(name: string, key: string, record: Record<string, unknown>) {
	await (await testStore(name)).setJSON(key, record);
}
