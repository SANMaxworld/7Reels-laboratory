/**
 * External REST & Real-Time API Server
 */
const express = require('express');
const path = require('path');
const { Readable } = require('stream');
const browserController = require('../browser/controller');
const ghostflixEngine = require('../engine/ghostflixEngine');
const sevenReelsEngine = require('../engine/sevenReelsEngine');
const sessionManager = require('../session/manager');
const hlsParser = require('../parser/hlsParser');
const logger = require('../utils/logger');

function createServer(port = 3005) {
    const app = express();

    // Middleware
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));

    // CORS Headers for external clients
    app.use((req, res, next) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PUT, DELETE');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Range');
        res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
        if (req.method === 'OPTIONS') {
            return res.sendStatus(200);
        }
        next();
    });

    // Static Web Dashboard
    app.use(express.static(path.resolve(__dirname, '../../public')));

    // SSE Clients list
    const sseClients = new Set();

    function broadcastSSE(eventType, data) {
        try {
            let serialized;
            try {
                serialized = JSON.stringify(data);
            } catch (_) {
                serialized = JSON.stringify({ message: String(data) });
            }
            const payload = `event: ${eventType}\ndata: ${serialized}\n\n`;
            for (const client of sseClients) {
                try {
                    client.write(payload);
                } catch (_) {
                    sseClients.delete(client);
                }
            }
        } catch (_) {}
    }

    // Connect event listeners to SSE broadcaster
    logger.on('log', (entry) => broadcastSSE('log', entry));
    ghostflixEngine.on('network_request', (req) => broadcastSSE('network_request', req));
    sevenReelsEngine.on('network_request', (req) => broadcastSSE('network_request', req));

    // SSE Stream Endpoint
    app.get('/api/events', (req, res) => {
        res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            'Connection': 'keep-alive'
        });
        res.write('retry: 3000\n\n');

        sseClients.add(res);
        req.on('close', () => sseClients.delete(res));
    });

    // System Status
    app.get('/api/status', async (req, res) => {
        try {
            const status = await browserController.getStatus();
            res.json({ success: true, data: status });
        } catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Master Playlist Analyzer
    app.post('/api/analyze-playlist', async (req, res) => {
        try {
            const { url, referer = '' } = req.body;
            if (!url) {
                return res.status(400).json({ success: false, error: 'url parameter is required' });
            }

            logger.info(`Analyzing HLS Playlist structure for: ${url.substring(0, 80)}...`);

            let effectiveReferer = referer;
            let targetHost = '';
            try {
                targetHost = new URL(url).hostname;
                if (targetHost.includes('zephyrix') || targetHost.includes('zn-grid') || (effectiveReferer && effectiveReferer.includes('animeworld'))) {
                    effectiveReferer = 'https://play.zephyrix.org/';
                } else if (targetHost.includes('ravok') || targetHost.includes('as-cdn') || (effectiveReferer && effectiveReferer.includes('animesalt'))) {
                    effectiveReferer = 'https://animesalt.cx/';
                } else if (targetHost.includes('screenscape') || targetHost.includes('pureharvesthub') || (effectiveReferer && effectiveReferer.includes('screenscape'))) {
                    effectiveReferer = 'https://web.screenscape.fun/';
                } else if (targetHost.includes('rousav') || targetHost.includes('vidbolt') || targetHost.includes('hakunaymatata') || (effectiveReferer && (effectiveReferer.includes('redflix') || effectiveReferer.includes('vidbolt') || effectiveReferer.includes('ghostflix')))) {
                    effectiveReferer = 'https://vidbolt.st/';
                } else if (targetHost.includes('goldenkite') || targetHost.includes('darkisland') || targetHost.includes('limesail') || targetHost.includes('vidy.st')) {
                    effectiveReferer = 'https://vidy.st/';
                } else if (targetHost.includes('vidrock') || targetHost.includes('hscow') || targetHost.includes('vercetti') || targetHost.includes('fcxmb')) {
                    effectiveReferer = 'https://vidrock.net/';
                } else if (targetHost.includes('vidlink') || targetHost.includes('flooderrr')) {
                    effectiveReferer = 'https://vidlink.pro/';
                } else if (targetHost.includes('vidnest') || targetHost.includes('animanga')) {
                    effectiveReferer = 'https://vidnest.fun/';
                } else if (targetHost.includes('vidfast') || targetHost.includes('vidup')) {
                    effectiveReferer = 'https://vidfast.vc/';
                } else if (targetHost.includes('7reels')) {
                    effectiveReferer = 'https://7reels.cc/';
                } else if (targetHost.includes('toonix') || (effectiveReferer && effectiveReferer.includes('toonix'))) {
                    effectiveReferer = 'https://toonix.bond/';
                }
            } catch (_) {}

            // Fetch manifest using fetch with proper headers
            const fetchHeaders = {
                'User-Agent': browserController.userAgent,
                'Accept': '*/*'
            };
            if (effectiveReferer) {
                fetchHeaders['Referer'] = effectiveReferer;
                if (effectiveReferer.includes('vidbolt')) {
                    fetchHeaders['Origin'] = 'https://vidbolt.st';
                } else if (effectiveReferer.includes('toonix') || targetHost.includes('toonix')) {
                    fetchHeaders['Origin'] = 'https://toonix.bond';
                } else if (!effectiveReferer.includes('as-cdn') && !effectiveReferer.includes('zn-grid')) {
                    fetchHeaders['Origin'] = new URL(effectiveReferer).origin;
                }
            }

            // Attach session cookies if available
            const cookies = await sessionManager.getCookies(browserController.context);
            if (cookies && cookies.length > 0) {
                const cookieHeader = cookies.map(c => `${c.name}=${c.value}`).join('; ');
                fetchHeaders['Cookie'] = cookieHeader;
            }

            let response;
            try {
                response = await fetch(url, { headers: fetchHeaders });
            } catch (netErr) {
                return res.json({
                    success: false,
                    isNetworkError: true,
                    error: netErr.message,
                    diagnosis: [{
                        category: 'NETWORK_TIMEOUT',
                        severity: 'CRITICAL',
                        title: 'Network Connection Failure',
                        detail: `Failed to reach ${url}: ${netErr.message}`,
                        resolution: 'Check network connectivity or server availability.'
                    }]
                });
            }

            const status = response.status;
            const respHeaders = {};
            response.headers.forEach((v, k) => { respHeaders[k] = v; });
            const contentType = respHeaders['content-type'] || '';

            if (status === 403) {
                const text = await response.text().catch(() => '');
                const diagnosis = diagnoseHttp403(url, fetchHeaders, status, respHeaders, text);
                logger.warn(`Playlist returned HTTP 403 Forbidden: ${url}`);
                return res.json({
                    success: false,
                    status: 403,
                    contentType,
                    headers: respHeaders,
                    bodyExcerpt: text.substring(0, 500),
                    diagnosis
                });
            }

            if (!response.ok) {
                const text = await response.text().catch(() => '');
                return res.json({
                    success: false,
                    status,
                    contentType,
                    headers: respHeaders,
                    bodyExcerpt: text.substring(0, 500),
                    diagnosis: [{
                        category: 'HTTP_ERROR',
                        severity: 'HIGH',
                        title: `HTTP ${status} Server Response`,
                        detail: `The playlist server responded with status code ${status}.`,
                        resolution: 'Check if the media endpoint is online.'
                    }]
                });
            }

            const manifestText = await response.text();

            if (hlsParser.isMasterPlaylist(manifestText)) {
                const parsed = hlsParser.parseMasterPlaylist(manifestText, url);
                logger.success(`Master manifest parsed: ${parsed.variantCount} variants, ${parsed.audioRenditionCount} audio tracks (${parsed.audioArchitecture}).`);
                return res.json({
                    success: true,
                    status,
                    contentType,
                    isMaster: true,
                    manifestText: manifestText.substring(0, 3000),
                    analysis: parsed
                });
            } else if (hlsParser.isMediaPlaylist(manifestText)) {
                const parsed = hlsParser.parseMediaPlaylist(manifestText, url);
                logger.info(`Media segment playlist parsed: ${parsed.segmentCount} segments.`);
                return res.json({
                    success: true,
                    status,
                    contentType,
                    isMaster: false,
                    manifestText: manifestText.substring(0, 3000),
                    analysis: parsed
                });
            } else {
                return res.json({
                    success: false,
                    status,
                    contentType,
                    isMaster: false,
                    manifestText: manifestText.substring(0, 1000),
                    diagnosis: [{
                        category: 'INVALID_PLAYLIST',
                        severity: 'HIGH',
                        title: 'Not a Valid HLS Playlist',
                        detail: 'Response does not contain #EXT-X-STREAM-INF, #EXT-X-MEDIA, or #EXTINF tags.',
                        resolution: 'Verify that the target URL is a valid .m3u8 manifest file.'
                    }]
                });
            }
        } catch (err) {
            logger.error(`Analyze playlist failure: ${err.message}`);
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // HLS Stream Proxy Endpoint (Solves CORS and Injects Referer for Hls.js)
    app.get('/api/proxy-hls', async (req, res) => {
        try {
            const targetUrl = req.query.url;
            const referer = req.query.referer || '';

            if (!targetUrl) {
                return res.status(400).send('url query parameter required');
            }

            let targetHost = '';
            try {
                targetHost = new URL(targetUrl).hostname;
            } catch (_) {}

            let effectiveReferer = referer;
            // Upstream CDNs for zephyrix & zn-grid STRICTLY require Referer: https://play.zephyrix.org/
            // Upstream CDNs for ravok & as-cdn STRICTLY require Referer: https://animesalt.cx/
            if (targetHost.includes('zephyrix') || targetHost.includes('zn-grid') || (effectiveReferer && effectiveReferer.includes('animeworld'))) {
                effectiveReferer = 'https://play.zephyrix.org/';
            } else if (targetHost.includes('ravok') || targetHost.includes('as-cdn') || (effectiveReferer && effectiveReferer.includes('animesalt'))) {
                effectiveReferer = 'https://animesalt.cx/';
            } else if (targetHost.includes('screenscape') || targetHost.includes('pureharvesthub') || targetHost.includes('cinevibe') || targetHost.includes('flexgate') || (effectiveReferer && effectiveReferer.includes('screenscape'))) {
                effectiveReferer = 'https://web.screenscape.fun/';
            } else if (targetHost.includes('rousav') || targetHost.includes('vidbolt') || targetHost.includes('hakunaymatata') || (effectiveReferer && (effectiveReferer.includes('redflix') || effectiveReferer.includes('vidbolt') || effectiveReferer.includes('ghostflix')))) {
                effectiveReferer = 'https://vidbolt.st/';
            } else if (targetHost.includes('goldenkite') || targetHost.includes('darkisland') || targetHost.includes('limesail') || targetHost.includes('vidy.st')) {
                effectiveReferer = 'https://vidy.st/';
            } else if (targetHost.includes('vidrock') || targetHost.includes('hscow') || targetHost.includes('vercetti') || targetHost.includes('fcxmb')) {
                effectiveReferer = 'https://vidrock.net/';
            } else if (targetHost.includes('vidlink') || targetHost.includes('flooderrr')) {
                effectiveReferer = 'https://vidlink.pro/';
            } else if (targetHost.includes('vidnest') || targetHost.includes('animanga')) {
                effectiveReferer = 'https://vidnest.fun/';
            } else if (targetHost.includes('vidfast') || targetHost.includes('vidup')) {
                effectiveReferer = 'https://vidfast.vc/';
            } else if (targetHost.includes('7reels')) {
                effectiveReferer = 'https://7reels.cc/';
            } else if (targetHost.includes('toonix') || targetHost.includes('workers.dev') || targetHost.includes('hlsfast') || (effectiveReferer && effectiveReferer.includes('toonix'))) {
                effectiveReferer = 'https://toonix.bond/';
            } else if (!effectiveReferer) {
                effectiveReferer = targetUrl;
            }

            const fetchHeaders = {
                'User-Agent': browserController.userAgent,
                'Accept': '*/*'
            };
            // Note: Never forward Origin header to upstream CDNs (e.g. as-cdn*.top, zn-grid*.top) as nginx returns 500 when Origin is present
            if (effectiveReferer) {
                fetchHeaders['Referer'] = effectiveReferer;
                if (effectiveReferer.includes('vidbolt') || targetHost.includes('vidbolt')) {
                    fetchHeaders['Origin'] = 'https://vidbolt.st';
                } else if (effectiveReferer.includes('toonix') || targetHost.includes('toonix') || targetHost.includes('workers.dev') || targetHost.includes('hlsfast')) {
                    fetchHeaders['Origin'] = 'https://toonix.bond';
                }
            }

            // Include range header if requested by player
            if (req.headers['range']) {
                fetchHeaders['Range'] = req.headers['range'];
            }

            // Attach session cookies only for provider domains (not third-party CDNs)
            if (targetHost.includes('ravok') || targetHost.includes('animesalt')) {
                const cookies = await sessionManager.getCookies(browserController.context);
                if (cookies && cookies.length > 0) {
                    fetchHeaders['Cookie'] = cookies.map(c => `${c.name}=${c.value}`).join('; ');
                }
            }

            const response = await fetch(targetUrl, { headers: fetchHeaders });
            const status = response.status;
            const contentType = response.headers.get('content-type') || '';

            // Forward relevant response headers
            res.status(status);
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Access-Control-Allow-Headers', '*');

            if (contentType) {
                res.setHeader('Content-Type', contentType);
            } else if (targetUrl.includes('.mp4') || targetUrl.includes('.m4v')) {
                res.setHeader('Content-Type', 'video/mp4');
            } else if (targetUrl.includes('.mkv')) {
                res.setHeader('Content-Type', 'video/x-matroska');
            } else if (targetUrl.includes('.webm')) {
                res.setHeader('Content-Type', 'video/webm');
            }

            const contentLen = response.headers.get('content-length');
            if (contentLen) res.setHeader('Content-Length', contentLen);
            const contentRange = response.headers.get('content-range');
            if (contentRange) res.setHeader('Content-Range', contentRange);
            const acceptRanges = response.headers.get('accept-ranges');
            res.setHeader('Accept-Ranges', acceptRanges || 'bytes');

            // If it's a playlist (.m3u8, master.txt, /m3/, /m/, f=.m3u8), rewrite relative URIs so child requests also go through proxy
            const isToonixHls = targetUrl.includes('toonix.bond/api/stream/') || targetUrl.includes('workers.dev/ep/');
            const isSegment = !isToonixHls && (
                targetUrl.includes('.ts') || 
                targetUrl.includes('.m4s') || 
                targetUrl.includes('.png') || 
                targetUrl.includes('media.toonix.bond/d?') || 
                targetUrl.includes('workers.dev/a/') ||
                targetUrl.includes('workers.dev/hx') ||
                targetUrl.includes('proxy.vidbolt.xyz/s/') ||
                targetUrl.includes('.mp4') ||
                targetUrl.includes('.mkv') ||
                targetUrl.includes('.webm') ||
                (targetUrl.includes('/s/') && !targetUrl.includes('/api/stream/'))
            );
            const isPlaylist = !isSegment && (
                targetUrl.includes('.m3u8') || 
                targetUrl.includes('/hls/') || 
                targetUrl.includes('master.txt') ||
                targetUrl.includes('/m3/') || 
                targetUrl.includes('/m/') || 
                targetUrl.includes('f=.m3u8') || 
                isToonixHls || 
                contentType.includes('mpegurl')
            );

            if (isPlaylist && response.ok) {
                const text = await response.text();
                if (text.trimStart().startsWith('WEBVTT') || targetUrl.includes('.vtt')) {
                    res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
                    return res.send(text);
                }
                // Crucial Check: Validate that payload is genuinely an M3U8 playlist and not an HTML 403/500 Cloudflare page
                if (!text.includes('#EXTM3U')) {
                    logger.warn(`Upstream returned non-M3U8 text (${status}) for playlist request: ${targetUrl.substring(0, 80)}`);
                    res.setHeader('Content-Type', 'text/plain');
                    return res.status(502).send('Upstream returned non-M3U8 payload: ' + text.substring(0, 300));
                }

                const host = req.get('host') || (`localhost:${port}`);
                const proto = req.protocol || 'http';
                const proxyBase = `${proto}://${host}`;

                // Clean up duplicate #EXTM3U and empty comments (#)
                let cleanedLines = [];
                let seenM3u = false;
                for (const rawLine of text.split(/\r?\n/)) {
                    const line = rawLine.trim();
                    if (line === '#EXTM3U') {
                        if (seenM3u) continue; // skip duplicate #EXTM3U
                        seenM3u = true;
                    }
                    if (line === '#') continue; // skip lonely comment lines
                    cleanedLines.push(rawLine);
                }

                const rewritten = cleanedLines.map(line => {
                    const trimmed = line.trim();
                    if (!trimmed || trimmed.startsWith('#')) {
                        // If it's an EXT-X-MEDIA, EXT-X-MAP, or EXT-X-KEY URI attribute, rewrite URI="..."
                        if ((trimmed.startsWith('#EXT-X-MEDIA:') || trimmed.startsWith('#EXT-X-MAP:') || trimmed.startsWith('#EXT-X-KEY:')) && trimmed.includes('URI=')) {
                            return trimmed.replace(/URI="([^"]+)"/, (match, rawUri) => {
                                const resolved = hlsParser.resolveUri(targetUrl, rawUri);
                                const proxied = `${proxyBase}/api/proxy-hls?url=${encodeURIComponent(resolved)}&referer=${encodeURIComponent(effectiveReferer || targetUrl)}`;
                                return `URI="${proxied}"`;
                            });
                        }
                        return line;
                    }
                    // It's a variant or segment URI! Rewrite it through proxy
                    const resolved = hlsParser.resolveUri(targetUrl, trimmed);
                    return `${proxyBase}/api/proxy-hls?url=${encodeURIComponent(resolved)}&referer=${encodeURIComponent(effectiveReferer || targetUrl)}`;
                }).join('\n');

                res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
                return res.send(rewritten);
            }

            // Direct progressive video (MP4, MKV, WEBM) or large media stream with range request support (exclude disguised vidbolt /s/ TS segments)
            const isDisguisedVidboltSeg = targetUrl.includes('proxy.vidbolt.xyz/s/');
            const isDirectVideo = !isDisguisedVidboltSeg && (
                targetUrl.includes('.mp4') || targetUrl.includes('.mkv') || targetUrl.includes('.webm') ||
                targetUrl.includes('.m4v') || (contentType.includes('video/') && !contentType.includes('video/mp2t')) || !!req.headers['range']
            );

            if (isDirectVideo && response.body) {
                // Stream directly using Node.js stream pipeline to support large progressive video and range requests with zero buffering delay
                const nodeStream = Readable.fromWeb(response.body);
                req.on('close', () => {
                    try { nodeStream.destroy(); } catch (_) {}
                });
                return nodeStream.pipe(res);
            }

            // WebVTT subtitles handler
            if (targetUrl.includes('.vtt') || contentType.includes('vtt') || targetUrl.includes('subtitles')) {
                res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
                const arrayBuf = await response.arrayBuffer();
                return res.send(Buffer.from(arrayBuf));
            }

            // Fast stream pipeline for Toonix edge segments (workers.dev/a/ & media.toonix.bond)
            if ((targetUrl.includes('workers.dev/a/') || targetUrl.includes('media.toonix.bond/d?') || targetHost.includes('workers.dev') || targetHost.includes('toonix.bond')) && response.body) {
                res.setHeader('Content-Type', 'video/mp2t');
                const nodeStream = Readable.fromWeb(response.body);
                req.on('close', () => {
                    try { nodeStream.destroy(); } catch (_) {}
                });
                return nodeStream.pipe(res);
            }

            // Binary media segment (.ts, .m4s, or disguised .js/.css/.woff/.png MPEG-TS segments)
            const arrayBuf = await response.arrayBuffer();
            const buf = Buffer.from(arrayBuf);

            // De-obfuscate Vidbolt fake PNG (89 50 4E 47) / JPEG (FF D8 FF) wrapper prepended before MPEG-TS (0x47 ... +188 0x47)
            const hasFakeImgHeader = buf.length > 256 && (
                (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) ||
                (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
            );
            if (hasFakeImgHeader || isDisguisedVidboltSeg) {
                let tsOffset = -1;
                if (buf.length > 252 && buf[64] === 0x47 && buf[64 + 188] === 0x47) {
                    tsOffset = 64;
                } else {
                    const scanMax = Math.min(buf.length - 377, 2048);
                    for (let i = 0; i < scanMax; i++) {
                        if (buf[i] === 0x47 && buf[i + 188] === 0x47 && buf[i + 376] === 0x47) {
                            tsOffset = i;
                            break;
                        }
                    }
                }
                if (tsOffset > 0) {
                    const cleanTs = buf.subarray(tsOffset);
                    res.setHeader('Content-Type', 'video/mp2t');
                    res.setHeader('Content-Length', String(cleanTs.length));
                    return res.send(cleanTs);
                }
            }

            // Standard MPEG-TS or disguised .png/.js/.css (starts with sync byte 0x47 or belongs to zn-grid / rousav / toonix / workers.dev)
            if (buf.length > 0 && (buf[0] === 0x47 || targetHost.includes('zn-grid') || targetHost.includes('toonix') || targetHost.includes('workers.dev') || (targetHost.includes('rousav') && !targetUrl.includes('.vtt')))) {
                res.setHeader('Content-Type', 'video/mp2t');
            }

            res.send(buf);
        } catch (err) {
            logger.error(`Proxy stream error: ${err.message}`);
            if (!res.headersSent) {
                res.status(502).json({ error: err.message });
            }
        }
    });

    // HTTP 403 Diagnostics Endpoint
    app.post('/api/diagnose-403', async (req, res) => {
        try {
            const { url, referer = '' } = req.body;
            if (!url) return res.status(400).json({ error: 'url parameter required' });

            const fetchHeaders = {
                'User-Agent': browserController.userAgent
            };
            if (referer) fetchHeaders['Referer'] = referer;

            const response = await fetch(url, { headers: fetchHeaders }).catch(e => ({ status: 0, headers: new Map(), text: async () => e.message }));
            const respHeaders = {};
            if (response.headers && typeof response.headers.forEach === 'function') {
                response.headers.forEach((v, k) => { respHeaders[k] = v; });
            }
            const body = await response.text().catch(() => '');

            const diagnosis = diagnoseHttp403(url, fetchHeaders, response.status, respHeaders, body);
            res.json({
                status: response.status,
                url,
                headers: respHeaders,
                diagnosis
            });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // Helper: Diagnoses why an HTTP 403 Forbidden happened
    function diagnoseHttp403(targetUrl, requestHeaders, status, responseHeaders, responseBody = '') {
        const issues = [];
        let urlObj;
        try { urlObj = new URL(targetUrl); } catch (_) { urlObj = { hostname: 'unknown', searchParams: new URLSearchParams() }; }

        // 1. Expiration check in query parameters
        const expParam = urlObj.searchParams.get('e') || urlObj.searchParams.get('expires') || urlObj.searchParams.get('expire');
        if (expParam) {
            const expNum = parseInt(expParam, 10);
            const expMs = expNum < 1e11 ? expNum * 1000 : expNum;
            const nowMs = Date.now();
            if (nowMs > expMs) {
                const diffSec = Math.round((nowMs - expMs) / 1000);
                issues.push({
                    category: 'EXPIRED_SIGNED_URL',
                    severity: 'CRITICAL',
                    title: 'Signed Security Token Has Expired',
                    detail: `The URL contains timestamp 'e=${expParam}' which expired ${diffSec} seconds ago (${new Date(expMs).toISOString()}).`,
                    resolution: 'Re-trigger fetch from the provider page to obtain a newly signed URL.'
                });
            }
        }

        // 2. Referer / Origin Check
        if (!requestHeaders['Referer'] && !requestHeaders['referer']) {
            issues.push({
                category: 'MISSING_REFERER',
                severity: 'HIGH',
                title: 'Missing Referer / Origin Header',
                detail: `The media server (${urlObj.hostname}) rejected the request because the HTTP Referer header was omitted. Many CDNs enforce Hotlink Protection.`,
                resolution: 'Use the backend HLS Proxy (/api/proxy-hls) which preserves the authorized provider Referer.'
            });
        }

        // 3. CORS Policy Check
        const acao = responseHeaders['access-control-allow-origin'];
        if (!acao) {
            issues.push({
                category: 'CORS_RESTRICTIONS',
                severity: 'HIGH',
                title: 'CORS Policy Enforcement (No Access-Control-Allow-Origin)',
                detail: `The server did not send an Access-Control-Allow-Origin header. Browsers executing Hls.js directly will block reading manifest bytes.`,
                resolution: 'Test through the HLS Playback Lab with Proxy mode enabled to bypass local browser CORS isolation.'
            });
        }

        // 4. Cloudflare / WAF Edge Check
        if (responseHeaders['cf-ray'] || (responseHeaders['server'] && responseHeaders['server'].toLowerCase().includes('cloudflare'))) {
            issues.push({
                category: 'CLOUDFLARE_EDGE_BLOCK',
                severity: 'MEDIUM',
                title: 'Cloudflare / Edge Firewall Filter',
                detail: `Request was filtered by Cloudflare (Ray ID: ${responseHeaders['cf-ray'] || 'N/A'}).`,
                resolution: 'Ensure the Chromium session cookies are preserved and valid.'
            });
        }

        if (issues.length === 0) {
            issues.push({
                category: 'SERVER_ACCESS_DENIED',
                severity: 'HIGH',
                title: 'Server-Side Access Denial',
                detail: `HTTP 403 Forbidden. The provider's CDN token or IP session binding rejected this request.`,
                resolution: 'Re-open the provider page in Chromium to generate an authorized session token.'
            });
        }

        return issues;
    }

    // Trigger Fetch Request
    app.post('/api/fetch', async (req, res) => {
        try {
            const {
                url,
                method = 'GET',
                headers = {},
                extractMedia = true,
                waitForSelector = null,
                timeout = 30000,
                headed = true,
                autoInteractMedia = false
            } = req.body;

            if (!url) {
                return res.status(400).json({ success: false, error: 'url parameter is required.' });
            }

            const result = await sevenReelsEngine.executeFetch({
                url,
                timeout,
                headed,
                autoInteractMedia,
                preferredServer: req.body.preferredServer || 'auto',
                probeFallbackServers: req.body.probeFallbackServers !== false
            });

            broadcastSSE('fetch_completed', result);
            res.json(result);
        } catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // 7Reels Live Server Health & Latency Endpoint
    app.get('/api/7reels/server-status', async (req, res) => {
        try {
            const force = req.query.force === '1' || req.query.force === 'true';
            const data = await sevenReelsEngine.fetchServerStatus(force);
            res.json(data);
        } catch (err) {
            res.status(500).json({ ok: false, error: err.message });
        }
    });

    // Fetch History
    app.get('/api/history', (req, res) => {
        res.json({ success: true, history: [] });
    });

    // System Logs
    app.get('/api/logs', (req, res) => {
        res.json({ success: true, logs: logger.getHistory() });
    });

    // Clear Session
    app.post('/api/session/clear', async (req, res) => {
        try {
            const result = sessionManager.clearSession();
            if (browserController.context) {
                await browserController.context.clearCookies();
            }
            logger.info('Session state reset via API request.');
            res.json(result);
        } catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Initialize or reconfigure Chromium
    app.post('/api/browser/init', async (req, res) => {
        try {
            const { headed = true } = req.body;
            await browserController.init(headed);
            res.json({ success: true, status: await browserController.getStatus() });
        } catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Close Chromium
    app.post('/api/browser/close', async (req, res) => {
        try {
            await browserController.close();
            res.json({ success: true, message: 'Browser closed.' });
        } catch (err) {
            res.status(500).json({ success: false, error: err.message });
        }
    });

    const server = port ? app.listen(port, '0.0.0.0', () => {
        logger.info(`7Reels Laboratory API listening on http://localhost:${port}`);
    }) : null;

    return { app, server };
}

module.exports = { createServer };
