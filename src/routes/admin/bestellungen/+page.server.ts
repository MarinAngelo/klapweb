import type { PageServerLoad, Actions } from './$types';
import { error, fail } from '@sveltejs/kit';
import { FEATURE_ECOMMERCE } from '$lib/server/features';
import {
	allowedStatuses,
	isFirstPackageOrder,
	loadFirstOrderContext,
	orderTotal,
	resendOrderMail,
	setOrderProject,
	setOrderStatus,
	ORDER_STATUSES,
	type OrderRecord,
	type OrderStatus
} from '$lib/server/orders';
import { listManualInvoices } from '$lib/server/invoices';

export const prerender = false;

/** Order intake: shop orders (store `bestellungen`) with order status and invoice */
export const load: PageServerLoad = async ({ url, fetch }) => {
	if (!FEATURE_ECOMMERCE) throw error(404, 'Nicht gefunden');

	const filter = url.searchParams.get('status') as OrderStatus | null;
	let orders: OrderRecord[] = [];
	let paymentById = new Map<string, string>();
	let loadError: string | null = null;
	/** First package orders → «Erledigt» opens the completion mail draft */
	let firstOrderIds = new Set<string>();
	try {
		const [ctx, invoices] = await Promise.all([loadFirstOrderContext(fetch), listManualInvoices()]);
		orders = ctx.all;
		firstOrderIds = new Set(
			ctx.all
				.filter((o) => isFirstPackageOrder(o, ctx.all, ctx.packages, ctx.customers))
				.map((o) => o.id)
		);
		paymentById = new Map(invoices.map((inv) => [inv.id, inv.paymentStatus]));
	} catch (e) {
		loadError = e instanceof Error ? e.message : String(e);
		console.error('Bestellungen laden fehlgeschlagen:', e);
	}

	const counts = Object.fromEntries(
		ORDER_STATUSES.map((s) => [s, orders.filter((o) => o.status === s).length])
	) as Record<OrderStatus, number>;
	const status = filter && ORDER_STATUSES.includes(filter) ? filter : null;

	return {
		orders: (status ? orders.filter((o) => o.status === status) : orders).map((o) => ({
			id: o.id,
			orderNumber: o.orderNumber,
			date: o.date,
			name: [o.recipient.vorname, o.recipient.nachname].filter(Boolean).join(' '),
			firma: o.recipient.firma ?? '',
			email: o.recipient.email ?? '',
			// As entered in the order: changes are not taken over into /admin/kunden automatically
			address: [
				o.recipient.adresse,
				[o.recipient.plz, o.recipient.ort].filter(Boolean).join(' '),
				o.recipient.land
			]
				.filter(Boolean)
				.join(', '),
			tel: o.recipient.tel ?? '',
			items: o.items
				.filter((i) => i.unitPrice >= 0)
				.map((i) => ({ description: i.description, quantity: i.quantity })),
			total: orderTotal(o),
			currency: o.currency,
			paymentMethod: o.paymentMethod,
			mailsSent: o.mailsSent ?? [],
			needsCompletion: firstOrderIds.has(o.id) && o.status !== 'erledigt',
			project: o.project ?? '',
			status: o.status,
			allowed: allowedStatuses(o),
			invoiceId: o.invoiceId ?? null,
			invoiceNumber: o.invoiceNumber ?? null,
			paymentStatus: o.invoiceId ? (paymentById.get(o.invoiceId) ?? null) : null
		})),
		total: orders.length,
		counts,
		status,
		loadError
	};
};

export const actions: Actions = {
	// Send the customer mail of a completed order again (edited draft, existing invoice attached)
	resend: async ({ request, fetch }) => {
		if (!FEATURE_ECOMMERCE) throw error(404, 'Nicht gefunden');
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const field = (name: string) => String(form.get(name) ?? '');
		if (!id || !field('subject').trim() || !field('text').trim()) {
			return fail(400, { error: 'Betreff und Text angeben' });
		}
		try {
			await resendOrderMail(
				id,
				{
					subject: field('subject'),
					text: field('text'),
					cmsUrl: field('cmsUrl'),
					cmsUsername: field('cmsUsername'),
					cmsPassword: field('cmsPassword')
				},
				fetch
			);
			return { success: true, hint: 'E-Mail erneut gesendet.' };
		} catch (e) {
			console.error('Erneut senden fehlgeschlagen:', e);
			return fail(500, { error: 'Konnte nicht gespeichert werden' });
		}
	},

	// «Erledigt» of a first package order: edited completion mail (password only in this request)
	complete: async ({ request, fetch }) => {
		if (!FEATURE_ECOMMERCE) throw error(404, 'Nicht gefunden');
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const field = (name: string) => String(form.get(name) ?? '');
		if (!id || !field('subject').trim() || !field('text').trim()) {
			return fail(400, { error: 'Betreff und Text angeben' });
		}
		try {
			const hint = await setOrderStatus(id, 'erledigt', fetch, {
				subject: field('subject'),
				text: field('text'),
				cmsUrl: field('cmsUrl'),
				cmsUsername: field('cmsUsername'),
				cmsPassword: field('cmsPassword')
			});
			return { success: true, hint };
		} catch (e) {
			console.error('Abschluss fehlgeschlagen:', e);
			return fail(500, { error: 'Konnte nicht gespeichert werden' });
		}
	},

	// Project name (on the invoice) — editable until the invoice exists
	setProject: async ({ request }) => {
		if (!FEATURE_ECOMMERCE) throw error(404, 'Nicht gefunden');
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		if (!id) return fail(400, { error: 'Ungültige Angaben' });
		try {
			await setOrderProject(id, String(form.get('project') ?? ''));
		} catch (e) {
			console.error('Projektname speichern fehlgeschlagen:', e);
			return fail(500, { error: 'Konnte nicht gespeichert werden' });
		}
		return { success: true };
	},

	setStatus: async ({ request, fetch }) => {
		if (!FEATURE_ECOMMERCE) throw error(404, 'Nicht gefunden');
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const status = String(form.get('status') ?? '') as OrderStatus;
		if (!id || !ORDER_STATUSES.includes(status)) return fail(400, { error: 'Ungültige Angaben' });
		try {
			const hint = await setOrderStatus(id, status, fetch);
			return { success: true, hint };
		} catch (e) {
			console.error('Bestellstatus speichern fehlgeschlagen:', e);
			return fail(500, { error: 'Konnte nicht gespeichert werden' });
		}
	}
};
