import { describe, expect, it } from 'vitest';
import {
  STATE_LAWS,
  STATE_NAMES,
  lawFor,
  lawSummary,
  lawSummaryFormal,
  protectionClause,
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
      expect(lawSummaryFormal(l)).not.toMatch(/\byou(r)?\b/);
    }
  });

  it('looks up case-insensitively', () => {
    expect(lawFor('ny')?.name).toBe('New York');
    expect(lawFor('HI')).toBeUndefined();
    expect(lawFor(null)).toBeUndefined();
  });

  it('cites the statute in the agreement clause', () => {
    expect(protectionClause('CA')).toContain('Cal. Civ. Code §§ 1738–1738.9');
    expect(protectionClause('CA')).toContain('trust property');
    expect(protectionClause('MD')).toContain('bailment property');
    const fallback = protectionClause('HI');
    expect(fallback).toContain('true consignment');
    expect(fallback).toContain('Hawaii');
  });
});
