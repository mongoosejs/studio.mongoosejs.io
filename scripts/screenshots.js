'use strict';

// Generates the Mongoose Studio screenshots used on the homepage.
//
// Runs the real Mongoose Studio frontend from node_modules/@mongoosejs/studio
// against a stubbed API with sample data (scripts/screenshot-app/mock-api.js),
// opens it in headless Chrome, and saves screenshots to public/images/.
//
// Usage: npm run screenshots [-- <name>...]
//
// Set STUDIO_FRONTEND_DIR to use a local Mongoose Studio build (see below).
//
// Set CHROME_PATH if Chrome isn't installed in a standard location.

const fs = require('fs');
const http = require('http');
const path = require('path');
const puppeteer = require('puppeteer-core');

const ROOT = path.join(__dirname, '..');
const APP_DIR = path.join(__dirname, 'screenshot-app');
// The built Mongoose Studio frontend. Set STUDIO_FRONTEND_DIR to screenshot a local
// checkout instead, e.g. STUDIO_FRONTEND_DIR=../studio/frontend/public after building it.
const STUDIO_PUBLIC = process.env.STUDIO_FRONTEND_DIR ?
  path.resolve(process.env.STUDIO_FRONTEND_DIR) :
  path.join(ROOT, 'node_modules', '@mongoosejs', 'studio', 'frontend', 'public');
const OUTPUT_DIR = path.join(ROOT, 'public', 'images');

// Each screenshot opens Studio in a `viewport`-sized window, at 2x for high-DPI
// screens. Studio's responsive layout follows the viewport, so it needs to be wide
// enough for the desktop layout (sidebar, full navbar, roles on the team page).
// `zoom` then enlarges Studio's content without changing what its media queries see,
// so the screenshot keeps the desktop layout but has larger text: Studio lays out
// as if it were viewport.width / zoom pixels wide. That matters because the homepage
// shows these images at roughly 400-650px wide.
// `clip` (optional) crops the screenshot to the area covering those elements, plus
// `padding` CSS pixels. Otherwise the screenshot is the whole viewport.
const SCREENSHOTS = [
  {
    name: 'studio-documents',
    description: 'Hero: the User model\'s documents, in JSON mode',
    route: '/model/User',
    storage: { 'studio:model-output-type': 'json' },
    // Shown once the documents have loaded.
    waitForText: 'taylor@acme.io',
    viewport: { width: 1100, height: 700 },
    zoom: 1.2
  },
  {
    name: 'studio-team',
    description: 'Access management: the team page with members\' roles',
    route: '/team',
    // Shown once the team, with roles, has loaded.
    waitForText: 'Dashboards',
    viewport: { width: 920, height: 1400 },
    zoom: 1.5,
    // The page header through the members list: skip the navbar and invitations.
    clip: { selectors: ['.team-header', '.team-members'], padding: 24 }
  }
];

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json'
};

main().catch(err => {
  console.error(err);
  process.exit(1);
});

async function main() {
  const only = process.argv.slice(2);
  const screenshots = only.length > 0 ? SCREENSHOTS.filter(s => only.includes(s.name)) : SCREENSHOTS;
  if (screenshots.length === 0) {
    throw new Error(`No screenshots named ${only.join(', ')}. Available: ${SCREENSHOTS.map(s => s.name).join(', ')}`);
  }

  await ensureStudioFrontend();
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const server = await startServer();
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const browser = await puppeteer.launch({
    executablePath: findChrome(),
    headless: true,
    args: ['--no-sandbox', '--font-render-hinting=none']
  });

  try {
    for (const screenshot of screenshots) {
      const file = await capture(browser, baseUrl, screenshot);
      console.log(`Saved ${path.relative(ROOT, file)} (${screenshot.description})`);
    }
  } finally {
    await browser.close();
    server.close();
  }
}

async function capture(browser, baseUrl, screenshot) {
  const { name, route, storage, waitForText, viewport, zoom, clip } = screenshot;
  const page = await browser.newPage();
  const problems = [];
  page.on('pageerror', err => problems.push(err.message));
  page.on('console', message => {
    if (message.text().startsWith('[screenshot-app]')) {
      problems.push(message.text());
    }
  });

  try {
    await page.setViewport({ ...viewport, deviceScaleFactor: 2 });
    await page.evaluateOnNewDocument((storage, zoom) => {
      window.__previewStorage = storage;
      document.addEventListener('DOMContentLoaded', () => {
        document.documentElement.style.zoom = String(zoom);
      });
    }, storage || {}, zoom);

    await page.goto(`${baseUrl}/#${route}`, { waitUntil: 'networkidle0' });
    await page.waitForFunction(
      text => document.querySelector('.view')?.innerText.includes(text),
      { timeout: 15000 },
      waitForText
    );
    // Hide the text cursor and anything mid-animation, then let rendering settle.
    await page.addStyleTag({
      content: '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }'
    });
    await page.evaluate(() => document.activeElement?.blur());
    await page.evaluate(() => document.fonts.ready);
    await new Promise(resolve => setTimeout(resolve, 500));

    if (problems.length > 0) {
      throw new Error(`Problems rendering ${name}:\n${problems.join('\n')}`);
    }

    const file = path.join(OUTPUT_DIR, `${name}.png`);
    await page.screenshot({ path: file, clip: clip ? await clipArea(page, clip, viewport) : undefined });
    return file;
  } finally {
    await page.close();
  }
}

// The smallest area covering every element in `selectors`, plus `padding`,
// kept inside the viewport.
async function clipArea(page, { selectors, padding = 0 }, viewport) {
  const boxes = [];
  for (const selector of selectors) {
    const element = await page.$(selector);
    const box = element && await element.boundingBox();
    if (!box) {
      throw new Error(`Can't clip to ${selector}: no visible element matches`);
    }
    boxes.push(box);
  }
  const left = Math.max(0, Math.min(...boxes.map(box => box.x)) - padding);
  const top = Math.max(0, Math.min(...boxes.map(box => box.y)) - padding);
  const right = Math.min(viewport.width, Math.max(...boxes.map(box => box.x + box.width)) + padding);
  const bottom = Math.min(viewport.height, Math.max(...boxes.map(box => box.y + box.height)) + padding);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

// Serves the screenshot app's index.html and mock-api.js, plus the built
// Mongoose Studio frontend assets (app.js, stylesheets, images).
function startServer() {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const candidates = urlPath === '/' ?
      [path.join(APP_DIR, 'index.html')] :
      [path.join(APP_DIR, urlPath), path.join(STUDIO_PUBLIC, urlPath)];
    const file = candidates.find(candidate => isInside(candidate, [APP_DIR, STUDIO_PUBLIC]) && isFile(candidate));
    if (!file) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': CONTENT_TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function isInside(file, dirs) {
  const resolved = path.resolve(file);
  return dirs.some(dir => resolved.startsWith(dir + path.sep));
}

function isFile(file) {
  try {
    return fs.statSync(file).isFile();
  } catch (err) {
    return false;
  }
}

// app.js is generated by the Mongoose Studio frontend build (`npm run build`
// runs it too). Build it if it's missing.
async function ensureStudioFrontend() {
  if (isFile(path.join(STUDIO_PUBLIC, 'app.js'))) {
    return;
  }
  if (process.env.STUDIO_FRONTEND_DIR) {
    throw new Error(`No app.js in ${STUDIO_PUBLIC}. Build that Mongoose Studio frontend first.`);
  }
  console.log('Building the Mongoose Studio frontend...');
  await require('@mongoosejs/studio/frontend')('/api/studio', true, { __build: true });
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  ].filter(Boolean);
  const found = candidates.find(isFile);
  if (!found) {
    throw new Error('Could not find Chrome. Set CHROME_PATH to your Chrome or Chromium executable.');
  }
  return found;
}
