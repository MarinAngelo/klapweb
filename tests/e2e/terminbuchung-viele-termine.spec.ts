/**
 * Testplan Terminbuchung H7: viele Termine. Erwartet in klapweb (veröffentlicht) den Arbeitstag
 * «Test E2E viele Termine» (UID test-e2e-viele-termine, liegt abgeschaltet in klapweb): vor dem
 * Lauf «Datum» = morgen, «Wiederholung» Täglich, «Wiederholen bis» = in 3 Monaten setzen
 * (08:00–20:00, Intervall 15 min, «Massage 60 Minuten», rund 4000 Termine), danach wieder auf
 * einen Tag in der Vergangenheit. Misst die Ladezeiten von Formular und Terminverwaltung
 * (Dev-Server, deshalb grosszügige Grenzen) und gibt sie aus.
 */
import { expect, test } from '@playwright/test';
import { login, zurichIn } from './helpers';

const OFFER_TITLE = 'Massage 60 Minuten';
const LIMIT_MS = 8000;
/** Admin loads only the first 4 weeks of free slots (before: all, 3–5 s, once 12 s) */
const ADMIN_LIMIT_MS = 5000;

test('H7: Formular und Terminverwaltung laden mit ~4000 Terminen flüssig', async ({
	browser,
	page
}) => {
	test.setTimeout(300_000);
	// warm up (first request compiles the route in the dev server)
	await page.goto('/termin-buchung');
	await page.waitForLoadState('networkidle');

	let t = Date.now();
	await page.goto('/termin-buchung');
	await page.waitForLoadState('networkidle');
	const offerBtn = page.getByRole('button', { name: new RegExp(OFFER_TITLE) });
	if (await offerBtn.count()) await offerBtn.first().click();
	const day = zurichIn(30 * 24 * 60);
	await page.getByRole('button', { name: new RegExp(day.label) }).click();
	await expect(page.getByRole('radio', { name: /19:00/ })).toBeVisible();
	const form = Date.now() - t;

	// switching days stays fast
	t = Date.now();
	const next = zurichIn(31 * 24 * 60);
	await page.getByRole('button', { name: 'Tag ändern' }).click();
	await page.getByRole('button', { name: new RegExp(next.label) }).click();
	await expect(page.getByRole('radio', { name: /08:15/ })).toBeVisible();
	const switchDay = Date.now() - t;

	const admin = await login(browser);
	await admin.goto('/admin/buchungen');
	await admin.waitForLoadState('networkidle');
	t = Date.now();
	await admin.goto('/admin/buchungen');
	await admin.waitForLoadState('networkidle');
	await expect(admin.getByRole('heading', { name: /Freie Termine/ })).toBeVisible();
	const free = admin.locator('section.admin-card', {
		has: admin.locator('h2', { hasText: 'Freie Termine' })
	});
	const rows = await free.locator('tr[data-slot-date]').count();
	const adminMs = Date.now() - t;
	// «Freie Termine (3960 · 1300 geladen)»: total of all free slots, rows of the first block
	const total = Number((await free.locator('h2').innerText()).match(/\((\d+)/)?.[1]);
	// Scrolling to the end loads the next block
	await free.getByRole('button', { name: 'Weitere Termine laden' }).scrollIntoViewIfNeeded();
	await expect(async () => {
		expect(await free.locator('tr[data-slot-date]').count()).toBeGreaterThan(rows);
	}).toPass({ timeout: 10_000 });
	await admin.close();

	console.log(
		`H7: Formular ${form} ms, Tageswechsel ${switchDay} ms, Admin ${adminMs} ms (${rows} von ${total} Zeilen)`
	);
	expect(total).toBeGreaterThan(3000);
	expect(rows).toBeLessThan(total);
	expect(form).toBeLessThan(LIMIT_MS);
	expect(switchDay).toBeLessThan(1000);
	expect(adminMs).toBeLessThan(ADMIN_LIMIT_MS);
});
