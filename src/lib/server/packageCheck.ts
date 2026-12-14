/**
 * «Einzelne Leistungen nur mit Paket» (settings › Online-Handel `leistung_requires_package`):
 * a single service (Leistung) can only be ordered together with a package or by a customer who
 * already has one.
 *
 * Package = page with «E-Commerce aktiv» and a list «Leistungen» (plan pages, e.g. «Deine Website
 * Professionell»); add-on pages like hosting do not count.
 *
 * Has a package:
 * - the cart contains a package, or
 * - an earlier, not cancelled order with the same e-mail contains one (order intake, also
 *   without invoice yet; older orders: invoices, open ones count), or
 * - the customer is marked «Hat ein Paket» in /admin/kunden (customers from before the shop).
 */
import type { CartItemRef } from '$lib/utils/cartSpec';
import { listManualInvoices } from './invoices';
import { listCustomers } from './customers';
import { listOrders } from './orders';

type Client = {
	getByUID: (type: any, uid: string, params?: { lang?: string }) => Promise<{ data: unknown }>;
	getAllByType: (
		type: any,
		params?: { lang?: string }
	) => Promise<Array<{ uid: string | null; data: unknown }>>;
	getSingle: (type: any) => Promise<{ data: unknown }>;
};

export type PackagePage = { uid: string; title: string };

const isPackageData = (d: Record<string, unknown>) =>
	d.ecommerce_active === true &&
	((d.leistungen as Array<{ leistung?: { id?: string } }> | undefined) ?? []).some(
		(row) => row.leistung?.id
	);

/** Setting «Einzelne Leistungen nur mit Paket» from the (main language) settings data */
export const packageRequired = (settingsData: unknown) =>
	(settingsData as Record<string, unknown> | undefined)?.leistung_requires_package === true;

/** All package pages (for the hint «Füge ein Paket hinzu» with links) */
export async function listPackagePages(client: Client, lang?: string): Promise<PackagePage[]> {
	const pages = await client.getAllByType('page', lang ? { lang } : {});
	return pages
		.filter((p) => p.uid && isPackageData(p.data as Record<string, unknown>))
		.map((p) => {
			const d = p.data as Record<string, unknown>;
			const title = (d.title as Array<{ text?: string }> | undefined)?.[0]?.text || p.uid!;
			return { uid: p.uid!, title, price: (d.ecommerce_price_chf as number) ?? Infinity };
		})
		.sort((a, b) => a.price - b.price)
		.map(({ uid, title }) => ({ uid, title }));
}

/** Does the order need a package? Only with a single service and without a package in it */
export function needsPackage(refs: CartItemRef[], packages: PackagePage[]): boolean {
	const packageUids = new Set(packages.map((p) => p.uid));
	const hasLeistung = refs.some((r) => r.type === 'leistung');
	const hasPackage = refs.some((r) => r.type === 'page' && packageUids.has(r.uid));
	return hasLeistung && !hasPackage;
}

/** Has the customer (e-mail) already got a package? */
export async function customerHasPackage(
	email: string | undefined,
	packages: PackagePage[]
): Promise<boolean> {
	const mail = email?.trim().toLowerCase();
	if (!mail) return false;
	const packageUids = new Set(packages.map((p) => p.uid));
	const packageTitles = new Set(packages.map((p) => p.title.toLowerCase()));

	const [customers, invoices, orders] = await Promise.all([
		listCustomers().catch(() => []),
		listManualInvoices().catch(() => []),
		listOrders().catch(() => [])
	]);
	if (customers.some((c) => c.email?.toLowerCase() === mail && c.hasPackage === true)) return true;
	// Orders of the order intake (also without invoice yet), not cancelled
	const hasPackageRef = (refs: string[] | undefined) =>
		!!refs?.some((ref) => ref.startsWith('page:') && packageUids.has(ref.slice(5)));
	if (
		orders.some(
			(o) =>
				o.recipient.email?.toLowerCase() === mail &&
				o.status !== 'storniert' &&
				hasPackageRef(o.orderRefs)
		)
	)
		return true;

	return invoices.some((inv) => {
		if (inv.email?.toLowerCase() !== mail || inv.paymentStatus === 'storniert') return false;
		// New orders: ordered refs; older single-product orders: relatedId = page uid;
		// older cart orders: position text starts with the package title
		if (inv.orderRefs?.some((ref) => ref.startsWith('page:') && packageUids.has(ref.slice(5))))
			return true;
		if (inv.source === 'checkout' && inv.relatedId && packageUids.has(inv.relatedId)) return true;
		return inv.items.some((item) =>
			[...packageTitles].some((t) => item.description.toLowerCase().startsWith(t))
		);
	});
}

/**
 * Checkout check: null = ok, otherwise the package pages to offer.
 * Without the setting, without single services or with a package in the cart: always ok.
 */
export async function checkPackageRequirement(opts: {
	client: Client;
	refs: CartItemRef[];
	email?: string;
	lang?: string;
}): Promise<PackagePage[] | null> {
	if (!opts.refs.some((r) => r.type === 'leistung')) return null;
	// Setting from the main language (like all shop settings)
	const settings = await opts.client.getSingle('settings').catch(() => null);
	if (!packageRequired(settings?.data)) return null;
	const packages = await listPackagePages(opts.client, opts.lang);
	if (!packages.length || !needsPackage(opts.refs, packages)) return null;
	if (await customerHasPackage(opts.email, packages)) return null;
	return packages;
}
