/**
 * Multi-Source HLS Dashboard & Playback Laboratory Controller
 * Supports dual laboratory views:
 *   1. AnimeWorld Laboratory (watchanimeworld.one / play.zephyrix.org) - Active Experiment
 *   2. AnimeSalt Laboratory (animesalt.cx / ravok.buzz) - Preserved Baseline
 */

document.addEventListener('DOMContentLoaded', () => {
    // ═══════════════════════════════════════════════════════════════
    // 1. STANDALONE 7REELS LABORATORY INITIALIZATION
    // ═══════════════════════════════════════════════════════════════
    const labViewSevenReels = document.getElementById('labViewSevenReels');
    if (labViewSevenReels) labViewSevenReels.classList.remove('hidden');

    // ═══════════════════════════════════════════════════════════════
    // 2. MODULAR LAB SUITE FACTORY
    // ═══════════════════════════════════════════════════════════════
    function createLabSuite(config) {
        const p = config.prefix || '';
        const defaultReferer = config.defaultReferer || 'https://animesalt.cx/';
        const labName = config.name || 'HLS Lab';

        function el(id) {
            return document.getElementById(p + id);
        }

        // Application State
        const state = {
            traffic: [],
            currentFilter: 'all',
            mediaStreams: [],
            activeStreamUrl: null,
            activeReferer: defaultReferer,
            hls: null,
            audioContext: null,
            audioAnalyser: null,
            audioSourceNode: null,
            audioMeterAnimFrame: null,
            videoFragsCount: 0,
            audioFragsCount: 0,
            syncController: null,
            mp4Matrix: null,
            selectedMp4Lang: null,
            availableLanguages: [],
            availableQualities: [],
            subtitles: []
        };

        // DOM Elements
        const statusDot = el('statusDot');
        const statusText = el('statusText');
        const cookieCount = el('cookieCount');
        const clearSessionBtn = el('clearSessionBtn');
        const topResetDashboardBtn = el('topResetDashboardBtn');
        const challengeBanner = el('challengeBanner');
        const challengeMessage = el('challengeMessage');

        const fetchForm = el('fetchForm');
        const targetUrlInput = el('targetUrl');
        const headedCheck = el('headedCheck');
        const autoMediaCheck = el('autoMediaCheck');
        const fetchBtn = el('fetchBtn');
        const resetDashboardBtn = el('resetDashboardBtn');
        const activeUrlDisplay = el('activeUrlDisplay');

        const mediaSpotlightCard = el('mediaSpotlightCard');
        const mediaStreamCount = el('mediaStreamCount');
        const mediaList = el('mediaList');

        const labStreamUrlInput = el('labStreamUrl');
        const loadLabStreamBtn = el('loadLabStreamBtn');
        const analyzeManifestBtn = el('analyzeManifestBtn');
        const useProxyToggle = el('useProxyToggle');
        const labVideo = el('labVideo');
        const labAudio = el('labAudio');
        const playerOverlay = el('playerOverlay');
        const playerSpinner = el('playerSpinner');
        const overlayMsg = el('overlayMsg');

        const qualitySelect = el('qualitySelect');
        const audioSelect = el('audioSelect');
        const subtitleSelect = el('subtitleSelect');

        const protoQualityBadge = el('protoQualityBadge');
        const protoQualityList = el('protoQualityList');
        const protoQualityLinkRow = el('protoQualityLinkRow');
        const protoQualityLinkInput = el('protoQualityLinkInput');
        const copyQualityLinkBtn = el('copyQualityLinkBtn');

        const protoAudioBadge = el('protoAudioBadge');
        const protoAudioList = el('protoAudioList');
        const protoAudioLinkRow = el('protoAudioLinkRow');
        const protoAudioLinkInput = el('protoAudioLinkInput');
        const copyAudioLinkBtn = el('copyAudioLinkBtn');

        const protoSyncStatus = el('protoSyncStatus');
        const protoDriftMs = el('protoDriftMs');
        const protoTimeReadout = el('protoTimeReadout');

        const diagPlaylistDetected = el('diagPlaylistDetected');
        const diagPlaylistLoaded = el('diagPlaylistLoaded');
        const diagManifestParsed = el('diagManifestParsed');
        const diagVideoVariants = el('diagVideoVariants');
        const diagAudioTracks = el('diagAudioTracks');
        const diagVideoFrags = el('diagVideoFrags');
        const diagAudioFrags = el('diagAudioFrags');
        const diagVideoDecoding = el('diagVideoDecoding');
        const diagAudioOutput = el('diagAudioOutput');
        const diagOverallStatus = el('diagOverallStatus');
        const audioLevelDb = el('audioLevelDb');
        const meterFill = el('meterFill');

        const analyzerBox = el('analyzerBox');
        const archBadge = el('archBadge');
        const archDesc = el('archDesc');
        const variantsTableBody = el('variantsTableBody');
        const audioTableBody = el('audioTableBody');

        const http403Box = el('http403Box');
        const diag403Url = el('diag403Url');
        const diag403ReasonsList = el('diag403ReasonsList');

        const trafficTableBody = el('trafficTableBody');
        const countAll = el('countAll');
        const countMedia = el('countMedia');
        const countBlob = el('countBlob');
        const countXhr = el('countXhr');

        const consoleBox = el('consoleBox');
        const clearLogsBtn = el('clearLogsBtn');

        // Format duration helper
        function formatDuration(sec) {
            if (isNaN(sec) || sec === Infinity) return '00:00.000';
            const m = Math.floor(sec / 60);
            const s = Math.floor(sec % 60);
            const ms = Math.floor((sec % 1) * 1000);
            return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
        }

        // Diagnostics helper
        function setDiagState(element, stateType, text) {
            if (!element) return;
            element.className = 'diag-item ' + stateType;
            const val = element.querySelector('.diag-val');
            if (val) val.textContent = text;
        }

        function resetDiagnostics() {
            setDiagState(diagPlaylistDetected, '', 'No');
            setDiagState(diagPlaylistLoaded, '', 'No');
            setDiagState(diagManifestParsed, '', 'No');
            setDiagState(diagVideoVariants, '', '0');
            setDiagState(diagAudioTracks, '', '0');
            setDiagState(diagVideoFrags, '', '0 loaded');
            setDiagState(diagAudioFrags, '', '0 loaded');
            setDiagState(diagVideoDecoding, '', 'Waiting...');
            setDiagState(diagAudioOutput, '', 'Inactive');
            setDiagState(diagOverallStatus, '', 'IDLE');
            if (audioLevelDb) audioLevelDb.textContent = 'Mute / No Audio';
            if (meterFill) meterFill.style.width = '0%';
            state.videoFragsCount = 0;
            state.audioFragsCount = 0;
        }

        // Sync Engine Initialization
        function initSyncEngine() {
            if (window.DualTrackSyncController && labVideo && labAudio) {
                if (state.syncController) {
                    try { state.syncController.destroy(); } catch (_) {}
                }
                state.syncController = new window.DualTrackSyncController(labVideo, labAudio, {
                    debug: true,
                    driftThresholdSnap: 0.04, // >40ms snap immediately
                    checkIntervalMs: 50,      // 50ms precision detector
                    onSyncUpdate: ({ drift, status, vTime, aTime, rate }) => {
                        if (protoTimeReadout && labVideo.duration) {
                            protoTimeReadout.textContent = `${formatDuration(vTime)} / ${formatDuration(labVideo.duration)}`;
                        }
                        if (protoDriftMs) {
                            const ms = Math.round(drift * 1000);
                            protoDriftMs.textContent = `(${ms >= 0 ? '+' : ''}${ms} ms drift)`;
                        }
                        if (protoSyncStatus) {
                            let badgeClass = 'sync-status in-sync';
                            let text = `Locked & Synced (${formatDuration(vTime)})`;
                            if (status === 'SEEKING') {
                                badgeClass = 'sync-status seeking';
                                text = `Seeking to ${formatDuration(vTime)}...`;
                            } else if (status === 'SLOWING_AUDIO') {
                                badgeClass = 'sync-status drift';
                                text = `Catch-up (-5% speed)`;
                            } else if (status === 'SPEEDING_AUDIO') {
                                badgeClass = 'sync-status drift';
                                text = `Catch-up (+5% speed)`;
                            } else if (status === 'SNAPPED_IN_SYNC') {
                                badgeClass = 'sync-status in-sync';
                                text = `PTS Re-aligned (<40ms)`;
                            }
                            protoSyncStatus.className = badgeClass;
                            protoSyncStatus.textContent = text;
                        }
                    },
                    onBufferingChange: (isBuffering, cause) => {
                        if (isBuffering) {
                            setDiagState(diagOverallStatus, 'warn', `BUFFERING (${cause ? cause.toUpperCase() : 'PAIR'})`);
                            if (playerSpinner) playerSpinner.style.display = 'block';
                            if (playerOverlay) playerOverlay.classList.remove('hidden');
                            if (protoSyncStatus) {
                                protoSyncStatus.className = 'sync-status seeking';
                                protoSyncStatus.textContent = `Buffering (${cause})...`;
                            }
                        } else {
                            setDiagState(diagOverallStatus, 'pass', 'PLAYING');
                            if (playerSpinner) playerSpinner.style.display = 'none';
                            if (playerOverlay) playerOverlay.classList.add('hidden');
                        }
                    }
                });
            }
        }

        // User Gesture Audio & Speaker Unlocker
        function unlockAudio() {
            if (labVideo) {
                labVideo.muted = false;
                labVideo.volume = 1.0;
            }
            if (state.audioContext && state.audioContext.state === 'suspended') {
                state.audioContext.resume().then(() => {
                    console.log(`[Audio ${labName}] AudioContext resumed to 'running'. Output to physical speakers active.`);
                }).catch(err => {
                    console.warn(`[Audio ${labName}] AudioContext resume error:`, err);
                });
            }
        }

        // Web Audio API Real-time Audio Level Meter
        function initWebAudioMeter() {
            if (state.audioContext) {
                unlockAudio();
                return;
            }
            try {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                state.audioContext = new AudioCtx();
                state.audioAnalyser = state.audioContext.createAnalyser();
                state.audioAnalyser.fftSize = 256;

                state.audioSourceNode = state.audioContext.createMediaElementSource(labVideo);
                state.audioSourceNode.connect(state.audioAnalyser);
                state.audioAnalyser.connect(state.audioContext.destination);

                unlockAudio();
                monitorAudioSignal();
            } catch (e) {
                console.warn(`[WebAudio ${labName}] init skipped:`, e.message);
            }
        }

        function monitorAudioSignal() {
            if (!state.audioAnalyser) return;
            const dataArray = new Uint8Array(state.audioAnalyser.frequencyBinCount);

            function updateMeter() {
                state.audioAnalyser.getByteFrequencyData(dataArray);
                let sum = 0;
                for (let i = 0; i < dataArray.length; i++) {
                    sum += dataArray[i];
                }
                const average = sum / dataArray.length;
                const percentage = Math.min(100, Math.round((average / 128) * 100));

                if (meterFill) meterFill.style.width = percentage + '%';

                if (labVideo && !labVideo.paused && labVideo.currentTime > 0) {
                    if (percentage > 2) {
                        if (audioLevelDb) audioLevelDb.textContent = `Active Sound (${percentage}% volume)`;
                        setDiagState(diagAudioOutput, 'pass', `Active (${percentage}%)`);
                    } else {
                        if (audioLevelDb) audioLevelDb.textContent = 'Silent (0% - No Audio Detected)';
                        setDiagState(diagAudioOutput, 'warn', 'MUTE / SILENT');
                    }
                } else {
                    if (audioLevelDb) audioLevelDb.textContent = 'Paused / Idle';
                    if (meterFill) meterFill.style.width = '0%';
                }

                state.audioMeterAnimFrame = requestAnimationFrame(updateMeter);
            }

            updateMeter();
        }

        // Determine authentic upstream CDN referer
        function getLanguageFlag(langName) {
            const l = (langName || '').toLowerCase();
            if (l.includes('hindi') || l.includes('tamil') || l.includes('telugu') || l.includes('kannada') || l.includes('malayalam') || l.includes('bengali')) return '🇮🇳';
            if (l.includes('japanese') || l === 'jpn') return '🇯🇵';
            if (l.includes('english') || l === 'eng') return '🇬🇧';
            if (l.includes('spanish')) return '🇪🇸';
            if (l.includes('french')) return '🇫🇷';
            if (l.includes('arabic')) return '🇸🇦';
            if (l.includes('portuguese')) return '🇧🇷';
            if (l.includes('russian')) return '🇷🇺';
            if (l.includes('indonesian')) return '🇮🇩';
            if (l.includes('korean')) return '🇰🇷';
            if (l.includes('german')) return '🇩🇪';
            return '🔊';
        }

        function getTitleCatalog() {
            const langMap = new Map();
            const qRank = (q = '') => {
                const s = String(q).toLowerCase();
                if (s.includes('4k') || s.includes('2160')) return 2160;
                if (s.includes('1440')) return 1440;
                if (s.includes('1080')) return 1080;
                if (s.includes('720')) return 720;
                if (s.includes('480')) return 480;
                if (s.includes('360')) return 360;
                return parseInt(s, 10) || 0;
            };

            // 1. Collect from Callisto/Direct MP4 Matrix
            if (state.mp4Matrix && Array.isArray(state.mp4Matrix.languages)) {
                state.mp4Matrix.languages.forEach(langObj => {
                    const key = (langObj.language || '').trim();
                    if (!key) return;
                    langMap.set(key.toLowerCase(), {
                        language: key,
                        hasH264: Boolean(langObj.hasH264),
                        tracks: Array.isArray(langObj.tracks) ? langObj.tracks : [],
                        recommendedTrack: langObj.recommendedTrack || (langObj.tracks && langObj.tracks[0]) || null,
                        source: 'MP4 Matrix'
                    });
                });
            }

            // 2. Collect distinct per-language streams from captured mediaStreams (ScreenScape ALICE/MSBOX, RedFlix, etc.)
            (state.mediaStreams || []).forEach(s => {
                const rawLang = (s.language || '').trim();
                if (!rawLang || /^(default|unknown|multi-audio|multi audio|original)$/i.test(rawLang)) return;
                if (s.isAudio && !s.isVideo) return;
                const lk = rawLang.toLowerCase();
                const qFromLabel = (s.label || '').match(/\b(2160p|4K|1080p|720p|480p|360p|240p)\b/i)?.[1];
                const tr = {
                    quality: s.quality || s.resolution || qFromLabel || (s.isMaster ? 'Auto' : 'HD'),
                    hevc: Boolean(s.hevc),
                    codec: s.hevc ? 'HEVC (H.265)' : (s.type === 'MASTER_HLS' ? 'HLS' : 'H.264 (Safe)'),
                    url: s.url,
                    referer: s.referer || state.activeReferer,
                    server: s.server || 'stream',
                    label: s.label || `${s.quality || 'HD'} ${rawLang}`
                };
                if (!langMap.has(lk)) {
                    langMap.set(lk, {
                        language: rawLang,
                        hasH264: !tr.hevc,
                        tracks: [tr],
                        recommendedTrack: tr,
                        source: tr.codec
                    });
                } else {
                    const existing = langMap.get(lk);
                    if (!existing.tracks.find(t => t.url === tr.url)) {
                        existing.tracks.push(tr);
                        if (!tr.hevc) existing.hasH264 = true;
                    }
                }
            });

            // 3. Collect metadata-only languages (e.g. Vidzee /languages) when no direct stream URL mapped yet
            (state.availableLanguages || []).forEach(l => {
                const clean = String(l || '').trim();
                if (!clean || /^(default|unknown|multi-audio|original)$/i.test(clean)) return;
                const lk = clean.toLowerCase();
                if (!langMap.has(lk)) {
                    langMap.set(lk, {
                        language: clean,
                        hasH264: true,
                        tracks: [],
                        recommendedTrack: null,
                        source: 'Title Track (Server Info)'
                    });
                }
            });

            const langOptions = Array.from(langMap.values());
            const activeLangEntry = langOptions.find(l => state.selectedMp4Lang && l.language.toLowerCase() === state.selectedMp4Lang.toLowerCase()) ||
                langOptions.find(l => l.tracks.some(t => t.url === state.activeStreamUrl)) ||
                langOptions.find(l => l.tracks.length > 0 && l.hasH264) ||
                langOptions[0] || null;

            // Collect quality options for the active language + general captured streams
            const qualityList = [];
            const seenUrls = new Set();
            if (activeLangEntry && activeLangEntry.tracks.length > 0) {
                activeLangEntry.tracks.forEach(tr => {
                    if (!tr.url || seenUrls.has(tr.url)) return;
                    seenUrls.add(tr.url);
                    qualityList.push({ ...tr, language: activeLangEntry.language });
                });
            }
            (state.mediaStreams || []).forEach(s => {
                if (!s.url || s.url.startsWith('blob:') || seenUrls.has(s.url)) return;
                if (s.isAudio && !s.isVideo) return;
                // Keep matching-language streams or generic HLS/direct variants
                const sLang = (s.language || 'Default').trim().toLowerCase();
                const matchesActiveLang = !activeLangEntry || sLang === 'default' || sLang === 'multi-audio' || sLang === activeLangEntry.language.toLowerCase();
                if (!matchesActiveLang) return;
                seenUrls.add(s.url);
                const qFromLabel = (s.label || '').match(/\b(2160p|4K|1080p|720p|480p|360p|240p)\b/i)?.[1];
                qualityList.push({
                    quality: s.quality || s.resolution || qFromLabel || (s.isMaster ? 'Auto' : 'HD'),
                    hevc: Boolean(s.hevc),
                    codec: s.hevc ? 'HEVC (H.265)' : (s.type === 'MASTER_HLS' ? 'HLS' : 'H.264 MP4'),
                    url: s.url,
                    referer: s.referer || state.activeReferer,
                    server: s.server || 'stream',
                    language: s.language || 'Default'
                });
            });

            qualityList.sort((a, b) => {
                if (a.hevc !== b.hevc) return a.hevc ? 1 : -1;
                return qRank(b.quality) - qRank(a.quality);
            });

            return { langOptions, activeLangEntry, qualityOptions: qualityList };
        }

        function switchCatalogTrackSeamless(track, selectedLangName = null) {
            if (!track || !track.url) return;
            if (selectedLangName) state.selectedMp4Lang = selectedLangName;
            const resumeSec = (labVideo && labVideo.currentTime > 1) ? labVideo.currentTime : 0;
            state._pendingResumeTime = resumeSec;
            logConsole(`🌐 Switching Stream -> ${track.quality || 'HD'}${selectedLangName ? ' · ' + selectedLangName : ''} (${track.codec || ''})${resumeSec > 0 ? ' @ ' + Math.round(resumeSec) + 's' : ''}`);
            loadMediaStream(track.url, track.referer || state.activeReferer);
            if (resumeSec > 0 && labVideo) {
                const applySeek = () => {
                    try {
                        if (state._pendingResumeTime > 0 && labVideo.duration > state._pendingResumeTime) {
                            labVideo.currentTime = state._pendingResumeTime;
                        }
                    } catch (_) {}
                    state._pendingResumeTime = 0;
                    labVideo.removeEventListener('loadedmetadata', applySeek);
                };
                labVideo.addEventListener('loadedmetadata', applySeek);
            }
            if ((config.isGhostFlix || config.isSevenReels) && state.mp4Matrix) {
                renderMp4LanguageMatrix(state.mp4Matrix);
            }
        }

        function appendExtraLanguagesToBox(existingNamesLowerSet, currentActiveStreamUrl, hasActiveHlsAudio = false) {
            const { langOptions, activeLangEntry } = getTitleCatalog();
            let addedCount = 0;
            langOptions.forEach(langObj => {
                const lName = langObj.language;
                if (!lName || existingNamesLowerSet.has(lName.toLowerCase())) return;
                existingNamesLowerSet.add(lName.toLowerCase());
                addedCount++;

                const flag = getLanguageFlag(lName);
                const hasPlayable = Boolean(langObj.recommendedTrack && langObj.recommendedTrack.url);
                const isSelected = Boolean(
                    !hasActiveHlsAudio && hasPlayable && (
                        langObj.tracks.some(t => t.url === currentActiveStreamUrl) ||
                        (activeLangEntry && activeLangEntry.language.toLowerCase() === lName.toLowerCase() && isDirectVideo(currentActiveStreamUrl))
                    )
                );
                const codecNote = !hasPlayable
                    ? langObj.source
                    : `${langObj.tracks.length} ${langObj.tracks.length === 1 ? 'track' : 'tracks'} · ${langObj.hasH264 ? 'H.264 Safe' : 'HEVC H.265'}`;

                if (audioSelect) {
                    const opt = document.createElement('option');
                    opt.value = hasPlayable ? `catalog_lang:${lName}` : `meta_lang:${lName}`;
                    opt.textContent = `${flag} ${lName} (${codecNote})`;
                    if (isSelected) opt.selected = true;
                    audioSelect.appendChild(opt);
                }

                if (protoAudioList) {
                    const card = document.createElement('div');
                    card.className = `selector-item ${isSelected ? 'selected audio-selected' : ''}`;
                    if (!hasPlayable) card.style.opacity = '0.8';
                    card.innerHTML = `
                        <div class="item-left">
                            <span class="radio-circle"><span class="radio-dot"></span></span>
                            <span class="item-label">${flag} ${lName}</span>
                        </div>
                        <span class="item-meta">${codecNote}</span>
                        ${isSelected ? '<span class="active-check">✓ Active Voice</span>' : (hasPlayable ? '' : '<span class="text-xs text-muted">Info Only</span>')}
                    `;
                    if (hasPlayable) {
                        card.onclick = () => switchCatalogTrackSeamless(langObj.recommendedTrack, lName);
                    }
                    protoAudioList.appendChild(card);
                }
            });
            return { addedCount, totalLangs: existingNamesLowerSet.size };
        }

        function appendExtraQualitiesToBox(existingHeightsSet, currentActiveStreamUrl) {
            const { qualityOptions, activeLangEntry } = getTitleCatalog();
            let addedCount = 0;
            const currentIsDirect = isDirectVideo(currentActiveStreamUrl);

            qualityOptions.forEach(qOpt => {
                if (!qOpt.url) return;
                const qLabel = qOpt.quality || 'HD';
                const qNum = /4k|2160/i.test(qLabel) ? 2160 : (parseInt(qLabel, 10) || 0);
                // If already playing this exact HLS master URL (not direct MP4), skip redundant Auto/HLS duplicate and matching height levels
                if (!currentIsDirect && (qOpt.url === currentActiveStreamUrl || (qOpt.codec === 'HLS' && qNum > 0 && existingHeightsSet.has(qNum)))) return;

                addedCount++;
                const isSelected = currentActiveStreamUrl === qOpt.url;
                const qLangClean = qOpt.language && !/^(default|multi-audio|unknown)$/i.test(qOpt.language) ? qOpt.language : '';
                const langTag = qLangClean ? ` · ${qLangClean}` : (qOpt.codec === 'HLS' ? ' · Master HLS' : '');
                const badgeIcon = qOpt.hevc ? '⚠️' : (qOpt.codec === 'HLS' ? '📡' : '🎥');

                if (qualitySelect) {
                    const opt = document.createElement('option');
                    opt.value = `catalog_url:${qOpt.url}`;
                    opt.textContent = `${badgeIcon} ${qLabel}${langTag} (${qOpt.codec})`;
                    if (isSelected) opt.selected = true;
                    qualitySelect.appendChild(opt);
                }

                if (protoQualityList) {
                    const card = document.createElement('div');
                    card.className = `selector-item ${isSelected ? 'selected' : ''}`;
                    card.innerHTML = `
                        <div class="item-left">
                            <span class="radio-circle"><span class="radio-dot"></span></span>
                            <span class="item-label">${badgeIcon} ${qLabel}${langTag}</span>
                        </div>
                        <span class="item-meta">${qOpt.codec}</span>
                        ${isSelected ? '<span class="active-check">✓ Active</span>' : ''}
                    `;
                    card.onclick = () => switchCatalogTrackSeamless(qOpt, qOpt.language && qOpt.language !== 'Default' ? qOpt.language : state.selectedMp4Lang);
                    protoQualityList.appendChild(card);
                }
            });
            return addedCount;
        }

        function attachExternalSubtitles(hlsSubCount = 0) {
            if (!subtitleSelect) return;
            // Clear previously injected <track> elements on labVideo
            if (labVideo) {
                Array.from(labVideo.querySelectorAll('track[data-lab-ext="1"]')).forEach(t => t.remove());
            }
            const extSubs = Array.isArray(state.subtitles) ? state.subtitles : [];
            if (hlsSubCount === 0) {
                subtitleSelect.innerHTML = '<option value="-1">Disabled</option>';
            }
            extSubs.forEach((sub, idx) => {
                if (!sub || !sub.url) return;
                const label = sub.language || sub.lang || (`Sub ${idx + 1}`);
                const opt = document.createElement('option');
                opt.value = `ext:${idx}`;
                opt.textContent = `💬 ${label}`;
                subtitleSelect.appendChild(opt);

                if (labVideo) {
                    const trk = document.createElement('track');
                    trk.kind = 'subtitles';
                    trk.label = label;
                    trk.srclang = (sub.lang || label.slice(0, 2) || 'en').toLowerCase();
                    trk.src = `/api/proxy-hls?url=${encodeURIComponent(sub.url)}&referer=${encodeURIComponent(state.activeReferer || defaultReferer)}`;
                    trk.setAttribute('data-lab-ext', '1');
                    trk.setAttribute('data-ext-idx', String(idx));
                    labVideo.appendChild(trk);
                    if (trk.track) trk.track.mode = 'disabled';
                }
            });
            subtitleSelect.disabled = (hlsSubCount + extSubs.length) === 0;
        }

        function resolveStreamReferer(streamUrl, candidateReferer) {
            const urlStr = (streamUrl || '').toLowerCase();
            const cand = (candidateReferer || '').toLowerCase();
            if (urlStr.includes('rousav') || urlStr.includes('vidbolt') || urlStr.includes('hakunaymatata') || cand.includes('redflix') || cand.includes('vidbolt') || cand.includes('ghostflix') || defaultReferer.includes('vidbolt')) {
                return 'https://vidbolt.st/';
            }
            if (urlStr.includes('goldenkite') || urlStr.includes('darkisland') || urlStr.includes('limesail') || urlStr.includes('vidy.st')) {
                return 'https://vidy.st/';
            }
            if (urlStr.includes('vidrock') || urlStr.includes('hscow') || urlStr.includes('vercetti') || urlStr.includes('fcxmb')) {
                return 'https://vidrock.net/';
            }
            if (urlStr.includes('vidlink') || urlStr.includes('flooderrr')) {
                return 'https://vidlink.pro/';
            }
            if (urlStr.includes('vidnest') || urlStr.includes('animanga')) {
                return 'https://vidnest.fun/';
            }
            if (urlStr.includes('screenscape') || urlStr.includes('pureharvesthub') || cand.includes('screenscape') || defaultReferer.includes('screenscape')) {
                return 'https://web.screenscape.fun/';
            }
            if (urlStr.includes('zephyrix') || urlStr.includes('zn-grid') || cand.includes('animeworld') || defaultReferer.includes('zephyrix')) {
                return 'https://play.zephyrix.org/';
            }
            if (urlStr.includes('ravok') || urlStr.includes('as-cdn') || cand.includes('animesalt') || defaultReferer.includes('animesalt')) {
                return 'https://animesalt.cx/';
            }
            return candidateReferer || defaultReferer;
        }

        // Stream format detectors for Dual-Engine Hybrid Playback
        function isDirectVideo(url) {
            const lower = (url || '').toLowerCase();
            if (lower.includes('proxy.vidbolt.xyz/s/') || lower.includes('proxy.vidbolt.xyz/m/') || lower.includes('stream.vidbolt.xyz/v/') || lower.includes('.m3u8')) {
                return false;
            }
            const streamMeta = state.mediaStreams.find(m => m.url === url);
            if (streamMeta && (streamMeta.type === 'MP4_VIDEO' || streamMeta.type === 'MKV_VIDEO' || streamMeta.type === 'WEBM_VIDEO')) {
                return true;
            }
            if (lower.includes('workers.dev/hx') || lower.includes('/hx?') || lower.includes('archive.org') || lower.includes('hakunaymatata') || lower.includes('flooderrr')) {
                return true;
            }
            return lower.includes('.mp4') || lower.includes('.mkv') || lower.includes('.webm') || lower.includes('.m4v') || lower.includes('.mov') || lower.includes('.avi');
        }

        function isHlsStream(url) {
            const lower = (url || '').toLowerCase();
            if (lower.includes('toonix.bond/api/stream/') || lower.includes('workers.dev/ep/')) return true;
            return lower.includes('.m3u8') || lower.includes('master.txt') || lower.includes('/hls/') || lower.includes('/m3/') || lower.includes('/m/') || lower.includes('zn-grid') || lower.includes('vidbolt') || lower.includes('rousav');
        }

        // Unified Entry Point for Hybrid Player
        function loadMediaStream(streamUrl, referer = state.activeReferer) {
            if (!streamUrl) return;
            if (isDirectVideo(streamUrl)) {
                loadDirectVideoStream(streamUrl, referer);
            } else {
                loadHlsStream(streamUrl, referer);
            }
        }

        // Load & Play Direct Progressive Video (MP4 / MKV / WEBM)
        function loadDirectVideoStream(streamUrl, referer = state.activeReferer) {
            if (!streamUrl) return;

            // Destroy existing Hls instance if any
            if (state.hls) {
                state.hls.destroy();
                state.hls = null;
            }

            // Remove native src and reload
            labVideo.removeAttribute('src');
            labVideo.load();

            initSyncEngine();
            resetDiagnostics();
            if (analyzerBox) analyzerBox.style.display = 'none';
            if (http403Box) http403Box.style.display = 'none';

            state.activeStreamUrl = streamUrl;
            if (labStreamUrlInput) labStreamUrlInput.value = streamUrl;

            const streamReferer = resolveStreamReferer(streamUrl, referer);
            const useProxy = useProxyToggle ? useProxyToggle.checked : true;
            const playUrl = useProxy
                ? `/api/proxy-hls?url=${encodeURIComponent(streamUrl)}&referer=${encodeURIComponent(streamReferer)}`
                : streamUrl;

            const isMkv = streamUrl.toLowerCase().includes('.mkv');
            const isWebm = streamUrl.toLowerCase().includes('.webm');
            const formatName = isMkv ? 'MKV' : (isWebm ? 'WEBM' : 'MP4');

            setDiagState(diagPlaylistDetected, 'pass', `Yes (Direct ${formatName})`);
            setDiagState(diagPlaylistLoaded, 'warn', 'Connecting to stream...');
            setDiagState(diagManifestParsed, 'warn', 'Reading headers...');
            setDiagState(diagOverallStatus, 'warn', 'BUFFERING');

            if (playerOverlay) playerOverlay.classList.remove('hidden');
            if (playerSpinner) playerSpinner.style.display = 'block';
            if (overlayMsg) overlayMsg.textContent = useProxy ? `Loading ${formatName} through Proxy...` : `Loading direct ${formatName} stream...`;

            // Setup direct video event handlers
            labVideo.onloadedmetadata = () => {
                const width = labVideo.videoWidth || 0;
                const height = labVideo.videoHeight || 0;
                const resText = height > 0 ? `${height}p` : (width > 0 ? `${width}x${height}` : 'HD Direct');
                const duration = Math.round(labVideo.duration || 0);
                const mins = Math.floor(duration / 60);
                const secs = String(duration % 60).padStart(2, '0');

                setDiagState(diagPlaylistLoaded, 'pass', 'Loaded (HTTP 200/206 Range)');
                setDiagState(diagManifestParsed, 'pass', `Direct ${formatName} Container`);
                setDiagState(diagVideoVariants, 'pass', `Native: ${resText} (${mins}:${secs})`);
                setDiagState(diagAudioTracks, 'pass', 'Integrated Direct Audio');

                // Populate Quality Dropdown & Video Quality Box (ALL available qualities for active language / title!)
                const { qualityOptions, langOptions, activeLangEntry } = getTitleCatalog();
                if (qualitySelect) qualitySelect.innerHTML = '';
                if (protoQualityList) protoQualityList.innerHTML = '';

                if (qualityOptions.length > 0) {
                    appendExtraQualitiesToBox(new Set(), streamUrl);
                    const matchedQ = qualityOptions.find(q => q.url === streamUrl);
                    if (protoQualityBadge) {
                        protoQualityBadge.textContent = matchedQ
                            ? `${matchedQ.quality} (${qualityOptions.length} Available)`
                            : `${resText} (${qualityOptions.length} Available)`;
                    }
                    setDiagState(diagVideoVariants, 'pass', `${qualityOptions.length} options (${resText} playing)`);
                } else {
                    if (qualitySelect) qualitySelect.innerHTML = `<option value="0">Direct Native (${resText})</option>`;
                    if (protoQualityList) {
                        protoQualityList.innerHTML = `
                            <div class="selector-item selected">
                                <div class="item-left">
                                    <span class="radio-circle"><span class="radio-dot"></span></span>
                                    <span class="item-label">🎬 Native Direct (${resText})</span>
                                </div>
                                <span class="item-meta">Progressive ${formatName}</span>
                                <span class="active-check">✓ Active Direct</span>
                            </div>
                        `;
                    }
                    if (protoQualityBadge) protoQualityBadge.textContent = resText;
                }
                if (qualitySelect) qualitySelect.disabled = false;
                if (protoQualityLinkRow) {
                    protoQualityLinkRow.style.display = 'flex';
                    if (protoQualityLinkInput) protoQualityLinkInput.value = streamUrl;
                }

                // Populate Audio Dropdown & Audio Language Box (ALL available languages for this title!)
                if (audioSelect) audioSelect.innerHTML = '';
                if (protoAudioList) protoAudioList.innerHTML = '';

                if (langOptions.length > 0) {
                    const langRes = appendExtraLanguagesToBox(new Set(), streamUrl);
                    const activeLangText = activeLangEntry ? activeLangEntry.language : 'Multi-Lang';
                    if (protoAudioBadge) protoAudioBadge.textContent = `${activeLangText} (${langRes.totalLangs} Langs)`;
                    setDiagState(diagAudioTracks, 'pass', `${langRes.totalLangs} language(s) available`);
                    if (audioSelect) audioSelect.disabled = false;
                } else {
                    if (audioSelect) {
                        audioSelect.innerHTML = '<option value="0">Integrated Audio (Stereo)</option>';
                        audioSelect.disabled = false;
                    }
                    if (protoAudioList) {
                        protoAudioList.innerHTML = `
                            <div class="selector-item selected audio-selected">
                                <div class="item-left">
                                    <span class="radio-circle"><span class="radio-dot"></span></span>
                                    <span class="item-label">🔊 Embedded Audio Track</span>
                                </div>
                                <span class="item-meta">Direct Media Stream</span>
                                <span class="active-check">✓ Active Voice</span>
                            </div>
                        `;
                    }
                    if (protoAudioBadge) protoAudioBadge.textContent = 'Embedded Audio';
                }
                attachExternalSubtitles(0);

                if (playerSpinner) playerSpinner.style.display = 'none';
                if (playerOverlay) playerOverlay.classList.remove('hidden');
                if (overlayMsg) overlayMsg.textContent = `${formatName} stream ready. Click Play to start playback.`;
            };

            labVideo.onprogress = () => {
                if (labVideo.buffered.length > 0) {
                    const bufferedSec = Math.round(labVideo.buffered.end(labVideo.buffered.length - 1));
                    setDiagState(diagVideoFrags, 'pass', `${bufferedSec}s buffered`);
                    setDiagState(diagAudioFrags, 'pass', `${bufferedSec}s buffered`);
                }
            };

            labVideo.onplaying = () => {
                setDiagState(diagVideoDecoding, 'pass', `Active (Hardware ${formatName})`);
                setDiagState(diagAudioOutput, 'pass', 'Active (Audible)');
                setDiagState(diagOverallStatus, 'pass', `PLAYING (${formatName})`);
                initWebAudioMeter();
            };

            labVideo.onpause = () => {
                if (diagOverallStatus && diagOverallStatus.textContent !== 'ERROR') {
                    setDiagState(diagOverallStatus, 'warn', 'PAUSED');
                }
            };

            labVideo.onerror = () => {
                const isMkvFile = streamUrl.toLowerCase().includes('.mkv');
                const errDetail = isMkvFile
                    ? 'MKV container not supported natively by Chromium browser. Note: Android ExoPlayer/MaxPlay plays MKV natively. In web browser, MP4 is recommended.'
                    : (labVideo.error ? `Video error code ${labVideo.error.code}` : 'Playback error');
                setDiagState(diagOverallStatus, 'fail', 'ERROR');
                setDiagState(diagVideoDecoding, 'fail', errDetail);
                if (playerOverlay) playerOverlay.classList.remove('hidden');
                if (playerSpinner) playerSpinner.style.display = 'none';
                if (overlayMsg) overlayMsg.textContent = errDetail;
            };

            // Set direct source on video element and start loading
            labVideo.src = playUrl;
            labVideo.load();
            initWebAudioMeter();
        }

        // Load & Play HLS Stream
        function loadHlsStream(streamUrl, referer = state.activeReferer) {
            if (!streamUrl) return;

            // Clear any direct video listeners
            labVideo.onloadedmetadata = null;
            labVideo.onprogress = null;
            labVideo.onerror = null;

            // Destroy existing Hls instance
            if (state.hls) {
                state.hls.destroy();
                state.hls = null;
            }

            initSyncEngine();
            resetDiagnostics();
            if (analyzerBox) analyzerBox.style.display = 'none';
            if (http403Box) http403Box.style.display = 'none';

            state.activeStreamUrl = streamUrl;
            if (labStreamUrlInput) labStreamUrlInput.value = streamUrl;

            const streamReferer = resolveStreamReferer(streamUrl, referer);
            const useProxy = useProxyToggle ? useProxyToggle.checked : true;
            const playUrl = useProxy
                ? `/api/proxy-hls?url=${encodeURIComponent(streamUrl)}&referer=${encodeURIComponent(streamReferer)}`
                : streamUrl;

            setDiagState(diagPlaylistDetected, 'pass', 'Yes');
            setDiagState(diagPlaylistLoaded, 'warn', 'Loading manifest...');
            setDiagState(diagOverallStatus, 'warn', 'BUFFERING');

            if (playerOverlay) playerOverlay.classList.remove('hidden');
            if (playerSpinner) playerSpinner.style.display = 'block';
            if (overlayMsg) overlayMsg.textContent = useProxy ? 'Loading stream through HLS Proxy...' : 'Loading direct stream...';

            if (window.Hls && window.Hls.isSupported()) {
                const hls = new window.Hls({
                    debug: false,
                    enableWorker: true,
                    lowLatencyMode: false,
                    fragLoadingTimeOut: 45000,
                    fragLoadingMaxRetry: 6,
                    fragLoadingRetryDelay: 1000,
                    manifestLoadingTimeOut: 30000,
                    levelLoadingTimeOut: 30000,
                    maxBufferLength: 30,
                    maxMaxBufferLength: 60
                });
                state.hls = hls;

                hls.attachMedia(labVideo);

                hls.on(window.Hls.Events.MEDIA_ATTACHED, () => {
                    hls.loadSource(playUrl);
                });

                hls.on(window.Hls.Events.MANIFEST_LOADED, () => {
                    setDiagState(diagPlaylistLoaded, 'pass', 'Loaded (HTTP 200)');
                });

                hls.on(window.Hls.Events.MANIFEST_PARSED, (event, data) => {
                    setDiagState(diagManifestParsed, 'pass', 'Valid Manifest');
                    setDiagState(diagVideoVariants, 'pass', `${data.levels.length} detected`);

                    // Populate Select Dropdown
                    if (qualitySelect) {
                        qualitySelect.innerHTML = '<option value="-1">Auto (ABR Mode)</option>';
                        data.levels.forEach((level, idx) => {
                            const opt = document.createElement('option');
                            opt.value = idx;
                            const res = level.height ? `${level.height}p` : `${level.width}x${level.height}`;
                            const kbps = level.bitrate ? `${Math.round(level.bitrate / 1000)} kbps` : '';
                            opt.textContent = `${res} (${kbps})`;
                            qualitySelect.appendChild(opt);
                        });
                        qualitySelect.disabled = false;
                    }

                    // Render Single-Selection Video Quality Box (+ any additional MP4/Stream qualities for this title)
                    function renderProtoQualityButtons() {
                        const hlsHeightsSet = new Set();
                        if (qualitySelect) {
                            qualitySelect.innerHTML = '<option value="-1">Auto (ABR Mode)</option>';
                            data.levels.forEach((level, idx) => {
                                if (level.height) hlsHeightsSet.add(level.height);
                                const opt = document.createElement('option');
                                opt.value = String(idx);
                                const res = level.height ? `${level.height}p` : `${level.width}x${level.height}`;
                                const kbps = level.bitrate ? `${Math.round(level.bitrate / 1000)} kbps` : '';
                                opt.textContent = `${res} (${kbps || 'HLS'})`;
                                if (hls.currentLevel === idx) opt.selected = true;
                                qualitySelect.appendChild(opt);
                            });
                            qualitySelect.disabled = false;
                        }
                        if (!protoQualityList) return;
                        protoQualityList.innerHTML = '';

                        // 1. Auto ABR Mode Card
                        const isAuto = hls.currentLevel === -1;
                        const autoCard = document.createElement('div');
                        autoCard.className = `selector-item ${isAuto ? 'selected' : ''}`;
                        autoCard.innerHTML = `
                            <div class="item-left">
                                <span class="radio-circle"><span class="radio-dot"></span></span>
                                <span class="item-label">⚡ Auto (ABR Dynamic)</span>
                            </div>
                            <span class="item-meta">Adaptive Bandwidth</span>
                            ${isAuto ? '<span class="active-check">✓ Active</span>' : ''}
                        `;
                        autoCard.onclick = () => {
                            if (state.syncController) {
                                state.syncController.switchVideoQuality(() => {
                                    hls.currentLevel = -1;
                                    if (qualitySelect) qualitySelect.value = '-1';
                                });
                            } else {
                                hls.currentLevel = -1;
                                if (qualitySelect) qualitySelect.value = '-1';
                            }
                            if (protoQualityBadge) protoQualityBadge.textContent = 'Auto (ABR Mode)';
                            if (protoQualityLinkRow) protoQualityLinkRow.style.display = 'none';
                            renderProtoQualityButtons();
                        };
                        protoQualityList.appendChild(autoCard);

                        // 2. Video Variants (1080p, 720p, 480p, 360p, 240p)
                        data.levels.forEach((lvl, idx) => {
                            if (lvl.height) hlsHeightsSet.add(lvl.height);
                            const isSelected = hls.currentLevel === idx;
                            const resLabel = lvl.height ? `${lvl.height}p` : `${lvl.width}x${lvl.height}`;
                            const kbps = lvl.bitrate ? `${Math.round(lvl.bitrate / 1000)} kbps` : '';

                            let badgeDesc = '';
                            if (lvl.height >= 1080) badgeDesc = 'Full HD';
                            else if (lvl.height >= 720) badgeDesc = 'HD High';
                            else if (lvl.height >= 480) badgeDesc = 'Standard SD';
                            else badgeDesc = 'Data Saver';

                            const card = document.createElement('div');
                            card.className = `selector-item ${isSelected ? 'selected' : ''}`;
                            card.innerHTML = `
                                <div class="item-left">
                                    <span class="radio-circle"><span class="radio-dot"></span></span>
                                    <span class="item-label">🎞️ ${resLabel} (${badgeDesc})</span>
                                </div>
                                <span class="item-meta">${kbps}</span>
                                ${isSelected ? '<span class="active-check">✓ Active</span>' : ''}
                            `;

                            card.onclick = () => {
                                if (state.syncController) {
                                    state.syncController.switchVideoQuality(() => {
                                        hls.currentLevel = idx;
                                        if (qualitySelect) qualitySelect.value = String(idx);
                                    });
                                } else {
                                    hls.currentLevel = idx;
                                    if (qualitySelect) qualitySelect.value = String(idx);
                                }
                                if (protoQualityBadge) protoQualityBadge.textContent = `${resLabel} (${kbps})`;

                                const lvlUrl = lvl.url || (lvl.details ? lvl.details.url : '');
                                if (lvlUrl && protoQualityLinkRow) {
                                    protoQualityLinkRow.style.display = 'flex';
                                    if (protoQualityLinkInput) protoQualityLinkInput.value = lvlUrl;
                                }
                                renderProtoQualityButtons();
                            };
                            protoQualityList.appendChild(card);
                        });

                        // 3. Append all extra MP4/Alternate qualities discovered for this title
                        const extraQCount = appendExtraQualitiesToBox(hlsHeightsSet, streamUrl);
                        if (protoQualityBadge && (data.levels.length + extraQCount) > 1 && isAuto) {
                            protoQualityBadge.textContent = `Auto + ${data.levels.length + extraQCount} Options`;
                        }
                    }

                    state._refreshHlsQualityUI = renderProtoQualityButtons;
                    renderProtoQualityButtons();

                    // Render Single-Selection Audio Language Box (+ ALL Callisto/Multi-Lang streams)
                    function updateAudioTracksUI(tracks) {
                        const audioTracks = tracks || hls.audioTracks || [];
                        const seenLangNames = new Set();

                        if (audioSelect) audioSelect.innerHTML = '';
                        if (protoAudioList) protoAudioList.innerHTML = '';

                        audioTracks.forEach((track, idx) => {
                            const lang = track.lang ? track.lang.toUpperCase() : '';
                            const rawName = (track.name || 'Track ' + (idx + 1)).trim();
                            seenLangNames.add(rawName.toLowerCase());
                            const flag = getLanguageFlag(rawName + ' ' + lang);
                            const label = `${flag} ${rawName}${lang ? ' [' + lang + ']' : ''}`;

                            if (audioSelect) {
                                const opt = document.createElement('option');
                                opt.value = String(idx);
                                opt.textContent = `${label} ${track.default ? '(Default)' : ''}`;
                                if (idx === hls.audioTrack) opt.selected = true;
                                audioSelect.appendChild(opt);
                            }

                            if (protoAudioList) {
                                const isSelected = idx === hls.audioTrack;
                                const card = document.createElement('div');
                                card.className = `selector-item ${isSelected ? 'selected audio-selected' : ''}`;
                                card.innerHTML = `
                                    <div class="item-left">
                                        <span class="radio-circle"><span class="radio-dot"></span></span>
                                        <span class="item-label">${label}</span>
                                    </div>
                                    <span class="item-meta">${track.default ? 'Default Track' : 'HLS Audio'}</span>
                                    ${isSelected ? '<span class="active-check">✓ Active Voice</span>' : ''}
                                `;

                                card.onclick = () => {
                                    if (labAudio) {
                                        labAudio.pause();
                                        labAudio.removeAttribute('src');
                                        labAudio.src = '';
                                    }

                                    if (state.syncController) {
                                        state.syncController.setSplitMode(false);
                                        state.syncController.switchAudioTrack(() => {
                                            hls.audioTrack = idx;
                                            if (audioSelect) audioSelect.value = String(idx);
                                        });
                                    } else {
                                        hls.audioTrack = idx;
                                        if (audioSelect) audioSelect.value = String(idx);
                                    }

                                    if (protoAudioBadge) protoAudioBadge.textContent = label;
                                    const aUrl = track.url || '';
                                    if (aUrl && protoAudioLinkRow) {
                                        protoAudioLinkRow.style.display = 'flex';
                                        if (protoAudioLinkInput) protoAudioLinkInput.value = aUrl;
                                    }
                                    updateAudioTracksUI(audioTracks);
                                };
                                protoAudioList.appendChild(card);
                            }
                        });

                        // Also append ALL Callisto MP4 / Multi-Lang streams discovered for this title!
                        const extraLangRes = appendExtraLanguagesToBox(seenLangNames, streamUrl, audioTracks.length > 0);
                        const totalAudios = audioTracks.length + extraLangRes.addedCount;

                        if (totalAudios === 0) {
                            if (audioSelect) audioSelect.innerHTML = '<option value="-1">Multiplexed / Default Audio</option>';
                            if (protoAudioList) protoAudioList.innerHTML = '<div class="p-2 text-muted text-xs italic">Embedded / Multiplexed Audio in Video</div>';
                            if (protoAudioBadge) protoAudioBadge.textContent = 'Embedded Audio';
                            if (protoAudioLinkRow) protoAudioLinkRow.style.display = 'none';
                            setDiagState(diagAudioTracks, 'warn', '0 separate');
                        } else {
                            setDiagState(diagAudioTracks, 'pass', `${totalAudios} language(s) detected`);
                            if (protoAudioBadge && audioTracks.length === 0) {
                                protoAudioBadge.textContent = `${totalAudios} Languages Available`;
                            }
                        }
                        if (audioSelect) audioSelect.disabled = totalAudios === 0;
                    }

                    updateAudioTracksUI(hls.audioTracks);

                    hls.on(window.Hls.Events.AUDIO_TRACKS_UPDATED, (event, d) => {
                        updateAudioTracksUI(d.audioTracks);
                    });

                    hls.on(window.Hls.Events.AUDIO_TRACK_SWITCHED, (event, d) => {
                        const track = hls.audioTracks[d.id];
                        const trackName = track ? `${track.name} [${track.lang ? track.lang.toUpperCase() : ''}]` : `Track ${d.id}`;
                        setDiagState(diagAudioTracks, 'pass', `Active: ${trackName}`);
                        if (protoAudioBadge) protoAudioBadge.textContent = trackName;
                        if (audioSelect) audioSelect.value = d.id;
                        updateAudioTracksUI(hls.audioTracks);
                    });

                    // Subtitles (HLS + external .vtt)
                    const subTracks = hls.subtitleTracks || [];
                    if (subtitleSelect) {
                        subtitleSelect.innerHTML = '<option value="-1">Disabled</option>';
                        subTracks.forEach((sub, idx) => {
                            const opt = document.createElement('option');
                            opt.value = idx;
                            opt.textContent = `${sub.lang ? `[${sub.lang}] ` : ''}${sub.name || 'Sub ' + (idx + 1)}`;
                            subtitleSelect.appendChild(opt);
                        });
                    }
                    attachExternalSubtitles(subTracks.length);

                    if (playerSpinner) playerSpinner.style.display = 'none';
                    if (playerOverlay) playerOverlay.classList.remove('hidden');
                    if (overlayMsg) overlayMsg.textContent = 'Stream loaded & ready. Click Play to start playback.';
                    labVideo.pause();

                    // Analyze Manifest Structure
                    analyzePlaylistManifest(streamUrl, referer);
                });

                hls.on(window.Hls.Events.FRAG_LOADED, (event, d) => {
                    if (d.frag.type === 'audio') {
                        state.audioFragsCount++;
                        setDiagState(diagAudioFrags, 'pass', `${state.audioFragsCount} frags`);
                    } else {
                        state.videoFragsCount++;
                        setDiagState(diagVideoFrags, 'pass', `${state.videoFragsCount} frags`);
                    }
                });

                hls.on(window.Hls.Events.LEVEL_SWITCHED, (event, d) => {
                    if (qualitySelect && qualitySelect.value === '-1') {
                        const level = hls.levels[d.level];
                        if (level) setDiagState(diagVideoVariants, 'pass', `Auto: ${level.height}p`);
                    }
                });

                hls.on(window.Hls.Events.ERROR, (event, d) => {
                    console.error(`[${labName} Hls Error]`, d);
                    if (d.response && d.response.code === 403) {
                        setDiagState(diagPlaylistLoaded, 'fail', 'HTTP 403 Forbidden');
                        setDiagState(diagOverallStatus, 'fail', 'ERROR (403)');
                        trigger403Diagnosis(streamUrl, referer);
                    } else if (d.fatal) {
                        setDiagState(diagOverallStatus, 'fail', `FATAL: ${d.details}`);

                        // Intelligent Fallback for MANIFEST_PARSING_ERROR or Fatal HLS Error: Auto-fallback to Direct MP4!
                        const altMp4 = state.mediaStreams.find(m => m.url !== streamUrl && (m.type === 'MP4_VIDEO' || m.url.includes('workers.dev/hx') || m.url.includes('.mp4')));
                        if (altMp4 && !state._fallbackAttempted) {
                            state._fallbackAttempted = true;
                            logConsole(`HLS stream issue encountered. Auto-falling back to Direct MP4: ${altMp4.label || altMp4.url}`);
                            if (overlayMsg) overlayMsg.textContent = 'Auto-recovering via Direct MP4 container...';
                            setTimeout(() => {
                                loadDirectVideoStream(altMp4.url, referer);
                            }, 300);
                            return;
                        }

                        if (d.details === 'manifestParsingError' || (window.Hls && d.details === window.Hls.ErrorDetails.MANIFEST_PARSING_ERROR)) {
                            const altVariant = state.mediaStreams.find(m => m.url !== streamUrl && (m.url.includes('video_720p') || m.url.includes('video_480p') || (m.url.includes('.m3u8') && !m.isMaster)));
                            if (altVariant && altVariant.url !== streamUrl && !state._fallbackAttempted) {
                                state._fallbackAttempted = true;
                                logConsole(`Manifest parsing issue on master. Auto-switching to high-compatibility stream: ${altVariant.label || altVariant.url}`);
                                if (overlayMsg) overlayMsg.textContent = 'Auto-recovering via direct stream rendition...';
                                setTimeout(() => {
                                    loadMediaStream(altVariant.url, referer);
                                }, 300);
                                return;
                            }
                        }

                        if (overlayMsg) overlayMsg.textContent = `Playback error: ${d.details}`;
                        if (playerOverlay) playerOverlay.classList.remove('hidden');
                        if (playerSpinner) playerSpinner.style.display = 'none';

                        switch (d.type) {
                            case window.Hls.ErrorTypes.NETWORK_ERROR:
                                hls.startLoad();
                                break;
                            case window.Hls.ErrorTypes.MEDIA_ERROR:
                                hls.recoverMediaError();
                                break;
                            default:
                                hls.destroy();
                                break;
                        }
                    }
                });
            } else if (labVideo.canPlayType('application/vnd.apple.mpegurl')) {
                labVideo.src = playUrl;
                labVideo.addEventListener('loadedmetadata', () => {
                    setDiagState(diagPlaylistLoaded, 'pass', 'Native HLS Loaded');
                    setDiagState(diagManifestParsed, 'pass', 'Native Parser');
                    if (playerSpinner) playerSpinner.style.display = 'none';
                    if (playerOverlay) playerOverlay.classList.remove('hidden');
                    if (overlayMsg) overlayMsg.textContent = 'Stream loaded & ready. Click Play to start playback.';
                    labVideo.pause();
                });
            } else {
                if (overlayMsg) overlayMsg.textContent = 'HLS is not supported in this browser environment.';
                setDiagState(diagOverallStatus, 'fail', 'NO_HLS_SUPPORT');
            }

            initWebAudioMeter();
        }

        // Lab Video Event Listeners
        if (labVideo) {
            labVideo.addEventListener('play', unlockAudio);
            labVideo.addEventListener('playing', () => {
                unlockAudio();
                setDiagState(diagOverallStatus, 'pass', 'PLAYING');
                setDiagState(diagVideoDecoding, 'pass', `Active (${labVideo.videoWidth}x${labVideo.videoHeight})`);
                if (playerOverlay) playerOverlay.classList.add('hidden');
            });

            labVideo.addEventListener('pause', () => {
                if (!labVideo.seeking && (!state.syncController || !state.syncController.isSeeking)) {
                    setDiagState(diagOverallStatus, 'warn', 'PAUSED');
                }
            });

            labVideo.addEventListener('waiting', () => {
                setDiagState(diagOverallStatus, 'warn', 'WAITING / BUFFERING');
                if (playerSpinner) playerSpinner.style.display = 'block';
                if (playerOverlay) playerOverlay.classList.remove('hidden');
                if (overlayMsg) overlayMsg.textContent = 'Buffering stream...';
            });
        }

        // Structural Manifest Analysis
        async function analyzePlaylistManifest(url, referer) {
            if (!url) return;
            try {
                const res = await fetch('/api/analyze-playlist', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url, referer: referer || state.activeReferer })
                });
                const json = await res.json();
                if (!json.success || !json.analysis) return;

                const a = json.analysis;
                if (analyzerBox) analyzerBox.style.display = 'block';
                if (archBadge) archBadge.textContent = a.audioArchitecture || (a.isMaster ? 'MASTER MANIFEST' : 'SINGLE STREAM');
                if (archDesc) archDesc.textContent = `Manifest analysis detected ${a.variantCount || 0} Video Variant(s) and ${a.audioRenditionCount || 0} Audio Track(s).`;

                if (variantsTableBody && a.variants) {
                    variantsTableBody.innerHTML = '';
                    a.variants.forEach(v => {
                        const tr = document.createElement('tr');
                        tr.innerHTML = `
                            <td><span class="badge badge-blue">${v.resolutionString || 'Auto'}</span></td>
                            <td>${v.bandwidth ? v.bandwidth.toLocaleString() + ' bps' : 'N/A'}</td>
                            <td>${v.averageBandwidth ? v.averageBandwidth.toLocaleString() + ' bps' : 'N/A'}</td>
                            <td>${v.frameRate || 'N/A'}</td>
                            <td><code>${v.codecs || 'N/A'}</code></td>
                            <td><span class="url-cell" title="${v.uri || ''}">${v.uri || 'N/A'}</span></td>
                        `;
                        variantsTableBody.appendChild(tr);
                    });
                }

                if (audioTableBody && a.audioRenditions) {
                    audioTableBody.innerHTML = '';
                    a.audioRenditions.forEach(track => {
                        const tr = document.createElement('tr');
                        tr.innerHTML = `
                            <td>${track.groupId || 'audio'}</td>
                            <td><strong>${track.name || 'Default'}</strong></td>
                            <td><span class="badge badge-purple">${(track.language || 'UND').toUpperCase()}</span></td>
                            <td>${track.default ? '✓ Yes' : 'No'}</td>
                            <td>${track.autoselect ? '✓ Yes' : 'No'}</td>
                            <td>${track.channels || '2'}</td>
                            <td><span class="url-cell" title="${track.uri || ''}">${track.uri || 'Embedded'}</span></td>
                        `;
                        audioTableBody.appendChild(tr);
                    });
                }
            } catch (err) {
                console.warn(`[${labName}] manifest analysis error:`, err);
            }
        }

        // HTTP 403 Diagnostics
        async function trigger403Diagnosis(url, referer) {
            if (!url) return;
            try {
                const res = await fetch('/api/diagnose-403', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url, referer: referer || state.activeReferer })
                });
                const json = await res.json();
                if (!json.diagnosis) return;

                if (http403Box) http403Box.style.display = 'block';
                if (diag403Url) diag403Url.textContent = url;
                if (diag403ReasonsList) {
                    diag403ReasonsList.innerHTML = '';
                    json.diagnosis.forEach(issue => {
                        const div = document.createElement('div');
                        div.className = 'diag-reason-item';
                        div.innerHTML = `
                            <div class="reason-title">
                                <span class="tag tag-${issue.severity.toLowerCase()}">${issue.severity}</span>
                                <strong>${issue.title}</strong>
                            </div>
                            <p class="reason-detail">${issue.detail}</p>
                            <div class="reason-res"><strong>Resolution:</strong> ${issue.resolution}</div>
                        `;
                        diag403ReasonsList.appendChild(div);
                    });
                }
            } catch (_) {}
        }

        // GhostFlix Direct MP4 Multi-Language x Quality Matrix Renderer
        const mp4MatrixCard = el('mp4MatrixCard');
        const mp4MatrixSummary = el('mp4MatrixSummary');
        const mp4LangPills = el('mp4LangPills');
        const mp4QualityChips = el('mp4QualityChips');
        const mp4SelectedLangLabel = el('mp4SelectedLangLabel');
        const copyMp4MatrixBtn = el('copyMp4MatrixBtn');

        if (copyMp4MatrixBtn) {
            copyMp4MatrixBtn.addEventListener('click', () => {
                if (state.mp4Matrix) {
                    navigator.clipboard.writeText(JSON.stringify(state.mp4Matrix, null, 2));
                    copyMp4MatrixBtn.textContent = 'Copied JSON!';
                    setTimeout(() => { copyMp4MatrixBtn.textContent = '📋 Copy Language Matrix JSON'; }, 1800);
                }
            });
        }

        function switchMp4TrackSeamless(track) {
            if (!track || !track.url) return;
            const resumeSec = (labVideo && labVideo.currentTime > 1) ? labVideo.currentTime : 0;
            state._pendingResumeTime = resumeSec;
            logConsole(`🌐 Switching MP4 Track -> ${track.quality} ${state.selectedMp4Lang || ''} (${track.codec})${resumeSec > 0 ? ' @ ' + Math.round(resumeSec) + 's' : ''}`);
            loadDirectVideoStream(track.url, track.referer || state.activeReferer);
            if (resumeSec > 0 && labVideo) {
                const applySeek = () => {
                    try {
                        if (state._pendingResumeTime > 0 && labVideo.duration > state._pendingResumeTime) {
                            labVideo.currentTime = state._pendingResumeTime;
                        }
                    } catch (_) {}
                    state._pendingResumeTime = 0;
                    labVideo.removeEventListener('loadedmetadata', applySeek);
                };
                labVideo.addEventListener('loadedmetadata', applySeek);
            }
            renderMp4LanguageMatrix(state.mp4Matrix);
        }

        function renderMp4LanguageMatrix(matrix) {
            if (!mp4MatrixCard || !(config.isGhostFlix || config.isSevenReels)) return;
            state.mp4Matrix = matrix;
            if (!matrix || !matrix.languages || matrix.languages.length === 0) {
                mp4MatrixCard.style.display = 'none';
                return;
            }
            mp4MatrixCard.style.display = 'block';
            if (mp4MatrixSummary) {
                mp4MatrixSummary.textContent = `${matrix.totalLanguages} Languages · ${matrix.totalTracks} MP4 Files`;
            }

            if (!state.selectedMp4Lang || !matrix.languages.find(l => l.language === state.selectedMp4Lang)) {
                const preferred = matrix.languages.find(l => l.hasH264 && (l.language.toLowerCase().includes('english') || l.language.toLowerCase().includes('hindi'))) || matrix.languages[0];
                state.selectedMp4Lang = preferred.language;
            }

            if (mp4LangPills) {
                mp4LangPills.innerHTML = '';
                matrix.languages.forEach(langObj => {
                    const isSelected = langObj.language === state.selectedMp4Lang;
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = `btn btn-xs ${isSelected ? 'btn-success' : 'btn-secondary'}`;
                    btn.style.cssText = isSelected ? 'border: 1px solid #34d399; font-weight:700;' : 'opacity:0.9;';
                    btn.textContent = `${langObj.hasH264 ? '✅' : '⚠️'} ${langObj.language} (${langObj.tracks.length})`;
                    btn.onclick = () => {
                        state.selectedMp4Lang = langObj.language;
                        renderMp4LanguageMatrix(matrix);
                        if (langObj.recommendedTrack) {
                            switchMp4TrackSeamless(langObj.recommendedTrack);
                        }
                    };
                    mp4LangPills.appendChild(btn);
                });
            }

            const activeLangObj = matrix.languages.find(l => l.language === state.selectedMp4Lang) || matrix.languages[0];
            if (mp4SelectedLangLabel) mp4SelectedLangLabel.textContent = activeLangObj ? activeLangObj.language : '-';

            if (mp4QualityChips && activeLangObj) {
                mp4QualityChips.innerHTML = '';
                activeLangObj.tracks.forEach(tr => {
                    const isPlaying = state.activeStreamUrl === tr.url;
                    const chip = document.createElement('button');
                    chip.type = 'button';
                    chip.className = `btn btn-xs ${isPlaying ? 'btn-primary' : 'btn-secondary'}`;
                    chip.style.cssText = isPlaying
                        ? 'border: 1px solid #38bdf8; background:#0284c7; color:#fff; font-weight:700;'
                        : (tr.hevc ? 'border: 1px dashed #eab308; color:#fde047;' : '');
                    chip.textContent = `${isPlaying ? '🟢 ' : ''}${tr.quality} · ${tr.codec}`;
                    chip.onclick = () => switchMp4TrackSeamless(tr);
                    mp4QualityChips.appendChild(chip);
                });
            }
        }

        // Render Spotlight Media Streams with Filtering System
        function renderMediaStreams() {
            if (!mediaList) return;

            // Filtering System: Filter out blobs, segment chunks, and duplicates
            const clean = [];
            const seen = new Set();
            for (const s of state.mediaStreams) {
                const u = (s.url || '').trim();
                if (!u || u.startsWith('blob:')) continue;
                if (u.includes('.ts') || u.includes('.m4s') || u.includes('/000') || u.includes('.png') || u.includes('workers.dev/a/') || u.includes('media.toonix.bond/d?') || u.includes('.vtt')) continue;
                if (seen.has(u)) continue;
                seen.add(u);
                clean.push(s);
            }

            if (mediaStreamCount) mediaStreamCount.textContent = `${clean.length} Clean Streams`;

            if (clean.length === 0) {
                mediaList.innerHTML = '<div class="empty-state">No clean streaming media captured yet. Run a fetch operation above.</div>';
                return;
            }

            // Strict Priority Sorting: Playable Master HLS (100-60) > Safe H.264 MP4 (40-58) > Variants (20-10) > HEVC MP4 (5) > Audio (1)
            clean.sort((a, b) => {
                const getScore = (s) => {
                    const u = (s.url || '').toLowerCase();
                    if (s.hevc === true || u.includes('/resource/h265/')) return 5;
                    if (u.includes('index.m3u8') || (u.includes('toonix.bond/api/stream/s/') && !u.includes('&v=')) || u.includes('master.m3u8') || u.includes('master.txt')) return 100;
                    if (s.server === 'dracula') return 98;
                    if (s.server === 'luna' || u.includes('stream.vidbolt.xyz/v/')) return 92;
                    if (s.server === 'quantum') return 90;
                    if (s.server === 'vega' || u.includes('proxy.vidbolt.xyz/m/')) return 85;
                    if (u.includes('workers.dev/ep/')) return 80;
                    if (s.isMaster && (u.includes('.m3u8') || s.type === 'MASTER_HLS')) return 60;
                    if (s.type === 'MP4_VIDEO' || u.includes('workers.dev/hx') || u.includes('hakunaymatata.com') || u.includes('.mp4')) {
                        const lang = (s.language || '').toLowerCase();
                        return 40 + (lang.includes('english') ? 6 : (lang.includes('hindi') ? 5 : 0));
                    }
                    if (u.includes('&v=2') || u.includes('&v=1') || u.includes('video_1080') || u.includes('video_720')) return 20;
                    if (u.includes('&v=0') || u.includes('video_')) return 10;
                    if (s.isAudio || u.includes('track_')) return 1;
                    return 8;
                };
                return getScore(b) - getScore(a);
            });

            // Identify Primary Playable Stream (Active or Best Master)
            const primaryStream = clean.find(s => s.url === state.activeStreamUrl) ||
                                  clean.find(s => s.isMaster || s.type === 'MASTER_HLS' || s.url.includes('index.m3u8') || (s.url.includes('/api/stream/s/') && !s.url.includes('&v=')) || s.url.includes('workers.dev/ep/')) ||
                                  clean.find(s => s.type === 'MP4_VIDEO' || s.url.includes('workers.dev/hx') || s.url.includes('.mp4')) ||
                                  clean[0];

            mediaList.innerHTML = '';

            clean.forEach((stream, idx) => {
                const isPrimary = (primaryStream && stream.url === primaryStream.url);
                const isCurrentlyPlaying = (stream.url === state.activeStreamUrl);
                const isChild = !stream.isMaster && (stream.url.includes('video_') || stream.url.includes('track_') || stream.url.includes('&v='));
                const card = document.createElement('div');
                card.className = `media-item ${isPrimary ? 'master-stream' : ''} ${isChild ? 'child-stream' : ''} ${stream.isAudio ? 'audio-stream' : ''}`;
                
                if (isCurrentlyPlaying) {
                    card.style.border = '2px solid #22c55e';
                    card.style.background = 'rgba(34, 197, 94, 0.08)';
                } else if (isPrimary) {
                    card.style.border = '2px solid #eab308';
                    card.style.background = 'rgba(234, 179, 8, 0.06)';
                }

                let badgeClass = 'badge-blue';
                let subNote = '';
                if (isPrimary) {
                    const isHls = !isDirectVideo(stream.url);
                    badgeClass = 'badge-master';
                    const prioLabel = isHls ? 'Priority 1: Master HLS' : 'Priority 2: Direct MP4';
                    subNote = isCurrentlyPlaying
                        ? `<span class="media-stream-subnote" style="color: #22c55e; font-weight: bold;">🟢 DIRECT IN PLAYER (${prioLabel})</span>`
                        : `<span class="media-stream-subnote" style="color: #facc15; font-weight: bold;">⭐ ${prioLabel} (MaxPlay Ready)</span>`;
                } else if (stream.url.includes('video_') || stream.url.includes('&v=')) {
                    badgeClass = 'badge-blue';
                    subNote = '<span class="media-stream-subnote">⚠️ Child Rendition (Video Only - Mute)</span>';
                } else if (stream.isAudio || stream.url.includes('track_')) {
                    badgeClass = 'badge-purple';
                    subNote = '<span class="media-stream-subnote">⚠️ Child Rendition (Audio Only)</span>';
                } else if (stream.type === 'MP4_VIDEO') {
                    badgeClass = 'badge-emerald';
                    subNote = '<span class="media-stream-subnote" style="color: #38bdf8;">Priority 2: Alternative Direct MP4</span>';
                }

                card.innerHTML = `
                    <div class="media-item-header">
                        <span class="media-type-badge ${badgeClass}">${stream.label || stream.type}</span>
                        ${subNote}
                        <span class="media-url truncate" title="${stream.url}">${stream.url}</span>
                    </div>
                    <div class="media-item-actions">
                        <button class="btn btn-sm ${isCurrentlyPlaying ? 'btn-success' : (isPrimary ? 'btn-success' : 'btn-primary')} test-stream-btn" data-url="${stream.url}">
                            ${isCurrentlyPlaying ? '🟢 Playing in Lab' : (isPrimary ? '▶ Play Master in Lab' : '▶ Play Stream')}
                        </button>
                        <button class="btn btn-sm btn-secondary copy-stream-btn" data-url="${stream.url}">
                            ${isPrimary ? '📋 Copy for MaxPlay' : '📋 Copy Link'}
                        </button>
                    </div>
                `;

                card.querySelector('.test-stream-btn').onclick = () => {
                    loadMediaStream(stream.url, state.activeReferer);
                };

                card.querySelector('.copy-stream-btn').onclick = (e) => {
                    navigator.clipboard.writeText(stream.url);
                    e.target.textContent = 'Copied!';
                    setTimeout(() => { e.target.textContent = isPrimary ? '📋 Copy for MaxPlay' : '📋 Copy Link'; }, 2000);
                };

                mediaList.appendChild(card);
            });
        }

        // Render Traffic Table
        function renderTraffic() {
            if (!trafficTableBody) return;
            const filtered = state.traffic.filter(r => {
                if (state.currentFilter === 'all') return true;
                if (state.currentFilter === 'media') return r.category === 'media';
                if (state.currentFilter === 'blob') return r.isBlob || r.category === 'blob';
                if (state.currentFilter === 'xhr') return r.category === 'xhr';
                return true;
            });

            if (countAll) countAll.textContent = state.traffic.length;
            if (countMedia) countMedia.textContent = state.traffic.filter(r => r.category === 'media').length;
            if (countBlob) countBlob.textContent = state.traffic.filter(r => r.isBlob || r.category === 'blob').length;
            if (countXhr) countXhr.textContent = state.traffic.filter(r => r.category === 'xhr').length;

            if (filtered.length === 0) {
                trafficTableBody.innerHTML = '<tr class="empty-row"><td colspan="4">No requests matching filter.</td></tr>';
                return;
            }

            trafficTableBody.innerHTML = '';
            filtered.slice(-50).reverse().forEach(req => {
                const tr = document.createElement('tr');
                let statusBadge = '<span class="status-pill status-wait">...</span>';
                if (req.status) {
                    if (req.status === 200) statusBadge = '<span class="status-pill status-200">200</span>';
                    else if (req.status === 403) statusBadge = '<span class="status-pill status-403">403</span>';
                    else statusBadge = `<span class="status-pill status-other">${req.status}</span>`;
                }

                tr.innerHTML = `
                    <td><strong>${req.method}</strong></td>
                    <td><span class="cat-pill cat-${req.category || 'other'}">${req.category || 'other'}</span></td>
                    <td>${statusBadge}</td>
                    <td><span class="traffic-url truncate" title="${req.url}">${req.url}</span></td>
                `;
                trafficTableBody.appendChild(tr);
            });
        }

        function logConsole(msg) {
            if (!consoleBox) return;
            const line = document.createElement('div');
            line.className = 'log-line';
            line.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
            consoleBox.appendChild(line);
            consoleBox.scrollTop = consoleBox.scrollHeight;
        }

        // Full Lab Reset
        function resetLab() {
            if (state.hls) {
                state.hls.destroy();
                state.hls = null;
            }
            if (state.syncController) {
                try { state.syncController.destroy(); } catch (_) {}
                state.syncController = null;
            }
            if (labVideo) {
                labVideo.pause();
                labVideo.removeAttribute('src');
                labVideo.load();
            }
            if (labAudio) {
                labAudio.pause();
                labAudio.removeAttribute('src');
                labAudio.load();
            }

            state.traffic = [];
            state.mediaStreams = [];
            state.mp4Matrix = null;
            state.selectedMp4Lang = null;
            state.availableLanguages = [];
            state.availableQualities = [];
            state.subtitles = [];
            state.activeStreamUrl = null;
            if (qualitySelect) { qualitySelect.innerHTML = '<option value="-1">Auto (ABR)</option>'; qualitySelect.disabled = true; }
            if (audioSelect) { audioSelect.innerHTML = '<option value="-1">Default (Auto)</option>'; audioSelect.disabled = true; }
            if (subtitleSelect) { subtitleSelect.innerHTML = '<option value="-1">Disabled</option>'; subtitleSelect.disabled = true; }
            resetDiagnostics();

            if (mp4MatrixCard) mp4MatrixCard.style.display = 'none';

            if (mediaList) mediaList.innerHTML = '<div class="empty-state">No streaming media captured yet. Run a fetch operation above.</div>';
            if (mediaStreamCount) mediaStreamCount.textContent = '0 Found';
            if (trafficTableBody) trafficTableBody.innerHTML = '<tr class="empty-row"><td colspan="4">No requests intercepted yet. Start a fetch above.</td></tr>';
            if (analyzerBox) analyzerBox.style.display = 'none';
            if (http403Box) http403Box.style.display = 'none';
            if (protoQualityList) protoQualityList.innerHTML = '<span class="proto-hint">Available qualities will appear when stream loads...</span>';
            if (protoAudioList) protoAudioList.innerHTML = '<span class="proto-hint">Available audio tracks will appear when stream loads...</span>';
            if (protoQualityBadge) protoQualityBadge.textContent = 'Auto (ABR Mode)';
            if (protoAudioBadge) protoAudioBadge.textContent = 'Default Audio';
            if (protoQualityLinkRow) protoQualityLinkRow.style.display = 'none';
            if (protoAudioLinkRow) protoAudioLinkRow.style.display = 'none';
            if (playerOverlay) playerOverlay.classList.remove('hidden');
            if (playerSpinner) playerSpinner.style.display = 'none';
            if (overlayMsg) overlayMsg.textContent = 'Ready to load stream';
            if (labStreamUrlInput) labStreamUrlInput.value = '';

            logConsole(`Reset ${labName} completely. Ready for new stream test.`);
        }

        // Form Submit Fetch Handler
        if (fetchForm) {
            fetchForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const targetUrl = targetUrlInput ? targetUrlInput.value.trim() : '';
                if (!targetUrl) return;

                if (fetchBtn) {
                    fetchBtn.disabled = true;
                    fetchBtn.innerHTML = '<span class="spinner-sm"></span> Intercepting...';
                }
                if (activeUrlDisplay) activeUrlDisplay.textContent = targetUrl;
                state.activeReferer = resolveStreamReferer(targetUrl, defaultReferer);
                state.mediaStreams = [];
                if (mediaList) mediaList.innerHTML = '<div class="empty-state"><span class="spinner-sm"></span> Crawling target URL & intercepting streams...</div>';
                if (mediaStreamCount) mediaStreamCount.textContent = 'Scanning...';

                logConsole(`Triggering Chromium engine fetch for: ${targetUrl}...`);

                try {
                    const fetchPayload = {
                        url: targetUrl,
                        headed: headedCheck ? headedCheck.checked : true,
                        autoInteractMedia: autoMediaCheck ? autoMediaCheck.checked : true,
                        extractMedia: true
                    };
                    if (config.isGhostFlix || config.isSevenReels) {
                        fetchPayload.provider = config.provider || (config.isSevenReels ? '7reels' : 'ghostflix');
                        const srvSel = el('serverSelect');
                        const fallbackChk = el('probeFallbackCheck');
                        fetchPayload.preferredServer = srvSel ? srvSel.value : 'auto';
                        fetchPayload.probeFallbackServers = fallbackChk ? fallbackChk.checked : true;
                    }
                    const res = await fetch('/api/fetch', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(fetchPayload)
                    });

                    const data = await res.json();
                    if (data.success) {
                        logConsole(`Fetch completed! Captured ${data.mediaStreams ? data.mediaStreams.length : 0} media streams.`);
                        state.mp4Matrix = data.mp4Matrix || null;
                        state.selectedMp4Lang = null;
                        state.availableLanguages = Array.isArray(data.availableLanguages) ? data.availableLanguages : [];
                        state.availableQualities = Array.isArray(data.availableQualities) ? data.availableQualities : [];
                        state.subtitles = Array.isArray(data.subtitles) ? data.subtitles : [];
                        if ((config.isGhostFlix || config.isSevenReels) && data.mp4Matrix) {
                            renderMp4LanguageMatrix(data.mp4Matrix);
                        }
                        if (config.isSevenReels && data.serverStatus && typeof window.renderSevenReelsServerStatus === 'function') {
                            window.renderSevenReelsServerStatus(data.serverStatus);
                        }
                        if (data.mediaStreams && data.mediaStreams.length > 0) {
                            state.mediaStreams = data.mediaStreams;

                            // Strict Priority Logic: If a playable Master HLS is available, use it FIRST!
                            const hlsMaster = data.mediaStreams.find(m => {
                                const u = (m.url || '').toLowerCase();
                                return (u.includes('index.m3u8') || (u.includes('toonix.bond/api/stream/s/') && !u.includes('&v=')) || u.includes('workers.dev/ep/') || u.includes('proxy.vidbolt.xyz/m/') || u.includes('stream.vidbolt.xyz/v/') || u.includes('master.m3u8') || u.includes('master.txt')) && !m.url.startsWith('blob:');
                            });

                            // Otherwise, fallback to safe Direct H.264 MP4 or primary candidate!
                            const targetMaster = data.primaryStream ||
                                hlsMaster ||
                                data.mediaStreams.find(m => !m.hevc && (m.type === 'MP4_VIDEO' || m.url.includes('workers.dev/hx') || m.url.includes('.mp4'))) ||
                                data.mediaStreams[0];

                            if (targetMaster && targetMaster.url) {
                                const isHls = !isDirectVideo(targetMaster.url);
                                logConsole(`🎯 Priority Routing: Auto-feeding ${isHls ? 'Priority 1 (Playable Master HLS)' : 'Priority 2 (Direct H.264 MP4)'} into Laboratory Player -> ${targetMaster.url}`);
                                if (labStreamUrlInput) {
                                    labStreamUrlInput.value = targetMaster.url;
                                }
                                loadMediaStream(targetMaster.url, targetUrl);
                                if ((config.isGhostFlix || config.isSevenReels) && data.mp4Matrix) renderMp4LanguageMatrix(data.mp4Matrix);
                            }
                            renderMediaStreams();
                        }
                        if (data.interceptedRequests) {
                            state.traffic = data.interceptedRequests;
                            renderTraffic();
                        }
                    } else {
                        logConsole(`Fetch returned error: ${data.error || 'Unknown error'}`);
                    }
                } catch (err) {
                    logConsole(`Fetch request failure: ${err.message}`);
                } finally {
                    if (fetchBtn) {
                        fetchBtn.disabled = false;
                        fetchBtn.innerHTML = '<span id="fetchBtnIcon">🚀</span> Intercept Stream';
                    }
                }
            });
        }

        if (loadLabStreamBtn && labStreamUrlInput) {
            loadLabStreamBtn.addEventListener('click', () => {
                unlockAudio();
                const url = labStreamUrlInput.value.trim();
                if (url) loadMediaStream(url, state.activeReferer);
            });
        }

        // Global user interaction unmuting to guarantee audio reaches physical speakers
        document.addEventListener('click', unlockAudio, { passive: true });
        document.addEventListener('pointerdown', unlockAudio, { passive: true });

        if (analyzeManifestBtn && labStreamUrlInput) {
            analyzeManifestBtn.addEventListener('click', () => {
                const url = labStreamUrlInput.value.trim();
                if (url) analyzePlaylistManifest(url, state.activeReferer);
            });
        }

        const copyActiveStreamBtn = el('copyActiveStreamBtn');
        if (copyActiveStreamBtn && labStreamUrlInput) {
            copyActiveStreamBtn.addEventListener('click', () => {
                const url = labStreamUrlInput.value.trim();
                if (url) {
                    navigator.clipboard.writeText(url);
                    copyActiveStreamBtn.textContent = 'Copied!';
                    setTimeout(() => { copyActiveStreamBtn.textContent = '📋 Copy Active Link'; }, 2000);
                }
            });
        }

        if (resetDashboardBtn) resetDashboardBtn.addEventListener('click', resetLab);
        if (topResetDashboardBtn) topResetDashboardBtn.addEventListener('click', resetLab);

        if (copyQualityLinkBtn && protoQualityLinkInput) {
            copyQualityLinkBtn.addEventListener('click', () => {
                navigator.clipboard.writeText(protoQualityLinkInput.value);
                copyQualityLinkBtn.textContent = 'Copied!';
                setTimeout(() => { copyQualityLinkBtn.textContent = '📋 Copy'; }, 2000);
            });
        }

        if (copyAudioLinkBtn && protoAudioLinkInput) {
            copyAudioLinkBtn.addEventListener('click', () => {
                navigator.clipboard.writeText(protoAudioLinkInput.value);
                copyAudioLinkBtn.textContent = 'Copied!';
                setTimeout(() => { copyAudioLinkBtn.textContent = '📋 Copy'; }, 2000);
            });
        }

        if (clearLogsBtn && consoleBox) {
            clearLogsBtn.addEventListener('click', () => {
                consoleBox.innerHTML = '';
            });
        }

        if (qualitySelect) {
            qualitySelect.addEventListener('change', () => {
                const val = qualitySelect.value || '';
                if (val.startsWith('catalog_url:')) {
                    const targetUrl = val.slice('catalog_url:'.length);
                    const { qualityOptions } = getTitleCatalog();
                    const matched = qualityOptions.find(q => q.url === targetUrl) || { url: targetUrl, quality: 'HD', codec: 'Stream' };
                    switchCatalogTrackSeamless(matched, matched.language && matched.language !== 'Default' ? matched.language : state.selectedMp4Lang);
                    return;
                }
                const lvlIdx = parseInt(val, 10);
                if (!Number.isNaN(lvlIdx) && state.hls) {
                    const applyLvl = () => { state.hls.currentLevel = lvlIdx; };
                    if (state.syncController) state.syncController.switchVideoQuality(applyLvl);
                    else applyLvl();
                    const lvl = state.hls.levels?.[lvlIdx];
                    if (protoQualityBadge) protoQualityBadge.textContent = lvlIdx === -1 ? 'Auto (ABR Mode)' : `${lvl?.height || ''}p`;
                    if (typeof state._refreshHlsQualityUI === 'function') state._refreshHlsQualityUI();
                }
            });
        }

        if (audioSelect) {
            audioSelect.addEventListener('change', () => {
                const val = audioSelect.value || '';
                if (val.startsWith('catalog_lang:')) {
                    const langName = val.slice('catalog_lang:'.length);
                    const { langOptions } = getTitleCatalog();
                    const langObj = langOptions.find(l => l.language === langName);
                    if (langObj?.recommendedTrack) switchCatalogTrackSeamless(langObj.recommendedTrack, langName);
                    return;
                }
                if (val.startsWith('meta_lang:')) {
                    const langName = val.slice('meta_lang:'.length);
                    logConsole(`ℹ️ ${langName} is reported by server metadata (no separate direct stream URL mapped yet).`);
                    return;
                }
                const trackIdx = parseInt(val, 10);
                if (!Number.isNaN(trackIdx) && trackIdx >= 0 && state.hls) {
                    unlockAudio();
                    const applyAudio = () => { state.hls.audioTrack = trackIdx; };
                    if (state.syncController) state.syncController.switchAudioTrack(applyAudio);
                    else applyAudio();
                    logConsole(`🔊 Audio Track switched via dropdown -> Index ${trackIdx}`);
                }
            });
        }

        if (subtitleSelect) {
            subtitleSelect.addEventListener('change', () => {
                const val = subtitleSelect.value || '-1';
                const setExtTrackMode = (activeIdx) => {
                    if (!labVideo || !labVideo.textTracks) return;
                    const extNodes = Array.from(labVideo.querySelectorAll('track[data-lab-ext="1"]'));
                    extNodes.forEach((node) => {
                        const idxAttr = parseInt(node.getAttribute('data-ext-idx') || '-1', 10);
                        if (node.track) node.track.mode = (idxAttr === activeIdx) ? 'showing' : 'disabled';
                    });
                };

                if (val === '-1') {
                    if (state.hls) state.hls.subtitleTrack = -1;
                    setExtTrackMode(-1);
                    logConsole('💬 Subtitles disabled.');
                    return;
                }
                if (val.startsWith('ext:')) {
                    const extIdx = parseInt(val.slice('ext:'.length), 10);
                    if (state.hls) state.hls.subtitleTrack = -1;
                    setExtTrackMode(extIdx);
                    const sub = state.subtitles?.[extIdx];
                    logConsole(`💬 External Subtitles enabled -> ${sub?.language || sub?.lang || val}`);
                    return;
                }
                const hlsSubIdx = parseInt(val, 10);
                setExtTrackMode(-1);
                if (!Number.isNaN(hlsSubIdx) && state.hls) {
                    state.hls.subtitleTrack = hlsSubIdx;
                    logConsole(`💬 HLS Subtitle Track enabled -> Index ${hlsSubIdx}`);
                }
            });
        }

        return {
            state,
            loadHlsStream,
            loadMediaStream,
            loadDirectVideoStream,
            renderMediaStreams,
            renderTraffic,
            logConsole,
            resetLab
        };
    }

    // ═══════════════════════════════════════════════════════════════
    // 3. INITIALIZE LABORATORIES INDEPENDENTLY
    // ═══════════════════════════════════════════════════════════════
    // Lab S: 7Reels (ACTIVE PROJECT - 7reels.cc Multi-Server Benchmark & HEVC Guard)
    const sevenReelsLab = createLabSuite({
        prefix: 'sr-',
        defaultUrl: 'https://7reels.cc/tv/94783/watch?s=1&e=1',
        defaultReferer: 'https://7reels.cc/',
        name: '7Reels',
        isSevenReels: true,
        provider: '7reels'
    });

    // Live 7Reels Server Latency Renderer & Ping Controller
    window.renderSevenReelsServerStatus = function(serversObj) {
        const container = document.getElementById('sr-serverLatencyChips');
        if (!container || !serversObj) return;
        const entries = Object.entries(serversObj).sort((a, b) => (a[1]?.ms || 9999) - (b[1]?.ms || 9999));
        if (!entries.length) return;
        container.innerHTML = entries.map(([key, info]) => {
            const isFast = (info?.ms || 9999) <= 220;
            const color = isFast ? '#34d399' : '#fbbf24';
            return `<span style="padding:2px 8px; border-radius:999px; border:1px solid ${color}55; background:${color}18; color:${color}; font-family:monospace;">${key}: ${info?.ms ?? '?'}ms (${info?.status || '?'})</span>`;
        }).join('');
    };

    const srPingBtn = document.getElementById('sr-pingServersBtn');
    if (srPingBtn) {
        srPingBtn.addEventListener('click', async () => {
            srPingBtn.disabled = true;
            srPingBtn.textContent = '⏳ Pinging...';
            try {
                const r = await fetch('/api/7reels/server-status?force=1');
                const j = await r.json();
                if (j?.servers) window.renderSevenReelsServerStatus(j.servers);
            } catch (_) {} finally {
                srPingBtn.disabled = false;
                srPingBtn.textContent = '⚡ Ping Servers';
            }
        });
    }

    function getActiveLab() {
        return sevenReelsLab;
    }

    // ═══════════════════════════════════════════════════════════════
    // 4. SHARED SYSTEM EVENTS (SSE) & STATUS MONITORING
    // ═══════════════════════════════════════════════════════════════
    const eventSource = new EventSource('/api/events');

    eventSource.addEventListener('log', (e) => {
        try {
            const entry = JSON.parse(e.data);
            const msg = entry.message || entry;
            const targetLab = getActiveLab();
            targetLab.logConsole(msg);
        } catch (_) {}
    });

    eventSource.addEventListener('network_request', (e) => {
        try {
            const req = JSON.parse(e.data);
            const targetLab = getActiveLab();

            const existing = targetLab.state.traffic.find(r => r.url === req.url && r.method === req.method);
            const isChunk = req.url.includes('.png') || req.url.includes('.ts') || req.url.includes('.m4s') || (req.url.includes('/s/') && !req.url.includes('/api/stream/s/')) || req.url.includes('/000') || req.url.includes('/tiles') || req.url.includes('media.toonix.bond/d?') || req.url.includes('workers.dev/a/') || req.url.includes('.vtt');
            const isBlob = req.url.startsWith('blob:');
            if (!existing) {
                targetLab.state.traffic.push(req);
                if (!isChunk && !isBlob && req.category === 'media' && !targetLab.state.mediaStreams.find(m => m.url === req.url)) {
                    targetLab.state.mediaStreams.push({
                        type: req.streamType || 'MEDIA_STREAM',
                        label: req.label || req.streamType,
                        isMaster: req.isMaster || false,
                        isAudio: req.isAudio || false,
                        url: req.url
                    });
                    targetLab.renderMediaStreams();
                }
                targetLab.renderTraffic();
            }
        } catch (_) {}
    });

    // Periodic System Status & Session Monitor
    async function checkSystemStatus() {
        try {
            const res = await fetch('/api/status');
            const json = await res.json();
            if (json.success) {
                const status = json.data.status || 'IDLE';
                const cookiesCount = json.data.cookiesCount || 0;

                ['sr-'].forEach(prefix => {
                    const statusDot = document.getElementById(prefix + 'statusDot');
                    const statusText = document.getElementById(prefix + 'statusText');
                    const cookieCount = document.getElementById(prefix + 'cookieCount');

                    if (statusDot) {
                        statusDot.className = 'dot ' + status.toLowerCase();
                    }
                    if (statusText) {
                        statusText.textContent = status;
                    }
                    if (cookieCount) {
                        cookieCount.textContent = cookiesCount;
                    }
                });
            }
        } catch (_) {}
    }

    setInterval(checkSystemStatus, 3000);
    checkSystemStatus();
});