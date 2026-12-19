import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withWebAnalytics } from '../web-analytics.mjs';

const html = '<body><!-- cloudflare-web-analytics --></body>';

test('adds the Cloudflare beacon for a configured site token', () => {
  const token = '0123456789abcdef0123456789abcdef';
  const result = withWebAnalytics(html, token);
  assert.match(result, /static\.cloudflareinsights\.com\/beacon\.min\.js/);
  assert.ok(result.includes(`"token":"${token}"`));
  assert.ok(result.includes('"spa":false'));
});

test('leaves the page unchanged without a valid site token', () => {
  for (const token of [undefined, '', 'invalid', '"><script>']) {
    assert.equal(withWebAnalytics(html, token), html);
  }
});
