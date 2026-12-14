/**
 * Testplan Terminbuchung, Ebene 3: Fälle, die Einstellungen in Prismic brauchen.
 * Erwartet im Repo klapweb (veröffentlicht): Zusätzliche Bestätigung «Test E2E: …», Rabatt-Code
 * TESTE2E (20 %), abgelaufener Code «123», Du + Ich, Begrüssung «Hallo Test», Verabschiedung
 * «Bis bald Test», Rechnungsstellung an, Frist 24 h, Gebühr 80 %, Angebot «Test E2E 5 Minuten»
 * (5 min, ohne Vorlauf, CHF 50). Dauer ca. 10 Minuten (wartet das Ende eines Termins ab).
 */
import { expect, test, type Page } from '@playwright/test';
import {
	body,
	bookViaApi,
	deleteCustomers,
	deletePastTestBookings,
	isTo,
	login,
	mails,
	pdfText,
	terminverwaltung,
	waitForMails,
	zurichIn
} from './helpers';

test.describe.configure({ mode: 'serial' });

const RUN = Date.now().toString(36);
const NAME = `Test E2E ${RUN}`;
const EMAIL = `test-e2e-${RUN}@example.com`;
const EMAIL_FEE = `test-e2e-${RUN}-fee@example.com`;
const EMAIL_INV = `test-e2e-${RUN}-inv@example.com`;
const EXTRA = 'Test E2E: Ich bezahle nach dem Termin bar';
const MASSAGE = { uid: 'massage-60-minuten', title: 'Massage 60 Minuten' };
const SHORT = { uid: 'test-e2e-5-minuten', title: 'Test E2E 5 Minuten' };

const future = zurichIn(10 * 24 * 60); // form booking
const future2 = { ...future, time: '06:15' };
const soon = zurichIn(180, 15); // within the 24 h deadline → fee
/** Short offer, ends 5 min later → invoice; set right before adding (start must be ahead) */
let now5 = zurichIn(4);
const SLOTS = [
	{ label: future2.label, time: future2.time },
	{ label: soon.label, time: soon.time }
];

const startedAt = new Date().toISOString();
let admin: Page;
let tv: ReturnType<typeof terminverwaltung>;

async function cleanup() {
	await tv.cleanup('Test E2E', SLOTS);
	await deletePastTestBookings('Test E2E');
	// Test invoices (Admin › Rechnungen)
	await admin.goto('/admin/rechnungen');
	await admin.waitForLoadState('networkidle');
	const ids = await admin
		.locator('tr', { hasText: /test-e2e-\w+(-\w+)?@example\.com/i })
		.locator('input[type="checkbox"]')
		.evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
	if (ids.length) {
		await admin.evaluate(async (ids) => {
			const form = new FormData();
			form.set('action', 'delete');
			form.set('ids', JSON.stringify(ids));
			await fetch('/admin/rechnungen?/bulk', {
				method: 'POST',
				body: form,
				headers: { 'x-sveltekit-action': 'true' }
			});
		}, ids);
	}
	await deleteCustomers(admin, /test-e2e-\w+(-\w+)?@example\.com/i);
}

test.beforeAll(async ({ browser }) => {
	test.setTimeout(300_000);
	admin = await login(browser);
	tv = terminverwaltung(admin);
	await cleanup();
	await tv.addSlot(future2.date, future2.time, MASSAGE.uid);
	await tv.addSlot(soon.date, soon.time, MASSAGE.uid);
	now5 = zurichIn(3, 5); // input accepts 5-minute steps only
	SLOTS.push({ label: now5.label, time: now5.time });
	await tv.addSlot(now5.date, now5.time, SHORT.uid);
	await expect(admin.getByText(/Termin hinzugefügt\.|Vergangenheit|nicht gefunden/)).toHaveText(
		/Termin hinzugefügt\./
	);
	await tv.open();
	for (const s of SLOTS) await expect(tv.freeRow(s.label, s.time)).toHaveCount(1);
});

test.afterAll(async () => {
	test.setTimeout(300_000);
	if (!admin) return;
	await cleanup();
	await admin.close();
});

test('F2 (Teil 1): Termin mit Preis buchen, mit Rabatt-Code und Rechnungsadresse', async ({
	page
}) => {
	await page.goto('/');
	const res = await bookViaApi(page, {
		terminId: await tv.slotId(now5.label, now5.time),
		name: `${NAME} Rechnung`,
		email: EMAIL_INV,
		discountCode: 'teste2e',
		fields: { adresse: 'Teststrasse 1', plz: '8000', ort: 'Zürich' },
		fieldLabels: { adresse: 'Adresse', plz: 'PLZ', ort: 'Ort' }
	});
	expect(res.status).toBe(200);
});

test('B4/B8/B9: Zusatz-Checkbox und Rabatt-Code in der Zusammenfassung', async ({ page }) => {
	await page.goto('/termin-buchung');
	await page.waitForLoadState('networkidle');
	const offerBtn = page.getByRole('button', { name: new RegExp(MASSAGE.title) });
	if (await offerBtn.count()) await offerBtn.first().click();
	await page.getByRole('button', { name: new RegExp(future2.label) }).click();
	await page.getByRole('radio', { name: new RegExp(future2.time) }).check();
	await page.fill('#name', NAME);
	await page.fill('#email', EMAIL);
	await page.fill('#telnr', '791234567');
	await page.getByRole('button', { name: 'Weiter' }).click();

	const summary = page.locator('section[aria-label]').filter({ hasText: NAME });
	const bookBtn = page.getByRole('button', { name: /Kostenpflichtig buchen/ });

	// B4: second checkbox with the text, booking only with both
	await expect(summary).toContainText(EXTRA);
	const boxes = summary.locator('input[type="checkbox"]');
	await expect(boxes).toHaveCount(2);
	await boxes.first().check();
	await expect(bookBtn).toBeDisabled();
	await boxes.nth(1).check();
	await expect(bookBtn).toBeEnabled();

	// B9: expired and wrong code
	const code = page.getByRole('textbox', { name: 'Rabatt-Code' });
	await code.fill('123');
	await page.getByRole('button', { name: 'Anwenden' }).click();
	await expect(page.getByRole('alert')).toContainText(/abgelaufen/i);
	await code.fill('FALSCH');
	await page.getByRole('button', { name: 'Anwenden' }).click();
	await expect(page.getByRole('alert')).toContainText(/ungültig/i);

	// B8: lower case works, old price struck through
	await code.fill('teste2e');
	await page.getByRole('button', { name: 'Anwenden' }).click();
	await expect(summary).toContainText(/Code angewendet:\s*«TESTE2E»\s*-20%/);
	await expect(summary).toContainText(/64/);
	await expect(summary.locator('s, del, .line-through').filter({ hasText: /80/ })).toHaveCount(1);

	await bookBtn.click();
	await page.waitForURL('**/termin-gebucht?**');
});

test('C1/C3: eigene Kunden-Mail mit Platzhaltern, Rabatt in der Betreiber-Mail', async () => {
	const [customer] = await waitForMails(startedAt, isTo(EMAIL));
	expect(customer.subject).toMatch(new RegExp(`^Ihre Terminbestätigung: ${MASSAGE.title} am `));
	expect(body(customer)).not.toContain('{{');
	expect(body(customer)).toContain(NAME);
	const [operator] = await waitForMails(
		startedAt,
		(m) => !isTo(EMAIL)(m) && body(m).includes(NAME) && body(m).includes(future2.time)
	);
	expect(body(operator)).toContain('Rabatt-Code: TESTE2E (-20%)');
});

test('D4/F6/C5/C6/C7: Storno nach der Frist mit Gebühr und Rechnung, Mail in Du/Ich-Form', async ({
	page
}) => {
	await page.goto('/');
	const res = await bookViaApi(page, {
		terminId: await tv.slotId(soon.label, soon.time),
		name: `${NAME} Gebuehr`,
		email: EMAIL_FEE
	});
	expect(res.status).toBe(200);
	const [confirmation] = await waitForMails(startedAt, isTo(EMAIL_FEE));
	const link = body(confirmation).match(/https?:\/\/[^\s"<>]*termin-stornieren\?[^\s"<>]+/)![0];
	const url = new URL(link.replace(/&amp;/g, '&'));

	await page.goto(url.pathname + url.search);
	await expect(page.locator('main')).toContainText(/Stornogebühr:.*64.*80%.*80/);
	const cancelBtn = page.getByRole('button', { name: /Kostenpflichtig stornieren/ });
	await expect(cancelBtn).toBeDisabled();
	// tick again until hydrated (bind:checked enables the button)
	await expect(async () => {
		await page.locator('input[name="acceptFee"]').uncheck();
		await page.locator('input[name="acceptFee"]').check();
		await expect(cancelBtn).toBeEnabled({ timeout: 1000 });
	}).toPass({ timeout: 20_000 });
	await cancelBtn.click();
	await expect(page.locator('main')).toContainText(/storniert/i);

	// F6: fee invoice with PDF to the customer; C5–C7 standard text in Du/Ich with own greeting
	const [mail] = await waitForMails(
		startedAt,
		(m) => isTo(EMAIL_FEE)(m) && body(m).includes('Stornogebühr'),
		1
	);
	expect(mail.attachments?.some((a) => a.filename.endsWith('.pdf') && a.size > 1000)).toBe(true);
	const text = body(mail);
	expect(text).toContain('Hallo Test');
	expect(text).toContain('Bis bald Test');
	expect(text).toContain('Deine Buchung wurde storniert.');
	expect(text).toMatch(/stelle ich dir die Stornogebühr von 80%/);
	expect(text).not.toMatch(/Guten Tag|Freundliche Grüsse|Ihre Buchung/);

	await admin.goto('/admin/rechnungen');
	await admin.waitForLoadState('networkidle');
	const row = admin.locator('tr', { hasText: EMAIL_FEE });
	await expect(row).toHaveCount(1);
	await expect(row).toContainText('Terminbuchung');
});

test('F2/F3/F4/F5/F8: Rechnung nach Terminende, einmal, mit Rabattzeile und Adresse', async () => {
	test.setTimeout(15 * 60_000);
	// wait for the end of the short appointment (start + 5 min)
	const end = now5.at.getTime() + 5 * 60_000 + 20_000;
	await admin.waitForTimeout(Math.max(0, end - Date.now()));

	// F2: opening the Terminverwaltung creates the due invoices
	await tv.open();
	const [mail] = await waitForMails(
		startedAt,
		(m) => isTo(EMAIL_INV)(m) && /Rechnung/.test(m.subject)
	);
	expect(mail.subject).toMatch(/^Deine Rechnung /); // F8
	expect(body(mail)).toContain('Hallo Test');
	expect(mail.attachments?.some((a) => a.filename.endsWith('.pdf'))).toBe(true);

	await admin.goto('/admin/rechnungen');
	await admin.waitForLoadState('networkidle');
	const row = admin.locator('tr', { hasText: EMAIL_INV });
	await expect(row).toHaveCount(1);
	await expect(row).toContainText('Terminbuchung');

	// F4 + F5: PDF with full price, discount line and address
	const id = await row.locator('input[type="checkbox"]').getAttribute('value');
	const pdf = await admin.request.get(`/admin/rechnungen/pdf/${id}`);
	expect(pdf.ok()).toBe(true);
	const text = pdfText(await pdf.body());
	expect(text).toContain('Rabatt TESTE2E (-20%)');
	expect(text).toMatch(/50\.00/);
	expect(text).toMatch(/-10\.00/);
	expect(text).toContain('Teststrasse 1');
	expect(text).toMatch(/8000\s+Zürich/);

	// F3: opening again creates no second invoice
	await tv.open();
	await admin.waitForTimeout(3000);
	await admin.goto('/admin/rechnungen');
	await admin.waitForLoadState('networkidle');
	await expect(admin.locator('tr', { hasText: EMAIL_INV })).toHaveCount(1);
	expect(
		mails(startedAt).filter((m) => isTo(EMAIL_INV)(m) && /Rechnung/.test(m.subject))
	).toHaveLength(1);
});
