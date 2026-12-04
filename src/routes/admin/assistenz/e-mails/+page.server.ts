import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { FEATURE_ASSISTENZ } from '$lib/server/features';
import { getMailAddress, getNotifyTo, getTextStyle } from '$lib/server/mailFrom';
import { SAMPLE_CUSTOMER as SAMPLE, type PreviewMail } from '$lib/server/mailText';
import { antragNotifyMail, vertragMail } from '$lib/server/assistenzMails';
import { loadConfig } from '$lib/server/assistenz';
import { loadSignatur } from '$lib/server/assistenzVertrag';
import { datumCh } from '$lib/assistenz';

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
		}
	];
	return { mails, from, style };
};
