/* ============================================================
   ZAYNORA Self-Hosted STUN/TURN WebRTC Voice + Screen Share
   - Fetches STUN/TURN credentials from /api/rtc/ice-servers
   - Perfect Negotiation P2P Mesh (clean mid-call screen share & rejoin)
   - Synthesized Web Audio Join/Leave/Mute/Deafen/Screen cues
   - Working Instant Mute, Deafen, Leave & Screen Share
   ============================================================ */

(function () {
    const state = {
        activeChannelId: 0,
        activeCommunityId: 0,
        activeChannelName: '',
        activeCommunityName: '',
        sessionId: '',
        busy: false,
        userMuted: false,
        muted: false,
        deafened: false,
        mutedBeforeDeafen: false,
        listenOnly: false,
        screenSharing: false,
        screenMeta: null,
        localStream: null,
        screenStream: null,
        iceServers: null,
        peers: new Map(),
        remoteScreens: new Map(), // username -> { stream, meta, hasAudio }
        screenAudioPrefs: new Map(), // username -> { muted, volume }
        knownRoster: new Set(),
        localMutedPeers: new Set(),
        speakingPeers: new Set(),
        audioCtx: null,
        localAnalyser: null,
        meterTimer: 0
    };

    const esc = (s) => M3UI.escapeHtml(s);

    function getAudioRack() {
        let rack = document.getElementById('rtcAudioRack');
        if (!rack) {
            rack = document.createElement('div');
            rack.id = 'rtcAudioRack';
            rack.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;';
            document.body.appendChild(rack);
        }
        return rack;
    }

    function unlockRemoteAudio() {
        if (state.audioCtx && state.audioCtx.state === 'suspended') state.audioCtx.resume().catch(() => {});
        state.peers.forEach((p) => { if (p.audioEl && p.audioEl.paused && p.audioEl.srcObject) p.audioEl.play().catch(() => {}); });
    }
    window.addEventListener('pointerdown', unlockRemoteAudio, { passive: true });
    window.addEventListener('keydown', unlockRemoteAudio, { passive: true });

    function ensureAudioContext() {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        if (!state.audioCtx) state.audioCtx = new AC();
        if (state.audioCtx.state === 'suspended') state.audioCtx.resume().catch(() => {});
        return state.audioCtx;
    }

    function playCue(kind) {
        try {
            const ctx = ensureAudioContext();
            if (!ctx) return;
            const now = ctx.currentTime;
            const seq = {
                join: [[523.25, 0, 0.09], [659.25, 0.08, 0.13]],
                leave: [[493.88, 0, 0.09], [369.99, 0.08, 0.14]],
                mute: [[340, 0, 0.08]],
                unmute: [[480, 0, 0.08]],
                deafen: [[280, 0, 0.09], [220, 0.07, 0.11]],
                undeafen: [[420, 0, 0.08], [560, 0.07, 0.10]],
                share_on: [[587.33, 0, 0.08], [783.99, 0.07, 0.12]],
                share_off: [[523.25, 0, 0.09]],
                notify: [[587.33, 0, 0.14], [880.00, 0.085, 0.22]]
            }[kind];
            if (!seq) return;
            const peakGain = kind === 'notify' ? 0.055 : 0.08;
            seq.forEach(([freq, offset, dur]) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, now + offset);
                gain.gain.setValueAtTime(0.0001, now + offset);
                gain.gain.exponentialRampToValueAtTime(peakGain, now + offset + 0.018);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now + offset);
                osc.stop(now + offset + dur + 0.03);
            });
        } catch (_) {}
    }

    let lastNotifSoundAt = 0;
    function isNotifSoundEnabled() {
        return localStorage.getItem('zaynora_notif_sound_v1') !== '0';
    }
    function setNotifSoundEnabled(enabled) {
        try { localStorage.setItem('zaynora_notif_sound_v1', enabled ? '1' : '0'); } catch (_) {}
    }
    function playNotificationSound(forcePreview = false) {
        if (!forcePreview) {
            if (!isNotifSoundEnabled()) return;
            if (window.ZaynoraEmbeds?.state?.notifEnabled === false) return;
            const me = window.App?.state?.me;
            if (!me) return;
            const st = String(me.status || me.preferred_status || 'online').toLowerCase();
            // Only play when status is strictly 'online' (never on 'dnd' / rahatsız etmeyin)
            if (st !== 'online') return;
            const now = Date.now();
            if (now - lastNotifSoundAt < 450) return;
            lastNotifSoundAt = now;
        }
        playCue('notify');
    }

    function getActiveVoiceDetail() {
        const d = window.ZaynoraCommunities?.state?.activeDetail;
        if (d && Number(d.community?.id) === Number(state.activeCommunityId)) return d;
        return null;
    }
    function canSpeakActive() {
        if (!state.activeChannelId) return true;
        const d = getActiveVoiceDetail();
        if (!d || !window.ZaynoraCommRoles?.canSpeakVoice) return true;
        return window.ZaynoraCommRoles.canSpeakVoice(d, state.activeChannelId);
    }
    function canScreenShareActive() {
        if (!state.activeChannelId) return true;
        const d = getActiveVoiceDetail();
        if (!d || !window.ZaynoraCommRoles?.canScreenShareVoice) return true;
        return window.ZaynoraCommRoles.canScreenShareVoice(d, state.activeChannelId);
    }

    let iceLoadedAt = 0;
    async function loadIceServers(force = false) {
        if (state.iceServers && !force && (Date.now() - iceLoadedAt) < 300000) return state.iceServers;
        try {
            const res = await window.App.api('/api/rtc/ice-servers');
            if (Array.isArray(res?.ice_servers) && res.ice_servers.length) {
                state.iceServers = res.ice_servers;
                iceLoadedAt = Date.now();
                return state.iceServers;
            }
        } catch (_) {}
        state.iceServers = state.iceServers || [{ urls: ['stun:stun.l.google.com:19302'] }];
        return state.iceServers;
    }

    function createAnalyserForStream(stream) {
        try {
            const ctx = ensureAudioContext();
            if (!ctx || !stream || !stream.getAudioTracks().length) return null;
            const src = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            src.connect(analyser);
            return analyser;
        } catch (_) { return null; }
    }

    function readAnalyserLevel(analyser) {
        if (!analyser) return 0;
        const arr = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(arr);
        let sum = 0;
        for (let i = 0; i < arr.length; i++) sum += arr[i];
        return sum / (arr.length || 1);
    }

    function startMeterLoop() {
        if (state.meterTimer) return;
        state.meterTimer = setInterval(() => {
            if (!state.activeChannelId) return;
            const next = new Set();
            const me = window.App.state.me?.username;
            if (me && effectiveMicOpen() && ((isPttMode() && pttActive) || (state.localAnalyser && readAnalyserLevel(state.localAnalyser) > 12))) {
                next.add(me);
            }
            state.peers.forEach((p, uname) => {
                if (!state.deafened && !state.serverDeafened && p.analyser && readAnalyserLevel(p.analyser) > 12) next.add(uname);
            });
            let changed = next.size !== state.speakingPeers.size;
            if (!changed) next.forEach((u) => { if (!state.speakingPeers.has(u)) changed = true; });
            if (changed) {
                state.speakingPeers = next;
                syncSpeakingDomNow();
            }
        }, 120);
    }

    function syncSpeakingDomNow() {
        document.querySelectorAll('[data-voice-peer]').forEach((el) => {
            const u = el.getAttribute('data-voice-peer');
            el.classList.toggle('is-speaking', state.speakingPeers.has(u) || Boolean(window.ZaynoraVoiceBot?.isBotSpeaking?.(u)));
        });
    }

    async function sendSignal(to, signal) {
        if (!state.activeChannelId || !to) return;
        try {
            await window.App.api('/api/rtc/signal', {
                method: 'POST',
                body: JSON.stringify({ to, channel_id: state.activeChannelId, signal: { ...signal, sid: state.sessionId } })
            });
        } catch (_) {}
    }

    function closePeer(username) {
        const entry = state.peers.get(username);
        if (!entry) return;
        if (entry.failTimer) { clearTimeout(entry.failTimer); entry.failTimer = 0; }
        window.ZaynoraVoiceVolumes?.detachPeerAudio?.(username);
        try { entry.pc.close(); } catch (_) {}
        if (entry.audioEl) {
            try { entry.audioEl.pause(); entry.audioEl.srcObject = null; entry.audioEl.remove(); } catch (_) {}
        }
        state.peers.delete(username);
        state.speakingPeers.delete(username);
        if (state.remoteScreens.delete(username)) {
            window.ZaynoraCommunities?.onScreenStreamsChanged?.();
        }
    }

    function createPeerConnection(peerUsername) {
        closePeer(peerUsername);
        const me = window.App.state.me?.username || '';
        const pc = new RTCPeerConnection({ iceServers: state.iceServers || [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }], iceCandidatePoolSize: 4 });
        const entry = {
            pc, polite: me < peerUsername, makingOffer: false, ignoreOffer: false,
            peerSid: '', pendingIce: [], audioEl: null, analyser: null,
            remoteAudioStream: new MediaStream(), screenSenders: [], failTimer: 0
        };
        state.peers.set(peerUsername, entry);

        if (state.localStream) {
            state.localStream.getAudioTracks().forEach((tr) => {
                tr.enabled = effectiveMicOpen();
                pc.addTrack(tr, state.localStream);
            });
        } else if (typeof pc.addTransceiver === 'function') {
            pc.addTransceiver('audio', { direction: 'recvonly' });
        }
        if (state.screenStream) {
            state.screenStream.getTracks().forEach((tr) => { entry.screenSenders.push(pc.addTrack(tr, state.screenStream)); });
        }

        const sendOffer = async () => {
            if (!state.activeChannelId || entry.makingOffer || state.peers.get(peerUsername) !== entry) return;
            if (pc.signalingState !== 'stable') return;
            try {
                entry.makingOffer = true;
                await pc.setLocalDescription();
                await sendSignal(peerUsername, {
                    type: 'description', description: pc.localDescription,
                    screenStreamId: state.screenStream?.id || '', screenMeta: state.screenMeta || null
                });
            } catch (_) {
            } finally { entry.makingOffer = false; }
        };
        entry.sendOffer = sendOffer;
        pc.onnegotiationneeded = () => {
            // Avoid initial glare: impolite peer (me > peer) waits for polite peer's initial offer unless already connected
            if (!entry.polite && !pc.remoteDescription) return;
            queueMicrotask(sendOffer);
        };
        pc.onicecandidate = (ev) => {
            if (ev.candidate) sendSignal(peerUsername, { type: 'ice', candidate: ev.candidate });
        };
        const handleConnHealth = () => {
            const st = pc.iceConnectionState;
            if (st === 'connected' || st === 'completed') {
                if (entry.failTimer) { clearTimeout(entry.failTimer); entry.failTimer = 0; }
                if (entry.audioEl && entry.audioEl.paused) entry.audioEl.play().catch(() => {});
                return;
            }
            if (st === 'failed' || st === 'disconnected') {
                try { pc.restartIce?.(); } catch (_) {}
                if (!entry.failTimer) {
                    entry.failTimer = setTimeout(() => {
                        entry.failTimer = 0;
                        if (state.activeChannelId && state.peers.get(peerUsername) === entry && (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected')) {
                            const fresh = createPeerConnection(peerUsername);
                            sendSignal(peerUsername, { type: 'hello' });
                            if (fresh.polite) fresh.sendOffer();
                        }
                    }, 3500);
                }
            }
        };
        pc.oniceconnectionstatechange = handleConnHealth;
        pc.onconnectionstatechange = handleConnHealth;

        pc.ontrack = (ev) => {
            const tr = ev.track;
            const stream = ev.streams?.[0];
            const isScreen = tr.kind === 'video'
                || (stream && entry.remoteScreenStreamId && stream.id === entry.remoteScreenStreamId)
                || (stream && stream.getVideoTracks().length > 0);
            if (isScreen) {
                let rec = state.remoteScreens.get(peerUsername);
                if (!rec) {
                    rec = { stream: stream || new MediaStream([tr]), meta: entry.remoteScreenMeta || null, hasAudio: false };
                    state.remoteScreens.set(peerUsername, rec);
                } else {
                    if (stream && rec.stream !== stream && tr.kind === 'video') rec.stream = stream;
                    if (!rec.stream.getTracks().some((x) => x.id === tr.id)) rec.stream.addTrack(tr);
                    if (entry.remoteScreenMeta) rec.meta = entry.remoteScreenMeta;
                }
                rec.hasAudio = rec.stream.getAudioTracks().length > 0;
                window.ZaynoraCommunities?.onScreenStreamsChanged?.();
                if (tr.kind === 'video') tr.onended = () => { state.remoteScreens.delete(peerUsername); window.ZaynoraCommunities?.onScreenStreamsChanged?.(); };
                return;
            }
            if (tr.kind === 'audio') {
                if (!entry.remoteAudioStream.getTracks().some((x) => x.id === tr.id)) entry.remoteAudioStream.addTrack(tr);
                const playStream = (stream && stream.getAudioTracks().length) ? stream : entry.remoteAudioStream;
                if (!entry.audioEl) {
                    const audio = document.createElement('audio');
                    audio.autoplay = true;
                    audio.playsInline = true;
                    audio.volume = 1.0;
                    getAudioRack().appendChild(audio);
                    entry.audioEl = audio;
                }
                entry.audioEl.srcObject = playStream;
                const prefs = window.ZaynoraVoicePrefs?.load?.();
                if (prefs?.outputDeviceId && prefs.outputDeviceId !== 'default' && typeof entry.audioEl.setSinkId === 'function') {
                    entry.audioEl.setSinkId(prefs.outputDeviceId).catch(() => {});
                }
                entry.audioEl.play().catch(() => {});
                if (window.ZaynoraVoiceVolumes?.attachPeerAudio) {
                    window.ZaynoraVoiceVolumes.attachPeerAudio(peerUsername, playStream, entry.audioEl, () => state.deafened || state.serverDeafened || state.localMutedPeers.has(peerUsername));
                } else {
                    entry.audioEl.muted = state.deafened || state.serverDeafened || state.localMutedPeers.has(peerUsername);
                }
                entry.analyser = createAnalyserForStream(new MediaStream([tr]));
            }
        };
        return entry;
    }

    async function handleSignal(payload) {
        const { from, channel_id, signal } = payload || {};
        if (!from || !signal || channel_id !== state.activeChannelId) return;
        const me = window.App.state.me?.username;
        if (!me || from === me) return;

        if (signal.type === 'bye') { closePeer(from); return; }
        if (signal.type === 'screen_stop') {
            if (state.remoteScreens.delete(from)) window.ZaynoraCommunities?.onScreenStreamsChanged?.();
            return;
        }
        if (signal.type === 'hello') {
            const cur = state.peers.get(from);
            if (!cur || !signal.sid || cur.peerSid !== signal.sid) {
                const fresh = createPeerConnection(from);
                if (signal.sid) fresh.peerSid = signal.sid;
                if (fresh.polite) fresh.sendOffer();
            }
            return;
        }

        let entry = state.peers.get(from);
        if (!entry || (signal.sid && entry.peerSid && entry.peerSid !== signal.sid)) {
            entry = createPeerConnection(from);
        }
        if (signal.sid) entry.peerSid = signal.sid;
        if (signal.screenStreamId !== undefined) entry.remoteScreenStreamId = signal.screenStreamId;
        if (signal.screenMeta !== undefined) entry.remoteScreenMeta = signal.screenMeta;
        const pc = entry.pc;

        try {
            const desc = signal.description || (signal.sdp ? { type: signal.type, sdp: signal.sdp } : null);
            if (desc) {
                const offerCollision = desc.type === 'offer' && (entry.makingOffer || pc.signalingState !== 'stable');
                entry.ignoreOffer = !entry.polite && offerCollision;
                if (entry.ignoreOffer) return;
                if (offerCollision && pc.signalingState !== 'stable') {
                    await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
                }
                await pc.setRemoteDescription(new RTCSessionDescription(desc));
                while (entry.pendingIce.length) {
                    await pc.addIceCandidate(entry.pendingIce.shift()).catch(() => {});
                }
                if (desc.type === 'offer') {
                    await pc.setLocalDescription();
                    await sendSignal(from, {
                        type: 'description', description: pc.localDescription,
                        screenStreamId: state.screenStream?.id || '', screenMeta: state.screenMeta || null
                    });
                }
            } else if (signal.type === 'ice' && signal.candidate) {
                const cand = new RTCIceCandidate(signal.candidate);
                if (pc.remoteDescription && pc.remoteDescription.type) await pc.addIceCandidate(cand).catch(() => {});
                else entry.pendingIce.push(cand);
            }
        } catch (_) {}
    }

    function syncMeshWithRoster(participants, isJoin = false) {
        if (!state.activeChannelId) return;
        const me = window.App.state.me?.username;
        const allOthers = new Set((participants || []).filter((p) => p.username && p.username !== me).map((p) => p.username));
        const validPeers = new Set((participants || []).filter((p) => p.username && p.username !== me && !p.is_bot).map((p) => p.username));
        let joinedAny = false, leftAny = false;
        allOthers.forEach((u) => { if (!state.knownRoster.has(u)) joinedAny = true; });
        state.knownRoster.forEach((u) => { if (!allOthers.has(u)) leftAny = true; });
        if (joinedAny) playCue('join');
        if (leftAny) playCue('leave');
        state.knownRoster = new Set(allOthers);

        Array.from(state.peers.keys()).forEach((uname) => { if (!validPeers.has(uname)) closePeer(uname); });
        validPeers.forEach((uname) => {
            if (!state.peers.has(uname)) {
                const entry = createPeerConnection(uname);
                if (isJoin) sendSignal(uname, { type: 'hello' });
                if (entry.polite) queueMicrotask(() => entry.sendOffer());
            } else if (isJoin) {
                sendSignal(uname, { type: 'hello' });
            }
        });
    }

    async function joinChannel(community, channel) {
        if (state.busy) return;
        if (!window.App.state.me) { window.App.openAuthModal('login'); return; }
        if (state.activeChannelId === channel.id) return;
        state.busy = true;
        try {
            if (state.activeChannelId) await leave(true);
            await loadIceServers(false);

            if (window.ZaynoraDMCall?.state?.activeKey) await window.ZaynoraDMCall.leaveCall(true);
            state.listenOnly = false;
            state.localStream = null;
            state.userMuted = false;
            state.muted = false;
            state.deafened = false;
            state.serverMuted = false;
            state.serverDeafened = false;
            pttActive = false;
            state.mutedBeforeDeafen = false;
            state.screenSharing = false;
            state.knownRoster = new Set();
            state.sessionId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

            if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
                try {
                    const prefs = window.ZaynoraVoicePrefs?.load?.() || {};
                    const audioOpts = {
                        echoCancellation: prefs.echoCancellation !== false,
                        noiseSuppression: prefs.noiseSuppression !== false,
                        autoGainControl: true
                    };
                    if (prefs.inputDeviceId && prefs.inputDeviceId !== 'default') {
                        audioOpts.deviceId = { ideal: prefs.inputDeviceId };
                    }
                    state.localStream = await navigator.mediaDevices.getUserMedia({ audio: audioOpts });
                    state.localAnalyser = createAnalyserForStream(state.localStream);
                    const startOpen = effectiveMicOpen();
                    state.muted = isHardMuted();
                    setMicTrackEnabled(startOpen);
                } catch (_) {
                    state.listenOnly = true;
                    state.userMuted = true;
                    state.muted = true;
                    M3UI.showToast({ title: 'Dinleyici Modu', body: 'Mikrofon erişimi yok veya reddedildi; dinlemeye devam edebilirsin.', icon: 'hearing' });
                }
            } else {
                state.listenOnly = true;
                state.muted = true;
            }

            const activeDetail = window.ZaynoraCommunities?.state?.activeDetail;
            const sameCommDetail = activeDetail && Number(activeDetail.community?.id) === Number(community.id) ? activeDetail : null;
            if (sameCommDetail && window.ZaynoraCommRoles?.canConnectInChannel && !window.ZaynoraCommRoles.canConnectInChannel(sameCommDetail, channel.id)) {
                M3UI.showToast({ title: 'Bağlanma İzni Yok', body: 'Bu sesli kanala katılma yetkin bulunmuyor.', icon: 'lock' });
                cleanupMediaOnly();
                return;
            }
            const canSpeakHere = !sameCommDetail || !window.ZaynoraCommRoles?.canSpeakVoice || window.ZaynoraCommRoles.canSpeakVoice(sameCommDetail, channel.id);
            if (!canSpeakHere) {
                state.muted = true;
                state.userMuted = true;
                setMicTrackEnabled(false);
            }

            const res = await window.App.api('/api/rtc/voice/join', {
                method: 'POST',
                body: JSON.stringify({ channel_id: channel.id, muted: state.muted, deafened: state.deafened })
            });
            state.activeChannelId = channel.id;
            state.activeCommunityId = res.community_id || community.id;
            state.activeChannelName = channel.name;
            state.activeCommunityName = community.name;

            const me = window.App.state.me.username;
            state.knownRoster = new Set((res.participants || []).map((p) => p.username).filter((u) => u && u !== me));

            startMeterLoop();
            playCue('join');
            renderSidebarBar();
            window.ZaynoraVoiceBot?.onJoinChannel?.(Array.isArray(res.voice_audios) && res.voice_audios.length ? res.voice_audios : (res.voice_audio || null));
            window.ZaynoraCommunities?.onVoiceRoster?.({
                community_id: state.activeCommunityId,
                channel_id: state.activeChannelId,
                participants: res.participants || []
            });
            syncMeshWithRoster(res.participants || [], true);
            M3UI.showToast({ title: 'Sese bağlandı', body: `${community.name} · ${channel.name}`, icon: 'record_voice_over' });
        } catch (err) {
            cleanupMediaOnly();
            M3UI.showToast({ title: 'Sesli Bağlantı Hatası', body: err.message, icon: 'error' });
        } finally {
            state.busy = false;
        }
    }

    function stopScreenTracksOnly() {
        if (state.screenStream) {
            state.screenStream.getTracks().forEach((t) => t.stop());
            state.screenStream = null;
        }
        state.screenSharing = false;
        state.screenMeta = null;
        state.peers.forEach((entry) => {
            (entry.screenSenders || []).forEach((s) => {
                try { entry.pc.removeTrack(s); } catch (_) {}
            });
            entry.screenSenders = [];
        });
    }

    function cleanupMediaOnly() {
        stopScreenTracksOnly();
        Array.from(state.peers.keys()).forEach((u) => closePeer(u));
        if (state.localStream) {
            state.localStream.getTracks().forEach((t) => t.stop());
            state.localStream = null;
        }
        state.localAnalyser = null;
        state.remoteScreens.clear(); state.knownRoster.clear(); state.speakingPeers.clear();
        window.ZaynoraVoiceBot?.onLeaveChannel?.();
        if (state.meterTimer) { clearInterval(state.meterTimer); state.meterTimer = 0; }
        state.activeChannelId = 0; state.activeCommunityId = 0; state.activeChannelName = ''; state.activeCommunityName = '';
        state.userMuted = false; state.muted = false; state.deafened = false; state.serverMuted = false; state.serverDeafened = false;
        pttActive = false;
        renderSidebarBar();
    }

    async function leave(silent = false) {
        const prevCommId = state.activeCommunityId;
        const prevChId = state.activeChannelId;
        const peersToNotify = Array.from(state.peers.keys());
        await Promise.all(peersToNotify.map((u) => sendSignal(u, { type: 'bye' })));
        cleanupMediaOnly();
        if (!silent && prevChId > 0) playCue('leave');
        window.ZaynoraCommunities?.onVoiceStateChanged?.();
        window.ZaynoraCommunities?.onScreenStreamsChanged?.();
        try {
            const res = await window.App.api('/api/rtc/voice/leave', { method: 'POST', body: '{}' });
            const chId = res.channel_id || prevChId;
            if (chId > 0) {
                window.ZaynoraCommunities?.onVoiceRoster?.({
                    community_id: res.community_id || prevCommId,
                    channel_id: chId,
                    participants: res.participants || []
                });
            }
        } catch (_) {}
        if (!silent && prevChId > 0) M3UI.showToast({ title: 'Sesli kanaldan ayrıldın', icon: 'call_end' });
    }

    async function pushVoiceState() {
        const micOpen = effectiveMicOpen();
        const effMuted = isHardMuted();
        const effDeaf = state.deafened || state.serverDeafened;
        state.muted = effMuted;
        setMicTrackEnabled(micOpen);
        state.peers.forEach((p, uname) => { if (p.audioEl && !window.ZaynoraVoiceVolumes) p.audioEl.muted = effDeaf || state.localMutedPeers.has(uname); });
        window.ZaynoraVoiceVolumes?.refreshAllPeers?.();
        document.querySelectorAll('#commScreenStage .screen-tile[data-screen-key]').forEach((tile) => {
            const key = tile.getAttribute('data-screen-key');
            if (!key || key === 'self') return;
            const pref = state.screenAudioPrefs.get(key) || { muted: false, volume: 0.85 };
            const vid = tile.querySelector('video');
            if (vid) vid.muted = effDeaf || pref.muted;
        });
        renderSidebarBar();
        window.ZaynoraVoiceBot?.onDeafenChanged?.(effDeaf);
        window.ZaynoraCommunities?.onVoiceStateChanged?.();

        if (!state.activeChannelId) return;
        try {
            const res = await window.App.api('/api/rtc/voice/state', {
                method: 'POST',
                body: JSON.stringify({ muted: effMuted, deafened: effDeaf, screen_sharing: state.screenSharing })
            });
            if (res.channel_id) {
                window.ZaynoraCommunities?.onVoiceRoster?.({
                    community_id: res.community_id,
                    channel_id: res.channel_id,
                    participants: res.participants || []
                });
            }
        } catch (_) {}
    }

    function handleVoiceModerated(data) {
        if (!data || !state.activeChannelId) return;
        if (data.server_muted !== undefined && data.server_muted !== null) {
            state.serverMuted = Boolean(data.server_muted);
            if (state.serverMuted) pttActive = false;
            M3UI.showToast({
                title: state.serverMuted ? 'Sunucuda Susturuldun' : 'Sunucu Susturman Kaldırıldı',
                body: data.by ? `Yetkili: @${data.by}` : '',
                icon: state.serverMuted ? 'mic_off' : 'mic'
            });
        }
        if (data.server_deafened !== undefined && data.server_deafened !== null) {
            state.serverDeafened = Boolean(data.server_deafened);
            M3UI.showToast({
                title: state.serverDeafened ? 'Sunucuda Hoparlörün Kapatıldı' : 'Sunucu Sağırlaştırman Kaldırıldı',
                body: data.by ? `Yetkili: @${data.by}` : '',
                icon: state.serverDeafened ? 'headset_off' : 'headset_mic'
            });
        }
        pushVoiceState();
    }

    function toggleMute() {
        if (!canSpeakActive()) {
            state.userMuted = true;
            setMicTrackEnabled(false);
            return;
        }
        if (state.serverMuted) {
            M3UI.showToast({ title: 'Sunucuda susturuldun', body: 'Yetkili susturmayı kaldırana kadar mikrofonu açamazsın.', icon: 'mic_off' });
            return;
        }
        if (state.listenOnly) {
            M3UI.showToast({ title: 'Mikrofon bulunamadı', body: 'Şu anda yalnızca dinleyici modundasın.', icon: 'mic_off' });
            return;
        }
        state.userMuted = !state.userMuted;
        if (state.userMuted) {
            pttActive = false;
            const me = window.App.state.me?.username;
            if (me) { state.speakingPeers.delete(me); syncSpeakingDomNow(); }
        }
        playCue(state.userMuted ? 'mute' : 'unmute');
        pushVoiceState();
    }

    function toggleDeafen() {
        if (state.serverDeafened) {
            M3UI.showToast({ title: 'Sunucuda sağırlaştırıldın', body: 'Yetkili kaldırana kadar hoparlörü açamazsın.', icon: 'headset_off' });
            return;
        }
        state.deafened = !state.deafened;
        playCue(state.deafened ? 'deafen' : 'undeafen');
        pushVoiceState();
    }

    async function stopScreenShare() {
        if (!state.screenSharing && !state.screenStream) return;
        const peerNames = Array.from(state.peers.keys());
        peerNames.forEach((u) => { sendSignal(u, { type: 'screen_stop' }); });
        stopScreenTracksOnly();
        playCue('share_off');
        window.ZaynoraCommunities?.onScreenStreamsChanged?.();
        await pushVoiceState();
    }

    async function startScreenShare(opts = {}) {
        if (!state.activeChannelId) {
            M3UI.showToast({ title: 'Önce bir sesli kanala katıl', icon: 'screen_share' });
            return;
        }
        if (state.screenSharing) await stopScreenShare();
        if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
            M3UI.showToast({ title: 'Desteklenmiyor', body: 'Tarayıcınız ekran paylaşımını desteklemiyor.', icon: 'error' });
            return;
        }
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
                stream.getAudioTracks().forEach((tr) => {
                    tr.stop();
                    stream.removeTrack(tr);
                });
            }

            const vTrack = stream.getVideoTracks()[0];
            if (vTrack?.applyConstraints) {
                vTrack.applyConstraints({ width: { ideal: width }, height: { ideal: height }, frameRate: { ideal: fps, max: fps } }).catch(() => {});
            }
            if (vTrack) {
                vTrack.onended = () => {
                    if (state.screenSharing) stopScreenShare();
                };
            }

            state.screenStream = stream;
            state.screenSharing = true;
            state.screenMeta = {
                height,
                fps,
                withAudio: stream.getAudioTracks().length > 0,
                audioMuted: false,
                streamId: stream.id
            };

            state.peers.forEach((entry) => {
                entry.screenSenders = stream.getTracks().map((tr) => {
                    const sender = entry.pc.addTrack(tr, stream);
                    if (tr.kind === 'video' && sender?.getParameters && sender?.setParameters) {
                        try {
                            const params = sender.getParameters() || {};
                            params.encodings = params.encodings?.length ? params.encodings : [{}];
                            params.encodings[0].maxBitrate = maxBitrate;
                            params.encodings[0].maxFramerate = fps;
                            sender.setParameters(params).catch(() => {});
                        } catch (_) {}
                    }
                    return sender;
                });
            });

            playCue('share_on');
            window.ZaynoraCommunities?.onScreenStreamsChanged?.();
            await pushVoiceState();
            M3UI.showToast({
                title: 'Ekran paylaşımı başlatıldı',
                body: `${height}p · ${fps}fps · ${state.screenMeta.withAudio ? 'Sesli' : 'Sessiz'}`,
                icon: 'screen_share'
            });
        } catch (err) {
            if (err?.name !== 'NotAllowedError' && err?.name !== 'AbortError') {
                M3UI.showToast({ title: 'Ekran Paylaşılamadı', body: err.message, icon: 'error' });
            }
        }
    }

    function onScreenShareButtonClick() {
        if (!state.activeChannelId) {
            M3UI.showToast({ title: 'Önce bir sesli kanala katıl', icon: 'screen_share' });
            return;
        }
        if (state.screenSharing) {
            stopScreenShare();
            return;
        }
        if (!state.screenSharing && !canScreenShareActive()) {
            return;
        }
        if (window.ZaynoraCommunityAdmin?.openScreenShareModal) {
            window.ZaynoraCommunityAdmin.openScreenShareModal();
        } else {
            startScreenShare({});
        }
    }

    function toggleOwnScreenAudio() {
        if (!state.screenStream || !state.screenMeta?.withAudio) return;
        state.screenMeta.audioMuted = !state.screenMeta.audioMuted;
        const en = !state.screenMeta.audioMuted;
        state.screenStream.getAudioTracks().forEach((tr) => { tr.enabled = en; });
        const btn = document.querySelector('#commScreenStage .screen-tile[data-screen-key="self"] .screen-own-audio-btn .ms-icon');
        if (btn) btn.textContent = state.screenMeta.audioMuted ? 'volume_off' : 'volume_up';
    }

    function toggleScreenAudioMute(uname) {
        const cur = window.ZaynoraVoiceVolumes?.getStreamPref?.(uname) || state.screenAudioPrefs.get(uname) || { muted: false, volume: 0.85, pct: 85 };
        const nextMuted = !cur.muted;
        const saved = window.ZaynoraVoiceVolumes?.saveStreamPref?.(uname, cur.pct ?? Math.round(cur.volume * 100), nextMuted) || { muted: nextMuted, volume: cur.volume };
        state.screenAudioPrefs.set(uname, saved);
        const tile = document.querySelector(`#commScreenStage .screen-tile[data-screen-key="${CSS.escape(uname)}"]`);
        if (!tile) return;
        const vid = tile.querySelector('video');
        if (vid) {
            vid.muted = state.deafened || saved.muted;
            vid.volume = saved.volume;
        }
        const ico = tile.querySelector('.screen-audio-btn .ms-icon');
        if (ico) ico.textContent = (saved.muted || saved.volume === 0) ? 'volume_off' : 'volume_up';
    }

    function setScreenAudioVolume(uname, val) {
        const pct = Math.max(0, Math.min(100, Math.round(Number(val))));
        const saved = window.ZaynoraVoiceVolumes?.saveStreamPref?.(uname, pct, pct === 0) || { muted: pct === 0, volume: pct / 100 };
        state.screenAudioPrefs.set(uname, saved);
        const tile = document.querySelector(`#commScreenStage .screen-tile[data-screen-key="${CSS.escape(uname)}"]`);
        if (!tile) return;
        const vid = tile.querySelector('video');
        if (vid) {
            vid.volume = saved.volume;
            vid.muted = state.deafened || saved.muted;
        }
        const sl = tile.querySelector('.screen-vol-slider');
        if (sl && Number(sl.value) !== pct) sl.value = String(pct);
        const ico = tile.querySelector('.screen-audio-btn .ms-icon');
        if (ico) ico.textContent = (saved.muted || saved.volume === 0) ? 'volume_off' : 'volume_up';
    }

    function mountScreenStreams(container) {
        if (!container) return;
        const entries = [];
        if (state.screenStream && window.App.state.me) {
            entries.push({
                key: 'self',
                label: `${window.App.state.me.display_name || window.App.state.me.username} (Senin Ekranın)`,
                stream: state.screenStream,
                meta: state.screenMeta,
                hasAudio: Boolean(state.screenMeta?.withAudio),
                isSelf: true,
                muted: true,
                volume: 0
            });
        }
        state.remoteScreens.forEach((rec, uname) => {
            const u = (window.App.state.users || []).find((x) => x.username === uname);
            const pref = window.ZaynoraVoiceVolumes?.getStreamPref?.(uname) || state.screenAudioPrefs.get(uname) || { muted: false, volume: 0.85 };
            state.screenAudioPrefs.set(uname, pref);
            entries.push({
                key: uname,
                label: `${u?.display_name || uname} · Ekran Paylaşımı`,
                stream: rec.stream,
                meta: rec.meta,
                hasAudio: rec.hasAudio,
                isSelf: false,
                muted: state.deafened || pref.muted,
                prefMuted: pref.muted,
                volume: pref.volume
            });
        });
        container.classList.toggle('hidden', entries.length === 0);
        if (!entries.length) { container.innerHTML = ''; return; }

        container.innerHTML = entries.map((e) => {
            const qBadge = e.meta?.height ? `<span class="screen-quality-pill">${e.meta.height}p · ${e.meta.fps || 30}fps</span>` : '';
            const controls = e.isSelf ? `
                ${e.hasAudio ? `<button class="m3-icon-btn xs screen-own-audio-btn" onclick="ZaynoraVoice.toggleOwnScreenAudio()" title="Ekran Sesini Aç/Kapat"><span class="ms-icon">${state.screenMeta?.audioMuted ? 'volume_off' : 'volume_up'}</span></button>` : `<span class="screen-silent-tag"><span class="ms-icon">volume_off</span> Sessiz</span>`}
                <button class="m3-icon-btn xs" style="color:var(--md-dnd);" onclick="ZaynoraVoice.stopScreenShare()" title="Paylaşımı Durdur"><span class="ms-icon">stop_screen_share</span></button>` : `
                ${e.hasAudio ? `
                    <div class="screen-tile-controls">
                        <button class="m3-icon-btn xs screen-audio-btn" onclick="ZaynoraVoice.toggleScreenAudioMute('${esc(e.key)}')" title="Ekran Sesini Kapat/Aç">
                            <span class="ms-icon">${(e.prefMuted || e.volume === 0) ? 'volume_off' : 'volume_up'}</span>
                        </button>
                        <input type="range" class="m3-slider screen-vol-slider" min="0" max="100" value="${Math.round(e.volume * 100)}" oninput="ZaynoraVoice.setScreenAudioVolume('${esc(e.key)}', this.value)" title="Ekran Ses Düzeyi">
                    </div>` : `<span class="screen-silent-tag"><span class="ms-icon">volume_off</span> Sessiz</span>`}`;

            return `
                <div class="screen-tile" data-screen-key="${esc(e.key)}" ${!e.isSelf ? `oncontextmenu="ZaynoraVoiceVolumes.openStreamContextMenu(event,'${esc(e.key)}','${esc(e.label)}',false)"` : ''}>
                    <video autoplay playsinline ${e.muted ? 'muted' : ''}></video>
                    <div class="screen-tile-bar">
                        <span class="voice-live-tag">CANLI</span>
                        ${qBadge}
                        <span class="screen-tile-label">${esc(e.label)}</span>
                        ${controls}
                        <button class="m3-icon-btn xs" onclick="this.closest('.screen-tile').querySelector('video').requestFullscreen?.()" title="Tam Ekran"><span class="ms-icon">fullscreen</span></button>
                    </div>
                </div>`;
        }).join('');

        entries.forEach((e) => {
            const vid = container.querySelector(`.screen-tile[data-screen-key="${CSS.escape(e.key)}"] video`);
            if (vid) {
                if (vid.srcObject !== e.stream) vid.srcObject = e.stream;
                vid.volume = e.isSelf ? 0 : e.volume;
                vid.muted = e.muted;
                vid.play().catch(() => {});
            }
        });
    }

    function handleRosterUpdate(data) {
        if (!data) return;
        if (state.activeChannelId && data.channel_id === state.activeChannelId) {
            syncMeshWithRoster(data.participants || []);
        }
        window.ZaynoraCommunities?.onVoiceRoster?.(data);
    }

    function handleChannelDeleted(data) {
        if (state.activeChannelId && data?.channel_id === state.activeChannelId) {
            leave(true);
            M3UI.showToast({ title: 'Ses bağlantısı sonlandırıldı', body: 'Bulunduğun sesli kanal kaldırıldı.', icon: 'call_end' });
        }
    }

    let pingTimer = null, pingSamples = [], pingWS = null, pingSentAt = 0;
    function updatePingUI() {
        const el = document.getElementById('voicePingVal'), shown = typeof state.rtcPingMs === 'number' ? state.rtcPingMs : state.pingMs;
        if (el && typeof shown === 'number') {
            el.textContent = `${shown} ms`;
            const btn = el.closest('.voice-ping-btn');
            if (btn) btn.className = `voice-ping-btn ${shown < 90 ? 'is-good' : (shown < 190 ? 'is-warn' : 'is-bad')}`;
        }
    }
    function recordPingSample(ms) {
        if (!Number.isFinite(ms) || ms <= 0) return;
        pingSamples.push(Math.max(1, Math.round(ms))); if (pingSamples.length > 3) pingSamples.shift();
        const s = [...pingSamples].sort((a, b) => a - b); state.pingMs = s[Math.floor(s.length / 2)]; updatePingUI();
    }
    function ensurePingWS() {
        if (!state.activeChannelId || (pingWS && (pingWS.readyState === 0 || pingWS.readyState === 1))) return;
        try {
            const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/ws/ping`);
            pingWS = ws;
            ws.onopen = () => { pingSentAt = performance.now(); try { ws.send('p'); } catch (_) {} };
            ws.onmessage = () => { if (pingSentAt > 0) { recordPingSample(performance.now() - pingSentAt); pingSentAt = 0; } };
            ws.onclose = () => { if (pingWS === ws) pingWS = null; };
            ws.onerror = () => { try { ws.close(); } catch (_) {} };
        } catch (_) { pingWS = null; }
    }
    async function pollVoicePing() {
        if (!state.activeChannelId) return;
        ensurePingWS();
        if (pingWS && pingWS.readyState === 1) { pingSentAt = performance.now(); try { pingWS.send('p'); } catch (_) {} }
        else {
            const t0 = performance.now();
            try {
                await fetch('/api/ping', { method: 'HEAD', keepalive: true });
                const dur = performance.now() - t0, e = performance.getEntriesByName?.(location.origin + '/api/ping'), r = e?.length ? e[e.length - 1] : null;
                recordPingSample((r && r.responseStart > r.requestStart) ? (r.responseStart - r.requestStart) : dur);
            } catch (_) {}
        }
        let bestRtc = null;
        for (const entry of state.peers.values()) {
            try {
                const stats = await entry.pc?.getStats?.();
                stats?.forEach((rep) => {
                    let rttSec = null;
                    if (rep.type === 'candidate-pair' && (rep.state === 'succeeded' || rep.nominated)) rttSec = typeof rep.currentRoundTripTime === 'number' ? rep.currentRoundTripTime : (rep.responsesReceived > 0 && typeof rep.totalRoundTripTime === 'number' ? rep.totalRoundTripTime / rep.responsesReceived : null);
                    else if (rep.type === 'remote-inbound-rtp' && typeof rep.roundTripTime === 'number') rttSec = rep.roundTripTime;
                    if (rttSec !== null && rttSec >= 0) { const ms = Math.max(1, Math.round(rttSec * 1000)); if (bestRtc === null || ms < bestRtc) bestRtc = ms; }
                });
            } catch (_) {}
        }
        state.rtcPingMs = bestRtc; updatePingUI();
    }
    function renderSidebarBar() {
        const el = document.getElementById('voiceStatusBar');
        if (!el) return;
        if (!state.activeChannelId) {
            if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
            if (pingWS) { try { pingWS.close(); } catch (_) {} pingWS = null; }
            pingSamples = []; state.pingMs = null; state.rtcPingMs = null;
            document.getElementById('voicePingPopover')?.remove();
            el.classList.add('hidden'); el.innerHTML = ''; return;
        }
        if (!pingTimer) { ensurePingWS(); setTimeout(pollVoicePing, 450); pingTimer = setInterval(pollVoicePing, 2200); }
        const pMs = typeof state.rtcPingMs === 'number' ? state.rtcPingMs : (typeof state.pingMs === 'number' ? state.pingMs : null);
        const pCls = pMs === null ? 'is-good' : (pMs < 90 ? 'is-good' : (pMs < 190 ? 'is-warn' : 'is-bad'));
        const canSpeak = canSpeakActive();
        const canShare = canScreenShareActive();
        const micMutedNow = !canSpeak || state.userMuted || state.serverMuted;
        const shareDisabled = !canShare && !state.screenSharing;
        el.classList.remove('hidden');
        el.innerHTML = `<div class="voice-sb-top"><div class="voice-sb-live"><span class="live-dot-mini"></span><span>Ses Bağlı</span></div><button type="button" class="voice-ping-btn ${pCls}" onclick="ZaynoraCommExtras?.openVoicePingPopover?.(this)" title="Canlı Ping &amp; RTC Bilgisi"><span class="ms-icon">signal_cellular_alt</span><span id="voicePingVal">${pMs !== null ? `${pMs} ms` : '…'}</span></button></div><div class="voice-sb-bottom"><div class="voice-sb-sub" title="${esc(state.activeChannelName)}">${esc(state.activeChannelName)}</div><div class="voice-sb-actions"><button type="button" class="m3-icon-btn ${state.screenSharing ? 'active' : ''} ${shareDisabled ? 'is-perm-locked' : ''}" ${shareDisabled ? 'disabled aria-disabled="true"' : 'onclick="ZaynoraVoice.toggleScreenShare()"'} title="${shareDisabled ? 'Ekran paylaşma iznin yok' : (state.screenSharing ? 'Ekran Paylaşımını Durdur' : 'Ekran Paylaş')}"><span class="ms-icon">${state.screenSharing ? 'stop_screen_share' : 'screen_share'}</span></button><button type="button" class="m3-icon-btn ${micMutedNow ? 'active' : ''} ${!canSpeak ? 'is-perm-locked' : ''}" ${!canSpeak ? 'disabled aria-disabled="true"' : 'onclick="ZaynoraVoice.toggleMute()"'} title="${!canSpeak ? 'Bu kanalda konuşma iznin yok' : (micMutedNow ? 'Mikrofonu Aç' : 'Mikrofonu Kapat')}"><span class="ms-icon">${micMutedNow ? 'mic_off' : 'mic'}</span></button><button type="button" class="m3-icon-btn ${state.deafened ? 'active' : ''}" onclick="ZaynoraVoice.toggleDeafen()" title="${state.deafened ? 'Sesi Aç' : 'Sağırlaştır'}"><span class="ms-icon">${state.deafened ? 'headset_off' : 'headset_mic'}</span></button><button type="button" class="m3-icon-btn" onclick="ZaynoraVoice.leave()" title="Sesli Kanaldan Çık" style="color:var(--md-dnd);"><span class="ms-icon">call_end</span></button></div></div>`;
    }
    let pttActive = false;
    const isPttMode = () => window.ZaynoraVoicePrefs?.load?.()?.inputMode === 'ptt';
    const isHardMuted = () => Boolean(state.listenOnly || state.userMuted || state.serverMuted || !canSpeakActive());
    const effectiveMicOpen = () => !isHardMuted() && (!isPttMode() || pttActive);
    const setMicTrackEnabled = (on) => { if (state.localStream) state.localStream.getAudioTracks().forEach((tr) => { tr.enabled = Boolean(on); }); };
    function applyAudioPrefs(prefs) {
        if (!prefs) return;
        state.peers.forEach((entry) => { if (entry.audioEl && typeof entry.audioEl.setSinkId === 'function' && prefs.outputDeviceId) entry.audioEl.setSinkId(prefs.outputDeviceId === 'default' ? '' : prefs.outputDeviceId).catch(() => {}); });
        if (prefs.inputMode === 'ptt') pttActive = false;
        if (state.activeChannelId) { state.muted = isHardMuted(); setMicTrackEnabled(effectiveMicOpen()); renderSidebarBar(); window.ZaynoraCommunities?.onVoiceStateChanged?.(); }
        window.ZaynoraDMCall?.syncMicTrack?.();
    }
    function setPttState(down) {
        if (pttActive === down) return;
        pttActive = down; state.muted = isHardMuted();
        const open = effectiveMicOpen(); setMicTrackEnabled(open);
        const me = window.App.state.me?.username;
        if (me && state.activeChannelId) { if (down && open) state.speakingPeers.add(me); else state.speakingPeers.delete(me); syncSpeakingDomNow(); }
        window.ZaynoraDMCall?.syncMicTrack?.();
    }
    window.addEventListener('keydown', (e) => {
        if (e.repeat || !Boolean(state.activeChannelId || window.ZaynoraDMCall?.state?.activeKey) || !isPttMode()) return;
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
        if (e.code !== (window.ZaynoraVoicePrefs?.load?.()?.pttKey || 'KeyV')) return;
        if (state.activeChannelId && (state.userMuted || state.serverMuted || state.listenOnly || !canSpeakActive())) return;
        setPttState(true);
    });
    window.addEventListener('keyup', (e) => { if (pttActive && e.code === (window.ZaynoraVoicePrefs?.load?.()?.pttKey || 'KeyV')) setPttState(false); });
    window.addEventListener('blur', () => { if (pttActive) setPttState(false); });
    function togglePeerLocalMute(username, isBot = false) {
        if (!username) return false;
        let mutedNow = false;
        if (isBot && window.ZaynoraVoiceBot?.toggleMute) mutedNow = Boolean(window.ZaynoraVoiceBot.toggleMute(username));
        else {
            const willMute = !state.localMutedPeers.has(username);
            if (willMute) state.localMutedPeers.add(username); else state.localMutedPeers.delete(username);
            if (window.ZaynoraVoiceVolumes) window.ZaynoraVoiceVolumes.refreshAllPeers();
            else { const entry = state.peers.get(username); if (entry?.audioEl) entry.audioEl.muted = state.deafened || state.serverDeafened || willMute; }
            mutedNow = willMute;
        }
        window.ZaynoraCommunities?.onVoiceStateChanged?.(); return mutedNow;
    }
    const isPeerLocallyMuted = (username, isBot = false) => (isBot ? Boolean(window.ZaynoraVoiceBot?.isBotMuted?.(username)) : state.localMutedPeers.has(username));
    async function handleVoiceMoved(data) {
        if (!data?.to_channel_id || state.activeChannelId === data.to_channel_id) return;
        await joinChannel({ id: data.community_id, public_id: data.public_id, name: data.community_name || state.activeCommunityName }, { id: data.to_channel_id, name: data.channel_name || 'Sesli Kanal' });
        if (window.ZaynoraCommunities?.state?.activeMode === 'voice') { window.ZaynoraCommunities.state.activeVoiceChannelId = data.to_channel_id; window.ZaynoraCommunities.renderSpaceDetail(); }
        M3UI.showToast({ title: 'Sesli kanala taşındın', body: `${data.channel_name || 'Yeni Kanal'} · @${data.by || 'Yetkili'}`, icon: 'swap_horiz' });
    }

    window.ZaynoraVoice = {
        state, joinChannel, leave, toggleMute, toggleDeafen, togglePeerLocalMute, isPeerLocallyMuted,
        playCue, playNotificationSound, isNotifSoundEnabled, setNotifSoundEnabled, applyAudioPrefs, startScreenShare, stopScreenShare, onScreenShareButtonClick,
        toggleScreenShare: onScreenShareButtonClick, toggleOwnScreenAudio, toggleScreenAudioMute,
        setScreenAudioVolume, mountScreenStreams, handleSignal, handleRosterUpdate, handleChannelDeleted,
        handleVoiceModerated, handleVoiceMoved,
        hasActiveScreens: () => Boolean(state.screenStream || state.remoteScreens.size > 0),
        isSpeaking: (username) => state.speakingPeers.has(username) || Boolean(window.ZaynoraVoiceBot?.isBotSpeaking?.(username)),
        isPttHeld: () => pttActive, renderSidebarBar, pollVoicePing
    };
})();
