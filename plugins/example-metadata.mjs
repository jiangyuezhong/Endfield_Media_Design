// Sample EFMD extension: exposes a small status route and generated cover art
// for items that have no embedded picture. Copy this file as a starting point.

export default {
  id: 'example-metadata',
  name: 'Example metadata',
  version: '1.0.0',
  description: '演示扩展：状态查询、按需生成占位封面、监听扫描事件。',

  setup(ctx) {
    ctx.get('/ping', (req, res) => {
      res.json({ ok: true, extension: ctx.id, at: new Date().toISOString() });
    });

    // GET /api/ext/example-metadata/cover/:id.svg?text=AB
    ctx.get('/cover/:id.svg', (req, res) => {
      const found = ctx.library.findItem(req.params.id);
      if (!found) return res.status(404).end();
      const label = String(req.query.text || found.item.name || 'EFMD').slice(0, 6).toUpperCase();
      const hue = [...found.item.id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 360;
      res.setHeader('Content-Type', 'image/svg+xml');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">
  <rect width="600" height="600" fill="hsl(${hue} 22% 82%)"/>
  <rect x="24" y="24" width="552" height="552" fill="none" stroke="#171713" stroke-width="2"/>
  <text x="300" y="318" text-anchor="middle" font-family="MiSans, sans-serif" font-size="96" font-weight="700" fill="#171713">${label}</text>
  <text x="300" y="520" text-anchor="middle" font-family="MiSans, sans-serif" font-size="20" letter-spacing="6" fill="#5a564c">EFMD ARCHIVE</text>
</svg>`);
    });

    ctx.on('scan:done', (payload) => {
      ctx.log('scan finished', JSON.stringify(payload.counts));
    });

    return () => ctx.log('disposed');
  },
};
