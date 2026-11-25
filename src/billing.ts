import { Actor, log } from 'apify';

export const PPE_EVENT_NAME = 'filing-extracted';

export interface ChargeResult {
    eventName: string;
    charged: boolean;
    count: number;
    note: string | null;
}

/**
 * Charges Apify Pay-Per-Event (PPE) for extracted filings via `Actor.charge`.
 * Gracefully degrades when running locally or when PPE pricing is not enabled on the run.
 */
export async function chargeFilingsExtracted(count: number): Promise<ChargeResult> {
    if (count <= 0) {
        return {
            eventName: PPE_EVENT_NAME,
            charged: false,
            count: 0,
            note: 'No filings extracted; skipped PPE charge.',
        };
    }

    const actorWithCharge = Actor as unknown as {
        charge?: (params: { eventName: string; count?: number }) => Promise<unknown>;
    };

    if (typeof actorWithCharge.charge !== 'function') {
        return {
            eventName: PPE_EVENT_NAME,
            charged: false,
            count,
            note: 'Actor.charge() unavailable in current SDK runtime.',
        };
    }

    try {
        await actorWithCharge.charge({
            eventName: PPE_EVENT_NAME,
            count,
        });
        return {
            eventName: PPE_EVENT_NAME,
            charged: true,
            count,
            note: null,
        };
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        log.debug(`PPE charge skipped/gracefully degraded: ${message}`);
        return {
            eventName: PPE_EVENT_NAME,
            charged: false,
            count,
            note: `Graceful local/non-PPE fallback: ${message}`,
        };
    }
}
