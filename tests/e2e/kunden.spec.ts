/**
 * Kunden (Admin): Mehrfachauswahl. Testkunden werden direkt im Store angelegt und am Ende
 * entfernt (alles mit «Test E2E»).
 */
import { expect, test } from '@playwright/test';
import { deleteFromStore, login, readFromStore, writeToStore } from './helpers';

const RUN = Date.now().toString(36);
const NAME = `Test E2E ${RUN}`;
const isTest = (r: Record<string, unknown>) => String(r.vorname ?? '').startsWith('Test E2E');

test.afterAll(async () => {
	await deleteFromStore('kunden', isTest);
});

test('K1/K2: Mehrfachauswahl mit Shift-Bereich – Sprache, «Hat ein Paket», Löschen', async ({
	browser
}) => {
	test.setTimeout(180_000);
	await deleteFromStore('kunden', isTest);
	const ids = ['a', 'b', 'c'].map((x) => `${Date.now()}_e2e_${RUN}_${x}`);
	for (const [i, id] of ids.entries()) {
		await writeToStore('kunden', id, {
			id,
			date: new Date().toISOString(),
			paymentMethod: 'manuell',
			vorname: NAME,
			nachname: `Kunde ${i + 1}`,
			email: `test-e2e-${RUN}-${i}@example.com`
		});
	}
	const records = () => readFromStore('kunden', (r) => ids.includes(String(r.id)));

	const admin = await login(browser);
	const open = async () => {
		const response = await admin.goto('/admin/kunden');
		test.skip(!response?.ok(), 'Kundenverwaltung im Plan nicht aktiv');
		await admin.waitForLoadState('networkidle');
	};
	const rows = () => admin.locator('tr', { hasText: NAME });
	const bulk = admin.locator('form.admin-bulk');
	const box = (i: number) => rows().nth(i).getByRole('checkbox', { name: 'Auswählen' });
	/**
	 * Ticks the first test customer, Shift+click on the last selects the one in between (K2),
	 * then runs the action (dialogs are accepted by login())
	 */
	const run = async (action: string) => {
		await open();
		await expect(rows()).toHaveCount(3);
		await box(0).click();
		await box(2).click({ modifiers: ['Shift'] });
		await expect(box(1)).toBeChecked();
		await expect(bulk).toContainText('3 ausgewählt');
		await bulk.locator('select').selectOption(action);
		await bulk.getByRole('button', { name: 'Ausführen' }).click();
		await admin.waitForLoadState('networkidle');
	};

	// Language: first non-master language if there is one, else «–»
	await open();
	const langs = await bulk
		.locator('select option')
		.evaluateAll((options) =>
			options.map((o) => (o as HTMLOptionElement).value).filter((v) => v.startsWith('lang:'))
		);
	const lang = langs[1] ?? 'lang:';
	await run(lang);
	await expect(admin.locator('.admin-notice-ok')).toContainText('Sprache gesetzt: 3');
	expect((await records()).map((r) => r.lang ?? '')).toEqual(
		Array(3).fill(lang.slice('lang:'.length))
	);

	// «Hat ein Paket» (only with online shop)
	if (await bulk.locator('option[value="package:on"]').count()) {
		await run('package:on');
		await expect(admin.locator('.admin-notice-ok')).toContainText('«Hat ein Paket» gesetzt: 3');
		expect((await records()).every((r) => r.hasPackage === true)).toBe(true);
	}

	await run('delete');
	await expect(admin.locator('.admin-notice-ok')).toContainText('Kunden gelöscht: 3');
	await open();
	await expect(rows()).toHaveCount(0);
	expect(await records()).toHaveLength(0);
	await admin.close();
});
