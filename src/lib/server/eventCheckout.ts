/**
 * Event tickets in the checkout: everything that decides price, texts and mail recipients comes
 * from the event document in Prismic. The browser only sends the UID of the event and, for a
 * price range, the chosen price. Never accept title, amount or an e-mail address from the request:
 * the endpoint is public and would send mails with foreign content to any address.
 * Used by the order summary (display) and /api/invoice (binding).
 */

export interface EventCheckout {
	uid: string;
	title: string;
	/** Ticket price in the base currency (null = on request) */
	price: number | null;
	/** Price range: the visitor chooses a price from `price` to `priceMax` */
	priceMax: number | null;
	additionalCost: number | null;
	additionalCostLabel: string | null;
	paymentMethods: { rechnung: boolean; bar: boolean };
	managerEmail: string | null;
}

const amount = (v: unknown): number | null => (typeof v === 'number' && v >= 0 ? v : null);
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim()) || null;

export function readEventCheckout(uid: string, d: Record<string, unknown>): EventCheckout {
	const from = amount(d.ticket_price_chf);
	const to = amount(d.ticket_price_chf_range) || null;
	return {
		uid,
		title: text(d.title) ?? uid,
		// Only «bis» filled in: fixed price
		price: from ?? to,
		priceMax: from !== null && to !== null && to > from ? to : null,
		additionalCost: amount(d.additional_costs_chf) || null,
		additionalCostLabel: text(d.additional_costs_label),
		paymentMethods: {
			rechnung: d.payment_rechnung_enabled !== false,
			bar: d.payment_bar_enabled !== false
		},
		managerEmail: text(d.event_manager_email)
	};
}

/** Ticket price to charge; `undefined` = the chosen price is missing or outside the range */
export function eventTicketPrice(event: EventCheckout, chosen: unknown): number | null | undefined {
	if (event.price === null || event.priceMax === null) return event.price;
	if (typeof chosen !== 'number' || !Number.isFinite(chosen)) return undefined;
	const price = Math.round(chosen * 100) / 100;
	return price >= event.price && price <= event.priceMax ? price : undefined;
}
