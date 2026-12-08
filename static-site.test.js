import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildStaticSite } from './scripts/build.mjs';
import { PUBLIC_FILES } from './scripts/site-files.mjs';
import { createStaticServer } from './server.mjs';

let outputDir;
before(async () => { outputDir = await buildStaticSite(); });

test('static build contains only the public browser files and removes stale artifacts', async () => {
  await writeFile(join(outputDir, 'old-backup.json'), '{"private":"not for deployment"}');
  await buildStaticSite();
  assert.deepEqual((await readdir(outputDir)).sort(), [...PUBLIC_FILES].sort());
  for (const file of PUBLIC_FILES.filter(name => name.endsWith('.js'))) {
    const source = await readFile(join(outputDir, file), 'utf8');
    assert.doesNotMatch(source, /from\s+['"]node:/, `${file} must run in a browser`);
    for (const [, dependency] of source.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      assert.ok(PUBLIC_FILES.includes(dependency.replace(/^\.\//, '')), `${file} imports an unpublished module: ${dependency}`);
    }
  }
});

async function preview(t, basePath) {
  const server = createStaticServer({ root: outputDir, basePath });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}${basePath}`;
}

test('static app resolves its CSS, modules, and home link under a GitHub Pages project path', async t => {
  const siteUrl = await preview(t, '/LearnEAI-project/');
  const response = await fetch(siteUrl);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.doesNotMatch(html, /(?:src|href)=["']\//);
  assert.match(html, /class="brand" href="\.\/"/);
  const resources = [...html.matchAll(/(?:src|href)="(\.\/[^"#]+)"/g)].map(match => match[1]);
  assert.ok(resources.includes('./app.js'));
  assert.ok(resources.includes('./styles.css'));
  for (const resource of resources) {
    const asset = await fetch(new URL(resource, siteUrl));
    assert.equal(asset.status, 200, resource);
    assert.match(asset.headers.get('content-type'), resource.endsWith('.css') ? /text\/css/ : /text\/javascript/);
  }
  for (const file of PUBLIC_FILES) assert.equal((await fetch(new URL(file, siteUrl))).status, 200, file);
  // Root-absolute paths must fail in this preview, so they cannot mask a Pages bug.
  const origin = new URL(siteUrl).origin;
  assert.equal((await fetch(`${origin}/app.js`)).status, 404);
  const redirect = await fetch(siteUrl.slice(0, -1), { redirect: 'manual' });
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get('location'), '/LearnEAI-project/');
});

test('same static files work at the domain root and exclude local tooling and backups', async t => {
  const siteUrl = await preview(t, '/');
  assert.equal((await fetch(siteUrl)).status, 200);
  const head = await fetch(new URL('app.js', siteUrl), { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  for (const file of ['server.mjs', 'package.json', '.git/config', '.impeccable/review/alignment-regression.json', 'geometry.test.js']) {
    assert.equal((await fetch(new URL(file, siteUrl))).status, 404, file);
  }
  assert.equal((await fetch(siteUrl, { method: 'POST' })).status, 405);
});
