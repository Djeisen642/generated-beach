#!/usr/bin/env node
import puppeteer from 'puppeteer';
import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';

const VIEWPORT_DESKTOP = { width: 1280, height: 720 };
const VIEWPORT_MOBILE = { width: 390, height: 844 };

async function captureScreenshot(url: string, outputPath: string, viewport: { width: number; height: number }) {
  const browser = await puppeteer.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--enable-webgl',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
    ],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport(viewport);

    // Capture console output
    page.on('console', (msg) => {
      const text = msg.text();
      if (text.includes('[generated-beach]') || text.includes('Error') || text.includes('Warning')) {
        console.log(`[BROWSER ${msg.type()}]:`, text);
      }
    });

    // Capture errors
    page.on('pageerror', (err) => {
      console.error('[PAGE ERROR]:', err.message);
    });

    console.log(`Loading ${url}...`);
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 10000 });

    // Wait for canvas to be present and rendering
    await page.waitForSelector('#beach-canvas', { timeout: 5000 });

    // Wait for a few frames to render
    await page.evaluate(async () => {
      for (let frame = 0; frame < 10; frame++) {
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
    });

    console.log(`Capturing screenshot to ${outputPath}...`);
    await page.screenshot({ path: outputPath, type: 'png' });
    console.log(`✓ Screenshot saved`);

  } finally {
    await browser.close();
  }
}

async function main() {
  const url = process.argv[2] || 'http://localhost:5174';
  const outputDir = process.argv[3] || './screenshots';

  mkdirSync(outputDir, { recursive: true });

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

  console.log('=== Beach Screenshot Capture ===');
  console.log(`URL: ${url}`);
  console.log(`Output: ${outputDir}`);
  console.log('');

  await captureScreenshot(
    url,
    join(outputDir, `beach-desktop-${timestamp}.png`),
    VIEWPORT_DESKTOP,
  );

  await captureScreenshot(
    url,
    join(outputDir, `beach-mobile-${timestamp}.png`),
    VIEWPORT_MOBILE,
  );

  console.log('\n✓ All screenshots captured');
}

main().catch((err) => {
  console.error('Screenshot capture failed:', err);
  process.exit(1);
});
