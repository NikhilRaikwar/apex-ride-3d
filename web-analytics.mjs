const marker = '<!-- cloudflare-web-analytics -->';

export function withWebAnalytics(html, token) {
  const siteToken = typeof token === 'string' ? token.trim() : '';
  if (!/^[a-f0-9]{32}$/i.test(siteToken)) return html;
  const beacon = `<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${siteToken}","spa":false}'></script>`;
  return html.replace(marker, beacon);
}
