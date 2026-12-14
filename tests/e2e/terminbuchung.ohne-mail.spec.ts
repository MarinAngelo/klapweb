/**
 * Testplan Terminbuchung H9: ohne RESEND_API_KEY wird gebucht, aber keine Mail versendet.
 * Läuft nur mit `npx playwright test -c playwright.ohne-mail.config.ts` (eigener Server, Port 5180).
 */
import { expect, test } from '@playwright/test';
import {
	body,
	bookViaApi,
	deleteCustomers,
	login,
	mails,
	readFromStore,
	terminverwaltung,
	zurichIn
} from './helpers';

const RUN = Date.now().toString(36);
const NAME = `Test E2E ${RUN}`;
const EMAIL = `test-e2e-${RUN}-nomail@example.com`;
const slot = { ...zurichIn(13 * 24 * 60), time: '07:30' };

test('H9: ohne Mail-Schlüssel Buchung gespeichert, keine Mail, kein Fehler', async ({
	browser,
	page
}) => {
	test.setTimeout(300_000);
	const startedAt = new Date().toISOString();
	const admin = await login(browser);
	const tv = terminverwaltung(admin);
	try {
		await tv.addSlot(slot.date, slot.time, 'massage-60-minuten');
		await page.goto('/');
		const res = await bookViaApi(page, {
			terminId: await tv.slotId(slot.label, slot.time),
			name: NAME,
			email: EMAIL
		});
		expect(res.status).toBe(200);
		expect(res.body.ok).toBe(true);
		expect(await readFromStore('buchungen', (r) => r.email === EMAIL)).toHaveLength(1);
		await page.waitForTimeout(5000); // mails would be sent after the response
		// only mails of this booking (other test runs share the folder)
		expect(mails(startedAt).filter((m) => body(m).includes(NAME))).toHaveLength(0);
	} finally {
		await tv.cleanup('Test E2E', [{ label: slot.label, time: slot.time }]);
		await deleteCustomers(admin, /test-e2e-\w+(-\w+)?@example\.com/i);
		await admin.close();
	}
});
