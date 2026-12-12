import { describe, expect, it } from 'vitest';
import {
	confirmationMail,
	providerBookingMail,
	reminderMail,
	type ConfirmationInput
} from './bookingMails';
import { KMEET_BASE, newMeetingUrl } from '$lib/meeting';

const MEETING = `${KMEET_BASE}/0123456789abcdef0123456789abcdef`;

const base: ConfirmationInput = {
	titel: 'Beratung online',
	datumLabel: 'Montag, 14. Dezember 2026',
	uhrzeit: '10:00',
	sessionLaenge: 60,
	name: 'Test Kunde',
	companyName: 'Test Firma',
	ortName: '',
	ortAdresse: '',
	ortWegbeschreibung: '',
	ortTelefon: '',
	ortKarte: '',
	stornoFrist: '',
	cancelFeePercent: null,
	offerPrice: null,
	customSubject: null,
	customBody: null,
	icsLink: 'https://example.ch/api/termin-ics?id=1',
	stornoLink: 'https://example.ch/termin-stornieren?id=1'
};

describe('Video-Termin (kMeet)', () => {
	it('V1 newMeetingUrl: eigener, zufälliger Raum pro Buchung', () => {
		const a = newMeetingUrl();
		const b = newMeetingUrl();
		expect(a.startsWith(`${KMEET_BASE}/`)).toBe(true);
		expect(a).toMatch(/\/[0-9a-f]{32}$/);
		expect(a).not.toBe(b);
	});

	it('V2 Standard-Bestätigung enthält Link als Text und Knopf', () => {
		const mail = confirmationMail({ ...base, meetingUrl: MEETING });
		expect(mail.text).toContain(`Video-Termin (kMeet): ${MEETING}`);
		expect(mail.html).toContain(`href="${MEETING}"`);
		expect(mail.html).toContain('Video-Termin öffnen');
	});

	it('V3 ohne Video-Termin kein Link und kein Knopf', () => {
		const mail = confirmationMail(base);
		expect(mail.text).not.toContain('kMeet');
		expect(mail.html).not.toContain('Video-Termin öffnen');
	});

	it('V4 eigener Text mit {{Meeting-Link}}: Link genau einmal', () => {
		const mail = confirmationMail({
			...base,
			meetingUrl: MEETING,
			customBody: [{ text: 'Hier der Raum: {{Meeting-Link}}' }]
		});
		expect(mail.text).toContain(`Hier der Raum: ${MEETING}`);
		expect(mail.text.split(MEETING).length - 1).toBe(1);
	});

	it('V5 eigener Text ohne Platzhalter: Link wird angehängt', () => {
		const mail = confirmationMail({
			...base,
			meetingUrl: MEETING,
			customBody: [{ text: 'Danke für die Buchung.' }]
		});
		expect(mail.text).toContain('Danke für die Buchung.');
		expect(mail.text).toContain(`Video-Termin (kMeet): ${MEETING}`);
	});

	it('V6 Erinnerung enthält den Link', () => {
		const mail = reminderMail({ ...base, meetingUrl: MEETING });
		expect(mail.subject).toContain('Erinnerung');
		expect(mail.text).toContain(MEETING);
	});

	it('V7 Benachrichtigung an den Betreiber enthält den Link', () => {
		const mail = providerBookingMail({
			titel: base.titel,
			datumLabel: base.datumLabel,
			uhrzeit: '10:00',
			endzeit: '11:00',
			sessionLaenge: 60,
			ortName: '',
			ortAdresse: '',
			name: 'Test Kunde',
			meetingUrl: MEETING,
			extraLines: []
		});
		expect(mail.text).toContain(`Video-Termin (kMeet): ${MEETING}`);
	});

	it('V8 Einwilligung zur Aufzeichnung: Hinweis mit Widerruf, auch bei eigenem Text', () => {
		const std = confirmationMail({ ...base, recordingConsent: true });
		expect(std.text).toContain('aufgezeichnet werden darf');
		expect(std.text).toContain('widerrufen');
		const own = confirmationMail({
			...base,
			recordingConsent: true,
			customBody: [{ text: 'Danke.' }]
		});
		expect(own.text).toContain('aufgezeichnet werden darf');
		expect(confirmationMail(base).text).not.toContain('aufgezeichnet');
	});

	it('V9 Betreiber-Mail: Antwort zur Aufzeichnung nur, wenn gefragt', () => {
		const p = {
			titel: base.titel,
			datumLabel: base.datumLabel,
			uhrzeit: '10:00',
			endzeit: '11:00',
			sessionLaenge: 60,
			ortName: '',
			ortAdresse: '',
			extraLines: []
		};
		expect(providerBookingMail({ ...p, recordingConsent: true }).text).toContain(
			'Aufzeichnung: Einwilligung erteilt'
		);
		expect(providerBookingMail({ ...p, recordingConsent: false }).text).toContain(
			'bitte nicht aufzeichnen'
		);
		expect(providerBookingMail(p).text).not.toContain('Aufzeichnung');
	});
});
