// SVG (mm units) -> PDF (vector, same size) and PNG (600 dpi) with Chromium: node paper/svg2pdf.cjs <file.svg> ...
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const fontDir = path.join(__dirname, '..', 'public', 'fonts');
  const face = (w, file) => `@font-face{font-family:'Liberation Sans';font-weight:${w};src:url(data:font/ttf;base64,${fs.readFileSync(path.join(fontDir, file)).toString('base64')})}`;
  const css = face(400, 'LiberationSans-Regular.ttf') + face(700, 'LiberationSans-Bold.ttf');
  const b = await chromium.launch();
  for (const file of process.argv.slice(2)) {
    const svg = fs.readFileSync(file, 'utf8');
    const W = +/width="([\d.]+)mm"/.exec(svg)[1], H = +/height="([\d.]+)mm"/.exec(svg)[1];
    const html = `<!doctype html><html><head><style>${css}html,body{margin:0;padding:0;background:#fff}svg{display:block}</style></head><body>${svg}</body></html>`;
    const p = await b.newPage({ viewport: { width: Math.ceil(W / 25.4 * 96), height: Math.ceil(H / 25.4 * 96) }, deviceScaleFactor: 600 / 96 });
    await p.setContent(html); await p.evaluate(() => document.fonts.ready);
    const base = file.replace(/\.svg$/, '');
    await p.pdf({ path: base + '.pdf', width: `${W}mm`, height: `${H}mm`, printBackground: true, pageRanges: '1' });
    await p.screenshot({ path: base + '.png', clip: { x: 0, y: 0, width: W / 25.4 * 96, height: H / 25.4 * 96 } });
    await p.close(); console.log('->', base + '.pdf/.png');
  }
  await b.close();
})();
