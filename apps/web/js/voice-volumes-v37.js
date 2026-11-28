/* ============================================================
   ZAYNORA v37:
   1. Persistent Per-User Voice Volume (0% - 200% via Web Audio GainNode)
      - Works in Community Voice Channels, Bots & Private DM Calls
   2. Persistent Per-Stream Volume (0% - 100%) via Right-Click Menu
   3. Live-Updating Voice Ping Popover (1s WebRTC RTT + WS Ping)
   4. Live Green Voice Channel Timers (00:01) in Left Sidebar
   5. Global Right-Click Native Browser Context Menu Blocker
   ============================================================ */
window.ZaynoraVoiceVolumes = (() => {
    'use strict';

    const PEER_VOL_KEY = 'zaynora_peer_volumes_v1';
    const STREAM_VOL_KEY = 'zaynora_stream_volumes_v1';
    const esc = (s) => M3UI.escapeHtml(s);

    let sharedCtx = null;
    const peerNodes = new Map(); // username -> { audioEl, stream, src, gain, isSilencedFn }
    let pingPopTimer = 0;

    function loadMap(key) {
        try {
            const obj = JSON.parse(localStorage.getItem(key) || '{}');
            return (obj && typeof obj === 'object') ? obj : {};
        } catch (_) { return {}; }
    }

    function saveMap(key, obj) {
        try { localStorage.setItem(key, JSON.stringify(obj)); } catch (_) {}
    }

    const peerVols = loadMap(PEER_VOL_KEY);
    const streamPrefs = loadMap(STREAM_VOL_KEY);

    function ensureAudioCtx() {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        if (!sharedCtx) sharedCtx = new AC();
        if (sharedCtx.state === 'suspended') sharedCtx.resume().catch(() => {});
        return sharedCtx;
    }

    function getPeerVolume(username) {
        const k = String(username || '').toLowerCase();
        if (!k || peerVols[k] === undefined) return 100;
        const v = Number(peerVols[k]);
        return Number.isFinite(v) ? Math.max(0, Math.min(200, Math.round(v))) : 100;
    }

    function applyPeerOutput(username) {
        const k = String(username || '').toLowerCase();
        const rec = peerNodes.get(k);
        if (!rec) return;
        const vol = getPeerVolume(k);
        const silenced = Boolean(rec.isSilencedFn ? rec.isSilencedFn() : false) || vol === 0;

        if (vol > 100 && !silenced) {
            // Ensure Web Audio GainNode is wired for >100% boost while keeping <audio> decoding
            if (!rec.gain && rec.stream) {
                try {
                    const ctx = ensureAudioCtx();
                    if (ctx) {
                        rec.src = ctx.createMediaStreamSource(rec.stream);
                        rec.gain = ctx.createGain();
                        rec.src.connect(rec.gain);
                        rec.gain.connect(ctx.destination);
                    }
                } catch (_) {}
            }
            if (rec.gain) {
                if (sharedCtx && sharedCtx.state === 'suspended') sharedCtx.resume().catch(() => {});
                rec.gain.gain.value = vol / 100;
                if (rec.audioEl) { rec.audioEl.muted = true; rec.audioEl.volume = 1; }
                return;
            }
        }
        if (rec.gain) rec.gain.gain.value = 0;
        if (rec.audioEl) {
            rec.audioEl.muted = silenced;
            rec.audioEl.volume = Math.max(0, Math.min(1, vol / 100));
            if (!silenced && rec.audioEl.paused && rec.audioEl.srcObject) {
                rec.audioEl.play().catch(() => {});
            }
        }
    }

    function attachPeerAudio(username, stream, audioEl, isSilencedFn) {
        const k = String(username || '').toLowerCase();
        if (!k) return;
        detachPeerAudio(k);
        peerNodes.set(k, { audioEl, stream, src: null, gain: null, isSilencedFn });
        applyPeerOutput(k);
    }

    function detachPeerAudio(username) {
        const k = String(username || '').toLowerCase();
        const rec = peerNodes.get(k);
        if (!rec) return;
        try { rec.src?.disconnect?.(); } catch (_) {}
        try { rec.gain?.disconnect?.(); } catch (_) {}
        peerNodes.delete(k);
    }

    function refreshAllPeers() {
        peerNodes.forEach((_, k) => applyPeerOutput(k));
    }

    function setPeerVolume(username, pct, isBot = false) {
        const k = String(username || '').toLowerCase();
        if (!k) return;
        const v = Math.max(0, Math.min(200, Math.round(Number(pct))));
        peerVols[k] = v;
        saveMap(PEER_VOL_KEY, peerVols);
        applyPeerOutput(k);
        if (isBot && window.ZaynoraVoiceBot?.setVolume) {
            window.ZaynoraVoiceBot.setVolume(username, v);
        }
        const lbl = document.getElementById('ctxPeerVolVal');
        if (lbl) lbl.textContent = `%${v}`;
    }

    /* ==================== PER-STREAM VOLUME (0% - 100%, PERSISTED) ==================== */
    function getStreamPref(username) {
        const k = String(username || '').toLowerCase();
        const saved = k && streamPrefs[k];
        if (saved && typeof saved === 'object') {
            const vol = Math.max(0, Math.min(100, Math.round(Number(saved.volume ?? 85))));
            return { volume: vol / 100, pct: vol, muted: Boolean(saved.muted) };
        }
        return { volume: 0.85, pct: 85, muted: false };
    }

    function saveStreamPref(username, pct, muted) {
        const k = String(username || '').toLowerCase();
        if (!k) return;
        const p = Math.max(0, Math.min(100, Math.round(Number(pct))));
        streamPrefs[k] = { volume: p, muted: Boolean(muted) };
        saveMap(STREAM_VOL_KEY, streamPrefs);
        return { volume: p / 100, pct: p, muted: Boolean(muted) };
    }

    function setStreamVolume(username, pct, isDM = false) {
        const p = Math.max(0, Math.min(100, Math.round(Number(pct))));
        saveStreamPref(username, p, p === 0);
        if (isDM) {
            window.ZaynoraDMCall?.applyStreamAudio?.();
        } else {
            window.ZaynoraVoice?.setScreenAudioVolume?.(username, p);
        }
        const lbl = document.getElementById('ctxStreamVolVal');
        if (lbl) lbl.textContent = `%${p}`;
    }

    function toggleStreamMute(username, isDM = false) {
        const cur = getStreamPref(username);
        saveStreamPref(username, cur.pct, !cur.muted);
        if (isDM) {
            window.ZaynoraDMCall?.applyStreamAudio?.();
        } else {
            window.ZaynoraVoice?.toggleScreenAudioMute?.(username);
        }
    }

    /* ==================== CONTEXT MENU RENDER HELPERS ==================== */
    function renderPeerVolumeControlHtml(username, isBot = false) {
        const vol = getPeerVolume(username);
        return `
            <div class="ctx-vol-box" onclick="event.stopPropagation()">
                <div class="ctx-vol-head">
                    <span>Kullanıcı Sesi</span>
                    <strong class="mono" id="ctxPeerVolVal">%${vol}</strong>
                </div>
                <input type="range" class="m3-slider ctx-vol-slider" min="0" max="200" step="1" value="${vol}"
                    oninput="ZaynoraVoiceVolumes.setPeerVolume('${esc(username)}', this.value, ${Boolean(isBot)})">
            </div>`;
    }

    function showCtxMenu(ev, html) {
        ev.preventDefault();
        ev.stopPropagation();
        const menu = document.getElementById('commContextMenu');
        if (!menu) return;
        menu.innerHTML = html;
        menu.classList.remove('hidden');
        const mw = menu.offsetWidth || 236;
        const mh = menu.offsetHeight || 160;
        menu.style.left = `${Math.max(8, Math.min(ev.clientX, window.innerWidth - mw - 8))}px`;
        menu.style.top = `${Math.max(8, Math.min(ev.clientY, window.innerHeight - mh - 8))}px`;
    }

    function openDMCallPeerMenu(ev, username, displayName) {
        const me = window.App?.state?.me?.username;
        if (!username || (me && me.toLowerCase() === username.toLowerCase())) {
            ev.preventDefault();
            return;
        }
        const muted = Boolean(window.ZaynoraDMCall?.state?.peerLocalMuted);
        showCtxMenu(ev, `
            <div class="ctx-head">${esc(displayName || username)}</div>
            ${renderPeerVolumeControlHtml(username, false)}
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraDMCall.togglePeerMute()">
                <span class="ms-icon">${muted ? 'volume_up' : 'volume_off'}</span>
                <span>${muted ? 'Sesini Aç (Sadece Bende)' : 'Sesini Kapat (Sadece Bende)'}</span>
            </button>
            <div class="ctx-divider"></div>
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();App.openProfileModal('${esc(username)}')">
                <span class="ms-icon">person</span><span>Profili Görüntüle</span>
            </button>`);
    }

    function openStreamContextMenu(ev, key, label, isDM = false) {
        if (!key || key === 'self') { ev.preventDefault(); return; }
        const pref = getStreamPref(key);
        showCtxMenu(ev, `
            <div class="ctx-head">${esc(label || (key + ' · Ekran Yayını'))}</div>
            <div class="ctx-vol-box" onclick="event.stopPropagation()">
                <div class="ctx-vol-head">
                    <span>Yayın Sesi</span>
                    <strong class="mono" id="ctxStreamVolVal">%${pref.muted ? 0 : pref.pct}</strong>
                </div>
                <input type="range" class="m3-slider ctx-vol-slider" min="0" max="100" step="1" value="${pref.muted ? 0 : pref.pct}"
                    oninput="ZaynoraVoiceVolumes.setStreamVolume('${esc(key)}', this.value, ${Boolean(isDM)})">
            </div>
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraVoiceVolumes.toggleStreamMute('${esc(key)}', ${Boolean(isDM)})">
                <span class="ms-icon">${pref.muted ? 'volume_up' : 'volume_off'}</span>
                <span>${pref.muted ? 'Yayın Sesini Aç' : 'Yayın Sesini Kapat'}</span>
            </button>
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();${isDM ? `document.getElementById('dmCallScreenVid')?.requestFullscreen?.()` : `document.querySelector('#commScreenStage .screen-tile[data-screen-key=\\'${esc(key)}\\'] video')?.requestFullscreen?.()`}">
                <span class="ms-icon">fullscreen</span><span>Tam Ekran</span>
            </button>`);
    }

    /* ==================== LIVE UPDATING VOICE PING POPOVER ==================== */
    function closeVoicePingPopover() {
        clearInterval(pingPopTimer);
        pingPopTimer = 0;
        document.getElementById('voicePingPopover')?.remove();
    }

    function paintVoicePingPopover(pop) {
        if (!pop || !document.body.contains(pop)) { closeVoicePingPopover(); return; }
        const vs = window.ZaynoraVoice?.state || {};
        const srvMs = typeof vs.pingMs === 'number' ? vs.pingMs : null;
        const rtcMs = typeof vs.rtcPingMs === 'number' ? vs.rtcPingMs : null;
        const effMs = rtcMs !== null ? rtcMs : srvMs;
        const qCls = effMs === null ? 'is-good' : (effMs < 90 ? 'is-good' : (effMs < 190 ? 'is-warn' : 'is-bad'));
        const qLabel = effMs === null ? 'Ölçülüyor' : (effMs < 90 ? 'Mükemmel' : (effMs < 190 ? 'Orta' : 'Yüksek Gecikme'));
        const peersCnt = vs.peers?.size || 0;

        pop.innerHTML = `
            <div class="vpp-head">
                <span class="ms-icon ${qCls}">signal_cellular_alt</span>
                <strong>Ses Bağlantısı · ${qLabel}</strong>
                <span class="vpp-live-badge">CANLI</span>
            </div>
            <div class="vpp-row"><span>Sunucu Pingi (WS)</span><strong class="mono ${qCls}">${srvMs !== null ? `${srvMs} ms` : 'Ölçülüyor...'}</strong></div>
            <div class="vpp-row"><span>Ses Kanalı / RTC RTT</span><strong class="mono ${qCls}">${rtcMs !== null ? `${rtcMs} ms` : (peersCnt ? 'Ölçülüyor...' : (srvMs !== null ? `${srvMs} ms` : 'Hazır'))}</strong></div>
            <div class="vpp-row"><span>Aktif RTC Eşleşme</span><strong class="mono">${peersCnt} kişi</strong></div>
            <div class="vpp-row"><span>Kanal</span><strong>${esc(vs.activeChannelName || 'Sesli Kanal')}</strong></div>
            <div class="vpp-foot">${esc(vs.activeCommunityName || 'ZAYNORA Ses Sunucusu')} · Opus / WebRTC</div>`;
    }

    function openLiveVoicePingPopover(anchorEl) {
        const existing = document.getElementById('voicePingPopover');
        if (existing) { closeVoicePingPopover(); return; }
        const pop = document.createElement('div');
        pop.id = 'voicePingPopover';
        pop.className = 'voice-ping-popover';
        document.body.appendChild(pop);
        paintVoicePingPopover(pop);

        const r = anchorEl.getBoundingClientRect();
        const pr = pop.getBoundingClientRect();
        const left = Math.max(10, Math.min(window.innerWidth - pr.width - 10, r.left));
        const top = r.top > pr.height + 12 ? r.top - pr.height - 8 : Math.min(window.innerHeight - pr.height - 10, r.bottom + 8);
        pop.style.left = `${Math.round(left)}px`;
        pop.style.top = `${Math.round(top)}px`;

        window.ZaynoraVoice?.pollVoicePing?.();
        pingPopTimer = setInterval(() => {
            if (!document.body.contains(pop)) { closeVoicePingPopover(); return; }
            window.ZaynoraVoice?.pollVoicePing?.();
            paintVoicePingPopover(pop);
        }, 1200);
    }

    /* ==================== LIVE GREEN VOICE CHANNEL TIMERS (00:01) ==================== */
    const voiceStartMem = new Map();

    function rememberVoiceStart(chId, serverMs) {
        const key = String(chId || '');
        if (!key) return Date.now();
        const ms = Number(serverMs || 0);
        if (ms > 1000000000000) {
            voiceStartMem.set(key, ms);
            return ms;
        }
        if (voiceStartMem.has(key)) return voiceStartMem.get(key);
        const now = Date.now();
        voiceStartMem.set(key, now);
        return now;
    }

    function clearVoiceStart(chId) {
        voiceStartMem.delete(String(chId || ''));
    }

    function formatElapsedSec(totalSec) {
        const s = Math.max(1, Math.floor(totalSec));
        const h = Math.floor(s / 3600);
        const m = Math.floor((s % 3600) / 60);
        const sec = s % 60;
        const mm = String(m).padStart(2, '0');
        const ss = String(sec).padStart(2, '0');
        return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
    }

    function formatDuration(startMs) {
        const st = Number(startMs || 0);
        if (st <= 0) return '00:01';
        return formatElapsedSec((Date.now() - st) / 1000);
    }

    function tickVoiceTimers() {
        const now = Date.now();
        document.querySelectorAll('.comm-voice-timer[data-vstart]').forEach((el) => {
            const start = Number(el.getAttribute('data-vstart') || 0);
            if (start > 0) {
                el.textContent = formatElapsedSec((now - start) / 1000);
            }
        });
    }

    if (!window._s37GlobalListenersBound) {
        window._s37GlobalListenersBound = true;
        setInterval(tickVoiceTimers, 1000);

        // Resume shared AudioContext & unlock audio on user interaction
        const unlock = () => {
            if (sharedCtx && sharedCtx.state === 'suspended') sharedCtx.resume().catch(() => {});
            refreshAllPeers();
        };
        window.addEventListener('pointerdown', unlock, { passive: true });
        window.addEventListener('keydown', unlock, { passive: true });

        // Global right-click policy: disable native browser context menu across the entire platform
        // while letting all ZAYNORA custom oncontextmenu handlers run seamlessly!
        document.addEventListener('contextmenu', (e) => {
            e.preventDefault();
        });
    }

    return {
        getPeerVolume,
        setPeerVolume,
        attachPeerAudio,
        detachPeerAudio,
        refreshAllPeers,
        getStreamPref,
        saveStreamPref,
        setStreamVolume,
        toggleStreamMute,
        renderPeerVolumeControlHtml,
        openDMCallPeerMenu,
        openStreamContextMenu,
        openLiveVoicePingPopover,
        closeVoicePingPopover,
        rememberVoiceStart,
        clearVoiceStart,
        formatDuration,
        formatElapsedSec,
        tickVoiceTimers
    };
})();
