/* ============================================================
   ZAYNORA Rooms & Watch-Together Cinema Overlay
   - Single Active Hosted Room per User (409 guard)
   - Fixed-Overlay Theater Attach / Detach (never moves iframe)
   - Host Kick, Live Reactions, Queue & Room Chat + GIFs
   ============================================================ */

(function () {
    window.ZaynoraRoomsDM = window.ZaynoraRoomsDM || {};
    const rdState = window.ZaynoraRoomsDM.state || {
        activeRoomDetail: null,
        roomTheaterMinimized: false,
        createRoomSelected: null,
        roomModeVal: 'music',
        roomCatVal: 'Müzik',
        roomMaxVal: '15',
        roomModeSelect: null,
        roomCatSelect: null,
        roomMaxSelect: null,
        conversations: [],
        activeDMUser: null,
        dmMessages: [],
        queueSearchResults: [],
        hostSearchResults: [],
        friendsTab: 'friends',
        settingsTab: 'account',
        typingTimer: null,
        lastTypingSent: 0
    };
    window.ZaynoraRoomsDM.state = rdState;

    const esc = (s) => M3UI.escapeHtml(s);

    function initCreateRoomControls() {
        const modeMount = document.getElementById('roomModeSelectMount');
        if (modeMount && !rdState.roomModeSelect) {
            rdState.roomModeSelect = new M3UI.M3Select(modeMount, {
                value: 'music',
                options: [
                    { value: 'music', label: 'Müzik Odası', icon: 'music_note' },
                    { value: 'video', label: 'Birlikte Video İzle', icon: 'movie' }
                ],
                onChange: (v) => { rdState.roomModeVal = v; }
            });
        }
        const catMount = document.getElementById('roomCategorySelectMount');
        if (catMount && !rdState.roomCatSelect) {
            rdState.roomCatSelect = new M3UI.M3Select(catMount, {
                value: 'Müzik',
                options: [
                    { value: 'Müzik', label: 'Müzik', icon: 'album' },
                    { value: 'Sinema', label: 'Sinema & Video', icon: 'theaters' },
                    { value: 'Chill', label: 'Sohbet & Lo-Fi', icon: 'headphones' },
                    { value: 'Oyun', label: 'Oyun Müzikleri', icon: 'stadia_controller' }
                ],
                onChange: (v) => { rdState.roomCatVal = v; }
            });
        }
        const maxMount = document.getElementById('roomMaxSelectMount');
        if (maxMount && !rdState.roomMaxSelect) {
            rdState.roomMaxSelect = new M3UI.M3Select(maxMount, {
                value: '15',
                options: [
                    { value: '2', label: '2 Kişi', icon: 'group' },
                    { value: '5', label: '5 Kişi', icon: 'group' },
                    { value: '10', label: '10 Kişi', icon: 'groups' },
                    { value: '15', label: '15 Kişi', icon: 'groups' },
                    { value: '30', label: '30 Kişi', icon: 'stadium' },
                    { value: '50', label: '50 Kişi', icon: 'public' }
                ],
                onChange: (v) => { rdState.roomMaxVal = v; }
            });
        }
    }

    function detachTheaterIfNeeded() {
        if (rdState.activeRoomDetail) window.ZaynoraPlayer.detachTheaterTarget();
    }

    function renderRooms() {
        const grid = document.getElementById('roomsGrid');
        if (!grid) return;
        const rooms = window.App.state.rooms || [];
        document.getElementById('roomsNavCount').textContent = String(rooms.length);
        if (!rooms.length) {
            grid.innerHTML = `
                <div class="empty-state" style="grid-column:1/-1;">
                    <span class="ms-icon">podcasts</span>
                    <h3>Aktif oda henüz yok</h3>
                    <p>İlk müzik veya video odasını aç ve arkadaşlarını davet et.</p>
                </div>`;
            return;
        }
        grid.innerHTML = rooms.map((r) => `
            <article class="room-card" onclick="ZaynoraRoomsDM.openRoom(${r.id})">
                <div class="rc-cover">
                    <img src="${esc(r.media_thumb || 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg')}" alt="">
                    <div class="rc-cover-scrim"></div>
                    <div class="rc-top-pills">
                        <span class="rc-cat-pill">${r.room_mode === 'video' ? 'Video İzleme' : esc(r.category)}</span>
                        <span class="rc-listeners-pill"><span class="ms-icon" style="font-size:14px;">headphones</span> ${r.listeners_count}/${r.max_listeners}</span>
                    </div>
                    <div class="rc-bottom-track">
                        <strong>${esc(r.media_title || 'Medya Seçilmedi')}</strong>
                        <span>${esc(r.media_author || '')}</span>
                    </div>
                </div>
                <div class="rc-body">
                    <div class="rc-title">${esc(r.title)}</div>
                    <div class="rc-desc">${esc(r.description || 'Birlikte dinleme & sohbet')}</div>
                    <div class="rc-footer">
                        <div class="rc-host">
                            ${window.App.renderAvatar({ username: r.host_username, display_name: r.host_username, avatar_color: '#5B76E8' }, 24)}
                            <span>@${esc(r.host_username)}</span>
                        </div>
                        <div class="avatar-stack">
                            ${(r.participants || []).slice(0, 4).map((p) => window.App.renderAvatar(p, 24)).join('')}
                        </div>
                    </div>
                </div>
            </article>`).join('');
    }

    function openCreateRoomModal() {
        if (!window.App.state.me) { window.App.openAuthModal('login'); return; }
        const mine = (window.App.state.rooms || []).find((r) => r.host_username === window.App.state.me.username);
        if (mine) {
            M3UI.showToast({
                title: 'Zaten 1 aktif odan var',
                body: `"${mine.title}" odasını kapatmadan ikinci odayı açamazsın.`,
                icon: 'info',
                onClick: () => openRoom(mine.id)
            });
            openRoom(mine.id);
            return;
        }
        rdState.createRoomSelected = null;
        document.getElementById('newRoomTitle').value = '';
        document.getElementById('newRoomDesc').value = '';
        document.getElementById('newRoomMediaQuery').value = '';
        document.getElementById('newRoomPickerResults').innerHTML = '';
        document.getElementById('newRoomSelectedPreview').classList.add('hidden');
        document.getElementById('createRoomError').textContent = '';
        initCreateRoomControls();
        M3UI.openModal('createRoomModal');
    }

    async function searchRoomPicker() {
        const q = document.getElementById('newRoomMediaQuery').value.trim();
        if (!q || !window.App.canRunClientSearch(q)) return;
        const lower = q.toLowerCase();
        if (lower.startsWith('http') && (lower.includes('.mp4') || lower.includes('.webm') || lower.includes('.ogg'))) {
            selectRoomPickerMedia({ video_id: q, title: 'Doğrudan Video Akışı', author: 'MP4 / WebM', thumb: 'https://i.ytimg.com/vi/4xDzrJKXOOY/hqdefault.jpg' });
            return;
        }
        const list = document.getElementById('newRoomPickerResults');
        list.innerHTML = `<div style="padding:8px;font-size:12.5px;color:var(--md-on-surface-variant);">Aranıyor...</div>`;
        try {
            const res = await window.App.api(`/api/youtube/search?q=${encodeURIComponent(q)}`);
            if (res.length === 1 && q.startsWith('http')) { selectRoomPickerMedia(res[0]); list.innerHTML = ''; return; }
            list.innerHTML = res.slice(0, 6).map((item) => `
                <div class="picker-item" onclick='ZaynoraRoomsDM.selectRoomPickerMedia(${JSON.stringify(item).replace(/'/g, "&#39;")})'>
                    <img src="${esc(item.thumb)}" alt="">
                    <div style="min-width:0;flex:1;">
                        <div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(item.title)}</div>
                        <div style="font-size:11px;color:var(--md-on-surface-variant);">${esc(item.author)}</div>
                    </div>
                </div>`).join('');
        } catch (err) {
            list.innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
        }
    }

    function selectRoomPickerMedia(item) {
        rdState.createRoomSelected = item;
        const p = document.getElementById('newRoomSelectedPreview');
        p.classList.remove('hidden');
        p.innerHTML = `<img src="${esc(item.thumb)}" alt=""><span>${esc(item.title)}</span>`;
    }

    async function submitCreateRoom() {
        const title = document.getElementById('newRoomTitle').value.trim();
        const description = document.getElementById('newRoomDesc').value.trim();
        const url = document.getElementById('newRoomMediaQuery').value.trim();
        const sel = rdState.createRoomSelected;
        const errEl = document.getElementById('createRoomError');
        errEl.textContent = '';
        try {
            const detail = await window.App.api('/api/rooms', {
                method: 'POST',
                body: JSON.stringify({
                    title,
                    description,
                    category: rdState.roomCatVal,
                    room_mode: rdState.roomModeVal,
                    max_listeners: Number(rdState.roomMaxVal) || 15,
                    url: sel ? sel.video_id : url,
                    media_id: sel?.video_id || '',
                    media_title: sel?.title || '',
                    media_author: sel?.author || '',
                    media_thumb: sel?.thumb || ''
                })
            });
            M3UI.closeModal('createRoomModal');
            await window.App.refreshRooms();
            rdState.activeRoomDetail = detail;
            rdState.roomTheaterMinimized = false;
            window.App.navigate('room-detail');
            renderRoomDetail();
            syncRoomPlayer(detail.room, true);
        } catch (err) {
            errEl.textContent = err.message;
        }
    }

    async function openRoom(roomID, opts = {}) {
        const endpoint = window.App.state.me ? `/api/rooms/${roomID}/join` : `/api/rooms/${roomID}`;
        const method = window.App.state.me ? 'POST' : 'GET';
        try {
            const detail = await window.App.api(endpoint, { method });
            rdState.activeRoomDetail = detail;
            rdState.roomTheaterMinimized = false;
            window.App.navigate('room-detail', { replaceUrl: opts.replaceUrl });
            renderRoomDetail();
            syncRoomPlayer(detail.room, true);
        } catch (err) {
            M3UI.showToast({ title: 'Odaya girilemedi', body: err.message, icon: 'error' });
            window.App.navigate('rooms');
        }
    }

    async function refreshActiveRoomReadOnly(roomID) {
        try {
            const detail = await window.App.api(`/api/rooms/${roomID}`);
            rdState.activeRoomDetail = detail;
            if (window.App.state.view === 'room-detail') renderRoomDetail();
        } catch (_) {}
    }

    async function leaveCurrentRoom() {
        const rid = rdState.activeRoomDetail?.room?.id;
        window.ZaynoraPlayer.detachTheaterTarget();
        rdState.activeRoomDetail = null;
        if (rid && window.App.state.me) {
            try { await window.App.api(`/api/rooms/${rid}/leave`, { method: 'POST' }); } catch (_) {}
        }
        window.App.navigate('rooms');
    }

    function toggleRoomTheater() {
        rdState.roomTheaterMinimized = !rdState.roomTheaterMinimized;
        renderRoomDetail();
    }

    function syncRoomPlayer(room, loadNew) {
        if (!room || !room.media_id) return;
        const pos = Math.max(0, Math.floor(room.position_sec || 0));
        if (loadNew) {
            window.ZaynoraPlayer.play({
                video_id: room.media_id,
                title: room.media_title,
                author: room.media_author,
                thumb: room.media_thumb
            }, { startSeconds: pos });
            if (room.is_paused) {
                setTimeout(() => window.ZaynoraPlayer.pause(), 450);
            }
            return;
        }
        const cur = window.ZaynoraPlayer.getCurrentSeconds();
        if (Math.abs(cur - pos) > 2.5) {
            window.ZaynoraPlayer.seekTo(pos);
        }
        if (room.is_paused) window.ZaynoraPlayer.pause();
        else window.ZaynoraPlayer.resume();
    }

    function renderRoomDetail() {
        const root = document.getElementById('roomDetailRoot');
        const detail = rdState.activeRoomDetail;
        if (!root || !detail) return;
        const r = detail.room;
        const me = window.App.state.me;
        const isHost = Boolean(me && me.username === r.host_username);
        const showTheater = Boolean(!rdState.roomTheaterMinimized && r.media_id);

        if (!showTheater) window.ZaynoraPlayer.detachTheaterTarget();

        root.innerHTML = `
            <div class="room-stage-layout">
                <div class="room-stage-card">
                    <div class="room-stage-top">
                        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
                            <button class="m3-btn m3-btn-tonal small" onclick="ZaynoraRoomsDM.leaveCurrentRoom()">
                                <span class="ms-icon">arrow_back</span>
                                <span>Odalar</span>
                            </button>
                            <div>
                                <h2 style="font-size:21px;">${esc(r.title)}</h2>
                                <p style="font-size:12.5px;color:var(--md-on-surface-variant);">
                                    Kurucu: @${esc(r.host_username)} · ${r.listeners_count}/${r.max_listeners} kişi · ${r.room_mode === 'video' ? 'Video İzleme' : esc(r.category)}
                                </p>
                            </div>
                        </div>
                        <div style="display:flex;gap:8px;flex-wrap:wrap;">
                            <button class="m3-btn m3-btn-tonal small" onclick="ZaynoraRoomsDM.toggleRoomTheater()">
                                <span class="ms-icon">${rdState.roomTheaterMinimized ? 'ondemand_video' : 'music_note'}</span>
                                <span>${rdState.roomTheaterMinimized ? 'Ekranı Büyüt' : 'Küçük Mod'}</span>
                            </button>
                            <button class="m3-btn m3-btn-tonal small" onclick="ZaynoraRoomsDM.syncCurrentRoom()">
                                <span class="ms-icon">sync</span>
                                <span>Senkronize Et</span>
                            </button>
                            ${isHost ? `<button class="m3-btn m3-btn-outlined small" onclick="ZaynoraRoomsDM.deleteRoom(${r.id})" style="color:var(--md-dnd);"><span class="ms-icon">delete</span><span>Odayı Kapat</span></button>` : ''}
                        </div>
                    </div>

                    ${showTheater ? `
                    <div class="room-theater-box">
                        <div class="reaction-burst-layer" id="reactionBurstLayer"></div>
                        <div class="room-theater-slot" id="roomTheaterSlot"></div>
                        <div class="theater-controls-bar">
                            <button class="m3-icon-btn" onclick="ZaynoraPlayer.togglePlay()"><span class="ms-icon" id="theaterPlayIcon">pause</span></button>
                            <span class="mono pd-time" id="theaterElapsed">0:00</span>
                            <input type="range" id="theaterSeekRange" min="0" max="1000" value="0" class="m3-slider" style="flex:1;">
                            <span class="mono pd-time" id="theaterDuration">0:00</span>
                            <button class="m3-icon-btn" onclick="ZaynoraRoomsDM.fullscreenTheater()" title="Tam Ekran"><span class="ms-icon">fullscreen</span></button>
                        </div>
                    </div>` : `
                    <div class="room-hero-media">
                        <div class="reaction-burst-layer" id="reactionBurstLayer"></div>
                        <img class="room-hero-thumb" src="${esc(r.media_thumb || 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg')}" alt="">
                        <div style="min-width:0;flex:1;">
                            <div class="eyebrow">${r.is_paused ? 'DURAKLATILDI' : 'CANLI OYNATILIYOR'}</div>
                            <h3 style="font-size:17px;">${esc(r.media_title || 'Henüz medya seçilmedi')}</h3>
                            <p style="font-size:13px;color:var(--md-on-surface-variant);">${esc(r.media_author || '')}</p>
                        </div>
                    </div>`}

                    <div class="room-reactions-bar">
                        <span style="font-size:12.5px;color:var(--md-on-surface-variant);margin-right:4px;">Canlı Tepki:</span>
                        ${['🎵', '🔥', '👏', '💜', '✨'].map((em) => `<button class="m3-chip small" onclick="ZaynoraRoomsDM.sendRoomReaction(${r.id}, '${em}')">${em}</button>`).join('')}
                    </div>

                    ${isHost ? `
                    <div class="room-host-controls">
                        <div class="eyebrow" style="margin-bottom:8px;">KURUCU YAYIN KONTROLLERİ</div>
                        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
                            <button class="m3-btn m3-btn-tonal small" onclick="ZaynoraRoomsDM.hostRoomMedia(${r.id}, '${r.is_paused ? 'resume' : 'pause'}')">
                                <span class="ms-icon">${r.is_paused ? 'play_arrow' : 'pause'}</span>
                                <span>${r.is_paused ? 'Yayını Devam Ettir' : 'Herkes İçin Duraklat'}</span>
                            </button>
                            <button class="m3-btn m3-btn-outlined small" onclick="ZaynoraRoomsDM.hostRoomQueueNext(${r.id})">
                                <span class="ms-icon">skip_next</span>
                                <span>Sıradakini Başlat</span>
                            </button>
                        </div>
                        <div class="room-yt-picker-row">
                            <input type="text" id="hostNewTrackInput" class="m3-input" placeholder="Yeni parça ara veya YouTube / .mp4 linki gir..." onkeydown="if(event.key==='Enter') ZaynoraRoomsDM.hostChangeTrack(${r.id})">
                            <button class="m3-btn m3-btn-filled small" onclick="ZaynoraRoomsDM.hostChangeTrack(${r.id})">Ara / Değiştir</button>
                        </div>
                        <div id="hostTrackSearchResults" class="picker-results-list" style="margin-top:8px;"></div>
                    </div>` : ''}

                    <div style="margin-bottom:16px;">
                        <strong style="font-size:14px;display:block;margin-bottom:2px;">Sıradaki Parçalar (${detail.queue?.length || 0})</strong>
                        <div style="font-size:12px;color:var(--md-on-surface-variant);margin-bottom:8px;">Beğendiğin parçaya oy ver — en çok oy alan sıradaki parça olur.</div>
                        ${me ? `<div class="room-yt-picker-row" style="margin-bottom:8px;">
                            <input type="text" id="roomAddQueueInput" class="m3-input" placeholder="Parça ara veya YouTube / .mp4 linki yapıştır..." onkeydown="if(event.key==='Enter') ZaynoraRoomsDM.searchOrAddRoomQueue(${r.id})">
                            <button class="m3-btn m3-btn-tonal small" onclick="ZaynoraRoomsDM.searchOrAddRoomQueue(${r.id})">Ara / Ekle</button>
                        </div>
                        <div id="roomQueueSearchResults" class="picker-results-list" style="margin-bottom:10px;"></div>` : ''}
                        <div style="display:flex;flex-direction:column;gap:6px;">
                            ${(detail.queue || []).map((q, qi) => {
                                const voted = Boolean(me && (q.voters || []).includes(me.username));
                                return `
                                <div class="picker-item room-queue-item${qi === 0 && q.votes > 0 ? ' is-top-voted' : ''}" style="cursor:default;">
                                    ${me ? `<button type="button" class="room-vote-btn${voted ? ' is-voted' : ''}" onclick="ZaynoraRoomsDM.voteRoomQueue(${r.id}, ${q.id})" title="${voted ? 'Oyunu geri al' : 'Bu parçaya oy ver'}" aria-pressed="${voted}">
                                        <span class="ms-icon">${voted ? 'thumb_up' : 'thumb_up_off_alt'}</span>
                                        <span class="room-vote-count">${q.votes || 0}</span>
                                    </button>` : `<span class="room-vote-btn is-static"><span class="ms-icon">thumb_up_off_alt</span><span class="room-vote-count">${q.votes || 0}</span></span>`}
                                    <img src="${esc(q.media_thumb)}" alt="">
                                    <div style="min-width:0;flex:1;">
                                        <div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(q.media_title)}</div>
                                        <div style="font-size:11px;color:var(--md-on-surface-variant);">Ekleyen: @${esc(q.added_by)}</div>
                                    </div>
                                    ${(isHost || me?.username === q.added_by) ? `<button class="m3-icon-btn" onclick="ZaynoraRoomsDM.removeRoomQueue(${r.id}, ${q.id})"><span class="ms-icon" style="font-size:18px;">close</span></button>` : ''}
                                </div>`;
                            }).join('') || `<div style="font-size:12.5px;color:var(--md-on-surface-variant);">Sırada bekleyen parça yok.</div>`}
                        </div>
                    </div>

                    <div>
                        <strong style="font-size:14px;display:block;margin-bottom:8px;">Odadaki Kişiler (${detail.participants?.length || 0}/${r.max_listeners})</strong>
                        <div style="display:flex;flex-wrap:wrap;gap:8px;">
                            ${(detail.participants || []).map((p) => `
                                <div class="room-participant-chip">
                                    ${window.App.renderAvatar(p, 24)}
                                    <span onclick="App.openProfileModal('${esc(p.username)}')" style="cursor:pointer;">${esc(p.display_name)}</span>
                                    ${(isHost && p.username !== r.host_username) ? `
                                        <button class="m3-icon-btn" style="width:22px;height:22px;" onclick="ZaynoraRoomsDM.kickFromRoom(${r.id}, '${esc(p.username)}')" title="Odadan At">
                                            <span class="ms-icon" style="font-size:15px;color:var(--md-dnd);">person_remove</span>
                                        </button>` : ''}
                                </div>`).join('')}
                        </div>
                    </div>
                </div>

                <div class="room-side-panel">
                    <h3 style="font-size:16px;margin-bottom:6px;">Oda Sohbeti</h3>
                    <div class="room-chat-box">
                        <div class="room-chat-messages" id="roomChatMessages">
                            ${(detail.messages || []).map((m, i, arr) => renderRoomChatRowHtml(m, i > 0 ? arr[i - 1] : null)).join('')}
                        </div>
                        <div class="room-yt-picker-row" style="margin-top:8px;">
                            <button class="m3-icon-btn" title="GIF Gönder" onclick="App.toggleGifPicker('room', this)">
                                <span class="ms-icon">gif_box</span>
                            </button>
                            <input type="text" id="roomChatInput" class="m3-input" placeholder="Odaya mesaj yaz..." onkeydown="if(event.key==='Enter') ZaynoraRoomsDM.sendRoomChat(${r.id})">
                            <button class="m3-btn m3-btn-filled small" onclick="ZaynoraRoomsDM.sendRoomChat(${r.id})">Gönder</button>
                        </div>
                    </div>
                </div>
            </div>`;

        if (showTheater) {
            const slot = document.getElementById('roomTheaterSlot');
            if (slot) window.ZaynoraPlayer.attachTheaterTarget(slot);
            window.ZaynoraPlayer.bindSeekSlider(document.getElementById('theaterSeekRange'), true);
        }
        window.App.activateAvatarDecorations(root);
        const chatScroll = document.getElementById('roomChatMessages');
        if (chatScroll) chatScroll.scrollTop = chatScroll.scrollHeight;
    }

    function fullscreenTheater() {
        const box = document.getElementById('videoStage');
        if (box?.requestFullscreen) box.requestFullscreen().catch(() => {});
    }

    function isGroupedRoomMsg(prev, cur) {
        if (!prev || !cur || prev.sender !== cur.sender) return false;
        const m1 = /^(\d{1,2}):(\d{2})$/.exec((prev.created_at || '').trim());
        const m2 = /^(\d{1,2}):(\d{2})$/.exec((cur.created_at || '').trim());
        if (!m1 || !m2) return true;
        const t1 = Number(m1[1]) * 60 + Number(m1[2]);
        const t2 = Number(m2[1]) * 60 + Number(m2[2]);
        const diff = t2 >= t1 ? t2 - t1 : (t2 + 1440) - t1;
        return diff <= 5;
    }

    function renderRoomChatRowHtml(m, prev) {
        const me = window.App.state.me?.username;
        const canDel = me && (m.sender === me || rdState.activeRoomDetail?.room?.host_username === me);
        const grouped = isGroupedRoomMsg(prev, m);
        const bodyHtml = `
            ${m.content ? `<div class="room-chat-text">${esc(m.content)}</div>` : ''}
            ${m.gif_url ? `<img src="${esc(m.gif_url)}" class="chat-gif-img" loading="lazy">` : ''}`;
        const delBtn = canDel ? `<div class="room-chat-actions"><button class="msg-del-btn" onclick="ZaynoraRoomsDM.deleteRoomChat(${rdState.activeRoomDetail?.room?.id || 0}, ${m.id})" title="Sil"><span class="ms-icon" style="font-size:15px;">delete</span></button></div>` : '';

        if (grouped) {
            return `
                <div class="room-chat-row is-continuation" id="rcmsg-${m.id}">
                    <span class="room-chat-gutter"><span class="room-chat-gutter-time">${esc(m.created_at)}</span></span>
                    <div class="room-chat-content">${bodyHtml}</div>
                    ${delBtn}
                </div>`;
        }
        return `
            <div class="room-chat-row is-group-start" id="rcmsg-${m.id}">
                <div class="room-chat-av-slot" onclick="App.openProfileModal('${esc(m.sender)}')">
                    ${window.App.renderAvatar(window.App.enrichAvatarUser(m), 30)}
                </div>
                <div class="room-chat-content">
                    <div class="room-chat-head">
                        <strong onclick="App.openProfileModal('${esc(m.sender)}')">${esc(m.display_name)}</strong>
                        <span>${esc(m.created_at)}</span>
                    </div>
                    ${bodyHtml}
                </div>
                ${delBtn}
            </div>`;
    }

    function appendRoomChatMessage(m) {
        if (!rdState.activeRoomDetail) return;
        rdState.activeRoomDetail.messages = rdState.activeRoomDetail.messages || [];
        if (rdState.activeRoomDetail.messages.some((x) => x.id === m.id)) return;
        const prev = rdState.activeRoomDetail.messages[rdState.activeRoomDetail.messages.length - 1] || null;
        rdState.activeRoomDetail.messages.push(m);
        const box = document.getElementById('roomChatMessages');
        if (box) {
            box.insertAdjacentHTML('beforeend', renderRoomChatRowHtml(m, prev));
            window.App.activateAvatarDecorations(box);
            box.scrollTop = box.scrollHeight;
        }
    }

    function handleRoomChatDeleted(msgID) {
        if (!rdState.activeRoomDetail || !msgID) return;
        rdState.activeRoomDetail.messages = (rdState.activeRoomDetail.messages || []).filter((m) => m.id !== msgID);
        const box = document.getElementById('roomChatMessages');
        if (box) {
            const top = box.scrollTop;
            box.innerHTML = rdState.activeRoomDetail.messages.map((m, i, arr) => renderRoomChatRowHtml(m, i > 0 ? arr[i - 1] : null)).join('');
            window.App.activateAvatarDecorations(box);
            box.scrollTop = top;
        }
    }

    function spawnReactionEmoji(emoji) {
        const layer = document.getElementById('reactionBurstLayer');
        if (!layer) return;
        const node = document.createElement('span');
        node.className = 'floating-emoji';
        node.textContent = emoji;
        node.style.left = `${15 + Math.random() * 70}%`;
        layer.appendChild(node);
        setTimeout(() => node.remove(), 1650);
    }

    function syncCurrentRoom() {
        if (rdState.activeRoomDetail?.room) syncRoomPlayer(rdState.activeRoomDetail.room, false);
    }

    async function sendRoomReaction(roomID, emoji) {
        if (!window.App.state.me) { window.App.openAuthModal('login'); return; }
        await window.App.api(`/api/rooms/${roomID}/react`, { method: 'POST', body: JSON.stringify({ emoji }) });
    }

    async function sendRoomChat(roomID, gifUrl = '') {
        if (!window.App.state.me) { window.App.openAuthModal('login'); return; }
        const inp = document.getElementById('roomChatInput');
        const content = inp ? inp.value.trim() : '';
        if (!content && !gifUrl) return;
        if (inp) inp.value = '';
        try {
            await window.App.api(`/api/rooms/${roomID}/chat`, { method: 'POST', body: JSON.stringify({ content, gif_url: gifUrl }) });
        } catch (err) {
            M3UI.showToast({ title: 'Gönderilemedi', body: err.message, icon: 'error' });
        }
    }

    async function deleteRoomChat(roomID, msgID) {
        try { await window.App.api(`/api/rooms/${roomID}/chat/${msgID}`, { method: 'DELETE' }); }
        catch (err) { M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' }); }
    }

    async function kickFromRoom(roomID, username) {
        try {
            await window.App.api(`/api/rooms/${roomID}/kick`, { method: 'POST', body: JSON.stringify({ username }) });
            M3UI.showToast({ title: 'Kullanıcı atıldı', body: `@${username}`, icon: 'person_remove' });
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    async function hostRoomMedia(roomID, action) {
        const pos = window.ZaynoraPlayer.getCurrentSeconds();
        try { await window.App.api(`/api/rooms/${roomID}/media`, { method: 'POST', body: JSON.stringify({ action, position: pos }) }); }
        catch (err) { M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' }); }
    }

    function isDirectMediaLink(val) {
        const v = (val || '').trim().toLowerCase();
        return v.includes('youtube.com/') || v.includes('youtu.be/') || v.includes('music.youtube.com/')
            || (v.startsWith('http') && (v.includes('.mp4') || v.includes('.webm') || v.includes('.ogg')));
    }

    async function hostChangeTrack(roomID) {
        const inp = document.getElementById('hostNewTrackInput');
        const list = document.getElementById('hostTrackSearchResults');
        const val = (inp?.value || '').trim();
        if (!val) return;
        if (isDirectMediaLink(val)) {
            try {
                await window.App.api(`/api/rooms/${roomID}/media`, { method: 'POST', body: JSON.stringify({ action: 'change', url: val }) });
                if (inp) inp.value = '';
                if (list) list.innerHTML = '';
            } catch (err) {
                M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
            }
            return;
        }
        if (!window.App.canRunClientSearch(val) || !list) return;
        list.innerHTML = `<div style="padding:8px;font-size:12.5px;color:var(--md-on-surface-variant);">Aranıyor...</div>`;
        try {
            const res = await window.App.api(`/api/youtube/search?q=${encodeURIComponent(val)}`);
            rdState.hostSearchResults = (res || []).slice(0, 6);
            list.innerHTML = rdState.hostSearchResults.map((item, idx) => `
                <div class="picker-item" onclick="ZaynoraRoomsDM.pickHostTrack(${roomID}, ${idx})">
                    <img src="${esc(item.thumb)}" alt="">
                    <div style="min-width:0;flex:1;">
                        <div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(item.title)}</div>
                        <div style="font-size:11px;color:var(--md-on-surface-variant);">${esc(item.author || '')}${item.duration ? ` · ${esc(item.duration)}` : ''}</div>
                    </div>
                    <span class="m3-btn m3-btn-filled small">Başlat</span>
                </div>`).join('') || `<div style="padding:8px;font-size:12.5px;color:var(--md-on-surface-variant);">Sonuç bulunamadı.</div>`;
        } catch (err) {
            list.innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
        }
    }

    async function pickHostTrack(roomID, idx) {
        const item = rdState.hostSearchResults[idx];
        if (!item) return;
        try {
            await window.App.api(`/api/rooms/${roomID}/media`, {
                method: 'POST',
                body: JSON.stringify({ action: 'change', media_id: item.video_id, title: item.title, author: item.author, thumb: item.thumb })
            });
            const inp = document.getElementById('hostNewTrackInput');
            const list = document.getElementById('hostTrackSearchResults');
            if (inp) inp.value = '';
            if (list) list.innerHTML = '';
            rdState.hostSearchResults = [];
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    async function searchOrAddRoomQueue(roomID) {
        const inp = document.getElementById('roomAddQueueInput');
        const list = document.getElementById('roomQueueSearchResults');
        const val = (inp?.value || '').trim();
        if (!val) return;
        if (isDirectMediaLink(val)) {
            try {
                await window.App.api(`/api/rooms/${roomID}/queue`, { method: 'POST', body: JSON.stringify({ action: 'add', url: val }) });
                if (inp) inp.value = '';
                if (list) list.innerHTML = '';
                M3UI.showToast({ title: 'Sıraya eklendi', icon: 'queue_music' });
            } catch (err) {
                M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
            }
            return;
        }
        if (!window.App.canRunClientSearch(val) || !list) return;
        list.innerHTML = `<div style="padding:8px;font-size:12.5px;color:var(--md-on-surface-variant);">Aranıyor...</div>`;
        try {
            const res = await window.App.api(`/api/youtube/search?q=${encodeURIComponent(val)}`);
            rdState.queueSearchResults = (res || []).slice(0, 6);
            list.innerHTML = rdState.queueSearchResults.map((item, idx) => `
                <div class="picker-item" onclick="ZaynoraRoomsDM.addPickedQueueItem(${roomID}, ${idx})">
                    <img src="${esc(item.thumb)}" alt="">
                    <div style="min-width:0;flex:1;">
                        <div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(item.title)}</div>
                        <div style="font-size:11px;color:var(--md-on-surface-variant);">${esc(item.author || '')}${item.duration ? ` · ${esc(item.duration)}` : ''}</div>
                    </div>
                    <span class="m3-btn m3-btn-tonal small">+ Sıraya Ekle</span>
                </div>`).join('') || `<div style="padding:8px;font-size:12.5px;color:var(--md-on-surface-variant);">Sonuç bulunamadı.</div>`;
        } catch (err) {
            list.innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
        }
    }

    async function addPickedQueueItem(roomID, idx) {
        const item = rdState.queueSearchResults[idx];
        if (!item) return;
        try {
            await window.App.api(`/api/rooms/${roomID}/queue`, {
                method: 'POST',
                body: JSON.stringify({
                    action: 'add',
                    media_id: item.video_id,
                    title: item.title,
                    author: item.author,
                    thumb: item.thumb,
                    duration: item.duration || ''
                })
            });
            const inp = document.getElementById('roomAddQueueInput');
            const list = document.getElementById('roomQueueSearchResults');
            if (inp) inp.value = '';
            if (list) list.innerHTML = '';
            rdState.queueSearchResults = [];
            M3UI.showToast({ title: 'Sıraya eklendi', body: item.title, icon: 'queue_music' });
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    async function addRoomQueueItem(roomID) { return searchOrAddRoomQueue(roomID); }

    async function hostRoomQueueNext(roomID) {
        try { await window.App.api(`/api/rooms/${roomID}/queue`, { method: 'POST', body: JSON.stringify({ action: 'next' }) }); } catch (_) {}
    }

    async function voteRoomQueue(roomID, qid) {
        try {
            await window.App.api(`/api/rooms/${roomID}/queue`, { method: 'POST', body: JSON.stringify({ action: 'vote', queue_id: qid }) });
        } catch (err) {
            M3UI.showToast({ title: 'Oy verilemedi', body: err.message, icon: 'error' });
        }
    }

    async function removeRoomQueue(roomID, qid) {
        try { await window.App.api(`/api/rooms/${roomID}/queue`, { method: 'POST', body: JSON.stringify({ action: 'remove', queue_id: qid }) }); } catch (_) {}
    }

    async function deleteRoom(roomID) {
        try {
            window.ZaynoraPlayer.detachTheaterTarget();
            await window.App.api(`/api/rooms/${roomID}`, { method: 'DELETE' });
            rdState.activeRoomDetail = null;
            await window.App.refreshRooms();
            window.App.navigate('rooms');
            M3UI.showToast({ title: 'Oda kapatıldı', icon: 'delete' });
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    Object.assign(window.ZaynoraRoomsDM, {
        initCreateRoomControls,
        detachTheaterIfNeeded,
        renderRooms,
        openCreateRoomModal,
        searchRoomPicker,
        selectRoomPickerMedia,
        submitCreateRoom,
        openRoom,
        refreshActiveRoomReadOnly,
        leaveCurrentRoom,
        toggleRoomTheater,
        syncRoomPlayer,
        renderRoomDetail,
        fullscreenTheater,
        appendRoomChatMessage,
        handleRoomChatDeleted,
        spawnReactionEmoji,
        syncCurrentRoom,
        sendRoomReaction,
        sendRoomChat,
        deleteRoomChat,
        kickFromRoom,
        hostRoomMedia,
        hostChangeTrack,
        pickHostTrack,
        searchOrAddRoomQueue,
        addPickedQueueItem,
        addRoomQueueItem,
        hostRoomQueueNext,
        removeRoomQueue,
        voteRoomQueue,
        deleteRoom
    });
})();
