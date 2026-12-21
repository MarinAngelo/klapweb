/**
 * Times entered in Prismic (Arbeitstag: Startzeit, Endzeit, Pause von/bis) → minutes after
 * midnight. Forgiving like a person reading them: spaces are trimmed, «18» = 18:00, «9:30» and
 * «18.30» are accepted. Plain JS: also runs in scripts (check-translations.js via terminDiagnose).
 */

/**
 * @param {unknown} value
 * @returns {number | null} minutes 0–1439, null = empty or not a time
 */
export function timeToMinutes(value) {
	const match = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(String(value ?? '').trim());
	if (!match) return null;
	const hours = Number(match[1]);
	const minutes = Number(match[2] ?? 0);
	if (hours > 23 || minutes > 59) return null;
	return hours * 60 + minutes;
}
