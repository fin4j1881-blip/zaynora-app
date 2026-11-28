/* ============================================================
   ZAYNORA v37: Community Stickers (Çıkartmalar), Discord-Style
   Emoji & Sticker Management Tables, Premium Sticker Picker &
   Channel Name Slug Normalization
   ============================================================ */
window.ZaynoraStickersV37 = (() => {
    'use strict';
    const esc = (s) => M3UI.escapeHtml(s);

    const st = {
        myStickers: [],
        addingEmoji: false,
        addingSticker: false,
        pickerCtx: 'comm', // 'comm' | 'dm'
        selectedSrv: 'all',
        search: ''
    };

    function trLower(raw) {
        return String(raw || '')
            .replace(/İ/g, 'i').replace(/I/g, 'ı')
            .replace(/Ş/g, 'ş').replace(/Ğ/g, 'ğ')
            .replace(/Ü/g, 'ü').replace(/Ö/g, 'ö').replace(/Ç/g, 'ç')
            .toLowerCase();
    }

    function normalizeChannelName(raw) {
        return trLower(raw)
            .replace(/\s+/g, '-')
            .replace(/-+/g, '-')
            .replace(/^-+/, '')
            .slice(0, 60);
    }

    function sanitizeEmojiName(raw) {
        return String(raw || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24);
    }

    function sanitizeStickerName(raw) {
        return trLower(raw).replace(/[^a-z0-9_çğıöşü]/g, '').slice(0, 24);
    }

    async function refreshMyStickers() {
        if (!window.App?.state?.me) { st.myStickers = []; return; }
        try {
            const res = await window.App.api('/api/me/stickers');
            st.myStickers = Array.isArray(res) ? res : [];
        } catch (_) {}
    }

    /* ==================== FORMAT STICKER TOKENS IN CHAT/DM ==================== */
    function formatStickersHtml(html) {
        if (!html || !html.includes('[sticker:')) return html;
        return html.replace(/\[sticker:(\/uploads\/[a-zA-Z0-9._-]+):([^\]]{1,48})\]/g, (_, url, name) => {
            const cleanName = String(name || 'çıkartma').replace(/[<>"]/g, '');
            return `<div class="chat-sticker-wrap" title="${cleanName}"><img src="${url}" alt="${cleanName}" loading="lazy"></div>`;
        });
    }

    /* ==================== DISCORD-STYLE EMOJI MANAGEMENT TABLE ==================== */
    function renderUploaderCell(item) {
        const disp = item.creator_display || item.created_by || 'Yetkili';
        const col = item.creator_color || '#7C9BFF';
        const av = item.creator_avatar
            ? `<img src="${esc(item.creator_avatar)}" alt="">`
            : `<span>${esc(disp[0]?.toUpperCase() || '?')}</span>`;
        return `<div class="s37-tbl-uploader"><span class="s37-tbl-av" style="background:${esc(col)};">${av}</span><span>${esc(disp)}</span></div>`;
    }

    function renderEmojisTableTabHtml(detail) {
        const c = detail.community;
        const emojis = detail.emojis || [];
        const lim = c.emoji_limit || 10;
        const left = Math.max(0, lim - emojis.length);
        return `
            <div class="modal-header" style="margin-bottom:12px;">
                <div>
                    <h2>Emojiler</h2>
                    <p>Sunucundaki herkesin kullanabileceği özel emojiler ekle. Kalan yuva: <strong>${left} / ${lim}</strong></p>
                </div>
                <button class="m3-icon-btn" onclick="M3UI.closeModal('communitySettingsModal')"><span class="ms-icon">close</span></button>
            </div>
            <div class="s37-asset-upload-bar">
                <div class="s37-asset-rules">
                    <strong>Yükleme Kuralları</strong>
                    <ul>
                        <li>Türler: JPEG, PNG, GIF · En fazla <strong>1 MB</strong> · Otomatik <strong>128×128 px</strong> boyutlandırılır.</li>
                        <li>Ad: Boşluksuz, yalnızca küçük İngilizce harf, rakam ve alt çizgi (<code>a-z, 0-9, _</code> · 2-24 karakter).</li>
                    </ul>
                </div>
                <div class="s37-asset-form">
                    <input type="text" id="newEmojiNameInput" class="m3-input mono" maxlength="24"
                        placeholder="emoji_adi" oninput="this.value=ZaynoraStickersV37.sanitizeEmojiName(this.value)">
                    <label class="m3-btn m3-btn-filled small" style="cursor:pointer;">
                        <span class="ms-icon">upload</span>
                        <span>${st.addingEmoji ? 'Yükleniyor...' : 'Emoji Yükle'}</span>
                        <input type="file" accept="image/png,image/jpeg,image/gif" hidden onchange="ZaynoraStickersV37.uploadEmoji(this)">
                    </label>
                </div>
            </div>
            <div class="s37-tbl-section-head">EMOJI — ${emojis.length} / ${lim} YUVA KULLANILDI</div>
            <div class="s37-asset-table">
                <div class="s37-tbl-head"><span>GÖRSEL</span><span>AD</span><span>YÜKLEYEN</span><span></span></div>
                ${emojis.length ? emojis.map((em) => `
                    <div class="s37-tbl-row">
                        <div class="s37-tbl-img-cell"><img src="${esc(em.image_url)}" alt=":${esc(em.name)}:" class="s37-tbl-emoji-img"></div>
                        <div class="s37-tbl-name-cell">
                            <span class="s37-colon">:</span>
                            <input type="text" class="s37-inline-name-inp mono" maxlength="24" value="${esc(em.name)}"
                                data-orig="${esc(em.name)}"
                                oninput="this.value=ZaynoraStickersV37.sanitizeEmojiName(this.value)"
                                onblur="ZaynoraStickersV37.renameEmoji(${em.id}, this)"
                                onkeydown="if(event.key==='Enter'){this.blur();}">
                            <span class="s37-colon">:</span>
                        </div>
                        ${renderUploaderCell(em)}
                        <div class="s37-tbl-act">
                            <button type="button" class="m3-icon-btn xs s37-del-btn" title="Emojiyi Sil" onclick="ZaynoraCommExtras.deleteEmoji(${em.id})">
                                <span class="ms-icon">close</span>
                            </button>
                        </div>
                    </div>`).join('') : `<div class="s37-tbl-empty">Henüz özel emoji yüklenmedi.</div>`}
            </div>`;
    }

    async function uploadEmoji(inp) {
        const file = inp?.files?.[0];
        if (inp) inp.value = '';
        const detail = window.ZaynoraCommunityAdmin?.getSettingsDetail?.();
        if (!file || !detail) return;
        const nameInp = document.getElementById('newEmojiNameInput');
        const name = sanitizeEmojiName(nameInp?.value || '');
        if (name.length < 2) {
            M3UI.showToast({ title: 'Geçersiz Emoji Adı', body: 'En az 2 karakter, boşluksuz küçük harf/rakam/_ yazın.', icon: 'info' });
            return;
        }
        if (file.size > 1024 * 1024) {
            M3UI.showToast({ title: 'Dosya Çok Büyük', body: 'Emoji dosyası en fazla 1 MB olabilir.', icon: 'error' });
            return;
        }
        const fd = new FormData();
        fd.append('name', name);
        fd.append('file', file);
        st.addingEmoji = true;
        window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
        try {
            const tok = localStorage.getItem('zaynora_token') || '';
            const res = await fetch(`/api/communities/${encodeURIComponent(detail.community.public_id)}/emojis`, {
                method: 'POST', credentials: 'same-origin',
                headers: tok ? { Authorization: `Bearer ${tok}` } : {}, body: fd
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || 'Emoji yüklenemedi.');
            window.ZaynoraCommunityAdmin.syncUpdatedDetail(data);
            await window.ZaynoraCommExtras?.refreshMyEmojis?.();
            M3UI.showToast({ title: 'Emoji Eklendi!', body: `:${name}: (128×128)`, icon: 'add_reaction' });
        } catch (err) {
            M3UI.showToast({ title: 'Yüklenemedi', body: err.message, icon: 'error' });
        } finally {
            st.addingEmoji = false;
            window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
        }
    }

    async function renameEmoji(eid, inputEl) {
        const orig = inputEl?.getAttribute('data-orig') || '';
        const next = sanitizeEmojiName(inputEl?.value || '');
        if (!next || next.length < 2) {
            if (inputEl) inputEl.value = orig;
            return;
        }
        if (next === orig) return;
        const detail = window.ZaynoraCommunityAdmin?.getSettingsDetail?.();
        if (!detail) return;
        try {
            const updated = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/emojis/${eid}`, {
                method: 'PUT',
                body: JSON.stringify({ name: next })
            });
            inputEl.setAttribute('data-orig', next);
            window.ZaynoraCommunityAdmin.syncUpdatedDetail(updated);
            await window.ZaynoraCommExtras?.refreshMyEmojis?.();
            M3UI.showToast({ title: 'Emoji adı güncellendi', body: `:${next}:`, icon: 'check' });
        } catch (err) {
            if (inputEl) inputEl.value = orig;
            M3UI.showToast({ title: 'Değiştirilemedi', body: err.message, icon: 'error' });
        }
    }

    /* ==================== DISCORD-STYLE STICKERS MANAGEMENT TABLE ==================== */
    function renderStickersTabHtml(detail) {
        const c = detail.community;
        const stickers = detail.stickers || [];
        const lim = c.sticker_limit || 10;
        const left = Math.max(0, lim - stickers.length);
        return `
            <div class="modal-header" style="margin-bottom:12px;">
                <div>
                    <h2>Çıkartmalar</h2>
                    <p>Sunucuna özel çıkartmalar yükle. Kalan yuva: <strong>${left} / ${lim}</strong> · Seviye 1: 25 · Seviye 2: 50 · Seviye 3: 100</p>
                </div>
                <button class="m3-icon-btn" onclick="M3UI.closeModal('communitySettingsModal')"><span class="ms-icon">close</span></button>
            </div>
            <div class="s37-asset-upload-bar">
                <div class="s37-asset-rules">
                    <strong>Çıkartma Kuralları</strong>
                    <ul>
                        <li>Türler: PNG, JPEG, GIF · En fazla <strong>1 MB</strong> · Otomatik <strong>320×320 px</strong> boyutlandırılır.</li>
                        <li>Ad: Boşluksuz, kısa ve öz küçük harf/rakam/_ (2-24 karakter). Çıkartmaları sohbetlerde <strong>ZAYNORA Premium</strong> üyeleri gönderebilir.</li>
                    </ul>
                </div>
                <div class="s37-asset-form">
                    <input type="text" id="newStickerNameInput" class="m3-input mono" maxlength="24"
                        placeholder="cikartma_adi" oninput="this.value=ZaynoraStickersV37.sanitizeStickerName(this.value)">
                    <label class="m3-btn m3-btn-filled small" style="cursor:pointer;">
                        <span class="ms-icon">sticky_note_2</span>
                        <span>${st.addingSticker ? 'Yükleniyor...' : 'Çıkartma Yükle'}</span>
                        <input type="file" accept="image/png,image/jpeg,image/gif" hidden onchange="ZaynoraStickersV37.uploadSticker(this)">
                    </label>
                </div>
            </div>
            <div class="s37-tbl-section-head">ÇIKARTMALAR — ${stickers.length} / ${lim} YUVA KULLANILDI</div>
            <div class="s37-asset-table">
                <div class="s37-tbl-head"><span>GÖRSEL</span><span>AD</span><span>YÜKLEYEN</span><span></span></div>
                ${stickers.length ? stickers.map((sk) => `
                    <div class="s37-tbl-row">
                        <div class="s37-tbl-img-cell"><img src="${esc(sk.image_url)}" alt="${esc(sk.name)}" class="s37-tbl-sticker-img"></div>
                        <div class="s37-tbl-name-cell">
                            <input type="text" class="s37-inline-name-inp mono" maxlength="24" value="${esc(sk.name)}"
                                data-orig="${esc(sk.name)}"
                                oninput="this.value=ZaynoraStickersV37.sanitizeStickerName(this.value)"
                                onblur="ZaynoraStickersV37.renameSticker(${sk.id}, this)"
                                onkeydown="if(event.key==='Enter'){this.blur();}">
                        </div>
                        ${renderUploaderCell(sk)}
                        <div class="s37-tbl-act">
                            <button type="button" class="m3-icon-btn xs s37-del-btn" title="Çıkartmayı Sil" onclick="ZaynoraStickersV37.deleteSticker(${sk.id})">
                                <span class="ms-icon">close</span>
                            </button>
                        </div>
                    </div>`).join('') : `<div class="s37-tbl-empty">Henüz çıkartma eklenmedi. Sunucuna ilk çıkartmayı yükle!</div>`}
            </div>`;
    }

    async function uploadSticker(inp) {
        const file = inp?.files?.[0];
        if (inp) inp.value = '';
        const detail = window.ZaynoraCommunityAdmin?.getSettingsDetail?.();
        if (!file || !detail) return;
        const nameInp = document.getElementById('newStickerNameInput');
        const name = sanitizeStickerName(nameInp?.value || '');
        if (name.length < 2) {
            M3UI.showToast({ title: 'Geçersiz Çıkartma Adı', body: 'En az 2 karakter, boşluksuz kısa bir isim girin.', icon: 'info' });
            return;
        }
        if (file.size > 1024 * 1024) {
            M3UI.showToast({ title: 'Dosya Çok Büyük', body: 'Çıkartma dosyası en fazla 1 MB olabilir.', icon: 'error' });
            return;
        }
        const fd = new FormData();
        fd.append('name', name);
        fd.append('file', file);
        st.addingSticker = true;
        window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
        try {
            const tok = localStorage.getItem('zaynora_token') || '';
            const res = await fetch(`/api/communities/${encodeURIComponent(detail.community.public_id)}/stickers`, {
                method: 'POST', credentials: 'same-origin',
                headers: tok ? { Authorization: `Bearer ${tok}` } : {}, body: fd
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || 'Çıkartma yüklenemedi.');
            window.ZaynoraCommunityAdmin.syncUpdatedDetail(data);
            await refreshMyStickers();
            M3UI.showToast({ title: 'Çıkartma Eklendi!', body: `${name} (320×320)`, icon: 'sticky_note_2' });
        } catch (err) {
            M3UI.showToast({ title: 'Yüklenemedi', body: err.message, icon: 'error' });
        } finally {
            st.addingSticker = false;
            window.ZaynoraCommunityAdmin?.rerenderSettingsModal?.();
        }
    }

    async function renameSticker(sid, inputEl) {
        const orig = inputEl?.getAttribute('data-orig') || '';
        const next = sanitizeStickerName(inputEl?.value || '');
        if (!next || next.length < 2) { if (inputEl) inputEl.value = orig; return; }
        if (next === orig) return;
        const detail = window.ZaynoraCommunityAdmin?.getSettingsDetail?.();
        if (!detail) return;
        try {
            const updated = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/stickers/${sid}`, {
                method: 'PUT',
                body: JSON.stringify({ name: next })
            });
            inputEl.setAttribute('data-orig', next);
            window.ZaynoraCommunityAdmin.syncUpdatedDetail(updated);
            await refreshMyStickers();
            M3UI.showToast({ title: 'Çıkartma adı güncellendi', body: next, icon: 'check' });
        } catch (err) {
            if (inputEl) inputEl.value = orig;
            M3UI.showToast({ title: 'Değiştirilemedi', body: err.message, icon: 'error' });
        }
    }

    async function deleteSticker(sid) {
        const detail = window.ZaynoraCommunityAdmin?.getSettingsDetail?.();
        if (!detail) return;
        try {
            const updated = await window.App.api(`/api/communities/${encodeURIComponent(detail.community.public_id)}/stickers/${sid}`, { method: 'DELETE' });
            window.ZaynoraCommunityAdmin.syncUpdatedDetail(updated);
            await refreshMyStickers();
            window.ZaynoraCommunityAdmin.rerenderSettingsModal();
        } catch (err) {
            M3UI.showToast({ title: 'Silinemedi', body: err.message, icon: 'error' });
        }
    }

    /* ==================== CHAT & DM STICKER PICKER POPOVER ==================== */
    function closeStickerPicker() {
        document.getElementById('zaynoraStickerPickerPop')?.remove();
    }

    async function toggleStickerPicker(anchorBtn, context = 'comm') {
        const existing = document.getElementById('zaynoraStickerPickerPop');
        if (existing && st.pickerCtx === context) { existing.remove(); return; }
        existing?.remove();
        window.ZaynoraCommExtras?.closeEmojiPicker?.();
        st.pickerCtx = context;
        st.selectedSrv = 'all';
        st.search = '';
        if (!st.myStickers.length) await refreshMyStickers();

        const pop = document.createElement('div');
        pop.id = 'zaynoraStickerPickerPop';
        pop.className = 'sticker-picker-popover';
        const rect = anchorBtn.getBoundingClientRect();
        const w = Math.min(410, window.innerWidth - 20);
        pop.style.left = `${Math.max(10, Math.min(rect.right - w, window.innerWidth - w - 10))}px`;
        pop.style.bottom = `${Math.max(12, window.innerHeight - rect.top + 8)}px`;
        renderPickerBody(pop);
        document.body.appendChild(pop);
        setTimeout(() => document.getElementById('skSearchInput')?.focus(), 25);
    }

    function renderPickerBody(pop) {
        if (!pop) pop = document.getElementById('zaynoraStickerPickerPop');
        if (!pop) return;
        const isPrem = Boolean(window.App?.state?.me?.premium?.active);
        const curComm = window.ZaynoraCommunities?.state?.activeDetail?.community;
        const curStickers = (window.ZaynoraCommunities?.state?.activeDetail?.stickers || []).map((s) => ({
            ...s,
            community_id: curComm?.id || s.community_id,
            community_name: curComm?.name || 'Bu Sunucu',
            community_icon_url: curComm?.icon_url || '',
            community_icon_color: curComm?.icon_color || '#5B76E8'
        }));

        const mergedMap = new Map();
        [...curStickers, ...(st.myStickers || [])].forEach((s) => {
            if (!mergedMap.has(s.id)) mergedMap.set(s.id, s);
        });
        const all = Array.from(mergedMap.values());
        const servers = new Map();
        all.forEach((s) => {
            const key = String(s.community_id);
            if (!servers.has(key)) {
                servers.set(key, {
                    id: key,
                    name: s.community_name || 'Sunucu',
                    icon_url: s.community_icon_url || '',
                    icon_color: s.community_icon_color || '#5B76E8',
                    items: []
                });
            }
            servers.get(key).items.push(s);
        });
        const srvList = Array.from(servers.values());
        const q = st.search.trim().toLowerCase();
        const shown = all.filter((s) => {
            if (st.selectedSrv !== 'all' && String(s.community_id) !== st.selectedSrv) return false;
            if (q && !(s.name || '').toLowerCase().includes(q) && !(s.community_name || '').toLowerCase().includes(q)) return false;
            return true;
        });

        pop.innerHTML = `
            <div class="sk-picker-rail">
                <button type="button" class="sk-srv-btn ${st.selectedSrv === 'all' ? 'active' : ''}" title="Tüm Çıkartmalar" onclick="ZaynoraStickersV37.selectPickerSrv('all')">
                    <span class="ms-icon">sticky_note_2</span>
                </button>
                ${srvList.map((sv) => `
                    <button type="button" class="sk-srv-btn ${st.selectedSrv === sv.id ? 'active' : ''}" title="${esc(sv.name)}" style="background:${sv.icon_url ? 'transparent' : esc(sv.icon_color)};" onclick="ZaynoraStickersV37.selectPickerSrv('${esc(sv.id)}')">
                        ${sv.icon_url ? `<img src="${esc(sv.icon_url)}" alt="">` : `<span>${esc((sv.name || 'S')[0].toUpperCase())}</span>`}
                    </button>`).join('')}
            </div>
            <div class="sk-picker-main">
                <div class="sk-picker-head">
                    <div class="sk-search-box">
                        <span class="ms-icon">search</span>
                        <input type="text" id="skSearchInput" placeholder="Çıkartma ara..." value="${esc(st.search)}" oninput="ZaynoraStickersV37.setPickerSearch(this.value)">
                    </div>
                    <button type="button" class="m3-icon-btn xs" onclick="ZaynoraStickersV37.closeStickerPicker()"><span class="ms-icon">close</span></button>
                </div>
                ${!isPrem ? `
                    <div class="sk-prem-banner">
                        <span class="ms-icon">workspace_premium</span>
                        <div style="min-width:0;flex:1;">
                            <strong>ZAYNORA Premium Gerekli</strong>
                            <span>Sunucu çıkartmalarını sohbetlerde ve DM'lerde göndermek için ZAYNORA Premium gerekir.</span>
                        </div>
                        <button type="button" class="m3-btn m3-btn-filled xs" onclick="ZaynoraStickersV37.closeStickerPicker();App.navigate('store')">Yükselt</button>
                    </div>` : ''}
                <div class="sk-picker-grid ${!isPrem ? 'is-locked' : ''}">
                    ${shown.length ? shown.map((sk) => `
                        <button type="button" class="sk-grid-item" title="${esc(sk.name)} (${esc(sk.community_name || '')})"
                            onclick="ZaynoraStickersV37.sendSticker('${esc(sk.image_url)}', '${esc(sk.name)}')">
                            <img src="${esc(sk.image_url)}" alt="${esc(sk.name)}" loading="lazy">
                            <span>${esc(sk.name)}</span>
                        </button>`).join('') : `
                        <div class="sk-empty">
                            <span class="ms-icon">sticky_note_2</span>
                            <p>${all.length ? 'Eşleşen çıkartma bulunamadı.' : 'Üye olduğun sunucularda henüz çıkartma yok.'}</p>
                        </div>`}
                </div>
            </div>`;
    }

    async function sendSticker(imageUrl, name) {
        if (!window.App?.state?.me?.premium?.active) {
            M3UI.showToast({ title: 'ZAYNORA Premium Gerekli', body: 'Çıkartma göndermek için ZAYNORA Premium üyesi olmalısın.', icon: 'workspace_premium' });
            return;
        }
        const token = `[sticker:${imageUrl}:${name}]`;
        closeStickerPicker();
        if (st.pickerCtx === 'dm') {
            await window.ZaynoraRoomsDM?.sendDMSticker?.(token);
        } else {
            await window.ZaynoraCommunities?.sendSticker?.(token);
        }
    }

    if (!window._s37StickerCloseBound) {
        window._s37StickerCloseBound = true;
        document.addEventListener('pointerdown', (e) => {
            const pop = document.getElementById('zaynoraStickerPickerPop');
            if (pop && !pop.contains(e.target) && !e.target.closest?.('[onclick*="toggleStickerPicker"]')) {
                pop.remove();
            }
        });
    }

    return {
        state: st,
        normalizeChannelName,
        sanitizeEmojiName,
        sanitizeStickerName,
        refreshMyStickers,
        formatStickersHtml,
        renderEmojisTableTabHtml,
        uploadEmoji,
        renameEmoji,
        renderStickersTabHtml,
        uploadSticker,
        renameSticker,
        deleteSticker,
        toggleStickerPicker,
        closeStickerPicker,
        selectPickerSrv: (id) => { st.selectedSrv = id; renderPickerBody(); },
        setPickerSearch: (q) => {
            st.search = q || '';
            renderPickerBody();
            const inp = document.getElementById('skSearchInput');
            if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
        },
        sendSticker
    };
})();
