import { createClient } from '$lib/prismicio';
import { getMainLang, langParam } from '$lib/server/prerenderEntries';
import { error } from '@sveltejs/kit';
import { asText } from '@prismicio/client';

export const prerender = true;

export async function load({ params, parent, fetch, cookies }) {
	const { lang } = await parent();
	const client = createClient({ fetch, cookies });

	try {
		const [leistungen, pages] = await Promise.all([
			client.getAllByType('leistung', {
				lang,
				pageSize: 100,
				orderings: { field: 'document.first_publication_date', direction: 'desc' }
			}),
			client.getAllByType('page', { lang })
		]);

		// Plan/package pages list their services (tab «Leistungen») → per service the pages
		// that include it, shown on the tile
		type Plan = { uid: string; title: string; price: number };
		const plansByLeistung = new Map<string, Plan[]>();
		for (const page of pages) {
			const rows = ((page.data as any).leistungen ?? []) as Array<{ leistung?: { id?: string } }>;
			for (const row of rows) {
				const id = row.leistung?.id;
				if (!id || !page.uid) continue;
				const list = plansByLeistung.get(id) ?? [];
				list.push({
					uid: page.uid,
					title: asText(page.data.title) || page.uid,
					// Plan order = package price (Basis < Professionell < Individuell)
					price: ((page.data as any).ecommerce_price_chf as number | null) ?? Infinity
				});
				plansByLeistung.set(id, list);
			}
		}

		// Only services that are part of a plan (= available to every customer); exclusive services
		// and those of the agency site only are on no plan page and stay hidden here (their detail
		// page remains reachable by link). Sorted by plan (cheapest package first), then alphabetically
		const planRank = (plans: Plan[]) => Math.min(...plans.map((p) => p.price));
		const items = leistungen
			.filter((doc) => plansByLeistung.has(doc.id))
			.map((doc) => {
				const plans = (plansByLeistung.get(doc.id) ?? []).sort((a, b) => a.price - b.price);
				return {
					uid: doc.uid,
					label: (doc.data as any).label as string,
					beschreibung: (doc.data as any).beschreibung,
					price: ((doc.data as Record<string, unknown>).price_chf as number | null) ?? null,
					plans: plans.map(({ uid, title }) => ({ uid, title })),
					rank: planRank(plans),
					first_publication_date: doc.first_publication_date
				};
			});
		items.sort(
			(a, b) => a.rank - b.rank || (a.label || '').localeCompare(b.label || '', lang.slice(0, 2))
		);

		// Packages for the filter, cheapest first
		const planList = new Map<string, Plan>();
		for (const plans of plansByLeistung.values()) {
			for (const plan of plans) planList.set(plan.uid, plan);
		}

		return {
			leistungen: items.map(({ rank, ...item }) => item),
			plans: [...planList.values()]
				.sort((a, b) => a.price - b.price)
				.map(({ uid, title }) => ({ uid, title }))
		};
	} catch (e) {
		console.error('Leistungen load error:', e);
		throw error(500, { message: 'Fehler beim Laden der Leistungen.' });
	}
}

export async function entries() {
	const client = createClient();
	const [leistungen, mainLang] = await Promise.all([
		client.getAllByType('leistung', { lang: '*' }),
		getMainLang(client)
	]);
	const uniqueLangs = [...new Set(leistungen.map((d) => d.lang))];

	return uniqueLangs.map((lang) => langParam(lang === 'de' ? 'de-de' : lang, mainLang));
}
