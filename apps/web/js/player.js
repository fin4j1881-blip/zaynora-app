/* ============================================================
   ZAYNORA Persistent Singleton Player Controller
   - Supports YouTube IFrame API + Direct MP4/WebM Video Streams
   - Fixed-Overlay Theater Tracking (NEVER reparents iframe DOM)
   - Synchronized Range Slider (--pct) & Playlist Queueing
   ============================================================ */

(function () {
    let ytPlayer = null;
    let apiReady = Boolean(window.YT && window.YT.Player);
    let playerReady = false;
    let pendingLoad = null;
    let pendingAfterReady = null;
    let currentTrack = null;
    let currentIsRaw = false;
    let queue = [];
    let progressTimer = null;
    let videoVisible = false;
    let isMuted = false;
    let syncHandler = null;
    let lastKnownPaused = false;
    let sentMetaForVideoId = '';
    let isDraggingSeek = false;
    let isDraggingTheater = false;
    let inTheater = false;

    let theaterTargetEl = null;
    let theaterResizeObs = null;
    let theaterRaf = 0;
    let loadedVideoId = '';
    let seekLockUntil = 0;
    let seekTargetSec = 0;
    let seekSyncTimer = 0;

    function parseDurationText(str) {
        if (!str) return 0;
        const parts = String(str).trim().split(':').map(Number);
        if (parts.some((n) => !Number.isFinite(n))) return 0;
        if (parts.length === 2) return parts[0] * 60 + parts[1];
        if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
        return 0;
    }

    function fmtTime(sec) {
        sec = Math.max(0, Math.floor(sec || 0));
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const s = sec % 60;
        if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        return `${m}:${String(s).padStart(2, '0')}`;
    }

    function isDirectVideo(idOrUrl) {
        if (!idOrUrl) return false;
        const clean = String(idOrUrl).trim().toLowerCase().split('?')[0];
        return (clean.startsWith('http://') || clean.startsWith('https://')) &&
            (clean.endsWith('.mp4') || clean.endsWith('.webm') || clean.endsWith('.ogg'));
    }

    function setSliderPct(el, pct) {
        if (!el) return;
        const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
        el.style.setProperty('--pct', `${clamped}%`);
    }

    function rawEl() { return document.getElementById('rawVideoEl'); }
    function ytMountEl() { return document.getElementById('ytPlayerMount'); }

    window.onYouTubeIframeAPIReady = function () {
        apiReady = true;
        if (pendingLoad) {
            const p = pendingLoad;
            pendingLoad = null;
            play(p.track, p.opts);
        }
    };

    function setSyncHandler(fn) { syncHandler = fn; }

    function emitSync(event, overridePosSec = null) {
        if (!syncHandler) return;
        if (event === 'stop') {
            syncHandler({ event: 'stop' });
            return;
        }
        if (!currentTrack || currentIsRaw) return;
        const pos = overridePosSec !== null ? Math.max(0, Math.floor(overridePosSec)) : Math.floor(getCurrentSeconds());
        syncHandler({
            event,
            track: currentTrack,
            positionSec: pos,
            durationSec: Math.floor(getDurationSeconds()),
            isPaused: lastKnownPaused
        });
    }

    function updatePlayIcons(playing) {
        const iconName = playing ? 'pause' : 'play_arrow';
        const pdIco = document.getElementById('pdPlayIcon');
        if (pdIco) pdIco.textContent = iconName;
        const thIco = document.getElementById('theaterPlayIcon');
        if (thIco) thIco.textContent = iconName;
    }

    function updateDockUI() {
        const dock = document.getElementById('playerDock');
        const has = Boolean(currentTrack);
        document.body.classList.toggle('has-player', has);
        if (!dock) return;
        if (!has) {
            dock.classList.add('hidden');
            return;
        }
        dock.classList.remove('hidden');
        document.getElementById('pdThumb').src = currentTrack.thumb || `https://i.ytimg.com/vi/${currentTrack.video_id}/hqdefault.jpg`;
        document.getElementById('pdTitle').textContent = currentTrack.title || 'Medya İçeriği';
        document.getElementById('pdAuthor').textContent = currentTrack.author || 'YouTube';
        document.getElementById('vsTitle').textContent = currentTrack.title || 'Medya Oynatıcı';
    }

    function startProgressLoop() {
        if (progressTimer) clearInterval(progressTimer);
        progressTimer = setInterval(() => {
            if (!currentTrack) return;
            const cur = Date.now() < seekLockUntil ? seekTargetSec : getCurrentSeconds();
            const dur = getDurationSeconds();
            const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
            const sliderVal = Math.round(pct * 10);

            if (!isDraggingSeek) {
                const seekEl = document.getElementById('pdSeekRange');
                if (seekEl) { seekEl.value = sliderVal; setSliderPct(seekEl, pct); }
                const elap = document.getElementById('pdElapsed');
                if (elap) elap.textContent = fmtTime(cur);
            }
            const durEl = document.getElementById('pdDuration');
            if (durEl) durEl.textContent = dur > 0 ? fmtTime(dur) : (currentTrack?.duration || 'CANLI');

            if (!isDraggingTheater) {
                const thSeek = document.getElementById('theaterSeekRange');
                if (thSeek) { thSeek.value = sliderVal; setSliderPct(thSeek, pct); }
                const thElap = document.getElementById('theaterElapsed');
                if (thElap) thElap.textContent = fmtTime(cur);
            }
            const thDur = document.getElementById('theaterDuration');
            if (thDur) thDur.textContent = dur > 0 ? fmtTime(dur) : (currentTrack?.duration || 'CANLI');
        }, 250);
    }

    function handleYTStateChange(e) {
        if (currentIsRaw || typeof YT === 'undefined') return;
        if (e.data === YT.PlayerState.PLAYING) {
            lastKnownPaused = false;
            updatePlayIcons(true);
            if (currentTrack && sentMetaForVideoId !== currentTrack.video_id) {
                sentMetaForVideoId = currentTrack.video_id;
                emitSync('meta');
            } else {
                emitSync('resume');
            }
        } else if (e.data === YT.PlayerState.PAUSED) {
            if (Date.now() < seekLockUntil) return;
            lastKnownPaused = true;
            updatePlayIcons(false);
            emitSync('pause');
        } else if (e.data === YT.PlayerState.ENDED) {
            lastKnownPaused = true;
            updatePlayIcons(false);
            if (queue.length > 0) {
                playNext();
            } else {
                emitSync('stop');
            }
        }
    }

    function handlePlayerError(e) {
        const code = e?.data;
        if (code === 101 || code === 150 || code === 100) {
            const title = currentTrack?.title || 'Bu video';
            M3UI.showToast({
                title: 'Video gömme kısıtlaması',
                body: `"${title}" site içi oynatmaya kapatılmış. Alternatif için tıkla.`,
                icon: 'error_outline',
                duration: 6000,
                onClick: () => {
                    if (window.App && currentTrack?.title) {
                        window.App.navigate('youtube');
                        window.App.searchYouTube(currentTrack.title);
                    }
                }
            });
        }
    }

    function loadYouTubeTrack(videoId, startSec, fromSync = false) {
        if (!ytPlayer) {
            playerReady = false;
            loadedVideoId = videoId;
            const pVars = {
                enablejsapi: 1,
                autoplay: 1,
                controls: 0,
                iv_load_policy: 3,
                rel: 0,
                modestbranding: 1,
                playsinline: 1,
                start: startSec
            };
            if (window.location && window.location.origin && window.location.origin !== 'null') {
                pVars.origin = window.location.origin;
            }
            ytPlayer = new YT.Player('ytPlayerMount', {
                height: '100%',
                width: '100%',
                videoId,
                playerVars: pVars,
                events: {
                    onReady: (ev) => {
                        playerReady = true;
                        const vol = Number(document.getElementById('pdVolumeRange')?.value || 80);
                        try {
                            if (!isMuted) ev.target.unMute();
                            ev.target.setVolume(vol);
                        } catch (_) {}
                        if (pendingAfterReady) {
                            const next = pendingAfterReady;
                            pendingAfterReady = null;
                            play(next.track, next.opts);
                            return;
                        }
                        try {
                            if (startSec > 0) ev.target.seekTo(startSec, true);
                            ev.target.playVideo();
                        } catch (_) {}
                    },
                    onStateChange: handleYTStateChange,
                    onError: handlePlayerError
                }
            });
            return;
        }
        if (!playerReady || typeof ytPlayer.loadVideoById !== 'function') {
            pendingAfterReady = { track: currentTrack, opts: { startSeconds: startSec, fromSync } };
            return;
        }
        const vol = Number(document.getElementById('pdVolumeRange')?.value || 80);
        try {
            if (!isMuted && typeof ytPlayer.unMute === 'function') ytPlayer.unMute();
            if (typeof ytPlayer.setVolume === 'function') ytPlayer.setVolume(vol);
        } catch (_) {}
        if (videoId === loadedVideoId && typeof ytPlayer.seekTo === 'function') {
            try {
                if (startSec > 0) {
                    seekTargetSec = startSec;
                    seekLockUntil = Date.now() + 900;
                    ytPlayer.seekTo(startSec, true);
                }
                ytPlayer.playVideo();
                return;
            } catch (_) {}
        }
        try {
            loadedVideoId = videoId;
            ytPlayer.loadVideoById({ videoId, startSeconds: startSec });
            if (typeof ytPlayer.playVideo === 'function') ytPlayer.playVideo();
        } catch (_) {
            pendingAfterReady = { track: currentTrack, opts: { startSeconds: startSec, fromSync } };
        }
    }

    function play(track, opts = {}) {
        if (!track || !track.video_id) return;
        if (!opts.fromSync) window.ZaynoraListenSync?.onLocalManualAction?.();
        const isSameTrack = currentTrack && currentTrack.video_id === track.video_id;
        currentIsRaw = isDirectVideo(track.video_id);
        currentTrack = {
            video_id: track.video_id,
            title: track.title || 'Medya İçeriği',
            author: track.author || (currentIsRaw ? 'Doğrudan Video' : 'YouTube'),
            thumb: track.thumb || (currentIsRaw ? 'https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg' : `https://i.ytimg.com/vi/${track.video_id}/hqdefault.jpg`),
            duration: track.duration || ''
        };
        if (!isSameTrack) sentMetaForVideoId = '';
        lastKnownPaused = false;
        updateDockUI();

        if (!inTheater && opts.showVideo !== undefined) {
            toggleVideoStage(Boolean(opts.showVideo));
        } else if (inTheater) {
            scheduleTheaterSync();
        }

        const startSec = Math.max(0, Math.floor(opts.startSeconds || 0));
        const rv = rawEl();
        const ym = ytMountEl();
        const iframeEl = document.querySelector('#playerHostBox iframe');

        if (currentIsRaw) {
            if (ytPlayer && playerReady && typeof ytPlayer.pauseVideo === 'function') {
                try { ytPlayer.pauseVideo(); } catch (_) {}
            }
            if (ym) ym.classList.add('hidden');
            if (iframeEl) iframeEl.classList.add('hidden');
            if (rv) {
                rv.classList.remove('hidden');
                if (rv.src !== currentTrack.video_id) rv.src = currentTrack.video_id;
                rv.volume = Number(document.getElementById('pdVolumeRange')?.value || 80) / 100;
                rv.muted = isMuted;
                rv.onloadedmetadata = () => {
                    if (startSec > 0 && rv.duration > startSec) rv.currentTime = startSec;
                };
                rv.onplay = () => { lastKnownPaused = false; updatePlayIcons(true); };
                rv.onpause = () => { lastKnownPaused = true; updatePlayIcons(false); };
                rv.onended = () => {
                    lastKnownPaused = true;
                    updatePlayIcons(false);
                    if (queue.length > 0) playNext();
                    else emitSync('stop');
                };
                rv.play().catch(() => {});
            }
            startProgressLoop();
            return;
        }

        if (rv) { rv.pause(); rv.classList.add('hidden'); }
        if (ym) ym.classList.remove('hidden');
        if (iframeEl) iframeEl.classList.remove('hidden');

        if (!apiReady && typeof YT !== 'undefined' && YT.Player) {
            apiReady = true;
        }
        if (!apiReady || typeof YT === 'undefined' || !YT.Player) {
            pendingLoad = { track: currentTrack, opts };
            startProgressLoop();
            return;
        }

        loadYouTubeTrack(currentTrack.video_id, startSec, Boolean(opts.fromSync));
        startProgressLoop();
        emitSync('start', startSec);
    }

    function playList(tracks, startIndex = 0, opts = {}) {
        if (!Array.isArray(tracks) || !tracks.length) return;
        const idx = Math.max(0, Math.min(tracks.length - 1, startIndex));
        const norm = (t) => ({
            video_id: t.video_id || t.media_id || '',
            title: t.title || t.media_title || 'Parça',
            author: t.author || t.media_author || 'YouTube',
            thumb: t.thumb || t.media_thumb || '',
            duration: t.duration || t.media_duration || ''
        });
        queue = tracks.slice(idx + 1).filter(t => t && (t.video_id || t.media_id)).map(norm);
        play(norm(tracks[idx]), opts);
    }

    function togglePlay() {
        if (!currentTrack) return;
        if (currentIsRaw) {
            const rv = rawEl();
            if (!rv) return;
            if (rv.paused) rv.play().catch(() => {});
            else rv.pause();
            return;
        }
        if (!ytPlayer || !playerReady || typeof ytPlayer.getPlayerState !== 'function') return;
        const st = ytPlayer.getPlayerState();
        if (st === YT.PlayerState.PLAYING) ytPlayer.pauseVideo();
        else ytPlayer.playVideo();
    }

    function pause() {
        if (currentIsRaw) { rawEl()?.pause(); return; }
        if (ytPlayer && playerReady && typeof ytPlayer.pauseVideo === 'function') ytPlayer.pauseVideo();
    }

    function resume() {
        if (currentIsRaw) { rawEl()?.play().catch(() => {}); return; }
        if (ytPlayer && playerReady && typeof ytPlayer.playVideo === 'function') ytPlayer.playVideo();
    }

    function seekTo(seconds, opts = {}) {
        const dur = getDurationSeconds();
        let s = Math.max(0, Number(seconds) || 0);
        if (dur > 0) s = Math.min(dur, s);

        seekTargetSec = s;
        seekLockUntil = Date.now() + 900;

        if (dur > 0) {
            const pct = Math.min(100, (s / dur) * 100);
            const sliderVal = Math.round(pct * 10);
            const pdSeek = document.getElementById('pdSeekRange');
            if (pdSeek) { pdSeek.value = sliderVal; setSliderPct(pdSeek, pct); }
            const pdElap = document.getElementById('pdElapsed');
            if (pdElap) pdElap.textContent = fmtTime(s);
            const thSeek = document.getElementById('theaterSeekRange');
            if (thSeek) { thSeek.value = sliderVal; setSliderPct(thSeek, pct); }
            const thElap = document.getElementById('theaterElapsed');
            if (thElap) thElap.textContent = fmtTime(s);
        }

        if (currentIsRaw) {
            const rv = rawEl();
            if (rv) {
                rv.currentTime = s;
                if (!lastKnownPaused) rv.play().catch(() => {});
            }
            return;
        }
        if (ytPlayer && playerReady && typeof ytPlayer.seekTo === 'function') {
            try {
                ytPlayer.seekTo(s, true);
                if (!lastKnownPaused && typeof ytPlayer.playVideo === 'function') {
                    ytPlayer.playVideo();
                }
            } catch (_) {}
            clearTimeout(seekSyncTimer);
            if (!opts.fromSync) seekSyncTimer = setTimeout(() => emitSync('seek'), 350);
        }
    }

    function seekBy(deltaSec) {
        const base = Date.now() < seekLockUntil ? seekTargetSec : getCurrentSeconds();
        seekTo(base + deltaSec);
    }

    function seekRatio(ratio) {
        const dur = getDurationSeconds();
        if (dur > 0) seekTo(Math.max(0, Math.min(1, ratio)) * dur);
    }

    function seekPercent(val) { seekRatio(Number(val) / 100); }

    function setVolume(val) {
        const v = Math.max(0, Math.min(100, Number(val)));
        const slider = document.getElementById('pdVolumeRange');
        if (slider) { slider.value = v; setSliderPct(slider, v); }
        if (currentIsRaw && rawEl()) {
            rawEl().volume = v / 100;
            if (v > 0 && isMuted) { rawEl().muted = false; isMuted = false; }
        } else if (ytPlayer && playerReady && typeof ytPlayer.setVolume === 'function') {
            ytPlayer.setVolume(v);
            if (v > 0 && isMuted) { ytPlayer.unMute(); isMuted = false; }
        }
        const ico = document.getElementById('pdVolumeIcon');
        if (ico) ico.textContent = v === 0 ? 'volume_off' : v < 45 ? 'volume_down' : 'volume_up';
    }

    function adjustVolume(delta) {
        const cur = Number(document.getElementById('pdVolumeRange')?.value || 80);
        setVolume(cur + delta);
    }

    function toggleMute() {
        isMuted = !isMuted;
        if (currentIsRaw && rawEl()) {
            rawEl().muted = isMuted;
        } else if (ytPlayer && playerReady) {
            if (isMuted && typeof ytPlayer.mute === 'function') ytPlayer.mute();
            else if (!isMuted && typeof ytPlayer.unMute === 'function') ytPlayer.unMute();
        }
        const cur = Number(document.getElementById('pdVolumeRange')?.value || 80);
        const ico = document.getElementById('pdVolumeIcon');
        if (ico) ico.textContent = isMuted ? 'volume_off' : cur < 45 ? 'volume_down' : 'volume_up';
    }

    function toggleVideoStage(force) {
        if (inTheater) return;
        videoVisible = typeof force === 'boolean' ? force : !videoVisible;
        const stage = document.getElementById('videoStage');
        const btn = document.getElementById('pdVideoToggleBtn');
        if (stage) stage.classList.toggle('is-minimized', !videoVisible);
        if (btn) btn.classList.toggle('active', videoVisible);
    }

    /* Fixed-Overlay Theater Sync: NEVER reparents the YouTube iframe DOM node */
    function syncTheaterRect() {
        theaterRaf = 0;
        const stage = document.getElementById('videoStage');
        if (!stage) return;
        if (!inTheater || !theaterTargetEl || !document.body.contains(theaterTargetEl)) {
            if (inTheater) detachTheaterTarget();
            return;
        }
        const r = theaterTargetEl.getBoundingClientRect();
        if (r.width < 16 || r.height < 16) {
            stage.style.opacity = '0';
            stage.style.pointerEvents = 'none';
            return;
        }
        stage.style.opacity = '';
        stage.style.pointerEvents = '';
        stage.style.left = `${Math.round(r.left)}px`;
        stage.style.top = `${Math.round(r.top)}px`;
        stage.style.width = `${Math.round(r.width)}px`;
        stage.style.height = `${Math.round(r.height)}px`;
    }

    function scheduleTheaterSync() {
        if (!inTheater || theaterRaf) return;
        theaterRaf = requestAnimationFrame(syncTheaterRect);
    }

    function attachTheaterTarget(slotEl) {
        const stage = document.getElementById('videoStage');
        if (!slotEl || !stage) return;
        theaterTargetEl = slotEl;
        inTheater = true;
        stage.classList.remove('is-minimized');
        stage.classList.add('is-theater-overlay');
        if (theaterResizeObs) theaterResizeObs.disconnect();
        if (typeof ResizeObserver !== 'undefined') {
            theaterResizeObs = new ResizeObserver(() => scheduleTheaterSync());
            theaterResizeObs.observe(slotEl);
            const rail = document.getElementById('navRail');
            if (rail) theaterResizeObs.observe(rail);
        }
        syncTheaterRect();
    }

    function detachTheaterTarget() {
        inTheater = false;
        theaterTargetEl = null;
        if (theaterResizeObs) { theaterResizeObs.disconnect(); theaterResizeObs = null; }
        const stage = document.getElementById('videoStage');
        if (!stage) return;
        stage.classList.remove('is-theater-overlay');
        stage.style.left = '';
        stage.style.top = '';
        stage.style.width = '';
        stage.style.height = '';
        stage.style.opacity = '';
        stage.style.pointerEvents = '';
        stage.classList.toggle('is-minimized', !videoVisible);
    }

    function bindSeekSlider(el, isTheaterFlag) {
        if (!el || el.dataset.seekBound === '1') return;
        el.dataset.seekBound = '1';
        el.addEventListener('pointerdown', () => {
            if (isTheaterFlag) isDraggingTheater = true;
            else isDraggingSeek = true;
        });
        el.addEventListener('input', () => {
            if (isTheaterFlag) isDraggingTheater = true;
            else isDraggingSeek = true;
            const pct = (Number(el.value) / 1000) * 100;
            setSliderPct(el, pct);
            const dur = getDurationSeconds();
            if (dur > 0) {
                const targetEl = document.getElementById(isTheaterFlag ? 'theaterElapsed' : 'pdElapsed');
                if (targetEl) targetEl.textContent = fmtTime((pct / 100) * dur);
            }
        });
        const releaseDrag = () => {
            setTimeout(() => {
                if (isTheaterFlag) isDraggingTheater = false;
                else isDraggingSeek = false;
            }, 180);
        };
        el.addEventListener('change', () => {
            seekRatio(Number(el.value) / 1000);
            releaseDrag();
        });
        el.addEventListener('pointerup', releaseDrag);
        el.addEventListener('pointercancel', releaseDrag);
        el.addEventListener('blur', releaseDrag);
    }

    function addToQueue(track) {
        if (!track || !track.video_id) return;
        queue.push(track);
        M3UI.showToast({ title: 'Sıraya eklendi', body: track.title, icon: 'queue_music' });
        if (!currentTrack) playNext();
    }

    function playNext() {
        if (queue.length > 0) {
            play(queue.shift());
        } else if (currentTrack) {
            stop();
        }
    }

    function stop(opts = {}) {
        if (!opts.fromSync) window.ZaynoraListenSync?.onLocalManualAction?.();
        detachTheaterTarget();
        if (rawEl()) {
            rawEl().pause();
            rawEl().removeAttribute('src');
        }
        if (ytPlayer && playerReady && typeof ytPlayer.stopVideo === 'function') {
            try { ytPlayer.stopVideo(); } catch (_) {}
        }
        const hadTrack = Boolean(currentTrack);
        currentTrack = null;
        currentIsRaw = false;
        loadedVideoId = '';
        seekLockUntil = 0;
        clearTimeout(seekSyncTimer);
        sentMetaForVideoId = '';
        videoVisible = false;
        toggleVideoStage(false);
        updateDockUI();
        if (hadTrack) emitSync('stop');
    }

    function getCurrentTrack() { return currentTrack; }

    function getCurrentSeconds() {
        if (currentIsRaw) return rawEl()?.currentTime || 0;
        if (ytPlayer && playerReady && typeof ytPlayer.getCurrentTime === 'function') {
            try { return ytPlayer.getCurrentTime() || 0; } catch (_) { return 0; }
        }
        return 0;
    }

    function getDurationSeconds() {
        if (currentIsRaw) {
            const d = rawEl()?.duration;
            return Number.isFinite(d) ? d : 0;
        }
        if (ytPlayer && playerReady && typeof ytPlayer.getDuration === 'function') {
            try {
                const d = ytPlayer.getDuration() || 0;
                if (d > 0) return d;
            } catch (_) {}
        }
        return parseDurationText(currentTrack?.duration);
    }

    document.addEventListener('DOMContentLoaded', () => {
        bindSeekSlider(document.getElementById('pdSeekRange'), false);
        const volEl = document.getElementById('pdVolumeRange');
        if (volEl) {
            setSliderPct(volEl, volEl.value);
            volEl.addEventListener('input', () => setVolume(volEl.value));
        }
        window.addEventListener('resize', scheduleTheaterSync);
        window.addEventListener('scroll', scheduleTheaterSync, true);
    });

    window.ZaynoraPlayer = {
        play,
        playList,
        togglePlay,
        pause,
        resume,
        seekTo,
        seekBy,
        seekRatio,
        seekPercent,
        setVolume,
        adjustVolume,
        toggleMute,
        toggleVideoStage,
        attachTheaterTarget,
        detachTheaterTarget,
        mountIntoTheater: attachTheaterTarget,
        restoreFloatingStage: detachTheaterTarget,
        bindSeekSlider,
        setSliderPct,
        addToQueue,
        playNext,
        stop,
        setSyncHandler,
        getCurrentTrack,
        getCurrentSeconds,
        getDurationSeconds,
        fmtTime
    };
})();
