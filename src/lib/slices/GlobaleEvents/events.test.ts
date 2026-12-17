import { describe, expect, it } from 'vitest';
import { eventList, eventPages, expandRecurrence, mergeChildOverParent } from './events';

const now = new Date('2026-12-17T12:00:00Z');

describe('Eventmanagement Liste', () => {
	it('splits into upcoming and past, both chronological', () => {
		const { upcoming, past } = eventList(
			[
				{ id: 'c', data: { title: 'C', start_date: '2027-02-01T18:00:00Z' } },
				{ id: 'a', data: { title: 'A', start_date: '2026-10-01T18:00:00Z' } },
				{ id: 'b', data: { title: 'B', start_date: '2027-01-01T18:00:00Z' } },
				{ id: 'z', data: { title: 'Z', start_date: '2026-11-01T18:00:00Z' } }
			],
			now
		);
		expect(upcoming.map((e) => e.title)).toEqual(['B', 'C']);
		expect(past.map((e) => e.title)).toEqual(['A', 'Z']);
	});

	it('running event (started, not ended) is upcoming', () => {
		const { upcoming, past } = eventList(
			[
				{
					id: 'x',
					data: { title: 'X', start_date: '2026-12-17T10:00:00Z', end_date: '2026-12-17T14:00:00Z' }
				}
			],
			now
		);
		expect(upcoming).toHaveLength(1);
		expect(past).toHaveLength(0);
	});

	it('series: parent has no own row, children inherit empty fields', () => {
		const { upcoming } = eventList(
			[
				{ id: 'p', data: { title: 'Männerkreis', location_city: 'Zürich' } },
				{
					id: 'k',
					data: { title: '', start_date: '2027-01-05T18:00:00Z', parent_event: { id: 'p' } }
				}
			],
			now
		);
		expect(upcoming).toHaveLength(1);
		expect(upcoming[0].title).toBe('Männerkreis');
		expect(upcoming[0].location_city).toBe('Zürich');
	});

	it('events without date are skipped', () => {
		expect(eventList([{ id: 'n', data: { title: 'N' } }], now)).toEqual({
			upcoming: [],
			past: []
		});
	});

	it('recurrence expands into single dates', () => {
		const dates = expandRecurrence({
			start_date: '2027-01-05T18:00:00Z',
			recurrence: 'Wöchentlich',
			series_total_count: 3
		});
		expect(dates.map((d) => d.start_date.slice(0, 10))).toEqual([
			'2027-01-05',
			'2027-01-12',
			'2027-01-19'
		]);
	});

	it('mergeChildOverParent keeps parent values for empty child fields', () => {
		expect(mergeChildOverParent({ a: 1, b: 2 }, { a: '', b: 3, c: [] })).toEqual({ a: 1, b: 3 });
	});

	it('rows know their event and parent (for the link)', () => {
		const { upcoming } = eventList(
			[
				{ id: 'p', data: { title: 'Serie' } },
				{ id: 'k', data: { start_date: '2027-01-05T18:00:00Z', parent_event: { id: 'p' } } }
			],
			now
		);
		expect(upcoming[0]._eventId).toBe('k');
		expect(upcoming[0]._parentId).toBe('p');
	});

	it('eventPages maps events to the first page showing them (variation Standard only)', () => {
		const slice = (variation: string, id: string) => ({
			slice_type: 'globale_events',
			variation,
			primary: { events: { id } }
		});
		const pages = eventPages([
			{
				id: 'p1',
				type: 'page',
				uid: 'a',
				lang: 'de-ch',
				url: '/a',
				data: { slices: [slice('liste', 'e1')] }
			},
			{
				id: 'p2',
				type: 'page',
				uid: 'b',
				lang: 'de-ch',
				url: '/b',
				data: { slices: [slice('default', 'e1')] }
			},
			{
				id: 'p3',
				type: 'page',
				uid: 'c',
				lang: 'de-ch',
				url: '/c',
				data: { slices: [slice('default', 'e1')] }
			}
		]);
		expect(pages.get('e1')?.url).toBe('/b');
		expect(pages.has('e2')).toBe(false);
	});
});
