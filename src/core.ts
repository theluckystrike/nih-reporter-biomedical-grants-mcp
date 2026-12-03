// Core NIH RePORTER v2 biomedical grants client and data normalizers.
import type { FetchText } from './types.js';

export const REPO = 'nih-reporter-biomedical-grants-mcp';
export const NIH_API_URL = 'https://api.reporter.nih.gov/v2/projects/search';
export const BUNDLE_URL = `https://mcp.zovo.one/buy/bundle?src=gh.${REPO}`;
export const CHECK_URL = 'https://www.mcpstamp.com/check/';
export const SERVICES_URL = 'https://www.mcpstamp.com/services/#audit';
export const FREE_SERVERS_URL = 'https://www.mcpstamp.com/free-servers/';

export class InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputError';
  }
}

const INCLUDE_FIELDS = [
  'ApplId',
  'ProjectNum',
  'ProjectSerialNum',
  'ProjectTitle',
  'FiscalYear',
  'AwardAmount',
  'IsActive',
  'ActivityCode',
  'AgencyIcAdmin',
  'Organization',
  'PrincipalInvestigators',
  'ProjectStartDate',
  'ProjectEndDate',
  'AbstractText',
];

export interface NormalizedGrant {
  applId: number | null;
  projectNum: string;
  title: string;
  fiscalYear: number | null;
  awardAmount: number | null;
  isActive: boolean;
  activityCode: string | null;
  institute: string | null;
  organization: {
    name: string | null;
    city: string | null;
    state: string | null;
    country: string | null;
  };
  principalInvestigators: string[];
  startDate: string | null;
  endDate: string | null;
  abstractSnippet: string | null;
}

function clampLimit(limit?: number, fallback = 10): number {
  if (limit === undefined) return fallback;
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new InputError('limit must be an integer between 1 and 50.');
  }
  return limit;
}

function normalizeGrant(raw: Record<string, any>, fullAbstract = false): NormalizedGrant {
  const org = (raw.organization ?? {}) as Record<string, any>;
  const pis = Array.isArray(raw.principal_investigators)
    ? raw.principal_investigators
        .map((p: Record<string, any>) => p.full_name || [p.first_name, p.last_name].filter(Boolean).join(' '))
        .filter(Boolean)
    : [];
  const rawAbstract = typeof raw.abstract_text === 'string' ? raw.abstract_text.replace(/\s+/g, ' ').trim() : null;
  const abstractSnippet =
    rawAbstract && !fullAbstract && rawAbstract.length > 420
      ? `${rawAbstract.slice(0, 417)}...`
      : rawAbstract;

  return {
    applId: typeof raw.appl_id === 'number' ? raw.appl_id : null,
    projectNum: String(raw.project_num ?? ''),
    title: String(raw.project_title ?? '').trim(),
    fiscalYear: typeof raw.fiscal_year === 'number' ? raw.fiscal_year : null,
    awardAmount: typeof raw.award_amount === 'number' ? raw.award_amount : null,
    isActive: Boolean(raw.is_active),
    activityCode: raw.activity_code ? String(raw.activity_code) : null,
    institute: raw.agency_ic_admin?.abbreviation
      ? String(raw.agency_ic_admin.abbreviation)
      : raw.agency_ic_admin?.name
        ? String(raw.agency_ic_admin.name)
        : null,
    organization: {
      name: org.org_name ? String(org.org_name) : null,
      city: org.org_city ? String(org.org_city) : null,
      state: org.org_state ? String(org.org_state) : null,
      country: org.org_country ? String(org.org_country) : null,
    },
    principalInvestigators: pis,
    startDate: raw.project_start_date ? String(raw.project_start_date).slice(0, 10) : null,
    endDate: raw.project_end_date ? String(raw.project_end_date).slice(0, 10) : null,
    abstractSnippet,
  };
}

async function postReporter(
  fetchText: FetchText,
  criteria: Record<string, unknown>,
  limit: number,
  offset = 0,
  sortField = 'award_amount',
  sortOrder: 'asc' | 'desc' = 'desc'
): Promise<{ total: number; results: Record<string, any>[] }> {
  const payload = {
    criteria,
    include_fields: INCLUDE_FIELDS,
    offset,
    limit,
    sort_field: sortField,
    sort_order: sortOrder,
  };
  const text = await fetchText(NIH_API_URL, {
    method: 'POST',
    contentType: 'application/json',
    body: JSON.stringify(payload),
    cacheTtl: 300,
    timeoutMs: 15000,
  });
  const parsed = JSON.parse(text) as { meta?: { total?: number }; results?: Record<string, any>[] };
  return {
    total: typeof parsed.meta?.total === 'number' ? parsed.meta.total : (parsed.results?.length ?? 0),
    results: Array.isArray(parsed.results) ? parsed.results : [],
  };
}

export async function searchNihGrants(
  fetchText: FetchText,
  args: {
    query: string;
    fiscalYears?: number[];
    activityCodes?: string[];
    activeOnly?: boolean;
    limit?: number;
    offset?: number;
  }
) {
  const q = args.query?.trim();
  if (!q || q.length < 2) throw new InputError('query must be at least 2 characters.');
  const limit = clampLimit(args.limit, 10);
  const offset = args.offset ?? 0;
  if (!Number.isInteger(offset) || offset < 0) throw new InputError('offset must be a non-negative integer.');

  const criteria: Record<string, unknown> = {
    advanced_text_search: {
      operator: 'and',
      search_field: 'all',
      search_text: q,
    },
  };
  if (args.fiscalYears?.length) criteria.fiscal_years = args.fiscalYears;
  if (args.activityCodes?.length) {
    criteria.activity_codes = args.activityCodes.map((c) => c.trim().toUpperCase()).filter(Boolean);
  }
  if (args.activeOnly) criteria.is_active = true;

  const { total, results } = await postReporter(fetchText, criteria, limit, offset);
  const grants = results.map((r) => normalizeGrant(r));
  return {
    summary: `Found ${total.toLocaleString('en-US')} NIH grants matching "${q}" (showing ${grants.length}).`,
    query: q,
    total,
    count: grants.length,
    grants,
  };
}

export async function getGrantByProjectNum(
  fetchText: FetchText,
  args: { projectNum: string }
) {
  const num = args.projectNum?.trim().toUpperCase();
  if (!num || num.length < 5) {
    throw new InputError('projectNum must be a valid NIH project number (e.g. "5R01AI187493-03" or "R01AI187493").');
  }
  const { total, results } = await postReporter(fetchText, { project_nums: [num] }, 5, 0, 'fiscal_year', 'desc');
  const grants = results.map((r) => normalizeGrant(r, true));
  const lead = grants[0];
  return {
    summary: lead
      ? `Project ${lead.projectNum}: "${lead.title}" at ${lead.organization.name ?? 'Unknown org'} (FY${lead.fiscalYear ?? 'N/A'}, $${(lead.awardAmount ?? 0).toLocaleString('en-US')}).`
      : `No NIH grant found for project number "${num}".`,
    projectNum: num,
    total,
    count: grants.length,
    grants,
  };
}

export async function searchGrantsByOrganization(
  fetchText: FetchText,
  args: {
    organization: string;
    state?: string;
    fiscalYears?: number[];
    activeOnly?: boolean;
    limit?: number;
  }
) {
  const org = args.organization?.trim();
  if (!org || org.length < 2) throw new InputError('organization must be at least 2 characters.');
  const limit = clampLimit(args.limit, 10);

  const criteria: Record<string, unknown> = { org_names: [org] };
  if (args.state?.trim()) {
    const st = args.state.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(st)) throw new InputError('state must be a 2-letter US state code (e.g. "MA", "CA").');
    criteria.org_states = [st];
  }
  if (args.fiscalYears?.length) criteria.fiscal_years = args.fiscalYears;
  if (args.activeOnly) criteria.is_active = true;

  const { total, results } = await postReporter(fetchText, criteria, limit, 0);
  const grants = results.map((r) => normalizeGrant(r));
  return {
    summary: `Found ${total.toLocaleString('en-US')} NIH grants for organization "${org}" (showing ${grants.length}).`,
    organization: org,
    total,
    count: grants.length,
    grants,
  };
}

export async function searchGrantsByPi(
  fetchText: FetchText,
  args: {
    piName: string;
    fiscalYears?: number[];
    activeOnly?: boolean;
    limit?: number;
  }
) {
  const name = args.piName?.trim();
  if (!name || name.length < 2) throw new InputError('piName must be at least 2 characters.');
  const limit = clampLimit(args.limit, 10);

  const parts = name.split(/\s+/).filter(Boolean);
  const piCriteria =
    parts.length >= 2
      ? { first_name: parts[0], last_name: parts.slice(1).join(' ') }
      : { any_name: name };

  const criteria: Record<string, unknown> = { pi_names: [piCriteria] };
  if (args.fiscalYears?.length) criteria.fiscal_years = args.fiscalYears;
  if (args.activeOnly) criteria.is_active = true;

  const { total, results } = await postReporter(fetchText, criteria, limit, 0);
  const grants = results.map((r) => normalizeGrant(r));
  return {
    summary: `Found ${total.toLocaleString('en-US')} NIH grants for PI "${name}" (showing ${grants.length}).`,
    piName: name,
    total,
    count: grants.length,
    grants,
  };
}

export async function getRecentFiscalYearGrants(
  fetchText: FetchText,
  args: {
    fiscalYear?: number;
    state?: string;
    institute?: string;
    minAwardAmount?: number;
    limit?: number;
  }
) {
  const fy = args.fiscalYear ?? 2026;
  if (!Number.isInteger(fy) || fy < 1985 || fy > 2030) {
    throw new InputError('fiscalYear must be an integer between 1985 and 2030.');
  }
  const limit = clampLimit(args.limit, 10);

  const criteria: Record<string, unknown> = { fiscal_years: [fy] };
  if (args.state?.trim()) {
    const st = args.state.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(st)) throw new InputError('state must be a 2-letter US state code (e.g. "NY", "TX").');
    criteria.org_states = [st];
  }
  if (args.institute?.trim()) {
    criteria.agencies = [args.institute.trim().toUpperCase()];
  }
  if (args.minAwardAmount !== undefined) {
    if (args.minAwardAmount < 0) throw new InputError('minAwardAmount must be non-negative.');
    criteria.award_amount_range = { min_amount: args.minAwardAmount };
  }

  const { total, results } = await postReporter(fetchText, criteria, limit, 0);
  const grants = results.map((r) => normalizeGrant(r));
  return {
    summary: `Found ${total.toLocaleString('en-US')} NIH grants for FY${fy} (showing ${grants.length}).`,
    fiscalYear: fy,
    total,
    count: grants.length,
    grants,
  };
}
