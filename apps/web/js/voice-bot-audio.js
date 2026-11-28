/* ZAYNORA v28 — Çoklu Bot Destekli Doğrudan Ses Akışı & TTS Motoru
   - Her bot bağımsız susturulabilir (mutedBots Set — 1 botu kapatmak diğer botları etkilemez)
   - Ses gerçekten oynadığında (onplaying) yeşil konuşma halkası yanar
   - Same-origin /api/voice/bot-stream/ relay & harici HTTPS akış desteği + autoplay kurtarma */
window.ZaynoraVoiceBot = (() => {
    'use strict';

    const esc = (s) => M3UI.escapeHtml(s);
    const vState = {
        activeAudio: null,          // En son oynatılan bot ses metadata'sı (uyumluluk için)
        streams: new Map(),         // botUsername -> { data, audioEl, speaking, autoplayBlocked, speakTimer }
        mutedBots: new Set(),       // Sadece bu kullanıcıda yerel olarak susturulan botlar
        serverMutedBots: new Set(), // Sunucu genelinde susturulan botlar
        volumes: new Map(),         // botUsername -> 0..100
        defaultVolume: 80
    };

    function getBotVolume(botName) {
        if (!botName) return vState.defaultVolume;
        if (window.ZaynoraVoiceVolumes?.getPeerVolume) return window.ZaynoraVoiceVolumes.getPeerVolume(botName);
        return vState.volumes.has(botName) ? vState.volumes.get(botName) : vState.defaultVolume;
    }

    function isBotMuted(botName) {
        return Boolean(botName && vState.mutedBots.has(botName));
    }

    function isSilencedFor(botName) {
        const vs = window.ZaynoraVoice?.state;
        return Boolean(
            vs?.deafened ||
            vs?.serverDeafened ||
            (botName && vState.mutedBots.has(botName)) ||
            (botName && vState.serverMutedBots.has(botName))
        );
    }

    function applyOutputDevice(audioEl) {
        if (!audioEl || typeof audioEl.setSinkId !== 'function') return;
        const outId = window.ZaynoraVoicePrefs?.load?.()?.outputDeviceId || 'default';
        audioEl.setSinkId(outId === 'default' ? '' : outId).catch(() => {});
    }

    function applyVolumeFor(botName) {
        const entry = vState.streams.get(botName);
        if (!entry) return;
        const effVol = isSilencedFor(botName) ? 0 : getBotVolume(botName);
        if (entry.audioEl) {
            if (effVol > 100 && !entry.gainNode) {
                try {
                    const AC = window.AudioContext || window.webkitAudioContext;
                    if (AC) {
                        entry.audioEl.crossOrigin = 'anonymous';
                        entry.ctx = new AC();
                        entry.srcNode = entry.ctx.createMediaElementSource(entry.audioEl);
                        entry.gainNode = entry.ctx.createGain();
                        entry.srcNode.connect(entry.gainNode);
                        entry.gainNode.connect(entry.ctx.destination);
                    }
                } catch (_) {}
            }
            if (entry.gainNode) {
                if (entry.ctx?.state === 'suspended') entry.ctx.resume().catch(() => {});
                entry.gainNode.gain.value = effVol / 100;
                entry.audioEl.volume = 1;
            } else {
                entry.audioEl.volume = Math.max(0, Math.min(1, effVol / 100));
            }
            entry.audioEl.muted = effVol === 0;
            applyOutputDevice(entry.audioEl);
        }
        if (effVol === 0 && entry.data?.mode === 'tts' && window.speechSynthesis) {
            try { window.speechSynthesis.cancel(); } catch (_) {}
        }
        syncSpeakingDom();
    }

    function applyVolumeAll() {
        vState.streams.forEach((_, botName) => applyVolumeFor(botName));
    }

    function stopBotEntry(botName) {
        const entry = vState.streams.get(botName);
        if (!entry) return;
        clearTimeout(entry.speakTimer);
        entry.speaking = false;
        entry.autoplayBlocked = false;
        if (entry.audioEl) {
            try {
                entry.audioEl.onplaying = null;
                entry.audioEl.onpause = null;
                entry.audioEl.onended = null;
                entry.audioEl.onerror = null;
                entry.audioEl.onloadedmetadata = null;
                entry.audioEl.pause();
                entry.audioEl.src = '';
            } catch (_) {}
        }
        if (entry.data?.mode === 'tts' && window.speechSynthesis) {
            try { window.speechSynthesis.cancel(); } catch (_) {}
        }
        vState.streams.delete(botName);
        if (vState.activeAudio?.bot_username === botName) {
            const first = vState.streams.values().next().value;
            vState.activeAudio = first ? first.data : null;
        }
    }

    function stopAllEntries() {
        Array.from(vState.streams.keys()).forEach(stopBotEntry);
        vState.activeAudio = null;
        syncSpeakingDom();
    }

    function isBotSpeaking(botName) {
        if (!botName) return false;
        const entry = vState.streams.get(botName);
        return Boolean(entry && entry.speaking && !vState.serverMutedBots.has(botName));
    }

    function syncSpeakingDom() {
        document.querySelectorAll('[data-voice-peer]').forEach((el) => {
            const u = el.getAttribute('data-voice-peer');
            const spk = Boolean(window.ZaynoraVoice?.state?.speakingPeers?.has?.(u)) || isBotSpeaking(u);
            el.classList.toggle('is-speaking', spk);
        });
    }

    function updateStageBar() {
        const bar = document.getElementById('voiceBotAudioBar');
        const chId = window.ZaynoraCommunities?.state?.activeVoiceChannelId || window.ZaynoraVoice?.state?.activeChannelId || 0;
        if (bar) bar.innerHTML = renderStageBarHtml(chId);
    }

    function checkRosterServerMute(channelId, botUsername) {
        if (!channelId || !botUsername) return false;
        const peers = window.ZaynoraCommunities?.state?.voiceRosters?.[channelId] || [];
        const hit = peers.find((p) => p.username === botUsername);
        return Boolean(hit?.server_muted);
    }

    function resumeBlockedAudio(botName) {
        const targets = botName ? [botName] : Array.from(vState.streams.keys());
        targets.forEach((b) => {
            const entry = vState.streams.get(b);
            if (!entry?.audioEl) return;
            entry.autoplayBlocked = false;
            applyVolumeFor(b);
            entry.audioEl.play().then(() => {
                entry.speaking = true;
                syncSpeakingDom();
                updateStageBar();
            }).catch(() => {});
        });
    }

    function bindAutoplayUnlockOnce() {
        if (window._zaynoraBotAutoplayUnlockBound) return;
        window._zaynoraBotAutoplayUnlockBound = true;
        const unlock = () => {
            window._zaynoraBotAutoplayUnlockBound = false;
            resumeBlockedAudio();
        };
        document.addEventListener('pointerdown', unlock, { once: true });
        document.addEventListener('keydown', unlock, { once: true });
    }

    function handlePlay(data) {
        if (!data || !data.channel_id || !data.bot_username) return;
        const botName = data.bot_username;
        const myVoiceCh = window.ZaynoraVoice?.state?.activeChannelId || 0;
        vState.activeAudio = data;
        if (checkRosterServerMute(data.channel_id, botName)) vState.serverMutedBots.add(botName);
        else vState.serverMutedBots.delete(botName);

        stopBotEntry(botName);
        const entry = { data, audioEl: null, speaking: false, autoplayBlocked: false, speakTimer: 0 };
        vState.streams.set(botName, entry);

        if (myVoiceCh !== data.channel_id) {
            updateStageBar();
            return;
        }

        if (data.mode === 'audio' && data.url) {
            const startedMs = Number(data.started_at_ms || 0);
            const serverOffset = data.server_now_ms ? (Date.now() - Number(data.server_now_ms)) : 0;
            const getElapsed = () => (startedMs > 0 ? Math.max(0, (Date.now() - serverOffset - startedMs) / 1000) : 0);
            const declaredDur = Number(data.duration_sec || 0);
            if (declaredDur > 1 && getElapsed() >= declaredDur - 1.0) {
                stopBotEntry(botName);
                syncSpeakingDom();
                updateStageBar();
                return;
            }

            const audioEl = new Audio();
            audioEl.preload = 'auto';
            applyOutputDevice(audioEl);
            let syncedLivePos = false;
            const syncToLiveClock = () => {
                if (syncedLivePos || startedMs <= 0) return;
                const elapsed = getElapsed();
                const dur = audioEl.duration;
                if (Number.isFinite(dur) && dur > 1.5) {
                    if (elapsed >= dur - 1.2) {
                        syncedLivePos = true;
                        stopBotEntry(botName);
                        syncSpeakingDom();
                        updateStageBar();
                        return;
                    }
                    if (elapsed > 1.2) {
                        try { audioEl.currentTime = elapsed; syncedLivePos = true; } catch (_) {}
                    } else {
                        syncedLivePos = true;
                    }
                } else if (elapsed > 1.5 && audioEl.seekable && audioEl.seekable.length > 0) {
                    const seekEnd = audioEl.seekable.end(audioEl.seekable.length - 1);
                    if (seekEnd > 1.5) {
                        const target = Math.min(elapsed, Math.max(0, seekEnd - 0.35));
                        if (target > 1.2) {
                            try { audioEl.currentTime = target; syncedLivePos = true; } catch (_) {}
                        }
                    }
                }
            };
            audioEl.onloadedmetadata = syncToLiveClock;
            audioEl.oncanplay = syncToLiveClock;
            audioEl.onplaying = () => {
                syncToLiveClock();
                if (!vState.streams.has(botName)) return;
                entry.speaking = true;
                entry.autoplayBlocked = false;
                syncSpeakingDom();
                updateStageBar();
            };
            audioEl.onpause = () => {
                entry.speaking = false;
                syncSpeakingDom();
            };
            audioEl.onended = () => {
                stopBotEntry(botName);
                syncSpeakingDom();
                updateStageBar();
            };
            audioEl.onerror = () => {
                entry.speaking = false;
                syncSpeakingDom();
                updateStageBar();
            };
            entry.audioEl = audioEl;
            audioEl.src = data.url;
            applyVolumeFor(botName);
            audioEl.play().catch((err) => {
                entry.speaking = false;
                if (err && (err.name === 'NotAllowedError' || /user gesture|not allowed/i.test(err.message || ''))) {
                    entry.autoplayBlocked = true;
                    bindAutoplayUnlockOnce();
                    updateStageBar();
                } else {
                    console.warn('[ZAYNORA Bot Audio] Oynatma hatası:', data.url, err?.message || err);
                }
                syncSpeakingDom();
            });
        }
        syncSpeakingDom();
        updateStageBar();
    }

    function handleSpeak(data) {
        if (!data || !data.channel_id || !data.text || !data.bot_username) return;
        const botName = data.bot_username;
        const myVoiceCh = window.ZaynoraVoice?.state?.activeChannelId || 0;
        vState.activeAudio = data;
        if (checkRosterServerMute(data.channel_id, botName)) vState.serverMutedBots.add(botName);
        else vState.serverMutedBots.delete(botName);

        stopBotEntry(botName);
        const entry = { data, audioEl: null, speaking: false, autoplayBlocked: false, speakTimer: 0 };
        vState.streams.set(botName, entry);

        if (myVoiceCh !== data.channel_id) {
            updateStageBar();
            return;
        }
        entry.speaking = true;
        syncSpeakingDom();
        updateStageBar();

        if (!isSilencedFor(botName) && 'speechSynthesis' in window) {
            try {
                window.speechSynthesis.cancel();
                const utt = new SpeechSynthesisUtterance(data.text);
                utt.lang = data.lang || 'tr-TR';
                utt.rate = Number(data.rate) || 1.0;
                utt.pitch = Number(data.pitch) || 1.0;
                utt.volume = Math.max(0, Math.min(1, getBotVolume(botName) / 100));
                utt.onend = () => { entry.speaking = false; syncSpeakingDom(); };
                utt.onerror = () => { entry.speaking = false; syncSpeakingDom(); };
                window.speechSynthesis.speak(utt);
            } catch (_) {}
        }
        const estMs = Math.max(2500, Math.min(18000, data.text.length * 85));
        entry.speakTimer = setTimeout(() => {
            entry.speaking = false;
            syncSpeakingDom();
        }, estMs);
    }

    function handleStop(data) {
        const botName = data?.bot_username;
        if (botName) {
            const entry = vState.streams.get(botName);
            if (entry && (!data?.channel_id || entry.data?.channel_id === data.channel_id)) {
                stopBotEntry(botName);
                vState.serverMutedBots.delete(botName);
            }
        } else if (data?.channel_id) {
            Array.from(vState.streams.entries()).forEach(([b, entry]) => {
                if (entry.data?.channel_id === data.channel_id) stopBotEntry(b);
            });
        } else {
            stopAllEntries();
        }
        syncSpeakingDom();
        updateStageBar();
    }

    function onJoinChannel(voiceAudioOrList) {
        stopAllEntries();
        vState.serverMutedBots.clear();
        const myCh = window.ZaynoraVoice?.state?.activeChannelId || 0;
        const list = Array.isArray(voiceAudioOrList) ? voiceAudioOrList : (voiceAudioOrList ? [voiceAudioOrList] : []);
        list.forEach((va) => {
            // Ephemeral TTS is NEVER replayed on join; only live audio streams resume from exact live clock
            if (va && va.mode === 'audio' && va.channel_id === myCh) {
                handlePlay(va);
            }
        });
        updateStageBar();
    }

    function onLeaveChannel() {
        stopAllEntries();
        vState.serverMutedBots.clear();
        updateStageBar();
    }

    function syncWithVoiceRoster(channelId, participants) {
        if (!channelId) return;
        const map = new Map((participants || []).map((p) => [p.username, p]));
        let changed = false;
        Array.from(vState.streams.entries()).forEach(([botName, entry]) => {
            if (entry.data?.channel_id !== channelId) return;
            const peer = map.get(botName);
            if (!peer) {
                stopBotEntry(botName);
                vState.serverMutedBots.delete(botName);
                changed = true;
                return;
            }
            const srvMute = Boolean(peer.server_muted);
            const wasSrv = vState.serverMutedBots.has(botName);
            if (srvMute !== wasSrv) {
                if (srvMute) vState.serverMutedBots.add(botName);
                else vState.serverMutedBots.delete(botName);
                applyVolumeFor(botName);
                changed = true;
            }
        });
        if (changed) { syncSpeakingDom(); updateStageBar(); }
    }

    function onDeafenChanged() { applyVolumeAll(); updateStageBar(); }

    function toggleMute(botUsername) {
        const target = botUsername || vState.activeAudio?.bot_username || '';
        if (!target) return false;
        const willMute = !vState.mutedBots.has(target);
        if (willMute) vState.mutedBots.add(target);
        else vState.mutedBots.delete(target);
        applyVolumeFor(target);
        updateStageBar();
        return willMute;
    }

    function setVolume(val, botUsername) {
        const target = botUsername || vState.activeAudio?.bot_username || '';
        const clamped = Math.max(0, Math.min(100, Number(val)));
        if (target) {
            vState.volumes.set(target, clamped);
            if (clamped > 0) vState.mutedBots.delete(target);
            applyVolumeFor(target);
        } else {
            vState.defaultVolume = clamped;
            applyVolumeAll();
        }
        updateStageBar();
    }

    function renderStageBarHtml() {
        // Ses sahnesinde "BOT SESİ · Parça Adı" çubuğu gösterilmez; ses kontrolleri bot kartının sağ tık menüsündedir.
        return '';
    }

    return {
        state: vState,
        handlePlay,
        handleSpeak,
        handleStop,
        onJoinChannel,
        onLeaveChannel,
        syncWithVoiceRoster,
        onDeafenChanged,
        toggleMute,
        isBotMuted,
        setVolume,
        resumeBlockedAudio,
        renderStageBarHtml,
        isBotSpeaking
    };
})();
