import { readFileSync } from 'node:fs';
import { expect, test } from './support/test';

/** Files, not pages: checked once, at the desktop size. */
const once = () =>
  test.skip(test.info().project.name !== 'desktop', 'Checked once, on the desktop project');

/** The headers nginx sends (nginx-security-headers.conf). */
function nginxHeaders(): Record<string, string> {
  const text = readFileSync('nginx-security-headers.conf', 'utf8');
  return Object.fromEntries(
    [...text.matchAll(/^add_header\s+(\S+)\s+(?:"([^"]*)"|'([^']*)')/gm)].map(
      ([, name, double, single]) => [name, double ?? single]
    )
  );
}

test.describe('Deployment configuration', () => {
  test('Vercel sends the same security headers as nginx', () => {
    once();
    const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
      routes: { src?: string; headers?: Record<string, string> }[];
    };
    const everyRoute = vercel.routes.find((r) => r.src === '/.*' && r.headers?.['X-Frame-Options']);

    expect(everyRoute?.headers).toEqual(nginxHeaders());
  });

  test('the policy lets the app reach its API, and nothing else off-site', () => {
    once();
    const csp = nginxHeaders()['Content-Security-Policy'];
    const environment = readFileSync('src/environments/environment.ts', 'utf8');
    const api = new URL(/apiUrl:\s*'([^']+)'/.exec(environment)![1]).origin;

    expect(csp).toContain(`connect-src 'self' ${api}`);
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  test('refusals are reported to the API, to the address the policy names', () => {
    once();
    const headers = nginxHeaders();
    const environment = readFileSync('src/environments/environment.ts', 'utf8');
    const api = /apiUrl:\s*'([^']+)'/.exec(environment)![1];
    const endpoint = `${api}/client-errors/csp`;

    expect(headers['Content-Security-Policy']).toContain(`report-uri ${endpoint}; report-to csp`);
    expect(headers['Reporting-Endpoints']).toBe(`csp="${endpoint}"`);
    expect(environment).toContain(`errorReportUrl: '${api}/client-errors'`);
  });

  test('the next version is built for its own API, never the live one', () => {
    once();
    const environment = readFileSync('src/environments/environment.next.ts', 'utf8');
    const workflow = readFileSync('.github/workflows/deploy-next.yml', 'utf8');
    const api = /API_ORIGIN: (\S+)/.exec(workflow)![1];

    expect(environment).toContain(`apiUrl: '${api}/api'`);
    expect(environment).toContain(`errorReportUrl: '${api}/api/client-errors'`);
    expect(environment).not.toContain('https://mv-api.inite.tech');
  });

  test('the production build keeps inline script out of index.html', () => {
    once();
    // The end-to-end tests use the development build, which never inlines
    // critical CSS; this is the check that production does not either. Its
    // loader is an inline onload handler, which the policy refuses.
    const angular = JSON.parse(readFileSync('angular.json', 'utf8'));
    const production = angular.projects['lms-platform'].architect.build.configurations.production;
    expect(production.optimization.styles.inlineCritical).toBe(false);
  });

  test('pages are served under the policy', async ({ page }) => {
    once();
    const response = await page.request.get('/login');
    expect(response.headers()['content-security-policy']).toBe(
      nginxHeaders()['Content-Security-Policy']
    );
    expect(response.headers()['x-content-type-options']).toBe('nosniff');
  });
});
