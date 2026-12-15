// Booking page = page with a form of variation «Mit Termin» (appointment field).
// Used when «Buchungsseite» is empty (Kacheln «Buchbare Angebote», Schaltfläche «Termin»).

// Only slice type + variation of each page (keeps the response small)
const bookingFormQuery = `{
  page {
    slices {
      ...on form {
        variation {
          ...on mitTermin {
            primary {
              zwei_spalten
            }
          }
        }
      }
    }
  }
}`;

/** First page with a «Mit Termin» form, as a Prismic document link; null if there is none */
export async function findBookingPage(client: any, lang: string): Promise<any> {
	const hasBookingForm = (doc: any) =>
		(doc.data?.slices ?? []).some(
			(slice: any) => slice.slice_type === 'form' && slice.variation === 'mitTermin'
		);
	const load = (params: Record<string, unknown>) =>
		client
			.getAllByType('page', { graphQuery: bookingFormQuery, ...params })
			.catch(() => []) as Promise<any[]>;
	let doc = (await load({ lang })).find(hasBookingForm);
	// No translation of the booking page → main language
	if (!doc) doc = (await load({})).find(hasBookingForm);
	if (!doc) return null;
	return {
		link_type: 'Document',
		id: doc.id,
		type: doc.type,
		uid: doc.uid,
		lang: doc.lang,
		url: doc.url
	};
}

/** Booking page URL with the offer preselected (InputField «Termin» reads ?angebot=) */
export function bookingHref(base: string, offerUid: string | null | undefined): string {
	if (!base) return '';
	if (!offerUid) return base;
	const separator = base.includes('?') ? '&' : '?';
	return `${base}${separator}angebot=${encodeURIComponent(offerUid)}`;
}
