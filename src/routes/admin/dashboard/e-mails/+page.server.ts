import type { PageServerLoad } from './$types';
import { CODE_MINUTES, codeDelivery } from '$lib/server/adminCode';
import { adminCodeMail } from '$lib/server/adminMails';
import { getMailAddress, getNotifyTo, getTextStyle } from '$lib/server/mailFrom';
import type { PreviewMail } from '$lib/server/mailText';

export const prerender = false;

// Access: /admin/* is protected centrally in hooks.server.ts (admin session)
export const load: PageServerLoad = async ({ fetch, url }) => {
	const style = await getTextStyle(fetch);
	const mails: PreviewMail[] = [
		{
			id: 'anmelde-code',
			label: 'Code für die Anmeldung (an Sie)',
			when: 'Bei der Anmeldung im Admin-Bereich auf einem neuen Gerät.',
			to: await getNotifyTo(fetch),
			active: (await codeDelivery(fetch)).state === 'ready',
			...adminCodeMail({ code: '483920', minutes: CODE_MINUTES, host: url.host, style })
		}
	];
	return { mails, from: await getMailAddress(fetch), style };
};
