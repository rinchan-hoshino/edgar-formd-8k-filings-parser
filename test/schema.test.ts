import { describe, expect, it } from 'vitest';
import { parseActorInput, resolveDateWindow } from '../src/schema.js';
import { htmlToCleanExcerpt } from '../src/sec/submissions.js';

describe('Actor input schema & helpers', () => {
    it('provides zero-config Form D defaults when launched with empty or null input', () => {
        const fromNull = parseActorInput(null);
        expect(fromNull.modes).toEqual(['form_d']);
        expect(fromNull.keyword).toBe('technology');
        expect(fromNull.maxResults).toBe(20);
        expect(fromNull.daysBack).toBe(14);

        const fromEmpty = parseActorInput({});
        expect(fromEmpty.modes).toEqual(['form_d']);
        expect(fromEmpty.keyword).toBe('technology');
    });

    it('normalizes states and formTypes to uppercase', () => {
        const parsed = parseActorInput({
            modes: ['company_filings'],
            tickersOrCiks: ['nvda', 'aapl'],
            states: ['ca', 'ny'],
            formTypes: ['10-k', '10-q'],
        });
        expect(parsed.states).toEqual(['CA', 'NY']);
        expect(parsed.formTypes).toEqual(['10-K', '10-Q']);
    });

    it('computes UTC date window from daysBack or explicit startDate/endDate', () => {
        const fixedNow = new Date('2026-11-25T12:00:00Z');
        expect(resolveDateWindow({ daysBack: 14 }, fixedNow)).toEqual({
            startDate: '2026-11-11',
            endDate: '2026-11-25',
        });
        expect(
            resolveDateWindow(
                { daysBack: 14, startDate: '2026-10-01', endDate: '2026-10-31' },
                fixedNow,
            ),
        ).toEqual({
            startDate: '2026-10-01',
            endDate: '2026-10-31',
        });
    });

    it('strips HTML tags and scripts into clean LLM-ready excerpts', () => {
        const html = `<html><head><style>body{color:red}</style></head><body><script>alert(1)</script><h1>Item 2.02</h1><p>Quarterly   revenue rose 42%.</p></body></html>`;
        expect(htmlToCleanExcerpt(html, 200)).toBe('Item 2.02Quarterly revenue rose 42%.');
        expect(htmlToCleanExcerpt(html, 15).endsWith('…')).toBe(true);
    });
});
