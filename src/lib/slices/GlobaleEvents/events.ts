// Event logic shared by both variations of «Eventmanagement» (pure, no Prismic access)

type EventData = Record<string, any>;

/** Dates of a recurring event (rules: recurrence, series_total_count, series_end_date, series_exceptions) */
export function expandRecurrence(ev: EventData): EventData[] {
	if (
		!ev.start_date ||
		!ev.recurrence ||
		ev.recurrence === 'Einmalig' ||
		ev.recurrence === 'Unregelmässig'
	) {
		return [ev];
	}
	const start = new Date(ev.start_date);
	const endRef = ev.end_date ? new Date(ev.end_date) : null;
	const duration = endRef ? endRef.getTime() - start.getTime() : 0;
	const count = ev.series_total_count || 1;
	const seriesEnd = ev.series_end_date ? new Date(ev.series_end_date) : null;
	const exceptions = String(ev.series_exceptions ?? '')
		.split(',')
		.map((s: string) => s.trim())
		.filter(Boolean);

	const results: EventData[] = [];
	const cur = new Date(start);
	while (results.length < count) {
		if (seriesEnd && cur > seriesEnd) break;
		const iso = cur.toISOString();
		const isException = exceptions.some((ex: string) => ex.startsWith(iso.slice(0, 10)));
		if (!isException) {
			results.push({
				...ev,
				start_date: iso,
				end_date: duration ? new Date(cur.getTime() + duration).toISOString() : ev.end_date
			});
		}
		const prev = cur.getTime();
		switch (ev.recurrence) {
			case 'Täglich':
				cur.setDate(cur.getDate() + 1);
				break;
			case 'Wöchentlich':
				cur.setDate(cur.getDate() + 7);
				break;
			case 'Zweiwöchentlich':
				cur.setDate(cur.getDate() + 14);
				break;
			case 'Monatlich':
				cur.setMonth(cur.getMonth() + 1);
				break;
			case 'Jährlich':
				cur.setFullYear(cur.getFullYear() + 1);
				break;
			default:
				break;
		}
		if (cur.getTime() === prev) break; // safety exit
	}
	return results;
}

/** Child fields override the parent only when set (empty values fall back to the parent) */
export function mergeChildOverParent(parent: EventData, child: EventData): EventData {
	const merged = { ...parent };
	for (const key of Object.keys(child)) {
		const val = child[key];
		if (val === null || val === undefined || val === '') continue;
		if (Array.isArray(val) && val.length === 0) continue;
		merged[key] = val;
	}
	return merged;
}

type EventDoc = { id: string; data: EventData };

/**
 * All dates of all events, split into upcoming and past, both in chronological order.
 * Series: the parent event (referenced via «Übergeordnetes Event / Serie») is only a container
 * and gets no own row; its dates come from the child events, empty child fields from the parent.
 * An event counts as past once it has ended (end, otherwise start before `now`).
 */
export function eventList(
	docs: EventDoc[],
	now = new Date()
): { upcoming: EventData[]; past: EventData[] } {
	const byId = new Map(docs.map((d) => [d.id, d]));
	const parentIds = new Set(
		docs.map((d) => d.data?.parent_event?.id).filter((id): id is string => !!id)
	);
	const dates = docs
		.filter((d) => !parentIds.has(d.id))
		.flatMap((d) => {
			const parent = byId.get(d.data?.parent_event?.id);
			const data = parent ? mergeChildOverParent(parent.data, d.data) : d.data;
			// Ids for the link to the page showing the event (eventPages)
			return expandRecurrence({ ...data, _eventId: d.id, _parentId: parent?.id ?? null });
		})
		.filter((e) => e.start_date && !isNaN(new Date(e.start_date).getTime()))
		.sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime());
	const ended = (e: EventData) => new Date(e.end_date || e.start_date).getTime() < now.getTime();
	return { upcoming: dates.filter((e) => !ended(e)), past: dates.filter(ended) };
}

type PageDoc = {
	id: string;
	type: string;
	uid?: string;
	lang: string;
	url?: string | null;
	data?: { slices?: any[] };
};

/**
 * Event id → page that shows it with «Eventmanagement» (variation «Standard»), as a document link.
 * First page wins. Rows of the list link to the page of their event, otherwise of its parent.
 */
export function eventPages(pages: PageDoc[]): Map<string, Record<string, unknown>> {
	const map = new Map<string, Record<string, unknown>>();
	for (const doc of pages) {
		for (const slice of doc.data?.slices ?? []) {
			if (slice?.slice_type !== 'globale_events' || slice.variation !== 'default') continue;
			const id = slice.primary?.events?.id;
			if (!id || map.has(id)) continue;
			map.set(id, {
				link_type: 'Document',
				id: doc.id,
				type: doc.type,
				uid: doc.uid,
				lang: doc.lang,
				url: doc.url
			});
		}
	}
	return map;
}
