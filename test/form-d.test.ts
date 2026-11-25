import { describe, expect, it } from 'vitest';
import { parseFormDXml } from '../src/sec/form-d.js';

const SAMPLE_FORM_D_XML = `<?xml version="1.0"?>
<edgarSubmission>
    <schemaVersion>X0708</schemaVersion>
    <submissionType>D/A</submissionType>
    <testOrLive>LIVE</testOrLive>
    <primaryIssuer>
        <cik>0002164008</cik>
        <entityName>HyperNova AI Systems Inc.</entityName>
        <issuerAddress>
            <street1>695 TOWN CENTER DRIVE</street1>
            <street2>SUITE 1100</street2>
            <city>SAN FRANCISCO</city>
            <stateOrCountry>CA</stateOrCountry>
            <zipCode>94105</zipCode>
        </issuerAddress>
        <issuerPhoneNumber>415-555-0199</issuerPhoneNumber>
        <jurisdictionOfInc>DELAWARE</jurisdictionOfInc>
        <entityType>Corporation</entityType>
        <yearOfInc>
            <withinFiveYears>true</withinFiveYears>
            <value>2025</value>
        </yearOfInc>
    </primaryIssuer>
    <relatedPersonsList>
        <relatedPersonInfo>
            <relatedPersonName>
                <firstName>Elena</firstName>
                <middleName>M.</middleName>
                <lastName>Vance</lastName>
            </relatedPersonName>
            <relatedPersonAddress>
                <street1>742 Evergreen Terrace</street1>
                <street2>Apt 4B</street2>
                <city>Palo Alto</city>
                <stateOrCountry>CA</stateOrCountry>
                <zipCode>94301</zipCode>
            </relatedPersonAddress>
            <relatedPersonRelationshipList>
                <relationship>Executive Officer</relationship>
                <relationship>Director</relationship>
            </relatedPersonRelationshipList>
            <relationshipClarification>Chief Executive Officer</relationshipClarification>
        </relatedPersonInfo>
        <relatedPersonInfo>
            <relatedPersonName>
                <firstName>Marcus</firstName>
                <lastName>Chen</lastName>
            </relatedPersonName>
            <relatedPersonAddress>
                <street1>100 Private Residence Lane</street1>
                <city>Menlo Park</city>
                <stateOrCountry>CA</stateOrCountry>
                <zipCode>94025</zipCode>
            </relatedPersonAddress>
            <relatedPersonRelationshipList>
                <relationship>Promoter</relationship>
            </relatedPersonRelationshipList>
        </relatedPersonInfo>
    </relatedPersonsList>
    <offeringData>
        <industryGroup>
            <industryGroupType>Other Technology</industryGroupType>
        </industryGroup>
        <issuerSize>
            <revenueRange>$1 - $1,000,000</revenueRange>
        </issuerSize>
        <federalExemptionsExclusions>
            <item>06b</item>
            <item>3C.1</item>
        </federalExemptionsExclusions>
        <typeOfFiling>
            <newOrAmendment>
                <isAmendment>true</isAmendment>
            </newOrAmendment>
            <dateOfFirstSale>
                <value>2026-11-01</value>
            </dateOfFirstSale>
        </typeOfFiling>
        <typesOfSecuritiesOffered>
            <isEquityType>true</isEquityType>
            <isDebtType>false</isDebtType>
            <isPooledInvestmentFundType>false</isPooledInvestmentFundType>
        </typesOfSecuritiesOffered>
        <minimumInvestmentAccepted>25000</minimumInvestmentAccepted>
        <offeringSalesAmounts>
            <totalOfferingAmount>15000000</totalOfferingAmount>
            <totalAmountSold>12500000</totalAmountSold>
            <totalRemaining>2500000</totalRemaining>
        </offeringSalesAmounts>
        <investors>
            <hasNonAccreditedInvestors>false</hasNonAccreditedInvestors>
            <totalNumberAlreadyInvested>14</totalNumberAlreadyInvested>
        </investors>
    </offeringData>
</edgarSubmission>`;

const INDEFINITE_FUND_XML = `<?xml version="1.0"?>
<edgarSubmission>
    <submissionType>D</submissionType>
    <primaryIssuer>
        <cik>1999999</cik>
        <entityName>Apex Ventures IV LP</entityName>
        <issuerAddress>
            <city>NEW YORK</city>
            <stateOrCountry>NY</stateOrCountry>
        </issuerAddress>
        <entityType>Limited Partnership</entityType>
        <yearOfInc>
            <overFiveYears>true</overFiveYears>
        </yearOfInc>
    </primaryIssuer>
    <offeringData>
        <industryGroup>
            <industryGroupType>Pooled Investment Fund</industryGroupType>
        </industryGroup>
        <issuerSize>
            <aggregateNetAssetValueRange>Decline to Disclose</aggregateNetAssetValueRange>
        </issuerSize>
        <typesOfSecuritiesOffered>
            <isPooledInvestmentFundType>true</isPooledInvestmentFundType>
        </typesOfSecuritiesOffered>
        <offeringSalesAmounts>
            <totalOfferingAmount>Indefinite</totalOfferingAmount>
            <totalAmountSold>50000000</totalAmountSold>
            <totalRemaining>Indefinite</totalRemaining>
        </offeringSalesAmounts>
    </offeringData>
</edgarSubmission>`;

describe('Form D XML parser & Zero-PII enforcement', () => {
    it('extracts all structured offering fields and related persons', () => {
        const record = parseFormDXml(SAMPLE_FORM_D_XML, {
            filingDate: '2026-11-24',
            accessionNumber: '0002164008-26-000004',
        });

        expect(record.mode).toBe('form_d');
        expect(record.formType).toBe('D/A');
        expect(record.issuerName).toBe('HyperNova AI Systems Inc.');
        expect(record.cik).toBe('0002164008');
        expect(record.entityType).toBe('Corporation');
        expect(record.yearOfIncorporation).toBe('2025');
        expect(record.jurisdictionOfInc).toBe('DELAWARE');
        expect(record.issuerCity).toBe('SAN FRANCISCO');
        expect(record.issuerState).toBe('CA');
        expect(record.industryGroupType).toBe('Other Technology');
        expect(record.revenueRange).toBe('$1 - $1,000,000');
        expect(record.totalOfferingAmount).toBe(15_000_000);
        expect(record.totalAmountSold).toBe(12_500_000);
        expect(record.totalRemaining).toBe(2_500_000);
        expect(record.minimumInvestmentAccepted).toBe(25_000);
        expect(record.isEquity).toBe(true);
        expect(record.isDebt).toBe(false);
        expect(record.isPooledInvestmentFund).toBe(false);
        expect(record.federalExemptions).toEqual(['06b', '3C.1']);
        expect(record.dateOfFirstSale).toBe('2026-11-01');
        expect(record.hasNonAccreditedInvestors).toBe(false);
        expect(record.totalNumberAlreadyInvested).toBe(14);
        expect(record.relatedPersons).toEqual([
            {
                name: 'Elena M. Vance',
                roles: ['Executive Officer', 'Director'],
                clarification: 'Chief Executive Officer',
            },
            {
                name: 'Marcus Chen',
                roles: ['Promoter'],
                clarification: null,
            },
        ]);
        expect(record.secFilingUrl).toBe(
            'https://www.sec.gov/Archives/edgar/data/2164008/000216400826000004/0002164008-26-000004-index.htm',
        );
        expect(record.xmlUrl).toBe(
            'https://www.sec.gov/Archives/edgar/data/2164008/000216400826000004/primary_doc.xml',
        );
    });

    it('strictly strips personal residential addresses, zip codes, and phone numbers (Zero Personal PII)', () => {
        const record = parseFormDXml(SAMPLE_FORM_D_XML, {
            filingDate: '2026-11-24',
            accessionNumber: '0002164008-26-000004',
        });

        const serialized = JSON.stringify(record);
        // No street addresses, apartments, zip codes, or phone numbers anywhere in output
        expect(serialized).not.toContain('695 TOWN CENTER');
        expect(serialized).not.toContain('SUITE 1100');
        expect(serialized).not.toContain('94105');
        expect(serialized).not.toContain('415-555-0199');
        expect(serialized).not.toContain('742 Evergreen Terrace');
        expect(serialized).not.toContain('Apt 4B');
        expect(serialized).not.toContain('94301');
        expect(serialized).not.toContain('100 Private Residence Lane');
        expect(serialized).not.toContain('94025');
    });

    it('handles Indefinite offering amounts, overFiveYears, and pooled investment funds', () => {
        const record = parseFormDXml(INDEFINITE_FUND_XML, {
            filingDate: '2026-11-25',
            accessionNumber: '0001999999-26-000001',
        });

        expect(record.cik).toBe('0001999999');
        expect(record.yearOfIncorporation).toBe('Over Five Years');
        expect(record.totalOfferingAmount).toBe('Indefinite');
        expect(record.totalAmountSold).toBe(50_000_000);
        expect(record.totalRemaining).toBeNull();
        expect(record.isPooledInvestmentFund).toBe(true);
        expect(record.revenueRange).toBe('Decline to Disclose');
    });
});
