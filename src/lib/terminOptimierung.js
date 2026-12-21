/**
 * Hints for unfavourable appointment settings: how many appointments of one offer fit into a
 * working day at most, and which small change (interval, buffer, duration, break, end time)
 * would fit more. Shown in the admin «Terminverwaltung». Plain JS like terminDiagnose.js.
 *
 * Model (same rules as expandArbeitstag + overlapsBooking): start times every `interval` minutes
 * from the start time; a booking occupies duration + buffer; a start time is free when its
 * occupation does not overlap a booking or the break and ends before the end time.
 * Bookings of equal length → booking the earliest free start time each time is optimal.
 *
 * Texts are i18n keys (translations.ts) with {placeholders}, like terminDiagnose.js.
 */
import { lastDay } from './terminDiagnose.js';
import { timeToMinutes } from './terminTime.js';

/** Options of the select «Buchungsintervall» (arbeitstag) */
export const INTERVALS = [15, 30, 60];
/** Shortest «Puffer danach» the hints suggest (minutes) */
export const MIN_BUFFER = 5;
/** Hints per offer and working day, best first */
const MAX_SUGGESTIONS = 3;

// Prismic times trimmed, «18» = 18:00
const minutes = timeToMinutes;
const timeLabel = (/** @type {number} */ value) =>
	`${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
const uidOf = (/** @type {any} */ link) => link?.uid ?? link?.id ?? '';

/**
 * @typedef {{ start: number; end: number; interval: number; duration: number; buffer: number;
 *   pauseStart: number | null; pauseEnd: number | null }} DaySettings  (all in minutes)
 */

/**
 * Most bookings of one offer on one day (nothing else booked).
 * @param {DaySettings} s
 */
export function dayCapacity(s) {
	const occupy = s.duration + s.buffer;
	if (occupy <= 0 || s.interval <= 0) return 0;
	const hasPause = s.pauseStart !== null && s.pauseEnd !== null && s.pauseEnd > s.pauseStart;
	let count = 0;
	for (let t = s.start; t + occupy <= s.end; ) {
		if (
			hasPause &&
			t < /** @type {number} */ (s.pauseEnd) &&
			t + occupy > /** @type {number} */ (s.pauseStart)
		) {
			t += s.interval;
			continue;
		}
		count++;
		// Next start time on the grid at or after the end of this booking
		t += Math.ceil(occupy / s.interval) * s.interval;
	}
	return count;
}

/** Minutes lost after every booking because the next start time is later on the grid */
export function idleMinutes(/** @type {DaySettings} */ s) {
	const occupy = s.duration + s.buffer;
	return Math.ceil(occupy / s.interval) * s.interval - occupy;
}

/**
 * @typedef {{ key: string; params: Record<string, string | number>; target: 'arbeitstag' | 'angebot';
 *   capacity: number; gain: number }} Suggestion
 */

/**
 * Small changes that fit more appointments per day, best first (most gained, then order below).
 * @param {DaySettings} s
 * @returns {Suggestion[]}
 */
export function suggestImprovements(s) {
	const base = dayCapacity(s);
	/** @type {Suggestion[]} */
	const all = [];
	const add = (
		/** @type {DaySettings} */ changed,
		/** @type {string} */ key,
		/** @type {Record<string, string | number>} */ params,
		/** @type {'arbeitstag' | 'angebot'} */ target
	) => {
		const capacity = dayCapacity(changed);
		if (capacity > base) all.push({ key, params, target, capacity, gain: capacity - base });
	};

	// Buffer: largest shorter buffer that fills whole intervals, at least MIN_BUFFER (time to
	// change rooms, take notes … — a buffer of 0 is not realistic)
	for (let buffer = s.buffer - 1; buffer >= MIN_BUFFER; buffer--) {
		if ((s.duration + buffer) % s.interval === 0) {
			add(
				{ ...s, buffer },
				'«Puffer danach» {neu} statt {alt} Min.',
				{ neu: buffer, alt: s.buffer },
				'angebot'
			);
			break;
		}
	}
	// Duration: at most 10 minutes shorter, filling whole intervals
	for (let duration = s.duration - 1; duration >= Math.max(1, s.duration - 10); duration--) {
		if ((duration + s.buffer) % s.interval === 0) {
			add(
				{ ...s, duration },
				'«Dauer» {neu} statt {alt} Min.',
				{ neu: duration, alt: s.duration },
				'angebot'
			);
			break;
		}
	}
	// Interval: the option with the most appointments; equal → the larger one (fewer gaps
	// between bookings, see intervalHints)
	let bestInterval = /** @type {DaySettings | null} */ (null);
	for (const interval of [...INTERVALS].sort((a, b) => b - a)) {
		if (interval === s.interval) continue;
		const changed = { ...s, interval };
		if (dayCapacity(changed) > (bestInterval ? dayCapacity(bestInterval) : base)) {
			bestInterval = changed;
		}
	}
	if (bestInterval) {
		add(
			bestInterval,
			'«Buchungsintervall» {neu} statt {alt} Min.',
			{ neu: bestInterval.interval, alt: s.interval },
			'arbeitstag'
		);
	}
	// Break: same length, moved by at most one hour (5-minute steps, smallest move first)
	if (s.pauseStart !== null && s.pauseEnd !== null && s.pauseEnd > s.pauseStart) {
		const length = s.pauseEnd - s.pauseStart;
		let best = /** @type {DaySettings | null} */ (null);
		for (let shift = 5; shift <= 60; shift += 5) {
			for (const pauseStart of [s.pauseStart - shift, s.pauseStart + shift]) {
				if (pauseStart <= s.start || pauseStart + length >= s.end) continue;
				const moved = { ...s, pauseStart, pauseEnd: pauseStart + length };
				if (dayCapacity(moved) > (best ? dayCapacity(best) : base)) best = moved;
			}
		}
		if (best) {
			add(
				best,
				'«Pause» {neu} statt {alt}',
				{
					neu: `${timeLabel(/** @type {number} */ (best.pauseStart))}–${timeLabel(/** @type {number} */ (best.pauseEnd))}`,
					alt: `${timeLabel(s.pauseStart)}–${timeLabel(s.pauseEnd)}`
				},
				'arbeitstag'
			);
		}
	}
	// End time: at most 30 minutes later for one more appointment
	for (let end = s.end + 5; end <= Math.min(s.end + 30, 24 * 60 - 1); end += 5) {
		if (dayCapacity({ ...s, end }) > base) {
			add(
				{ ...s, end },
				'«Endzeit» {neu} statt {alt}',
				{ neu: timeLabel(end), alt: timeLabel(s.end) },
				'arbeitstag'
			);
			break;
		}
	}

	// Stable sort: equal gain keeps the order above (offer before working day changes)
	return all.sort((a, b) => b.gain - a.gain).slice(0, MAX_SUGGESTIONS);
}

/** Greatest common divisor */
const gcd = (/** @type {number} */ a, /** @type {number} */ b) => {
	while (b) [a, b] = [b, a % b];
	return a;
};

/** Largest interval option that divides `unit` (null = none) */
const intervalFor = (/** @type {number} */ unit) =>
	[...INTERVALS].sort((a, b) => b - a).find((option) => unit % option === 0) ?? null;

/**
 * Interval for a mix of offers: bookings start right after one another without gaps nobody can
 * book when every occupation (duration + buffer) is a multiple of the interval, and the interval
 * is as large as possible (= common unit of all occupations). A smaller interval only adds start
 * times in between, which leave gaps (e.g. 60 min at 09:15 → 09:00–09:15 lost).
 * @param {DaySettings} day settings of the working day (duration/buffer ignored)
 * @param {{ id: string; titel: string; duration: number; buffer: number }[]} dayOffers
 * @returns {{ unit: number; interval: number | null; suggestions: Suggestion[] }}
 */
export function intervalAdvice(day, dayOffers) {
	const occupations = dayOffers.map((o) => o.duration + o.buffer);
	const unit = occupations.reduce(gcd, 0);
	const interval = intervalFor(unit);
	/** @type {Suggestion[]} */
	const suggestions = [];
	const capacities = (/** @type {number} */ value) =>
		dayOffers.map((o) =>
			dayCapacity({ ...day, interval: value, duration: o.duration, buffer: o.buffer })
		);
	const current = capacities(day.interval);
	// Larger interval only if no offer loses appointments (e.g. because of the break)
	const keepsCapacity = (/** @type {number} */ value, /** @type {number} */ except = -1) =>
		capacities(value).every((capacity, i) => i === except || capacity >= current[i]);

	if (interval !== null && interval > day.interval && keepsCapacity(interval)) {
		suggestions.push({
			key: '«Buchungsintervall» {neu} statt {alt} Min.: keine Lücken zwischen Buchungen',
			params: { neu: interval, alt: day.interval },
			target: 'arbeitstag',
			capacity: 0,
			gain: 0
		});
	}
	// One offer forces the smallest interval (15): which duration would fit the others. Not for
	// mixes that already allow 30 (60 + 90 is fine; aligning everything to 60 removes choice)
	if (dayOffers.length > 1 && (interval ?? 0) < 30) {
		dayOffers.forEach((offer, i) => {
			const others = occupations.filter((_, j) => j !== i).reduce(gcd, 0);
			const better = intervalFor(others);
			if (better === null || better <= (interval ?? 0) || better <= day.interval) return;
			// The offer itself gets a new duration: only the others must keep their appointments
			if (!keepsCapacity(better, i)) return;
			const occupy = occupations[i];
			// Nearest multiple of the larger interval (shorter on a tie), duration stays > 0
			const lower = Math.floor(occupy / better) * better;
			const target =
				lower - offer.buffer > 0 && occupy - lower <= lower + better - occupy
					? lower
					: lower + better;
			suggestions.push({
				key: 'Angebot «{titel}» ({minuten} Min. mit Puffer) verhindert Intervall {intervall} Min.: z. B. «Dauer» {neu} statt {alt} Min.',
				params: {
					titel: offer.titel,
					minuten: occupy,
					intervall: better,
					neu: target - offer.buffer,
					alt: offer.duration,
					angebotId: offer.id
				},
				target: 'angebot',
				capacity: 0,
				gain: 0
			});
		});
	}
	return { unit, interval, suggestions };
}

/**
 * @typedef {{ workdays: { id: string; label: string }[]; offer: { id: string; titel: string };
 *   settings: DaySettings; capacity: number; idle: number; suggestions: Suggestion[] }} OptimizationHint
 */

/**
 * Current working day with its valid offers (null = expired, invalid or without offers).
 * @param {any} workday Prismic document «arbeitstag»
 * @param {any[]} offers all documents «angebot»
 * @param {string} today YYYY-MM-DD
 */
function parseWorkday(workday, offers, today) {
	const d = workday?.data ?? {};
	const last = lastDay(d);
	if (!d.datum || (last && last < today)) return null;
	const start = minutes(d.startzeit);
	const end = minutes(d.endzeit);
	if (start === null || end === null || end <= start) return null;
	/** @type {DaySettings} */
	const day = {
		start,
		end,
		interval: Math.max(1, Number(d.buchungsintervall ?? 30)),
		duration: 0,
		buffer: 0,
		pauseStart: minutes(d.pause_von),
		pauseEnd: minutes(d.pause_bis)
	};
	/** @type {{ id: string; uid: string; titel: string; duration: number; buffer: number }[]} */
	const dayOffers = [];
	for (const entry of d.angebote ?? []) {
		const uid = uidOf(entry.angebot);
		const offer = offers.find((o) => o.uid === uid || o.id === uid);
		if (!offer || offer.data?.aktiv === false) continue;
		if (dayOffers.some((o) => o.uid === offer.uid)) continue;
		const duration = Number(offer.data?.dauer ?? 0);
		const buffer = Math.max(0, Number(offer.data?.puffer_danach ?? 0));
		if (!(duration > 0) || duration + buffer > end - start) continue;
		dayOffers.push({
			id: offer.id,
			uid: offer.uid,
			titel: offer.data?.titel || offer.uid,
			duration,
			buffer
		});
	}
	if (dayOffers.length === 0) return null;
	return { workday: { id: workday.id, label: d.bezeichnung || workday.uid }, day, dayOffers };
}

/** Adds a working day to an existing hint with identical settings */
const addWorkday = (
	/** @type {{ id: string; label: string }[]} */ list,
	/** @type {{ id: string; label: string }} */ workday
) => {
	if (!list.some((w) => w.label === workday.label)) list.push(workday);
};

/**
 * @typedef {{ workdays: { id: string; label: string }[];
 *   offers: { id: string; titel: string; occupy: number }[]; settings: DaySettings; unit: number;
 *   suggestions: Suggestion[] }} IntervalHint
 */

/**
 * Hints per working day (all offers together): interval and durations without gaps.
 * @param {any[]} workdays Prismic documents «arbeitstag» (without single admin appointments)
 * @param {any[]} offers all documents «angebot»
 * @param {string} today YYYY-MM-DD
 * @returns {IntervalHint[]}
 */
export function intervalHints(workdays, offers, today) {
	/** @type {Map<string, IntervalHint>} */
	const byKey = new Map();
	for (const doc of workdays) {
		// «Lücken füllen» already avoids the gaps (fillGaps in terminSlots.ts)
		if (doc?.data?.fill_gaps === true) continue;
		const parsed = parseWorkday(doc, offers, today);
		if (!parsed) continue;
		const { workday, day, dayOffers } = parsed;
		const key = JSON.stringify([day, dayOffers.map((o) => [o.uid, o.duration, o.buffer])]);
		const existing = byKey.get(key);
		if (existing) {
			addWorkday(existing.workdays, workday);
			continue;
		}
		const advice = intervalAdvice(day, dayOffers);
		if (advice.suggestions.length === 0) continue;
		byKey.set(key, {
			workdays: [workday],
			offers: dayOffers.map((o) => ({ id: o.id, titel: o.titel, occupy: o.duration + o.buffer })),
			settings: day,
			unit: advice.unit,
			suggestions: advice.suggestions
		});
	}
	return [...byKey.values()];
}

/**
 * Hints for all current working days, one per offer and identical settings (e.g. weekly working
 * days Monday–Friday with the same times → one hint listing all of them).
 * @param {any[]} workdays Prismic documents «arbeitstag» (without single admin appointments)
 * @param {any[]} offers all documents «angebot»
 * @param {string} today YYYY-MM-DD
 * @returns {OptimizationHint[]}
 */
export function optimizationHints(workdays, offers, today) {
	/** @type {Map<string, OptimizationHint>} */
	const byKey = new Map();
	for (const doc of workdays) {
		const parsed = parseWorkday(doc, offers, today);
		if (!parsed) continue;
		const { workday, day, dayOffers } = parsed;
		for (const offer of dayOffers) {
			/** @type {DaySettings} */
			const settings = { ...day, duration: offer.duration, buffer: offer.buffer };
			const key = JSON.stringify([offer.uid, settings]);
			const existing = byKey.get(key);
			if (existing) {
				addWorkday(existing.workdays, workday);
				continue;
			}
			const suggestions = suggestImprovements(settings);
			if (suggestions.length === 0) continue;
			byKey.set(key, {
				workdays: [workday],
				offer: { id: offer.id, titel: offer.titel },
				settings,
				capacity: dayCapacity(settings),
				idle: idleMinutes(settings),
				suggestions
			});
		}
	}
	return [...byKey.values()];
}
