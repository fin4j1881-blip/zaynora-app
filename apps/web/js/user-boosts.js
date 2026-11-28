/* ZAYNORA — Kullanıcı Ayarları: Takviye Envanteri, Geri Çekme, Aktarma & Cooldown */
window.ZaynoraUserBoosts = (() => {
    'use strict';

    const esc = (s) => M3UI.escapeHtml(s);
    const state = {
        loaded: false,
        loading: false,
        data: null,
        selectedTarget: {}, // boostId -> community public_id
        busyId: 0,
        buying: false,
        tickTimer: 0
    };

    function getMountRoot() {
        return document.getElementById('settingsBoostsMount') || document.getElementById('settingsRoot');
    }

    function ensureTick() {
        if (state.tickTimer) return;
        state.tickTimer = setInterval(() => {
            const root = getMountRoot();
            const isTabOpen = root && root.querySelector('[data-boost-inv]');
            const boosts = state.data?.boosts || [];
            let anyTick = false;
            boosts.forEach((b) => {
                if ((b.cooldown_remaining_sec || 0) > 0) {
                    b.cooldown_remaining_sec = Math.max(0, b.cooldown_remaining_sec - 1);
                    anyTick = true;
                }
            });
            if (isTabOpen && anyTick) render();
        }, 1000);
    }

    async function loadData(force = false) {
        if (!window.App?.state?.me) return null;
        if (state.loading && !force) return state.data;
        state.loading = true;
        try {
            state.data = await window.App.api('/api/boosts');
            state.loaded = true;
            ensureTick();
        } catch (err) {
            state.data = null;
        } finally {
            state.loading = false;
        }
        return state.data;
    }

    function renderTab(root) {
        if (!root) return;
        if (!window.App?.state?.me) {
            root.innerHTML = `<div class="settings-card"><p>Takviyelerinizi yönetmek için giriş yapın.</p><button class="m3-btn m3-btn-filled" onclick="App.openAuthModal('login')">Giriş Yap</button></div>`;
            return;
        }
        loadData(true).then(() => render());
        render();
    }

    function renderPanel(targetId) {
        const root = document.getElementById(targetId) || getMountRoot();
        renderTab(root);
    }

    function render() {
        const root = getMountRoot();
        if (!root || !window.App?.state?.me) return;
        const d = state.data;
        if (!d) {
            root.innerHTML = `<div class="settings-card" data-boost-inv="1"><p>Takviye envanteri yükleniyor...</p></div>`;
            return;
        }
        const boosts = d.boosts || [];
        const comms = d.communities || [];
        const activeCnt = boosts.filter((b) => b.community_id > 0).length;
        const idleCnt = boosts.length - activeCnt;
        const unitTL = Number(d.price_tl || 29.99);
        const isDemo = Boolean(d.is_admin_demo || window.App?.state?.isAdminDemo);
        const priceTxt = isDemo ? 'Admin Demo · 0 TL' : `${unitTL.toFixed(2).replace('.', ',')} TL`;

        root.innerHTML = `
            <div class="settings-card" data-boost-inv="1">
                <div class="boost-inv-summary">
                    <div>
                        <h2 style="margin:0 0 4px;display:flex;align-items:center;gap:8px;">
                            <span class="ms-icon" style="color:#c084fc;">bolt</span>
                            <span>Sunucu Takviye Envanterin</span>
                        </h2>
                        <span style="font-size:12.5px;color:var(--md-on-surface-variant);">
                            Toplam <strong>${boosts.length}</strong> takviye (${activeCnt} aktif · ${idleCnt} boşta) · ZAYNORA Premium ile +2 takviye hediye!
                        </span>
                    </div>
                    <button type="button" class="m3-btn m3-btn-filled small" onclick="ZaynoraUserBoosts.buyIdleBoost()">
                        <span class="ms-icon">bolt</span>
                        <span>Takviye Satın Al (${priceTxt})</span>
                    </button>
                </div>

                <p style="font-size:12.5px;color:var(--md-on-surface-variant);margin:0 0 12px;">
                    Satın aldığın veya sunuculara bastığın her takviyeyi buradan geri çekebilir ya da üye olduğun başka bir topluluğa aktarabilirsin. Spam koruması için her taşıma/çekme işleminden sonra <strong>${d.cooldown_sec || 60} sn</strong> bekleme süresi uygulanır.
                </p>

                <div class="boost-inv-list">
                    ${boosts.length ? boosts.map((b, idx) => {
                        const isActive = b.community_id > 0;
                        const cd = b.cooldown_remaining_sec || 0;
                        const busy = state.busyId === b.id;
                        const targetChoices = comms.filter((c) => c.public_id !== b.community_public_id);
                        if (targetChoices.length && !targetChoices.some((c) => c.public_id === state.selectedTarget[b.id])) {
                            state.selectedTarget[b.id] = targetChoices[0].public_id;
                        }
                        return `
                            <div class="boost-inv-card">
                                <div style="display:flex;align-items:center;gap:11px;min-width:0;flex:1;">
                                    <div class="comm-emblem sm ${isActive && b.community_icon_url ? 'has-img' : ''}" style="background:${esc(isActive ? (b.community_icon_color || '#7C9BFF') : 'rgba(168,85,247,0.22)')};color:${isActive ? '#fff' : '#c084fc'};">
                                        ${isActive ? (b.community_icon_url ? `<img src="${esc(b.community_icon_url)}" alt="">` : esc((b.community_name || '?')[0].toUpperCase())) : `<span class="ms-icon" style="font-size:17px;">bolt</span>`}
                                    </div>
                                    <div style="min-width:0;">
                                        <div style="font-weight:700;font-size:14px;">
                                            Takviye #${idx + 1} · ${isActive ? esc(b.community_name) : '<span style="color:#22c55e;">Boşta (Kullanıma Hazır)</span>'}
                                        </div>
                                        <div style="font-size:11.5px;color:var(--md-on-surface-variant);">
                                            Alım: ${esc(b.purchased_at)}${b.last_moved_at ? ` · Son işlem: ${esc(b.last_moved_at)}` : ''}
                                        </div>
                                    </div>
                                </div>
                                <div class="boost-inv-transfer">
                                    ${isActive ? `
                                        <button type="button" class="m3-btn m3-btn-tonal small" ${busy || cd > 0 ? 'disabled' : ''} onclick="ZaynoraUserBoosts.revoke(${b.id})">
                                            <span class="ms-icon">undo</span><span>Geri Çek</span>
                                        </button>` : ''}
                                    ${targetChoices.length ? `
                                        <div id="boostTargetMount-${b.id}"></div>
                                        <button type="button" class="m3-btn m3-btn-filled small" ${busy || cd > 0 ? 'disabled' : ''} onclick="ZaynoraUserBoosts.assign(${b.id})">
                                            <span class="ms-icon">swap_horiz</span><span>${isActive ? 'Aktar' : 'Uygula'}</span>
                                        </button>` : `<span style="font-size:12px;color:var(--md-on-surface-variant);">Aktarılacak başka sunucu yok</span>`}
                                </div>
                            </div>`;
                    }).join('') : `
                        <div class="empty-state" style="padding:28px 16px;">
                            <span class="ms-icon" style="color:#c084fc;">bolt</span>
                            <h3>Henüz takviyen yok</h3>
                            <p>Yukarıdaki butondan veya herhangi bir topluluktan takviye satın alarak sunuculara özel özellikler kazandırabilirsin.</p>
                        </div>`}
                </div>
            </div>`;

        boosts.forEach((b) => {
            const mount = document.getElementById(`boostTargetMount-${b.id}`);
            const targetChoices = comms.filter((c) => c.public_id !== b.community_public_id);
            if (!mount || !targetChoices.length) return;
            new M3UI.M3Select(mount, {
                value: state.selectedTarget[b.id] || targetChoices[0].public_id,
                options: targetChoices.map((c) => ({
                    value: c.public_id,
                    label: c.name,
                    subtitle: `Sv.${c.boost_level || 0} (${c.boost_count || 0})`,
                    icon: 'hub'
                })),
                onChange: (val) => { state.selectedTarget[b.id] = val; }
            });
        });
    }

    function buyIdleBoost() {
        if (window.ZaynoraPremiumStoreV36?.openCheckout) {
            window.ZaynoraPremiumStoreV36.openCheckout({ item_type: 'boost', item_id: 'server_boost', quantity: 1 });
        }
    }

    async function revoke(boostId) {
        if (state.busyId) return;
        state.busyId = boostId;
        render();
        try {
            await window.App.api(`/api/boosts/${boostId}/revoke`, { method: 'POST', body: '{}' });
            await Promise.all([loadData(true), window.ZaynoraCommunities?.refreshCommunities?.()]);
            M3UI.showToast({ title: 'Takviye geri çekildi', body: 'Takviyen boşa çıktı ve başka sunucuya aktarılabilir.', icon: 'undo' });
        } catch (err) {
            await loadData(true);
            M3UI.showToast({ title: 'İşlem engellendi', body: err.message, icon: 'hourglass_top' });
        } finally {
            state.busyId = 0;
            render();
        }
    }

    async function assign(boostId) {
        const targetPub = state.selectedTarget[boostId];
        if (!targetPub || state.busyId) return;
        state.busyId = boostId;
        render();
        try {
            await window.App.api(`/api/boosts/${boostId}/assign`, {
                method: 'POST',
                body: JSON.stringify({ community_public_id: targetPub })
            });
            await Promise.all([loadData(true), window.ZaynoraCommunities?.refreshCommunities?.()]);
            M3UI.showToast({ title: 'Takviye uygulandı!', icon: 'bolt' });
        } catch (err) {
            await loadData(true);
            M3UI.showToast({ title: 'Aktarılamadı', body: err.message, icon: 'hourglass_top' });
        } finally {
            state.busyId = 0;
            render();
        }
    }

    window.ZaynoraBoosts = {
        loadBoosts: () => loadData(true),
        openBoostInventoryModal: () => window.ZaynoraSettingsModal?.open?.('boosts')
    };

    return { state, loadData, renderTab, renderPanel, render, buyIdleBoost, revoke, assign };
})();
