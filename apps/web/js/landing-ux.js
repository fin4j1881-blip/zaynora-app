// ZAYNORA v15: Guest Landing Showcase, Name Styling (Fonts & Gradients), Nameplates & DevTools Security Warning
(function () {
    const NAME_FONTS = [
        { id: 'default', label: 'Varsayılan (Plus Jakarta)', css: "'Plus Jakarta Sans', system-ui, sans-serif" },
        { id: 'bricolage', label: 'Bricolage Modern', css: "'Bricolage Grotesque', sans-serif" },
        { id: 'mono', label: 'JetBrains Teknik', css: "'JetBrains Mono', monospace" },
        { id: 'serif', label: 'Playfair Zarif', css: "'Playfair Display', Georgia, serif" },
        { id: 'orbitron', label: 'Orbitron Fütüristik', css: "'Orbitron', sans-serif" },
        { id: 'script', label: 'Pacifico El Yazısı', css: "'Pacifico', cursive" },
    ];

    const NAME_GRADIENTS = [
        { id: 'none', label: 'Standart', bg: '' },
        { id: 'aurora', label: 'Kuzey Işığı', bg: 'linear-gradient(90deg, #34D399, #60A5FA, #A78BFA)' },
        { id: 'sunset', label: 'Gün Batımı', bg: 'linear-gradient(90deg, #FB923C, #F43F5E, #C084FC)' },
        { id: 'cyber', label: 'Siber Neon', bg: 'linear-gradient(90deg, #22D3EE, #818CF8, #F472B6)' },
        { id: 'crimson', label: 'Al Kırmızı', bg: 'linear-gradient(90deg, #FF4D5A, #FFFFFF, #EF4444)' },
        { id: 'gold', label: 'Kraliyet Altın', bg: 'linear-gradient(90deg, #FDE047, #F59E0B, #FEF08A)' },
        { id: 'ocean', label: 'Okyanus', bg: 'linear-gradient(90deg, #38BDF8, #3B82F6, #2DD4BF)' },
        { id: 'sakura', label: 'Kiraz Çiçeği', bg: 'linear-gradient(90deg, #F9A8D4, #F472B6, #FDA4AF)' },
    ];

    const NAMEPLATES = {
        tr_flag_plate: {
            cls: 'np-tr-flag',
            label: 'Ay Yıldız Plakası',
            svg: `<svg class="np-tr-emblem" viewBox="0 0 120 60" aria-hidden="true"><circle cx="48" cy="30" r="15" fill="#fff"/><circle cx="52" cy="30" r="12" fill="#c80815"/><polygon points="69,30 78,27 72,35 72,25 78,33" fill="#fff"/></svg>`
        },
        midnight_aurora: { cls: 'np-aurora', label: 'Gece Kutup Plakası', svg: '' },
        crimson_sakura: { cls: 'np-sakura', label: 'Kiraz İpeği Plakası', svg: '' },
        cyber_gold: { cls: 'np-gold', label: 'Kraliyet Altın Plakası', svg: '' },
    };

    function esc(s) {
        return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function resolveGradientCss(gradVal) {
        if (!gradVal || gradVal === 'none') return '';
        const m = /^custom:(#[0-9a-fA-F]{6}):(#[0-9a-fA-F]{6})$/.exec(gradVal);
        if (m) return `linear-gradient(90deg, ${m[1]}, ${m[2]})`;
        const preset = NAME_GRADIENTS.find((g) => g.id === gradVal);
        return (preset && preset.bg) || '';
    }

    function renderStyledName(user, fallbackName = '', extraColor = '') {
        const name = esc((user && (user.display_name || user.username)) || fallbackName || '');
        if (!user) return name;
        const fontObj = NAME_FONTS.find((f) => f.id === (user.name_font || 'default')) || NAME_FONTS[0];
        const gradBg = resolveGradientCss(user.name_gradient || 'none');
        const hasFont = user.name_font && user.name_font !== 'default';
        const hasGrad = Boolean(gradBg);
        if (!hasFont && !hasGrad && !extraColor) return name;
        const styles = [];
        if (hasFont) styles.push(`font-family:${fontObj.css}`);
        if (hasGrad) {
            styles.push(`background:${gradBg};-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent`);
        } else if (extraColor) {
            styles.push(`color:${esc(extraColor)}`);
        }
        return `<span class="zaynora-styled-name ${hasGrad ? 'has-grad' : ''}" style="${styles.join(';')}">${name}</span>`;
    }

    function getNameplateClass(user) {
        const id = user && user.active_nameplate;
        if (!id || id === 'none') return '';
        if (NAMEPLATES[id]) return `has-nameplate ${NAMEPLATES[id].cls}`;
        return window.ZaynoraCosmeticCatalog?.getNameplate?.(id) ? 'has-nameplate np-catalog-webp' : '';
    }

    function renderNameplateLayer(user) {
        const id = user && user.active_nameplate;
        if (!id || id === 'none') return '';
        const np = NAMEPLATES[id];
        if (np) return `<div class="zaynora-np-bg ${np.cls}" aria-hidden="true">${np.svg || ''}</div>`;
        const catNp = window.ZaynoraCosmeticCatalog?.getNameplate?.(id);
        if (!catNp) return '';
        const img = `<img class="np-anim-media" src="${esc(catNp.webpUrl)}" alt="" decoding="async" loading="lazy">`;
        const media = catNp.posterUrl
            ? `<picture><source media="(prefers-reduced-motion: reduce)" srcset="${esc(catNp.posterUrl)}">${img}</picture>`
            : img;
        return `<div class="zaynora-np-bg np-catalog-webp" aria-hidden="true">${media}</div>`;
    }

    function updateGuestLockUI() {
        const isGuest = !(window.App && window.App.state && window.App.state.me);
        document.body.classList.toggle('is-guest-mode', isGuest);
        const lockViews = new Set(['discover', 'youtube', 'playlists', 'communities', 'rooms', 'dm', 'friends', 'store', 'bots', 'settings']);
        document.querySelectorAll('.m3-nav-item[data-view]').forEach((el) => {
            const v = el.dataset.view;
            if (lockViews.has(v)) {
                el.classList.toggle('is-guest-locked', isGuest);
            }
        });
    }

    function renderLanding() {
        const root = document.getElementById('view-landing');
        if (!root) return;
        const stats = window.App?.state || {};
        const userCnt = (stats.users || []).length;
        const roomCnt = (stats.rooms || []).length;
        root.innerHTML = `
            <div class="landing-shell">
                <div class="landing-hero" style="background-image:linear-gradient(180deg, rgba(11,13,22,.68), rgba(11,13,22,.92)), url('/img/zaynora-banner.png');background-size:cover;background-position:center;">
                    <div class="landing-badge"><img src="/img/zaynora-logo.png" alt="ZAYNORA" style="width:22px;height:22px;border-radius:6px;object-fit:cover;"> ZAYNORA · Canlı Sosyal Müzik & Topluluk Platformu</div>
                    <h1 class="landing-title">Birlikte dinle, konuş ve <span class="landing-grad">topluluğunu kur.</span></h1>
                    <p class="landing-sub">Eşzamanlı YouTube dinleme odaları, düşük gecikmeli sesli kanallar, ekran paylaşımı, canlı bot ekosistemi ve tamamen özelleştirilebilir profiller tek platformda.</p>
                    <div class="landing-cta-row">
                        <button class="m3-btn m3-btn-filled landing-cta-main" onclick="App.openAuthModal('register')">
                            <span class="ms-icon">rocket_launch</span><span>Ücretsiz Hesap Oluştur</span>
                        </button>
                        <button class="m3-btn m3-btn-tonal landing-cta-sec" onclick="App.openAuthModal('login')">
                            <span class="ms-icon">login</span><span>Giriş Yap</span>
                        </button>
                    </div>
                    <div class="landing-metrics">
                        <div class="lm-pill"><span class="ms-icon">groups</span><strong>${userCnt || 'Aktif'}</strong> üye</div>
                        <div class="lm-pill"><span class="ms-icon">podcasts</span><strong>${roomCnt || 'Canlı'}</strong> müzik odası</div>
                        <div class="lm-pill"><span class="ms-icon">bolt</span>WebRTC Ses + 1080p Ekran Paylaşımı</div>
                    </div>
                </div>
                <div class="landing-grid">
                    <article class="landing-card">
                        <div class="lc-icon" style="--lc:#7C9BFF;"><span class="ms-icon">hub</span></div>
                        <h3>Topluluklar & Roller</h3>
                        <p>Kategoriler, rol izinleri, özel emojiler, takviye seviyeleri ve yüksek kaliteli sesli kanallarla kendi sunucunu oluştur.</p>
                    </article>
                    <article class="landing-card">
                        <div class="lc-icon" style="--lc:#34D399;"><span class="ms-icon">headphones</span></div>
                        <h3>Canlı Dinleme Senkronu</h3>
                        <p>Arkadaşının dinlediği parçaya aynı saniyeden bağlan veya ortak YouTube tiyatro odalarında sırayla müzik çal.</p>
                    </article>
                    <article class="landing-card">
                        <div class="lc-icon" style="--lc:#F472B6;"><span class="ms-icon">auto_awesome</span></div>
                        <h3>Avatar Süsü, Plaka & Efekt</h3>
                        <p>Özel isim fontları, renk gradyanları, Ay Yıldız isim plakası ve sinematik profil kartı efektleriyle tarzını yansıt.</p>
                    </article>
                    <article class="landing-card">
                        <div class="lc-icon" style="--lc:#F59E0B;"><span class="ms-icon">smart_toy</span></div>
                        <h3>Bot & OAuth2 API</h3>
                        <p>WebSocket Gateway, sesli kanal müzik botları ve OAuth2 yetkilendirme ile ZAYNORA için kendi botunu geliştir.</p>
                    </article>
                </div>
                <div class="landing-legal-links">
                    <a href="/policy" target="_blank" rel="noopener">Gizlilik Politikası</a>
                    <span>·</span>
                    <a href="/terms" target="_blank" rel="noopener">Kullanım Koşulları</a>
                    <span>·</span>
                    <a href="/api/docs" target="_blank" rel="noopener">Geliştirici API</a>
                </div>
            </div>`;
    }

    function printConsoleWarning() {
        try {
            console.clear();
            console.log(
                '%cDUR!',
                'color:#EF4444;font-size:64px;font-weight:900;text-shadow:0 3px 0 #7F1D1D;font-family:system-ui,sans-serif;'
            );
            console.log(
                '%cBiri sana buraya bir kod yapıştırmanı söylediyse %c11/10 ihtimalle dolandırılıyorsun.',
                'color:#E2E8F0;font-size:17px;font-weight:600;font-family:system-ui,sans-serif;',
                'color:#F87171;font-size:17px;font-weight:800;font-family:system-ui,sans-serif;'
            );
            console.log(
                '%cBuraya yabancı kod yapıştırmak saldırganların ZAYNORA hesabına ve oturum tokenına erişmesine yol açabilir. Ne yaptığını tam olarak bilmiyorsan bu pencereyi hemen kapat!',
                'color:#94A3B8;font-size:14px;line-height:1.5;font-family:system-ui,sans-serif;'
            );
        } catch (_) {}
    }

    printConsoleWarning();
    window.addEventListener('keydown', (e) => {
        if (e.key === 'F12' || (e.ctrlKey && e.shiftKey && ['I', 'J', 'C'].includes(e.key.toUpperCase()))) {
            setTimeout(printConsoleWarning, 350);
        }
    });

    window.ZaynoraUX = {
        NAME_FONTS,
        NAME_GRADIENTS,
        NAMEPLATES,
        renderStyledName,
        getNameplateClass,
        renderNameplateLayer,
        updateGuestLockUI,
        renderLanding,
        printConsoleWarning,
    };
})();
