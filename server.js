const express = require('express');
const cheerio = require('cheerio');
const rateLimit = require('express-rate-limit');
const { URL } = require('url');
const { Readable } = require('stream');

// Use built-in fetch on Node 18+; fall back to globalThis.fetch if available
const fetch = globalThis.fetch;

const app = express();
// Trust proxy headers (required if running behind a proxy or for correct rate-limit behavior)
app.set('trust proxy', true);
const PORT = process.env.PORT || 3000;

app.use(express.static('public'));

const limiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30, // limit each IP to 30 requests per windowMs
  standardHeaders: true,
  legacyHeaders: false,
});

app.get('/health', (req, res) => res.json({ ok: true }));

app.get('/proxy', limiter, async (req, res) => {
  try {
    const target = req.query.url;
    if (!target) return res.status(400).send('Missing url parameter');

    // Basic sanitization
    if (!/^https?:\/\//i.test(target)) return res.status(400).send('Invalid URL scheme');

    // Build forwarded headers (pass through Range/User-Agent/Cookie/etc when present)
    const forwardHeaders = {};
    ['range', 'user-agent', 'accept', 'accept-language', 'cookie', 'referer', 'authorization'].forEach(h => {
      if (req.headers[h]) forwardHeaders[h] = req.headers[h];
    });

    // Fetch the target URL, forwarding selected headers
    const upstream = await fetch(target, { redirect: 'follow', headers: forwardHeaders });
    const contentType = upstream.headers.get('content-type') || '';

    // For HTML, rewrite links so resources go through our /proxy
    if (contentType.includes('text/html')) {
      const text = await upstream.text();
      const $ = cheerio.load(text, { decodeEntities: false });

      const rewriteAttr = (el, attr) => {
        const val = $(el).attr(attr);
        if (!val) return;
        // skip javascript: and data: and mailto:
        if (/^(javascript:|data:|mailto:|#)/i.test(val)) return;
        try {
          const resolved = new URL(val, upstream.url).toString();
          $(el).attr(attr, '/proxy?url=' + encodeURIComponent(resolved));
        } catch (e) {
          // ignore
        }
      };

      // rewrite common attributes
      ['a', 'link'].forEach(tag => $(tag).each((i, el) => rewriteAttr(el, 'href')));
      ['img', 'script', 'iframe', 'source', 'video', 'audio'].forEach(tag => $(tag).each((i, el) => rewriteAttr(el, 'src')));
      $('form').each((i, el) => rewriteAttr(el, 'action'));

      // base tag handling: remove to prevent breaking relative links (we resolved above)
      $('base').remove();

      // Copy some upstream headers but strip security headers that break embedding
      const upstreamHeaders = {};
      upstream.headers.forEach((v, k) => upstreamHeaders[k] = v);
      // Remove headers that prevent embedding or are hop-by-hop
      const forbidden = ['x-frame-options', 'content-security-policy', 'content-security-policy-report-only', 'x-content-security-policy', 'connection', 'transfer-encoding'];
      Object.keys(upstreamHeaders).forEach(k => {
        if (forbidden.includes(k.toLowerCase())) return;
        // set header on response (except content-type handled below)
        if (k.toLowerCase() !== 'content-type') res.set(k, upstreamHeaders[k]);
      });
      res.set('content-type', 'text/html; charset=utf-8');
      // Allow cross-origin embedding from the UI
      res.set('access-control-allow-origin', '*');
      res.status(upstream.status || 200);
      return res.send($.html());
    }

    // For other content types, stream directly — handle Node stream and Web stream
    // Copy most headers from upstream, but strip hop-by-hop and security headers
    const hopByHop = ['connection','keep-alive','proxy-authenticate','proxy-authorization','te','trailers','transfer-encoding','upgrade'];
    const stripSecurity = ['x-frame-options', 'content-security-policy', 'content-security-policy-report-only', 'x-content-security-policy'];
    upstream.headers.forEach((value, key) => {
      const lk = key.toLowerCase();
      if (hopByHop.includes(lk)) return;
      if (stripSecurity.includes(lk)) return;
      // overwrite content-type below
      if (lk === 'content-type') return;
      res.set(key, value);
    });
    // allow CORS from the UI
    res.set('access-control-allow-origin', '*');
    res.set('content-type', contentType);
    res.status(upstream.status || 200);

    if (upstream.body && typeof upstream.body.pipe === 'function') {
      upstream.body.pipe(res);
    } else if (upstream.body) {
      try {
        Readable.fromWeb(upstream.body).pipe(res);
      } catch (e) {
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.send(buf);
      }
    } else {
      res.status(502).send('Bad gateway');
    }
  } catch (err) {
    console.error('proxy error', err);
    res.status(502).send('Bad gateway');
  }
});

app.listen(PORT, () => {
  console.log(`Proxy server listening on http://localhost:${PORT}`);
});
