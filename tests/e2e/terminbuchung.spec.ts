/**
 * Testplan Terminbuchung, Ebene 2: Ablauf im Browser gegen den Test-Server (Port 5179,
 * Prismic-Repo klapweb, Mails nur in MAIL_CAPTURE_DIR). Testtermine werden über
 * «+ Termin hinzufügen» angelegt und am Ende samt Buchungen und Testkunden entfernt.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

test.describe.configure({ mode: 'serial' });

const MAIL_DIR = process.env.E2E_MAIL_DIR!;
const RUN = Date.now().toString(36);
const NAME = `Test E2E ${RUN}`;
const EMAIL = `test-e2e-${RUN}@example.com`;
const OFFER = 'massage-60-minuten';
const OFFER_TITLE = 'Massage 60 Minuten';
const DATE = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10);
const DATE_LABEL = DATE.split('-').reverse().join('.');
/** Slots far apart (60 min + buffer never overlap) */
const T = {
	online: '06:15',
	admin: '08:00',
	noMail: '10:00',
	cancel: '12:00',
	remove: '14:00',
	block: '16:00'
} as const;

type Mail = {
	to: string | string[];
	subject: string;
	text?: string;
	html?: string;
	capturedAt: string;
};

const startedAt = new Date().toISOString();
let admin: Page;

function mails(): Mail[] {
	let files: string[] = [];
	try {
		files = readdirSync(MAIL_DIR).filter((f) => f.endsWith('.json'));
	} catch {
		return [];
	}
	return files
		.map((f) => JSON.parse(readFileSync(join(MAIL_DIR, f), 'utf8')) as Mail)
		.filter((m) => m.capturedAt >= startedAt);
}
const toList = (m: Mail) => (Array.isArray(m.to) ? m.to : [m.to]).map((a) => a.toLowerCase());
const mailsTo = (addr: string) => mails().filter((m) => toList(m).includes(addr.toLowerCase()));

/** Mails are sent fire-and-forget after the response → wait until n have arrived */
async function waitForMails(filter: (m: Mail) => boolean, n = 1): Promise<Mail[]> {
	let found: Mail[] = [];
	await expect
		.poll(() => (found = mails().filter(filter)).length, { timeout: 15_000 })
		.toBeGreaterThanOrEqual(n);
	return found;
}

async function login(browser: Browser) {
	const page = await browser.newPage();
	page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Test-Nachricht E2E' : undefined));
	await page.goto('/admin');
	await page.locator('input[type="password"]').fill(process.env.E2E_ADMIN_SECRET!);
	await page.locator('input[type="password"]').press('Enter');
	await page.waitForURL('**/admin/dashboard');
	return page;
}

async function openAdmin() {
	await admin.goto('/admin/buchungen');
	await admin.waitForLoadState('networkidle');
}

const section = (title: string) =>
	admin.locator('section.admin-card', { has: admin.locator('h2', { hasText: title }) });
const freeRow = (time: string) =>
	section('Freie Termine')
		.locator('tr', { hasText: DATE_LABEL })
		.filter({ hasText: `${time}–` });
const bookedRow = (name = NAME) => section('Gebuchte Termine').locator('tr', { hasText: name });
const blockedRow = (time: string) =>
	section('Gesperrte Termine')
		.locator('tr', { hasText: DATE_LABEL })
		.filter({ hasText: `${time}–` });

async function slotId(time: string) {
	await openAdmin();
	return (await freeRow(time).locator('input[name="slotId"]').getAttribute('value'))!;
}

/** Booking like the form does it (JSON to /api/buche-termin), from the visitor's side */
async function bookViaApi(page: Page, terminId: string, email = EMAIL, name = NAME) {
	return page.evaluate(
		async ({ terminId, email, name }) => {
			const r = await fetch('/api/buche-termin', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					terminId,
					agbAccepted: true,
					name,
					email,
					fields: {},
					fieldLabels: {}
				})
			});
			return { status: r.status, body: await r.json().catch(() => ({})) };
		},
		{ terminId, email, name }
	);
}

/** Visitor flow up to the summary on /termin-buchung */
async function fillForm(page: Page, time: string) {
	await page.goto('/termin-buchung');
	await page.waitForLoadState('networkidle');
	const offerBtn = page.getByRole('button', { name: new RegExp(OFFER_TITLE) });
	if (await offerBtn.count()) await offerBtn.first().click();
	await page.getByRole('button', { name: new RegExp(DATE_LABEL) }).click();
	await page.getByRole('radio', { name: new RegExp(time) }).check();
	await page.fill('#name', NAME);
	await page.fill('#email', EMAIL);
	await page.fill('#telnr', '791234567');
}

/** Removes everything a run creates — also leftovers of an aborted earlier run */
async function cleanup() {
	await openAdmin();
	// Bookings (dialog accepted automatically)
	for (let i = 0; i < 20 && (await bookedRow('Test E2E').count()); i++) {
		await bookedRow('Test E2E').first().getByRole('button', { name: 'Löschen' }).click();
		await admin.waitForLoadState('networkidle');
		await openAdmin();
	}
	for (const time of Object.values(T)) {
		while (await blockedRow(time).count()) {
			await blockedRow(time).first().getByRole('button', { name: 'Freigeben' }).click();
			await admin.waitForLoadState('networkidle');
			await openAdmin();
		}
		while (await freeRow(time).getByRole('button', { name: 'Entfernen' }).count()) {
			await freeRow(time).first().getByRole('button', { name: 'Entfernen' }).click();
			await admin.waitForLoadState('networkidle');
			await openAdmin();
		}
	}
	// Test customers (G4/G5)
	if (await admin.goto('/admin/kunden').then((r) => r?.ok())) {
		await admin.waitForLoadState('networkidle');
		const row = () => admin.locator('tr', { hasText: /test-e2e-\w+@example\.com/i });
		for (let i = 0; i < 20 && (await row().count()); i++) {
			await row().first().getByRole('button', { name: 'Löschen' }).click();
			await admin.waitForLoadState('networkidle');
			await admin.goto('/admin/kunden');
			await admin.waitForLoadState('networkidle');
		}
	}
}

test.beforeAll(async ({ browser }) => {
	test.setTimeout(300_000);
	admin = await login(browser);
	await cleanup();
	await openAdmin();
	for (const time of Object.values(T)) {
		// click again until hydrated and open (the button toggles the form)
		await expect(async () => {
			if (!(await admin.locator('#add-datum').isVisible()))
				await admin.getByRole('button', { name: /Termin hinzufügen/ }).click();
			await expect(admin.locator('#add-datum')).toBeVisible({ timeout: 1000 });
		}).toPass({ timeout: 20_000 });
		await admin.fill('#add-datum', DATE);
		await admin.fill('#add-startzeit', time);
		await admin.locator(`input[name="angebot"][value="${OFFER}"]`).check();
		await admin.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
		await expect(freeRow(time)).toHaveCount(1);
	}
});

test.afterAll(async () => {
	test.setTimeout(300_000);
	if (!admin) return;
	await cleanup();
	await admin.close();
});

test('E15: Admin ohne Anmeldung → Login', async ({ page }) => {
	await page.goto('/admin/buchungen');
	await expect(page.locator('input[type="password"]')).toBeVisible();
	await expect(page.getByRole('heading', { name: /Freie Termine/ })).toHaveCount(0);
});

test('E11: hinzugefügter Termin ist auf der Website buchbar', async ({ page }) => {
	await page.goto('/termin-buchung');
	await page.waitForLoadState('networkidle');
	const offerBtn = page.getByRole('button', { name: new RegExp(OFFER_TITLE) });
	if (await offerBtn.count()) await offerBtn.first().click();
	await expect(page.getByRole('button', { name: new RegExp(DATE_LABEL) })).toBeVisible();
});

test('B2: Pflichtfelder – ohne Termin keine Zusammenfassung', async ({ page }) => {
	await page.goto('/termin-buchung');
	await page.waitForLoadState('networkidle');
	await page.fill('#name', NAME);
	await page.getByRole('button', { name: 'Weiter' }).click();
	await expect(page.getByRole('button', { name: /Kostenpflichtig buchen/ })).toHaveCount(0);
});

test('B1/B3/B6/B7/B11: Buchung über das Formular', async ({ page }) => {
	await fillForm(page, T.online);
	await page.getByRole('button', { name: 'Weiter' }).click();

	// B1 + B7: summary with offer, date, details, price
	const summary = page.locator('section[aria-label]').filter({ hasText: NAME });
	await expect(summary).toContainText(OFFER_TITLE);
	await expect(summary).toContainText(EMAIL);
	await expect(summary).toContainText(T.online);
	await expect(summary).toContainText(/Preis/);

	// B3: booking disabled without AGB, links open in a new tab
	const bookBtn = page.getByRole('button', { name: /Kostenpflichtig buchen/ });
	await expect(bookBtn).toBeDisabled();
	for (const link of await summary.locator('a').all()) {
		await expect(link).toHaveAttribute('target', '_blank');
	}

	// B6: back keeps the details, checkboxes reset
	await summary.locator('input[type="checkbox"]').first().check();
	await page.getByRole('button', { name: /Zurück/ }).click();
	await expect(page.locator('#name')).toHaveValue(NAME);
	await expect(page.locator('#email')).toHaveValue(EMAIL);
	await page.getByRole('button', { name: 'Weiter' }).click();
	const boxes = page
		.locator('section[aria-label]')
		.filter({ hasText: NAME })
		.locator('input[type="checkbox"]');
	for (const box of await boxes.all()) await expect(box).not.toBeChecked();

	// B11: book → confirmation page
	for (const box of await boxes.all()) await box.check();
	await expect(bookBtn).toBeEnabled();
	await bookBtn.click();
	await page.waitForURL('**/termin-gebucht?**');
	await expect(page.locator('main')).toContainText(OFFER_TITLE);
});

test('C1/C2: Bestätigung an Kunde (mit Storno-Link + ICS) und Info an Betreiber', async () => {
	const [customer] = await waitForMails((m) => toList(m).includes(EMAIL));
	expect(customer.subject).toBeTruthy();
	const body = customer.text ?? customer.html ?? '';
	expect(body).toContain(OFFER_TITLE);
	expect(body).toMatch(/termin-stornieren\?id=/);
	expect(JSON.stringify(customer)).toContain('termin.ics');
	const [operator] = await waitForMails(
		(m) => !toList(m).includes(EMAIL) && JSON.stringify(m).includes(NAME)
	);
	expect(JSON.stringify(operator)).toContain(EMAIL);
});

test('B12/B13: gebuchter Termin weg, zweite Buchung abgelehnt', async ({ page }) => {
	await page.goto('/termin-buchung');
	await page.waitForLoadState('networkidle');
	const offerBtn = page.getByRole('button', { name: new RegExp(OFFER_TITLE) });
	if (await offerBtn.count()) await offerBtn.first().click();
	await page.getByRole('button', { name: new RegExp(DATE_LABEL) }).click();
	await expect(page.getByRole('radio', { name: new RegExp(T.online) })).toHaveCount(0);

	const booking = (mailsTo(EMAIL)[0].text ?? '').match(/termin-stornieren\?id=([^&\s]+)/);
	const id = decodeURIComponent(booking![1]);
	const second = await bookViaApi(page, id, `other-${EMAIL}`);
	expect(second.status).toBe(409);
});

test('G4/G5: Kunde gespeichert, keine Duplikate bei anderer Schreibweise', async ({ page }) => {
	await page.goto('/');
	const res = await bookViaApi(page, await slotId(T.cancel), EMAIL.toUpperCase());
	expect(res.status).toBe(200);
	const kunden = await admin.goto('/admin/kunden');
	test.skip(!kunden?.ok(), 'Kundenverwaltung im Plan nicht aktiv');
	await admin.waitForLoadState('networkidle');
	await expect(admin.locator('tr', { hasText: new RegExp(EMAIL, 'i') })).toHaveCount(1);
});

test('D2/D1/C10: Storno-Link öffnen storniert nicht, Knopf storniert, Termin wieder frei', async ({
	page
}) => {
	const link = (mailsTo(EMAIL)[0].text ?? '').match(/https?:\/\/\S*termin-stornieren\?\S+/)![0];
	const url = new URL(link);
	await page.goto(url.pathname + url.search);
	await expect(page.locator('main')).toContainText(OFFER_TITLE);
	await openAdmin();
	await expect(bookedRow().filter({ hasText: `${T.online}–` })).toHaveCount(1); // D2

	const before = mails().length;
	await page.getByRole('button', { name: /stornieren/i }).click();
	await expect(page.locator('main')).toContainText(/storniert/i);
	await openAdmin();
	await expect(freeRow(T.online)).toHaveCount(1); // D1: free again
	await expect.poll(() => mails().length, { timeout: 15_000 }).toBeGreaterThanOrEqual(before + 2); // C10

	// D11: same link again → understandable message, no error page
	const again = await page.goto(url.pathname + url.search);
	expect(again?.status()).toBeLessThan(500);
});

test('E12: Für Kunde buchen mit Bestätigung', async () => {
	await openAdmin();
	await freeRow(T.admin).getByRole('button', { name: 'Für Kunde buchen' }).click();
	await admin.fill('#book-name', `${NAME} Admin`);
	await admin.fill('#book-email', EMAIL);
	await admin.getByLabel('Bestätigung per E-Mail senden').check();
	const before = mailsTo(EMAIL).length;
	await admin.getByRole('button', { name: 'Buchen', exact: true }).click();
	await admin.waitForLoadState('networkidle');
	await openAdmin();
	await expect(bookedRow(`${NAME} Admin`)).toContainText('Betreiber');
	await expect.poll(() => mailsTo(EMAIL).length, { timeout: 15_000 }).toBe(before + 1);
});

test('E13/C13: Für Kunde buchen ohne E-Mail → keine Mail an Kunde', async () => {
	const before = mails().length;
	await openAdmin();
	await freeRow(T.noMail).getByRole('button', { name: 'Für Kunde buchen' }).click();
	await admin.fill('#book-name', `${NAME} OhneMail`);
	await expect(admin.getByLabel('Bestätigung per E-Mail senden')).toBeDisabled();
	await admin.getByRole('button', { name: 'Buchen', exact: true }).click();
	await admin.waitForLoadState('networkidle');
	await openAdmin();
	await expect(bookedRow(`${NAME} OhneMail`)).toHaveCount(1);
	await admin.waitForTimeout(3000);
	// only the operator info may arrive
	expect(
		mails()
			.slice(before)
			.every((m) => !toList(m).includes(EMAIL))
	).toBe(true);
});

test('E2/C9: Absagen mit Nachricht → Mail an Kunde, Termin gesperrt', async () => {
	const before = mailsTo(EMAIL).length;
	await openAdmin();
	const row = bookedRow().filter({ hasText: `${T.cancel}–` });
	await row.getByRole('button', { name: 'Absagen' }).click();
	await admin.waitForLoadState('networkidle');
	await openAdmin();
	await expect(row).toHaveCount(0);
	await expect(blockedRow(T.cancel)).toHaveCount(1);
	const [absage] = await waitForMails((m) => toList(m).includes(EMAIL), before + 1);
	expect(JSON.stringify(mailsTo(EMAIL).slice(before))).toContain('Test-Nachricht E2E');
	expect(absage).toBeTruthy();
});

test('E3: Absagen abbrechen → nichts passiert', async ({ browser }) => {
	const page = await browser.newPage({ storageState: await admin.context().storageState() });
	page.on('dialog', (d) => d.dismiss());
	await page.goto('/admin/buchungen');
	await page.waitForLoadState('networkidle');
	const row = page.locator('tr', { hasText: `${NAME} Admin` });
	await row.getByRole('button', { name: 'Absagen' }).click();
	await page.waitForTimeout(1000);
	await page.reload();
	await expect(page.locator('tr', { hasText: `${NAME} Admin` })).toHaveCount(1);
	await page.close();
});

test('E4: Löschen → Buchung weg, Termin frei, keine Mail', async () => {
	const before = mails().length;
	await openAdmin();
	await bookedRow(`${NAME} OhneMail`).getByRole('button', { name: 'Löschen' }).click();
	await admin.waitForLoadState('networkidle');
	await openAdmin();
	await expect(bookedRow(`${NAME} OhneMail`)).toHaveCount(0);
	await expect(freeRow(T.noMail)).toHaveCount(1);
	await admin.waitForTimeout(3000);
	expect(mails().length).toBe(before);
});

test('E6/E10: Sperren und Freigeben', async ({ page }) => {
	const id = await slotId(T.block);
	await freeRow(T.block).getByRole('button', { name: 'Sperren' }).click();
	await admin.waitForLoadState('networkidle');
	await openAdmin();
	await expect(blockedRow(T.block)).toHaveCount(1);
	await page.goto('/');
	expect((await bookViaApi(page, id)).status).toBe(409); // not bookable

	await blockedRow(T.block).getByRole('button', { name: 'Freigeben' }).click();
	await admin.waitForLoadState('networkidle');
	await openAdmin();
	await expect(freeRow(T.block)).toHaveCount(1);
});

test('E7: Bereich mit Shift+Klick auswählen', async () => {
	await openAdmin();
	const bulk = admin.getByRole('button', { name: /Ausgewählte sperren/ });
	const first = freeRow(T.online).locator('input[name="slotId"]');
	// first click only counts once the page is hydrated
	await expect(async () => {
		if (!(await first.isChecked())) await first.click();
		await expect(bulk).toHaveText(/\(1\)/, { timeout: 1000 });
	}).toPass({ timeout: 20_000 });
	await freeRow(T.block)
		.locator('input[name="slotId"]')
		.click({ modifiers: ['Shift'] });
	for (const time of [T.online, T.noMail, T.remove, T.block]) {
		await expect(freeRow(time).locator('input[name="slotId"]')).toBeChecked();
	}
	await expect(bulk).toHaveText(/\(4\)/);
	await openAdmin(); // leave the selection without blocking
});

test('E11: «Entfernen» löscht einen hinzugefügten Termin', async () => {
	await openAdmin();
	await freeRow(T.remove).getByRole('button', { name: 'Entfernen' }).click();
	await admin.waitForLoadState('networkidle');
	await openAdmin();
	await expect(freeRow(T.remove)).toHaveCount(0);
});

test('C12: E-Mail-Vorschau zeigt die Mails inkl. Absage', async () => {
	await admin.goto('/admin/buchungen/e-mails');
	await expect(admin.locator('main, body').first()).toContainText(/Absage/i);
});
