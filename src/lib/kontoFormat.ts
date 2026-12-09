/** Formatting shared by the customer account pages (/konto/*); `t` = $_ of the page */
import { formatDateWithWeekday } from '$lib/utils/formatDate';

type T = (key: string) => string;

/** «2 Std. 05 Min.» */
export const fmtDuration = (min: number, t: T) =>
	`${Math.floor(min / 60)} ${t('Std.')} ${String(min % 60).padStart(2, '0')} ${t('Min.')}`;

/** «1’234.50» */
export const fmtChf = (n: number) =>
	new Intl.NumberFormat('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

/** «Mo., 05.10.2026, 14:00 Uhr» */
export const fmtTermin = (datum: string, uhrzeit: string, t: T) =>
	formatDateWithWeekday(datum, uhrzeit || null) + (uhrzeit ? ` ${t('Uhr')}` : '');

/** «Mo., 05.10.2026, 08:00–12:00» (end with date if on another day) */
export const fmtStundenRange = (von: string, bis: string) =>
	`${formatDateWithWeekday(von.slice(0, 10), von.slice(11))}–${
		bis.slice(0, 10) === von.slice(0, 10)
			? bis.slice(11)
			: formatDateWithWeekday(bis.slice(0, 10), bis.slice(11))
	}`;

/** Minutes of the entries, optionally only day or night hours */
export const sumMinuten = (list: { minuten: number; art: string }[], art?: 'tag' | 'nacht') =>
	list.filter((e) => !art || e.art === art).reduce((sum, e) => sum + e.minuten, 0);

/** Today «YYYY-MM-DD» (appointments from today on count as upcoming) */
export const todayIso = () => new Date().toISOString().slice(0, 10);
