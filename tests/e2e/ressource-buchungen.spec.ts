/**
 * Ressource-Buchungen (Admin): Mehrfachauswahl. Testbuchungen einer Ressource, die es in Prismic
 * nicht gibt, werden direkt im Store angelegt und am Ende entfernt (Name «Test E2E»).
 */
import { expect, test } from '@playwright/test';
import { deleteFromStore, login, readFromStore, writeToStore } from './helpers';

const RUN = Date.now().toString(36);
const UID = `test-e2e-${RUN}`;
const isTest = (r: Record<string, unknown>) => String(r.name ?? '').startsWith('Test E2E');

test.afterAll(async () => {
	await deleteFromStore('ressource_buchungen', isTest);
});

test('R1: Bestätigen (übersprungen), Schritt voraus/zurück, Löschen', async ({ browser }) => {
	test.setTimeout(180_000);
	await deleteFromStore('ressource_buchungen', isTest);
	const von = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
	const bis = new Date(Date.now() + 33 * 864e5).toISOString().slice(0, 10);
	const statuses = ['pending', 'pending', 'confirmed'];
	const ids: string[] = [];
	for (const [i, status] of statuses.entries()) {
		const id = `${UID}/${Date.now()}_${i}`;
		ids.push(id);
		await writeToStore('ressource_buchungen', id, {
			id,
			referenz: `E2E${i}`,
			ressourceUid: UID,
			ressourceName: 'Test E2E Ressource',
			von,
			bis,
			personen: 2,
			zimmerauswahl: [],
			preisCHF: 300,
			bookedAt: new Date().toISOString(),
			status,
			name: `Test E2E ${RUN} ${i + 1}`,
			email: `test-e2e-${RUN}-${i}@example.com`
		});
	}
	const status = async () =>
		(await readFromStore('ressource_buchungen', (r) => ids.includes(String(r.id))))
			.sort((a, b) => String(a.id).localeCompare(String(b.id)))
			.map((r) => r.status);

	const admin = await login(browser);
	const open = async () => {
		const response = await admin.goto('/admin/ressource-buchungen');
		test.skip(!response?.ok(), 'Ressourcenbuchung im Plan nicht aktiv');
		await admin.waitForLoadState('networkidle');
	};
	const section = admin.locator('section.admin-card', {
		has: admin.locator('h2', { hasText: UID })
	});
	const bulk = admin.locator('form.admin-bulk');
	/** «Alle auswählen» of the test resource, then the action (dialogs accepted by login()) */
	const run = async (action: string) => {
		await open();
		await expect(async () => {
			const all = section.getByLabel('Alle Buchungen dieser Ressource auswählen');
			if (!(await all.isChecked())) await all.click();
			await expect(bulk).toContainText('3 ausgewählt', { timeout: 1000 });
		}).toPass({ timeout: 20_000 });
		await bulk.locator('select').selectOption(action);
		await bulk.getByRole('button', { name: 'Ausführen' }).click();
		await admin.waitForLoadState('networkidle');
	};

	await run('bestaetigen');
	await expect(admin.locator('.admin-notice-ok')).toContainText('Bestätigt: 2 · Übersprungen: 1');
	expect(await status()).toEqual(['confirmed', 'confirmed', 'confirmed']);

	await run('voraus');
	await expect(admin.locator('.admin-notice-ok')).toContainText('Einen Schritt voraus: 3');
	expect(await status()).toEqual(['checked_in', 'checked_in', 'checked_in']);

	await run('zurueck');
	await expect(admin.locator('.admin-notice-ok')).toContainText('Einen Schritt zurück: 3');
	expect(await status()).toEqual(['confirmed', 'confirmed', 'confirmed']);

	await run('delete');
	await expect(admin.locator('.admin-notice-ok')).toContainText('Gelöscht: 3');
	await expect(section).toHaveCount(0);
	expect(await status()).toEqual([]);
	await admin.close();
});
