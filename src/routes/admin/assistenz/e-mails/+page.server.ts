import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { FEATURE_ASSISTENZ } from '$lib/server/features';
import { getMailAddress, getNotifyTo, getTextStyle } from '$lib/server/mailFrom';
import { SAMPLE_CUSTOMER as SAMPLE, type PreviewMail } from '$lib/server/mailText';
import { antragNotifyMail } from '$lib/server/assistenzMails';

export const prerender = false;

// Access: /admin/* is protected centrally in hooks.server.ts (admin session)
export const load: PageServerLoad = async ({ fetch, url }) => {
	if (!FEATURE_ASSISTENZ) throw error(404, 'Nicht gefunden');
	const [from, to, style] = await Promise.all([
		getMailAddress(fetch),
		getNotifyTo(fetch),
		getTextStyle(fetch)
	]);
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
		}
	];
	return { mails, from, style };
};
