/**
 * 7Reels Laboratory Automated E2E Extraction & Real Playback Verification Suite
 */
const assert = require('assert');
const { chromium } = require('playwright');
const { createServer } = require('./src/server/api');
const browserController = require('./src/browser/controller');

const PORT = 3095;
const BASE_URL = `http://localhost:${PORT}`;

async function postJson(endpoint, body) {
    const res = await fetch(`${BASE_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    return res.json();
}

(async () => {
    const { server } = createServer(PORT);
    const testBrowser = await chromium.launch({ headless: true });
    const page = await testBrowser.newPage({ viewport: { width: 1366, height: 950 } });
    let exitCode = 0;

    try {
        console.log('=== TEST 1: Live Server Status & Speed Ping ===');
        const statusRes = await fetch(`${BASE_URL}/api/7reels/server-status?force=1`).then(r => r.json());
        assert(statusRes.ok && statusRes.servers, 'Expected server status response');
        console.log('Servers probed:', Object.keys(statusRes.servers).length);

        console.log('=== TEST 2: 7Reels Demon Slayer (85937) Multi-Language Boxes + Playback ===');
        await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
        await page.fill('#sr-targetUrl', 'https://7reels.cc/tv/85937/watch?s=1&e=1');
        await page.click('#sr-fetchBtn');
        await page.waitForFunction(() => {
            const btn = document.getElementById('sr-fetchBtn');
            const v = document.getElementById('sr-labVideo');
            return btn && !btn.disabled && v && v.readyState >= 3 && v.videoWidth > 0;
        }, { timeout: 60000 });

        const boxState = await page.evaluate(() => ({
            qCount: document.querySelectorAll('#sr-protoQualityList .selector-item').length,
            aCount: document.querySelectorAll('#sr-protoAudioList .selector-item').length,
            langs: Array.from(document.querySelectorAll('#sr-protoAudioList .selector-item')).map(e => e.innerText.trim())
        }));
        console.log(`Quality options: ${boxState.qCount}, Language options: ${boxState.aCount}`);
        assert(boxState.qCount >= 2, 'Expected multiple qualities in quality box');
        assert(boxState.aCount >= 10, 'Expected >=10 languages in audio language box');

        // Click Japanese in Audio Language box and confirm HD MP4 switch
        await page.locator('#sr-protoAudioList .selector-item', { hasText: 'Japanese' }).first().click();
        await page.waitForFunction(() => {
            const v = document.getElementById('sr-labVideo');
            return v && v.readyState >= 3 && v.videoWidth >= 1000;
        }, { timeout: 30000 });

        console.log('=== TEST 3: 7Reels TV 94783 (Hindi Direct MP4) ===');
        const tv94783 = await postJson('/api/fetch', {
            url: 'https://7reels.cc/tv/94783/watch?s=1&e=1',
            headed: false,
            preferredServer: 'auto'
        });
        assert(tv94783.success && tv94783.primaryStream, 'Expected primary stream for TV 94783');

        console.log('ALL 7REELS STANDALONE LABORATORY TESTS PASSED!');
    } catch (err) {
        exitCode = 1;
        console.error('TEST FAILED:', err);
    } finally {
        await testBrowser.close().catch(() => {});
        await browserController.close().catch(() => {});
        if (server) server.close();
        process.exit(exitCode);
    }
})();
