/**
 * GhostFlix Dedicated Engine Module for Unified Multi-Source Laboratory
 * Completely isolated from AnimeSalt, AnimeWorld, ScreenScape, RedFlix, and Toonix engines.
 * Shares browserController, sessionManager, and logger for unified Chromium orchestration.
 */
const { EventEmitter } = require('events');
const browserController = require('../browser/controller');
const sessionManager = require('../session/manager');
const logger = require('../utils/logger');

class GhostFlixEngine extends EventEmitter {
    constructor() {
        super();
        this.fetchHistory = [];
        this.maxHistory = 50;
    }

    isAdOrNoise(url) {
        const lower = (url || '').toLowerCase();
        return (
            lower.includes('ping.gif') ||
            lower.includes('analytics') ||
            lower.includes('telemetry') ||
            lower.includes('favicon') ||
            lower.includes('scutagestriperantonia') ||
            lower.includes('halesrevenge') ||
            lower.includes('uidsync.net') ||
            lower.includes('stats.vidbolt') ||
            lower.includes('stats.ghostflix') ||
            lower.includes('bircherlycium') ||
            lower.includes('vinnyvower') ||
            lower.includes('doubleclick') ||
            lower.includes('googlesyndication')
        );
    }

    isHevcStream(streamOrUrl, hevcFlag = false) {
        if (hevcFlag === true) return true;
        if (typeof streamOrUrl === 'object' && streamOrUrl) {
            if (streamOrUrl.hevc === true) return true;
            const u = (streamOrUrl.url || '').toLowerCase();
            const lbl = (streamOrUrl.label || '').toLowerCase();
            return u.includes('/resource/h265/') || lbl.includes('hevc') || lbl.includes('h265') || lbl.includes('h.265');
        }
        return String(streamOrUrl || '').toLowerCase().includes('/resource/h265/');
    }

    normalizeGhostFlixUrl(rawUrl) {
        try {
            const u = new URL(rawUrl);
            if (u.hostname.includes('ghostflix')) {
                const tvMatch = u.pathname.match(/^\/tv\/(\d+)/);
                const movieMatch = u.pathname.match(/^\/movie\/(\d+)/);
                if (tvMatch) {
                    return `${u.origin}/play?id=${tvMatch[1]}&type=tv${u.search ? '&' + u.search.slice(1) : ''}`;
                }
                if (movieMatch) {
                    return `${u.origin}/play?id=${movieMatch[1]}&type=movie${u.search ? '&' + u.search.slice(1) : ''}`;
                }
            }
            return rawUrl;
        } catch (_) {
            return rawUrl;
        }
    }

    parseWatchParams(targetUrl) {
        try {
            const u = new URL(targetUrl);
            const id = u.searchParams.get('id') || (u.pathname.match(/\/(?:tv|movie)\/(\d+)/) || [])[1] || null;
            const type = u.searchParams.get('type') || (u.pathname.includes('/movie/') ? 'movie' : 'tv');
            const season = u.searchParams.get('season') || u.searchParams.get('s') || '1';
            const episode = u.searchParams.get('episode') || u.searchParams.get('e') || '1';
            return { id, type, season, episode };
        } catch (_) {
            return { id: null, type: 'tv', season: '1', episode: '1' };
        }
    }

    getStreamPriorityScore(s) {
        if (this.isHevcStream(s)) return 5;
        const u = (s.url || '').toLowerCase();
        const srv = (s.server || '').toLowerCase();
        const lang = (s.language || '').toLowerCase();
        const lbl = (s.label || '').toLowerCase();

        if (srv === 'orion' || (u.includes('rousav.tech') && u.includes('index.m3u8'))) return 100;
        if (srv === 'dracula') return 98;
        if (srv === 'luna' || u.includes('stream.vidbolt.xyz/v/')) return 92;
        if (srv === 'quantum') return 90;
        if (srv === 'vega' || (u.includes('proxy.vidbolt.xyz/m/') && s.type === 'MASTER_HLS')) {
            let bonus = 0;
            if (lang.includes('english') || lbl.includes('english')) bonus = 3;
            else if (lang.includes('hindi') || lbl.includes('hindi')) bonus = 2;
            return 84 + bonus;
        }
        if (s.isMaster || s.type === 'MASTER_HLS' || u.includes('index.m3u8') || u.includes('master.m3u8')) return 80;
        if (s.type === 'MP4_VIDEO' || u.includes('hakunaymatata.com') || u.includes('.mp4')) {
            let score = 62;
            const q = (s.quality || lbl).toLowerCase();
            if (q.includes('1080')) score += 8;
            else if (q.includes('720')) score += 6;
            else if (q.includes('480')) score += 3;
            else if (q.includes('360')) score += 1;
            if (lang.includes('english') || lbl.includes('english')) score += 5;
            else if (lang.includes('hindi') || lbl.includes('hindi')) score += 4;
            else if (lang.includes('japanese') || lbl.includes('japanese')) score += 2;
            return score;
        }
        return 10;
    }

    filterCleanStreams(streams) {
        if (!Array.isArray(streams)) return [];
        const seenUrls = new Set();
        const clean = [];

        for (const s of streams) {
            const u = (s.url || '').trim();
            if (!u || u.startsWith('blob:')) continue;
            if (this.isAdOrNoise(u)) continue;
            if (
                u.includes('.ts') ||
                u.includes('.m4s') ||
                u.includes('/tiles/0') ||
                u.includes('/000') ||
                u.includes('.png') ||
                u.includes('proxy.vidbolt.xyz/s/') ||
                u.includes('.vtt') ||
                u.includes('.srt') ||
                u.includes('subtitles_')
            ) {
                continue;
            }
            if (u.includes('rousav.tech') && (u.includes('/tiles.m3u8') || u.includes('/track_') || u.includes('/video_'))) {
                continue;
            }
            if (seenUrls.has(u)) continue;
            seenUrls.add(u);
            clean.push(s);
        }

        clean.sort((a, b) => this.getStreamPriorityScore(b) - this.getStreamPriorityScore(a));
        return clean;
    }

    /**
     * Groups multi-language Direct MP4 streams (Callisto) into a clean Language -> Quality matrix.
     * Solves management of 20-35 separate MP4 URLs across languages, qualities, and codecs.
     */
    buildMp4LanguageMatrix(streams) {
        const mp4s = streams.filter(s => s.kind === 'mp4' || s.type === 'MP4_VIDEO' || (s.url && s.url.includes('hakunaymatata.com')));
        const langMap = new Map();

        const qRank = (q = '') => {
            const s = q.toLowerCase();
            if (s.includes('4k') || s.includes('2160')) return 2160;
            if (s.includes('1080')) return 1080;
            if (s.includes('720')) return 720;
            if (s.includes('480')) return 480;
            if (s.includes('360')) return 360;
            return 0;
        };

        for (const item of mp4s) {
            const lang = (item.language || 'Unknown').trim();
            if (!langMap.has(lang)) langMap.set(lang, []);
            langMap.get(lang).push({
                quality: item.quality || 'HD',
                hevc: this.isHevcStream(item),
                codec: this.isHevcStream(item) ? 'HEVC (H.265)' : 'H.264 (Safe)',
                url: item.url,
                referer: item.referer || 'https://vidbolt.st/',
                server: item.server || 'callisto',
                label: item.label || `${item.quality} ${lang}`
            });
        }

        const langOrder = ['english', 'hindi', 'tamil', 'telugu', 'kannada', 'malayalam', 'japanese', 'spanish', 'arabic', 'french', 'portuguese'];
        const languages = Array.from(langMap.entries()).map(([language, tracks]) => {
            // Sort tracks: H.264 first, then highest resolution
            tracks.sort((a, b) => {
                if (a.hevc !== b.hevc) return a.hevc ? 1 : -1;
                return qRank(b.quality) - qRank(a.quality);
            });
            return {
                language,
                hasH264: tracks.some(t => !t.hevc),
                hasHevc: tracks.some(t => t.hevc),
                recommendedTrack: tracks[0] || null,
                tracks
            };
        });

        languages.sort((a, b) => {
            const ia = langOrder.findIndex(x => a.language.toLowerCase().includes(x));
            const ib = langOrder.findIndex(x => b.language.toLowerCase().includes(x));
            if (ia !== -1 && ib !== -1) return ia - ib;
            if (ia !== -1) return -1;
            if (ib !== -1) return 1;
            if (a.hasH264 !== b.hasH264) return a.hasH264 ? -1 : 1;
            return a.language.localeCompare(b.language);
        });

        return {
            totalLanguages: languages.length,
            totalTracks: mp4s.length,
            languages
        };
    }

    ingestVidboltStreamPayload(payload, mediaStreams, defaultReferer = 'https://vidbolt.st/', brandLabel = 'GhostFlix') {
        if (!payload || !payload.stream || !Array.isArray(payload.stream.sources)) return 0;

        const serverName = (payload.stream.server || 'vidbolt').toLowerCase();
        const serverCap = serverName.charAt(0).toUpperCase() + serverName.slice(1);
        const subtitles = Array.isArray(payload.stream.subtitles) ? payload.stream.subtitles : [];
        let added = 0;

        for (const src of payload.stream.sources) {
            const srcUrl = (src.url || '').trim();
            if (!srcUrl || srcUrl.startsWith('blob:')) continue;

            const isHevc = this.isHevcStream(srcUrl, src.hevc === true);
            const kind = (src.kind || '').toLowerCase();
            const isHls = kind === 'hls' || srcUrl.includes('.m3u8') || srcUrl.includes('/m/') || srcUrl.includes('/v/');
            const quality = src.quality || (isHls ? 'Auto' : 'HD');
            const language = src.language || (serverName === 'orion' ? 'Multi-Audio' : 'Default');

            let label = '';
            if (isHls) {
                label = `⭐ ${brandLabel} [${serverCap}] ${quality} · ${language} (HLS)`;
            } else if (isHevc) {
                label = `⚠️ ${brandLabel} [${serverCap}] ${quality} · ${language} (MP4 HEVC H.265)`;
            } else {
                label = `🎥 ${brandLabel} [${serverCap}] ${quality} · ${language} (MP4 H.264)`;
            }

            if (!mediaStreams.find(m => m.url === srcUrl)) {
                mediaStreams.push({
                    type: isHls ? 'MASTER_HLS' : 'MP4_VIDEO',
                    server: serverName,
                    kind: kind || (isHls ? 'hls' : 'mp4'),
                    quality,
                    language,
                    hevc: isHevc,
                    label,
                    isBlob: false,
                    isMaster: isHls,
                    isAudio: false,
                    isVideo: true,
                    url: srcUrl,
                    referer: (src.headers && (src.headers.Referer || src.headers.referer)) || defaultReferer,
                    headers: {
                        Referer: defaultReferer,
                        Origin: 'https://vidbolt.st',
                        ...(src.headers || {})
                    },
                    subtitles
                });
                added++;
            }
        }
        return added;
    }

    async queryVidboltServer(watchParams, serverOnly, refererUrl) {
        if (!watchParams || !watchParams.id) return null;
        const qs = new URLSearchParams({
            type: watchParams.type || 'tv',
            id: String(watchParams.id),
            hevc: '0'
        });
        if (watchParams.type === 'tv') {
            qs.set('season', String(watchParams.season || '1'));
            qs.set('episode', String(watchParams.episode || '1'));
        }
        if (serverOnly && serverOnly !== 'auto') {
            qs.set('only', serverOnly.toLowerCase());
        }

        const apiUrl = `https://vidbolt.st/api/resolve?${qs.toString()}`;
        try {
            const resp = await fetch(apiUrl, {
                headers: {
                    'User-Agent': browserController.userAgent,
                    'Accept': 'application/json',
                    'Referer': refererUrl || 'https://vidbolt.st/',
                    'Origin': 'https://vidbolt.st'
                }
            });
            if (resp.status === 429) {
                logger.warn(`VidBolt rate limit (429) hit while checking '${serverOnly}'.`);
                return { rateLimited: true };
            }
            if (!resp.ok) return null;
            return await resp.json();
        } catch (err) {
            logger.error(`VidBolt direct resolve error (${serverOnly}): ${err.message}`);
            return null;
        }
    }

    async executeFetch(options = {}) {
        const {
            url: rawUrl,
            headed = true,
            timeout = 35000,
            autoInteractMedia = true,
            preferredServer = 'auto',
            probeFallbackServers = true
        } = options;

        const url = this.normalizeGhostFlixUrl(rawUrl);
        const watchParams = this.parseWatchParams(url);
        const startTime = Date.now();
        const interceptedRequests = [];
        const mediaStreams = [];
        const resolvedServers = new Set();
        const capturedSubtitles = [];

        logger.info(`Initiating GhostFlix fetch for: ${url} (TMDB ${watchParams.type}:${watchParams.id}, Preferred: ${preferredServer})`);

        try {
            const { page, context } = await browserController.ensureReady(headed);

            browserController.setStatus('NAVIGATING');
            browserController.currentUrl = url;

            page.removeAllListeners('response');
            page.removeAllListeners('request');
            try { await page.unroute('**/*'); } catch (_) {}

            await page.route('**/*', async (route) => {
                const req = route.request();
                const reqUrl = req.url();
                if (this.isAdOrNoise(reqUrl)) {
                    return route.abort().catch(() => {});
                }
                const isBlob = reqUrl.startsWith('blob:');
                const isMedia = !isBlob && (
                    reqUrl.includes('.m3u8') ||
                    reqUrl.includes('rousav.tech/media/') ||
                    reqUrl.includes('stream.vidbolt.xyz/v/') ||
                    reqUrl.includes('proxy.vidbolt.xyz/m/') ||
                    reqUrl.includes('hakunaymatata.com') ||
                    (reqUrl.includes('.mp4') && !reqUrl.includes('proxy.vidbolt.xyz/s/'))
                );
                const isXhr = req.resourceType() === 'xhr' || req.resourceType() === 'fetch' || reqUrl.includes('/api/');
                const category = isBlob ? 'blob' : (isMedia ? 'media' : (isXhr ? 'xhr' : req.resourceType() || 'other'));

                const reqEntry = {
                    id: Date.now() + '-' + Math.random().toString(36).substr(2, 4),
                    timestamp: new Date().toISOString(),
                    method: req.method(),
                    url: reqUrl,
                    isBlob,
                    resourceType: req.resourceType(),
                    category,
                    status: null,
                    contentType: null,
                    count: 1
                };
                interceptedRequests.push(reqEntry);
                this.emit('network_request', reqEntry);

                await route.continue().catch(() => {});
            });

            page.on('response', async (res) => {
                const resUrl = res.url();
                if (this.isAdOrNoise(resUrl)) return;
                const status = res.status();
                const matchedReq = interceptedRequests.find(r => r.url === resUrl);
                if (matchedReq) {
                    matchedReq.status = status;
                    matchedReq.contentType = res.headers()['content-type'] || '';
                }

                if (resUrl.includes('vidbolt.st/api/resolve') && status === 200) {
                    try {
                        const json = await res.json();
                        if (json?.stream?.server) {
                            resolvedServers.add(json.stream.server.toLowerCase());
                        }
                        const count = this.ingestVidboltStreamPayload(json, mediaStreams, 'https://vidbolt.st/');
                        if (count > 0) {
                            logger.success(`GhostFlix: Captured ${count} source(s) from VidBolt [${json?.stream?.server || 'unknown'}]`);
                        }
                        if (Array.isArray(json?.stream?.subtitles)) {
                            for (const sub of json.stream.subtitles) {
                                if (sub.url && !capturedSubtitles.find(s => s.url === sub.url)) {
                                    capturedSubtitles.push(sub);
                                }
                            }
                        }
                    } catch (_) {}
                }
            });

            const mainResponse = await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
            if (autoInteractMedia) {
                await page.waitForTimeout(2000);
                try {
                    for (const frame of page.frames()) {
                        if (frame.url().includes('vidbolt') || frame.url().includes('vidcore')) {
                            await frame.evaluate(() => {
                                const playBtn = Array.from(document.querySelectorAll('button')).find(b =>
                                    (b.getAttribute('aria-label') || '').toLowerCase() === 'play'
                                );
                                if (playBtn) playBtn.click();
                            }).catch(() => {});
                        }
                    }
                } catch (_) {}
            }
            await page.waitForTimeout(3500);

            const embedReferer = watchParams.type === 'tv'
                ? `https://vidbolt.st/tv/${watchParams.id}/${watchParams.season}/${watchParams.episode}?theme=E50914&autoPlay=true`
                : `https://vidbolt.st/movie/${watchParams.id}?theme=E50914&autoPlay=true`;

            const cleanBefore = this.filterCleanStreams(mediaStreams);
            const hasHls = cleanBefore.some(s => s.type === 'MASTER_HLS');
            const hasSafeNonHevc = cleanBefore.some(s => !this.isHevcStream(s));

            if (preferredServer && preferredServer !== 'auto' && !resolvedServers.has(preferredServer.toLowerCase())) {
                logger.info(`GhostFlix: Resolving requested server '${preferredServer}'...`);
                const data = await this.queryVidboltServer(watchParams, preferredServer, embedReferer);
                if (data && data.stream) {
                    resolvedServers.add(preferredServer.toLowerCase());
                    this.ingestVidboltStreamPayload(data, mediaStreams, 'https://vidbolt.st/');
                }
            } else if (probeFallbackServers && (!hasHls || !hasSafeNonHevc) && watchParams.id) {
                const candidates = ['dracula', 'orion', 'vega'].filter(s => !resolvedServers.has(s));
                for (const srv of candidates) {
                    await new Promise(r => setTimeout(r, 650));
                    logger.info(`GhostFlix: Probing fallback engine '${srv}' for H.264 Multi-Audio HLS...`);
                    const data = await this.queryVidboltServer(watchParams, srv, embedReferer);
                    if (data?.rateLimited) break;
                    if (data && data.stream && Array.isArray(data.stream.sources) && data.stream.sources.length > 0) {
                        resolvedServers.add(srv);
                        const added = this.ingestVidboltStreamPayload(data, mediaStreams, 'https://vidbolt.st/');
                        logger.success(`GhostFlix: Fallback '${srv}' unlocked ${added} H.264 HLS stream(s)!`);
                        if (srv === 'dracula' || srv === 'orion') break;
                    }
                }
            }

            // Mute/pause background crawler video cleanly
            try {
                for (const frame of page.frames()) {
                    await frame.evaluate(() => {
                        document.querySelectorAll('video, audio').forEach(v => {
                            try { v.pause(); v.muted = true; v.volume = 0; } catch (_) {}
                        });
                    }).catch(() => {});
                }
            } catch (_) {}

            try { await page.unroute('**/*'); } catch (_) {}

            const filteredStreams = this.filterCleanStreams(mediaStreams);
            const primaryStream = filteredStreams[0] || null;
            const mp4Matrix = this.buildMp4LanguageMatrix(filteredStreams);
            const cookies = await sessionManager.getCookies(context);
            await sessionManager.saveSession(context);
            browserController.setStatus('IDLE');

            const durationMs = Date.now() - startTime;
            const title = await page.title().catch(() => 'GhostFlix');

            logger.success(`GhostFlix fetch complete: ${filteredStreams.length} streams (${mp4Matrix.totalLanguages} MP4 languages) in ${durationMs}ms`);

            const availableQualities = Array.from(new Set(
                filteredStreams.map(s => s.quality).filter(q => q && q !== 'Auto' && q !== 'HD')
            ));
            const availableLanguages = Array.from(new Set([
                ...(mp4Matrix?.languages || []).map(l => l.language),
                ...filteredStreams.map(s => s.language).filter(l => l && l !== 'Default' && l !== 'Unknown' && l !== 'Multi-Audio')
            ]));

            return {
                success: true,
                provider: 'ghostflix',
                url,
                title,
                status: mainResponse ? mainResponse.status() : 200,
                durationMs,
                primaryStream,
                mediaStreams: filteredStreams,
                mp4Matrix,
                availableQualities,
                availableLanguages,
                resolvedServers: Array.from(resolvedServers),
                subtitles: capturedSubtitles,
                interceptedCount: interceptedRequests.length,
                interceptedRequests: interceptedRequests.slice(-100),
                cookiesCount: cookies.length
            };
        } catch (err) {
            browserController.setStatus('ERROR');
            logger.error(`GhostFlix fetch failed: ${err.message}`);
            const filteredStreams = this.filterCleanStreams(mediaStreams);
            return {
                success: false,
                provider: 'ghostflix',
                url,
                error: err.message,
                durationMs: Date.now() - startTime,
                primaryStream: filteredStreams[0] || null,
                mediaStreams: filteredStreams,
                mp4Matrix: this.buildMp4LanguageMatrix(filteredStreams),
                interceptedRequests: interceptedRequests.slice(-50)
            };
        }
    }
}

module.exports = new GhostFlixEngine();
