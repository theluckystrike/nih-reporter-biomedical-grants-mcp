import { describe, expect, it } from 'vitest';
import {
  getGrantByProjectNum,
  getRecentFiscalYearGrants,
  InputError,
  searchGrantsByOrganization,
  searchGrantsByPi,
  searchNihGrants,
} from '../src/core.js';
import { TOOL_INFO } from '../src/tools.js';
import { normalizeProtocolVersion } from '../src/worker.js';
import type { FetchText } from '../src/types.js';

const SAMPLE_RESPONSE = JSON.stringify({
  meta: { total: 42, offset: 0, limit: 10 },
  results: [
    {
      appl_id: 11458941,
      project_num: '5R01AI187493-03',
      project_title: 'CRISPR Mechanisms in Viral Immunity',
      fiscal_year: 2026,
      award_amount: 413852,
      is_active: true,
      activity_code: 'R01',
      agency_ic_admin: { abbreviation: 'NIAID', name: 'National Institute of Allergy and Infectious Diseases' },
      organization: {
        org_name: 'UNIVERSITY OF TEXAS HLTH SCI CTR HOUSTON',
        org_city: 'HOUSTON',
        org_state: 'TX',
        org_country: 'UNITED STATES',
      },
      principal_investigators: [{ full_name: 'JANE DOE', first_name: 'JANE', last_name: 'DOE' }],
      project_start_date: '2024-09-01T00:00:00Z',
      project_end_date: '2029-08-31T00:00:00Z',
      abstract_text: 'This project studies CRISPR defense mechanisms in human innate immunity.',
    },
  ],
});

let lastBody: Record<string, any> | null = null;
const mockFetch: FetchText = async (_url, opts) => {
  lastBody = opts?.body ? JSON.parse(opts.body) : null;
  return SAMPLE_RESPONSE;
};

describe('nih-reporter-biomedical-grants-mcp', () => {
  it('registers all 5 expected tools', () => {
    expect(TOOL_INFO.map((t) => t.name)).toEqual([
      'search_nih_grants',
      'get_grant_by_project_num',
      'search_grants_by_organization',
      'search_grants_by_pi',
      'get_recent_fiscal_year_grants',
    ]);
  });

  it('searchNihGrants sends advanced_text_search and normalizes grants', async () => {
    const res = await searchNihGrants(mockFetch, {
      query: 'CRISPR',
      fiscalYears: [2026],
      activityCodes: ['r01'],
      activeOnly: true,
      limit: 5,
    });
    expect(res.total).toBe(42);
    expect(res.grants[0].projectNum).toBe('5R01AI187493-03');
    expect(res.grants[0].institute).toBe('NIAID');
    expect(lastBody?.criteria.activity_codes).toEqual(['R01']);
    expect(lastBody?.criteria.is_active).toBe(true);
  });

  it('searchNihGrants rejects short queries', async () => {
    await expect(searchNihGrants(mockFetch, { query: 'a' })).rejects.toThrow(InputError);
  });

  it('getGrantByProjectNum uppercases project number and returns full abstract', async () => {
    const res = await getGrantByProjectNum(mockFetch, { projectNum: '5r01ai187493-03' });
    expect(res.projectNum).toBe('5R01AI187493-03');
    expect(res.grants[0].abstractSnippet).toContain('CRISPR defense');
    expect(lastBody?.criteria.project_nums).toEqual(['5R01AI187493-03']);
  });

  it('getGrantByProjectNum rejects short project numbers', async () => {
    await expect(getGrantByProjectNum(mockFetch, { projectNum: 'R01' })).rejects.toThrow(InputError);
  });

  it('searchGrantsByOrganization filters by org name and state', async () => {
    const res = await searchGrantsByOrganization(mockFetch, {
      organization: 'STANFORD',
      state: 'ca',
      limit: 3,
    });
    expect(res.count).toBe(1);
    expect(lastBody?.criteria.org_names).toEqual(['STANFORD']);
    expect(lastBody?.criteria.org_states).toEqual(['CA']);
  });

  it('searchGrantsByOrganization rejects invalid state code', async () => {
    await expect(searchGrantsByOrganization(mockFetch, { organization: 'MIT', state: 'MASS' })).rejects.toThrow(
      InputError
    );
  });

  it('searchGrantsByPi splits full name into first and last name', async () => {
    const res = await searchGrantsByPi(mockFetch, { piName: 'Jane Doe' });
    expect(res.grants[0].principalInvestigators).toEqual(['JANE DOE']);
    expect(lastBody?.criteria.pi_names).toEqual([{ first_name: 'Jane', last_name: 'Doe' }]);
  });

  it('searchGrantsByPi supports single-token last name', async () => {
    await searchGrantsByPi(mockFetch, { piName: 'Doudna' });
    expect(lastBody?.criteria.pi_names).toEqual([{ any_name: 'Doudna' }]);
  });

  it('getRecentFiscalYearGrants sends fiscal year, institute, and min award filters', async () => {
    const res = await getRecentFiscalYearGrants(mockFetch, {
      fiscalYear: 2026,
      state: 'tx',
      institute: 'niaid',
      minAwardAmount: 250000,
    });
    expect(res.fiscalYear).toBe(2026);
    expect(lastBody?.criteria.agencies).toEqual(['NIAID']);
    expect(lastBody?.criteria.award_amount_range).toEqual({ min_amount: 250000 });
  });

  it('normalizeProtocolVersion downgrades 2026-07-28 to SDK latest', () => {
    const req = new Request('https://example.com/mcp', {
      method: 'POST',
      headers: { 'mcp-protocol-version': '2026-07-28' },
    });
    const out = normalizeProtocolVersion(req);
    expect(out.headers.get('mcp-protocol-version')).not.toBe('2026-07-28');
  });
});
