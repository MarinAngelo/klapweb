/**
 * Google reviews via «Places API (New)» for the slice «Rezensionen» (feature `rezensionen`).
 * Server only (key GOOGLE_PLACES_API_KEY): visitors never contact Google, author photos are not
 * shown (no request to googleusercontent.com → no consent needed). Google returns at most
 * 5 reviews («most relevant»). Results are kept per instance for an hour; /api/rezensionen
 * additionally lets the CDN cache them, so a page costs few API calls per month.
 */
import { env } from '$env/dynamic/private';

export interface GoogleReview {
	author: string;
	/** Google profile of the author (attribution required by Google) */
	authorUrl?: string;
	rating: number;
	text: string;
	/** ISO time of the review */
	publishedAt?: string;
	/** e.g. «vor 2 Monaten» in the requested language */
	relativeDate?: string;
	/** Link to the review on Google Maps */
	url?: string;
}

export interface GooglePlaceReviews {
	placeName: string;
	rating: number | null;
	count: number | null;
	/** Place on Google Maps («Alle Rezensionen auf Google») */
	mapsUrl?: string;
	reviews: GoogleReview[];
}

const API = 'https://places.googleapis.com/v1';
const TTL_MS = 60 * 60 * 1000;
const cache = new Map<string, { at: number; value: GooglePlaceReviews }>();
const placeIds = new Map<string, string>();

export const googleReviewsConfigured = () => !!env.GOOGLE_PLACES_API_KEY;

/** Place IDs have no spaces and are long (ChIJ…, Gh…); anything else is a search text */
const looksLikePlaceId = (value: string) => /^[A-Za-z0-9_-]{20,}$/.test(value);

async function resolvePlaceId(query: string, key: string): Promise<string> {
	if (looksLikePlaceId(query)) return query;
	const known = placeIds.get(query);
	if (known) return known;
	const resp = await globalThis.fetch(`${API}/places:searchText`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			'X-Goog-Api-Key': key,
			'X-Goog-FieldMask': 'places.id'
		},
		body: JSON.stringify({ textQuery: query, pageSize: 1 })
	});
	if (!resp.ok) throw new Error(`Google-Suche fehlgeschlagen (${resp.status})`);
	const id = ((await resp.json()) as { places?: { id: string }[] }).places?.[0]?.id;
	if (!id) throw new Error('Google-Ort nicht gefunden');
	placeIds.set(query, id);
	return id;
}

/** Reviews of a place; `query` = place ID or «Name, Ort»; `lang` = Prismic locale (de-ch) */
export async function loadGoogleReviews(
	query: string,
	lang = 'de-ch'
): Promise<GooglePlaceReviews> {
	const key = env.GOOGLE_PLACES_API_KEY;
	if (!key) throw new Error('GOOGLE_PLACES_API_KEY fehlt');
	const languageCode = lang.split('-')[0] || 'de';
	const cacheKey = `${query.trim()}|${languageCode}`;
	const hit = cache.get(cacheKey);
	if (hit && Date.now() - hit.at < TTL_MS) return hit.value;

	const placeId = await resolvePlaceId(query.trim(), key);
	const resp = await globalThis.fetch(
		`${API}/places/${encodeURIComponent(placeId)}?languageCode=${languageCode}`,
		{
			headers: {
				'X-Goog-Api-Key': key,
				'X-Goog-FieldMask': 'displayName,rating,userRatingCount,googleMapsUri,reviews'
			}
		}
	);
	if (!resp.ok) throw new Error(`Google-Rezensionen nicht geladen (${resp.status})`);
	const place = (await resp.json()) as {
		displayName?: { text?: string };
		rating?: number;
		userRatingCount?: number;
		googleMapsUri?: string;
		reviews?: Array<{
			rating?: number;
			text?: { text?: string };
			originalText?: { text?: string };
			publishTime?: string;
			relativePublishTimeDescription?: string;
			googleMapsUri?: string;
			authorAttribution?: { displayName?: string; uri?: string };
		}>;
	};
	const value: GooglePlaceReviews = {
		placeName: place.displayName?.text ?? '',
		rating: typeof place.rating === 'number' ? place.rating : null,
		count: typeof place.userRatingCount === 'number' ? place.userRatingCount : null,
		mapsUrl: place.googleMapsUri,
		reviews: (place.reviews ?? []).map((r) => ({
			author: r.authorAttribution?.displayName ?? '',
			authorUrl: r.authorAttribution?.uri,
			rating: Number(r.rating ?? 0),
			text: r.text?.text ?? r.originalText?.text ?? '',
			publishedAt: r.publishTime,
			relativeDate: r.relativePublishTimeDescription,
			url: r.googleMapsUri
		}))
	};
	cache.set(cacheKey, { at: Date.now(), value });
	return value;
}
