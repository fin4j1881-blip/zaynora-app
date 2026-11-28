/* ============================================================
   ZAYNORA v44 Sosyal Özellikler
   - Profil Müzik Vitrini (en çok dinlenenler + haftalık istatistik)
   - Günlük Efekt Sandığı (24 saatlik rastgele efekt denemesi)
   - Dinleme Partisi Linki (/parti/<kullanıcı>)
   ============================================================ */
(function () {
    'use strict';

    const esc = (s) => window.M3UI.escapeHtml(s);
    const PARTY_PENDING_KEY = 'zaynora_pending_party';
    const STATS_TTL_MS = 60 * 1000;

    const sState = {
        statsCache: new Map(),
        chest: null,
        chestTimer: null,
        opening: false
    };

    /* ---------------- Müzik Vitrini ---------------- */

    function musicShowcasePlaceholder(username) {
        const cached = sState.statsCache.get(username);
        const inner = cached ? renderShowcaseInner(cached.data) : '<div class="zs-showcase-loading">Müzik vitrini yükleniyor…</div>';
        return `<section class="zs-showcase" data-showcase-user="${esc(username)}">${inner}</section>`;
    }

    function fmtCount(n) { return Number(n || 0).toLocaleString('tr-TR'); }

    function renderShowcaseInner(data) {
        if (!data || data.hidden) {
            return `<div class="zs-showcase-head"><span class="ms-icon">lock</span><strong>Müzik Vitrini</strong></div>
                <div class="zs-showcase-empty">Bu kullanıcı dinleme aktivitesini gizli tutuyor.</div>`;
        }
        const week = data.week || {};
        const top = Array.isArray(data.top_tracks) ? data.top_tracks : [];
        const chips = `
            <div class="zs-stat-chips">
                <div class="zs-stat"><strong>${fmtCount(week.plays)}</strong><span>bu hafta dinleme</span></div>
                <div class="zs-stat"><strong>${fmtCount(week.unique_tracks)}</strong><span>farklı parça</span></div>
                <div class="zs-stat"><strong>${fmtCount(week.active_days)}/7</strong><span>aktif gün</span></div>
            </div>
            ${week.top_artist ? `<div class="zs-top-artist"><span class="ms-icon">star</span>Haftanın sanatçısı: <strong>${esc(week.top_artist)}</strong> <span class="zs-muted">· ${fmtCount(week.top_artist_plays)} dinleme</span></div>` : ''}`;
        const list = top.length
            ? `<ol class="zs-top-list">${top.map((t, i) => `
                <li class="zs-top-row" onclick="ZaynoraSocial.playTrack(${i}, this)" data-media-id="${esc(t.media_id)}" title="Çal">
                    <span class="zs-rank">${i + 1}</span>
                    <img src="${esc(t.thumb)}" alt="" loading="lazy" decoding="async" onerror="this.onerror=null;this.removeAttribute('src');this.classList.add('is-broken')">
                    <div class="zs-top-meta">
                        <div class="zs-top-title">${esc(t.title)}</div>
                        <div class="zs-top-sub">${esc(t.author)} · ${fmtCount(t.plays)} kez</div>
                    </div>
                    <span class="ms-icon zs-play-ic">play_arrow</span>
                </li>`).join('')}</ol>`
            : `<div class="zs-showcase-empty">Henüz dinleme geçmişi yok. Parça çaldıkça vitrin dolacak.</div>`;
        return `
            <div class="zs-showcase-head"><span class="ms-icon">equalizer</span><strong>Müzik Vitrini</strong><span class="zs-muted">son 30 gün</span></div>
            ${chips}
            ${list}`;
    }

    async function hydrateMusicShowcase(username) {
        const host = document.querySelector(`.zs-showcase[data-showcase-user="${CSS.escape(username)}"]`);
        if (!host) return;
        const cached = sState.statsCache.get(username);
        if (cached && Date.now() - cached.at < STATS_TTL_MS) {
            host.innerHTML = renderShowcaseInner(cached.data);
            return;
        }
        try {
            const data = await window.App.api(`/api/users/${encodeURIComponent(username)}/music-stats`);
            sState.statsCache.set(username, { at: Date.now(), data });
            const el = document.querySelector(`.zs-showcase[data-showcase-user="${CSS.escape(username)}"]`);
            if (el) el.innerHTML = renderShowcaseInner(data);
        } catch (_) {
            host.innerHTML = '<div class="zs-showcase-empty">Müzik vitrini şu an yüklenemedi.</div>';
        }
    }

    function playTrack(idx, rowEl) {
        const host = rowEl?.closest('.zs-showcase');
        const username = host?.getAttribute('data-showcase-user');
        const t = sState.statsCache.get(username)?.data?.top_tracks?.[idx];
        if (!t || !window.ZaynoraPlayer?.play) return;
        window.ZaynoraPlayer.play({ video_id: t.media_id, title: t.title, author: t.author, thumb: t.thumb, duration: '' });
    }

    /* ---------------- Günlük Efekt Sandığı ---------------- */

    const CATEGORY_LABEL = { avatar: 'Avatar Süsü', card: 'Kart Efekti', nameplate: 'İsim Plakası' };

    function fmtDuration(sec) {
        sec = Math.max(0, Math.floor(sec || 0));
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        if (h > 0) return `${h} sa ${m} dk`;
        if (m > 0) return `${m} dk`;
        return `${sec} sn`;
    }

    async function refreshChest() {
        if (!window.App?.state?.me) { sState.chest = null; return null; }
        try {
            const data = await window.App.api('/api/chest');
            sState.chest = { ...data, fetchedAt: Date.now() };
        } catch (_) {
            sState.chest = null;
        }
        return sState.chest;
    }

    function chestSecondsLeft(field) {
        const c = sState.chest;
        if (!c) return 0;
        const base = field === 'trial' ? (c.trial?.remaining_sec || 0) : (c.next_open_in_sec || 0);
        return Math.max(0, base - Math.floor((Date.now() - c.fetchedAt) / 1000));
    }

    function trialEffectId() {
        return chestSecondsLeft('trial') > 0 ? (sState.chest?.trial?.effect_id || '') : '';
    }

    function renderChestCard() {
        const c = sState.chest;
        if (!window.App?.state?.me || !c) return '';
        const trialLeft = chestSecondsLeft('trial');
        const trial = trialLeft > 0 ? c.trial : null;
        const nextLeft = chestSecondsLeft('next');
        const canOpen = Boolean(c.available) || (nextLeft === 0 && !c.available && c.next_open_in_sec > 0);
        const trialHtml = trial ? `
            <div class="zs-chest-trial">
                <span class="ms-icon">hourglass_top</span>
                <div>
                    <strong>${esc(trial.effect?.name || trial.effect_id)}</strong>
                    <span>${esc(CATEGORY_LABEL[trial.category] || '')} · <b data-chest-countdown="trial">${fmtDuration(trialLeft)}</b> kaldı</span>
                </div>
                ${!(window.App.state.me.owned_effects || []).includes(trial.effect_id) ? `<button type="button" class="m3-btn m3-btn-tonal small" onclick="ZaynoraPremiumStoreV36.openCheckout({item_type:'cosmetic', item_id:'${esc(trial.effect_id)}'})">Kalıcı Al</button>` : ''}
            </div>` : '';
        return `
            <div class="zs-chest-card${canOpen ? ' is-ready' : ''}">
                <div class="zs-chest-icon" aria-hidden="true"><span class="ms-icon">${canOpen ? 'redeem' : 'inventory_2'}</span></div>
                <div class="zs-chest-copy">
                    <div class="zs-chest-kicker">GÜNLÜK EFEKT SANDIĞI</div>
                    <h3>${canOpen ? 'Bugünkü sandığın hazır!' : 'Sandığını bugün açtın'}</h3>
                    <p>${canOpen
                        ? 'Aç ve rastgele bir avatar süsü, kart efekti veya isim plakasını 24 saat boyunca ücretsiz kullan.'
                        : `Yeni sandık <b data-chest-countdown="next">${fmtDuration(nextLeft)}</b> sonra.`}</p>
                    ${trialHtml}
                </div>
                ${canOpen ? `<button type="button" class="m3-btn m3-btn-filled zs-chest-open-btn" onclick="ZaynoraSocial.openChest()" ${sState.opening ? 'disabled' : ''}>
                    <span class="ms-icon">lock_open</span><span>${sState.opening ? 'Açılıyor…' : 'Sandığı Aç'}</span>
                </button>` : ''}
            </div>`;
    }

    async function hydrateChest() {
        const mount = document.getElementById('zsChestMount');
        if (!mount) return;
        if (!sState.chest || Date.now() - sState.chest.fetchedAt > STATS_TTL_MS) await refreshChest();
        const el = document.getElementById('zsChestMount');
        if (el) el.innerHTML = renderChestCard();
        startChestTicker();
    }

    function startChestTicker() {
        if (sState.chestTimer) return;
        sState.chestTimer = setInterval(() => {
            const els = document.querySelectorAll('[data-chest-countdown]');
            if (!els.length) { clearInterval(sState.chestTimer); sState.chestTimer = null; return; }
            let expired = false;
            els.forEach((el) => {
                const left = chestSecondsLeft(el.getAttribute('data-chest-countdown'));
                if (left <= 0) expired = true;
                el.textContent = fmtDuration(left);
            });
            if (expired) {
                sState.chest = null;
                hydrateChest();
                window.App?.refreshUsers?.();
            }
        }, 1000);
    }

    async function openChest() {
        if (sState.opening) return;
        sState.opening = true;
        const mount = document.getElementById('zsChestMount');
        if (mount) mount.innerHTML = renderChestCard();
        try {
            const res = await window.App.api('/api/chest/open', { method: 'POST' });
            if (res.user) window.App.state.me = res.user;
            sState.chest = { available: false, logged_in: true, next_open_in_sec: res.next_open_in_sec, trial: res.trial, fetchedAt: Date.now() };
            showChestReveal(res.effect);
            window.App?.refreshUsers?.();
            window.App?.renderUserControls?.();
        } catch (err) {
            M3UI.showToast({ title: 'Sandık açılamadı', body: err.message, icon: 'error' });
            sState.chest = null;
        } finally {
            sState.opening = false;
            hydrateChest();
        }
    }

    function showChestReveal(effect) {
        if (!effect) return;
        const me = window.App.state.me || {};
        const c1 = effect.preview_colors?.[0] || '#7C9BFF';
        const c2 = effect.preview_colors?.[1] || '#A855F7';
        const sample = effect.category === 'avatar'
            ? window.App.renderAvatar({ ...me, active_avatar_decor: effect.id }, 96)
            : effect.category === 'nameplate'
                ? `<div class="np-store-preview ${window.ZaynoraUX?.getNameplateClass?.({ active_nameplate: effect.id }) || ''}">${window.ZaynoraUX?.renderNameplateLayer?.({ active_nameplate: effect.id }) || ''}${window.App.renderAvatar(me, 38)}<div class="s36-np-copy"><strong>${esc(me.display_name || me.username || '')}</strong><span>@${esc(me.username || '')}</span></div></div>`
                : `<span class="ms-icon zs-reveal-card-ic">auto_awesome</span>`;
        const overlay = document.createElement('div');
        overlay.className = 'zs-reveal-backdrop';
        overlay.innerHTML = `
            <div class="zs-reveal" role="dialog" aria-modal="true" aria-labelledby="zsRevealTitle" style="--zs-c1:${esc(c1)};--zs-c2:${esc(c2)};">
                <div class="zs-reveal-rays" aria-hidden="true"></div>
                <div class="zs-reveal-kicker">SANDIKTAN ÇIKTI · 24 SAAT</div>
                <div class="zs-reveal-stage">${sample}</div>
                <h2 id="zsRevealTitle">${esc(effect.name)}</h2>
                <p>${esc(CATEGORY_LABEL[effect.category] || '')} profiline takıldı. Süre dolunca eski seçimin geri gelir.</p>
                <div class="zs-reveal-actions">
                    ${effect.category === 'card' ? `<button type="button" class="m3-btn m3-btn-tonal" data-act="preview">Profilimde Gör</button>` : ''}
                    <button type="button" class="m3-btn m3-btn-filled" data-act="close">Harika!</button>
                </div>
            </div>`;
        const close = () => { overlay.classList.add('is-closing'); setTimeout(() => overlay.remove(), 220); };
        overlay.addEventListener('click', (e) => {
            const act = e.target.closest('[data-act]')?.getAttribute('data-act');
            if (e.target === overlay || act === 'close') close();
            if (act === 'preview') { close(); window.App.openProfileModal(me.username); }
        });
        overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
        document.body.appendChild(overlay);
        window.App.activateAvatarDecorations?.(overlay);
        requestAnimationFrame(() => overlay.classList.add('is-open'));
        overlay.querySelector('[data-act="close"]')?.focus();
    }

    /* ---------------- Dinleme Partisi Linki ---------------- */

    function partyUrl(username) {
        return `${window.location.origin}/parti/${encodeURIComponent(username)}`;
    }

    async function copyPartyLink() {
        const me = window.App?.state?.me;
        if (!me) { window.App?.openAuthModal?.('login'); return; }
        const url = partyUrl(me.username);
        let copied = false;
        try { await navigator.clipboard.writeText(url); copied = true; } catch (_) {}
        if (!copied && navigator.share) {
            try { await navigator.share({ title: 'Zaynora dinleme partisi', url }); return; } catch (_) {}
        }
        M3UI.showToast({
            title: copied ? 'Parti linki kopyalandı' : 'Parti linkin',
            body: copied ? 'Linki açan herkes çaldığın parçaya aynı saniyeden katılır.' : url,
            icon: 'celebration'
        });
    }

    function renderPartyLinkBlock() {
        if (!window.App?.state?.me) return '';
        return `
            <div class="ls-pop-section zs-party-block">
                <div class="ls-pop-title">DİNLEME PARTİSİ</div>
                <button type="button" class="m3-btn m3-btn-tonal small full" onclick="ZaynoraSocial.copyPartyLink()">
                    <span class="ms-icon">link</span><span>Parti Linkini Kopyala</span>
                </button>
            </div>`;
    }

    /**
     * /parti/<kullanıcı> rotasını işler. Giriş yapılmamışsa linki saklar ve giriş ekranını açar.
     * @returns {Promise<boolean>} rota işlendiyse true
     */
    async function handlePartyRoute(pathname) {
        const m = /^\/parti\/([^/]+)\/?$/.exec(pathname || '');
        if (!m) return false;
        const host = decodeURIComponent(m[1]).toLowerCase();
        const A = window.App;
        if (!A.state.me) {
            try { sessionStorage.setItem(PARTY_PENDING_KEY, host); } catch (_) {}
            A.navigate('landing', { replaceUrl: true, skipUrl: true });
            M3UI.showToast({ title: 'Dinleme partisine davet edildin', body: `@${host} ile birlikte dinlemek için giriş yap veya ücretsiz katıl.`, icon: 'celebration' });
            A.openAuthModal('register');
            return true;
        }
        A.navigate('discover', { replaceUrl: true });
        await joinParty(host);
        return true;
    }

    async function joinParty(host) {
        const A = window.App;
        if (!host || !A.state.me) return;
        if (host === A.state.me.username) {
            M3UI.showToast({ title: 'Bu senin parti linkin', body: 'Arkadaşlarına gönder, çaldığın parçaya bağlansınlar.', icon: 'celebration' });
            return;
        }
        let hostUser = (A.state.users || []).find((u) => u.username === host);
        if (!hostUser) {
            try { hostUser = await A.api(`/api/users/${encodeURIComponent(host)}`); } catch (_) { hostUser = null; }
        }
        if (!hostUser || !hostUser.username) {
            M3UI.showToast({ title: 'Parti bulunamadı', body: `@${host} adlı kullanıcı yok.`, icon: 'error' });
            return;
        }
        await window.ZaynoraListenSync?.connectToHost?.(hostUser.username);
        if (!hostUser.media_id) {
            M3UI.showToast({ title: `${hostUser.display_name || host} partisine katıldın`, body: 'Şu an bir şey çalmıyor; çalmaya başladığında seninle eşzamanlı başlayacak.', icon: 'celebration' });
        }
    }

    async function consumePendingParty() {
        let host = '';
        try { host = sessionStorage.getItem(PARTY_PENDING_KEY) || ''; sessionStorage.removeItem(PARTY_PENDING_KEY); } catch (_) {}
        if (host && window.App?.state?.me) await joinParty(host);
    }

    window.ZaynoraSocial = {
        state: sState,
        musicShowcasePlaceholder,
        hydrateMusicShowcase,
        playTrack,
        refreshChest,
        hydrateChest,
        openChest,
        trialEffectId,
        copyPartyLink,
        partyUrl,
        renderPartyLinkBlock,
        handlePartyRoute,
        consumePendingParty
    };
})();
