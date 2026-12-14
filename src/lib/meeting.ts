/**
 * Video appointments with Infomaniak kMeet (offer field «Video-Termin (kMeet)», `video_meeting`).
 *
 * kMeet needs no account and no API for a room: opening `<instance>/<unique id>` creates it.
 * Each booking gets its own random, unguessable room — no customer data in the link.
 * Recording/subtitles would need a kSuite account (kMeet API) and are deliberately not used.
 */

export const KMEET_BASE = 'https://kmeet.infomaniak.com';

/** New room link for one booking */
export function newMeetingUrl(): string {
	return `${KMEET_BASE}/${crypto.randomUUID().replace(/-/g, '')}`;
}
