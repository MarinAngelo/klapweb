/**
 * Invoices of appointment bookings — sent after the appointment has ended
 * (setting «Rechnungsstellung», offers with «Preis»).
 *
 * The booking stores `invoicePending` + price + billing address; this job issues the invoice
 * via the invoice module and e-mails it. Called hourly by netlify/functions/termin-rechnungen.ts
 * (→ /api/cron/termin-rechnungen) and when the admin «Terminverwaltung» is opened.
 */
import { listBookings, updateBooking, type BookingRecord } from '$lib/server/bookings';
import { createInvoice, loadInvoiceSettings, sendInvoiceMail } from '$lib/server/invoicing';
import { bookingInvoiceMail } from '$lib/server/bookingMails';
import { getTextStyle } from '$lib/server/mailFrom';
import { createClient } from '$lib/prismicio';
import { loadMailTheme } from '$lib/mailLayout.js';
import { formatDateWithWeekday, SITE_TIME_ZONE, zonedTimeToUtc } from '$lib/utils/formatDate';

/** End of the appointment (without buffer); start when there is no end time */
function appointmentEnd(booking: BookingRecord): number {
	const zone = booking.zeitzone || SITE_TIME_ZONE;
	return zonedTimeToUtc(booking.datum, booking.endzeit || booking.uhrzeit || '23:59', zone);
}

const splitName = (name = '') => {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	return parts.length > 1
		? { vorname: parts.slice(0, -1).join(' '), nachname: parts[parts.length - 1] }
		: { vorname: parts[0] ?? '', nachname: '' };
};

/** Offer at its price; with a discount code: original price + discount line (like the shop) */
export function bookingInvoiceItems(booking: BookingRecord, dateLabel: string) {
	const description = `${booking.titel} – ${dateLabel}`;
	const before = booking.priceBeforeDiscount;
	if (!booking.discountCode || !before) {
		return [{ description, quantity: 1, unitPrice: booking.price! }];
	}
	return [
		{ description, quantity: 1, unitPrice: before },
		{
			description: `Rabatt ${booking.discountCode} (-${booking.discountPercent}%)`,
			quantity: 1,
			unitPrice: -Math.round((before - booking.price!) * 100) / 100
		}
	];
}

/** Issues and sends all due booking invoices; returns the invoice numbers created */
export async function sendDueBookingInvoices(now = Date.now()): Promise<string[]> {
	const due = (await listBookings()).filter(
		(b) => b.invoicePending && b.price && b.datum && appointmentEnd(b) <= now
	);
	if (!due.length) return [];

	const settings = await loadInvoiceSettings();
	const style = await getTextStyle();
	// Customer mail in the page colours
	const theme = await loadMailTheme(createClient()).catch(() => null);
	const created: string[] = [];
	for (const booking of due) {
		// Claim first: a parallel run (cron + admin page) must not invoice twice
		await updateBooking(booking.terminId, { invoicePending: false });
		try {
			const dateLabel = formatDateWithWeekday(
				booking.datum,
				booking.uhrzeit || null,
				'de-CH',
				'long'
			);
			const invoice = await createInvoice({
				source: 'terminbuchung',
				relatedId: booking.terminId,
				recipient: {
					...splitName(booking.name),
					email: booking.email,
					tel: booking.telefon,
					...booking.invoiceAddress
				},
				items: bookingInvoiceItems(booking, dateLabel),
				settings
			});
			await updateBooking(booking.terminId, { invoiceNumber: invoice.invoiceNumber });
			created.push(invoice.invoiceNumber);
			if (booking.email) {
				await sendInvoiceMail({
					id: invoice.id,
					invoiceNumber: invoice.invoiceNumber,
					pdf: invoice.pdf,
					to: booking.email,
					...bookingInvoiceMail({
						titel: booking.titel,
						dateLabel,
						name: booking.name,
						style,
						theme,
						invoiceNumber: invoice.invoiceNumber,
						companyName: settings.name
					})
				});
			}
		} catch (e) {
			console.error(`Rechnung zur Buchung ${booking.terminId} fehlgeschlagen:`, e);
			// Next run tries again
			await updateBooking(booking.terminId, { invoicePending: true }).catch(() => {});
		}
	}
	return created;
}
