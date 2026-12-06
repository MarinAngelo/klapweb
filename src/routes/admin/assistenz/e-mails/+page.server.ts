import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { FEATURE_ASSISTENZ } from '$lib/server/features';
import { getMailAddress, getNotifyTo, getTextStyle } from '$lib/server/mailFrom';
import { SAMPLE_CUSTOMER as SAMPLE, type PreviewMail } from '$lib/server/mailText';
import {
	antragNotifyMail,
	lohnBeanstandetMail,
	lohnBestaetigtMail,
	lohnMail,
	vertragMail
} from '$lib/server/assistenzMails';
import { loadConfig } from '$lib/server/assistenz';
import { loadSignatur } from '$lib/server/assistenzVertrag';
import { addMonate, datumCh, monatName } from '$lib/assistenz';

export const prerender = false;

// Access: /admin/* is protected centrally in hooks.server.ts (admin session)
export const load: PageServerLoad = async ({ fetch, url }) => {
	if (!FEATURE_ASSISTENZ) throw error(404, 'Nicht gefunden');
	const [from, to, style, config, signatur] = await Promise.all([
		getMailAddress(fetch),
		getNotifyTo(fetch),
		getTextStyle(fetch),
		loadConfig(),
		loadSignatur().catch(() => null)
	]);
	const in30Tagen = new Date(Date.now() + 30 * 24 * 60 * 60_000).toISOString().slice(0, 10);
	const vormonat = addMonate(new Date().toISOString().slice(0, 7), -1);
	const letzterMonat = monatName(vormonat);
	const adminLink = `${url.origin}/admin/assistenz/${vormonat}`;
	const mails: PreviewMail[] = [
		{
			id: 'personalien',
			label: 'Neue Personalien (an Sie)',
			when: 'Wenn jemand das Formular «Personalien Assistenz» auf der Website abschickt.',
			to,
			active: true,
			...antragNotifyMail({
				name: SAMPLE.name,
				adminLink: `${url.origin}/admin/assistenz/antraege`
			})
		},
		{
			id: 'vertrag',
			label: 'Arbeitsvertrag (an Assistenzperson)',
			when: 'Beim Übernehmen von Personalien mit «Arbeitsvertrag erstellen und per E-Mail senden» oder auf der Seite einer Person.',
			to: SAMPLE.email,
			active: true,
			...vertragMail({
				name: SAMPLE.name,
				link: `${url.origin}/assistenz/vertrag/…`,
				gueltigBis: datumCh(in30Tagen),
				arbeitgeber: config.arbeitgeber?.name,
				signiert: !!signatur,
				style
			})
		},
		{
			id: 'lohn',
			label: 'Lohnabrechnung (an Assistenzperson)',
			when: 'Auf der Monatsseite mit «Erstellen und senden» (nach Ende des Monats).',
			to: SAMPLE.email,
			active: true,
			...lohnMail({
				name: SAMPLE.name,
				monat: letzterMonat,
				downloadLink: `${url.origin}/assistenz/lohn/…/pdf`,
				bestaetigenLink: `${url.origin}/assistenz/lohn/…`,
				gueltigBis: datumCh(in30Tagen),
				arbeitgeber: config.arbeitgeber?.name,
				style
			})
		},
		{
			id: 'lohn-bestaetigt',
			label: 'Lohnabrechnung bestätigt (an Sie)',
			when: 'Wenn die Assistenzperson «Ja, die Lohnabrechnung ist korrekt» klickt.',
			to,
			active: true,
			...lohnBestaetigtMail({ name: SAMPLE.name, monat: letzterMonat, adminLink })
		},
		{
			id: 'lohn-unstimmigkeit',
			label: 'Unstimmigkeit Lohnabrechnung (an Sie)',
			when: 'Wenn die Assistenzperson eine Unstimmigkeit meldet.',
			to,
			active: true,
			...lohnBeanstandetMail({
				name: SAMPLE.name,
				monat: letzterMonat,
				text: 'Am 14. habe ich 2 Stunden mehr gearbeitet.',
				adminLink
			})
		}
	];
	return { mails, from, style };
};
