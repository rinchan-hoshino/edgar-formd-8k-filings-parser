import { describe, expect, it } from 'vitest';
import { map8KItemCode, map8KItems, normalize8KItemCode } from '../src/sec/item-codes.js';

describe('Form 8-K item code mapping', () => {
    it('normalizes item prefixes and whitespace', () => {
        expect(normalize8KItemCode(' 1.01 ')).toBe('1.01');
        expect(normalize8KItemCode('Item 5.02')).toBe('5.02');
    });

    it('maps official SEC 8-K item codes to human- and LLM-readable labels', () => {
        expect(map8KItemCode('1.01')).toBe('Item 1.01: Entry into a Material Definitive Agreement');
        expect(map8KItemCode('1.05')).toBe('Item 1.05: Material Cybersecurity Incidents');
        expect(map8KItemCode('2.01')).toBe(
            'Item 2.01: Completion of Acquisition or Disposition of Assets',
        );
        expect(map8KItemCode('5.02')).toBe(
            'Item 5.02: Departure of Directors or Certain Officers; Election of Directors; Appointment of Certain Officers',
        );
    });

    it('deduplicates codes and handles unknown codes gracefully', () => {
        expect(map8KItems(['1.01', 'Item 1.01', '9.01', '99.99'])).toEqual([
            'Item 1.01: Entry into a Material Definitive Agreement',
            'Item 9.01: Financial Statements and Exhibits',
            'Item 99.99',
        ]);
    });
});
