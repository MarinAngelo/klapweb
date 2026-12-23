/**
 * Event-Anmeldungen (Admin): Mehrfachauswahl über mehrere Events. Testanmeldungen werden direkt
 * im Store angelegt (Events, die es in Prismic nicht gibt) und am Ende entfernt.
 */
import { expect, test } from '@playwright/test';
import { deleteFromStore, login, readFromStore, writeToStore } from './helpers';

const RUN = Date.now().toString(36);
const isTest = (r: Record<string, unknown>) => String(r.vorname ?? '').startsWith('Test E2E');

test.afterAll(async () => {
	await deleteFromStore('event-registrations', isTest);
});

test('V1: «Alle auswählen» pro Event, Auswahl über zwei Events, Löschen', async ({ browser }) => {
	test.setTimeout(180_000);
	await deleteFromStore('event-registrations', isTest);
	const events = [`Test E2E Event A ${RUN}`, `Test E2E Event B ${RUN}`];
	const ids: string[] = [];
	for (const [i, label] of [events[0], events[0], events[1]].entries()) {
		const id = `${Date.now()}_e2e_${RUN}_${i}`;
		ids.push(id);
		await writeToStore('event-registrations', id, {
			id,
			eventUid: `test-e2e-${RUN}-${label.endsWith(`A ${RUN}`) ? 'a' : 'b'}`,
			eventLabel: label,
			date: new Date().toISOString(),
			vorname: 'Test E2E',
			nachname: `${RUN} ${i + 1}`,
			email: `test-e2e-${RUN}-${i}@example.com`,
			firma: null,
			paymentMethod: 'bar',
			amount: 10,
			currency: 'CHF',
			invoiceNumber: `INV-E2E-${RUN}-${i}`
		});
	}

	const admin = await login(browser);
	const response = await admin.goto('/admin/event-anmeldungen');
	test.skip(!response?.ok(), 'Event-Anmeldungen im Plan nicht aktiv');
	await admin.waitForLoadState('networkidle');
	const section = (label: string) =>
		admin.locator('section.admin-card', { has: admin.locator('h2', { hasText: label }) });
	const bulk = admin.locator('form.admin-bulk');

	// «Alle auswählen» of event A selects its two rows, then one row of event B
	await expect(async () => {
		const all = section(events[0]).getByLabel('Alle Anmeldungen dieses Events auswählen');
		if (!(await all.isChecked())) await all.click();
		await expect(bulk).toContainText('2 ausgewählt', { timeout: 1000 });
	}).toPass({ timeout: 20_000 });
	await section(events[1]).getByRole('checkbox', { name: 'Auswählen', exact: true }).click();
	await expect(bulk).toContainText('3 ausgewählt');
	// unticking event B's header removes only its row
	await section(events[1]).getByLabel('Alle Anmeldungen dieses Events auswählen').click();
	await expect(bulk).toContainText('2 ausgewählt');
	await section(events[1]).getByRole('checkbox', { name: 'Auswählen', exact: true }).click();

	await bulk.locator('select').selectOption('delete');
	await bulk.getByRole('button', { name: 'Ausführen' }).click(); // dialog accepted by login()
	await expect(admin.locator('.admin-notice-ok')).toContainText('Anmeldungen gelöscht: 3');
	await expect(section(events[0])).toHaveCount(0);
	await expect(section(events[1])).toHaveCount(0);
	expect(
		await readFromStore('event-registrations', (r) => ids.includes(String(r.id)))
	).toHaveLength(0);
	await admin.close();
});
