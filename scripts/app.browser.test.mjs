import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { preview } from 'astro';
import { chromium } from 'playwright';

let server;
let browser;
let base;

before(async () => {
  server = await preview({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'silent' });
  base = `http://127.0.0.1:${server.server.address().port}/NeoPropaedia/`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  await server?.stop();
});

async function openPage(t, options = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block', ...options });
  t.after(() => context.close());
  return context.newPage();
}

test('home loads one compact catalog, and requests another when its tab is selected', async (t) => {
  const page = await openPage(t, { viewport: { width: 390, height: 844 } });
  const catalogs = [];
  page.on('request', request => {
    if (request.url().includes('/library-data/')) catalogs.push(new URL(request.url()).pathname.split('/').pop());
  });
  await page.goto(base);
  const options = page.getByRole('tablist', { name: 'Whole outline reading type' });
  await options.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => performance.getEntriesByType('resource').some(r => r.name.endsWith('/library-data/vsi.json') && r.decodedBodySize > 0));
  await page.waitForLoadState('networkidle');
  const bytes = await page.evaluate(() => performance.getEntriesByType('resource').find(r => r.name.endsWith('/library-data/vsi.json')).decodedBodySize);
  assert.ok(bytes < 2 * 1024 ** 2, `Initial catalog was ${bytes} bytes`);
  assert.deepEqual(catalogs, ['vsi.json']);
  await Promise.all([
    page.waitForResponse(response => response.url().endsWith('/library-data/wikipedia.json') && response.ok()),
    options.getByRole('tab', { name: /Wikipedia/ }).click(),
  ]);
  await options.getByRole('tab', { name: /Oxford VSI/ }).click();
  await page.waitForLoadState('networkidle');
  assert.deepEqual(catalogs, ['vsi.json', 'wikipedia.json']);
});

test('dragging a Guided circle segment rotates the wheel', async (t) => {
  const page = await openPage(t, { viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base + '?explore=selected-fields');
  const wheel = page.getByRole('img', { name: 'Interactive circle navigation for the ten parts of the Propaedia' });
  await wheel.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector('svg[aria-label*="Interactive circle"]')?.closest('astro-island')?.hasAttribute('ssr') === false);
  const beforeDrag = await wheel.locator('path.cursor-grab').last().getAttribute('d');
  const points = await wheel.locator('path.cursor-grab').last().evaluate(path => {
    const box = path.getBBox();
    const start = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2);
    const view = path.ownerSVGElement.viewBox.baseVal;
    const cx = view.x + view.width / 2;
    const cy = view.y + view.height / 2;
    return Array.from({ length: 13 }, (_, index) => {
      const angle = Math.PI * index / 24;
      const x = cx + (start.x - cx) * Math.cos(angle) - (start.y - cy) * Math.sin(angle);
      const y = cy + (start.x - cx) * Math.sin(angle) + (start.y - cy) * Math.cos(angle);
      const p = new DOMPoint(x, y).matrixTransform(path.getScreenCTM());
      return { x: p.x, y: p.y };
    });
  });
  await page.mouse.move(points[0].x, points[0].y);
  await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(point.x, point.y);
  await page.mouse.up();
  assert.deepEqual(errors, []);
  assert.notEqual(await wheel.locator('path.cursor-grab').last().getAttribute('d'), beforeDrag);
});

test('search finds outline and reading titles, contains keyboard focus and returns it on close', async (t) => {
  const page = await openPage(t);
  await page.goto(base + 'about/', { waitUntil: 'networkidle' });
  const trigger = page.getByRole('button', { name: 'Search', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog');
  const field = dialog.getByRole('searchbox');
  await field.focus();
  await page.keyboard.press('Shift+Tab');
  assert.equal(await dialog.getByRole('button', { name: 'Close search' }).evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('Tab');
  assert.equal(await field.evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await trigger.evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('/');
  const cases = [
    ['section 111', 'section/111'], ['Islamic Golden Age', 'wikipedia/islamic-golden-age'],
    ['Macromolecules', 'iot/b018grhm'], ['Asia', 'macropaedia/asia'],
    ['Observational Astronomy', 'vsi/observational-astronomy'],
  ];
  for (const [title, path] of cases) {
    await field.fill(title);
    await dialog.locator(`a[href*="/${path}"]`).first().waitFor();
  }
  await field.press('Enter');
  await page.waitForURL('**/vsi/observational-astronomy**');
});

test('progress survives reload, a backup round trip, an invalid file and a failed write', async (t) => {
  const page = await openPage(t);
  await page.goto(base + 'vsi/capitalism/', { waitUntil: 'networkidle' });
  await page.locator('main input[type=checkbox]').first().check();
  await page.getByRole('button', { name: 'Add to My Shelf' }).click();
  await page.reload({ waitUntil: 'networkidle' });
  assert.equal(await page.locator('main input[type=checkbox]').first().isChecked(), true);
  await page.getByRole('button', { name: 'Remove from My Shelf' }).waitFor();
  await page.goto(base + 'about/#your-reading-progress', { waitUntil: 'networkidle' });
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export backup' }).click()]);
  const backup = JSON.parse(await readFile(await download.path(), 'utf8'));
  const checked = 'propaedia-reading-checklist-v1';
  const shelf = 'propaedia-reading-shelf-v1';
  const upload = data => page.locator('input[type=file]').setInputFiles({
    name: 'progress.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  });
  const saved = () => page.evaluate(keys => keys.map(key => localStorage.getItem(key)), [checked, shelf]);
  await page.evaluate(key => localStorage.removeItem(key), checked);
  await upload(backup);
  await page.getByText(/Restored \d+ settings/).waitFor();
  const expected = [backup.data[checked], backup.data[shelf]];
  assert.deepEqual(await saved(), expected);
  await upload({ version: 1, data: { [checked]: '{}', [shelf]: 'broken' } });
  await page.getByText(/Invalid backup value/).waitFor();
  assert.deepEqual(await saved(), expected);
  await page.evaluate(key => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (key === name) {
        Storage.prototype.setItem = original;
        throw new DOMException('Storage full', 'QuotaExceededError');
      }
      return original.call(this, name, value);
    };
  }, shelf);
  await upload({ version: 1, data: { [checked]: '{}', [shelf]: '{}' } });
  await page.getByText(/Could not restore/).waitFor();
  assert.deepEqual(await saved(), expected);
});

test('a full offline download opens a fresh Library tab and preserves other origin caches', { timeout: 240_000 }, async (t) => {
  const page = await openPage(t, { serviceWorkers: 'allow' });
  // A non-HTML resource gives this isolated origin storage before the app registers its worker.
  await page.goto(base + 'manifest.json');
  await page.evaluate(() => caches.open('sibling-app-cache'));
  await page.goto(base + 'offline/');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  assert.ok(await page.evaluate(() => caches.has('sibling-app-cache')));
  await page.getByRole('button', { name: 'Download full site' }).click();
  await page.getByText('Full offline snapshot is ready.', { exact: true }).waitFor({ timeout: 200_000 });
  // An interrupted update can leave a URL present with an unusable response.
  await page.evaluate(async baseUrl => {
    const name = (await caches.keys()).find(key => key.startsWith('propaedia-full-site-'));
    const cache = await caches.open(name);
    await cache.put(baseUrl + 'library-data/vsi.json', new Response('incomplete'));
  }, base);
  await page.reload();
  await page.getByRole('button', { name: 'Resume download' }).click();
  await page.getByText('Full offline snapshot is ready.', { exact: true }).waitFor();

  const context = page.context();
  await context.setOffline(true);
  const library = await context.newPage();
  await library.goto(base + 'library/?source=vsi');
  await library.locator('main a[href*="/vsi/"]').first().waitFor();
  await library.goto(base + 'library/?source=iot');
  await library.locator('main a[href*="/iot/"]').first().waitFor();
});
