const cheerio = require('cheerio');
const { URL } = require('url');
const { Readable } = require('stream');

// Vercel serverless function handler
module.exports = async (req, res) => {
  try {
    const target = (req.query && req.query.url) || (req.url && new URL(req.url, 'http://localhost').searchParams.get('url'));
    if (!target) return res.status(400).send('Missing url parameter');
    if (!/^https?:\/\//i.test(target)) return res.status(400).send('Invalid URL scheme');

    // Forward selected headers
    const forwardHeaders = {};
    ['range', 'user-agent', 'accept', 'accept-language', 'cookie', 'referer', 'authorization'].forEach(h => {
      if (req.headers && req.headers[h]) forwardHeaders[h] = req.headers[h];
    });

    const upstream = await fetch(target, { redirect: 'follow', headers: forwardHeaders });
    const contentType = upstream.headers.get('content-type') || '';

    // HTML: rewrite resource URLs to route through our proxy
    if (contentType.includes('text/html')) {
      const text = await upstream.text();
      const $ = cheerio.load(text, { decodeEntities: false });

      const rewriteAttr = (el, attr) => {
        const val = $(el).attr(attr);
        if (!val) return;
        if (/^(javascript:|data:|mailto:|#)/i.test(val)) return;
        try {
          const resolved = new URL(val, upstream.url).toString();
          $(el).attr(attr, '/proxy?url=' + encodeURIComponent(resolved));
        } catch (e) {}
      };

      ['a', 'link'].forEach(tag => $(tag).each((i, el) => rewriteAttr(el, 'href')));
      ['img', 'script', 'iframe', 'source', 'video', 'audio'].forEach(tag => $(tag).each((i, el) => rewriteAttr(el, 'src')));
      $('form').each((i, el) => rewriteAttr(el, 'action'));
      $('base').remove();

      // Copy safe headers and send
      upstream.headers.forEach((v, k) => {
        const lk = k.toLowerCase();
        if (['x-frame-options', 'content-security-policy', 'connection', 'transfer-encoding'].includes(lk)) return;
        if (lk !== 'content-type') res.setHeader(k, v);
      });
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.setHeader('access-control-allow-origin', '*');
      res.statusCode = upstream.status || 200;
      return res.end($.html());
    }

    // Other content: stream while copying headers (strip hop-by-hop and security headers)
    const hopByHop = ['connection','keep-alive','proxy-authenticate','proxy-authorization','te','trailers','transfer-encoding','upgrade'];
    const stripSecurity = ['x-frame-options', 'content-security-policy', 'content-security-policy-report-only', 'x-content-security-policy'];
    upstream.headers.forEach((value, key) => {
      const lk = key.toLowerCase();
      if (hopByHop.includes(lk)) return;
      if (stripSecurity.includes(lk)) return;
      if (lk === 'content-type') return;
      res.setHeader(key, value);
    });
    res.setHeader('access-control-allow-origin', '*');
    res.setHeader('content-type', contentType);
    res.statusCode = upstream.status || 200;

    if (upstream.body && typeof upstream.body.pipe === 'function') {
      upstream.body.pipe(res);
    } else if (upstream.body) {
      try {
        Readable.fromWeb(upstream.body).pipe(res);
      } catch (e) {
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.end(buf);
      }
    } else {
      res.statusCode = 502;
      res.end('Bad gateway');
    }
  } catch (err) {
    console.error('api/proxy error', err);
    res.statusCode = 502;
    res.end('Bad gateway');
  }
};
