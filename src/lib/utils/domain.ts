/**
 * Domain names entered by customers (checkout «Registrierter / Gewünschter Domainname»):
 * cleans typical input («https://www.Beispiel.ch/kontakt») and checks that a valid domain with
 * an ending remains. Shared by the checkout form and /api/invoice.
 */

/** Label: letters (also umlauts), digits, hyphen inside; 1–63 characters */
const LABEL = /^(?!-)[\p{L}\p{N}-]{1,63}(?<!-)$/u;
/** Ending: letters only, at least 2 (ch, com, swiss …) */
const TLD = /^\p{L}{2,63}$/u;

/** Cleaned domain («beispiel.ch») or null when no valid domain name remains */
export function normalizeDomain(input: string | null | undefined): string | null {
	let value = (input ?? '').trim().toLowerCase();
	if (!value) return null;
	value = value
		.replace(/^[a-z][a-z0-9+.-]*:\/\//, '') // protocol
		.replace(/^[^@/]*@/, '') // user@ (e.g. from an e-mail address)
		.split(/[/?#\s]/)[0] // path, query, anything after a space
		.replace(/:\d+$/, '') // port
		.replace(/\.+$/, '') // trailing dot
		.replace(/^www\d*\./, ''); // www. / www2.
	const labels = value.split('.');
	if (labels.length < 2 || value.length > 253) return null;
	if (!labels.every((l) => LABEL.test(l))) return null;
	if (!TLD.test(labels[labels.length - 1])) return null;
	return value;
}

/** Keys of the checkout fields that hold a domain name */
export const DOMAIN_FIELDS = ['registrierter_domainname', 'gewuenschter_domainname'] as const;
