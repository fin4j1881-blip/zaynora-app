/* ============================================================
   ZAYNORA v37: Premium Store (TL + Admin Demo + Shopier Ready)
   & Platform Settings Billing / Subscription Cancellation Tab
   - Bigger, Bolder, Animated Interactive Premium Cards (3D Tilt + Spotlight)
   - Pixel-Perfect Cosmetic Previews (Avatar Ring / Card FX / Nameplates)
   - Zero-Lag Cosmetic Grid (Static thumbnails, animate ONLY on hover!)
   ============================================================ */
window.ZaynoraPremiumStoreV36 = (() => {
    'use strict';
    const esc = (s) => M3UI.escapeHtml(s);

    const state = {
        catalog: null,
        activeTab: 'all', // all | avatar | card | nameplate | boost
        checkoutCtx: null,
        checkoutBusy: false,
        billingData: null
    };

    const fmtTL = (val) => `${Number(val || 0).toFixed(2).replace('.', ',')} TL`;
    const fmtCr = (val) => `${Number(val || 0).toLocaleString('tr-TR')} Kredi`;

    /** Mağazanın sunduğu ödeme yöntemleri (sunucu ayarı). */
    function paymentInfo() {
        const p = state.catalog?.payment;
        if (p) return p;
        return { credits_enabled: false, shopier_enabled: Boolean(state.catalog?.shopier_enabled), credits_per_tl: 10 };
    }

    function creditCost(item, qty = 1) {
        const per = Number(item?.price_credits) || Math.ceil(Number(item?.price_tl || 0) * (paymentInfo().credits_per_tl || 10));
        return per * qty;
    }

    /** Fiyat etiketi: açık olan yöntemlere göre "500 Kredi · 49,99 TL". */
    function priceLabel(item, qty = 1) {
        const p = paymentInfo();
        const parts = [];
        if (p.credits_enabled) parts.push(fmtCr(creditCost(item, qty)));
        if (p.shopier_enabled || !p.credits_enabled) parts.push(fmtTL(Number(item?.price_tl || 0) * qty));
        return parts.join(' · ');
    }

    function myCredits() {
        const me = window.App?.state?.me;
        if (me && typeof me.credits === 'number') return me.credits;
        return Number(state.catalog?.my_credits || 0);
    }

    async function loadCatalog(force = false) {
        if (state.catalog && !force) return state.catalog;
        try {
            state.catalog = await window.App.api('/api/store/catalog');
            if (window.App?.state) {
                window.App.state.isAdminDemo = Boolean(state.catalog?.is_admin_demo);
                if (Array.isArray(state.catalog?.effects) && state.catalog.effects.length) {
                    window.App.state.effects = state.catalog.effects;
                }
            }
        } catch (_) {}
        return state.catalog;
    }

    function setTab(tab) {
        state.activeTab = tab;
        renderStore();
    }

    function ensureStoreContainers() {
        const view = document.getElementById('storeView');
        if (!view) return null;
        let root = document.getElementById('storeV36Root');
        if (!root) {
            view.innerHTML = `<div id="storeV36Root" class="s36-store-wrap"></div>`;
            root = document.getElementById('storeV36Root');
        }
        return root;
    }

    function bindInteractivePlanCards(root) {
        if (window.matchMedia?.('(pointer: coarse)').matches) return;
        root.querySelectorAll('.s36-plan-card').forEach((card) => {
            card.addEventListener('pointermove', (e) => {
                const r = card.getBoundingClientRect();
                const x = e.clientX - r.left;
                const y = e.clientY - r.top;
                const px = (x / Math.max(1, r.width)) - 0.5;
                const py = (y / Math.max(1, r.height)) - 0.5;
                card.style.setProperty('--mx', `${Math.round(x)}px`);
                card.style.setProperty('--my', `${Math.round(y)}px`);
                card.style.setProperty('--rx', `${(-py * 7).toFixed(2)}deg`);
                card.style.setProperty('--ry', `${(px * 8).toFixed(2)}deg`);
            });
            card.addEventListener('pointerleave', () => {
                card.style.setProperty('--rx', '0deg');
                card.style.setProperty('--ry', '0deg');
            });
        });
    }

    async function renderStore(forceRefresh = false) {
        const root = ensureStoreContainers();
        if (!root) return;
        const cat = await loadCatalog(forceRefresh);
        const me = window.App.state.me;
        const prem = me?.premium || cat?.my_premium || null;
        const isDemo = Boolean(cat?.is_admin_demo || window.App?.state?.isAdminDemo);
        const ownedSet = new Set(me?.owned_effects || []);
        const plans = cat?.plans || [
            { id: 'premium_monthly', name: 'Zaynora Premium (Aylık)', subtitle: '30 Gün Tam Erişim', price_tl: 49.99 },
            { id: 'premium_quarterly', name: 'Zaynora Premium (3 Aylık)', subtitle: '90 Gün · %13 Tasarruf', price_tl: 129.99 },
            { id: 'premium_yearly', name: 'Zaynora Premium (12 Aylık)', subtitle: '365 Gün · En Avantajlı Paket', price_tl: 499.99 }
        ];
        const boostItem = cat?.boost_item || {
            id: 'server_boost',
            name: 'Sunucu Takviyesi',
            subtitle: '1 Adet Takviye Slotu',
            description: 'Sunucunun seviyesini yükselt, 3. Seviyede GUILD TAG aç!',
            price_tl: 29.99
        };
        const effects = cat?.effects || window.App.state.effects || [];
        const filtered = state.activeTab === 'all' ? effects : effects.filter((e) => e.category === state.activeTab);

        const claimLeftFor = (c) => {
            if (!prem?.active) return 0;
            if (c === 'avatar') return Number(prem.avatar_claims_left || 0);
            if (c === 'card') return Number(prem.card_claims_left || 0);
            if (c === 'nameplate') return Number(prem.plate_claims_left || 0);
            return 0;
        };

        window.ZaynoraDecorations?.stopAllIn?.(root);

        root.innerHTML = `
            ${isDemo ? `
                <div class="s36-demo-banner">
                    <span class="ms-icon">admin_panel_settings</span>
                    <div>
                        <strong>Admin Demo Ödeme Modu Aktif</strong>
                        <span>Yönetici oturumunuz algılandı — tüm Premium planları, profil süsleri ve sunucu takviyeleri test amaçlı <b>0,00 TL (Ücretsiz)</b> olarak anında aktif edilir.</span>
                    </div>
                </div>` : ''}

            <section class="s36-premium-hero">
                <div class="s36-hero-orb-a"></div>
                <div class="s36-hero-orb-b"></div>
                <div class="s36-hero-stars"></div>
                <div class="s36-hero-top">
                    <div class="s36-hero-copy">
                        <div class="s36-hero-badge"><span class="ms-icon">workspace_premium</span><span>ZAYNORA PREMIUM</span></div>
                        <h1>Profilini ve Sunucularını <span class="s36-grad-text">Sınırların Ötesine</span> Taşı</h1>
                        <p>Avatar süsleri, sinematik kart efektleri, özel isim fontu &amp; gradyanı, hazır banner temaları, 2 Sunucu Takviyesi ve benzersiz <strong>Zaynora Premium</strong> rozeti tek pakette.</p>
                        <div class="s36-perks-chips">
                            <span><span class="ms-icon">auto_awesome</span> 1 Ücretsiz Avatar Süsü</span>
                            <span><span class="ms-icon">style</span> 1 Ücretsiz Kart Efekti</span>
                            <span><span class="ms-icon">badge</span> 1 Ücretsiz İsim Plakası</span>
                            <span><span class="ms-icon">palette</span> Özel Font, Gradyan &amp; Banner</span>
                            <span><span class="ms-icon">bolt</span> 2 Sunucu Takviyesi</span>
                            <span><span class="ms-icon">workspace_premium</span> Premium Rozeti</span>
                        </div>
                    </div>
                    ${prem?.active ? `
                        <div class="s36-active-prem-pill">
                            <span class="ms-icon">verified</span>
                            <div>
                                <strong>${esc(prem.plan_name || 'Zaynora Premium')}</strong>
                                <span>Kalan: <b>${prem.days_remaining} gün</b> (Bitiş: ${esc(prem.expires_at)})</span>
                                <small>Ücretsiz haklar: ${prem.avatar_claims_left} Avatar · ${prem.card_claims_left} Kart · ${prem.plate_claims_left} Plaka</small>
                            </div>
                        </div>` : ''}
                </div>

                <div class="s36-plans-grid">
                    ${plans.map((pl, idx) => {
                        const isPop = pl.id === 'premium_quarterly';
                        const isBest = pl.id === 'premium_yearly';
                        const tag = isBest ? 'EN AVANTAJLI' : (isPop ? 'EN POPÜLER' : 'ESNEK BAŞLANGIÇ');
                        const icon = isBest ? 'diamond' : (isPop ? 'auto_awesome' : 'bolt');
                        const period = pl.id === 'premium_yearly' ? '/ yıl' : (pl.id === 'premium_quarterly' ? '/ 3 ay' : '/ ay');
                        return `
                            <div class="s36-plan-card ${isPop ? 'is-popular' : ''} ${isBest ? 'is-best' : ''}" style="--plan-idx:${idx};">
                                <div class="s36-plan-spotlight"></div>
                                <div class="s36-plan-card-in">
                                    <div class="s36-plan-top-bar">
                                        <span class="s36-plan-tag">${tag}</span>
                                        <span class="s36-plan-emblem"><span class="ms-icon">${icon}</span></span>
                                    </div>
                                    <div class="s36-plan-name">${esc(pl.name)}</div>
                                    <div class="s36-plan-sub">${esc(pl.subtitle || '')}</div>
                                    <div class="s36-plan-price">
                                        <strong>${isDemo ? '0,00 TL' : priceLabel(pl)}</strong>
                                        <span>${period}</span>
                                        ${isDemo ? `<s class="s36-orig-tl">${fmtTL(pl.price_tl)}</s>` : ''}
                                    </div>
                                    <ul class="s36-plan-list">
                                        <li><span class="ms-icon">check_circle</span> 1 Avatar Süsü + 1 Kart Efekti + 1 Plaka Hakkı</li>
                                        <li><span class="ms-icon">check_circle</span> İsim Fontu, Gradyan &amp; Hazır Banner Temaları</li>
                                        <li><span class="ms-icon">check_circle</span> 2 Adet Sunucu Takviyesi (Envantere)</li>
                                        <li><span class="ms-icon">check_circle</span> Özel Zaynora Premium Profil Rozeti</li>
                                        <li><span class="ms-icon">check_circle</span> İstediğin zaman tek tıkla iptal</li>
                                    </ul>
                                    <button type="button" class="m3-btn ${isPop || isBest ? 'm3-btn-filled' : 'm3-btn-tonal'} full s36-plan-cta"
                                        onclick="ZaynoraPremiumStoreV36.openCheckout({item_type:'premium', item_id:'${esc(pl.id)}'})">
                                        <span class="ms-icon">workspace_premium</span>
                                        <span>${prem?.active ? 'Süreyi Uzat' : (isDemo ? 'Admin Demo ile Aktifleştir' : 'Premium Satın Al')}</span>
                                    </button>
                                </div>
                            </div>`;
                    }).join('')}
                </div>
            </section>

            <div class="s36-store-toolbar">
                <div class="s36-tabs">
                    ${[
                        ['all', 'Tümü', 'grid_view'],
                        ['avatar', 'Avatar Süsleri', 'face'],
                        ['card', 'Kart Efektleri', 'auto_awesome'],
                        ['nameplate', 'İsim Plakaları', 'badge'],
                        ['boost', 'Sunucu Takviyesi', 'bolt']
                    ].map(([k, lbl, ic]) => `
                        <button type="button" class="s36-tab-btn ${state.activeTab === k ? 'active' : ''}" onclick="ZaynoraPremiumStoreV36.setTab('${k}')">
                            <span class="ms-icon">${ic}</span><span>${lbl}</span>
                        </button>`).join('')}
                </div>
                <div class="s36-store-links">
                    <button type="button" class="m3-btn m3-btn-outlined small" onclick="ZaynoraBoosts.openBoostInventoryModal()">
                        <span class="ms-icon">bolt</span><span>Takviye Envanterim</span>
                    </button>
                    <a class="m3-btn m3-btn-text small" href="/yasal#odeme-guvenligi" target="_blank" rel="noopener">
                        <span class="ms-icon">verified_user</span><span>Shopier Güvenlik &amp; Yasal</span>
                    </a>
                </div>
            </div>

            ${me && paymentInfo().credits_enabled ? `
                <div class="s45-credit-bar">
                    <div class="s45-credit-bal">
                        <span class="ms-icon">toll</span>
                        <div>
                            <span class="s45-credit-lbl">Kredi bakiyen</span>
                            <strong class="mono">${fmtCr(myCredits())}</strong>
                        </div>
                    </div>
                    <button type="button" class="m3-btn m3-btn-tonal small" onclick="ZaynoraPremiumStoreV36.claimDailyCredits()">
                        <span class="ms-icon">redeem</span><span>+150 Günlük Kredi</span>
                    </button>
                </div>` : ''}

            ${me && state.activeTab !== 'boost' ? '<div id="zsChestMount" class="zs-chest-mount"></div>' : ''}

            ${(state.activeTab === 'all' || state.activeTab === 'boost') ? `
                <div class="s36-boost-banner">
                    <div class="s36-boost-banner-left">
                        <div class="s36-boost-orb"><span class="ms-icon">bolt</span></div>
                        <div>
                            <div class="s36-boost-kicker">SUNUCUNU GÜÇLENDİR · SEVİYE 1 (2) · SEVİYE 2 (7) · SEVİYE 3 (14 → GUILD TAG!)</div>
                            <h3>${esc(boostItem.name)} — ${isDemo ? '0,00 TL (Demo)' : priceLabel(boostItem)}</h3>
                            <p>${esc(boostItem.description || 'Sunucularına özel banner, 100 emoji, 50 MB yükleme, özel davet linki ve 3. Seviyede üyelere özel GUILD TAG kazandır!')}</p>
                        </div>
                    </div>
                    <button type="button" class="m3-btn m3-btn-filled" onclick="ZaynoraPremiumStoreV36.openCheckout({item_type:'boost', item_id:'server_boost', quantity:1})">
                        <span class="ms-icon">bolt</span><span>${isDemo ? 'Ücretsiz Demo Takviye Al' : 'Takviye Satın Al'}</span>
                    </button>
                </div>` : ''}

            ${state.activeTab !== 'boost' ? `
                <div class="s36-cosmetics-grid" id="s36CosmeticsGrid">
                    ${filtered.map((ef) => {
                        const owned = ownedSet.has(ef.id);
                        const isAvatar = ef.category === 'avatar';
                        const isPlate = ef.category === 'nameplate';
                        const active = me && (isAvatar ? me.active_avatar_decor === ef.id : (isPlate ? me.active_nameplate === ef.id : me.active_effect === ef.id));
                        const claims = !owned ? claimLeftFor(ef.category) : 0;
                        const c1 = ef.preview_colors?.[0] || '#7C9BFF';
                        const c2 = ef.preview_colors?.[1] || '#A855F7';

                        let previewHtml = '';
                        if (isAvatar) {
                            const sampleAv = {
                                username: me?.username || 'zaynora',
                                display_name: me?.display_name || 'ZAYNORA',
                                avatar_url: me?.avatar_url || '',
                                avatar_color: me?.avatar_color || c1,
                                active_avatar_decor: ef.id
                            };
                            previewHtml = `
                                <div class="store-av-stage" style="background:radial-gradient(circle at 50% 48%, ${c1}2b, rgba(11,14,22,0.95) 74%);">
                                    ${window.App.renderAvatar(sampleAv, 74)}
                                </div>`;
                        } else if (isPlate) {
                            const sampleNp = {
                                username: me?.username || 'zaynora',
                                display_name: me?.display_name || 'ZAYNORA Üyesi',
                                avatar_url: me?.avatar_url || '',
                                avatar_color: me?.avatar_color || c1,
                                name_font: me?.name_font || 'default',
                                name_gradient: me?.name_gradient || 'none',
                                active_avatar_decor: 'none',
                                active_nameplate: ef.id
                            };
                            previewHtml = `
                                <div class="store-plate-stage" style="background:radial-gradient(circle at 50% 50%, ${c1}20, rgba(10,12,20,0.94));">
                                    <div class="np-store-preview ${window.ZaynoraUX?.getNameplateClass?.(sampleNp) || ''}">
                                        ${window.ZaynoraUX?.renderNameplateLayer?.(sampleNp) || ''}
                                        ${window.App.renderAvatar(sampleNp, 38)}
                                        <div class="s36-np-copy">
                                            <strong>${window.App.renderStyledName(sampleNp)}</strong>
                                            <span>@${esc(sampleNp.username)} · Çevrimiçi</span>
                                        </div>
                                    </div>
                                </div>`;
                        } else {
                            previewHtml = `
                                <div class="store-card-stage" style="background:linear-gradient(160deg, ${c1}22, rgba(10,12,20,0.96) 68%, ${c2}1c);">
                                    <div class="store-mini-profile">
                                        <div class="smp-banner" style="background:linear-gradient(135deg, ${c1}88, ${c2}66);"></div>
                                        <div class="smp-body">
                                            <div class="smp-av" style="background:${esc(me?.avatar_color && me.avatar_color !== 'transparent' ? me.avatar_color : c1)};overflow:hidden;display:grid;place-items:center;color:#fff;font-weight:800;font-size:14px;">
                                                ${me?.avatar_url ? `<img src="${esc(me.avatar_url)}" style="width:100%;height:100%;object-fit:cover;" alt="">` : esc((me?.display_name || 'S')[0].toUpperCase())}
                                            </div>
                                            <div class="smp-line" style="width:62%;"></div>
                                            <div class="smp-line" style="width:42%;opacity:.65;"></div>
                                        </div>
                                    </div>
                                    <canvas class="store-decor-canvas" data-s36-eff="${esc(ef.id)}" data-s36-cat="card"></canvas>
                                </div>`;
                        }

                        let ctaHtml = '';
                        if (active) {
                            ctaHtml = `<button type="button" class="m3-btn m3-btn-outlined small" style="flex:1;" onclick="App.equipEffect('none','${esc(ef.category)}')">Kullanılıyor (Çıkar)</button>`;
                        } else if (owned) {
                            ctaHtml = `<button type="button" class="m3-btn m3-btn-tonal small" style="flex:1;" onclick="App.equipEffect('${esc(ef.id)}','${esc(ef.category)}')">Profilde Kullan</button>`;
                        } else if (claims > 0) {
                            ctaHtml = `
                                <button type="button" class="m3-btn m3-btn-filled small s36-claim-btn" style="flex:1;" onclick="ZaynoraPremiumStoreV36.claimWithPremium('${esc(ef.id)}','${esc(ef.name)}')">
                                    <span class="ms-icon">redeem</span><span>Ücretsiz Hakkım (${claims})</span>
                                </button>`;
                        } else {
                            ctaHtml = `
                                <button type="button" class="m3-btn m3-btn-filled small" style="flex:1;" onclick="ZaynoraPremiumStoreV36.openCheckout({item_type:'cosmetic', item_id:'${esc(ef.id)}'})">
                                    <span>${isDemo ? 'Demo ile Al (0 TL)' : `Satın Al · ${paymentInfo().credits_enabled ? fmtCr(creditCost(ef)) : fmtTL(ef.price_tl)}`}</span>
                                </button>`;
                        }
                        const prevBtnHtml = !isPlate
                            ? `<button type="button" class="m3-btn m3-btn-outlined small s36-prev-btn" title="Profilinde Önizle" onclick="App.previewEffectOnProfile('${esc(ef.id)}')"><span class="ms-icon">visibility</span></button>`
                            : '';

                        return `
                            <article class="s36-item-card ${active ? 'is-equipped' : ''}" data-s36-card="${esc(ef.id)}">
                                <div class="s36-item-preview ${!isAvatar && !isPlate ? 'is-card-prev' : ''}">
                                    ${previewHtml}
                                    <span class="s36-cat-chip">${esc(ef.subtitle || (isAvatar ? 'Avatar Süsü' : (isPlate ? 'İsim Plakası' : 'Kart Efekti')))}</span>
                                    ${owned ? `<span class="s36-own-chip">Sahipsin</span>` : `<span class="s36-price-chip">${isDemo ? '0,00 TL' : priceLabel(ef)}</span>`}
                                </div>
                                <div class="s36-item-body">
                                    <h4>${esc(ef.name)}</h4>
                                    <p>${esc(ef.description || '')}</p>
                                    <div class="s36-item-actions">${ctaHtml}${prevBtnHtml}</div>
                                </div>
                            </article>`;
                    }).join('')}
                </div>` : ''}
        `;

        bindInteractivePlanCards(root);
        window.ZaynoraSocial?.hydrateChest?.();

        // Zero-Lag Store Preview: draw crisp static frames once, animate ONLY the single hovered card!
        const grid = document.getElementById('s36CosmeticsGrid');
        if (grid && window.ZaynoraDecorations) {
            requestAnimationFrame(() => {
                grid.querySelectorAll('canvas[data-s36-eff], canvas[data-avatar-decor]').forEach((cv) => {
                    const id = cv.getAttribute('data-s36-eff') || cv.getAttribute('data-avatar-decor');
                    if (id && id !== 'none') window.ZaynoraDecorations.drawStatic(cv, id);
                });
            });
            grid.querySelectorAll('.s36-item-card').forEach((card) => {
                const cv = card.querySelector('canvas[data-s36-eff], canvas[data-avatar-decor]');
                if (!cv) return;
                const effId = cv.getAttribute('data-s36-eff') || cv.getAttribute('data-avatar-decor');
                const isAv = cv.hasAttribute('data-avatar-decor');
                card.addEventListener('pointerenter', () => {
                    window.ZaynoraDecorations.start(cv, effId, { loop: true, resume: isAv });
                });
                card.addEventListener('pointerleave', () => {
                    if (isAv) window.ZaynoraDecorations.pause(cv);
                    else window.ZaynoraDecorations.drawStatic(cv, effId);
                });
            });
        }
    }

    async function claimWithPremium(itemId, itemName) {
        if (!window.App.state.me) { M3UI.openModal('authModal'); return; }
        try {
            const res = await window.App.api('/api/store/checkout', {
                method: 'POST',
                body: JSON.stringify({ item_type: 'cosmetic', item_id: itemId, use_premium_claim: true, accept_terms: true })
            });
            if (res.user) {
                window.App.state.me = res.user;
                window.App.renderAuthChrome();
            }
            M3UI.showToast({ title: 'Premium Hakkı Kullanıldı!', body: `${itemName} profiline ücretsiz eklendi ve takıldı.`, icon: 'redeem' });
            renderStore(true);
        } catch (err) {
            M3UI.showToast({ title: 'Hata', body: err.message, icon: 'error' });
        }
    }

    function ensureCheckoutModal() {
        let m = document.getElementById('zaynoraCheckoutModal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'zaynoraCheckoutModal';
            m.className = 'm3-modal-backdrop';
            m.onclick = (e) => { if (e.target === m) M3UI.closeModal('zaynoraCheckoutModal'); };
            m.innerHTML = `<div class="m3-modal-dialog s36-checkout-dialog" id="zaynoraCheckoutDialog"></div>`;
            document.body.appendChild(m);
        }
        return document.getElementById('zaynoraCheckoutDialog');
    }

    async function openCheckout(opts) {
        if (!window.App.state.me) { M3UI.openModal('authModal'); return; }
        const cat = await loadCatalog();
        const allItems = [...(cat?.plans || []), ...(cat?.effects || []), ...(cat?.boost_item ? [cat.boost_item] : [])];
        const item = allItems.find((x) => x.id === opts.item_id) || { id: opts.item_id, name: opts.item_id, price_tl: 29.99, category: opts.item_type };
        state.checkoutCtx = {
            item_type: opts.item_type || item.category,
            item_id: item.id,
            item,
            quantity: Math.max(1, Math.min(14, Number(opts.quantity || 1))),
            community_public_id: opts.community_public_id || '',
            method: paymentInfo().credits_enabled ? 'credits' : 'shopier'
        };
        renderCheckoutModal();
        M3UI.openModal('zaynoraCheckoutModal');
    }

    function setCheckoutMethod(method) {
        if (!state.checkoutCtx) return;
        state.checkoutCtx.method = method === 'shopier' ? 'shopier' : 'credits';
        renderCheckoutModal();
    }

    async function claimDailyCredits() {
        try {
            const res = await window.App.api('/api/credits/daily', { method: 'POST' });
            if (res.user) window.App.state.me = { ...window.App.state.me, credits: res.user.credits };
            M3UI.showToast({ title: `+${res.added || 150} Kredi`, body: 'Günlük kredin hesabına eklendi.', icon: 'toll' });
            renderStore(true);
        } catch (err) {
            M3UI.showToast({ title: 'Günlük kredi', body: err.message, icon: 'schedule' });
        }
    }

    function setCheckoutQty(delta) {
        if (!state.checkoutCtx) return;
        state.checkoutCtx.quantity = Math.max(1, Math.min(14, state.checkoutCtx.quantity + delta));
        renderCheckoutModal();
    }

    function renderCheckoutModal() {
        const dlg = ensureCheckoutModal();
        const ctx = state.checkoutCtx;
        if (!dlg || !ctx) return;
        const isDemo = Boolean(state.catalog?.is_admin_demo || window.App?.state?.isAdminDemo);
        const qty = ctx.item_type === 'boost' ? ctx.quantity : 1;
        const total = Number(ctx.item.price_tl || 0) * qty;
        const pay = paymentInfo();
        if (ctx.method === 'credits' && !pay.credits_enabled) ctx.method = 'shopier';
        if (ctx.method === 'shopier' && !pay.shopier_enabled && pay.credits_enabled) ctx.method = 'credits';
        const useCredits = !isDemo && ctx.method === 'credits';
        const cost = creditCost(ctx.item, qty);
        const balance = myCredits();
        const shortBy = Math.max(0, cost - balance);
        const noMethod = !isDemo && !pay.credits_enabled && !pay.shopier_enabled;
        const title = isDemo ? 'Admin Demo Onayı' : (useCredits ? 'Kredi ile Öde' : 'Güvenli Ödeme — Shopier');
        const methodPicker = !isDemo && pay.credits_enabled && pay.shopier_enabled ? `
            <div class="s45-pay-methods" role="radiogroup" aria-label="Ödeme yöntemi">
                <button type="button" role="radio" aria-checked="${useCredits}" class="s45-pay-opt ${useCredits ? 'is-selected' : ''}" onclick="ZaynoraPremiumStoreV36.setCheckoutMethod('credits')">
                    <span class="ms-icon">toll</span><span><strong>Kredi</strong><small>${fmtCr(cost)}</small></span>
                </button>
                <button type="button" role="radio" aria-checked="${!useCredits}" class="s45-pay-opt ${!useCredits ? 'is-selected' : ''}" onclick="ZaynoraPremiumStoreV36.setCheckoutMethod('shopier')">
                    <span class="ms-icon">credit_card</span><span><strong>Shopier</strong><small>${fmtTL(total)}</small></span>
                </button>
            </div>` : '';

        dlg.innerHTML = `
            <div class="modal-header">
                <div>
                    <h2>${title}</h2>
                    <p>${esc(ctx.item.name)}</p>
                </div>
                <button type="button" class="m3-icon-btn" onclick="M3UI.closeModal('zaynoraCheckoutModal')"><span class="ms-icon">close</span></button>
            </div>
            <div class="s36-co-summary">
                <div class="s36-co-row"><span>Ürün</span><strong>${esc(ctx.item.name)}</strong></div>
                ${ctx.item_type === 'boost' ? `
                    <div class="s36-co-row">
                        <span>Adet</span>
                        <div class="s36-qty-ctrl">
                            <button type="button" class="m3-icon-btn xs" onclick="ZaynoraPremiumStoreV36.setCheckoutQty(-1)"><span class="ms-icon">remove</span></button>
                            <strong class="mono">${ctx.quantity}</strong>
                            <button type="button" class="m3-icon-btn xs" onclick="ZaynoraPremiumStoreV36.setCheckoutQty(1)"><span class="ms-icon">add</span></button>
                        </div>
                    </div>` : ''}
                ${ctx.community_public_id ? `<div class="s36-co-row"><span>Hedef Sunucu</span><strong class="mono">${esc(ctx.community_public_id)}</strong></div>` : ''}
                <div class="s36-co-row is-total">
                    <span>Ödenecek Tutar</span>
                    <strong>${isDemo ? '0,00 TL (Admin Demo)' : (useCredits ? fmtCr(cost) : fmtTL(total))}</strong>
                </div>
                ${useCredits ? `
                    <div class="s36-co-row"><span>Bakiyen</span><strong class="mono">${fmtCr(balance)}</strong></div>
                    <div class="s36-co-row"><span>İşlem sonrası</span><strong class="mono ${shortBy ? 's45-neg' : ''}">${shortBy ? `${fmtCr(shortBy)} eksik` : fmtCr(balance - cost)}</strong></div>` : ''}
            </div>

            ${methodPicker}

            ${noMethod ? `
                <div class="s36-co-trust">
                    <span class="ms-icon">block</span>
                    <div><strong>Ödeme kapalı:</strong> Bu sunucuda şu an hiçbir ödeme yöntemi açık değil.</div>
                </div>` : useCredits ? `
                <div class="s36-co-trust is-demo">
                    <span class="ms-icon">toll</span>
                    <div><strong>Kredi ile ödeme:</strong> Onayladığında ${fmtCr(cost)} bakiyenden düşülür ve ürün hesabına anında tanımlanır.</div>
                </div>` : isDemo ? `
                <div class="s36-co-trust is-demo">
                    <span class="ms-icon">admin_panel_settings</span>
                    <div><strong>Admin Demo Aktif:</strong> Kart gerekmez — onayladığınız anda ürün hesabınıza ücretsiz tanımlanır.</div>
                </div>` : `
                <div class="s36-co-trust">
                    <span class="ms-icon">verified_user</span>
                    <div><strong>Shopier 3D Secure &amp; PCI-DSS:</strong> Ödeme doğrudan Shopier ekranında tamamlanır. Kart bilgileriniz ZAYNORA sunucularında <b>kesinlikle kaydedilmez</b> ve geçici işlem verileri derhal silinir.</div>
                </div>
                <label class="s36-terms-chk">
                    <input type="checkbox" id="s36AcceptTermsChk">
                    <span><a href="/yasal#mesafeli-satis" target="_blank" rel="noopener">Mesafeli Satış Sözleşmesi</a>, <a href="/yasal#kvkk" target="_blank" rel="noopener">KVKK Gizlilik Politikası</a> ve dijital içerik anında ifa koşullarını okudum, onaylıyorum.</span>
                </label>`}

            <div class="form-error" id="s36CheckoutErr"></div>
            <div class="modal-footer">
                <button type="button" class="m3-btn m3-btn-text" onclick="M3UI.closeModal('zaynoraCheckoutModal')">Vazgeç</button>
                <button type="button" class="m3-btn m3-btn-filled" ${state.checkoutBusy || noMethod || (useCredits && shortBy > 0) ? 'disabled' : ''} onclick="ZaynoraPremiumStoreV36.submitCheckout()">
                    <span class="ms-icon">${isDemo ? 'bolt' : (useCredits ? 'toll' : 'lock')}</span>
                    <span>${state.checkoutBusy ? 'İşleniyor...' : (isDemo ? 'Anında Aktifleştir (0 TL)' : (useCredits ? (shortBy > 0 ? 'Yetersiz Kredi' : `Kredi ile Öde (${fmtCr(cost)})`) : `Shopier ile Öde (${fmtTL(total)})`))}</span>
                </button>
            </div>`;
    }

    async function submitCheckout() {
        const ctx = state.checkoutCtx;
        if (!ctx || state.checkoutBusy) return;
        const isDemo = Boolean(state.catalog?.is_admin_demo || window.App?.state?.isAdminDemo);
        const errEl = document.getElementById('s36CheckoutErr');
        if (errEl) errEl.textContent = '';
        const useCredits = !isDemo && ctx.method === 'credits';
        const accepted = isDemo || useCredits || Boolean(document.getElementById('s36AcceptTermsChk')?.checked);
        if (!accepted) {
            if (errEl) errEl.textContent = 'Lütfen Mesafeli Satış ve KVKK onay kutusunu işaretleyin.';
            return;
        }
        state.checkoutBusy = true;
        renderCheckoutModal();
        try {
            const res = await window.App.api('/api/store/checkout', {
                method: 'POST',
                body: JSON.stringify({
                    item_type: ctx.item_type,
                    item_id: ctx.item_id,
                    quantity: ctx.quantity,
                    community_public_id: ctx.community_public_id,
                    accept_terms: true,
                    payment_method: isDemo ? '' : ctx.method
                })
            });
            state.checkoutBusy = false;
            if (res.status === 'redirect' && res.checkout_url) {
                M3UI.closeModal('zaynoraCheckoutModal');
                window.open(res.checkout_url, '_blank', 'noopener');
                M3UI.showToast({ title: 'Shopier Ödeme Sayfası Açıldı', body: `Sipariş No: ${res.order_code}`, icon: 'lock' });
                return;
            }
            if (res.status === 'shopier_pending') {
                M3UI.closeModal('zaynoraCheckoutModal');
                M3UI.showToast({ title: 'Shopier Siparişi Kaydedildi', body: res.message || `Sipariş No: ${res.order_code}`, icon: 'receipt_long' });
                return;
            }
            if (res.user) {
                window.App.state.me = res.user;
                window.App.renderAuthChrome();
                window.App.refreshUsers?.();
            }
            M3UI.closeModal('zaynoraCheckoutModal');
            M3UI.showToast({
                title: 'Satın Alma Tamamlandı!',
                body: res.provider === 'credits'
                    ? `${ctx.item.name} hesabına tanımlandı · ${fmtCr(res.credits_spent)} harcandı.`
                    : `${ctx.item.name} hesabına tanımlandı.`,
                icon: 'check_circle'
            });
            await renderStore(true);
            if (ctx.item_type === 'premium' && document.getElementById('editProfileModal')?.classList.contains('is-open')) {
                window.App.openEditProfileModal();
            }
            if (ctx.item_type === 'boost') {
                window.ZaynoraBoosts?.loadBoosts?.();
                if (ctx.community_public_id) window.ZaynoraCommunities?.openCommunity?.(ctx.community_public_id, { silent: true });
            }
        } catch (err) {
            state.checkoutBusy = false;
            renderCheckoutModal();
            const e2 = document.getElementById('s36CheckoutErr');
            if (e2) e2.textContent = err.message;
        }
    }

    /* ==================== PLATFORM SETTINGS: BILLING & SUBSCRIPTION TAB ==================== */
    async function renderBillingTab(container) {
        if (!container) return;
        container.innerHTML = `<div class="muted-hint" style="padding:20px;">Faturalandırma bilgileri yükleniyor...</div>`;
        try {
            state.billingData = await window.App.api('/api/billing/status');
        } catch (err) {
            container.innerHTML = `<div class="form-error">${esc(err.message)}</div>`;
            return;
        }
        const prem = state.billingData?.premium || null;
        const orders = state.billingData?.orders || [];
        const isCancelled = prem?.status === 'cancelled';

        container.innerHTML = `
            <div class="s36-bill-card">
                <div class="s36-bill-head">
                    <div class="s36-bill-icon"><span class="ms-icon">workspace_premium</span></div>
                    <div style="flex:1;min-width:0;">
                        <div class="s36-bill-title-row">
                            <strong>${prem?.active ? esc(prem.plan_name) : 'ZAYNORA Premium'}</strong>
                            <span class="s36-bill-badge ${prem?.active ? (isCancelled ? 'is-warn' : 'is-ok') : ''}">
                                ${prem?.active ? (isCancelled ? 'İptal Edildi (Süre Sonuna Kadar Aktif)' : 'Aktif Abonelik') : 'Aktif Abonelik Yok'}
                            </span>
                        </div>
                        ${prem?.active ? `
                            <p class="s36-bill-meta">
                                Kalan Süre: <strong>${prem.days_remaining} gün</strong> · Başlangıç: ${esc(prem.started_at)} · Bitiş: <strong>${esc(prem.expires_at)}</strong>
                            </p>
                            <div class="s36-bill-claims">
                                <span>Avatar Hakkı: <b>${prem.avatar_claims_left}</b></span>
                                <span>Kart Efekti Hakkı: <b>${prem.card_claims_left}</b></span>
                                <span>İsim Plakası Hakkı: <b>${prem.plate_claims_left}</b></span>
                            </div>` : `
                            <p class="s36-bill-meta">49,99 TL/ay’dan başlayan fiyatlarla ücretsiz profil süsleri, 2 Sunucu Takviyesi ve Zaynora Premium rozetine sahip ol.</p>`}
                    </div>
                </div>
                <div class="s36-bill-actions">
                    <button type="button" class="m3-btn m3-btn-filled small" onclick="M3UI.closeModal('platformSettingsModal');App.navigate('store');">
                        <span class="ms-icon">storefront</span><span>${prem?.active ? 'Planı Uzat / Mağaza' : 'ZAYNORA Premium Al'}</span>
                    </button>
                    ${prem?.active && !isCancelled ? `
                        <button type="button" class="m3-btn m3-btn-outlined small" style="color:var(--md-dnd);border-color:rgba(239,68,68,0.35);" onclick="ZaynoraPremiumStoreV36.cancelSubscription()">
                            <span class="ms-icon">cancel</span><span>Aboneliği İptal Et</span>
                        </button>` : ''}
                    <a class="m3-btn m3-btn-text small" href="/yasal#odeme-guvenligi" target="_blank" rel="noopener">
                        <span class="ms-icon">verified_user</span><span>Ödeme Güvenliği &amp; Yasal</span>
                    </a>
                </div>
            </div>

            <div class="s36-bill-sec-title">SİPARİŞ VE FATURA GEÇMİŞİ (${orders.length})</div>
            ${orders.length ? `
                <div class="s36-orders-list">
                    ${orders.map((o) => `
                        <div class="s36-order-row">
                            <div style="min-width:0;">
                                <div class="s36-order-name">${esc(o.item_name)}</div>
                                <div class="s36-order-sub"><span class="mono">${esc(o.order_code)}</span> · ${esc(o.created_at)} · ${esc(o.provider === 'admin_demo' ? 'Admin Demo' : (o.provider === 'premium_perk' ? 'Premium Hakkı' : 'Shopier'))}</div>
                            </div>
                            <div style="text-align:right;flex-shrink:0;">
                                <div class="s36-order-amt">${fmtTL(o.amount_tl)}</div>
                                <span class="s36-order-st is-${esc(o.status)}">${o.status === 'paid' ? 'Tamamlandı' : 'Beklemede'}</span>
                            </div>
                        </div>`).join('')}
                </div>` : `<div class="muted-hint" style="padding:12px 0;">Henüz bir sipariş kaydınız bulunmuyor.</div>`}
        `;
    }

    async function cancelSubscription() {
        const go = () => {
            window.App.api('/api/billing/cancel', { method: 'POST' }).then((res) => {
                if (window.App.state.me) window.App.state.me.premium = res.premium;
                M3UI.showToast({ title: 'Abonelik İptal Edildi', body: 'Kalan süreniz boyunca Premium haklarınız devam eder.', icon: 'info' });
                const host = document.getElementById('settingsBillingMount');
                if (host) renderBillingTab(host);
            }).catch((err) => M3UI.showToast({ title: 'İptal Edilemedi', body: err.message, icon: 'error' }));
        };
        if (window.ZaynoraEmbedsV23?.confirmQuickDelete) {
            window.ZaynoraEmbedsV23.confirmQuickDelete({
                title: 'ZAYNORA Premium Aboneliğini İptal Et',
                body: 'Aboneliğinizi iptal etmek istediğinize emin misiniz? Kalan gün sayınız dolana kadar avantajlarınız aktif kalacaktır.',
                confirmLabel: 'Evet, İptal Et',
                onConfirm: go
            });
        } else {
            go();
        }
    }

    return {
        loadCatalog,
        renderStore,
        setTab,
        openCheckout,
        setCheckoutQty,
        submitCheckout,
        claimWithPremium,
        renderBillingTab,
        cancelSubscription,
        fmtTL,
        setCheckoutMethod,
        claimDailyCredits
    };
})();
