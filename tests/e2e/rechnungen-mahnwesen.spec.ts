/**
 * Testplan Terminbuchung F9: Mahnwesen. Erwartet in klapweb (veröffentlicht) Einstellungen ›
 * Rechnungen «Automatisch mahnen» an (Fristen Standard 10 Tage).
 * Achtung: mahnt beim Öffnen von /admin/rechnungen alle fälligen Rechnungen des Test-Speichers.
 */
import { expect, test } from '@playwright/test';
import {
	body,
	deleteFromStore,
	isTo,
	login,
	readFromStore,
	waitForMails,
	writeToStore
} from './helpers';

const RUN = Date.now().toString(36);
const EMAIL = `test-e2e-${RUN}-mahnung@example.com`;
const NUMBER = `INV-E2E-${RUN}`;

test('F9: überfällige Rechnung → Mahnung mit PDF, Status «gemahnt», einmal pro Stufe', async ({
	browser
}) => {
	test.setTimeout(300_000);
	const startedAt = new Date().toISOString();
	const id = `${Date.now()}_e2e_${RUN}`;
	const date = new Date(Date.now() - 60 * 864e5).toISOString();
	await writeToStore('manuelle_rechnungen', id, {
		id,
		invoiceNumber: NUMBER,
		date,
		status: 'gesendet',
		paymentStatus: 'offen',
		paymentMethod: 'rechnung',
		source: 'admin',
		vorname: 'Test E2E',
		nachname: RUN,
		email: EMAIL,
		adresse: 'Teststrasse 1',
		plz: '8000',
		ort: 'Zürich',
		land: 'Schweiz',
		items: [{ description: 'Test E2E Leistung', quantity: 1, unitPrice: 100 }],
		currency: 'CHF',
		total: 100
	});
	const admin = await login(browser);
	try {
		// opening the invoices runs the dunning
		await admin.goto('/admin/rechnungen');
		await admin.waitForLoadState('networkidle');
		const [mail] = await waitForMails(startedAt, isTo(EMAIL));
		expect(body(mail)).toContain(NUMBER);
		expect(mail.attachments?.some((a) => a.filename.endsWith('.pdf') && a.size > 1000)).toBe(true);

		const [record] = await readFromStore('manuelle_rechnungen', (r) => r.id === id);
		expect(record.paymentStatus).toBe('gemahnt');
		const dunning = record.dunning as { level: number; dueDate: string; sent: boolean }[];
		expect(dunning).toHaveLength(1);
		expect(dunning[0]).toMatchObject({ level: 1, sent: true });
		await admin.reload();
		await admin.waitForLoadState('networkidle');
		await expect(admin.locator('tr', { hasText: NUMBER })).toContainText('1. Mahnung');

		// opening again: new deadline not reached → no second reminder
		await admin.goto('/admin/rechnungen');
		await admin.waitForLoadState('networkidle');
		await admin.waitForTimeout(3000);
		expect((await waitForMails(startedAt, isTo(EMAIL))).length).toBe(1);
	} finally {
		await deleteFromStore('manuelle_rechnungen', (r) => r.id === id);
		await admin.close();
	}
});
