# 7Reels Multi-Server Laboratory (`7reels.cc`)

Standalone Chromium-based stream interception, server latency benchmark, HEVC-safe ranking, multi-language/multi-quality playback diagnostics, and streaming proxy laboratory for **7reels.cc**.

## Key Features
- **Live Server Health & Speed Benchmark (`/api/7reels/server-status`)**: Probes 11+ backend providers (`vidbolt`, `adrock`, `videasy`, `vidfastvc`, `vidlink`, `vidzee`, `vidreal`, `vidnest`, `vidcore`, `vidup`, `strigil`) and ranks fastest active paths.
- **VidBolt HEVC-Guarded Fast Resolver**: Forces `hevc=0` + H.264 priority across Orion/Dracula/Quantum HLS and Callisto multi-language MP4 files (`hakunaymatata.com`) to avoid browser black-screen H.265 defaults.
- **Full Quality & Language Selector Boxes**: Displays all discovered video qualities, audio languages (from HLS renditions, Callisto MP4 matrix, stream URLs, and Vidzee metadata), codec safety badges (`H.264 Safe` / `HEVC H.265`), and external subtitles with seamless timestamp-preserved switching.
- **Streaming Proxy & Container De-Obfuscation (`/api/proxy-hls`)**: Strips disguised 64-byte PNG headers and JPEG wrappers from MPEG-TS segments, rewrites HLS manifests cleanly, and supports HTTP 206 byte-range seeking for MP4 playback with hotlink Referer injection.

## Quick Start

```bash
npm install
npm start
```

Open `http://localhost:3005` in your browser.

### Run Automated Verification
```bash
npm test
```
