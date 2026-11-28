/* ============================================================
   ZAYNORA v37: Private 1-on-1 DM Voice & Screen-Share Calls
   - Serialized Single-PC Initialization (fixes silent two-way voice race!)
   - Reliable Audio Unlock + 0%-200% Persistent Peer Volume (Web Audio Gain)
   - Full Screen-Share Quality/Audio Picker Modal + 0%-100% Stream Volume
   ============================================================ */
window.ZaynoraDMCall = (() => {
    'use strict';
    const esc = (s) => M3UI.escapeHtml(s);

    const st = {
        activeKey: '',
        peer: '',
        status: '', // '' | 'ringing' | 'active'
        incoming: null,
        participants: [],
        pc: null,
        pcInitPromise: null,
        iceCache: null,
        iceLoadedAt: 0,
        localStream: null,
        screenStream: null,
        screenSenders: [],
        remoteAudioStream: null,
        remoteScreenStream: null,
        remoteScreenStreamId: '',
        audioEl: null,
        userMuted: false,
        deafened: false,
        peerLocalMuted: false,
        screenSharing: false,
        makingOffer: false,
        ignoreOffer: false,
        pendingIce: [],
        polite: false,
        ringTimer: 0
    };

    function unlockDMAudio() {
        if (st.audioEl && st.audioEl.paused && st.audioEl.srcObject) {
            st.audioEl.play().catch(() => { });
        }
        if (st.peer) window.ZaynoraVoiceVolumes?.refreshAllPeers?.();
    }
    if (!window._s37DmUnlockBound) {
        window._s37DmUnlockBound = true;
        window.addEventListener('pointerdown', unlockDMAudio, { passive: true });
        window.addEventListener('keydown', unlockDMAudio, { passive: true });
    }

    function playRingBeep() {
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            const ctx = new AC();
            const now = ctx.currentTime;
            [[440, 0, 0.22], [554.37, 0.24, 0.26]].forEach(([f, off, d]) => {
                const o = ctx.createOscillator();
                const g = ctx.createGain();
                o.type = 'sine'; o.frequency.setValueAtTime(f, now + off);
                g.gain.setValueAtTime(0.001, now + off);
                g.gain.exponentialRampToValueAtTime(0.07, now + off + 0.02);
                g.gain.exponentialRampToValueAtTime(0.001, now + off + d);
                o.connect(g); g.connect(ctx.destination);
                o.start(now + off); o.stop(now + off + d + 0.03);
            });
            setTimeout(() => ctx.close().catch(() => { }), 700);
        } catch (_) { }
    }

    function stopRingLoop() {
        if (st.ringTimer) { clearInterval(st.ringTimer); st.ringTimer = 0; }
        document.getElementById('dmCallRingOverlay')?.remove();
    }

    function effectiveMicOn() {
        const prefs = window.ZaynoraVoicePrefs?.load?.();
        const isPtt = prefs && prefs.inputMode === 'ptt';
        const pttHeld = Boolean(window.ZaynoraVoice?.isPttHeld?.());
        return !st.userMuted && !st.deafened && (!isPtt || pttHeld);
    }

    function syncMicTrack() {
        if (!st.localStream) return;
        const on = effectiveMicOn();
        st.localStream.getAudioTracks().forEach((t) => { t.enabled = on; });
    }

    async function ensureLocalMic() {
        if (st.localStream && st.localStream.getAudioTracks().some((t) => t.readyState === 'live')) {
            syncMicTrack();
            return;
        }
        try {
            const prefs = window.ZaynoraVoicePrefs?.load?.();
            const ac = {
                echoCancellation: prefs?.echoCancellation !== false,
                noiseSuppression: prefs?.noiseSuppression !== false,
                autoGainControl: true
            };
            if (prefs?.inputDeviceId && prefs.inputDeviceId !== 'default') ac.deviceId = { ideal: prefs.inputDeviceId };
            st.localStream = await navigator.mediaDevices.getUserMedia({ audio: ac });
            syncMicTrack();
        } catch (_) {
            st.localStream = null;
        }
    }

    async function getIce() {
        if (st.iceCache && (Date.now() - st.iceLoadedAt) < 300000) return st.iceCache;
        try {
            const r = await window.App.api('/api/rtc/ice-servers');
            if (Array.isArray(r?.ice_servers) && r.ice_servers.length) {
                st.iceCache = r.ice_servers;
                st.iceLoadedAt = Date.now();
                return st.iceCache;
            }
        } catch (_) { }
        return st.iceCache || [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
    }

    async function sendSignal(sig) {
        if (!st.peer || !st.activeKey) return;
        await window.App.api('/api/dm/call/signal', { method: 'POST', body: JSON.stringify({ peer: st.peer, signal: sig }) }).catch(() => { });
    }

    function applyStreamAudio() {
        const v = document.getElementById('dmCallScreenVid');
        if (!v) return;
        if (st.screenSharing && !st.remoteScreenStream) {
            v.muted = true; v.volume = 0; return;
        }
        const pref = window.ZaynoraVoiceVolumes?.getStreamPref?.(st.peer) || { volume: 0.85, muted: false };
        v.volume = pref.volume;
        v.muted = st.deafened || pref.muted;
    }

    async function sendOfferNow(pc) {
        if (!st.activeKey || !pc || st.pc !== pc || st.makingOffer || pc.signalingState !== 'stable') return;
        try {
            st.makingOffer = true;
            await pc.setLocalDescription();
            await sendSignal({
                type: 'description',
                description: pc.localDescription,
                screenStreamId: st.screenStream?.id || ''
            });
        } catch (_) {
        } finally { st.makingOffer = false; }
    }

    // Serialized PC creation: prevents concurrent roster + offer + ICE signals from creating duplicate PCs!
    function ensurePeerConn() {
        if (st.pc) return Promise.resolve(st.pc);
        if (st.pcInitPromise) return st.pcInitPromise;
        st.pcInitPromise = (async () => {
            await ensureLocalMic();
            const iceServers = await getIce();
            if (!st.activeKey) return null;
            if (st.pc) return st.pc;

            const me = (window.App.state.me?.username || '').toLowerCase();
            st.polite = me < (st.peer || '').toLowerCase();
            st.remoteAudioStream = new MediaStream();
            const pc = new RTCPeerConnection({ iceServers, iceCandidatePoolSize: 4 });
            st.pc = pc;

            if (st.localStream) {
                st.localStream.getAudioTracks().forEach((tr) => {
                    tr.enabled = effectiveMicOn();
                    pc.addTrack(tr, st.localStream);
                });
            } else if (pc.addTransceiver) {
                pc.addTransceiver('audio', { direction: 'recvonly' });
            }
            if (st.screenStream) {
                st.screenSenders = st.screenStream.getTracks().map((tr) => pc.addTrack(tr, st.screenStream));
            }

            pc.onnegotiationneeded = () => {
                if (!st.activeKey || st.makingOffer || (!st.polite && !pc.remoteDescription)) return;
                queueMicrotask(() => sendOfferNow(pc));
            };
            pc.onicecandidate = (e) => {
                if (e.candidate) sendSignal({ type: 'ice', candidate: e.candidate });
            };
            pc.oniceconnectionstatechange = () => {
                if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
                    unlockDMAudio();
                } else if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected') {
                    pc.restartIce?.();
                }
            };
            pc.ontrack = (ev) => {
                const tr = ev.track;
                const stream = ev.streams?.[0];
                const isScreen = tr.kind === 'video'
                    || (stream && st.remoteScreenStreamId && stream.id === st.remoteScreenStreamId)
                    || (stream && stream.getVideoTracks().length > 0);
                if (isScreen) {
                    if (!st.remoteScreenStream) {
                        st.remoteScreenStream = stream || new MediaStream([tr]);
                    } else {
                        if (stream && tr.kind === 'video') st.remoteScreenStream = stream;
                        if (!st.remoteScreenStream.getTracks().some((x) => x.id === tr.id)) st.remoteScreenStream.addTrack(tr);
                    }
                    if (tr.kind === 'video') tr.onended = () => { st.remoteScreenStream = null; renderStage(); };
                    renderStage();
                    return;
                }
                if (tr.kind === 'audio') {
                    if (!st.remoteAudioStream.getTracks().some((x) => x.id === tr.id)) st.remoteAudioStream.addTrack(tr);
                    const playStream = (stream && stream.getAudioTracks().length) ? stream : st.remoteAudioStream;
                    if (!st.audioEl) {
                        const a = document.createElement('audio');
                        a.autoplay = true;
                        a.playsInline = true;
                        a.volume = 1.0;
                        a.style.cssText = 'position:fixed;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;';
                        document.body.appendChild(a);
                        st.audioEl = a;
                    }
                    st.audioEl.srcObject = playStream;
                    const prefs = window.ZaynoraVoicePrefs?.load?.();
                    if (prefs?.outputDeviceId && prefs.outputDeviceId !== 'default' && typeof st.audioEl.setSinkId === 'function') {
                        st.audioEl.setSinkId(prefs.outputDeviceId).catch(() => { });
                    }
                    st.audioEl.play().catch(() => { });
                    if (window.ZaynoraVoiceVolumes?.attachPeerAudio) {
                        window.ZaynoraVoiceVolumes.attachPeerAudio(st.peer, playStream, st.audioEl, () => st.deafened || st.peerLocalMuted);
                    } else {
                        st.audioEl.muted = st.deafened || st.peerLocalMuted;
                    }
                }
            };
            return pc;
        })().finally(() => { st.pcInitPromise = null; });
        return st.pcInitPromise;
    }

    function cleanupLocal() {
        stopRingLoop();
        if (st.peer) window.ZaynoraVoiceVolumes?.detachPeerAudio?.(st.peer);
        if (st.pc) { try { st.pc.close(); } catch (_) { } st.pc = null; }
        st.pcInitPromise = null;
        if (st.localStream) { st.localStream.getTracks().forEach((t) => t.stop()); st.localStream = null; }
        if (st.screenStream) { st.screenStream.getTracks().forEach((t) => t.stop()); st.screenStream = null; }
        st.screenSenders = [];
        if (st.audioEl) { st.audioEl.srcObject = null; st.audioEl.remove(); st.audioEl = null; }
        st.remoteAudioStream = null;
        st.remoteScreenStream = null;
        st.remoteScreenStreamId = '';
        st.activeKey = '';
        st.peer = '';
        st.status = '';
        st.participants = [];
        st.userMuted = false;
        st.deafened = false;
        st.peerLocalMuted = false;
        st.screenSharing = false;
        st.makingOffer = false;
        st.pendingIce = [];
        renderStage();
        renderSidebarBanner();
    }

    async function startCall(peer) {
        if (!peer || !window.App.state.me) return;
        if (window.ZaynoraVoice?.state?.activeChannelId) await window.ZaynoraVoice.leave(true);
        if (st.activeKey && st.peer !== peer) await leaveCall(true);
        st.peer = peer;
        await Promise.all([ensureLocalMic(), getIce()]);
        try {
            const snap = await window.App.api('/api/dm/call/start', { method: 'POST', body: JSON.stringify({ peer }) });
            st.activeKey = snap.key;
            st.status = snap.status;
            st.participants = snap.participants || [];
            window.ZaynoraVoice?.playCue?.('join');
            if (st.participants.length >= 2) {
                const pc = await ensurePeerConn();
                if (pc && st.polite) await sendOfferNow(pc);
            }
            renderStage();
            renderSidebarBanner();
        } catch (err) {
            cleanupLocal();
            M3UI.showToast({ title: 'Arama başlatılamadı', body: err.message, icon: 'error' });
        }
    }

    async function acceptIncoming() {
        const inc = st.incoming;
        if (!inc) return;
        st.incoming = null;
        stopRingLoop();
        if (window.ZaynoraVoice?.state?.activeChannelId) await window.ZaynoraVoice.leave(true);
        st.peer = inc.caller;
        st.activeKey = inc.key;
        await Promise.all([ensureLocalMic(), getIce()]);
        try {
            const snap = await window.App.api('/api/dm/call/respond', { method: 'POST', body: JSON.stringify({ peer: inc.caller, action: 'accept' }) });
            st.status = snap.status;
            st.participants = snap.participants || [];
            window.ZaynoraVoice?.playCue?.('join');
            const pc = await ensurePeerConn();
            await sendSignal({ type: 'hello' });
            if (pc && st.polite) await sendOfferNow(pc);
            await window.ZaynoraRoomsDM?.openDMWith?.(inc.caller);
            renderStage();
            renderSidebarBanner();
        } catch (err) {
            cleanupLocal();
            M3UI.showToast({ title: 'Aramaya katılınamadı', body: err.message, icon: 'error' });
        }
    }

    async function declineIncoming() {
        const inc = st.incoming;
        st.incoming = null;
        stopRingLoop();
        if (!inc) return;
        await window.App.api('/api/dm/call/respond', { method: 'POST', body: JSON.stringify({ peer: inc.caller, action: 'decline' }) }).catch(() => { });
    }

    async function leaveCall(silent = false) {
        const p = st.peer;
        cleanupLocal();
        if (!silent) window.ZaynoraVoice?.playCue?.('leave');
        if (p) await window.App.api('/api/dm/call/leave', { method: 'POST', body: JSON.stringify({ peer: p }) }).catch(() => { });
    }

    async function pushState() {
        syncMicTrack();
        window.ZaynoraVoiceVolumes?.refreshAllPeers?.();
        applyStreamAudio();
        renderStage();
        renderSidebarBanner();
        if (!st.peer || !st.activeKey) return;
        await window.App.api('/api/dm/call/state', {
            method: 'POST',
            body: JSON.stringify({ peer: st.peer, muted: Boolean(st.userMuted || st.deafened), deafened: st.deafened, screen_sharing: st.screenSharing })
        }).catch(() => { });
    }

    function toggleMute() { st.userMuted = !st.userMuted; window.ZaynoraVoice?.playCue?.(st.userMuted ? 'mute' : 'unmute'); pushState(); }
    function toggleDeafen() { st.deafened = !st.deafened; window.ZaynoraVoice?.playCue?.(st.deafened ? 'deafen' : 'undeafen'); pushState(); }
    function togglePeerMute() {
        st.peerLocalMuted = !st.peerLocalMuted;
        window.ZaynoraVoiceVolumes?.refreshAllPeers?.();
        renderStage();
    }

    async function stopScreenShare() {
        if (!st.screenSharing && !st.screenStream) return;
        st.screenStream?.getTracks().forEach((t) => t.stop());
        st.screenStream = null;
        if (st.pc && st.screenSenders.length) {
            st.screenSenders.forEach((s) => { try { st.pc.removeTrack(s); } catch (_) { } });
            st.screenSenders = [];
        }
        st.screenSharing = false;
        sendSignal({ type: 'screen_stop' });
        window.ZaynoraVoice?.playCue?.('share_off');
        await pushState();
    }

    async function startScreenShare(opts = {}) {
        if (!st.activeKey) return;
        if (st.screenSharing) await stopScreenShare();
        const height = [480, 720, 1080].includes(Number(opts.height)) ? Number(opts.height) : 720;
        const fps = [15, 30, 60].includes(Number(opts.fps)) ? Number(opts.fps) : 30;
        const width = height === 1080 ? 1920 : height === 480 ? 854 : 1280;
        const maxBitrate = height === 1080 ? 4500000 : height === 480 ? 1200000 : 2500000;
        const surface = ['monitor', 'window', 'browser'].includes(opts.surface) ? opts.surface : 'monitor';
        const withAudio = opts.withAudio !== false;

        try {
            let stream;
            try {
                stream = await navigator.mediaDevices.getDisplayMedia({
                    video: { displaySurface: surface, width: { ideal: width, max: width }, height: { ideal: height, max: height }, frameRate: { ideal: fps, max: fps } },
                    audio: withAudio ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : false,
                    surfaceSwitching: 'include',
                    selfBrowserSurface: 'exclude',
                    systemAudio: withAudio ? 'include' : 'exclude'
                });
            } catch (firstErr) {
                if (firstErr?.name === 'NotAllowedError' || firstErr?.name === 'AbortError') return;
                stream = await navigator.mediaDevices.getDisplayMedia({
                    video: { width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: fps } },
                    audio: withAudio
                });
            }
            if (!withAudio) {
                stream.getAudioTracks().forEach((tr) => { tr.stop(); stream.removeTrack(tr); });
            }
            st.screenStream = stream;
            st.screenSharing = true;
            const pc = await ensurePeerConn();
            if (pc) {
                st.screenSenders = stream.getTracks().map((tr) => {
                    const sender = pc.addTrack(tr, stream);
                    if (tr.kind === 'video' && sender?.getParameters && sender?.setParameters) {
                        try {
                            const params = sender.getParameters() || {};
                            params.encodings = params.encodings?.length ? params.encodings : [{}];
                            params.encodings[0].maxBitrate = maxBitrate;
                            params.encodings[0].maxFramerate = fps;
                            sender.setParameters(params).catch(() => { });
                        } catch (_) { }
                    }
                    return sender;
                });
                await sendOfferNow(pc);
            }
            const vt = stream.getVideoTracks()[0];
            if (vt) vt.onended = () => { if (st.screenSharing) stopScreenShare(); };
            window.ZaynoraVoice?.playCue?.('share_on');
            await pushState();
        } catch (_) { }
    }

    function toggleScreenShare() {
        if (!st.activeKey) return;
        if (st.screenSharing) { stopScreenShare(); return; }
        if (window.ZaynoraCommunityAdmin?.openScreenShareModal) {
            window.ZaynoraCommunityAdmin.openScreenShareModal('dm');
        } else {
            startScreenShare({});
        }
    }

    function handleRingEvent(data) {
        if (!data || !data.caller) return;
        if (st.activeKey === data.key) return;
        st.incoming = data;
        stopRingLoop();
        const ov = document.createElement('div');
        ov.id = 'dmCallRingOverlay';
        ov.className = 'dm-call-ring-overlay';
        const u = { username: data.caller, display_name: data.caller_display || data.caller, avatar_url: data.caller_avatar, avatar_color: data.caller_color || '#7C9BFF' };
        ov.innerHTML = `
            <div class="dm-call-ring-card">
                <div class="dm-call-ring-av">${window.App.renderAvatar(u, 54)}</div>
                <div style="flex:1;min-width:0;">
                    <strong>${esc(u.display_name)}</strong>
                    <div style="font-size:12px;color:var(--md-on-surface-variant);">Özel sesli arama geliyor...</div>
                </div>
                <button type="button" class="dm-ring-btn is-accept" onclick="ZaynoraDMCall.acceptIncoming()" title="Katıl"><span class="ms-icon">call</span></button>
                <button type="button" class="dm-ring-btn is-decline" onclick="ZaynoraDMCall.declineIncoming()" title="Reddet"><span class="ms-icon">call_end</span></button>
            </div>`;
        document.body.appendChild(ov);
        playRingBeep();
        st.ringTimer = setInterval(playRingBeep, 2400);
    }

    async function handleRosterEvent(snap) {
        if (!snap || !snap.key) return;
        if (st.activeKey && snap.key !== st.activeKey) return;
        if (!st.activeKey) return;
        st.status = snap.status;
        st.participants = snap.participants || [];
        if (st.participants.length >= 2) {
            const pc = await ensurePeerConn();
            if (pc && st.polite && !pc.remoteDescription && pc.signalingState === 'stable') {
                await sendOfferNow(pc);
            }
        }
        renderStage();
        renderSidebarBanner();
    }

    function handleEndedEvent(data) {
        if (st.incoming && (!data?.key || st.incoming.key === data.key)) { st.incoming = null; stopRingLoop(); }
        if (st.activeKey && (!data?.key || st.activeKey === data.key)) {
            cleanupLocal();
            M3UI.showToast({ title: 'Özel arama sona erdi', icon: 'call_end' });
        }
    }

    async function handleSignalEvent(payload) {
        const { from, key, signal } = payload || {};
        if (!from || !signal || key !== st.activeKey) return;
        if (signal.type === 'screen_stop') { st.remoteScreenStream = null; st.remoteScreenStreamId = ''; renderStage(); return; }
        if (signal.screenStreamId !== undefined) st.remoteScreenStreamId = signal.screenStreamId;
        const pc = await ensurePeerConn();
        if (!pc) return;
        if (signal.type === 'hello') {
            if (st.polite && !pc.remoteDescription && pc.signalingState === 'stable') await sendOfferNow(pc);
            return;
        }
        try {
            if (signal.description) {
                const desc = signal.description;
                const coll = desc.type === 'offer' && (st.makingOffer || pc.signalingState !== 'stable');
                st.ignoreOffer = !st.polite && coll;
                if (st.ignoreOffer) return;
                if (coll && pc.signalingState !== 'stable') {
                    await pc.setLocalDescription({ type: 'rollback' }).catch(() => { });
                }
                await pc.setRemoteDescription(new RTCSessionDescription(desc));
                while (st.pendingIce.length) await pc.addIceCandidate(st.pendingIce.shift()).catch(() => { });
                if (desc.type === 'offer') {
                    await pc.setLocalDescription();
                    await sendSignal({
                        type: 'description',
                        description: pc.localDescription,
                        screenStreamId: st.screenStream?.id || ''
                    });
                }
            } else if (signal.candidate) {
                const cand = new RTCIceCandidate(signal.candidate);
                if (pc.remoteDescription && pc.remoteDescription.type) await pc.addIceCandidate(cand).catch(() => { });
                else st.pendingIce.push(cand);
            }
        } catch (_) { }
    }

    function renderStage() {
        const mount = document.getElementById('dmCallStageMount');
        if (!mount) return;
        const activeDM = (window.ZaynoraRoomsDM?.state?.activeDMUser || '').toLowerCase();
        if (!st.activeKey || activeDM !== (st.peer || '').toLowerCase()) {
            mount.innerHTML = '';
            return;
        }
        const me = (window.App.state.me?.username || '').toLowerCase();
        const tiles = (st.participants || []).map((p) => {
            const full = window.App.enrichAvatarUser(p);
            const isPeer = p.username.toLowerCase() !== me;
            const ctxAttr = isPeer ? `oncontextmenu="ZaynoraVoiceVolumes.openDMCallPeerMenu(event,'${esc(p.username)}','${esc(p.display_name || p.username)}')"` : '';
            return `
                <div class="dm-call-tile" ${ctxAttr} title="${isPeer ? 'Sağ tıkla: Ses Düzeyi (%0-%200)' : ''}">
                    ${window.App.renderAvatar(full, 58)}
                    <div class="dm-call-tile-name">${esc(p.display_name || p.username)}</div>
                    <div class="dm-call-tile-icons">
                        ${p.deafened ? `<span class="ms-icon" style="color:#f87171;">headset_off</span>` : p.muted ? `<span class="ms-icon" style="color:#f87171;">mic_off</span>` : `<span class="ms-icon" style="color:#22c55e;">mic</span>`}
                        ${isPeer ? `<button type="button" class="m3-icon-btn xs" title="${st.peerLocalMuted ? 'Sesini Aç' : 'Sesini Kapat (Sadece Bende)'}" onclick="ZaynoraDMCall.togglePeerMute()"><span class="ms-icon" style="font-size:15px;color:${st.peerLocalMuted ? '#94a3b8' : 'inherit'};">${st.peerLocalMuted ? 'volume_off' : 'volume_up'}</span></button>` : ''}
                    </div>
                </div>`;
        }).join('');
        const activeScreen = st.remoteScreenStream || (st.screenSharing ? st.screenStream : null);
        const isRemoteScr = Boolean(st.remoteScreenStream);
        mount.innerHTML = `
            <div class="dm-call-stage">
                <div class="dm-call-top">
                    <span class="voice-stage-pill is-live"><span class="ms-icon" style="font-size:15px;">lock</span><span>${st.status === 'ringing' ? 'Çalıyor...' : 'Özel Sesli Arama'}</span></span>
                    <div class="dm-call-controls">
                        <button type="button" class="m3-icon-btn sm ${st.userMuted ? 'active' : ''}" onclick="ZaynoraDMCall.toggleMute()" title="${st.userMuted ? 'Mikrofonu Aç' : 'Sustur'}"><span class="ms-icon">${st.userMuted ? 'mic_off' : 'mic'}</span></button>
                        <button type="button" class="m3-icon-btn sm ${st.deafened ? 'active' : ''}" onclick="ZaynoraDMCall.toggleDeafen()" title="${st.deafened ? 'Sesi Aç' : 'Sağırlaştır'}"><span class="ms-icon">${st.deafened ? 'headset_off' : 'headset_mic'}</span></button>
                        <button type="button" class="m3-icon-btn sm ${st.screenSharing ? 'active' : ''}" onclick="ZaynoraDMCall.toggleScreenShare()" title="Ekran Paylaş"><span class="ms-icon">${st.screenSharing ? 'stop_screen_share' : 'screen_share'}</span></button>
                        <button type="button" class="m3-icon-btn sm" style="background:rgba(239,68,68,.2);color:#f87171;" onclick="ZaynoraDMCall.leaveCall()" title="Aramayı Sonlandır"><span class="ms-icon">call_end</span></button>
                    </div>
                </div>
                ${activeScreen ? `<div class="dm-call-screen-wrap" ${isRemoteScr ? `oncontextmenu="ZaynoraVoiceVolumes.openStreamContextMenu(event,'${esc(st.peer)}','@${esc(st.peer)} · Ekran Yayını',true)"` : ''}><video id="dmCallScreenVid" autoplay playsinline ${!isRemoteScr ? 'muted' : ''}></video><button type="button" class="m3-icon-btn xs dm-call-fs" onclick="document.getElementById('dmCallScreenVid')?.requestFullscreen?.()"><span class="ms-icon">fullscreen</span></button></div>` : ''}
                <div class="dm-call-tiles">${tiles}</div>
            </div>`;
        if (activeScreen) {
            const v = document.getElementById('dmCallScreenVid');
            if (v) { v.srcObject = activeScreen; applyStreamAudio(); v.play().catch(() => { }); }
        }
    }

    function renderSidebarBanner() {
        const el = document.getElementById('voiceStatusBar');
        if (!el || window.ZaynoraVoice?.state?.activeChannelId) return;
        if (!st.activeKey) { el.classList.add('hidden'); el.innerHTML = ''; return; }
        el.classList.remove('hidden');
        el.innerHTML = `
            <div class="voice-sb-top">
                <div class="voice-sb-live" style="cursor:pointer;" onclick="ZaynoraRoomsDM.openDMWith('${esc(st.peer)}')"><span class="live-dot-mini"></span><span>Özel Arama</span></div>
                <span class="voice-sb-sub" style="margin-left:auto;">@${esc(st.peer)}</span>
            </div>
            <div class="voice-sb-bottom">
                <div class="voice-sb-actions">
                    <button class="m3-icon-btn ${st.screenSharing ? 'active' : ''}" onclick="ZaynoraDMCall.toggleScreenShare()" title="Ekran Paylaş"><span class="ms-icon">${st.screenSharing ? 'stop_screen_share' : 'screen_share'}</span></button>
                    <button class="m3-icon-btn ${st.userMuted ? 'active' : ''}" onclick="ZaynoraDMCall.toggleMute()" title="Mikrofon"><span class="ms-icon">${st.userMuted ? 'mic_off' : 'mic'}</span></button>
                    <button class="m3-icon-btn ${st.deafened ? 'active' : ''}" onclick="ZaynoraDMCall.toggleDeafen()" title="Sağırlaştır"><span class="ms-icon">${st.deafened ? 'headset_off' : 'headset_mic'}</span></button>
                    <button class="m3-icon-btn" onclick="ZaynoraDMCall.leaveCall()" style="color:var(--md-dnd);" title="Kapat"><span class="ms-icon">call_end</span></button>
                </div>
            </div>`;
    }

    return {
        state: st, startCall, acceptIncoming, declineIncoming, leaveCall,
        toggleMute, toggleDeafen, togglePeerMute, toggleScreenShare, startScreenShare, stopScreenShare,
        applyStreamAudio, syncMicTrack,
        handleRingEvent, handleRosterEvent, handleEndedEvent, handleSignalEvent,
        renderStage
    };
})();
