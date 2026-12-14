/**
 * Testplan Terminbuchung, Ebene 2 (Fortsetzung): Formular im Detail — Pflichtfelder, Handy,
 * Tastatur, Netzwerkfehler, Termin läuft während der Zusammenfassung ab, Mitternacht, Absender.
 * Wie terminbuchung.spec.ts gegen den Test-Server (Repo klapweb, Mails nur in MAIL_CAPTURE_DIR).
 * Dauer ca. 12 Minuten (B14 wartet, bis die Vorlaufzeit des Termins erreicht ist).
 */
import { expect, test, type Page } from '@playwright/test';
import {
	deleteCustomers,
	deletePastTestBookings,
	isTo,
	login,
	readFromStore,
	terminverwaltung,
	waitForMails,
	zurichIn
} from './helpers';

test.describe.configure({ mode: 'serial' });

const RUN = Date.now().toString(36);
const NAME = `Test E2E ${RUN}`;
const email = (tag: string) => `test-e2e-${RUN}-${tag}@example.com`;
const OFFER = { uid: 'massage-60-minuten', title: 'Massage 60 Minuten', vorlauf: 15 };
const day = zurichIn(12 * 24 * 60);
const T = { mobile: '07:00', keyboard: '09:00', network: '11:00' } as const;
/** B14: bookable now, but within the lead time in a few minutes */
let soon = zurichIn(OFFER.vorlauf + 6, 5);

const startedAt = new Date().toISOString();
let admin: Page;
let tv: ReturnType<typeof terminverwaltung>;

const slots = () => [
	...Object.values(T).map((time) => ({ label: day.label, time })),
	{ label: soon.label, time: soon.time }
];

async function cleanup() {
	await tv.cleanup('Test E2E', slots());
	await deletePastTestBookings('Test E2E');
	await deleteCustomers(admin, /test-e2e-\w+(-\w+)?@example\.com/i);
}

/** Offer, date and time chosen by mouse; returns the summary section after «Weiter» */
async function toSummary(page: Page, label: string, time: string, mail: string) {
	await page.goto('/termin-buchung');
	await page.waitForLoadState('networkidle');
	const offerBtn = page.getByRole('button', { name: new RegExp(OFFER.title) });
	if (await offerBtn.count()) await offerBtn.first().click();
	await page.getByRole('button', { name: new RegExp(label) }).click();
	await page.getByRole('radio', { name: new RegExp(time) }).check();
	await page.fill('#name', NAME);
	await page.fill('#email', mail);
	await page.fill('#telnr', '791234567');
	await page.getByRole('button', { name: 'Weiter' }).click();
	const summary = page.locator('section[aria-label]').filter({ hasText: NAME });
	await expect(summary).toBeVisible();
	return summary;
}

const bookBtn = (page: Page) => page.getByRole('button', { name: /Kostenpflichtig buchen/ });

test.beforeAll(async ({ browser }) => {
	test.setTimeout(300_000);
	admin = await login(browser);
	tv = terminverwaltung(admin);
	await cleanup();
	for (const time of Object.values(T)) await tv.addSlot(day.date, time, OFFER.uid);
	soon = zurichIn(OFFER.vorlauf + 6, 5); // right before adding (must be ahead of the lead time)
	await tv.addSlot(soon.date, soon.time, OFFER.uid);
	await tv.open();
	for (const s of slots()) await expect(tv.freeRow(s.label, s.time)).toHaveCount(1);
});

test.afterAll(async () => {
	test.setTimeout(300_000);
	if (!admin) return;
	await cleanup();
	await admin.close();
});

test('H2: Admin-Termin über Mitternacht wird abgelehnt', async () => {
	await tv.addSlot(day.date, '23:30', OFFER.uid);
	await expect(admin.getByText('Der Termin muss vor Mitternacht enden')).toBeVisible();
	await tv.open();
	await expect(tv.freeRow(day.label, '23:30')).toHaveCount(0);
});

test('B2: Pflichtfelder – Meldung am Feld, keine Zusammenfassung', async ({ page }) => {
	await page.goto('/termin-buchung');
	await page.waitForLoadState('networkidle');
	const errors = page.locator('form p.text-red-600');

	// without appointment
	await page.fill('#name', NAME);
	await page.fill('#email', email('b2'));
	await page.getByRole('button', { name: 'Weiter' }).click();
	await expect(errors.first()).toBeVisible();
	await expect(bookBtn(page)).toHaveCount(0);

	// with appointment, without e-mail
	const offerBtn = page.getByRole('button', { name: new RegExp(OFFER.title) });
	if (await offerBtn.count()) await offerBtn.first().click();
	await page.getByRole('button', { name: new RegExp(day.label) }).click();
	await page.getByRole('radio', { name: new RegExp(T.mobile) }).check();
	await page.fill('#email', '');
	await page.getByRole('button', { name: 'Weiter' }).click();
	await expect(page.locator('#email').locator('xpath=ancestor::div[1]/..')).toContainText(
		/E-Mail|Pflicht|ausfüllen|erforderlich/i
	);
	await expect(bookBtn(page)).toHaveCount(0);
});

test('H4/C4: Formular ab 320 px, ganze Buchung auf 375 px, Absender «Name <Adresse>»', async ({
	browser
}) => {
	const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
	const noOverflow = () =>
		page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
	/** Elements sticking out of the form (e.g. a flex input without min-w-0) */
	const outsideForm = () =>
		page.evaluate(() => {
			const form = document.querySelector('form[name]') as HTMLElement;
			const right = form.getBoundingClientRect().right + 1;
			return [...form.querySelectorAll<HTMLElement>('*')]
				.filter((el) => el.offsetParent && el.getBoundingClientRect().right > right)
				.map((el) => el.id || el.tagName.toLowerCase());
		});

	// narrowest phones first: nothing may stick out of the form
	await page.setViewportSize({ width: 320, height: 812 });
	await page.goto('/termin-buchung');
	await page.waitForLoadState('networkidle');
	expect(await outsideForm()).toEqual([]);
	await page.setViewportSize({ width: 375, height: 812 });

	const summary = await toSummary(page, day.label, T.mobile, email('mobile'));
	expect(await noOverflow()).toBe(true);
	for (const box of await summary.locator('input[type="checkbox"]').all()) await box.check();
	await expect(bookBtn(page)).toBeEnabled();
	const btn = await bookBtn(page).boundingBox();
	expect(btn!.x).toBeGreaterThanOrEqual(0);
	expect(btn!.x + btn!.width).toBeLessThanOrEqual(375);
	await bookBtn(page).click();
	await page.waitForURL('**/termin-gebucht?**');
	expect(await noOverflow()).toBe(true);
	await page.close();

	// C4: sender from the settings (name falls back to the website name)
	const [mail] = (await waitForMails(startedAt, isTo(email('mobile')))) as {
		from?: string;
	}[];
	expect(mail.from).toMatch(/^\S.* <test@klap-web\.ch>$/);
});

test('H5: Buchung nur mit der Tastatur, Fokus sichtbar', async ({ page }) => {
	await page.goto('/termin-buchung');
	await page.waitForLoadState('networkidle');
	const press = async (loc: ReturnType<Page['locator']>, key: string) => {
		await loc.focus();
		await page.keyboard.press(key);
	};
	const offerBtn = page.getByRole('button', { name: new RegExp(OFFER.title) });
	if (await offerBtn.count()) await press(offerBtn.first(), 'Enter');
	await press(page.getByRole('button', { name: new RegExp(day.label) }), 'Enter');
	await press(page.getByRole('radio', { name: new RegExp(T.keyboard) }), 'Space');
	await expect(page.getByRole('radio', { name: new RegExp(T.keyboard) })).toBeChecked();

	await page.locator('#name').focus();
	await page.keyboard.type(NAME);
	// Tab moves on to the next field and the focus ring is visible
	await page.keyboard.press('Tab');
	const focused = await page.evaluate(() => {
		const el = document.activeElement as HTMLElement;
		return { id: el.id, outline: getComputedStyle(el).outlineStyle };
	});
	expect(focused.id).toBe('email');
	expect(focused.outline).not.toBe('none');
	await page.keyboard.type(email('keyboard'));
	await page.locator('#telnr').focus();
	await page.keyboard.type('791234567');
	await press(page.getByRole('button', { name: 'Weiter' }), 'Enter');

	const summary = page.locator('section[aria-label]').filter({ hasText: NAME });
	await expect(summary).toBeVisible();
	for (const box of await summary.locator('input[type="checkbox"]').all()) {
		await press(box, 'Space');
		await expect(box).toBeChecked();
	}
	await press(bookBtn(page), 'Enter');
	await page.waitForURL('**/termin-gebucht?**');
});

test('H8: Netzwerkfehler beim Buchen – Meldung, keine Buchung', async ({ page }) => {
	const summary = await toSummary(page, day.label, T.network, email('network'));
	for (const box of await summary.locator('input[type="checkbox"]').all()) await box.check();
	await page.route('**/api/buche-termin', (route) => route.abort('internetdisconnected'));
	await bookBtn(page).click();
	await expect(page.getByRole('alert')).toContainText('Buchung fehlgeschlagen');
	await expect(page).toHaveURL(/termin-buchung/);
	expect(await readFromStore('buchungen', (r) => r.email === email('network'))).toHaveLength(0);
	await tv.open();
	await expect(tv.freeRow(day.label, T.network)).toHaveCount(1);
});

test('B14: Termin läuft während der Zusammenfassung ab → Buchung abgelehnt', async ({ page }) => {
	test.setTimeout(20 * 60_000);
	const summary = await toSummary(page, soon.label, soon.time, email('late'));
	for (const box of await summary.locator('input[type="checkbox"]').all()) await box.check();
	// wait until the lead time has started (start − Vorlaufzeit)
	const deadline = soon.at.getTime() - OFFER.vorlauf * 60_000 + 15_000;
	await page.waitForTimeout(Math.max(0, deadline - Date.now()));
	await bookBtn(page).click();
	await expect(page.getByRole('alert')).toContainText('nicht mehr verfügbar');
	expect(await readFromStore('buchungen', (r) => r.email === email('late'))).toHaveLength(0);
});
