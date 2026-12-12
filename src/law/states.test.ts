import { describe, expect, it } from 'vitest';
import {
  STATE_LAWS,
  STATE_NAMES,
  lawFor,
  lawSummary,
  lawSummaryFormal,
  protectionClause,
  verificationNote,
} from './states';

describe('state consignment laws', () => {
  it('has one well-formed entry per state', () => {
    expect(STATE_LAWS.length).toBe(31);
    const codes = STATE_LAWS.map((l) => l.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const l of STATE_LAWS) {
      expect(STATE_NAMES[l.code]).toBe(l.name);
      expect(l.citation.length).toBeGreaterThan(8);
      expect(l.source).toMatch(/^https:\/\//);
      expect(lawSummary(l)).toMatch(/creditors/);
      expect(lawSummaryFormal(l)).not.toMatch(/\byou(r)?\b/i);
    }
  });

  it('records which entries were checked against official text', () => {
    for (const l of STATE_LAWS) {
      if (l.verified === null) continue;
      expect(l.verified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      // A verified entry must point at the state's own publication.
      expect(l.source).not.toMatch(/justia|findlaw|onecle|abcnashville/);
    }
    expect(verificationNote(lawFor('WA')!)).toMatch(
      /^Checked against the official Washington statute text on December 12, 2026\.$/,
    );
    expect(verificationNote(lawFor('GA')!)).toContain('could not check');
  });

  it('looks up case-insensitively', () => {
    expect(lawFor('ny')?.name).toBe('New York');
    expect(lawFor('HI')).toBeUndefined();
    expect(lawFor(null)).toBeUndefined();
  });

  it('cites the statute in the agreement clause with the right mechanism', () => {
    expect(protectionClause('CA')).toContain('Cal. Civ. Code §§ 1738–1738.9');
    expect(protectionClause('CA')).toContain('trust property');
    expect(protectionClause('MD')).toContain('bailee of the Artist');
    expect(protectionClause('MD')).toContain('bailment property');
    // Florida protects the work by priority and holds only the proceeds in trust.
    const fl = protectionClause('FL');
    expect(fl).toContain('have priority over the claims');
    expect(fl).toContain('proceeds of any sale are held in trust');
    expect(fl).not.toContain('trust property');
    // New Jersey's protection depends on marking the work as consigned.
    expect(protectionClause('NJ')).toContain('place a sign on each Work');
    expect(protectionClause('NJ')).not.toMatch(/trust/);
    // …and covers the works, not the sale proceeds.
    expect(protectionClause('NJ')).not.toContain('share of the proceeds');
    expect(protectionClause('TX')).toContain("the Works and the Artist's share of the proceeds");
    expect(lawSummary(lawFor('NJ')!)).toContain('marked as on consignment');
    expect(lawSummaryFormal(lawFor('NJ')!)).toContain('the artist makes a UCC filing');
    // Montana requires the written relationship to be renewed.
    expect(protectionClause('MT')).toContain('at least every three years');
    for (const l of STATE_LAWS) {
      expect(protectionClause(l.code)).toContain(l.citation);
      expect(protectionClause(l.code)).toMatch(
        /waives any protection that law gives the Artist\.$/,
      );
    }
    const fallback = protectionClause('HI');
    expect(fallback).toContain('true consignment');
    expect(fallback).toContain('Hawaii');
  });
});
