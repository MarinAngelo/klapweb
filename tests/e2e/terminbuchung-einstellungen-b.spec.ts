/**
 * Testplan Terminbuchung, Ebene 3b: Einstellungen ohne Rechnungsstellung und ohne Rabatt-Codes,
 * Angebot «Test E2E 5 Minuten» aktiv (mit keinem Arbeitstag verknüpft) mit Ort «Schubi»
 * (Schubertstrasse 21, 8037 Zürich).
 * Erwartet diese Einstellungen veröffentlicht im Repo klapweb.
 */
import { expect, test, type Page } from '@playwright/test';
import {
	body,
	bookViaApi,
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
const EMAIL = `test-e2e-${RUN}@example.com`;
const EMAIL_ORT = `test-e2e-${RUN}-ort@example.com`;
const MASSAGE = { uid: 'massage-60-minuten', title: 'Massage 60 Minuten' };
const SHORT = { uid: 'test-e2e-5-minuten', title: 'Test E2E 5 Minuten' };
const ORT = 'Schubi';

const future = zurichIn(11 * 24 * 60);
const slotMassage = { ...future, time: '06:15' };
const slotShort = { ...future, time: '06:45' };
const SLOTS = [slotMassage, slotShort].map(({ label, time }) => ({ label, time }));

const startedAt = new Date().toISOString();
let admin: Page;
let tv: ReturnType<typeof terminverwaltung>;

async function cleanup() {
	await tv.cleanup('Test E2E', SLOTS);
	await deletePastTestBookings('Test E2E');
	await deleteCustomers(admin, /test-e2e-\w+(-\w+)?@example\.com/i);
}

test.beforeAll(async ({ browser }) => {
	test.setTimeout(300_000);
	admin = await login(browser);
	tv = terminverwaltung(admin);
	await cleanup();
	await tv.addSlot(slotMassage.date, slotMassage.time, MASSAGE.uid);
	await tv.addSlot(slotShort.date, slotShort.time, SHORT.uid);
	await tv.open();
	for (const s of SLOTS) await expect(tv.freeRow(s.label, s.time)).toHaveCount(1);
});

test.afterAll(async () => {
	test.setTimeout(300_000);
	if (!admin) return;
	await cleanup();
	await admin.close();
});

test('B10: ohne Rabatt-Codes kein Code-Feld in der Zusammenfassung', async ({ page }) => {
	await page.goto('/termin-buchung');
	await page.waitForLoadState('networkidle');
	const offerBtn = page.getByRole('button', { name: new RegExp(MASSAGE.title) });
	if (await offerBtn.count()) await offerBtn.first().click();
	await page.getByRole('button', { name: new RegExp(slotMassage.label) }).click();
	await page.getByRole('radio', { name: new RegExp(slotMassage.time) }).check();
	await page.fill('#name', NAME);
	await page.fill('#email', EMAIL);
	await page.fill('#telnr', '791234567');
	await page.getByRole('button', { name: 'Weiter' }).click();
	const summary = page.locator('section[aria-label]').filter({ hasText: NAME });
	await expect(summary).toBeVisible();
	await expect(summary).toContainText(/Preis/);
	await expect(page.getByRole('textbox', { name: 'Rabatt-Code' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Anwenden' })).toHaveCount(0);
});

test('A2/F1: Angebot mit Ort in Mails und Admin, Rechnungsstellung aus → keine Rechnung vorgemerkt', async ({
	page
}) => {
	await page.goto('/');
	const terminId = await tv.slotId(slotShort.label, slotShort.time);
	const res = await bookViaApi(page, { terminId, name: `${NAME} Ort`, email: EMAIL_ORT });
	expect(res.status).toBe(200);

	// A2: customer and operator mail name the location
	const [customer] = await waitForMails(startedAt, isTo(EMAIL_ORT));
	// own template: {{Ort}} = address of the location (name only without address)
	expect(body(customer)).toMatch(/Ort: Schubertstrasse 21, 8037 Zürich/);
	const [operator] = await waitForMails(
		startedAt,
		(m) => !isTo(EMAIL_ORT)(m) && body(m).includes(`${NAME} Ort`)
	);
	expect(body(operator)).toContain(ORT);

	// A2: column «Ort» in the Terminverwaltung
	await tv.open();
	await expect(tv.bookedRow(`${NAME} Ort`)).toContainText(ORT);

	// F1: offer has a price, but «Rechnungsstellung» is off → nothing pending
	const [booking] = await readFromStore('buchungen', (r) => r.email === EMAIL_ORT);
	expect(booking).toBeTruthy();
	expect(booking.price).toBeTruthy();
	expect(booking.invoicePending).toBeFalsy();
	expect(customer.attachments?.some((a) => a.filename.endsWith('.pdf')) ?? false).toBe(false);
});

test('A14: Inhalte prüfen meldet das aktive Angebot ohne Arbeitstag', async () => {
	await admin.goto('/admin/inhalte');
	await admin.waitForLoadState('networkidle');
	const entry = admin
		.locator('li, tr')
		.filter({ hasText: `Angebot «${SHORT.title}» ist mit keinem aktuellen Arbeitstag verknüpft` });
	await expect(entry.first()).toBeVisible({ timeout: 60_000 });
	const link = entry.first().getByRole('link', { name: /In Prismic öffnen/ });
	await expect(link).toHaveAttribute('href', /prismic\.io/);
});
