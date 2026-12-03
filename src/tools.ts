// Tool registry shared by the stdio and Cloudflare Worker entries.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  getGrantByProjectNum,
  getRecentFiscalYearGrants,
  InputError,
  REPO,
  searchGrantsByOrganization,
  searchGrantsByPi,
  searchNihGrants,
} from './core.js';
import type { FetchText } from './types.js';

export const VERSION = '1.0.0';

export const META = {
  alias: 'nih-reporter-biomedical-grants',
  metaDescription:
    'Live NIH RePORTER v2 biomedical grants, funded projects, institutional funding, and principal investigator records over MCP.',
  intro:
    'Live NIH RePORTER v2 biomedical research grants, project numbers, institutional awards, and principal investigator records.',
};

export const TOOL_INFO = [
  {
    name: 'search_nih_grants',
    blurb: 'Search NIH biomedical research grants by keyword, fiscal years, activity codes, and active status.',
  },
  {
    name: 'get_grant_by_project_num',
    blurb: 'Fetch full grant metadata, award amount, dates, and abstract for a specific NIH project number.',
  },
  {
    name: 'search_grants_by_organization',
    blurb: 'Find NIH awards granted to a specific university, hospital, or research institute.',
  },
  {
    name: 'search_grants_by_pi',
    blurb: 'Look up NIH biomedical grants by Principal Investigator first, last, or full name.',
  },
  {
    name: 'get_recent_fiscal_year_grants',
    blurb: 'Browse top-funded NIH grants for a fiscal year filtered by state, institute, or minimum award amount.',
  },
];

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

function ok(data: Record<string, unknown> & { summary: string }) {
  return {
    content: [{ type: 'text' as const, text: `${data.summary}\n\n${JSON.stringify(data, null, 2)}` }],
    structuredContent: data,
  };
}

function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `${e instanceof InputError ? 'Error' : 'Upstream NIH RePORTER API error'}: ${msg}` }],
  };
}

const wrap = <A>(fn: (a: A) => Promise<Record<string, unknown> & { summary: string }>) => async (a: A) => {
  try {
    return ok(await fn(a));
  } catch (e) {
    return fail(e);
  }
};

export function createServer(fetchText: FetchText): McpServer {
  const server = new McpServer({ name: REPO, version: VERSION });

  server.registerTool(
    'search_nih_grants',
    {
      title: 'Search NIH biomedical grants',
      description:
        'Search live NIH RePORTER v2 biomedical research grants by text query with optional fiscal year, activity code (e.g. R01, R21), and active-only filters.',
      inputSchema: {
        query: z.string().min(2).describe('Search text across grant titles, abstracts, and terms (e.g. "CRISPR", "mRNA vaccine").'),
        fiscalYears: z.array(z.number().int().min(1985).max(2030)).optional().describe('Optional list of fiscal years (e.g. [2025, 2026]).'),
        activityCodes: z.array(z.string().min(2).max(5)).optional().describe('Optional NIH activity codes (e.g. ["R01", "U01"]).'),
        activeOnly: z.boolean().optional().describe('Set true to restrict results to currently active grants.'),
        limit: z.number().int().min(1).max(50).optional().describe('Maximum grants to return (1-50, default 10).'),
        offset: z.number().int().min(0).optional().describe('Pagination offset (default 0).'),
      },
      annotations: { title: 'Search NIH biomedical grants', ...RO },
    },
    wrap((a: any) => searchNihGrants(fetchText, a))
  );

  server.registerTool(
    'get_grant_by_project_num',
    {
      title: 'Get NIH grant by project number',
      description:
        'Retrieve full NIH RePORTER project details, award amount, institute, PIs, and abstract by full or core project number.',
      inputSchema: {
        projectNum: z.string().min(5).describe('NIH project number (e.g. "5R01AI187493-03" or "R01AI187493").'),
      },
      annotations: { title: 'Get NIH grant by project number', ...RO },
    },
    wrap((a: any) => getGrantByProjectNum(fetchText, a))
  );

  server.registerTool(
    'search_grants_by_organization',
    {
      title: 'Search NIH grants by organization',
      description:
        'Find NIH biomedical grants awarded to a specific university, medical center, or biotech organization.',
      inputSchema: {
        organization: z.string().min(2).describe('Organization name or substring (e.g. "STANFORD UNIVERSITY", "JOHNS HOPKINS").'),
        state: z.string().length(2).optional().describe('Optional 2-letter US state code (e.g. "CA", "MA").'),
        fiscalYears: z.array(z.number().int().min(1985).max(2030)).optional().describe('Optional fiscal years to filter by.'),
        activeOnly: z.boolean().optional().describe('Set true to return only currently active grants.'),
        limit: z.number().int().min(1).max(50).optional().describe('Maximum grants to return (1-50, default 10).'),
      },
      annotations: { title: 'Search NIH grants by organization', ...RO },
    },
    wrap((a: any) => searchGrantsByOrganization(fetchText, a))
  );

  server.registerTool(
    'search_grants_by_pi',
    {
      title: 'Search NIH grants by principal investigator',
      description:
        'Look up NIH grants by Principal Investigator full name or last name, sorted by award amount.',
      inputSchema: {
        piName: z.string().min(2).describe('Principal Investigator name (e.g. "Jennifer Doudna" or "Fauci").'),
        fiscalYears: z.array(z.number().int().min(1985).max(2030)).optional().describe('Optional fiscal years to filter by.'),
        activeOnly: z.boolean().optional().describe('Set true to return only currently active grants.'),
        limit: z.number().int().min(1).max(50).optional().describe('Maximum grants to return (1-50, default 10).'),
      },
      annotations: { title: 'Search NIH grants by principal investigator', ...RO },
    },
    wrap((a: any) => searchGrantsByPi(fetchText, a))
  );

  server.registerTool(
    'get_recent_fiscal_year_grants',
    {
      title: 'Get recent fiscal year NIH grants',
      description:
        'Retrieve top-funded NIH grants for a given fiscal year with optional US state, NIH institute/center, and minimum award filters.',
      inputSchema: {
        fiscalYear: z.number().int().min(1985).max(2030).optional().describe('Target fiscal year (default 2026).'),
        state: z.string().length(2).optional().describe('Optional 2-letter US state code (e.g. "NY", "TX").'),
        institute: z.string().min(2).max(10).optional().describe('Optional NIH institute code (e.g. "NCI", "NIAID", "NIMH").'),
        minAwardAmount: z.number().min(0).optional().describe('Optional minimum award amount in USD.'),
        limit: z.number().int().min(1).max(50).optional().describe('Maximum grants to return (1-50, default 10).'),
      },
      annotations: { title: 'Get recent fiscal year NIH grants', ...RO },
    },
    wrap((a: any) => getRecentFiscalYearGrants(fetchText, a))
  );

  return server;
}
