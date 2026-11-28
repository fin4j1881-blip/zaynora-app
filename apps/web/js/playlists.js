/* ============================================================
   ZAYNORA Playlists Module
   - Create / Delete / Toggle Public or Private
   - Drag-and-Drop & Button Track Reordering
   - YouTube Playlist URL One-Click Import
   - Save / Unsave Other Users' Public Playlists (Own Forbidden)
   ============================================================ */

(function () {
    const pState = {
        mine: [],
        saved: [],
        publicList: [],
        activePlaylist: null,
        dirTab: 'mine',
        newIsPublic: true,
        pendingTrackToAdd: null,
        draggingTrackId: 0
    };

    const esc = (s) => M3UI.escapeHtml(s);

    async function refreshPlaylists() {
        try {
            const res = await window.App.api('/api/playlists');
            pState.mine = res.mine || [];
            pState.saved = res.saved || [];
            pState.publicList = res.public || [];
            if (window.App.state.view === 'playlists') renderView();
        } catch (_) {}
    }

    async function openPlaylist(pubID, pushUrl = true) {
        try {
            const pl = await window.App.api(`/api/playlists/${encodeURIComponent(pubID)}`);
            pState.activePlaylist = pl;
            window.App.state.view = 'playlists';
            document.querySelectorAll('.view-section').forEach((s) => s.classList.add('hidden'));
            document.getElementById('view-playlists')?.classList.remove('hidden');
            document.getElementById('stageViewport')?.classList.remove('fullbleed-view');
            document.querySelectorAll('.m3-nav-item').forEach((b) => {
                b.classList.toggle('active', b.getAttribute('data-view') === 'playlists');
            });
            if (pushUrl) {
                history.pushState(null, '', `/playlist/${encodeURIComponent(pl.public_id)}`);
            }
            renderView();
        } catch (err) {
            M3UI.showToast({ title: 'Playlist açılamadı', body: err.message, icon: 'error' });
        }
    }

    function backToDirectory() {
        pState.activePlaylist = null;
        if (location.pathname.startsWith('/playlist/')) {
            history.pushState(null, '', '/playlistler');
        }
        renderView();
    }

    function setDirTab(tab) {
        pState.dirTab = tab;
        renderView();
    }

    function renderPlaylistCard(pl) {
        const cover = pl.cover_url || pl.tracks?.[0]?.media_thumb || 'https://i.ytimg.com/vi/5qap5aO4i9A/hqdefault.jpg';
        return `
            <article class="pl-card" onclick="ZaynoraPlaylists.openPlaylist('${esc(pl.public_id)}')">
                <div class="pl-card-cover">
                    <img src="${esc(cover)}" alt="">
                    <div class="pl-card-badges">
                        <span class="pl-pill">${pl.is_public ? 'Herkese Açık' : 'Gizli'}</span>
                        <span class="pl-pill mono">${esc(pl.public_id)}</span>
                    </div>
                </div>
                <div class="pl-card-body">
                    <div class="pl-card-title">${esc(pl.title)}</div>
                    <div class="pl-card-desc">${esc(pl.description || 'Açıklama eklenmemiş.')}</div>
                    <div class="rc-footer" style="margin-top:auto;">
                        <span class="rc-host">@${esc(pl.owner_username)}</span>
                        <span class="mono" style="font-size:12px;color:var(--md-on-surface-variant);">${pl.tracks_count || 0} parça</span>
                    </div>
                </div>
            </article>`;
    }

    function renderDirectory() {
        const root = document.getElementById('playlistsRoot');
        if (!root) return;
        const me = window.App.state.me;
        const list = pState.dirTab === 'mine' ? pState.mine
            : pState.dirTab === 'saved' ? pState.saved
            : pState.publicList;

        const emptyMsg = pState.dirTab === 'mine'
            ? (me ? 'Henüz kendi çalma listeni oluşturmadın. Yukarıdan sıfırdan kur veya YouTube linkiyle aktar.' : 'Kendi listelerini yönetmek için giriş yapabilirsin.')
            : pState.dirTab === 'saved'
                ? 'Başkalarının herkese açık listelerini inceleyip "Listeyi Kaydet" diyerek buraya ekleyebilirsin.'
                : 'Henüz herkese açık liste bulunmuyor.';

        root.innerHTML = `
            <div class="section-header">
                <div>
                    <div class="eyebrow">ÇALMA LİSTELERİ &amp; YOUTUBE AKTARMA</div>
                    <h1>Playlistler</h1>
                    <p>Kendi listelerini oluştur, YouTube çalma listelerini içe aktar, sırala veya başkalarının listelerini kaydet.</p>
                </div>
                <button class="m3-btn m3-btn-filled" onclick="ZaynoraPlaylists.openCreateModal()">
                    <span class="ms-icon">playlist_add</span>
                    <span>Yeni Playlist / YouTube Aktar</span>
                </button>
            </div>

            <div class="filter-chips" style="margin-bottom:20px;">
                <button class="m3-chip ${pState.dirTab === 'mine' ? 'active' : ''}" onclick="ZaynoraPlaylists.setDirTab('mine')">Listelerim (${pState.mine.length})</button>
                <button class="m3-chip ${pState.dirTab === 'saved' ? 'active' : ''}" onclick="ZaynoraPlaylists.setDirTab('saved')">Kaydettiklerim (${pState.saved.length})</button>
                <button class="m3-chip ${pState.dirTab === 'public' ? 'active' : ''}" onclick="ZaynoraPlaylists.setDirTab('public')">Herkese Açık (${pState.publicList.length})</button>
            </div>

            ${list.length ? `<div class="playlists-grid">${list.map(renderPlaylistCard).join('')}</div>` : `
                <div class="empty-state">
                    <span class="ms-icon">queue_music</span>
                    <h3>Liste Bulunamadı</h3>
                    <p>${esc(emptyMsg)}</p>
                </div>`}`;
    }

    function renderDetail() {
        const root = document.getElementById('playlistsRoot');
        const pl = pState.activePlaylist;
        if (!root || !pl) return;

        const me = window.App.state.me;
        const isOwner = Boolean(me && me.username === pl.owner_username);
        const tracks = pl.tracks || [];
        const cover = pl.cover_url || tracks[0]?.media_thumb || 'https://i.ytimg.com/vi/5qap5aO4i9A/hqdefault.jpg';

        const ownerActions = isOwner ? `
            <button class="m3-btn m3-btn-tonal small" onclick="ZaynoraPlaylists.toggleVisibility()">
                <span class="ms-icon">${pl.is_public ? 'lock_open' : 'lock'}</span>
                <span>${pl.is_public ? 'Herkese Açık' : 'Gizli'}</span>
            </button>
            <button class="m3-btn m3-btn-outlined small" onclick="ZaynoraPlaylists.deleteCurrentPlaylist()" style="color:var(--md-dnd);">
                <span class="ms-icon">delete</span>
                <span>Sil</span>
            </button>` : `
            <button class="m3-btn ${pl.is_saved ? 'm3-btn-outlined' : 'm3-btn-tonal'} small" onclick="ZaynoraPlaylists.toggleSaveCurrent()">
                <span class="ms-icon">${pl.is_saved ? 'bookmark_remove' : 'bookmark_add'}</span>
                <span>${pl.is_saved ? 'Kayıtlı' : 'Listeyi Kaydet'}</span>
            </button>`;

        root.innerHTML = `
            <div style="margin-bottom:14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <button class="m3-btn m3-btn-tonal small" onclick="ZaynoraPlaylists.backToDirectory()">
                    <span class="ms-icon">arrow_back</span>
                    <span>Playlistler</span>
                </button>
                <div class="my-id-pill" onclick="ZaynoraRoomsDM.copyText('${esc(pl.public_id)}', 'Playlist ID kopyalandı')" title="Paylaşım ID Kopyala">
                    <span class="ms-icon" style="font-size:16px;">tag</span>
                    <span class="mono">${esc(pl.public_id)}</span>
                    <span class="ms-icon" style="font-size:15px;">content_copy</span>
                </div>
            </div>

            <div class="pl-detail-hero">
                <div class="pl-detail-left">
                    <img class="pl-detail-cover" src="${esc(cover)}" alt="">
                    <div style="min-width:0;">
                        <div class="eyebrow">${pl.is_public ? 'HERKESE AÇIK PLAYLIST' : 'GİZLİ PLAYLIST'} · @${esc(pl.owner_username)}</div>
                        <h1 style="font-size:clamp(20px,3vw,26px);margin-bottom:4px;">${esc(pl.title)}</h1>
                        <p style="font-size:13.5px;color:var(--md-on-surface-variant);">${esc(pl.description || 'ZAYNORA Çalma Listesi')} · ${tracks.length} parça</p>
                    </div>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                    <button class="m3-btn m3-btn-filled" onclick="ZaynoraPlaylists.playFromIndex(0)" ${!tracks.length ? 'disabled' : ''}>
                        <span class="ms-icon">play_arrow</span>
                        <span>Tümünü Çal</span>
                    </button>
                    ${ownerActions}
                </div>
            </div>

            ${isOwner ? `
            <div class="quick-broadcast-card" style="margin-bottom:18px;">
                <div class="qb-form" style="max-width:none;flex:1 1 280px;">
                    <input type="text" id="plQuickAddUrl" class="m3-input" placeholder="YouTube parça veya video linki ekle..." onkeydown="if(event.key==='Enter') ZaynoraPlaylists.addTrackByUrl()">
                    <button class="m3-btn m3-btn-tonal" onclick="ZaynoraPlaylists.addTrackByUrl()">Parça Ekle</button>
                </div>
                <div class="qb-form" style="max-width:none;flex:1 1 280px;">
                    <input type="text" id="plImportYtUrl" class="m3-input" placeholder="YouTube Playlist URL'si (list=...) içe aktar..." onkeydown="if(event.key==='Enter') ZaynoraPlaylists.importYouTubeIntoCurrent()">
                    <button class="m3-btn m3-btn-outlined" onclick="ZaynoraPlaylists.importYouTubeIntoCurrent()">YT Aktar</button>
                </div>
            </div>` : ''}

            <div class="pl-track-list" id="plTrackList">
                ${tracks.length ? tracks.map((t, idx) => `
                    <div class="pl-track-row" data-track-id="${t.id}"
                        ${isOwner ? `draggable="true" ondragstart="ZaynoraPlaylists.onDragStart(event, ${t.id})" ondragover="ZaynoraPlaylists.onDragOver(event)" ondragleave="ZaynoraPlaylists.onDragLeave(event)" ondrop="ZaynoraPlaylists.onDrop(event, ${t.id})"` : ''}>
                        ${isOwner ? `<span class="pl-drag-handle" title="Sürükleyip sırala"><span class="ms-icon">drag_indicator</span></span>` : `<span class="mono" style="width:22px;text-align:center;color:var(--md-on-surface-variant);">${idx + 1}</span>`}
                        <img class="pl-track-thumb" src="${esc(t.media_thumb || `https://i.ytimg.com/vi/${t.media_id}/hqdefault.jpg`)}" alt="" onclick="ZaynoraPlaylists.playFromIndex(${idx})">
                        <div class="pl-track-meta" onclick="ZaynoraPlaylists.playFromIndex(${idx})">
                            <div class="pl-track-title">${esc(t.media_title)}</div>
                            <div class="pl-track-sub">${esc(t.media_author || 'YouTube')} ${t.media_duration ? `· ${esc(t.media_duration)}` : ''}</div>
                        </div>
                        <div class="pl-track-actions">
                            <button class="m3-icon-btn" onclick="ZaynoraPlaylists.playFromIndex(${idx})" title="Çal"><span class="ms-icon">play_arrow</span></button>
                            ${isOwner ? `
                                <button class="m3-icon-btn" onclick="ZaynoraPlaylists.moveTrack(${t.id}, -1)" title="Yukarı Taşı"><span class="ms-icon">arrow_upward</span></button>
                                <button class="m3-icon-btn" onclick="ZaynoraPlaylists.moveTrack(${t.id}, 1)" title="Aşağı Taşı"><span class="ms-icon">arrow_downward</span></button>
                                <button class="m3-icon-btn" onclick="ZaynoraPlaylists.removeTrack(${t.id})" title="Kaldır" style="color:var(--md-dnd);"><span class="ms-icon">close</span></button>
                            ` : ''}
                        </div>
                    </div>`).join('') : `
                    <div class="empty-state">
                        <span class="ms-icon">music_off</span>
                        <h3>Bu liste henüz boş</h3>
                        <p>${isOwner ? 'Yukarıdan YouTube şarkısı veya çalma listesi ekleyebilirsin.' : 'Liste sahibi henüz parça eklememiş.'}</p>
                    </div>`}
            </div>`;
    }

    function renderView() {
        if (pState.activePlaylist) renderDetail();
        else renderDirectory();
    }

    function setNewPlPublic(flag) {
        pState.newIsPublic = Boolean(flag);
        document.querySelectorAll('#newPlaylistVisTabs .seg-btn').forEach((b) => {
            b.classList.toggle('active', (b.getAttribute('data-vis') === '1') === pState.newIsPublic);
        });
    }

    function openCreateModal() {
        if (!window.App.state.me) {
            window.App.openAuthModal('login');
            return;
        }
        document.getElementById('newPlaylistTitle').value = '';
        document.getElementById('newPlaylistDesc').value = '';
        document.getElementById('newPlaylistYtUrl').value = '';
        document.getElementById('createPlaylistError').textContent = '';
        setNewPlPublic(true);
        M3UI.openModal('createPlaylistModal');
    }

    async function submitCreatePlaylist() {
        const title = document.getElementById('newPlaylistTitle').value.trim();
        const description = document.getElementById('newPlaylistDesc').value.trim();
        const youtube_url = document.getElementById('newPlaylistYtUrl').value.trim();
        const errEl = document.getElementById('createPlaylistError');
        errEl.textContent = '';

        try {
            const pl = await window.App.api('/api/playlists', {
                method: 'POST',
                body: JSON.stringify({ title, description, is_public: pState.newIsPublic, youtube_url })
            });
            M3UI.closeModal('createPlaylistModal');
            await refreshPlaylists();
            await openPlaylist(pl.public_id);
            M3UI.showToast({ title: 'Playlist oluşturuldu', body: pl.title, icon: 'queue_music' });
        } catch (err) {
            errEl.textContent = err.message;
        }
    }

    function playFromIndex(idx) {
        const tracks = pState.activePlaylist?.tracks || [];
        if (!tracks.length) return;
        window.ZaynoraPlayer.playList(tracks, idx, { showVideo: window.App.state.me?.auto_open_video || false });
    }

    async function toggleVisibility() {
        const pl = pState.activePlaylist;
        if (!pl) return;
        try {
            const updated = await window.App.api(`/api/playlists/${encodeURIComponent(pl.public_id)}`, {
                method: 'PUT',
                body: JSON.stringify({ title: pl.title, description: pl.description, is_public: !pl.is_public })
            });
            pState.activePlaylist = updated;
            renderView();
            refreshPlaylists();
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    async function deleteCurrentPlaylist() {
        const pl = pState.activePlaylist;
        if (!pl) return;
        try {
            await window.App.api(`/api/playlists/${encodeURIComponent(pl.public_id)}`, { method: 'DELETE' });
            M3UI.showToast({ title: 'Playlist silindi', body: pl.title, icon: 'delete' });
            backToDirectory();
            refreshPlaylists();
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    async function toggleSaveCurrent() {
        const pl = pState.activePlaylist;
        if (!pl) return;
        if (!window.App.state.me) { window.App.openAuthModal('login'); return; }
        try {
            const method = pl.is_saved ? 'DELETE' : 'POST';
            const updated = await window.App.api(`/api/playlists/${encodeURIComponent(pl.public_id)}/save`, { method });
            pState.activePlaylist = updated;
            renderView();
            refreshPlaylists();
            M3UI.showToast({ title: updated.is_saved ? 'Playlist kaydedildi' : 'Kayıtlardan kaldırıldı', icon: 'bookmark' });
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    async function addTrackByUrl() {
        const pl = pState.activePlaylist;
        const url = document.getElementById('plQuickAddUrl')?.value.trim();
        if (!pl || !url) return;
        try {
            const updated = await window.App.api(`/api/playlists/${encodeURIComponent(pl.public_id)}/tracks`, {
                method: 'POST',
                body: JSON.stringify({ url })
            });
            document.getElementById('plQuickAddUrl').value = '';
            pState.activePlaylist = updated;
            renderView();
            M3UI.showToast({ title: 'Parça eklendi', icon: 'music_note' });
        } catch (err) {
            M3UI.showToast({ title: 'Parça eklenemedi', body: err.message, icon: 'error' });
        }
    }

    async function importYouTubeIntoCurrent() {
        const pl = pState.activePlaylist;
        const url = document.getElementById('plImportYtUrl')?.value.trim();
        if (!pl || !url) return;
        M3UI.showToast({ title: 'YouTube listesi aktarılıyor...', icon: 'download' });
        try {
            const updated = await window.App.api(`/api/playlists/${encodeURIComponent(pl.public_id)}/import-youtube`, {
                method: 'POST',
                body: JSON.stringify({ url })
            });
            document.getElementById('plImportYtUrl').value = '';
            pState.activePlaylist = updated;
            renderView();
            M3UI.showToast({ title: 'YouTube listesi aktarıldı', body: `${updated.tracks?.length || 0} parça`, icon: 'check_circle' });
        } catch (err) {
            M3UI.showToast({ title: 'Aktarma Hatası', body: err.message, icon: 'error' });
        }
    }

    async function removeTrack(trackId) {
        const pl = pState.activePlaylist;
        if (!pl) return;
        try {
            const updated = await window.App.api(`/api/playlists/${encodeURIComponent(pl.public_id)}/tracks/${trackId}`, { method: 'DELETE' });
            pState.activePlaylist = updated;
            renderView();
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    async function persistOrder(ids) {
        const pl = pState.activePlaylist;
        if (!pl) return;
        try {
            const updated = await window.App.api(`/api/playlists/${encodeURIComponent(pl.public_id)}/reorder`, {
                method: 'POST',
                body: JSON.stringify({ track_ids: ids })
            });
            pState.activePlaylist = updated;
            renderView();
        } catch (err) {
            M3UI.showToast({ title: 'Sıralama Hatası', body: err.message, icon: 'error' });
        }
    }

    function moveTrack(trackId, dir) {
        const tracks = [...(pState.activePlaylist?.tracks || [])];
        const idx = tracks.findIndex((t) => t.id === trackId);
        const nextIdx = idx + dir;
        if (idx < 0 || nextIdx < 0 || nextIdx >= tracks.length) return;
        const [item] = tracks.splice(idx, 1);
        tracks.splice(nextIdx, 0, item);
        persistOrder(tracks.map((t) => t.id));
    }

    function onDragStart(e, trackId) {
        pState.draggingTrackId = trackId;
        e.currentTarget.classList.add('is-dragging');
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    }

    function onDragOver(e) {
        e.preventDefault();
        e.currentTarget.classList.add('drag-over');
    }

    function onDragLeave(e) {
        e.currentTarget.classList.remove('drag-over');
    }

    function onDrop(e, targetId) {
        e.preventDefault();
        document.querySelectorAll('.pl-track-row').forEach((r) => r.classList.remove('drag-over', 'is-dragging'));
        const srcId = pState.draggingTrackId;
        pState.draggingTrackId = 0;
        if (!srcId || srcId === targetId) return;
        const tracks = [...(pState.activePlaylist?.tracks || [])];
        const srcIdx = tracks.findIndex((t) => t.id === srcId);
        const tgtIdx = tracks.findIndex((t) => t.id === targetId);
        if (srcIdx < 0 || tgtIdx < 0) return;
        const [item] = tracks.splice(srcIdx, 1);
        tracks.splice(tgtIdx, 0, item);
        persistOrder(tracks.map((t) => t.id));
    }

    function openAddTrackModal(track) {
        if (!window.App.state.me) {
            window.App.openAuthModal('login');
            return;
        }
        pState.pendingTrackToAdd = track;
        document.getElementById('atpTrackSubtitle').textContent = track.title || 'Parçayı seçtiğin listeye kaydet.';
        const listEl = document.getElementById('addToPlaylistList');
        if (!pState.mine.length) {
            listEl.innerHTML = `
                <div class="empty-state" style="padding:22px 10px;">
                    <p>Henüz çalma listen yok.</p>
                    <button class="m3-btn m3-btn-filled small" onclick="M3UI.closeModal('addToPlaylistModal');ZaynoraPlaylists.openCreateModal()">Liste Oluştur</button>
                </div>`;
        } else {
            listEl.innerHTML = pState.mine.map((pl) => `
                <div class="picker-item" onclick="ZaynoraPlaylists.confirmAddTrack('${esc(pl.public_id)}')">
                    <span class="ms-icon" style="color:var(--md-primary);">queue_music</span>
                    <div style="min-width:0;flex:1;">
                        <div style="font-size:13.5px;font-weight:600;">${esc(pl.title)}</div>
                        <div style="font-size:11.5px;color:var(--md-on-surface-variant);">${pl.tracks_count || 0} parça</div>
                    </div>
                    <span class="ms-icon">add</span>
                </div>`).join('');
        }
        M3UI.openModal('addToPlaylistModal');
    }

    function openAddCurrentTrackModal() {
        const cur = window.ZaynoraPlayer.getCurrentTrack();
        if (!cur) return;
        openAddTrackModal({
            media_id: cur.video_id,
            title: cur.title,
            author: cur.author,
            thumb: cur.thumb,
            duration: cur.duration
        });
    }

    async function confirmAddTrack(pubID) {
        const t = pState.pendingTrackToAdd;
        if (!t) return;
        try {
            const updated = await window.App.api(`/api/playlists/${encodeURIComponent(pubID)}/tracks`, {
                method: 'POST',
                body: JSON.stringify({
                    media_id: t.video_id || t.media_id,
                    title: t.title,
                    author: t.author,
                    thumb: t.thumb,
                    duration: t.duration || ''
                })
            });
            M3UI.closeModal('addToPlaylistModal');
            if (pState.activePlaylist && pState.activePlaylist.public_id === pubID) pState.activePlaylist = updated;
            refreshPlaylists();
            M3UI.showToast({ title: 'Playlist\'e eklendi', body: updated.title, icon: 'playlist_add_check' });
        } catch (err) {
            M3UI.showToast({ title: 'Eklenemedi', body: err.message, icon: 'error' });
        }
    }

    window.ZaynoraPlaylists = {
        state: pState,
        refreshPlaylists,
        renderView,
        openPlaylist,
        backToDirectory,
        setDirTab,
        setNewPlPublic,
        openCreateModal,
        submitCreatePlaylist,
        playFromIndex,
        toggleVisibility,
        deleteCurrentPlaylist,
        toggleSaveCurrent,
        addTrackByUrl,
        importYouTubeIntoCurrent,
        removeTrack,
        moveTrack,
        onDragStart,
        onDragOver,
        onDragLeave,
        onDrop,
        openAddTrackModal,
        openAddCurrentTrackModal,
        confirmAddTrack
    };
})();
