/* ============================================================
   ZAYNORA v21 Full-Screen Discord-Style Category & Channel
   Edit + 3-State Overwrite Permissions Modal
   ============================================================ */
window.ZaynoraPermsModalV21 = (() => {
    'use strict';
    const esc = (s) => M3UI.escapeHtml(s);

    const PERM_GROUPS = [
        {
            title: 'KANAL ERİŞİMİ',
            items: [
                { bit: 1, name: 'Kanalı görüntüle', kinds: ['text', 'voice', 'category'] },
                { bit: 8192, name: 'Bağlan (Ses)', kinds: ['voice', 'category'] }
            ]
        },
        {
            title: 'KANAL YÖNETİMİ',
            items: [
                { bit: 4, name: 'Kanalı yönet', kinds: ['text', 'voice', 'category'] }
            ]
        },
        {
            title: 'MESAJLAR VE MEDYA',
            items: [
                { bit: 2, name: 'Mesaj gönder', kinds: ['text', 'category'] },
                { bit: 8, name: 'Mesajları yönet', kinds: ['text', 'category'] },
                { bit: 64, name: 'Dosya ekle', kinds: ['text', 'category'] },
                { bit: 2048, name: 'Tepki ekle', kinds: ['text', 'category'] },
                { bit: 65536, name: '@everyone, @here ve Rollerden bahset', kinds: ['text', 'category'] }
            ]
        },
        {
            title: 'SES VE MODERASYON',
            items: [
                { bit: 16384, name: 'Konuş (Ses)', kinds: ['voice', 'category'] },
                { bit: 32768, name: 'Ekran paylaş', kinds: ['voice', 'category'] },
                { bit: 512, name: 'Üyeleri sustur (Ses)', kinds: ['voice', 'category'] },
                { bit: 1024, name: 'Üyeleri sağırlaştır (Ses)', kinds: ['voice', 'category'] },
                { bit: 4096, name: 'Üyeleri odadan odaya taşı', kinds: ['voice', 'category'] },
                { bit: 128, name: 'Sesli kanaldan at', kinds: ['voice', 'category'] }
            ]
        }
    ];

    const st = {
        mode: 'channel', // 'category' | 'channel'
        id: 0,
        tab: 'general',  // 'general' | 'perms'
        nameDraft: '',
        catIdDraft: 0,
        overwrites: new Map(),     // roleId -> { allow, deny }
        addedRoles: new Set(),
        userOverwrites: new Map(), // username -> { allow, deny }
        addedUsers: new Set(),
        selectedType: 'role',      // 'role' | 'user'
        selectedRoleId: 0,
        selectedUsername: '',
        memberSearch: '',
        pickerOpen: false,
        pickerTab: 'all', // 'all' | 'roles' | 'users'
        search: '',
        confirmDelete: false,
        saving: false,
        err: ''
    };

    function getDetail() { return window.ZaynoraCommunities?.state?.activeDetail || null; }

    function dialogEl() {
        return document.getElementById(st.mode === 'category' ? 'commCategoryDialog' : 'commChannelEditDialog');
    }
    function modalId() {
        return st.mode === 'category' ? 'commCategoryModal' : 'commChannelEditModal';
    }

    function ensureSelectedTarget(roles, members) {
        const visibleRoles = getVisibleRoles(roles);
        const visibleUsers = getVisibleUsers(members);
        if (st.selectedType === 'user') {
            if (!visibleUsers.some((m) => m.username === st.selectedUsername)) {
                if (visibleUsers.length) st.selectedUsername = visibleUsers[0].username;
                else st.selectedType = 'role';
            }
        }
        if (st.selectedType === 'role' && !visibleRoles.some((r) => r.id === st.selectedRoleId)) {
            const ev = visibleRoles.find((r) => r.is_everyone) || visibleRoles[0];
            st.selectedRoleId = ev ? ev.id : 0;
        }
        return { visibleRoles, visibleUsers };
    }

    function getVisibleRoles(roles) {
        return (roles || []).filter((r) => r.is_everyone || st.addedRoles.has(r.id) || st.overwrites.has(r.id));
    }

    function getVisibleUsers(members) {
        const byU = new Map((members || []).map((m) => [m.username, m]));
        const out = [];
        const seen = new Set();
        st.addedUsers.forEach((u) => {
            if (seen.has(u)) return;
            seen.add(u);
            out.push(byU.get(u) || { username: u, display_name: u, avatar_color: '#5B76E8' });
        });
        st.userOverwrites.forEach((_, u) => {
            if (seen.has(u)) return;
            seen.add(u);
            out.push(byU.get(u) || { username: u, display_name: u, avatar_color: '#5B76E8' });
        });
        return out;
    }

    function visiblePermGroups(kind) {
        const q = st.search.trim().toLowerCase();
        return PERM_GROUPS.map((g) => ({
            title: g.title,
            items: g.items.filter((it) => it.kinds.includes(kind) && (!q || it.name.toLowerCase().includes(q)))
        })).filter((g) => g.items.length > 0);
    }

    function clearOtherDialog(activeMode) {
        const otherId = activeMode === 'category' ? 'commChannelEditDialog' : 'commCategoryDialog';
        const otherEl = document.getElementById(otherId);
        if (otherEl) { otherEl.innerHTML = ''; otherEl.classList.remove('pm21-fullscreen'); }
    }

    async function openCategory(catId = 0, askDelete = false) {
        const detail = getDetail();
        if (!detail) return;
        clearOtherDialog('category');
        st.mode = 'category';
        st.id = Number(catId) || 0;
        st.tab = 'general';
        st.search = '';
        st.confirmDelete = Boolean(askDelete);
        st.saving = false;
        st.err = '';
        st.overwrites = new Map();
        st.addedRoles = new Set();
        st.userOverwrites = new Map();
        st.addedUsers = new Set();
        st.selectedType = 'role';
        st.selectedUsername = '';
        st.memberSearch = '';
        st.pickerOpen = false;
        st.pickerTab = 'all';
        const cat = st.id ? (detail.categories || []).find((c) => c.id === st.id) : null;
        st.nameDraft = cat?.name || '';
        const ev = (detail.roles || []).find((r) => r.is_everyone);
        st.selectedRoleId = ev ? ev.id : 0;
        render();
        M3UI.openModal('commCategoryModal');
        if (st.id > 0) {
            try {
                const res = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/categories/${st.id}/overwrites`);
                if (st.mode !== 'category' || st.id !== Number(catId)) return;
                const ows = Array.isArray(res) ? res : (Array.isArray(res?.overwrites) ? res.overwrites : []);
                const uows = Array.isArray(res?.user_overwrites) ? res.user_overwrites : [];
                ows.forEach((ow) => {
                    st.overwrites.set(ow.role_id, { allow: Number(ow.allow_bits || 0), deny: Number(ow.deny_bits || 0) });
                    st.addedRoles.add(ow.role_id);
                });
                uows.forEach((uow) => {
                    st.userOverwrites.set(uow.username, { allow: Number(uow.allow_bits || 0), deny: Number(uow.deny_bits || 0) });
                    st.addedUsers.add(uow.username);
                });
                render();
            } catch (_) {}
        }
    }

    function openChannel(chId, tab = 'general', askDelete = false) {
        const detail = getDetail();
        const ch = (detail?.channels || []).find((c) => c.id === chId);
        if (!ch) return;
        clearOtherDialog('channel');
        st.mode = 'channel';
        st.id = ch.id;
        st.tab = tab === 'perms' ? 'perms' : 'general';
        st.nameDraft = ch.name || '';
        st.catIdDraft = ch.category_id || 0;
        st.search = '';
        st.memberSearch = '';
        st.pickerOpen = false;
        st.pickerTab = 'all';
        st.confirmDelete = Boolean(askDelete);
        st.saving = false;
        st.err = '';
        st.overwrites = new Map();
        st.addedRoles = new Set();
        st.userOverwrites = new Map();
        st.addedUsers = new Set();
        st.selectedType = 'role';
        st.selectedUsername = '';
        (ch.overwrites || []).forEach((ow) => {
            st.overwrites.set(ow.role_id, { allow: Number(ow.allow_bits || 0), deny: Number(ow.deny_bits || 0) });
            st.addedRoles.add(ow.role_id);
        });
        (ch.user_overwrites || []).forEach((uow) => {
            st.userOverwrites.set(uow.username, { allow: Number(uow.allow_bits || 0), deny: Number(uow.deny_bits || 0) });
            st.addedUsers.add(uow.username);
        });
        const ev = (detail.roles || []).find((r) => r.is_everyone);
        st.selectedRoleId = ev ? ev.id : 0;
        render();
        M3UI.openModal('commChannelEditModal');
    }

    function captureNameDraft() {
        const inp = dialogEl()?.querySelector('#pmV21NameInput');
        if (inp) st.nameDraft = inp.value;
    }

    function setTab(tab) {
        captureNameDraft();
        st.tab = tab === 'perms' ? 'perms' : 'general';
        render();
    }

    function selectRole(roleId) {
        st.selectedType = 'role';
        st.selectedRoleId = Number(roleId);
        render();
    }

    function selectUser(username) {
        st.selectedType = 'user';
        st.selectedUsername = String(username || '');
        render();
    }

    function addRole(roleId) {
        const rid = Number(roleId);
        if (!rid) return;
        st.addedRoles.add(rid);
        st.selectedType = 'role';
        st.selectedRoleId = rid;
        st.pickerOpen = false;
        st.memberSearch = '';
        render();
    }

    function addUser(username) {
        const uname = String(username || '').trim().toLowerCase();
        if (!uname) return;
        st.addedUsers.add(uname);
        st.selectedType = 'user';
        st.selectedUsername = uname;
        st.pickerOpen = false;
        st.memberSearch = '';
        render();
    }

    function toggleAddPicker() {
        st.pickerOpen = !st.pickerOpen;
        if (st.pickerOpen) st.memberSearch = '';
        render();
        if (st.pickerOpen) setTimeout(() => document.getElementById('pm21PickerSearch')?.focus(), 20);
    }

    function closeAddPicker() {
        if (!st.pickerOpen) return;
        st.pickerOpen = false;
        render();
    }

    function setPickerTab(t) {
        st.pickerTab = t || 'all';
        const host = document.getElementById('pm21PickerList');
        const detail = getDetail();
        if (host && detail) {
            host.innerHTML = renderPickerListHtml(detail.roles || [], detail.members || []);
            document.querySelectorAll('#pm21PickerPop .pm21-picker-tab').forEach((b) => {
                b.classList.toggle('active', b.getAttribute('data-ptab') === st.pickerTab);
            });
        }
    }

    function setMemberSearch(val) {
        st.memberSearch = val || '';
        const host = document.getElementById('pm21PickerList');
        const detail = getDetail();
        if (host && detail) host.innerHTML = renderPickerListHtml(detail.roles || [], detail.members || []);
    }

    function removeTargetOverride() {
        if (st.selectedType === 'user') {
            st.addedUsers.delete(st.selectedUsername);
            st.userOverwrites.delete(st.selectedUsername);
            st.selectedType = 'role';
            render();
            return;
        }
        const rid = Number(st.selectedRoleId);
        const detail = getDetail();
        const role = (detail?.roles || []).find((r) => r.id === rid);
        if (role?.is_everyone) {
            st.overwrites.set(rid, { allow: 0, deny: 0 });
        } else {
            st.addedRoles.delete(rid);
            st.overwrites.delete(rid);
        }
        render();
    }

    function getActiveOverwrite() {
        if (st.selectedType === 'user') return st.userOverwrites.get(st.selectedUsername) || { allow: 0, deny: 0 };
        return st.overwrites.get(st.selectedRoleId) || { allow: 0, deny: 0 };
    }

    function setActiveOverwrite(cur) {
        if (st.selectedType === 'user') st.userOverwrites.set(st.selectedUsername, cur);
        else st.overwrites.set(st.selectedRoleId, cur);
    }

    function setPermState(bit, val) {
        const cur = { ...getActiveOverwrite() };
        if (val === 'allow') { cur.deny &= ~bit; cur.allow |= bit; }
        else if (val === 'deny') { cur.allow &= ~bit; cur.deny |= bit; }
        else { cur.allow &= ~bit; cur.deny &= ~bit; }
        setActiveOverwrite(cur);
        renderPermsGridOnly();
    }

    function setAllPerms(val) {
        const detail = getDetail();
        const ch = st.mode === 'channel' ? (detail?.channels || []).find((c) => c.id === st.id) : null;
        const kind = st.mode === 'category' ? 'category' : (ch?.kind || 'text');
        const cur = { ...getActiveOverwrite() };
        visiblePermGroups(kind).forEach((g) => g.items.forEach((it) => {
            if (val === 'allow') { cur.deny &= ~it.bit; cur.allow |= it.bit; }
            else if (val === 'deny') { cur.allow &= ~it.bit; cur.deny |= it.bit; }
            else { cur.allow &= ~it.bit; cur.deny &= ~it.bit; }
        }));
        setActiveOverwrite(cur);
        renderPermsGridOnly();
    }

    function setSearch(val) {
        st.search = val || '';
        renderPermsGridOnly();
    }

    function renderPickerListHtml(roles, members) {
        const q = st.memberSearch.trim().toLowerCase();
        const MAX_SHOW = 30;
        let html = '';

        if (st.pickerTab === 'all' || st.pickerTab === 'roles') {
            const availRoles = (roles || []).filter((r) =>
                !r.is_everyone && !st.addedRoles.has(r.id) && !st.overwrites.has(r.id) &&
                (!q || (r.name || '').toLowerCase().includes(q))
            );
            if (availRoles.length) {
                html += `<div class="pm21-picker-sec">ROLLER (${availRoles.length})</div>` + availRoles.slice(0, MAX_SHOW).map((r) => `
                    <button type="button" class="pm21-picker-row" onclick="ZaynoraPermsModalV21.addRole(${r.id})">
                        <span class="pm21-dot" style="background:${esc(r.color || '#94A3B8')};"></span>
                        <span>${esc(r.name)}</span>
                        <span class="pm21-picker-sub">Rol</span>
                    </button>`).join('');
            }
        }

        if (st.pickerTab === 'all' || st.pickerTab === 'users') {
            const matched = [];
            let totalAvail = 0;
            for (const m of (members || [])) {
                if (st.addedUsers.has(m.username) || st.userOverwrites.has(m.username)) continue;
                const nm = (m.nickname || m.display_name || m.username || '').toLowerCase();
                const un = (m.username || '').toLowerCase();
                if (q && !nm.includes(q) && !un.includes(q)) continue;
                totalAvail++;
                if (matched.length < MAX_SHOW) matched.push(m);
            }
            if (matched.length) {
                html += `<div class="pm21-picker-sec">ÜYELER (${totalAvail})</div>` + matched.map((m) => `
                    <button type="button" class="pm21-picker-row" onclick="ZaynoraPermsModalV21.addUser('${esc(m.username)}')">
                        ${m.avatar_url ? `<img class="pm21-u-av" src="${esc(m.avatar_url)}" alt="">` : `<span class="pm21-u-init" style="background:${esc(m.avatar_color || '#5B76E8')};">${esc((m.nickname || m.display_name || m.username)[0].toUpperCase())}</span>`}
                        <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(m.nickname || m.display_name || m.username)}</span>
                        <span class="pm21-picker-sub mono">@${esc(m.username)}</span>
                    </button>`).join('');
                if (totalAvail > MAX_SHOW) {
                    html += `<div class="pm21-picker-hint">${totalAvail} üyeden ilk ${MAX_SHOW} gösteriliyor — aratarak daraltın</div>`;
                }
            }
        }

        return html || `<div class="pm21-picker-hint">Eklenecek rol veya üye bulunamadı.</div>`;
    }

    function renderPermsGridHtml(kind) {
        const ow = getActiveOverwrite();
        const groups = visiblePermGroups(kind);
        if (!groups.length) {
            return `<div class="pm21-empty">Aramanla eşleşen izin bulunamadı.</div>`;
        }
        return groups.map((g) => `
            <div class="pm21-perm-group">
                <div class="pm21-group-label">${esc(g.title)}</div>
                <div class="pm21-perm-grid">
                    ${g.items.map((it) => {
                        const isDeny = (ow.deny & it.bit) !== 0;
                        const isAllow = (ow.allow & it.bit) !== 0;
                        const isNeutral = !isDeny && !isAllow;
                        return `
                            <div class="pm21-perm-item">
                                <span class="pm21-perm-name">${esc(it.name)}</span>
                                <div class="pm21-tri" role="group" aria-label="${esc(it.name)}">
                                    <button type="button" class="pm21-tri-btn is-deny ${isDeny ? 'active' : ''}" title="Engelle" onclick="ZaynoraPermsModalV21.setPermState(${it.bit},'deny')"><span class="ms-icon">close</span></button>
                                    <button type="button" class="pm21-tri-btn is-neutral ${isNeutral ? 'active' : ''}" title="Varsayılan (Miras)" onclick="ZaynoraPermsModalV21.setPermState(${it.bit},'neutral')"><span class="ms-icon">do_not_disturb_on</span></button>
                                    <button type="button" class="pm21-tri-btn is-allow ${isAllow ? 'active' : ''}" title="İzin Ver" onclick="ZaynoraPermsModalV21.setPermState(${it.bit},'allow')"><span class="ms-icon">check</span></button>
                                </div>
                            </div>`;
                    }).join('')}
                </div>
            </div>`).join('');
    }

    function renderPermsGridOnly() {
        const host = document.getElementById('pm21PermsGridHost');
        const detail = getDetail();
        if (!host || !detail) return;
        const ch = st.mode === 'channel' ? (detail.channels || []).find((c) => c.id === st.id) : null;
        const kind = st.mode === 'category' ? 'category' : (ch?.kind || 'text');
        host.innerHTML = renderPermsGridHtml(kind);
    }

    function render() {
        const box = dialogEl();
        const detail = getDetail();
        if (!box || !detail) return;

        // Creating a brand-new category uses compact clean dialog
        const backdrop = document.getElementById(modalId());
        if (st.mode === 'category' && !st.id) {
            box.classList.remove('pm21-fullscreen');
            backdrop?.classList.remove('is-pm21-full');
            box.innerHTML = `
                <div class="modal-header">
                    <div><h2>Yeni Kategori Oluştur</h2><p>Kanallarını başlıklar altında grupla ve izinleri senkronize et.</p></div>
                    <button type="button" class="m3-icon-btn" onclick="M3UI.closeModal('commCategoryModal')"><span class="ms-icon">close</span></button>
                </div>
                <label class="m3-field">
                    <span>Kategori Adı</span>
                    <input type="text" id="pmV21NameInput" class="m3-input" maxlength="60" value="${esc(st.nameDraft)}" placeholder="ör: Sesli Odalar" onkeydown="if(event.key==='Enter') ZaynoraPermsModalV21.save()">
                </label>
                ${st.err ? `<div class="form-error">${esc(st.err)}</div>` : ''}
                <div class="modal-footer">
                    <button type="button" class="m3-btn m3-btn-text" onclick="M3UI.closeModal('commCategoryModal')">Vazgeç</button>
                    <button type="button" class="m3-btn m3-btn-filled" ${st.saving ? 'disabled' : ''} onclick="ZaynoraPermsModalV21.save()">Oluştur</button>
                </div>`;
            return;
        }

        // Full-Screen Discord-style Category / Channel Edit Modal
        box.classList.add('pm21-fullscreen');
        backdrop?.classList.add('is-pm21-full');
        const isCat = st.mode === 'category';
        const entity = isCat
            ? (detail.categories || []).find((c) => c.id === st.id)
            : (detail.channels || []).find((c) => c.id === st.id);
        if (!entity) return;

        const kind = isCat ? 'category' : (entity.kind || 'text');
        const roles = detail.roles || [];
        const members = detail.members || [];
        const { visibleRoles, visibleUsers } = ensureSelectedTarget(roles, members);
        const availRoles = roles.filter((r) => !r.is_everyone && !visibleRoles.some((v) => v.id === r.id));
        const activeRole = st.selectedType === 'role' ? (visibleRoles.find((r) => r.id === st.selectedRoleId) || visibleRoles[0]) : null;
        const activeUser = st.selectedType === 'user' ? (visibleUsers.find((m) => m.username === st.selectedUsername) || null) : null;
        const activeLabel = activeUser ? `${activeUser.display_name || activeUser.username} (@${activeUser.username})` : (activeRole?.name || '');
        const isEveryoneActive = Boolean(activeRole?.is_everyone);

        const titleIco = isCat ? 'expand_more' : (entity.kind === 'voice' ? 'volume_up' : 'tag');
        const delLabel = isCat
            ? (st.confirmDelete ? 'Onayla: Kategoriyi sil' : 'Kategoriyi sil')
            : (st.confirmDelete ? 'Onayla: Kanalı sil' : 'Kanalı sil');

        const generalHtml = `
            <div class="pm21-section">
                <label class="m3-field">
                    <span>${isCat ? 'Kategori Adı' : 'Kanal Adı'}</span>
                    <input type="text" id="pmV21NameInput" class="m3-input" maxlength="60" value="${esc(st.nameDraft)}" placeholder="${isCat ? 'ör: 24/7 DOPAMİN' : 'ör: genel-sohbet'}" ${!isCat ? `oninput="if(window.ZaynoraStickersV37) this.value=ZaynoraStickersV37.normalizeChannelName(this.value)"` : ''}>
                </label>
                ${!isCat ? `<div class="m3-field" style="margin-top:16px;"><span>Kategori</span><div id="pm21CatSelectMount"></div></div>` : ''}
            </div>`;

        const syncBarHtml = isCat
            ? `<div class="pm21-sync-bar">
                    <span>Kategori izinlerini kaydedip altındaki tüm kanallara tek tıkla uygula.</span>
                    <button type="button" class="m3-btn m3-btn-tonal small" onclick="ZaynoraPermsModalV21.saveAndSyncCategory()"><span class="ms-icon">sync</span><span>Kaydet &amp; Tüm Kanalları Senkronize Et</span></button>
               </div>`
            : (entity.category_id > 0 ? `<div class="pm21-sync-bar">
                    <span>Bu kanal bir kategoriye bağlı. Kategori izinlerini tek tıkla çekebilirsin.</span>
                    <button type="button" class="m3-btn m3-btn-tonal small" onclick="ZaynoraPermsModalV21.syncFromCategory()"><span class="ms-icon">sync</span><span>Kategoriyle Senkronize Et</span></button>
               </div>` : '');

        const permsHtml = `
            ${syncBarHtml}
            <div class="pm21-roles-bar">
                <div class="pm21-role-pills">
                    ${visibleRoles.map((r) => `
                        <button type="button" class="pm21-role-chip ${st.selectedType === 'role' && r.id === st.selectedRoleId ? 'active' : ''}" onclick="ZaynoraPermsModalV21.selectRole(${r.id})">
                            <span class="pm21-dot" style="background:${esc(r.color || '#94A3B8')};"></span>
                            <span>${esc(r.name)}</span>
                        </button>`).join('')}
                    ${visibleUsers.map((m) => `
                        <button type="button" class="pm21-role-chip pm21-user-chip ${st.selectedType === 'user' && m.username === st.selectedUsername ? 'active' : ''}" onclick="ZaynoraPermsModalV21.selectUser('${esc(m.username)}')">
                            ${m.avatar_url ? `<img class="pm21-u-av" src="${esc(m.avatar_url)}" alt="">` : `<span class="pm21-u-init" style="background:${esc(m.avatar_color || '#5B76E8')};">${esc((m.nickname || m.display_name || m.username)[0].toUpperCase())}</span>`}
                            <span>${esc(m.nickname || m.display_name || m.username)}</span>
                        </button>`).join('')}
                    <div class="pm21-add-trigger-wrap">
                        <button type="button" class="pm21-add-trigger" onclick="event.stopPropagation();ZaynoraPermsModalV21.toggleAddPicker()">
                            <span class="ms-icon">add</span><span>Rol veya Üye Ekle</span>
                        </button>
                        ${st.pickerOpen ? `
                            <div class="pm21-picker-pop" id="pm21PickerPop" onclick="event.stopPropagation()">
                                <div class="pm21-picker-search">
                                    <span class="ms-icon">search</span>
                                    <input type="text" id="pm21PickerSearch" placeholder="Rol veya üye ara..." value="${esc(st.memberSearch)}" oninput="ZaynoraPermsModalV21.setMemberSearch(this.value)">
                                </div>
                                <div class="pm21-picker-tabs">
                                    <button type="button" class="pm21-picker-tab ${st.pickerTab === 'all' ? 'active' : ''}" data-ptab="all" onclick="ZaynoraPermsModalV21.setPickerTab('all')">Tümü</button>
                                    <button type="button" class="pm21-picker-tab ${st.pickerTab === 'roles' ? 'active' : ''}" data-ptab="roles" onclick="ZaynoraPermsModalV21.setPickerTab('roles')">Roller (${availRoles.length})</button>
                                    <button type="button" class="pm21-picker-tab ${st.pickerTab === 'users' ? 'active' : ''}" data-ptab="users" onclick="ZaynoraPermsModalV21.setPickerTab('users')">Üyeler</button>
                                </div>
                                <div class="pm21-picker-list" id="pm21PickerList">${renderPickerListHtml(roles, members)}</div>
                            </div>` : ''}
                    </div>
                </div>
            </div>
            ${(activeRole || activeUser) ? `
                <div class="pm21-role-head">
                    <div>
                        <h3>${esc(activeLabel)} için erişimi düzenle</h3>
                        <p>${activeUser ? 'Bu kullanıcıya özel geçersiz kılmalar (rollerin üstünde önceliklidir)' : 'Bu rol için geçersiz kılmaları yapılandırın'}</p>
                    </div>
                    <button type="button" class="pm21-remove-ov-btn" onclick="ZaynoraPermsModalV21.removeTargetOverride()">
                        <span class="ms-icon">delete</span>
                        <span>${isEveryoneActive ? 'Geçersiz kılmaları sıfırla' : 'Geçersiz kılmayı kaldır'}</span>
                    </button>
                </div>
                <div class="pm21-bulk-row">
                    <span>Tüm izinleri hızlıca ayarlamak için bu düğmeleri kullanın.</span>
                    <div class="pm21-tri">
                        <button type="button" class="pm21-tri-btn is-deny" title="Tümünü Engelle" onclick="ZaynoraPermsModalV21.setAllPerms('deny')"><span class="ms-icon">close</span></button>
                        <button type="button" class="pm21-tri-btn is-neutral" title="Tümünü Sıfırla" onclick="ZaynoraPermsModalV21.setAllPerms('neutral')"><span class="ms-icon">do_not_disturb_on</span></button>
                        <button type="button" class="pm21-tri-btn is-allow" title="Tümüne İzin Ver" onclick="ZaynoraPermsModalV21.setAllPerms('allow')"><span class="ms-icon">check</span></button>
                    </div>
                </div>
                <div class="pm21-search-wrap">
                    <span class="ms-icon">search</span>
                    <input type="text" id="pm21SearchInput" class="pm21-search-input" placeholder="İzinleri ara..." value="${esc(st.search)}" oninput="ZaynoraPermsModalV21.setSearch(this.value)">
                </div>
                <div id="pm21PermsGridHost">${renderPermsGridHtml(kind)}</div>` : ''}`;

        box.innerHTML = `
            <div class="pm21-layout">
                <aside class="pm21-sidebar">
                    <div class="pm21-side-head">
                        <div class="pm21-side-title">
                            <span class="ms-icon">${titleIco}</span>
                            <span>${esc(st.nameDraft || entity.name)}</span>
                        </div>
                        <button type="button" class="m3-icon-btn pm21-mob-close" onclick="M3UI.closeModal('${modalId()}')"><span class="ms-icon">close</span></button>
                    </div>
                    <div class="pm21-side-nav">
                        <button type="button" class="pm21-nav-btn ${st.tab === 'general' ? 'active' : ''}" onclick="ZaynoraPermsModalV21.setTab('general')">
                            <span class="ms-icon">settings</span><span>Genel bakış</span>
                        </button>
                        <button type="button" class="pm21-nav-btn ${st.tab === 'perms' ? 'active' : ''}" onclick="ZaynoraPermsModalV21.setTab('perms')">
                            <span class="ms-icon">verified_user</span><span>İzinler</span>
                        </button>
                        <div class="pm21-side-sep"></div>
                        <button type="button" class="pm21-nav-btn is-danger" onclick="ZaynoraPermsModalV21.deleteEntity()">
                            <span class="ms-icon">delete</span><span>${delLabel}</span>
                        </button>
                    </div>
                </aside>
                <main class="pm21-main">
                    <header class="pm21-topbar">
                        <h2>${st.tab === 'perms' ? 'İzinler' : 'Genel bakış'}</h2>
                        <button type="button" class="m3-icon-btn" onclick="M3UI.closeModal('${modalId()}')"><span class="ms-icon">close</span></button>
                    </header>
                    <div class="pm21-body">
                        <div class="pm21-inner">
                            ${st.tab === 'perms' ? permsHtml : generalHtml}
                            ${st.err ? `<div class="form-error" style="margin-top:12px;">${esc(st.err)}</div>` : ''}
                        </div>
                    </div>
                    <footer class="pm21-footer">
                        <button type="button" class="m3-btn m3-btn-text" onclick="M3UI.closeModal('${modalId()}')">İptal</button>
                        <button type="button" class="m3-btn m3-btn-filled" ${st.saving ? 'disabled' : ''} onclick="ZaynoraPermsModalV21.save()">Değişiklikleri Kaydet</button>
                    </footer>
                </main>
            </div>`;

        if (!isCat && st.tab === 'general') {
            const opts = [{ value: '0', label: 'Kategorisiz' }, ...(detail.categories || []).map((c) => ({ value: String(c.id), label: c.name }))];
            const mount = document.getElementById('pm21CatSelectMount');
            if (mount) new M3UI.M3Select(mount, { value: String(st.catIdDraft), options: opts, onChange: (v) => { st.catIdDraft = Number(v); } });
        }
    }

    function collectOverwritesPayload() {
        const list = [];
        st.overwrites.forEach((v, rid) => {
            if (v.allow || v.deny) list.push({ role_id: rid, allow_bits: v.allow, deny_bits: v.deny });
        });
        return list;
    }

    function collectUserOverwritesPayload() {
        const list = [];
        st.userOverwrites.forEach((v, uname) => {
            if (v.allow || v.deny) list.push({ username: uname, allow_bits: v.allow, deny_bits: v.deny });
        });
        return list;
    }

    async function save() {
        captureNameDraft();
        const detail = getDetail();
        const name = (st.nameDraft || '').trim();
        if (!detail || !name) { st.err = 'Geçerli bir ad girin.'; render(); return; }
        const pubID = detail.community.public_id;
        st.saving = true;
        st.err = '';
        render();
        try {
            let updated;
            const overwrites = collectOverwritesPayload();
            const user_overwrites = collectUserOverwritesPayload();
            if (st.mode === 'category') {
                if (st.id > 0) {
                    await window.App.api(`/api/communities/${encodeURIComponent(pubID)}/categories/${st.id}/overwrites`, {
                        method: 'PUT', body: JSON.stringify({ overwrites, user_overwrites })
                    });
                    updated = await window.App.api(`/api/communities/${encodeURIComponent(pubID)}/categories/${st.id}`, {
                        method: 'PUT', body: JSON.stringify({ name })
                    });
                } else {
                    updated = await window.App.api(`/api/communities/${encodeURIComponent(pubID)}/categories`, {
                        method: 'POST', body: JSON.stringify({ name })
                    });
                }
            } else {
                updated = await window.App.api(`/api/communities/${encodeURIComponent(pubID)}/channels/${st.id}`, {
                    method: 'PUT', body: JSON.stringify({ name, category_id: st.catIdDraft, overwrites, user_overwrites })
                });
            }
            st.saving = false;
            M3UI.closeModal(modalId());
            window.ZaynoraCommunities.state.activeDetail = updated;
            window.ZaynoraCommunities.renderSpaceDetail();
            M3UI.showToast({ title: st.mode === 'category' ? 'Kategori kaydedildi' : 'Kanal güncellendi', icon: 'check_circle' });
        } catch (err) {
            st.saving = false;
            st.err = err.message || 'Kaydedilemedi';
            render();
        }
    }

    async function saveAndSyncCategory() {
        captureNameDraft();
        const detail = getDetail();
        if (!detail || st.mode !== 'category' || !st.id) return;
        const pubID = detail.community.public_id;
        try {
            await window.App.api(`/api/communities/${encodeURIComponent(pubID)}/categories/${st.id}/overwrites`, {
                method: 'PUT', body: JSON.stringify({ overwrites: collectOverwritesPayload(), user_overwrites: collectUserOverwritesPayload() })
            });
            const updated = await window.App.api(`/api/communities/${encodeURIComponent(pubID)}/categories/${st.id}/sync`, { method: 'POST' });
            window.ZaynoraCommunities.state.activeDetail = updated;
            window.ZaynoraCommunities.renderSpaceDetail();
            M3UI.showToast({ title: 'Kategori izinleri tüm kanallara senkronize edildi', icon: 'sync' });
        } catch (err) {
            M3UI.showToast({ title: 'Senkronize edilemedi', body: err.message, icon: 'error' });
        }
    }

    async function syncFromCategory() {
        const detail = getDetail();
        if (!detail || st.mode !== 'channel' || !st.id) return;
        try {
            const updated = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/channels/${st.id}/sync`, { method: 'POST' });
            window.ZaynoraCommunities.state.activeDetail = updated;
            window.ZaynoraCommunities.renderSpaceDetail();
            openChannel(st.id, 'perms');
            M3UI.showToast({ title: 'Kanal izinleri kategoriyle senkronize edildi', icon: 'sync' });
        } catch (err) {
            M3UI.showToast({ title: 'Senkronize edilemedi', body: err.message, icon: 'error' });
        }
    }

    async function deleteEntity() {
        const detail = getDetail();
        if (!detail || !st.id) return;
        const isCat = st.mode === 'category';
        const entity = isCat
            ? (detail.categories || []).find((c) => c.id === st.id)
            : (detail.channels || []).find((c) => c.id === st.id);
        const doDel = async () => {
            M3UI.closeModal(modalId());
            if (isCat) {
                try {
                    const updated = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/categories/${st.id}`, { method: 'DELETE' });
                    window.ZaynoraCommunities.state.activeDetail = updated;
                    window.ZaynoraCommunities.renderSpaceDetail();
                    M3UI.showToast({ title: 'Kategori silindi', icon: 'delete' });
                } catch (err) { M3UI.showToast({ title: 'Silinemedi', body: err.message, icon: 'error' }); }
            } else {
                await window.ZaynoraCommunities.deleteChannel(st.id);
            }
        };
        if (window.ZaynoraEmbedsV23?.confirmQuickDelete) {
            window.ZaynoraEmbedsV23.confirmQuickDelete({
                title: isCat ? 'Kategoriyi Sil' : 'Kanalı Sil',
                body: `"${entity?.name || ''}" kalıcı olarak silinsin mi?`,
                confirmLabel: 'Evet, Sil',
                onConfirm: doDel
            });
            return;
        }
        if (!st.confirmDelete) { st.confirmDelete = true; render(); return; }
        await doDel();
    }

    document.addEventListener('pointerdown', (e) => {
        if (!st.pickerOpen) return;
        const pop = document.getElementById('pm21PickerPop');
        if (pop && !pop.contains(e.target) && !e.target.closest?.('.pm21-add-trigger')) {
            closeAddPicker();
        }
    });

    return {
        openCategory, openChannel, setTab, selectRole, selectUser, addRole, addUser, toggleAddPicker, closeAddPicker, setPickerTab, setMemberSearch, removeTargetOverride,
        setPermState, setAllPerms, setSearch, save, saveAndSyncCategory, syncFromCategory, deleteEntity
    };
})();
