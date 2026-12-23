import { beforeAll, describe, expect, it } from 'vitest';

import { SkillLoader, type SkillMetadata } from '@/domains/security-ops/skills/SkillLoader';
import { rankSkillsForState } from '@/domains/security-ops/skills/SkillRanker';

/**
 * Missions as planners describe them, and the skill that has to come first in the shipped catalog. Agents mostly
 * take the first suggestions, so a wrong one on top sends a whole mission down the wrong path.
 */
const MISSIONS: Array<{ phase: string; first: string[]; described: string }> = [
  { phase: 'validation', first: ['sql-injection'], described: 'http://juice-shop.lab:3000/rest/user/login\nsqli\nrest\nhttp.endpoint\nSQL injection in a JSON sign-in form' },
  { phase: 'validation', first: ['idor'], described: 'https://shop.example.com/api/orders/123\nidor\nrest\nhttp.endpoint\nhttp.parameters\nCan one customer read the order of another?' },
  { phase: 'validation', first: ['xss', 'dom-xss'], described: 'https://shop.example.com/search?q=\nxss\nhttp.endpoint\nhttp.parameters\nReflected markup in the search page' },
  { phase: 'validation', first: ['ssrf'], described: 'https://shop.example.com/import?url=\nssrf\nhttp.endpoint\nDoes the import fetch internal addresses?' },
  { phase: 'validation', first: ['jwt-attacks'], described: 'https://api.example.com\njwt\nDoes the API accept unsigned tokens?' },
  { phase: 'validation', first: ['insecure-file-uploads'], described: 'https://shop.example.com/profile/avatar\nfile-upload\nCan a script be uploaded and run?' },
  { phase: 'validation', first: ['path-traversal'], described: 'https://docs.example.com/download?file=manual.pdf\npath-traversal\nhttp.parameters\nDoes the download leave its folder?' },
  { phase: 'validation', first: ['broken-auth'], described: 'https://app.example.com/login\nbroken-auth\nhttp.endpoint\nCan the second factor be skipped?' },
  { phase: 'validation', first: ['csrf'], described: 'https://app.example.com/account/email\ncsrf\nhttp.endpoint\nDoes the form accept a request from another site?' },
  { phase: 'validation', first: ['open-redirect'], described: 'https://app.example.com/go?next=\nopen-redirect\nDoes it send people to any address?' },
  { phase: 'validation', first: ['graphql'], described: 'https://api.example.com/graphql\ngraphql\nhttp.endpoint\nCan the schema be read without signing in?' },
  { phase: 'enumeration', first: ['api-enumeration'], described: 'https://api.example.com\nWhich routes does the REST API have?' },
  { phase: 'recon', first: ['tooling-subfinder', 'broad-surface-scan', 'network-recon', 'tooling-httpx', 'tooling-naabu', 'tooling-nmap'], described: 'https://example.com\nWhich hosts and services does the domain expose?' },
  { phase: 'recon', first: ['network-recon', 'tooling-nmap', 'tooling-naabu'], described: '10.20.0.0/16\nnmap\nWhich services listen in the office network?' },
];

describe('skill routing over the shipped catalog', () => {
  let catalog: readonly SkillMetadata[];

  beforeAll(async () => {
    catalog = await new SkillLoader().loadSkillCatalog();
  });

  it.each(MISSIONS)('$phase: suggests one of $first first', ({ phase, first, described }) => {
    const [top] = rankSkillsForState(catalog, { text: described, phaseKey: phase, limit: 3 });
    expect(first).toContain(top?.slug);
  });
});
