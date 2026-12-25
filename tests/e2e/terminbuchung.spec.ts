/**
 * Testplan Terminbuchung, Ebene 2: Ablauf im Browser gegen den Test-Server (Port 5179,
 * Prismic-Repo klapweb, Mails nur in MAIL_CAPTURE_DIR). Testtermine werden über
 * «+ Termin hinzufügen» angelegt und am Ende samt Buchungen und Testkunden entfernt.
 */
import { expect, test, type Page } from '@playwright/test';
import {
	bookViaApi as book,
	deleteCustomers,
	deleteFromStore,
	deletePastTestBookings,
	isTo,
	login,
	mails as capturedMails,
	terminverwaltung,
	waitForMails as waitFor,
	type Mail
} from './helpers';

test.describe.configure({ mode: 'serial' });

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
	block: '16:00',
	pair: '18:00', // two offers at the same time (A5)
	konto: '20:00', // customer account (G1–G3)
	bulkA: '04:00', // bulk actions (E16)
	bulkB: '22:00'
} as const;
const OFFER_90 = 'massage-90-minuten';
const KONTO_EMAIL = `test-e2e-${RUN}-konto@example.com`;
const KONTO_PASSWORD = `Test-E2E-${RUN}-pw`;

const startedAt = new Date().toISOString();
let admin: Page;
let tv: ReturnType<typeof terminverwaltung>;

const mails = () => capturedMails(startedAt);
const toList = (m: Mail) => (Array.isArray(m.to) ? m.to : [m.to]).map((a) => a.toLowerCase());
const mailsTo = (addr: string) => mails().filter(isTo(addr));
const waitForMails = (filter: (m: Mail) => boolean, n = 1) => waitFor(startedAt, filter, n);

const openAdmin = () => tv.open();
const freeRow = (time: string) => tv.freeRow(DATE_LABEL, time);
const blockedRow = (time: string) => tv.blockedRow(DATE_LABEL, time);
const bookedRow = (name = NAME) => tv.bookedRow(name);
const slotId = (time: string) => tv.slotId(DATE_LABEL, time);
const bookViaApi = (page: Page, terminId: string, email = EMAIL, name = NAME) =>
	book(page, { terminId, email, name });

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
	await tv.cleanup(
		'Test E2E',
		Object.values(T).map((time) => ({ label: DATE_LABEL, time }))
	);
	await deletePastTestBookings('Test E2E');
	await deleteCustomers(admin, /test-e2e-\w+(-\w+)?@example\.com/i);
	// Customer accounts (G1–G3)
	await deleteFromStore('users', (u) => /^test-e2e-/.test(String(u.email ?? '')));
}

test.beforeAll(async ({ browser }) => {
	test.setTimeout(300_000);
	admin = await login(browser);
	tv = terminverwaltung(admin);
	await cleanup();
	for (const time of Object.values(T)) {
		await tv.addSlot(DATE, time, time === T.pair ? [OFFER, OFFER_90] : OFFER);
		await expect(freeRow(time)).toHaveCount(time === T.pair ? 2 : 1);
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

test('B1/B3/B5/B6/B7/B11: Buchung über das Formular', async ({ page }) => {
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
	expect(await summary.locator('a').count()).toBeGreaterThan(0);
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
	// B5: without «Zusätzliche Bestätigung» only the AGB checkbox
	await expect(boxes).toHaveCount(1);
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
	await expect(page.locator('main')).toContainText('bereits storniert');
});

test('C7: leere Begrüssung/Verabschiedung → Standardtexte in Sie-Form', async () => {
	const [mail] = await waitForMails(
		(m) => isTo(EMAIL)(m) && /Stornierung bestätigt/.test(m.subject)
	);
	const text = `${mail.text ?? ''}\n${mail.html ?? ''}`;
	expect(text).toContain('Guten Tag');
	expect(text).toContain('Freundliche Grüsse');
	expect(text).toContain('Ihre Buchung wurde erfolgreich storniert.');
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

test('D11/D12: verfälschter Storno-Link, alter Link leitet um', async ({ page }) => {
	const mail = mailsTo(EMAIL)
		.filter((m) => (m.text ?? '').includes('termin-stornieren') && (m.text ?? '').includes(T.admin))
		.at(-1)!;
	const url = new URL((mail.text ?? '').match(/https?:\/\/\S*termin-stornieren\?\S+/)![0]);

	// D11: token changed → message, booking stays
	const bad = new URL(url);
	bad.searchParams.set('t', 'falsch');
	const res = await page.goto(bad.pathname + bad.search);
	expect(res?.status()).toBeLessThan(500);
	await expect(page.locator('main')).toContainText('Der Stornierungs-Link ist ungültig.');

	// D12: old link /api/storniere-termin → cancellation page (no cancellation)
	await page.goto(`/api/storniere-termin${url.search}`);
	await expect(page).toHaveURL(/\/termin-stornieren\?/);
	await expect(page.getByRole('button', { name: /stornieren/i })).toBeVisible();
	await openAdmin();
	await expect(bookedRow(`${NAME} Admin`)).toHaveCount(1);
});

test('E1/E5: gebuchte Termine nach Zeit sortiert, Tooltips erklären Absagen/Löschen', async () => {
	await openAdmin();
	const rows = tv.section('Gebuchte Termine').locator('tbody tr');
	const texts = await rows.allInnerTexts();
	const iAdmin = texts.findIndex((t) => t.includes(`${NAME} Admin`));
	const iLater = texts.findIndex((t) => t.includes(DATE_LABEL) && t.includes(`${T.cancel}–`));
	expect(iAdmin).toBeGreaterThanOrEqual(0);
	expect(iLater).toBeGreaterThan(iAdmin);

	const row = bookedRow(`${NAME} Admin`);
	await expect(row.getByRole('button', { name: 'Absagen' })).toHaveAttribute('title', /E-Mail/);
	await expect(row.getByRole('button', { name: 'Löschen' })).toHaveAttribute(
		'title',
		/ohne E-Mail/
	);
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
	const bulk = tv.section('Freie Termine').locator('form.admin-bulk');
	const first = freeRow(T.online).locator('input[name="slotId"]');
	// first click only counts once the page is hydrated
	await expect(async () => {
		if (!(await first.isChecked())) await first.click();
		await expect(bulk).toContainText('1 ausgewählt', { timeout: 1000 });
	}).toPass({ timeout: 20_000 });
	await freeRow(T.block)
		.locator('input[name="slotId"]')
		.click({ modifiers: ['Shift'] });
	for (const time of [T.online, T.noMail, T.remove, T.block]) {
		await expect(freeRow(time).locator('input[name="slotId"]')).toBeChecked();
	}
	await expect(bulk).toContainText('4 ausgewählt');
	await openAdmin(); // leave the selection without blocking
});

test('E8: Bereich auswählen ohne Shift (Handy)', async () => {
	await openAdmin();
	const mode = tv
		.section('Freie Termine')
		.getByRole('button', { name: /Bereich auswählen|Auswahlmodus beenden/ });
	await expect(async () => {
		if ((await mode.innerText()).includes('Bereich auswählen')) await mode.click();
		await expect(mode).toHaveText('Auswahlmodus beenden', { timeout: 1000 });
	}).toPass({ timeout: 20_000 });
	await freeRow(T.online).locator('input[name="slotId"]').click();
	await freeRow(T.block).locator('input[name="slotId"]').click();
	for (const time of [T.online, T.noMail, T.remove, T.block]) {
		await expect(freeRow(time).locator('input[name="slotId"]')).toBeChecked();
	}
	await expect(mode).toHaveText('Bereich auswählen'); // mode ends
	await openAdmin();
});

test('E9: Filter + «Alle» wählt nur Sichtbares, Filterwechsel leert die Auswahl', async () => {
	await openAdmin();
	const bulk = tv.section('Freie Termine').locator('form.admin-bulk');
	const title = admin.getByLabel('Nach Titel filtern');
	await expect(async () => {
		await admin.getByLabel('Nach Datum filtern').fill(DATE);
		await title.selectOption('Massage 90 Minuten');
		await expect(tv.section('Freie Termine').locator('tr[data-slot-date]')).toHaveCount(1, {
			timeout: 1000
		});
	}).toPass({ timeout: 20_000 });
	await admin.getByLabel('Alle freien Termine auswählen').check();
	await expect(bulk).toContainText('1 ausgewählt');
	await title.selectOption('');
	await expect(bulk).toContainText('0 ausgewählt');
	await openAdmin();
});

test('A5: zwei Angebote zur selben Zeit – nach Buchung des einen ist das andere gesperrt', async ({
	page
}) => {
	await openAdmin();
	const id = async (title: string) =>
		(await freeRow(T.pair)
			.filter({ hasText: title })
			.locator('input[name="slotId"]')
			.getAttribute('value'))!;
	const id60 = await id(OFFER_TITLE);
	const id90 = await id('Massage 90 Minuten');
	await page.goto('/');
	expect((await bookViaApi(page, id60, EMAIL, `${NAME} Paar`)).status).toBe(200);
	expect((await bookViaApi(page, id90, EMAIL, `${NAME} Paar`)).status).toBe(409);
});

test('G1/G2/G3: Termine im Kundenkonto', async ({ browser }) => {
	const ctx = await browser.newContext();
	const page = await ctx.newPage();
	// Register, then set the password via the link from the captured mail (confirms the address)
	await page.goto('/konto/registrierung');
	await page.waitForLoadState('networkidle');
	await page.fill('#name', `${NAME} Konto`);
	await page.fill('#email', KONTO_EMAIL);
	await page.locator('button[type="submit"]').last().click();
	await expect(page.locator('main')).toContainText('E-Mail gesendet');
	const [verify] = await waitForMails(isTo(KONTO_EMAIL));
	const link = new URL((verify.text ?? '').match(/https?:\/\/\S*passwort-reset\?token=\S+/)![0]);
	await page.goto(link.pathname + link.search);
	await page.waitForLoadState('networkidle');
	await page.fill('input[name="password"]', KONTO_PASSWORD);
	await page.fill('input[name="password_confirm"]', KONTO_PASSWORD);
	await page.locator('button[type="submit"]').first().click();
	await page.waitForURL('**/konto/passwort-reset?geaendert');
	await page.goto('/konto/anmelden');
	await page.waitForLoadState('networkidle');
	await page.fill('#email', KONTO_EMAIL);
	await page.fill('input[name="password"]', KONTO_PASSWORD);
	await page.locator('button[type="submit"]').first().click();
	await page.waitForURL(/\/konto$/);

	// G1: booking with the account e-mail
	expect((await bookViaApi(page, await slotId(T.konto), KONTO_EMAIL, `${NAME} Konto`)).status).toBe(
		200
	);
	await page.goto('/konto');
	await expect(page.locator('main')).toContainText(/1\s*bevorstehender Termin/);
	await page.goto('/konto/termine');
	const upcoming = page.locator('section', { hasText: 'Bevorstehende Termine' }).locator('li');
	// G2: bookings of other e-mail addresses (EMAIL) are not listed
	await expect(upcoming).toHaveCount(1);
	await expect(upcoming).toContainText(OFFER_TITLE);

	// G3: cancelled by the operator → gone from the account
	await openAdmin();
	await bookedRow(`${NAME} Konto`).getByRole('button', { name: 'Absagen' }).click();
	await admin.waitForLoadState('networkidle');
	await page.reload();
	await expect(upcoming).toHaveCount(0);
	await ctx.close();
});

test('E16: Mehrfachauswahl – absagen, freigeben, sperren, löschen', async ({ page }) => {
	const bulkName = `${NAME} Bulk`;
	const emailA = `test-e2e-${RUN}-bulka@example.com`;
	const emailB = `test-e2e-${RUN}-bulkb@example.com`;
	const ids = [await slotId(T.bulkA), await slotId(T.bulkB)];
	const bookBoth = async () => {
		await page.goto('/');
		expect(
			(await book(page, { terminId: ids[0], email: emailA, name: `${bulkName} A` })).status
		).toBe(200);
		expect(
			(await book(page, { terminId: ids[1], email: emailB, name: `${bulkName} B` })).status
		).toBe(200);
		await openAdmin();
		await expect(bookedRow(bulkName)).toHaveCount(2);
	};
	/** Ticks the rows, chooses the action and runs it (dialogs are accepted by login()) */
	const runBulk = async (
		sectionTitle: string,
		rows: ReturnType<Page['locator']>,
		action: string
	) => {
		for (const row of await rows.all()) await row.getByRole('checkbox').check();
		const bulk = tv.section(sectionTitle).locator('form.admin-bulk');
		await bulk.locator('select').selectOption(action);
		await bulk.getByRole('button', { name: 'Ausführen' }).click();
		await admin.waitForLoadState('networkidle');
	};
	const blocked = () =>
		tv
			.section('Gesperrte Termine')
			.locator('tr', { hasText: DATE_LABEL })
			.filter({
				hasText: new RegExp(`${T.bulkA}–|${T.bulkB}–`)
			});

	// Absagen: both customers get a mail, both slots blocked
	await bookBoth();
	const before = mails().length;
	await runBulk('Gebuchte Termine', bookedRow(bulkName), 'absagen');
	await expect(admin.locator('.admin-notice-ok')).toContainText(
		'Termine abgesagt: 2, davon mit E-Mail: 2'
	);
	await openAdmin();
	await expect(bookedRow(bulkName)).toHaveCount(0);
	await expect(blocked()).toHaveCount(2);
	await waitForMails((m) => isTo(emailA)(m) || isTo(emailB)(m), 2);
	expect(
		mails()
			.slice(before)
			.filter((m) => isTo(emailA)(m) || isTo(emailB)(m))
	).toHaveLength(2);

	// Freigeben: both slots bookable again
	const details = tv.section('Gesperrte Termine').locator('details');
	if ((await details.getAttribute('open')) === null) await details.locator('summary').click();
	await runBulk('Gesperrte Termine', blocked(), 'uncancel');
	await expect(admin.locator('.admin-notice-ok')).toContainText('Termine freigegeben: 2');
	await openAdmin();
	await expect(blocked()).toHaveCount(0);
	await expect(freeRow(T.bulkA)).toHaveCount(1);
	await expect(freeRow(T.bulkB)).toHaveCount(1);

	// Sperren (Freie Termine): both blocked, then released again for the next step
	const freeDetails = tv.section('Freie Termine').locator('details').first();
	if ((await freeDetails.getAttribute('open')) === null)
		await freeDetails.locator('summary').click();
	await runBulk(
		'Freie Termine',
		tv
			.section('Freie Termine')
			.locator('tr', { hasText: DATE_LABEL })
			.filter({
				hasText: new RegExp(`${T.bulkA}–|${T.bulkB}–`)
			}),
		'cancel'
	);
	await expect(admin.locator('.admin-notice-ok')).toContainText('Termine gesperrt: 2');
	await openAdmin();
	await expect(blocked()).toHaveCount(2);
	if ((await details.getAttribute('open')) === null) await details.locator('summary').click();
	await runBulk('Gesperrte Termine', blocked(), 'uncancel');
	await openAdmin();
	await expect(freeRow(T.bulkA)).toHaveCount(1);

	// Löschen: silently, slots free again, no mail to the customers
	await bookBoth();
	const beforeDelete = mails().filter((m) => isTo(emailA)(m) || isTo(emailB)(m)).length;
	await runBulk('Gebuchte Termine', bookedRow(bulkName), 'delete');
	await expect(admin.locator('.admin-notice-ok')).toContainText('Buchungen gelöscht: 2');
	await openAdmin();
	await expect(bookedRow(bulkName)).toHaveCount(0);
	await expect(freeRow(T.bulkA)).toHaveCount(1);
	await admin.waitForTimeout(3000);
	// only the booking confirmations of bookBoth(), nothing from the deletion
	expect(mails().filter((m) => isTo(emailA)(m) || isTo(emailB)(m)).length).toBe(beforeDelete);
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
