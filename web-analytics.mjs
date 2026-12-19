const marker = '<!-- cloudflare-web-analytics -->';
// Cloudflare's public browser beacon site token for apex-ride-3d.onrender.com.
const defaultSiteToken = 'edba3296e918450d97a9d1d44ff9f1ec';

export function withWebAnalytics(html, token = defaultSiteToken) {
  const siteToken = typeof token === 'string' ? token.trim() : '';
  if (!/^[a-f0-9]{32}$/i.test(siteToken)) return html;
  const beacon = `<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${siteToken}","spa":false}'></script>`;
  return html.replace(marker, beacon);
}
