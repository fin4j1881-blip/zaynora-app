/* ============================================================
   ZAYNORA Community Roles, Permissions, Channel Overwrites,
   Category Management, Modals & Live Drag-and-Drop Reordering
   ============================================================ */

(function () {
    const PERMS = {
        VIEW_CHANNELS: 1,
        SEND_MESSAGES: 2,
        MANAGE_CHANNELS: 4,
        MANAGE_MESSAGES: 8,
        BAN_MEMBERS: 16,
        KICK_MEMBERS: 32,
        ATTACH_FILES: 64,
        DISCONNECT_MEMBERS: 128,
        MANAGE_NICKNAMES: 256,
        MUTE_MEMBERS: 512,
        DEAFEN_MEMBERS: 1024,
        ADD_REACTIONS: 2048,
        MOVE_MEMBERS: 4096,
        CONNECT: 8192,
        SPEAK: 16384,
        SCREEN_SHARE: 32768,
        MENTION_EVERYONE: 65536
    };

    const PERM_DEFS = [
        { bit: PERMS.VIEW_CHANNELS, key: 'view', name: 'Kanalı Görüntüleme', desc: 'Bu roldeki üyeler kanalları görebilir.' },
        { bit: PERMS.SEND_MESSAGES, key: 'send', name: 'Mesaj Gönderme', desc: 'Metin kanallarına mesaj, GIF ve şarkı gönderebilir.' },
        { bit: PERMS.ADD_REACTIONS, key: 'reactions', name: 'Tepki Ekle', desc: 'Kanal mesajlarına emoji ve sunucu emojisiyle tepki ekleyebilir.' },
        { bit: PERMS.ATTACH_FILES, key: 'files', name: 'Dosya Yükleme', desc: 'Metin kanallarına dosya, görsel ve ses eki yükleyebilir.' },
        { bit: PERMS.MENTION_EVERYONE, key: 'mention_everyone', name: '@everyone, @here ve Rollerden Bahset', desc: 'Üyelerin @everyone, @here ve tüm roller için @bahsetme kullanabilmesini sağlar.' },
        { bit: PERMS.CONNECT, key: 'connect', name: 'Bağlan (Ses)', desc: 'Üyelerin ses kanallarına katılabilmesini ve dinleyebilmesini sağlar.' },
        { bit: PERMS.SPEAK, key: 'speak', name: 'Konuş (Ses)', desc: 'Üyelerin ses kanallarında konuşabilmesini ve mikrofon açabilmesini sağlar.' },
        { bit: PERMS.SCREEN_SHARE, key: 'screen_share', name: 'Ekran Paylaşma (Ses)', desc: 'Ses kanallarında ekran paylaşımı yapabilmesini sağlar.' },
        { bit: PERMS.MANAGE_CHANNELS, key: 'channels', name: 'Kanalları Yönet', desc: 'Tüm kanalları ve kategorileri oluşturma, ad değiştirme, izin düzenleme ve silme.' },
        { bit: PERMS.MANAGE_MESSAGES, key: 'messages', name: 'Mesajları Yönet', desc: 'Topluluk kanallarındaki herhangi bir mesajı silme.' },
        { bit: PERMS.MANAGE_NICKNAMES, key: 'nicknames', name: 'Takma Adları Yönet', desc: 'Diğer üyelerin sunucu içi takma adlarını değiştirebilir.' },
        { bit: PERMS.MUTE_MEMBERS, key: 'voice_mute', name: 'Üyeleri Sustur (Ses)', desc: 'Sesli kanaldaki üyelerin mikrofonunu sunucu genelinde kapatıp açabilir.' },
        { bit: PERMS.DEAFEN_MEMBERS, key: 'voice_deafen', name: 'Üyeleri Sağırlaştır (Ses)', desc: 'Sesli kanaldaki üyelerin hoparlör/kulaklığını sunucu genelinde kapatıp açabilir.' },
        { bit: PERMS.MOVE_MEMBERS, key: 'voice_move', name: 'Odadan Odaya Taşı (Ses)', desc: 'Sesli kanaldaki üyeleri sürükleyip başka sesli kanallara taşıyabilir.' },
        { bit: PERMS.DISCONNECT_MEMBERS, key: 'voice_kick', name: 'Sesli Kanaldan At', desc: 'Üyelerin sesli kanal bağlantısını sonlandırabilir.' },
        { bit: PERMS.KICK_MEMBERS, key: 'kick', name: 'Kullanıcıyı Sunucudan At', desc: 'Üyeleri topluluktan geçici olarak çıkarma.' },
        { bit: PERMS.BAN_MEMBERS, key: 'ban', name: 'Kullanıcı Yasakla', desc: 'Üyeleri topluluktan kalıcı yasaklama ve yasakları kaldırma.' }
    ];

    const ROLE_COLORS = ['#94A3B8', '#5B76E8', '#10B981', '#F59E0B', '#EC4899', '#A78BFA', '#EF4444', '#38BDF8'];
    const esc = (s) => M3UI.escapeHtml(s);

    const rState = {
        catEditId: 0,
        catConfirmDelete: false,
        chEditId: 0,
        chEditTab: 'general',
        chEditCatId: 0,
        chOverwrites: new Map(), // roleId -> { allow, deny }
        chCatSelect: null,
        chConfirmDelete: false,
        selectedRoleId: 0,
        roleDraft: null,
        roleSaving: false,
        roleErr: '',
        dragState: null
    };

    function getDetail() { return window.ZaynoraCommunities?.state?.activeDetail || null; }

    function myPerms(detail) {
        const d = detail || getDetail();
        if (!d) return 0;
        const me = window.App.state.me?.username;
        if (me && d.community?.owner_username === me) return 131071;
        return Number(d.my_permissions || 0);
    }

    function hasPerm(detail, bit) { return (myPerms(detail) & bit) === bit; }
    function canManageChannels(detail) { return hasPerm(detail, PERMS.MANAGE_CHANNELS); }
    function canManageMessages(detail) { return hasPerm(detail, PERMS.MANAGE_MESSAGES); }
    function canKick(detail) { return hasPerm(detail, PERMS.KICK_MEMBERS); }
    function canBan(detail) { return hasPerm(detail, PERMS.BAN_MEMBERS); }
    function canMoveMembers(detail) { return hasPerm(detail, PERMS.MOVE_MEMBERS); }

    function evalMyChannelPerms(detail, channelId) {
        const d = detail || getDetail();
        const me = window.App.state.me?.username;
        if (!d || !me) return 0;
        if (d.community?.owner_username === me) return 131071;
        const member = (d.members || []).find((m) => m.username === me);
        if (!member) return 0;
        const roles = d.roles || [];
        const evRole = roles.find((r) => r.is_everyone);
        const myRoleIds = new Set(member.role_ids || []);
        let p = evRole ? Number(evRole.permissions || 0) : 0;
        roles.forEach((r) => { if (!r.is_everyone && myRoleIds.has(r.id)) p |= Number(r.permissions || 0); });
        const ch = (d.channels || []).find((c) => c.id === channelId);
        const ows = ch?.overwrites || [];
        if (evRole) {
            const evOw = ows.find((o) => o.role_id === evRole.id);
            if (evOw) p = (p & ~Number(evOw.deny_bits || 0)) | Number(evOw.allow_bits || 0);
        }
        let rAllow = 0, rDeny = 0;
        ows.forEach((o) => { if (myRoleIds.has(o.role_id)) { rAllow |= Number(o.allow_bits || 0); rDeny |= Number(o.deny_bits || 0); } });
        p = (p & ~rDeny) | rAllow;
        (ch?.user_overwrites || []).forEach((uow) => {
            if ((uow.username || '').toLowerCase() === me.toLowerCase()) p = (p & ~Number(uow.deny_bits || 0)) | Number(uow.allow_bits || 0);
        });
        return p;
    }

    function canAddReactionsInChannel(detail, channelId) {
        return (evalMyChannelPerms(detail, channelId) & PERMS.ADD_REACTIONS) === PERMS.ADD_REACTIONS;
    }

    function canMemberViewChannel(detail, member, channelId) {
        const d = detail || getDetail();
        if (!d || !member) return true;
        if (d.community?.owner_username === member.username) return true;
        const roles = d.roles || [];
        const evRole = roles.find((r) => r.is_everyone);
        const mRoleIds = new Set(member.role_ids || []);
        let p = evRole ? Number(evRole.permissions || 0) : PERMS.VIEW_CHANNELS;
        roles.forEach((r) => { if (!r.is_everyone && mRoleIds.has(r.id)) p |= Number(r.permissions || 0); });
        const ch = (d.channels || []).find((c) => c.id === channelId);
        const ows = ch?.overwrites || [];
        if (evRole) {
            const evOw = ows.find((o) => o.role_id === evRole.id);
            if (evOw) p = (p & ~Number(evOw.deny_bits || 0)) | Number(evOw.allow_bits || 0);
        }
        let rAllow = 0, rDeny = 0;
        ows.forEach((o) => { if (mRoleIds.has(o.role_id)) { rAllow |= Number(o.allow_bits || 0); rDeny |= Number(o.deny_bits || 0); } });
        p = (p & ~rDeny) | rAllow;
        (ch?.user_overwrites || []).forEach((uow) => {
            if ((uow.username || '').toLowerCase() === (member.username || '').toLowerCase()) p = (p & ~Number(uow.deny_bits || 0)) | Number(uow.allow_bits || 0);
        });
        return (p & PERMS.VIEW_CHANNELS) === PERMS.VIEW_CHANNELS;
    }

    function canSendInChannel(detail, channelId) {
        return (evalMyChannelPerms(detail, channelId) & PERMS.SEND_MESSAGES) === PERMS.SEND_MESSAGES;
    }

    function canAttachFilesInChannel(detail, channelId) {
        return (evalMyChannelPerms(detail, channelId) & PERMS.ATTACH_FILES) === PERMS.ATTACH_FILES;
    }

    function canConnectInChannel(detail, channelId) {
        return (evalMyChannelPerms(detail, channelId) & PERMS.CONNECT) === PERMS.CONNECT;
    }

    function canSpeakInChannel(detail, channelId) {
        return (evalMyChannelPerms(detail, channelId) & PERMS.SPEAK) === PERMS.SPEAK;
    }

    function canScreenShareInChannel(detail, channelId) {
        return (evalMyChannelPerms(detail, channelId) & PERMS.SCREEN_SHARE) === PERMS.SCREEN_SHARE;
    }

    function canMentionEveryoneInChannel(detail, channelId) {
        if (channelId) return (evalMyChannelPerms(detail, channelId) & PERMS.MENTION_EVERYONE) === PERMS.MENTION_EVERYONE;
        return hasPerm(detail, PERMS.MENTION_EVERYONE);
    }

    /* CHANNEL & CATEGORY CONTEXT MENUS */
    function copyEntityId(label, id) {
        const txt = String(id || '');
        if (!txt) return;
        navigator.clipboard?.writeText?.(txt).catch(() => {});
        M3UI.showToast({ title: `${label} Kopyalandı`, body: `ID: ${txt}`, icon: 'content_copy' });
    }

    function openChannelContextMenu(ev, chId) {
        const detail = getDetail();
        if (!detail) return;
        ev.preventDefault();
        ev.stopPropagation();
        const ch = (detail.channels || []).find((c) => c.id === chId);
        if (!ch) return;
        const menu = document.getElementById('commContextMenu');
        if (!menu) return;
        const canEdit = canManageChannels(detail);
        menu.innerHTML = `
            <div class="ctx-head">${ch.kind === 'voice' ? 'Ses: ' : '#'}${esc(ch.name)}</div>
            ${canEdit ? `
                <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommRoles.openChannelEditModal(${ch.id}, 'general')">
                    <span class="ms-icon">edit</span><span>Kanalı Düzenle</span>
                </button>
                <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommRoles.openCategoryModal(0)">
                    <span class="ms-icon">create_new_folder</span><span>Kategori Oluştur</span>
                </button>
                <div class="ctx-divider"></div>` : ''}
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommRoles.copyEntityId('Kanal ID', ${ch.id})">
                <span class="ms-icon">fingerprint</span><span>Kanal ID'sini Kopyala</span>
            </button>
            ${canEdit ? `
                <div class="ctx-divider"></div>
                <button type="button" class="ctx-item danger" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommRoles.quickDeleteChannel(${ch.id})">
                    <span class="ms-icon">delete</span><span>Kanalı Sil</span>
                </button>` : ''}`;
        positionCtxMenu(ev, menu);
    }

    function openCategoryContextMenu(ev, catId) {
        const detail = getDetail();
        if (!detail) return;
        ev.preventDefault();
        ev.stopPropagation();
        const cat = (detail.categories || []).find((c) => c.id === catId);
        if (!cat) return;
        const menu = document.getElementById('commContextMenu');
        if (!menu) return;
        const canEdit = canManageChannels(detail);
        menu.innerHTML = `
            <div class="ctx-head">${esc(cat.name)}</div>
            ${canEdit ? `
                <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommunities.openCreateChannelModal('text', ${cat.id})">
                    <span class="ms-icon">add</span><span>Kategoriye Kanal Ekle</span>
                </button>
                <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommRoles.openCategoryModal(${cat.id})">
                    <span class="ms-icon">edit</span><span>Kategoriyi Düzenle</span>
                </button>
                <div class="ctx-divider"></div>` : ''}
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommRoles.copyEntityId('Kategori ID', ${cat.id})">
                <span class="ms-icon">fingerprint</span><span>Kategori ID'sini Kopyala</span>
            </button>
            ${canEdit ? `
                <div class="ctx-divider"></div>
                <button type="button" class="ctx-item danger" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommRoles.quickDeleteCategory(${cat.id})">
                    <span class="ms-icon">delete</span><span>Kategoriyi Sil</span>
                </button>` : ''}`;
        positionCtxMenu(ev, menu);
    }

    function openChannelAreaContextMenu(ev) {
        if (ev.target.closest('.comm-ch-row, .comm-cat-head')) return;
        const detail = getDetail();
        if (!detail || !canManageChannels(detail)) return;
        ev.preventDefault();
        const menu = document.getElementById('commContextMenu');
        if (!menu) return;
        menu.innerHTML = `
            <div class="ctx-head">Kanal &amp; Kategori</div>
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommunities.openCreateChannelModal('text', 0)">
                <span class="ms-icon">tag</span><span>Kanal Oluştur</span>
            </button>
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraCommRoles.openCategoryModal(0)">
                <span class="ms-icon">create_new_folder</span><span>Kategori Oluştur</span>
            </button>`;
        positionCtxMenu(ev, menu);
    }

    function positionCtxMenu(ev, menu) {
        menu.classList.remove('hidden');
        const mw = menu.offsetWidth || 220;
        const mh = menu.offsetHeight || 180;
        menu.style.left = `${Math.max(8, Math.min(ev.clientX, window.innerWidth - mw - 8))}px`;
        menu.style.top = `${Math.max(8, Math.min(ev.clientY, window.innerHeight - mh - 8))}px`;
    }

    /* CATEGORY & CHANNEL MODALS (DELEGATED TO FULL-SCREEN DISCORD-STYLE ZaynoraPermsModalV21) */
    function openCategoryModal(catId = 0, askDelete = false) {
        return window.ZaynoraPermsModalV21?.openCategory?.(catId, askDelete);
    }
    function openChannelEditModal(chId, tab = 'general', askDelete = false) {
        return window.ZaynoraPermsModalV21?.openChannel?.(chId, tab, askDelete);
    }
    function quickDeleteChannel(chId) {
        const detail = getDetail();
        const ch = (detail?.channels || []).find((c) => c.id === chId);
        if (!ch) return;
        window.ZaynoraEmbedsV23?.confirmQuickDelete?.({
            title: 'Kanalı Sil',
            body: `"${ch.kind === 'voice' ? '' : '#'}${ch.name}" kanalı ve içindeki mesajlar kalıcı olarak silinsin mi?`,
            confirmLabel: 'Evet, Sil',
            onConfirm: () => window.ZaynoraCommunities.deleteChannel(chId)
        });
    }
    function quickDeleteCategory(catId) {
        const detail = getDetail();
        const cat = (detail?.categories || []).find((c) => c.id === catId);
        if (!cat) return;
        window.ZaynoraEmbedsV23?.confirmQuickDelete?.({
            title: 'Kategoriyi Sil',
            body: `"${cat.name}" kategorisi silinsin mi? (İçindeki kanallar kategorisiz kalır.)`,
            confirmLabel: 'Evet, Sil',
            onConfirm: async () => {
                try {
                    const updated = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/categories/${catId}`, { method: 'DELETE' });
                    window.ZaynoraCommunities.state.activeDetail = updated;
                    window.ZaynoraCommunities.renderSpaceDetail();
                    M3UI.showToast({ title: 'Kategori silindi', icon: 'delete' });
                } catch (err) { M3UI.showToast({ title: 'Silinemedi', body: err.message, icon: 'error' }); }
            }
        });
    }
    async function syncCategoryChannels(catId) {
        const detail = getDetail();
        if (!detail) return;
        try {
            const updated = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/categories/${catId}/sync`, { method: 'POST' });
            window.ZaynoraCommunities.state.activeDetail = updated;
            window.ZaynoraCommunities.renderSpaceDetail();
            M3UI.showToast({ title: 'Kategorideki tüm kanallar senkronize edildi', icon: 'sync' });
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    /* LIVE DRAG & DROP CHANNEL + CATEGORY REORDERING */
    function bindChannelDnd(container) {
        if (!container || container.dataset.dndBound === '1') return;
        container.dataset.dndBound = '1';

        const clearMarks = () => {
            container.querySelectorAll('.is-dragging,.dnd-over-top,.dnd-over-bottom,.dnd-over-cat').forEach((el) => {
                el.classList.remove('is-dragging', 'dnd-over-top', 'dnd-over-bottom', 'dnd-over-cat');
            });
            container.querySelectorAll('.comm-uncat-dropzone').forEach((el) => el.classList.remove('is-dragging-ch', 'dnd-over-cat'));
        };

        container.addEventListener('dragstart', (e) => {
            const detail = getDetail();
            if (!detail || !canManageChannels(detail)) { e.preventDefault(); return; }
            const chEl = e.target.closest('.comm-ch-row[data-ch-id]');
            const catEl = !chEl ? e.target.closest('.comm-cat-group[data-cat-id]') : null;
            if (chEl) {
                rState.dragState = { type: 'channel', id: Number(chEl.dataset.chId) };
                chEl.classList.add('is-dragging');
                container.querySelectorAll('.comm-uncat-dropzone').forEach((el) => el.classList.add('is-dragging-ch'));
                e.dataTransfer.effectAllowed = 'move';
            } else if (catEl && Number(catEl.dataset.catId) > 0) {
                rState.dragState = { type: 'category', id: Number(catEl.dataset.catId) };
                catEl.classList.add('is-dragging');
                e.dataTransfer.effectAllowed = 'move';
            }
        });

        container.addEventListener('dragend', () => { clearMarks(); rState.dragState = null; });

        container.addEventListener('dragover', (e) => {
            if (!rState.dragState) return;
            e.preventDefault();
            container.querySelectorAll('.dnd-over-top,.dnd-over-bottom,.dnd-over-cat').forEach((el) => el.classList.remove('dnd-over-top', 'dnd-over-bottom', 'dnd-over-cat'));
            if (rState.dragState.type === 'channel') {
                const uncatEl = e.target.closest('.comm-uncat-dropzone');
                const chEl = e.target.closest('.comm-ch-row[data-ch-id]');
                const catEl = e.target.closest('.comm-cat-group[data-cat-id]');
                if (uncatEl) {
                    uncatEl.classList.add('dnd-over-cat');
                } else if (chEl && Number(chEl.dataset.chId) !== rState.dragState.id) {
                    const rect = chEl.getBoundingClientRect();
                    chEl.classList.add(e.clientY < rect.top + rect.height / 2 ? 'dnd-over-top' : 'dnd-over-bottom');
                } else if (catEl) {
                    catEl.classList.add('dnd-over-cat');
                } else {
                    container.querySelector('.comm-uncat-dropzone')?.classList.add('dnd-over-cat');
                }
            } else if (rState.dragState.type === 'category') {
                const catEl = e.target.closest('.comm-cat-group[data-cat-id]');
                if (catEl && Number(catEl.dataset.catId) > 0 && Number(catEl.dataset.catId) !== rState.dragState.id) {
                    const rect = catEl.getBoundingClientRect();
                    catEl.classList.add(e.clientY < rect.top + rect.height / 2 ? 'dnd-over-top' : 'dnd-over-bottom');
                }
            }
        });

        container.addEventListener('drop', async (e) => {
            if (!rState.dragState) return;
            e.preventDefault();
            const drag = rState.dragState;
            rState.dragState = null;
            const detail = getDetail();
            if (!detail) { clearMarks(); return; }

            let cats = (detail.categories || []).slice().sort((a, b) => a.position - b.position);
            let chs = (detail.channels || []).slice().sort((a, b) => a.position - b.position);

            if (drag.type === 'category') {
                const targetCat = e.target.closest('.comm-cat-group[data-cat-id]');
                const tid = targetCat ? Number(targetCat.dataset.catId) : 0;
                const moved = cats.find((c) => c.id === drag.id);
                if (!moved || !tid || tid === drag.id) { clearMarks(); return; }
                cats = cats.filter((c) => c.id !== drag.id);
                const rect = targetCat.getBoundingClientRect();
                const after = e.clientY >= rect.top + rect.height / 2;
                let idx = cats.findIndex((c) => c.id === tid);
                if (after) idx++;
                cats.splice(Math.max(0, idx), 0, moved);
            } else if (drag.type === 'channel') {
                const moved = chs.find((c) => c.id === drag.id);
                if (!moved) { clearMarks(); return; }
                const uncatEl = e.target.closest('.comm-uncat-dropzone');
                const targetCh = e.target.closest('.comm-ch-row[data-ch-id]');
                const targetCat = e.target.closest('.comm-cat-group[data-cat-id]');
                if (uncatEl) {
                    moved.category_id = 0;
                    chs = chs.filter((c) => c.id !== drag.id);
                    chs.unshift(moved);
                } else if (targetCh && Number(targetCh.dataset.chId) !== drag.id) {
                    const tid = Number(targetCh.dataset.chId);
                    const tgtObj = chs.find((c) => c.id === tid);
                    moved.category_id = tgtObj ? (tgtObj.category_id || 0) : 0;
                    chs = chs.filter((c) => c.id !== drag.id);
                    const rect = targetCh.getBoundingClientRect();
                    let idx = chs.findIndex((c) => c.id === tid);
                    if (e.clientY >= rect.top + rect.height / 2) idx++;
                    chs.splice(Math.max(0, idx), 0, moved);
                } else if (targetCat) {
                    moved.category_id = Number(targetCat.dataset.catId) || 0;
                    chs = chs.filter((c) => c.id !== drag.id);
                    chs.push(moved);
                } else {
                    moved.category_id = 0;
                    chs = chs.filter((c) => c.id !== drag.id);
                    chs.push(moved);
                }
            }
            clearMarks();
            const catPayload = cats.map((c, i) => ({ id: c.id, position: i }));
            const chPayload = chs.map((c, i) => ({ id: c.id, category_id: c.category_id || 0, position: i }));
            try {
                const updated = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/layout`, {
                    method: 'PUT',
                    body: JSON.stringify({ categories: catPayload, channels: chPayload })
                });
                window.ZaynoraCommunities.state.activeDetail = updated;
                window.ZaynoraCommunities.renderSpaceDetail();
            } catch (err) {
                M3UI.showToast({ title: 'Sıralama güncellenemedi', body: err.message, icon: 'error' });
            }
        });
    }

    /* ROLES MANAGER TAB INSIDE COMMUNITY SETTINGS */
    function renderRolesTabHtml(detail) {
        const roles = (detail.roles || []).slice().sort((a, b) => (a.is_everyone ? -1 : b.is_everyone ? 1 : b.position - a.position));
        if (!rState.roleDraft || !roles.some((r) => r.id === rState.selectedRoleId)) {
            const first = roles[roles.length - 1] || roles[0];
            if (first) {
                rState.selectedRoleId = first.id;
                rState.roleDraft = { id: first.id, name: first.name, color: first.color || '#7C9BFF', hoist: Boolean(first.hoist), permissions: Number(first.permissions || 0), is_everyone: Boolean(first.is_everyone) };
            }
        }
        const d = rState.roleDraft;
        const orderedTopDown = roles.slice().reverse();
        const customTopDown = orderedTopDown.filter((r) => !r.is_everyone);
        return `
            <div class="cs-roles-split">
                <div class="cs-roles-list">
                    <button type="button" class="m3-btn m3-btn-filled full small" onclick="ZaynoraCommRoles.createNewRole()">
                        <span class="ms-icon">add</span><span>Yeni Rol Oluştur</span>
                    </button>
                    <div style="font-size:11px;color:var(--md-on-surface-variant);margin:4px 2px;">Üstteki rol daha yüksek yetkilidir ve sağ listede üstte görünür.</div>
                    ${orderedTopDown.map((r) => {
                        const cIdx = customTopDown.findIndex((x) => x.id === r.id);
                        return `
                        <div class="cs-role-pill-row">
                            <button type="button" class="cs-role-pill ${d && d.id === r.id ? 'active' : ''}" onclick="ZaynoraCommRoles.selectRoleTab(${r.id})">
                                <span style="width:10px;height:10px;border-radius:50%;background:${esc(r.color || '#94A3B8')};flex-shrink:0;"></span>
                                <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(r.name)}</span>
                                ${r.is_everyone ? `<span style="font-size:10px;opacity:.72;flex-shrink:0;">Otomatik</span>` : ''}
                            </button>
                            ${!r.is_everyone && customTopDown.length > 1 ? `
                                <div class="cs-role-order-btns">
                                    <button type="button" class="cs-role-ord-btn" title="Yukarı Taşı" ${cIdx <= 0 ? 'disabled' : ''} onclick="event.stopPropagation();ZaynoraCommRoles.moveRoleOrder(${r.id}, -1)"><span class="ms-icon">arrow_upward</span></button>
                                    <button type="button" class="cs-role-ord-btn" title="Aşağı Taşı" ${cIdx >= customTopDown.length - 1 ? 'disabled' : ''} onclick="event.stopPropagation();ZaynoraCommRoles.moveRoleOrder(${r.id}, 1)"><span class="ms-icon">arrow_downward</span></button>
                                </div>` : ''}
                        </div>`;
                    }).join('')}
                </div>
                <div class="cs-role-editor">
                    ${d ? `
                        <label class="m3-field">
                            <span>Rol Adı</span>
                            <input type="text" id="roleNameInput" class="m3-input" maxlength="50" value="${esc(d.name)}" ${d.is_everyone ? 'disabled' : ''}>
                        </label>
                        ${d.is_everyone ? `
                            <div style="margin-top:8px;padding:10px 12px;border-radius:12px;background:rgba(124,155,255,0.09);border:1px solid rgba(124,155,255,0.22);font-size:12.5px;color:var(--md-on-surface-variant);line-height:1.45;">
                                <strong style="color:var(--md-on-surface);">Varsayılan Temel Rol:</strong> Topluluğa katılan her üye ve bot otomatik olarak <code>@everyone</code> izinlerini alır; sağ tık menüsünden ayrıca atanması gerekmez.
                            </div>` : ''}
                        ${!d.is_everyone ? `
                            <div class="m3-field" style="margin-top:10px;">
                                <span>Rol Rengi</span>
                                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                                    ${ROLE_COLORS.map((col) => `<button type="button" class="color-dot-btn ${d.color === col ? 'active' : ''}" style="background:${col};" onclick="ZaynoraCommRoles.setDraftRoleColor('${col}')"></button>`).join('')}
                                    <input type="color" value="${esc(d.color || '#7C9BFF')}" oninput="ZaynoraCommRoles.setDraftRoleColor(this.value)" style="width:32px;height:28px;border:0;background:transparent;cursor:pointer;">
                                </div>
                            </div>
                            <div class="cs-perm-row" onclick="ZaynoraCommRoles.toggleDraftHoist()">
                                <div>
                                    <strong>Bu roldeki kullanıcıyı ayrı göster</strong>
                                    <span>Sağ üye listesinde rol başlığı altında ayrı grup oluşturur.</span>
                                </div>
                                <div class="m3-switch ${d.hoist ? 'is-on' : ''}"><span class="m3-switch-thumb"></span></div>
                            </div>` : ''}
                        <div style="font-size:11px;font-weight:700;color:var(--md-on-surface-variant);margin:14px 0 8px;letter-spacing:.05em;">ROL İZİNLERİ</div>
                        <div class="cs-perms-list">
                            ${PERM_DEFS.map((p) => {
            const on = (d.permissions & p.bit) !== 0;
            return `
                                    <div class="cs-perm-row" onclick="ZaynoraCommRoles.toggleDraftPerm(${p.bit})">
                                        <div>
                                            <strong>${p.name}</strong>
                                            <span>${p.desc}</span>
                                        </div>
                                        <div class="m3-switch ${on ? 'is-on' : ''}"><span class="m3-switch-thumb"></span></div>
                                    </div>`;
        }).join('')}
                        </div>
                        ${rState.roleErr ? `<div class="form-error">${esc(rState.roleErr)}</div>` : ''}
                        <div class="modal-footer" style="justify-content:space-between;margin-top:12px;">
                            ${!d.is_everyone ? `<button type="button" class="m3-btn m3-btn-outlined small" style="color:var(--md-dnd);" onclick="ZaynoraCommRoles.deleteSelectedRole()"><span class="ms-icon">delete</span><span>Rolü Sil</span></button>` : '<span></span>'}
                            <button type="button" class="m3-btn m3-btn-filled small" ${rState.roleSaving ? 'disabled' : ''} onclick="ZaynoraCommRoles.saveRoleChanges()">Rolü Kaydet</button>
                        </div>` : `<p>Bir rol seçin.</p>`}
                </div>
            </div>`;
    }

    function selectRoleTab(roleId) {
        const roles = window.ZaynoraCommunityAdmin?.getSettingsDetail?.()?.roles || getDetail()?.roles || [];
        const r = roles.find((x) => x.id === roleId);
        if (!r) return;
        rState.selectedRoleId = r.id;
        rState.roleErr = '';
        rState.roleDraft = { id: r.id, name: r.name, color: r.color || '#7C9BFF', hoist: Boolean(r.hoist), permissions: Number(r.permissions || 0), is_everyone: Boolean(r.is_everyone) };
        window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
    }

    async function createNewRole() {
        const detail = window.ZaynoraCommunityAdmin?.getSettingsDetail?.() || getDetail();
        if (!detail) return;
        try {
            const updated = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/roles`, {
                method: 'POST',
                body: JSON.stringify({ name: 'Yeni Rol', color: '#7C9BFF', hoist: false, permissions: PERMS.VIEW_CHANNELS | PERMS.SEND_MESSAGES | PERMS.CONNECT | PERMS.SPEAK | PERMS.SCREEN_SHARE })
            });
            window.ZaynoraCommunityAdmin.syncUpdatedDetail(updated);
            const newest = (updated.roles || []).filter((x) => !x.is_everyone).sort((a, b) => b.id - a.id)[0];
            if (newest) selectRoleTab(newest.id);
        } catch (err) {
            M3UI.showToast({ title: 'Rol eklenemedi', body: err.message, icon: 'error' });
        }
    }

    function toggleDraftHoist() {
        if (!rState.roleDraft) return;
        const nameEl = document.getElementById('roleNameInput');
        if (nameEl) rState.roleDraft.name = nameEl.value;
        rState.roleDraft.hoist = !rState.roleDraft.hoist;
        window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
    }

    function toggleDraftPerm(bit) {
        if (!rState.roleDraft) return;
        const nameEl = document.getElementById('roleNameInput');
        if (nameEl) rState.roleDraft.name = nameEl.value;
        rState.roleDraft.permissions ^= bit;
        window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
    }

    function setDraftRoleColor(col) {
        if (!rState.roleDraft) return;
        const nameEl = document.getElementById('roleNameInput');
        if (nameEl) rState.roleDraft.name = nameEl.value;
        rState.roleDraft.color = col;
        window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
    }

    async function saveRoleChanges() {
        const detail = window.ZaynoraCommunityAdmin?.getSettingsDetail?.() || getDetail();
        const d = rState.roleDraft;
        if (!detail || !d) return;
        const nameEl = document.getElementById('roleNameInput');
        if (nameEl) d.name = nameEl.value.trim();
        rState.roleSaving = true;
        rState.roleErr = '';
        try {
            const updated = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/roles/${d.id}`, {
                method: 'PUT',
                body: JSON.stringify({ name: d.name, color: d.color, hoist: d.hoist, permissions: d.permissions })
            });
            rState.roleSaving = false;
            window.ZaynoraCommunityAdmin.syncUpdatedDetail(updated);
            selectRoleTab(d.id);
            M3UI.showToast({ title: 'Rol güncellendi', icon: 'verified_user' });
        } catch (err) {
            rState.roleSaving = false;
            rState.roleErr = err.message;
            window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
        }
    }

    async function moveRoleOrder(roleId, delta) {
        const detail = window.ZaynoraCommunityAdmin?.getSettingsDetail?.() || getDetail();
        if (!detail) return;
        const custom = (detail.roles || []).filter((r) => !r.is_everyone).slice().sort((a, b) => (b.position - a.position) || (b.id - a.id));
        const idx = custom.findIndex((r) => r.id === roleId);
        const nextIdx = idx + delta;
        if (idx < 0 || nextIdx < 0 || nextIdx >= custom.length) return;
        const [moved] = custom.splice(idx, 1);
        custom.splice(nextIdx, 0, moved);
        try {
            const updated = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/roles/reorder`, {
                method: 'PUT',
                body: JSON.stringify({ role_ids: custom.map((r) => r.id) })
            });
            window.ZaynoraCommunityAdmin.syncUpdatedDetail(updated);
            window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
            M3UI.showToast({ title: 'Rol sırası güncellendi', icon: 'swap_vert' });
        } catch (err) {
            M3UI.showToast({ title: 'Sıralama kaydedilemedi', body: err.message, icon: 'error' });
        }
    }

    async function deleteSelectedRole() {
        const detail = window.ZaynoraCommunityAdmin?.getSettingsDetail?.() || getDetail();
        const d = rState.roleDraft;
        if (!detail || !d || d.is_everyone) return;
        try {
            const updated = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/roles/${d.id}`, { method: 'DELETE' });
            rState.roleDraft = null;
            window.ZaynoraCommunityAdmin.syncUpdatedDetail(updated);
            window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
        } catch (err) {
            M3UI.showToast({ title: 'Silinemedi', body: err.message, icon: 'error' });
        }
    }

    async function toggleMemberContextRole(username, roleId, assigned) {
        const detail = getDetail();
        if (!detail) return;
        try {
            const updated = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/members/${encodeURIComponent(username)}/roles`, {
                method: 'POST',
                body: JSON.stringify({ role_id: roleId, assigned })
            });
            window.ZaynoraCommunities.state.activeDetail = updated;
            window.ZaynoraCommunities.renderSpaceDetail();
            window.ZaynoraCommunityAdmin?.closeMemberContextMenu?.();
        } catch (err) {
            M3UI.showToast({ title: 'Rol atanamadı', body: err.message, icon: 'error' });
        }
    }

    function toggleCatCollapse(catId) {
        const cState = window.ZaynoraCommunities?.state;
        if (!cState) return;
        cState.collapsedCats = cState.collapsedCats || {};
        cState.collapsedCats[catId] = !cState.collapsedCats[catId];
        const grp = document.querySelector(`#contextCommunityPane .comm-cat-group[data-cat-id="${catId}"]`);
        if (grp) {
            grp.classList.toggle('is-collapsed', Boolean(cState.collapsedCats[catId]));
        } else {
            window.ZaynoraCommunities?.refreshLeftRailOnly?.();
        }
    }

    function onVoicePeerDragStart(ev, username, fromChId) {
        if (!canMoveMembers(getDetail())) { ev.preventDefault(); return; }
        ev.stopPropagation();
        ev.currentTarget?.classList?.add('is-dragging');
        rState.voiceDrag = { username, fromChId: Number(fromChId) };
        try { ev.dataTransfer.setData('text/plain', `voice:${username}`); ev.dataTransfer.effectAllowed = 'move'; } catch (_) {}
    }

    function onVoicePeerDragEnd() {
        rState.voiceDrag = null;
        document.querySelectorAll('.comm-voice-user.is-dragging').forEach((el) => el.classList.remove('is-dragging'));
        document.querySelectorAll('.comm-ch-row.is-voice-drop').forEach((el) => el.classList.remove('is-voice-drop'));
    }

    function onVoiceChDragOver(ev, targetChId) {
        if (!rState.voiceDrag || rState.voiceDrag.fromChId === Number(targetChId)) return;
        ev.preventDefault();
        ev.stopPropagation();
        ev.currentTarget.classList.add('is-voice-drop');
    }

    async function onVoiceChDrop(ev, targetChId) {
        const drag = rState.voiceDrag;
        rState.voiceDrag = null;
        ev.currentTarget.classList.remove('is-voice-drop');
        if (!drag || drag.fromChId === Number(targetChId)) return;
        ev.preventDefault();
        ev.stopPropagation();
        const pub = getDetail()?.community?.public_id;
        if (!pub) return;
        try {
            await window.App.api(`/api/communities/${encodeURIComponent(pub)}/voice-move`, {
                method: 'POST',
                body: JSON.stringify({ username: drag.username, target_channel_id: Number(targetChId) })
            });
            M3UI.showToast({ title: 'Üye taşındı', body: `@${drag.username} yeni sesli kanala taşındı.`, icon: 'swap_horiz' });
        } catch (err) {
            M3UI.showToast({ title: 'Taşınamadı', body: err.message, icon: 'error' });
        }
    }

    function renderChannelRowHtml(ch, vState, isOwner, canManage, cState) {
        const detail = getDetail();
        const peers = ch.kind === 'voice' ? (cState.voiceRosters[ch.id] || []) : [];
        const canMove = isOwner || canMoveMembers(detail);
        const canConnect = ch.kind !== 'voice' || isOwner || !window.App?.state?.me || canConnectInChannel(detail, ch.id);
        const joinedHere = ch.kind === 'voice' && vState.activeChannelId === ch.id;
        const active = ch.kind === 'voice'
            ? ((cState.activeMode === 'voice' && cState.activeVoiceChannelId === ch.id) || joinedHere)
            : (cState.activeMode === 'text' && cState.activeTextChannelId === ch.id);
        const onclickFn = ch.kind === 'voice'
            ? (canConnect ? `ZaynoraCommunities.selectVoiceChannel(${ch.id})` : `M3UI.showToast({title:'Bağlanma İzni Yok',body:'Bu sesli kanala katılma yetkin bulunmuyor.',icon:'lock'})`)
            : `ZaynoraCommunities.selectTextChannel(${ch.id})`;
        const voiceDropAttrs = ch.kind === 'voice'
            ? `ondragover="ZaynoraCommRoles.onVoiceChDragOver(event,${ch.id})" ondragleave="this.classList.remove('is-voice-drop')" ondrop="ZaynoraCommRoles.onVoiceChDrop(event,${ch.id})"`
            : '';
        return `
            <div class="comm-voice-group">
                <div class="comm-ch-row ${active ? 'active' : ''} ${!canConnect ? 'is-voice-locked' : ''}"
                     draggable="${canManage ? 'true' : 'false'}"
                     data-ch-id="${ch.id}"
                     data-ch-kind="${esc(ch.kind)}"
                     data-cat-id="${ch.category_id || 0}"
                     ${!canConnect ? 'title="Bu sesli kanala bağlanma iznin yok"' : ''}
                     ${voiceDropAttrs}
                     onclick="${onclickFn}"
                     oncontextmenu="ZaynoraCommRoles.openChannelContextMenu(event, ${ch.id})">
                    ${ch.kind === 'voice'
                ? `<span class="ms-icon comm-ch-ico" style="${joinedHere ? 'color:var(--md-online);' : ''}">${canConnect ? 'volume_up' : 'lock'}</span>`
                : `<span class="comm-ch-hash">#</span>`}
                    <span class="comm-ch-name">${esc(ch.name)}</span>
                    ${ch.kind === 'voice' && peers.length ? (() => {
                        const vsMs = window.ZaynoraVoiceVolumes?.rememberVoiceStart?.(ch.id, (cState.voiceStarted || {})[ch.id]) || Number((cState.voiceStarted || {})[ch.id] || 0) || Date.now();
                        if (cState.voiceStarted && !cState.voiceStarted[ch.id]) cState.voiceStarted[ch.id] = vsMs;
                        const tStr = window.ZaynoraVoiceVolumes?.formatDuration?.(vsMs) || '00:01';
                        return `<span class="comm-voice-timer" data-vstart="${vsMs}" title="Aktif ses süresi (${peers.length} kişi)">${tStr}</span>`;
                    })() : ''}
                    ${canManage ? `<button class="comm-ch-del" onclick="event.stopPropagation();ZaynoraCommRoles.openChannelEditModal(${ch.id}, 'general')" title="Kanalı Düzenle"><span class="ms-icon">settings</span></button>` : ''}
                </div>
                ${peers.length ? `
                    <div class="comm-voice-nest">
                        ${peers.map((p) => {
                            const mem = (window.ZaynoraCommunities?.state?.activeDetail?.members || []).find((m) => m.username === p.username);
                            const vName = (mem?.nickname || '').trim() || p.display_name || p.username;
                            return `
                            <div class="comm-voice-user ${window.ZaynoraVoice.isSpeaking(p.username) ? 'is-speaking' : ''}"
                                 data-voice-peer="${esc(p.username)}"
                                 draggable="${canMove ? 'true' : 'false'}"
                                 ondragstart="ZaynoraCommRoles.onVoicePeerDragStart(event,'${esc(p.username)}',${ch.id})"
                                 ondragend="ZaynoraCommRoles.onVoicePeerDragEnd()"
                                 title="${canMove ? 'Başka sesli kanala taşımak için sürükle' : ''}"
                                 onclick="ZaynoraProfilePopover.open('${esc(p.username)}',event,this)"
                                 oncontextmenu="ZaynoraCommunityAdmin.openMemberContextMenu(event, '${esc(p.username)}')">
                                ${window.App.renderAvatar(window.App.enrichAvatarUser(p), 22)}
                                <span>${esc(vName)}</span>
                                ${p.screen_sharing ? `<span class="voice-live-tag">CANLI</span>` : ''}
                                ${window.ZaynoraVoice?.isPeerLocallyMuted?.(p.username, Boolean(p.is_bot)) ? `<span class="ms-icon is-muted-ico comm-voice-mini-ico is-local-muted" title="Sadece sende susturuldu">mic_off</span>` : ''}
                                ${p.deafened || p.server_deafened ? `<span class="ms-icon is-muted-ico ${p.server_deafened ? 'comm-voice-mini-ico is-server-mod' : ''}">headset_off</span>` : (p.muted || p.server_muted) ? `<span class="ms-icon is-muted-ico ${p.server_muted ? 'comm-voice-mini-ico is-server-mod' : ''}">mic_off</span>` : ''}
                            </div>`;
                        }).join('')}
                    </div>` : ''}
            </div>`;
    }

    function renderLeftChannelsHtml(detail, isOwner, cState, renderCommEmblemHtml) {
        const comm = detail.community;
        const canManage = isOwner || canManageChannels(detail);
        const channels = (detail.channels || []).slice().sort((a, b) => (a.position - b.position) || (a.id - b.id));
        const categories = (detail.categories || []).slice().sort((a, b) => (a.position - b.position) || (a.id - b.id));
        const vState = window.ZaynoraVoice.state;
        const uncategorized = channels.filter((c) => !c.category_id || !categories.some((k) => k.id === c.category_id));
        const collapsed = cState.collapsedCats || {};

        const hasBanner = Boolean(comm.boost_level >= 1 && comm.banner_url);
        const boostCnt = Number(comm.boost_count || 0);
        const boostNext = window.ZaynoraCommExtras?.boostNextTarget?.(boostCnt) || 2;
        const boostPct = Math.min(100, Math.round((boostCnt / 14) * 100));
        const allBadges = Array.isArray(comm.badges) ? comm.badges.slice() : [];
        if (comm.discover_status === 'approved' && !allBadges.some((b) => b.slug === 'discover_partner')) {
            allBadges.unshift({
                slug: 'discover_partner',
                name: 'Keşfette Listeleniyor',
                description: 'Keşfet dizininde onaylı topluluk',
                icon: 'explore',
                color: '#22C55E'
            });
        }
        const badgesHtml = window.ZaynoraCommExtras?.renderBadgesHtml?.(allBadges, true) || '';

        return `
            <div class="comm-rail-head ${hasBanner ? 'has-banner' : ''}" oncontextmenu="ZaynoraCommunityAdmin.openCommunityContextMenu(event, '${esc(comm.public_id)}')">
                ${hasBanner ? `<div class="comm-rail-banner" style="background-image:url('${esc(comm.banner_url)}');"></div>` : ''}
                <div class="comm-rail-head-body">
                    <div class="comm-rail-title-row">
                        <div class="comm-rail-title-main">
                            <strong class="comm-rail-name">${esc(comm.name)}</strong>
                            ${badgesHtml}
                        </div>
                        <button class="m3-icon-btn xs" onclick="ZaynoraCommunityAdmin.openCommunityContextMenu(event, '${esc(comm.public_id)}')" title="Topluluk Seçenekleri"><span class="ms-icon">more_horiz</span></button>
                    </div>
                    ${comm.show_boost_bar !== false ? `
                        <div class="comm-boost-bar" onclick="ZaynoraCommExtras.openBoostModal()" title="Takviye detaylarını aç">
                            <div class="comm-boost-bar-top">
                                <span class="comm-boost-lvl"><span class="ms-icon" style="font-size:14px;">bolt</span> ${comm.boost_level || 0}. Seviye</span>
                                <span class="mono">${boostCnt}/${boostNext}</span>
                            </div>
                            <div class="comm-boost-track"><div class="comm-boost-fill" style="width:${boostPct}%"></div></div>
                        </div>` : ''}
                </div>
            </div>

            <div class="comm-channels-scroll" oncontextmenu="ZaynoraCommRoles.openChannelAreaContextMenu(event)">
                ${canManage ? `
                    <div class="comm-cat-label" style="margin-bottom:6px;">
                        <span>KANALLAR</span>
                        <div style="display:inline-flex;gap:2px;">
                            <button class="m3-icon-btn xs" onclick="ZaynoraCommRoles.openCategoryModal(0)" title="Kategori Oluştur"><span class="ms-icon">create_new_folder</span></button>
                            <button class="m3-icon-btn xs" onclick="ZaynoraCommunities.openCreateChannelModal('text', 0)" title="Kanal Ekle"><span class="ms-icon">add</span></button>
                        </div>
                    </div>
                    <div class="comm-uncat-dropzone" data-cat-id="0"></div>` : ''}

                <div class="comm-cat-group" data-cat-id="0">
                    <div class="comm-cat-items">
                        ${uncategorized.map((ch) => renderChannelRowHtml(ch, vState, isOwner, canManage, cState)).join('')}
                    </div>
                </div>

                ${categories.map((cat) => {
            const catChans = channels.filter((c) => c.category_id === cat.id);
            const isCol = Boolean(collapsed[cat.id]);
            return `
                        <div class="comm-cat-group ${isCol ? 'is-collapsed' : ''}" draggable="${canManage ? 'true' : 'false'}" data-cat-id="${cat.id}">
                            <div class="comm-cat-head" onclick="ZaynoraCommRoles.toggleCatCollapse(${cat.id})" oncontextmenu="ZaynoraCommRoles.openCategoryContextMenu(event, ${cat.id})">
                                <span style="display:inline-flex;align-items:center;gap:4px;min-width:0;">
                                    <span class="ms-icon comm-cat-chevron" style="font-size:15px;">expand_more</span>
                                    <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(cat.name)}</span>
                                </span>
                                ${canManage ? `<button class="m3-icon-btn xs" onclick="event.stopPropagation();ZaynoraCommunities.openCreateChannelModal('text', ${cat.id})" title="Kategoriye Kanal Ekle"><span class="ms-icon">add</span></button>` : ''}
                            </div>
                            <div class="comm-cat-items-wrap">
                                <div class="comm-cat-items">
                                    ${catChans.length ? catChans.map((ch) => renderChannelRowHtml(ch, vState, isOwner, canManage, cState)).join('')
                    : `<div class="comm-ch-empty" style="font-size:11px;">Boş kategori</div>`}
                                </div>
                            </div>
                        </div>`;
        }).join('')}
            </div>`;
    }

    window.ZaynoraCommRoles = {
        PERMS, PERM_DEFS, ROLE_COLORS,
        hasPerm, evalMyChannelPerms, canManageChannels, canManageMessages, canKick, canBan, canSendInChannel, canAttachFilesInChannel,
        canConnectInChannel, canSpeakInChannel, canScreenShareInChannel, canMentionEveryoneInChannel,
        canMemberViewChannel, canAddReactionsInChannel, canMoveMembers,
        onVoicePeerDragStart, onVoicePeerDragEnd, onVoiceChDragOver, onVoiceChDrop,
        canAttachFiles: (d, chId) => chId ? canAttachFilesInChannel(d, chId) : hasPerm(d, PERMS.ATTACH_FILES),
        canDisconnectVoice: (d) => hasPerm(d, PERMS.DISCONNECT_MEMBERS),
        canManageNicknames: (d) => hasPerm(d, PERMS.MANAGE_NICKNAMES),
        canMuteMembers: (d) => hasPerm(d, PERMS.MUTE_MEMBERS),
        canDeafenMembers: (d) => hasPerm(d, PERMS.DEAFEN_MEMBERS),
        canConnectVoice: (d, chId) => (evalMyChannelPerms(d, chId) & PERMS.CONNECT) === PERMS.CONNECT,
        canSpeakVoice: (d, chId) => (evalMyChannelPerms(d, chId) & PERMS.SPEAK) === PERMS.SPEAK,
        canScreenShareVoice: (d, chId) => (evalMyChannelPerms(d, chId) & PERMS.SCREEN_SHARE) === PERMS.SCREEN_SHARE,
        canMentionEveryone: (d) => hasPerm(d, PERMS.MENTION_EVERYONE),
        evalMyChannelPerms,
        toggleCatCollapse, renderLeftChannelsHtml,
        openChannelContextMenu, openCategoryContextMenu, openChannelAreaContextMenu, copyEntityId,
        openCategoryModal, openChannelEditModal, quickDeleteChannel, quickDeleteCategory, syncCategoryChannels,
        bindChannelDnd,
        renderRolesTabHtml, selectRoleTab, createNewRole, moveRoleOrder, toggleDraftHoist, toggleDraftPerm, setDraftRoleColor, saveRoleChanges, deleteSelectedRole,
        toggleMemberContextRole
    };
})();
