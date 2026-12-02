/**
 * 7Reels Dedicated Hybrid Engine Module for Unified Multi-Source Laboratory
 * Isolated from GhostFlix, Toonix, RedFlix, ScreenScape, AnimeWorld, and AnimeSalt.
 *
 * Supports:
 *  - All 7reels.cc watch URLs (/tv/:id/watch?s=1&e=1, /movie/:id/watch, etc.)
 *  - Live health & latency via 7reels.cc /api/server-status
 *  - Declarative multi-server routing across VidBolt, AdRock (VidRock), VidEasy (4K),
 *    VidFast (4K), VidLink, Vidzee, VidReal (VidSrc), VidNest, VidCore, VidUp, Strigil
 *  - Hybrid fast VidBolt resolver (hevc=0 H.264 guard + Orion/Dracula HLS + Callisto MP4 Matrix)
 */
const { EventEmitter } = require('events');
const browserController = require('../browser/controller');
const sessionManager = require('../session/manager');
const logger = require('../utils/logger');
const ghostflixEngine = require('./ghostflixEngine');

const EMBED_KEY = 'key_c90081fa77254eb5';

const SEVEN_REELS_SERVERS = {
    vidbolt: {
        label: 'VidBolt',
        quality: '1080p',
        referer: 'https://7reels.cc/',
        embedUrl: (p) => p.type === 'tv'
            ? `https://vidbolt.xyz/embed/tv/${p.id}/${p.season}/${p.episode}?autoPlay=true&color=16A085`
            : `https://vidbolt.xyz/embed/movie/${p.id}?autoPlay=true&color=16A085`
    },
    adrock: {
        label: 'AdRock (VidRock)',
        quality: '1080p',
        referer: 'https://7reels.cc/',
        embedUrl: (p) => p.type === 'tv'
            ? `https://vidrock.net/tv/${p.id}/${p.season}/${p.episode}`
            : `https://vidrock.net/movie/${p.id}`
    },
    videasy: {
        label: 'VidEasy',
        quality: '4K',
        referer: 'https://7reels.cc/',
        embedUrl: (p) => p.type === 'tv'
            ? `https://vidy.st/tv/${p.id}/${p.season}/${p.episode}?autoplay=true&nextEpisode=true&overlay=true&color=16A085`
            : `https://vidy.st/movie/${p.id}?autoplay=true&overlay=true&color=16A085`
    },
    vidfastvc: {
        label: 'VidFast',
        quality: '4K',
        referer: 'https://7reels.cc/',
        embedUrl: (p) => p.type === 'tv'
            ? `https://vidfast.vc/tv/${p.id}/${p.season}/${p.episode}?autoPlay=true&theme=16A085&nextButton=true&autoNext=true&sub=en`
            : `https://vidfast.vc/movie/${p.id}?autoPlay=true&theme=16A085&sub=en`
    },
    vidlink: {
        label: 'VidLink',
        quality: '1080p',
        referer: 'https://7reels.cc/',
        embedUrl: (p) => p.type === 'tv'
            ? `https://vidlink.pro/tv/${p.id}/${p.season}/${p.episode}`
            : `https://vidlink.pro/movie/${p.id}`
    },
    vidzee: {
        label: 'Vidzee',
        quality: '1080p',
        referer: 'https://7reels.cc/',
        embedUrl: (p) => p.type === 'tv'
            ? `https://player.vidzee.wtf/embed/tv/${p.id}/${p.season}/${p.episode}`
            : `https://player.vidzee.wtf/embed/movie/${p.id}`
    },
    vidreal: {
        label: 'VidReal (VidSrc)',
        quality: '1080p',
        referer: 'https://7reels.cc/',
        embedUrl: (p) => p.type === 'tv'
            ? `https://vidreal.cc/embed/tv/${p.id}/${p.season}/${p.episode}`
            : `https://vidsrc.mov/embed/movie/${p.id}`
    },
    vidnest: {
        label: 'VidNest',
        quality: '1080p',
        referer: 'https://7reels.cc/',
        embedUrl: (p) => p.type === 'tv'
            ? `https://vidnest.fun/tv/${p.id}/${p.season}/${p.episode}`
            : `https://vidnest.fun/movie/${p.id}`
    },
    vidcore: {
        label: 'VidCore',
        quality: '1080p',
        referer: 'https://7reels.cc/',
        embedUrl: (p) => p.type === 'tv'
            ? `https://vidcore.net/tv/${p.id}/${p.season}/${p.episode}?autoPlay=true&sub=en`
            : `https://vidcore.net/movie/${p.id}?autoPlay=true&sub=en`
    },
    vidup: {
        label: 'VidUp',
        quality: '1080p',
        referer: 'https://7reels.cc/',
        embedUrl: (p) => p.type === 'tv'
            ? `https://vidup.to/tv/${p.id}/${p.season}/${p.episode}?autoPlay=true&theme=16A085&sub=en`
            : `https://vidup.to/movie/${p.id}?autoPlay=true&theme=16A085&sub=en`
    },
    strigil: {
        label: 'Strigil',
        quality: '1080p',
        referer: 'https://7reels.cc/',
        embedUrl: (p) => p.type === 'tv'
            ? `https://strigil.cc/embed/tv/${p.id}/${p.season}/${p.episode}?embedKey=${EMBED_KEY}&autoPlay=true&theme=16A085&sub=en`
            : `https://strigil.cc/embed/movie/${p.id}?embedKey=${EMBED_KEY}&autoPlay=true&theme=16A085&sub=en`
    }
};

class SevenReelsEngine extends EventEmitter {
    constructor() {
        super();
        this.servers = SEVEN_REELS_SERVERS;
    }

    parseWatchParams(rawUrl) {
        try {
            const u = new URL(rawUrl.trim());
            const tvMatch = u.pathname.match(/\/tv\/(\d+)(?:\/(\d+))?(?:\/(\d+))?/);
            const movieMatch = u.pathname.match(/\/movie\/(\d+)/);
            const idParam = u.searchParams.get('id');
            const typeParam = u.searchParams.get('type');

            const type = movieMatch ? 'movie' : (tvMatch ? 'tv' : (typeParam === 'movie' ? 'movie' : 'tv'));
            const id = (movieMatch && movieMatch[1]) || (tvMatch && tvMatch[1]) || idParam || null;
            const season = u.searchParams.get('s') || u.searchParams.get('season') || (tvMatch && tvMatch[2]) || '1';
            const episode = u.searchParams.get('e') || u.searchParams.get('episode') || (tvMatch && tvMatch[3]) || '1';
            const server = (u.searchParams.get('server') || '').toLowerCase() || null;

            return {
                id,
                type,
                season: String(season),
                episode: String(episode),
                server,
                normalizedWatchUrl: id
                    ? (type === 'tv'
                        ? `https://7reels.cc/tv/${id}/watch?s=${season}&e=${episode}`
                        : `https://7reels.cc/movie/${id}/watch`)
                    : rawUrl
            };
        } catch (_) {
            return { id: null, type: 'tv', season: '1', episode: '1', server: null, normalizedWatchUrl: rawUrl };
        }
    }

    async fetchServerStatus(force = false) {
        try {
            const url = `https://7reels.cc/api/server-status${force ? '?force=1' : ''}`;
            const resp = await fetch(url, {
                headers: {
                    'User-Agent': browserController.userAgent,
                    'Referer': 'https://7reels.cc/'
                },
                signal: AbortSignal.timeout(7000)
            });
            if (!resp.ok) return { ok: false, status: resp.status, servers: {} };
            const json = await resp.json();
            return { ok: true, ...json };
        } catch (err) {
            return { ok: false, error: err.message, servers: {} };
        }
    }

    async fetchTmdbInfo(watchParams) {
        if (!watchParams?.id) return null;
        try {
            const url = `https://7reels.cc/api/tmdb/${watchParams.type}/${watchParams.id}?language=en-US`;
            const resp = await fetch(url, {
                headers: {
                    'User-Agent': browserController.userAgent,
                    'Referer': 'https://7reels.cc/'
                },
                signal: AbortSignal.timeout(5000)
            });
            if (!resp.ok) return null;
            const data = await resp.json();
            return {
                id: watchParams.id,
                type: watchParams.type,
                title: data.title || data.name || data.original_name || data.original_title || null,
                spokenLanguages: Array.isArray(data.spoken_languages) ? data.spoken_languages.map(l => l.english_name || l.name).filter(Boolean) : [],
                episodesCount: data.number_of_episodes || null,
                seasonsCount: data.number_of_seasons || null
            };
        } catch (_) {
            return null;
        }
    }

    resolveEmbedReferer(url, fallback = 'https://7reels.cc/') {
        const lower = (url || '').toLowerCase();
        if (lower.includes('vidbolt.') || lower.includes('rousav.') || lower.includes('hakunaymatata.')) return 'https://vidbolt.st/';
        if (lower.includes('goldenkite.top') || lower.includes('darkisland.top') || lower.includes('limesail.top') || lower.includes('vidy.st')) return 'https://vidy.st/';
        if (lower.includes('vidfast.vc') || lower.includes('vidup.to')) return 'https://vidfast.vc/';
        if (lower.includes('vidrock.net') || lower.includes('hscow.com') || lower.includes('vercetti.org') || lower.includes('fcxmb.com')) return 'https://vidrock.net/';
        if (lower.includes('vidlink.pro') || lower.includes('flooderrr.store')) return 'https://vidlink.pro/';
        if (lower.includes('vidnest.fun') || lower.includes('animanga.fun')) return 'https://vidnest.fun/';
        if (lower.includes('vidzee.wtf')) return 'https://player.vidzee.wtf/';
        if (lower.includes('vidreal.cc') || lower.includes('vidsrc.mov')) return 'https://vidreal.cc/';
        return fallback;
    }

    classifyNetworkMedia(resUrl, contentType = '', serverKey = '7reels') {
        const u = (resUrl || '').toLowerCase();
        const ct = (contentType || '').toLowerCase();
        if (!u || u.startsWith('blob:') || ghostflixEngine.isAdOrNoise(u)) return null;
        if (
            u.includes('.ts') || u.includes('.m4s') || u.includes('/tiles') || u.includes('.png') ||
            u.includes('proxy.vidbolt.xyz/s/') || u.includes('vercetti.org/seg/') || u.includes('.vtt') || u.includes('.srt') ||
            u.includes('init-s') || (u.includes('rousav.tech') && (u.includes('/track_') || u.includes('/video_')))
        ) {
            return null;
        }

        const isHls = ct.includes('mpegurl') || u.includes('.m3u8') || u.includes('master.txt') || u.includes('/m/') || u.includes('/v/');
        const isMp4 = (ct.includes('video/mp4') || u.includes('.mp4') || u.includes('hakunaymatata.com') || u.includes('flooderrr.store')) && !u.includes('.woff');
        const isMkv = ct.includes('matroska') || u.includes('.mkv');
        if (!isHls && !isMp4 && !isMkv) return null;

        const isHevc = ghostflixEngine.isHevcStream(u);
        const srvMeta = SEVEN_REELS_SERVERS[serverKey];
        const srvName = srvMeta ? srvMeta.label : serverKey;

        // Infer exact resolution from CDN path patterns (e.g. /1080/, /720/, /480/, /360/)
        let qual = 'Auto';
        if (/2160|4k/i.test(u)) qual = '4K';
        else if (/1080|\/1080\//i.test(u)) qual = '1080p';
        else if (/720|\/720\//i.test(u)) qual = '720p';
        else if (/480|\/480\//i.test(u)) qual = '480p';
        else if (/360|\/360\//i.test(u)) qual = '360p';
        else if (!isHls) qual = 'HD';

        // Infer language hint if encoded in URL (e.g. /Hindi_720/, /Tel_720/, /Tamil_720/, _hin, track_english)
        let lang = 'Default';
        if (/hindi|_hin|\/hin\//i.test(u)) lang = 'Hindi';
        else if (/telugu|\/tel_/i.test(u)) lang = 'Telugu';
        else if (/tamil|\/tam/i.test(u)) lang = 'Tamil';
        else if (/kannada|\/kan/i.test(u)) lang = 'Kannada';
        else if (/malayalam|\/mal/i.test(u)) lang = 'Malayalam';
        else if (/bengali|\/ben/i.test(u)) lang = 'Bengali';
        else if (/english|\/eng|track_english/i.test(u)) lang = 'English';
        else if (/japanese|\/jap|\/jpn/i.test(u)) lang = 'Japanese';

        return {
            type: isHls ? 'MASTER_HLS' : (isMkv ? 'MKV_VIDEO' : 'MP4_VIDEO'),
            server: serverKey,
            kind: isHls ? 'hls' : (isMkv ? 'mkv' : 'mp4'),
            quality: qual,
            language: lang,
            hevc: isHevc,
            label: isHls
                ? `⭐ 7Reels [${srvName}] ${qual}${lang !== 'Default' ? ' · ' + lang : ''} (HLS)`
                : isHevc
                    ? `⚠️ 7Reels [${srvName}] ${qual}${lang !== 'Default' ? ' · ' + lang : ''} MP4 HEVC (H.265)`
                    : `🎥 7Reels [${srvName}] ${qual}${lang !== 'Default' ? ' · ' + lang : ''} Direct ${isMkv ? 'MKV' : 'MP4'} (H.264)`,
            isBlob: false,
            isMaster: isHls,
            isAudio: false,
            isVideo: true,
            url: resUrl,
            referer: this.resolveEmbedReferer(resUrl)
        };
    }

    async probeVidboltDirect(watchParams, mediaStreams, capturedSubtitles) {
        const embedReferer = watchParams.type === 'tv'
            ? `https://vidbolt.st/tv/${watchParams.id}/${watchParams.season}/${watchParams.episode}?theme=E50914&autoPlay=true`
            : `https://vidbolt.st/movie/${watchParams.id}?theme=E50914&autoPlay=true`;

        const order = ['orion', 'dracula', 'callisto', 'luna', 'quantum', 'vega'];
        const resolvedServers = [];
        let hasHls = false;

        for (let i = 0; i < order.length; i++) {
            const srv = order[i];
            if (i > 0) await new Promise(r => setTimeout(r, 320));
            const data = await ghostflixEngine.queryVidboltServer(watchParams, srv, embedReferer);
            if (data?.rateLimited) {
                logger.warn('7Reels VidBolt hit HTTP 429 rate-limit; stopping burst safely.');
                break;
            }
            if (data?.stream?.sources?.length > 0) {
                resolvedServers.push(srv);
                const added = ghostflixEngine.ingestVidboltStreamPayload(data, mediaStreams, 'https://vidbolt.st/', '7Reels');
                if (added > 0) {
                    logger.success(`7Reels [VidBolt/${srv}]: Unlocked ${added} safe stream(s)!`);
                }
                if (Array.isArray(data.stream.subtitles)) {
                    for (const sub of data.stream.subtitles) {
                        if (sub.url && !capturedSubtitles.find(s => s.url === sub.url)) capturedSubtitles.push(sub);
                    }
                }
                if (data.stream.sources.some(s => s.kind === 'hls' || String(s.url).includes('.m3u8'))) {
                    hasHls = true;
                    // Also grab Callisto MP4 matrix once if Orion/Dracula won HLS
                    if (srv === 'orion' || srv === 'dracula') {
                        await new Promise(r => setTimeout(r, 300));
                        const cData = await ghostflixEngine.queryVidboltServer(watchParams, 'callisto', embedReferer);
                        if (cData?.stream?.sources?.length > 0) {
                            resolvedServers.push('callisto');
                            ghostflixEngine.ingestVidboltStreamPayload(cData, mediaStreams, 'https://vidbolt.st/', '7Reels');
                        }
                    }
                    break;
                }
            }
        }
        return { resolvedServers, hasHls };
    }

    async crawlEmbedInChromium(targetUrl, serverKey, headed, timeout, autoInteractMedia, mediaStreams, interceptedRequests, capturedSubtitles) {
        const { page, context } = await browserController.ensureReady(headed);
        browserController.setStatus('NAVIGATING');
        browserController.currentUrl = targetUrl;

        page.removeAllListeners('response');
        page.removeAllListeners('request');
        try { await page.unroute('**/*'); } catch (_) {}

        const onPopup = async (p) => { if (p !== page) try { await p.close(); } catch (_) {} };
        context.on('page', onPopup);

        const embedReferer = this.resolveEmbedReferer(targetUrl, 'https://7reels.cc/');
        await page.setExtraHTTPHeaders({ Referer: 'https://7reels.cc/' }).catch(() => {});

        await page.route('**/*', async (route) => {
            const req = route.request();
            const reqUrl = req.url();
            if (ghostflixEngine.isAdOrNoise(reqUrl) || reqUrl.includes('rapidadexchange') || reqUrl.includes('umommy.cyou')) {
                return route.abort().catch(() => {});
            }
            const isBlob = reqUrl.startsWith('blob:');
            const classified = this.classifyNetworkMedia(reqUrl, '', serverKey);
            const isXhr = req.resourceType() === 'xhr' || req.resourceType() === 'fetch' || reqUrl.includes('/api/');
            const reqEntry = {
                id: Date.now() + '-' + Math.random().toString(36).substr(2, 4),
                timestamp: new Date().toISOString(),
                method: req.method(),
                url: reqUrl,
                isBlob,
                resourceType: req.resourceType(),
                category: isBlob ? 'blob' : (classified ? 'media' : (isXhr ? 'xhr' : req.resourceType() || 'other')),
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
            if (ghostflixEngine.isAdOrNoise(resUrl)) return;
            const status = res.status();
            const ct = res.headers()['content-type'] || '';
            const matchedReq = interceptedRequests.find(r => r.url === resUrl);
            if (matchedReq) {
                matchedReq.status = status;
                matchedReq.contentType = ct;
            }

            if ((resUrl.includes('.vtt') || ct.includes('vtt')) && status === 200) {
                if (!capturedSubtitles.find(s => s.url === resUrl)) {
                    capturedSubtitles.push({ language: 'Subtitle', url: resUrl });
                }
                return;
            }

            if (resUrl.includes('vidbolt.st/api/resolve') && status === 200) {
                try {
                    const json = await res.json();
                    ghostflixEngine.ingestVidboltStreamPayload(json, mediaStreams, 'https://vidbolt.st/', '7Reels');
                } catch (_) {}
                return;
            }

            if (resUrl.includes('core.vidzee.wtf/streams/languages') && status === 200) {
                try {
                    const j = await res.json();
                    if (Array.isArray(j?.languages)) {
                        j.languages.forEach(l => l && !capturedSubtitles._langs?.includes(l) && (capturedSubtitles._langs = [...(capturedSubtitles._langs || []), l]));
                    }
                } catch (_) {}
                return;
            }

            if (resUrl.includes('core.vidzee.wtf/subs/') && status === 200) {
                try {
                    const arr = await res.json();
                    if (Array.isArray(arr)) {
                        arr.forEach(s => {
                            const subUrl = s.file || s.url;
                            if (subUrl && !capturedSubtitles.find(x => x.url === subUrl)) {
                                capturedSubtitles.push({ language: s.label || s.lang || 'Subtitle', url: subUrl });
                            }
                        });
                    }
                } catch (_) {}
                return;
            }

            if (resUrl.includes('vidlink.pro/api/b/') && status === 200) {
                try {
                    const j = await res.json();
                    const quals = j?.stream?.qualities || {};
                    for (const [q, qObj] of Object.entries(quals)) {
                        if (qObj?.url) {
                            const isHevc = ghostflixEngine.isHevcStream(qObj.url);
                            if (!mediaStreams.find(m => m.url === qObj.url)) {
                                mediaStreams.push({
                                    type: qObj.type === 'hls' ? 'MASTER_HLS' : 'MP4_VIDEO',
                                    server: 'vidlink',
                                    kind: qObj.type === 'hls' ? 'hls' : 'mp4',
                                    quality: `${q}p`,
                                    language: 'Default',
                                    hevc: isHevc,
                                    label: `${isHevc ? '⚠️' : '🎥'} 7Reels [VidLink] ${q}p (${isHevc ? 'HEVC' : 'H.264'})`,
                                    isBlob: false,
                                    isMaster: qObj.type === 'hls',
                                    isAudio: false,
                                    isVideo: true,
                                    url: qObj.url,
                                    referer: 'https://vidlink.pro/'
                                });
                            }
                        }
                    }
                } catch (_) {}
                return;
            }

            if (status >= 200 && status < 400) {
                const entry = this.classifyNetworkMedia(resUrl, ct, serverKey);
                if (entry && !mediaStreams.find(m => m.url === resUrl)) {
                    entry.referer = embedReferer;
                    mediaStreams.push(entry);
                    logger.success(`7Reels [${serverKey}]: Intercepted ${entry.kind.toUpperCase()} stream -> ${resUrl.slice(0, 90)}...`);
                }
            }
        });

        await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout }).catch(() => {});
        await page.waitForTimeout(4500);

        if (autoInteractMedia && mediaStreams.length === 0) {
            await page.mouse.click(640, 400).catch(() => {});
            await page.waitForTimeout(3500);
        }

        // Silence background video so host doesn't play sound
        try {
            for (const f of page.frames()) {
                await f.evaluate(() => {
                    document.querySelectorAll('video, audio').forEach(v => {
                        try { v.pause(); v.muted = true; v.volume = 0; } catch (_) {}
                    });
                }).catch(() => {});
            }
        } catch (_) {}

        context.off('page', onPopup);
        try { await page.unroute('**/*'); } catch (_) {}
        const cookies = await sessionManager.getCookies(context);
        await sessionManager.saveSession(context);
        browserController.setStatus('IDLE');

        return { cookiesCount: cookies.length };
    }

    async executeFetch(options = {}) {
        const {
            url: rawUrl,
            headed = false,
            timeout = 30000,
            autoInteractMedia = true,
            preferredServer = 'auto',
            probeFallbackServers = true
        } = options;

        const watchParams = this.parseWatchParams(rawUrl);
        const targetUrl = watchParams.normalizedWatchUrl;
        const startTime = Date.now();
        const interceptedRequests = [];
        const mediaStreams = [];
        const capturedSubtitles = [];
        let cookiesCount = 0;
        let resolvedServers = [];

        const reqServer = (preferredServer || watchParams.server || 'auto').toLowerCase();
        logger.info(`Initiating 7Reels fetch for: ${targetUrl} (TMDB ${watchParams.type}:${watchParams.id}, Server: ${reqServer})`);

        try {
            const [tmdbInfo, serverStatus] = await Promise.all([
                this.fetchTmdbInfo(watchParams),
                this.fetchServerStatus(false)
            ]);

            if (tmdbInfo?.title) {
                logger.info(`7Reels TMDB Resolved: "${tmdbInfo.title}" (${tmdbInfo.spokenLanguages.join(', ') || 'Multi'})`);
            }

            // Fast Path 1: auto or vidbolt -> query VidBolt direct resolver with H.264 HEVC guard FIRST (~1s!)
            if ((reqServer === 'auto' || reqServer === 'vidbolt') && watchParams.id) {
                const vb = await this.probeVidboltDirect(watchParams, mediaStreams, capturedSubtitles);
                resolvedServers = vb.resolvedServers.map(s => `vidbolt/${s}`);
            }

            // Embed Crawl Path: if explicit non-VidBolt server selected OR VidBolt yielded no safe streams
            const safeBeforeCrawl = ghostflixEngine.filterCleanStreams(mediaStreams).filter(s => !ghostflixEngine.isHevcStream(s));
            if ((reqServer !== 'auto' && reqServer !== 'vidbolt' && SEVEN_REELS_SERVERS[reqServer]) ||
                (reqServer === 'auto' && safeBeforeCrawl.length === 0 && probeFallbackServers)) {

                const fallbackQueue = (reqServer !== 'auto' && SEVEN_REELS_SERVERS[reqServer])
                    ? [reqServer]
                    : ['adrock', 'videasy', 'vidfastvc', 'vidlink'];

                for (const srvKey of fallbackQueue) {
                    const srvCfg = SEVEN_REELS_SERVERS[srvKey];
                    if (!srvCfg || !watchParams.id) continue;
                    const embedUrl = srvCfg.embedUrl(watchParams);
                    logger.info(`7Reels: Crawling [${srvCfg.label}] embed -> ${embedUrl}`);
                    const crawlRes = await this.crawlEmbedInChromium(
                        embedUrl,
                        srvKey,
                        headed,
                        timeout,
                        autoInteractMedia,
                        mediaStreams,
                        interceptedRequests,
                        capturedSubtitles
                    );
                    cookiesCount = crawlRes.cookiesCount;
                    resolvedServers.push(srvKey);
                    const safeNow = ghostflixEngine.filterCleanStreams(mediaStreams).filter(s => !ghostflixEngine.isHevcStream(s));
                    if (safeNow.length > 0 || reqServer !== 'auto') break;
                }
            } else if (mediaStreams.length === 0 && targetUrl.startsWith('http')) {
                // Direct watch-page crawl if no TMDB ID could be parsed
                const crawlRes = await this.crawlEmbedInChromium(
                    targetUrl,
                    '7reels',
                    headed,
                    timeout,
                    autoInteractMedia,
                    mediaStreams,
                    interceptedRequests,
                    capturedSubtitles
                );
                cookiesCount = crawlRes.cookiesCount;
                resolvedServers.push('7reels_watch');
            }

            const filteredStreams = ghostflixEngine.filterCleanStreams(mediaStreams);
            filteredStreams.sort((a, b) => {
                const scoreExtra = (s) => {
                    const u = (s.url || '').toLowerCase();
                    if (u.includes('vercetti.org')) return -40;
                    if (u.includes('hscow.com')) return (u.includes('/720/') || u.includes('/1080/')) ? 30 : 20;
                    if (u.includes('goldenkite.top') || u.includes('fcxmb.com') || u.includes('animanga.fun')) return 25;
                    return 0;
                };
                return (ghostflixEngine.getStreamPriorityScore(b) + scoreExtra(b)) -
                       (ghostflixEngine.getStreamPriorityScore(a) + scoreExtra(a));
            });
            const primaryStream = filteredStreams[0] || null;
            const mp4Matrix = ghostflixEngine.buildMp4LanguageMatrix(filteredStreams);
            const durationMs = Date.now() - startTime;

            const availableQualities = Array.from(new Set(
                filteredStreams.map(s => s.quality).filter(q => q && q !== 'Auto' && q !== 'HD')
            ));
            const availableLanguages = Array.from(new Set([
                ...(mp4Matrix?.languages || []).map(l => l.language),
                ...filteredStreams.map(s => s.language).filter(l => l && l !== 'Default' && l !== 'Unknown' && l !== 'Multi-Audio'),
                ...(capturedSubtitles._langs || [])
            ]));

            logger.success(`7Reels fetch complete: ${filteredStreams.length} stream(s) (${mp4Matrix.totalLanguages} MP4 langs, ${availableLanguages.length} total langs) via [${resolvedServers.join(', ') || 'none'}] in ${durationMs}ms`);

            return {
                success: filteredStreams.length > 0,
                provider: '7reels',
                url: targetUrl,
                title: tmdbInfo?.title ? `${tmdbInfo.title} · 7Reels` : '7Reels Stream',
                tmdbInfo,
                serverStatus: serverStatus?.servers || {},
                status: filteredStreams.length > 0 ? 200 : 404,
                durationMs,
                primaryStream,
                mediaStreams: filteredStreams,
                mp4Matrix,
                availableQualities,
                availableLanguages,
                resolvedServers,
                subtitles: capturedSubtitles,
                interceptedCount: interceptedRequests.length,
                interceptedRequests: interceptedRequests.slice(-100),
                cookiesCount,
                error: filteredStreams.length === 0 ? 'No playable streams found on selected 7Reels server(s). Try switching server (AdRock / VidEasy / VidFast / VidLink / VidBolt).' : undefined
            };
        } catch (err) {
            browserController.setStatus('ERROR');
            logger.error(`7Reels fetch error: ${err.message}`);
            const filteredStreams = ghostflixEngine.filterCleanStreams(mediaStreams);
            return {
                success: false,
                provider: '7reels',
                url: targetUrl,
                error: err.message,
                durationMs: Date.now() - startTime,
                primaryStream: filteredStreams[0] || null,
                mediaStreams: filteredStreams,
                mp4Matrix: ghostflixEngine.buildMp4LanguageMatrix(filteredStreams),
                interceptedRequests: interceptedRequests.slice(-50)
            };
        }
    }
}

module.exports = new SevenReelsEngine();
