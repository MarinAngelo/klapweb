import { describe, expect, it } from 'vitest';
import { linkTarget } from './documentLinks';

describe('linkTarget', () => {
	it('keeps «Open in new tab» of web links', () => {
		expect(linkTarget('https://example.ch', '_blank', 'Web')).toBe('_blank');
		expect(linkTarget('https://example.ch', undefined, 'Web')).toBeUndefined();
	});
	it('opens media library links always in a new tab', () => {
		expect(linkTarget('https://x.cdn.prismic.io/x/file.pdf', undefined, 'Media')).toBe('_blank');
	});
	it('never opens mailto:/tel: in a new tab', () => {
		expect(linkTarget('mailto:info@example.ch', '_blank', 'Web')).toBeUndefined();
		expect(linkTarget('tel:+41441234567', '_blank', 'Web')).toBeUndefined();
	});
});
