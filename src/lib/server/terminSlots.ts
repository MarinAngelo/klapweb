/**
 * Shared logic for expanding Arbeitstag documents into individual bookable slots.
 * Used by /api/termine and /admin/buchungen.
 */

export interface TerminSlot {
	id: string;
	baseUid: string;
	titel: string;
	datum: string;
	uhrzeit: string;
	endzeit?: string;
	/** End incl. «Puffer danach» — occupied until then (HH:MM) */
	blockedUntil?: string;
	sessionLaenge: number | null;
	zeitzone: string;
	label: string;
	arbeitstagId?: string;
	arbeitstagLabel?: string;
	angebotId?: string;
	vorlaufzeit?: number;
	/** Offer «Preis» (CHF) for the booking summary; missing = no price */
	preis?: number;
	/** Offer «Einwilligung zur Aufzeichnung abfragen»: optional checkbox in the summary */
	recordingConsent?: true;
}

import { formatDateWithWeekday } from '$lib/utils/formatDate';

/** `dayLabel` = formatDateWithWeekday(datum), computed once per day by the caller */
function makeLabel(
	dayLabel: string,
	uhrzeit: string,
	titel: string,
	sessionLaenge: number | null,
	endzeit?: string
): string {
	let label = uhrzeit ? `${dayLabel}, ${uhrzeit}` : dayLabel;
	if (titel) label += ` – ${titel}`;
	if (sessionLaenge) label += ` (${sessionLaenge} min${endzeit ? `, bis ${endzeit}` : ''})`;
	return label;
}

function minutes(value: string): number | null {
	const match = /^(\d{1,2}):(\d{2})$/.exec(value ?? '');
	if (!match) return null;
	const result = Number(match[1]) * 60 + Number(match[2]);
	return result >= 0 && result < 24 * 60 ? result : null;
}

function timeLabel(value: number): string {
	return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

function linkUid(link: any): string {
	return link?.uid ?? link?.id ?? '';
}

function advanceDate(date: Date, wiederholung: string): Date {
	const next = new Date(date);
	if (wiederholung === 'Täglich') next.setUTCDate(next.getUTCDate() + 1);
	else if (wiederholung === 'Wöchentlich') next.setUTCDate(next.getUTCDate() + 7);
	else if (wiederholung === 'Zweiwöchentlich') next.setUTCDate(next.getUTCDate() + 14);
	return next;
}

/**
 * Monthly occurrence n of a start date, always from the original day of the month and
 * clamped to the last day: 31.01. → 28./29.02. → 31.03. (no drift via setUTCMonth overflow)
 */
function monthlyOccurrence(startDatum: string, n: number): Date {
	const [y, m, d] = startDatum.split('-').map(Number);
	const lastDay = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
	return new Date(Date.UTC(y, m - 1 + n, Math.min(d, lastDay), 12));
}

export function expandArbeitstag(doc: any, offers: any[], fromDate: string): TerminSlot[] {
	const d = doc.data as any;
	const startDatum: string = d.datum ?? '';
	const start = minutes(d.startzeit ?? '');
	const end = minutes(d.endzeit ?? '');
	if (!startDatum || start === null || end === null || end <= start) return [];

	const interval = Math.max(1, Number(d.buchungsintervall ?? 30));
	const pauseStart = minutes(d.pause_von ?? '');
	const pauseEnd = minutes(d.pause_bis ?? '');
	const offerByUid = new Map(offers.map((offer) => [offer.uid, offer]));
	const configuredOffers = (d.angebote ?? [])
		.map((entry: any) => offerByUid.get(linkUid(entry.angebot)))
		.filter((offer: any) => offer && offer.data?.aktiv !== false);
	if (configuredOffers.length === 0) return [];

	const repeat = d.wiederholung ?? 'Keine';
	const until: string | null = d.wiederholung_bis || null;
	// «Wiederholen bis (Datum)» has priority: if it is set, «Anzahl Wiederholungen» is ignored
	const count: number | null = until ? null : (d.wiederholung_anzahl ?? null);
	const slots: TerminSlot[] = [];
	let current = new Date(startDatum + 'T12:00:00Z');
	let occurrence = 0;

	while (occurrence < 500) {
		const dateStr = current.toISOString().slice(0, 10);
		if (until && dateStr > until) break;
		if (count !== null && occurrence >= count) break;

		if (dateStr >= fromDate) {
			// Same for every slot of the day (Intl formatting per slot was a hot spot)
			const dayLabel = formatDateWithWeekday(dateStr, null);
			const arbeitstagLabel = d.bezeichnung ? `${dayLabel} – ${d.bezeichnung}` : dayLabel;
			for (const offer of configuredOffers) {
				const offerData = offer.data as any;
				const duration = Number(offerData.dauer ?? 0);
				const buffer = Math.max(0, Number(offerData.puffer_danach ?? 0));
				if (duration <= 0) continue;

				for (let slotStart = start; slotStart + duration + buffer <= end; slotStart += interval) {
					const slotEnd = slotStart + duration + buffer;
					if (
						pauseStart !== null &&
						pauseEnd !== null &&
						slotStart < pauseEnd &&
						slotEnd > pauseStart
					)
						continue;
					const time = timeLabel(slotStart);
					const endTime = timeLabel(slotStart + duration);
					const title = offerData.titel ?? offer.uid;
					slots.push({
						id: `${doc.uid}_${dateStr}_${offer.uid}_${time.replace(':', '')}`,
						baseUid: doc.uid,
						titel: title,
						datum: dateStr,
						uhrzeit: time,
						endzeit: endTime,
						blockedUntil: timeLabel(slotEnd),
						sessionLaenge: duration,
						zeitzone: d.zeitzone ?? 'Europe/Zurich',
						label: makeLabel(dayLabel, time, title, duration, endTime),
						arbeitstagId: doc.uid,
						arbeitstagLabel,
						angebotId: offer.uid,
						vorlaufzeit: Math.max(0, Number(offerData.vorlaufzeit ?? 0)),
						preis: Number(offerData.preis) > 0 ? Number(offerData.preis) : undefined,
						// Booking form summary: optional checkbox «Aufzeichnung» (offer setting)
						recordingConsent: offerData.recording_consent === true || undefined
					});
				}
			}
		}

		occurrence++;
		if (repeat === 'Keine') break;
		current =
			repeat === 'Monatlich'
				? monthlyOccurrence(startDatum, occurrence)
				: advanceDate(current, repeat);
	}

	return slots;
}
