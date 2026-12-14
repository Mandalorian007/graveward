// Lay captures out as one labelled sheet: rows = items, columns = files.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
const [dir, out, cellW, rowsArg] = process.argv.slice(2);
const rows = rowsArg.split(';').map((r) => r.split('='));
let html = '<body style="margin:0;background:#111;color:#ddd;font:12px sans-serif">';
for (const [label, files] of rows) {
  html += `<div style="display:flex;align-items:center"><div style="width:110px;padding:4px">${label}</div>`;
  for (const f of files.split(',')) {
    const b64 = readFileSync(`${dir}/${f}`).toString('base64');
    html += `<img style="width:${cellW}px" src="data:image/png;base64,${b64}">`;
  }
  html += '</div>';
}
const b = await chromium.launch();
const page = await b.newPage({ viewport: { width: 1600, height: 900 } });
await page.setContent(html);
await page.screenshot({ path: out, fullPage: true });
await b.close();
