/**
 * US state artist–dealer consignment statutes.
 *
 * Easelkeep only *cites* these laws in the agreements it prints; it does not
 * interpret them. Each entry records whether it was checked against the
 * official statute text published by the state (`verified`, with the
 * official page in `source`). Entries that could not be checked show a
 * caution in the app and on the printed agreement. Statutes change: anyone
 * can correct an entry through the "Consignment law correction" issue form.
 *
 * Hawaii and Louisiana appear on some published lists, but no artist
 * consignment statute could be confirmed for either (Hawaii's ch. 481F
 * covers the sale of prints; Louisiana's R.S. 51:2151 is a moral-rights
 * act). They are treated as states without a statute until confirmed.
 */

import { fmtDate } from '../domain/format';

export type Protection = 'trust' | 'bailment' | 'priority' | 'exempt';
export type WrittenRule = 'required' | 'required_for_waiver' | 'not_required' | null;

export interface StateLaw {
  code: string;
  name: string;
  citation: string;
  protection: Protection;
  /** Consigned works are trust property for the artist. */
  trustProperty: boolean | null;
  /** Sale proceeds are trust funds for the artist. */
  trustProceeds: boolean | null;
  written: WrittenRule;
  /** Days within which the statute expects the artist to be paid, if it says. */
  paymentDays: number | null;
  notes: string;
  /** The page the entry was checked against (official where `verified`). */
  source: string;
  /** Date (YYYY-MM-DD) the entry was checked against the official text, or null. */
  verified: string | null;
  /** A term the statute makes a condition of its protection, printed in the agreement. */
  agreementTerm?: string;
  /** False when the creditor protection covers the works but not the sale proceeds. */
  proceedsCovered?: boolean;
  /** A plain-language summary for the app, when the generic one would mislead. */
  summary?: string;
}

export const STATE_NAMES: Record<string, string> = {
  AL: 'Alabama',
  AK: 'Alaska',
  AZ: 'Arizona',
  AR: 'Arkansas',
  CA: 'California',
  CO: 'Colorado',
  CT: 'Connecticut',
  DE: 'Delaware',
  DC: 'District of Columbia',
  FL: 'Florida',
  GA: 'Georgia',
  HI: 'Hawaii',
  ID: 'Idaho',
  IL: 'Illinois',
  IN: 'Indiana',
  IA: 'Iowa',
  KS: 'Kansas',
  KY: 'Kentucky',
  LA: 'Louisiana',
  ME: 'Maine',
  MD: 'Maryland',
  MA: 'Massachusetts',
  MI: 'Michigan',
  MN: 'Minnesota',
  MS: 'Mississippi',
  MO: 'Missouri',
  MT: 'Montana',
  NE: 'Nebraska',
  NV: 'Nevada',
  NH: 'New Hampshire',
  NJ: 'New Jersey',
  NM: 'New Mexico',
  NY: 'New York',
  NC: 'North Carolina',
  ND: 'North Dakota',
  OH: 'Ohio',
  OK: 'Oklahoma',
  OR: 'Oregon',
  PA: 'Pennsylvania',
  RI: 'Rhode Island',
  SC: 'South Carolina',
  SD: 'South Dakota',
  TN: 'Tennessee',
  TX: 'Texas',
  UT: 'Utah',
  VT: 'Vermont',
  VA: 'Virginia',
  WA: 'Washington',
  WV: 'West Virginia',
  WI: 'Wisconsin',
  WY: 'Wyoming',
};

const law = (l: StateLaw): StateLaw => l;

export const STATE_LAWS: readonly StateLaw[] = [
  law({
    code: 'AK',
    name: 'Alaska',
    citation: 'Alaska Stat. §§ 45.65.200–45.65.250',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'required_for_waiver',
    paymentDays: 30,
    notes:
      'The dealer is strictly liable for loss or damage and must remit proceeds within 30 days of receipt.',
    source: 'https://www.akleg.gov/basis/statutes.asp#45.65.200',
    verified: '2026-12-12',
  }),
  law({
    code: 'AZ',
    name: 'Arizona',
    citation: 'Ariz. Rev. Stat. §§ 44-1771 to 44-1778',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'required',
    paymentDays: null,
    notes:
      'A written contract made before or at acceptance must state the value, the time for payment and the minimum price; money due must be paid monthly. Crafts are covered.',
    source: 'https://www.azleg.gov/ars/44/01775.htm',
    verified: '2026-12-12',
  }),
  law({
    code: 'AR',
    name: 'Arkansas',
    citation: 'Ark. Code Ann. §§ 4-73-201 to 4-73-207',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: null,
    paymentDays: null,
    notes: 'Consigned works and proceeds are exempt from the dealer’s creditors.',
    source:
      'https://law.justia.com/codes/arkansas/2019/title-4/subtitle-6/chapter-73/subchapter-2/section-4-73-207/',
    verified: null,
  }),
  law({
    code: 'CA',
    name: 'California',
    citation: 'Cal. Civ. Code §§ 1738–1738.9',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'not_required',
    paymentDays: null,
    notes:
      'Covers fine art consigned by the artist who made it; a contract term waiving these protections is void.',
    source:
      'https://law.justia.com/codes/california/code-civ/division-3/part-4/title-1/chapter-2/section-1738-6/',
    verified: null,
  }),
  law({
    code: 'CO',
    name: 'Colorado',
    citation: 'Colo. Rev. Stat. §§ 6-15-101 to 6-15-104',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: null,
    paymentDays: null,
    notes:
      'Any oral or written waiver is void; the dealer is strictly liable for loss or damage, and a violation costs $50 plus actual damages.',
    source: 'https://content.leg.colorado.gov/sites/default/files/images/olls/crs2024-title-06.pdf',
    verified: '2026-12-12',
  }),
  law({
    code: 'CT',
    name: 'Connecticut',
    citation: 'Conn. Gen. Stat. §§ 42-116k to 42-116m',
    protection: 'trust',
    trustProperty: null,
    trustProceeds: true,
    written: 'required',
    paymentDays: null,
    notes:
      'The contract must cover the payment schedule, liability for loss, a written minimum price and consent to display; the consignment must be publicly noted.',
    source: 'https://www.cga.ct.gov/current/pub/chap_737a.htm',
    verified: null,
  }),
  law({
    code: 'FL',
    name: 'Florida',
    citation: 'Fla. Stat. §§ 686.501–686.506',
    protection: 'priority',
    trustProperty: false,
    trustProceeds: true,
    written: 'required',
    paymentDays: null,
    notes:
      'Sale proceeds are held in trust, and the artist’s work and share of proceeds have priority over the dealer’s creditors; works priced at $100 or less are excluded.',
    source: 'https://www.flsenate.gov/Laws/Statutes/2026/686.503',
    verified: '2026-12-12',
  }),
  law({
    code: 'GA',
    name: 'Georgia',
    citation: 'Ga. Code Ann. §§ 10-1-520 to 10-1-529',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'required',
    paymentDays: null,
    notes: 'The contract must state the value, the time for payment and the minimum price.',
    source: 'https://law.justia.com/codes/georgia/title-10/chapter-1/article-17a/section-10-1-524/',
    verified: null,
  }),
  law({
    code: 'ID',
    name: 'Idaho',
    citation: 'Idaho Code §§ 28-11-101 to 28-11-106',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'required',
    paymentDays: null,
    notes:
      'The relationship must be defined in writing and renewed at least every three years; waivers are void.',
    source: 'https://legislature.idaho.gov/statutesrules/idstat/Title28/T28CH11/SECT28-11-103/',
    verified: '2026-12-12',
    agreementTerm:
      'The parties shall renew this agreement in writing at least every three years, as Idaho Code § 28-11-103(1) requires.',
  }),
  law({
    code: 'IL',
    name: 'Illinois',
    citation: '815 ILCS 320 (Consignment of Art Act)',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'required',
    paymentDays: 30,
    notes:
      'A written contract stating the value, payment time and commission must be signed before or within 7 days of acceptance.',
    source: 'https://www.ilga.gov/legislation/ilcs/ilcs3.asp?ActID=2329&ChapterID=67',
    verified: null,
  }),
  law({
    code: 'IA',
    name: 'Iowa',
    citation: 'Iowa Code §§ 556D.1–556D.5',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'required_for_waiver',
    paymentDays: null,
    notes:
      'A contract (not expressly a written one) must cover payment timing, the price and commission and consent to display; dealer waivers are void, but the artist may waive loss liability in writing.',
    source: 'https://www.legis.iowa.gov/docs/code/556D.pdf',
    verified: '2026-12-12',
  }),
  law({
    code: 'KY',
    name: 'Kentucky',
    citation: 'Ky. Rev. Stat. §§ 365.850–365.875',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: null,
    paymentDays: null,
    notes: 'Waiver is prohibited; the consignee is responsible for loss or damage.',
    source: 'https://apps.legislature.ky.gov/law/statutes/statute.aspx?id=34864',
    verified: '2026-12-12',
  }),
  law({
    code: 'MD',
    name: 'Maryland',
    citation: 'Md. Code, Com. Law §§ 11-8A-01 to 11-8A-04',
    protection: 'bailment',
    trustProperty: false,
    trustProceeds: false,
    written: null,
    paymentDays: null,
    notes:
      'Works and proceeds are bailment property in which the dealer has no interest, exempt from the dealer’s creditors.',
    source: 'https://mgaleg.maryland.gov/mgawebsite/Laws/StatuteText?article=gcl&section=11-8A-02',
    verified: '2026-12-12',
  }),
  law({
    code: 'MA',
    name: 'Massachusetts',
    citation: 'Mass. Gen. Laws ch. 104A',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: null,
    paymentDays: 90,
    notes:
      'Payment is due within 90 days, with interest, costs and attorney’s fees if late and treble damages after 180 days; waivers are void.',
    source: 'https://malegislature.gov/Laws/GeneralLaws/PartI/TitleXV/Chapter104A',
    verified: '2026-12-12',
  }),
  law({
    code: 'MI',
    name: 'Michigan',
    citation: 'Mich. Comp. Laws §§ 442.311–442.315',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: null,
    paymentDays: null,
    notes:
      'The dealer must give a written receipt describing the works and the consignment at acceptance.',
    source: 'https://www.legislature.mi.gov/Laws/MCL?objectName=mcl-Act-90-of-1970',
    verified: '2026-12-12',
  }),
  law({
    code: 'MN',
    name: 'Minnesota',
    citation: 'Minn. Stat. §§ 324.01–324.05',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'required_for_waiver',
    paymentDays: null,
    notes:
      'Proceeds go first to the artist’s balance unless the artist agrees otherwise in writing.',
    source: 'https://www.revisor.mn.gov/statutes/cite/324/full',
    verified: '2026-12-12',
  }),
  law({
    code: 'MO',
    name: 'Missouri',
    citation: 'Mo. Rev. Stat. §§ 407.900–407.910',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'required',
    paymentDays: null,
    notes:
      'A written contract must cover the payment schedule, liability for loss, a written minimum price and consent to display; the proceeds trust may be waived only in a clear, conspicuous writing signed by the artist.',
    source: 'https://revisor.mo.gov/main/OneSection.aspx?section=407.902',
    verified: '2026-12-12',
  }),
  law({
    code: 'MT',
    name: 'Montana',
    citation: 'Mont. Code Ann. §§ 22-2-501 to 22-2-505',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'required',
    paymentDays: null,
    notes:
      'The relationship must be defined in writing and renewed at least every 3 years; waivers are void, and the law is exempt from Montana’s Uniform Commercial Code.',
    source: 'https://mca.legmt.gov/bills/mca/title_0220/chapter_0020/part_0050/sections_index.html',
    verified: '2026-12-12',
    agreementTerm:
      'The parties shall renew this agreement in writing at least every three years, as Mont. Code Ann. § 22-2-503(1) requires.',
  }),
  law({
    code: 'NH',
    name: 'New Hampshire',
    citation: 'N.H. Rev. Stat. Ann. §§ 352:3–352:12',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'required',
    paymentDays: null,
    notes:
      'The contract must state the value, payment time, minimum price, fee and removal date; waivers are void.',
    source: 'https://law.justia.com/codes/new-hampshire/title-xxxi/chapter-352/section-352-7/',
    verified: null,
  }),
  law({
    code: 'NJ',
    name: 'New Jersey',
    citation: 'N.J. Stat. Ann. §§ 12A:2-329 to 12A:2-336',
    protection: 'exempt',
    trustProperty: false,
    trustProceeds: null,
    written: 'required_for_waiver',
    paymentDays: null,
    notes:
      'The dealer must give a written receipt setting out the terms before acceptance. The work escapes the dealer’s creditors only if marked as consigned, if creditors know the dealer sells others’ work, or after a UCC filing. Crafts are covered.',
    source:
      'https://lis.njleg.state.nj.us/nxt/gateway.dll/statutes/1/8260/8330?f=templates$fn=document-frameset.htm$3.0',
    verified: '2026-12-12',
    agreementTerm:
      'To keep this protection, the Consignee shall place a sign on each Work stating that it is on consignment, one of the conditions set by N.J. Stat. Ann. § 12A:2-332(1).',
    proceedsCovered: false,
    summary:
      'Consigned art is out of reach of the gallery’s creditors if it is marked as on consignment, the creditors know the gallery sells others’ work, or you make a UCC filing.',
  }),
  law({
    code: 'NM',
    name: 'New Mexico',
    citation: 'N.M. Stat. Ann. §§ 56-11-1 to 56-11-3',
    protection: 'priority',
    trustProperty: false,
    trustProceeds: false,
    written: null,
    paymentDays: null,
    notes:
      'Gives the artist priority over the dealer’s creditors for the work and the artist’s share of proceeds.',
    source: 'https://law.justia.com/codes/new-mexico/chapter-56/article-11/',
    verified: null,
  }),
  law({
    code: 'NY',
    name: 'New York',
    citation: 'N.Y. Arts & Cult. Aff. Law § 12.01',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'required_for_waiver',
    paymentDays: null,
    notes:
      'Only the trust-funds clause can be waived, in a signed writing, and never for the first $2,500 of proceeds in any 12 months.',
    source: 'https://www.nysenate.gov/legislation/laws/ACA/12.01',
    verified: '2026-12-12',
  }),
  law({
    code: 'NC',
    name: 'North Carolina',
    citation: 'N.C. Gen. Stat. §§ 25C-1 to 25C-5',
    protection: 'bailment',
    trustProperty: false,
    trustProceeds: false,
    written: null,
    paymentDays: null,
    notes: 'Works and proceeds are bailment property, exempt from the dealer’s creditors.',
    source: 'https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/ByChapter/Chapter_25C.html',
    verified: '2026-12-12',
  }),
  law({
    code: 'OH',
    name: 'Ohio',
    citation: 'Ohio Rev. Code §§ 5815.41–5815.48',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'required',
    paymentDays: null,
    notes: 'The written contract must state when proceeds will be paid. Crafts are covered.',
    source: 'https://codes.ohio.gov/ohio-revised-code/section-5815.42',
    verified: '2026-12-12',
  }),
  law({
    code: 'OR',
    name: 'Oregon',
    citation: 'Or. Rev. Stat. §§ 359.200–359.255',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'required',
    paymentDays: 30,
    notes:
      'Proceeds are due within 30 days of receipt unless the artist agrees otherwise in writing; waivers are void.',
    source: 'https://www.oregonlegislature.gov/bills_laws/ors/ors359.html',
    verified: '2026-12-12',
  }),
  law({
    code: 'PA',
    name: 'Pennsylvania',
    citation: '73 P.S. §§ 2121–2130 (Artworks Consignment Act)',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'required_for_waiver',
    paymentDays: null,
    notes:
      'The dealer must give a written receipt describing the work and terms before acceptance. Crafts are covered.',
    source: 'https://www.legis.state.pa.us/WU01/LI/LI/US/PDF/1986/0/0162..PDF',
    verified: null,
  }),
  law({
    code: 'RI',
    name: 'Rhode Island',
    citation: 'R.I. Gen. Laws § 5-62-7',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'required_for_waiver',
    paymentDays: null,
    notes:
      'Only the trust-funds clause may be waived, in a signed writing, and never for the first $2,500 of proceeds in any 12 months.',
    source: 'https://webserver.rilegislature.gov/Statutes/TITLE5/5-62/5-62-7.htm',
    verified: '2026-12-12',
  }),
  law({
    code: 'TN',
    name: 'Tennessee',
    citation: 'Tenn. Code Ann. §§ 47-25-1001 to 47-25-1006',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: null,
    paymentDays: null,
    notes: 'Waivers are void, except that a cooperative may waive liability for loss or damage.',
    source:
      'https://abcnashville.org/so-youre-thinking-of-entering-into-a-contract-with-a-gallery/',
    verified: null,
  }),
  law({
    code: 'TX',
    name: 'Texas',
    citation: 'Tex. Occ. Code ch. 2101 (Artists’ Consignment Act)',
    protection: 'exempt',
    trustProperty: false,
    trustProceeds: false,
    written: null,
    paymentDays: null,
    notes:
      'A work delivered for exhibition or sale and its sale proceeds are exempt from the dealer’s creditors. Pottery, weaving and quilts count as art, and sound recordings are covered too.',
    source: 'https://tcss.legis.texas.gov/resources/OC/htm/OC.2101.htm',
    verified: '2026-12-12',
  }),
  law({
    code: 'WA',
    name: 'Washington',
    citation: 'Wash. Rev. Code ch. 18.110',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'required',
    paymentDays: 30,
    notes:
      'Trust funds are due within 30 days of receipt unless the parties agree otherwise in writing; waivers are void.',
    source: 'https://app.leg.wa.gov/rcw/default.aspx?cite=18.110&full=true',
    verified: '2026-12-12',
  }),
  law({
    code: 'WI',
    name: 'Wisconsin',
    citation: 'Wis. Stat. §§ 129.01–129.08',
    protection: 'trust',
    trustProperty: true,
    trustProceeds: true,
    written: 'required',
    paymentDays: null,
    notes:
      'The contract must state the value, payment time and minimum price; display needs the artist’s written consent; waivers are void.',
    source: 'https://docs.legis.wisconsin.gov/statutes/statutes/129',
    verified: null,
  }),
];

const BY_CODE = new Map(STATE_LAWS.map((l) => [l.code, l]));

export function lawFor(code: string | null | undefined): StateLaw | undefined {
  return code ? BY_CODE.get(code.toUpperCase()) : undefined;
}

export function stateName(code: string | null | undefined): string {
  return (code && STATE_NAMES[code.toUpperCase()]) || code || '';
}

/** One plain sentence describing what the law does, for the UI. */
export function lawSummary(law: StateLaw): string {
  if (law.summary) return law.summary;
  switch (law.protection) {
    case 'trust':
      return law.trustProceeds
        ? 'Consigned art and the money from its sale are held in trust for you, out of reach of the gallery’s creditors.'
        : 'Consigned art is held in trust for you, out of reach of the gallery’s creditors.';
    case 'bailment':
      return 'Consigned art and its proceeds stay your property, held in bailment and out of reach of the gallery’s creditors.';
    case 'priority':
      return law.trustProceeds
        ? 'You come ahead of the gallery’s creditors for your work, and the money from its sale is held in trust for you.'
        : 'You come ahead of the gallery’s creditors for your work and your share of any sale.';
    case 'exempt':
      return 'Consigned art and its proceeds are exempt from the gallery’s creditors.';
  }
}

/** The same summary in the third person, for documents both parties read. */
export function lawSummaryFormal(law: StateLaw): string {
  return lawSummary(law)
    .replace('held in trust for you', 'held in trust for the artist')
    .replace('stay your property', 'stay the artist’s property')
    .replace('You come ahead of', 'The artist comes ahead of')
    .replace('for your work, and', 'for the work, and')
    .replace('or you make', 'or the artist makes')
    .replace('your work and your share', 'the work and the artist’s share');
}

/** The agreement clause that cites the statute (or the fallback). */
export function protectionClause(code: string | null | undefined, stateLabel?: string): string {
  const l = lawFor(code);
  if (!l) {
    const where = stateLabel || stateName(code) || 'the state where the Works are held';
    return (
      `The parties intend a true consignment. Title to each Work remains with the Artist until the Artist has been paid in full, ` +
      `and the Consignee acquires no ownership interest in any Work or in the Artist's share of any proceeds. The Consignee shall not pledge, ` +
      `encumber or grant a security interest in any Work, and shall keep the Works and the Artist's share of proceeds separate from its own property. ` +
      `No artist-consignment statute was found for ${where}; the Artist may wish to file a UCC-1 financing statement to give public notice of the consignment.`
    );
  }
  const cite = `Under ${l.citation}`;
  let core: string;
  switch (l.protection) {
    case 'bailment':
      core =
        `${cite}, the Consignee holds the Works as bailee of the Artist: the Works and the proceeds of their sale are bailment property ` +
        `in which the Consignee has no legal or equitable interest, and they are not subject to the claims, liens or security interests of the Consignee's creditors.`;
      break;
    case 'priority':
      core =
        `${cite}, the Works and the Artist's share of the proceeds have priority over the claims, liens and security interests of the Consignee's creditors` +
        (l.trustProceeds
          ? `, and the proceeds of any sale are held in trust for the Artist until the Artist’s share is paid in full.`
          : '.');
      break;
    case 'exempt':
      core =
        l.proceedsCovered === false
          ? `${cite}, the Works are not subject to the claims, liens or security interests of the Consignee's creditors.`
          : `${cite}, the Works and the Artist's share of the proceeds are not subject to the claims, liens or security interests of the Consignee's creditors.`;
      break;
    case 'trust': {
      const works = l.trustProperty
        ? 'the Works are trust property held by the Consignee for the benefit of the Artist'
        : 'the Works remain the property of the Artist until sold and paid for in full';
      const proceeds = l.trustProceeds
        ? ', and the proceeds of any sale are trust funds held for the Artist until the Artist’s share is paid in full'
        : '';
      core =
        `${cite}, ${works}${proceeds}. ` +
        `Neither the Works nor the Artist's share of the proceeds are subject to the claims, liens or security interests of the Consignee's creditors.`;
      break;
    }
  }
  return [
    core,
    l.agreementTerm,
    'Nothing in this agreement waives any protection that law gives the Artist.',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Whether the entry was checked against the official text, in words. */
export function verificationNote(law: StateLaw): string {
  return law.verified
    ? `Checked against the official ${law.name} statute text on ${fmtDate(law.verified, true)}.`
    : `Easelkeep could not check this entry against the official ${law.name} statute text; confirm the citation before relying on it.`;
}
