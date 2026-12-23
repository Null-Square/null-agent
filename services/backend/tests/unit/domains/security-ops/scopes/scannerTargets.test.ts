import { describe, expect, it, vi } from 'vitest';

import { findScannerTargets } from '@/domains/security-ops/scopes/scannerTargets';
import { ScopeBoundaryService } from '@/domains/security-ops/scopes/ScopeBoundaryService';

describe('what a scanner is aimed at', () => {
  it.each([
    ['nuclei -u https://shop.example.com/login -severity high', ['shop.example.com']],
    ['nuclei -target=shop.example.com -jsonl', ['shop.example.com']],
    ['naabu -host shop.example.com,api.example.com -p 443', ['api.example.com', 'shop.example.com']],
    ['nmap -sV -p 80,443 -oX /workspace/.artifacts/nmap/shop.example.com.xml shop.example.com', ['shop.example.com']],
    ['nmap 203.0.113.7 203.0.113.0/28', ['203.0.113.0/28', '203.0.113.7']],
    ['sqlmap -u "https://shop.example.com:8443/item?id=1,2" --batch', ['shop.example.com']],
    ["ffuf -u 'https://FUZZ.example.com/' -w names.txt", ['fuzz.example.com']],
    ['dalfox url https://shop.example.com/search?q=1', ['shop.example.com']],
    ['kr scan https://api.example.com -w routes.kite', ['api.example.com']],
    ['schemathesis run https://api.example.com/openapi.json --base-url https://edge.example.com', ['api.example.com', 'edge.example.com']],
    ['python3 /opt/jwt_tool/jwt_tool.py eyJ0.eyJ1.sig -t https://shop.example.com/me', ['shop.example.com']],
    ['cd /workspace && timeout 60 wafw00f https://shop.example.com', ['shop.example.com']],
    ['nikto -h shop.example.com; whatever -h other.example.com', ['shop.example.com']],
  ])('reads it from %s', (command, targets) => {
    expect(findScannerTargets(command)).toEqual(targets);
  });

  it.each([
    // Hosts that are part of a test, not its target.
    ['nuclei -l /workspace/hosts.txt -H "Origin: https://evil.example" -iserver oast.example -proxy http://proxy.example:8080'],
    ['nmap -iL targets.txt --exclude db.example.com --dns-servers 203.0.113.53'],
    // Lookups and downloads are no scans.
    ['curl -s https://crt.sh/?q=example.com -o certs.json'],
    ['subfinder -d example.com -o names.txt'],
    ['git clone https://github.com/example/app.git'],
    // What only the shell will know.
    ['for host in $(cat hosts.txt); do nuclei -u "https://$host"; done'],
    ['nmap --version'],
  ])('finds nothing in %s', (command) => {
    expect(findScannerTargets(command)).toEqual([]);
  });
});

describe('what lies outside of the scope', () => {
  it('names what no verified target covers, and what is excluded', async () => {
    const service = new ScopeBoundaryService({} as never);
    vi.spyOn(service, 'getBoundaryByScopeId').mockResolvedValue({
      rulesDigest: 'rules',
      roots: [
        { type: 'domain', value: 'example.com' },
        { type: 'domain', value: 'www.other.example', exact: true },
        { type: 'cidr', value: '10.20.0.0/24' },
      ],
      exclusions: [{ type: 'domain', value: 'pay.example.com' }],
    });

    await expect(service.findOutsideScope('scope-1', [
      'example.com', 'shop.example.com', 'www.other.example', '10.20.0.9', '10.20.0.0/25',
    ])).resolves.toEqual([]);
    await expect(service.findOutsideScope('scope-1', [
      'pay.example.com', 'api.other.example', 'victim.test', '203.0.113.7', '10.20.0.0/16', '203.0.113.0/28',
    ])).resolves.toEqual([
      'pay.example.com', 'api.other.example', 'victim.test', '203.0.113.7', '10.20.0.0/16', '203.0.113.0/28',
    ]);
  });
});
