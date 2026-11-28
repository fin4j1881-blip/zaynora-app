/* ============================================================
   ZAYNORA Kozmetik Katalog ve Tip Tanımları
   - Sprite sheet (atlas PNG) veya ayrı PNG kare dizisi tabanlı
     WebGL profil efektleri (ör. Karanlık Samuray)
   - ZAYNORA Katalog 8 Özgün Paket (24 ürün: Avatar + Kart/Çerçeve + Plaka)
   ============================================================ */

window.ZaynoraCosmeticCatalog = (() => {
    'use strict';

    /** @type {Record<string, any>} */
    const BUNDLES = {
        dark_samurai: {
            id: 'dark_samurai',
            name: 'Karanlık Samuray',
            subtitle: 'Kızıl Katana & Sakura Paketi',
            description: 'Kırmızı katana parlamaları, süzülen sakura yaprakları, koyu kırmızı duman ve altın kıvılcımlar.',
            palette: ['#DC2626', '#7F1D1D', '#F9A8D4', '#F59E0B', '#0B090C'],
            effectId: 'dark_samurai',
            avatarDecorId: 'dark_samurai_avatar',
            nameplateId: 'dark_samurai_plate'
        },
        shadow_dragon: {
            id: 'shadow_dragon',
            name: 'Gölge Ejderi',
            subtitle: 'Mor Ejderha & Yıldız Sisi Paketi',
            description: 'Kartı saran mor gölge ejderhası, mor alev patlaması ve yıldızlı gece sisi.',
            palette: ['#7C3AED', '#C084FC', '#1E1B4B', '#E9D5FF', '#0B0914'],
            effectId: 'shadow_dragon',
            avatarDecorId: 'shadow_dragon_avatar',
            nameplateId: 'shadow_dragon_plate'
        },
        celestial_angel: {
            id: 'celestial_angel',
            name: 'Kutsal Melek',
            subtitle: 'Altın Hale & Beyaz Kanat Paketi',
            description: 'Parlayan altın hale, beyaz-altın melek kanatları ve süzülen kutsal tüyler.',
            palette: ['#FDE047', '#FEF9C3', '#F59E0B', '#FFFFFF', '#14120C'],
            effectId: 'celestial_angel',
            avatarDecorId: 'celestial_angel_avatar',
            nameplateId: 'celestial_angel_plate'
        }
    };

    /** Gerçek PNG/WebP görselli avatar dekorasyonları */
    const AVATAR_DECORS = {
        dark_samurai_avatar: {
            id: 'dark_samurai_avatar',
            bundleId: 'dark_samurai',
            name: 'Karanlık Samuray Miğferi',
            subtitle: 'Samuray Avatar Çerçevesi',
            description: 'Kabuto miğferi, çapraz katanalar, sakura çiçekleri ve samuray zırhlı avatar dekorasyonu.',
            category: 'avatar',
            tier: 'Avatar Süsü',
            price: 580,
            previewColors: ['#DC2626', '#F59E0B'],
            imageUrl: '/img/effects/dark-samurai/avatar-decor.png',
            scalePercent: 180
        },
        shadow_dragon_avatar: {
            id: 'shadow_dragon_avatar',
            bundleId: 'shadow_dragon',
            name: 'Gölge Ejderi Tacı',
            subtitle: 'Ejderha Avatar Çerçevesi',
            description: 'Mor gölge ejderhası ve kanat uçlarıyla sarılı parlak mor avatar halkası.',
            category: 'avatar',
            tier: 'Avatar Süsü',
            price: 600,
            previewColors: ['#7C3AED', '#C084FC'],
            imageUrl: '/img/effects/shadow-dragon/avatar-decor.png?v=43',
            scalePercent: 180,
            cleanShadow: true
        },
        celestial_angel_avatar: {
            id: 'celestial_angel_avatar',
            bundleId: 'celestial_angel',
            name: 'Kutsal Melek Kanatları',
            subtitle: 'Animasyonlu Melek Avatarı',
            description: 'Avatar etrafında açılan animasyonlu beyaz-altın kanatlar, altın hale ve süzülen tüyler.',
            category: 'avatar',
            tier: 'Avatar Süsü',
            price: 620,
            previewColors: ['#FDE047', '#FEF9C3'],
            imageUrl: '/img/effects/celestial-angel/avatar.webp?v=43',
            posterUrl: '/img/effects/celestial-angel/avatar_poster.webp?v=43',
            scalePercent: 224
        }
    };

    /** Animasyonlu İsim Plakaları */
    const NAMEPLATES = {
        dark_samurai_plate: {
            id: 'dark_samurai_plate',
            bundleId: 'dark_samurai',
            name: 'Karanlık Samuray Plakası',
            subtitle: 'Animasyonlu İsim Plakası',
            description: 'Sol tarafı okunaklı, sağda kızıl katana parlaması ve süzülen sakura yapraklı isim plakası.',
            category: 'nameplate',
            tier: 'İsim Plakası',
            price: 490,
            previewColors: ['#DC2626', '#F9A8D4'],
            webpUrl: '/img/effects/dark-samurai/nameplate.webp?v=35',
            gifUrl: '/img/effects/dark-samurai/nameplate.gif?v=35',
            posterUrl: '/img/effects/dark-samurai/nameplate_poster.png?v=35'
        },
        shadow_dragon_plate: {
            id: 'shadow_dragon_plate',
            bundleId: 'shadow_dragon',
            name: 'Gölge Ejderi Plakası',
            subtitle: 'Animasyonlu İsim Plakası',
            description: 'Sağda mor gölge ejderhası ve soluk mor sisli animasyonlu isim plakası.',
            category: 'nameplate',
            tier: 'İsim Plakası',
            price: 510,
            previewColors: ['#7C3AED', '#C084FC'],
            webpUrl: '/img/effects/shadow-dragon/nameplate.webp?v=43',
            posterUrl: '/img/effects/shadow-dragon/nameplate_poster.png?v=43'
        },
        celestial_angel_plate: {
            id: 'celestial_angel_plate',
            bundleId: 'celestial_angel',
            name: 'Kutsal Melek Plakası',
            subtitle: 'Animasyonlu İsim Plakası',
            description: 'Altın çerçeveli, beyaz-altın melek kanatlı ve kutsal hale parlamalı isim plakası.',
            category: 'nameplate',
            tier: 'İsim Plakası',
            price: 510,
            previewColors: ['#FDE047', '#F59E0B'],
            webpUrl: '/img/effects/celestial-angel/nameplate.webp?v=43',
            posterUrl: '/img/effects/celestial-angel/nameplate_poster.png?v=43'
        }
    };

    /** Profil Kartı Efektleri (WebGL Sprite Sheet + RGBA WebP) */
    const PROFILE_EFFECTS = {
        dark_samurai: {
            id: 'dark_samurai',
            bundleId: 'dark_samurai',
            name: 'Karanlık Samuray',
            subtitle: 'WebGL Kart Efekti',
            description: 'Kırmızı katana parlamaları, süzülen sakura yaprakları, koyu kırmızı duman ve altın kıvılcımlar.',
            category: 'card',
            tier: 'Kart Efekti',
            price: 620,
            previewColors: ['#DC2626', '#F59E0B'],
            posterUrl: '/img/effects/dark-samurai/poster.png?v=30',
            frameUrl: '/img/effects/dark-samurai/frame.png?v=36',
            frameBox: Object.freeze({
                top: '-13.07%',
                left: '-12.08%',
                width: '141.36%',
                height: '141.92%'
            }),
            source: Object.freeze({
                mode: 'spritesheet',
                atlasUrl: '/img/effects/dark-samurai/atlas.png?v=30',
                cols: 6,
                rows: 6,
                frameCount: 35,
                fps: 20
            }),
            shader: Object.freeze({
                blendMode: 'additive',
                smoothFrames: true,
                lumaLow: 0.035,
                lumaHigh: 0.34,
                maxChannelWeight: 0.72,
                boost: 1.16,
                opacity: 0.95
            })
        },
        shadow_dragon: {
            id: 'shadow_dragon',
            bundleId: 'shadow_dragon',
            name: 'Gölge Ejderi',
            subtitle: 'WebGL Kart Efekti',
            description: 'Kartı saran mor gölge ejderhası, mor alev patlaması ve yıldızlı gece sisi.',
            category: 'card',
            tier: 'Kart Efekti',
            price: 650,
            previewColors: ['#7C3AED', '#C084FC'],
            posterUrl: '/img/effects/shadow-dragon/poster.png?v=43',
            frameUrl: '/img/effects/shadow-dragon/frame.png?v=43',
            frameBox: Object.freeze({
                top: '-56.39%',
                left: '-34.12%',
                width: '168.23%',
                height: '156.45%'
            }),
            source: Object.freeze({
                mode: 'spritesheet',
                atlasUrl: '/img/effects/shadow-dragon/atlas.png?v=43',
                cols: 6,
                rows: 5,
                frameCount: 30,
                fps: 14
            }),
            shader: Object.freeze({
                blendMode: 'additive',
                smoothFrames: true,
                lumaLow: 0.04,
                lumaHigh: 0.34,
                maxChannelWeight: 0.74,
                boost: 1.18,
                opacity: 0.95
            })
        },
        celestial_angel: {
            id: 'celestial_angel',
            bundleId: 'celestial_angel',
            name: 'Kutsal Melek',
            subtitle: 'WebGL Kart Efekti',
            description: 'Parlayan altın hale, beyaz-altın melek kanatları ve süzülen kutsal tüyler.',
            category: 'card',
            tier: 'Kart Efekti',
            price: 660,
            previewColors: ['#FDE047', '#F59E0B'],
            posterUrl: '/img/effects/celestial-angel/poster.png?v=43',
            frameUrl: '/img/effects/celestial-angel/frame.png?v=43',
            frameBox: Object.freeze({
                top: '-17.23%',
                left: '-28.21%',
                width: '156.51%',
                height: '133.41%'
            }),
            source: Object.freeze({
                mode: 'spritesheet',
                atlasUrl: '/img/effects/celestial-angel/atlas.png?v=43',
                cols: 6,
                rows: 5,
                frameCount: 30,
                fps: 14
            }),
            shader: Object.freeze({
                blendMode: 'additive',
                smoothFrames: true,
                lumaLow: 0.04,
                lumaHigh: 0.34,
                maxChannelWeight: 0.74,
                boost: 1.16,
                opacity: 0.95
            })
        }
    };

    // ZAYNORA Katalog — 8 Özgün Paket (24 Ürün)
    const ZAYNORA_CATALOG_PACKS = [
        {
            folder: 'kabus-maskesi',
            slug: 'kabus_maskesi',
            name: 'Kâbus Maskesi',
            categoryLabel: 'Karabasan · Halftone',
            description: 'Siyah-beyaz korku mangası halftone dokusu: mürekkep saç perdesini aralayan eller ve çatlak maske.',
            palette: ['#F8FAFC', '#CBD5E1', '#64748B', '#0F1116', '#050507'],
            prices: { avatar: 480, card: 590, nameplate: 420 }
        },
        {
            folder: 'golge-elleri',
            slug: 'golge_elleri',
            name: 'Gölge Elleri',
            categoryLabel: 'Karabasan · Halftone',
            description: 'Karanlıktan buzlu cama bastıran soluk halftone elleri ve kıpırdayan parmak silüetleri.',
            palette: ['#F1F5F9', '#94A3B8', '#475569', '#090B10', '#050507'],
            prices: { avatar: 480, card: 590, nameplate: 420 }
        },
        {
            folder: 'kizil-kuzgunlar',
            slug: 'kizil_kuzgunlar',
            name: 'Kızıl Kuzgunlar',
            categoryLabel: 'Gotik · Sis & Kuş',
            description: 'Hareketli kızıl sis içinden kanat çırparak süzülen kuzgun sürüsü ve dönerek düşen tüyler.',
            palette: ['#B91C1C', '#EF4444', '#18181B', '#FCA5A5', '#1F090A'],
            prices: { avatar: 520, card: 640, nameplate: 460 }
        },
        {
            folder: 'beyaz-kuzgunlar',
            slug: 'beyaz_kuzgunlar',
            name: 'Beyaz Kuzgunlar',
            categoryLabel: 'Gotik · Sis & Kuş',
            description: 'Gümüş-beyaz sis önünde süzülen soluk hayalet kuzgunlar ve dönen beyaz tüyler.',
            palette: ['#E2E8F0', '#CBD5E1', '#F8FAFC', '#64748B', '#141820'],
            prices: { avatar: 520, card: 640, nameplate: 460 }
        },
        {
            folder: 'phonk-glitch',
            slug: 'phonk_glitch',
            name: 'Phonk Glitch',
            categoryLabel: 'Karanlık · Siber Krom',
            description: 'Keskin sıvı krom diken halkası, CRT tarama yırtıkları ve sol-şeffaf kızıl kesikli plaka.',
            palette: ['#F8FAFC', '#EF4444', '#94A3B8', '#FCA5A5', '#09090B'],
            prices: { avatar: 500, card: 610, nameplate: 440 }
        },
        {
            folder: 'seytan-boynuzu',
            slug: 'seytan_boynuzu',
            name: 'Şeytan Boynuzu',
            categoryLabel: 'Karanlık · Cel-Shaded',
            description: 'Giyilebilir kızıl boynuzlar, altta sallanan sivri kuyruk ve dans eden cel-shaded alev çerçevesi.',
            palette: ['#EF4444', '#F97316', '#18181B', '#FDE047', '#140709'],
            prices: { avatar: 540, card: 650, nameplate: 470 }
        },
        {
            folder: 'mochi-kedi',
            slug: 'mochi_kedi',
            name: 'Mochi Kedi',
            categoryLabel: 'Sevimli · Kawaii',
            description: 'Kıpırdayan kedi kulakları, sallanan fiyonk, sol-şeffaf plakada el sallayan mochi kedi.',
            palette: ['#F9A8D4', '#FDE68A', '#FFF7ED', '#C4B5FD', '#3B1D36'],
            prices: { avatar: 440, card: 540, nameplate: 390 }
        },
        {
            folder: 'neon-kulak',
            slug: 'neon_kulak',
            name: 'Neon Kedi Kulakları',
            categoryLabel: 'Sevimli · Giyilebilir',
            description: 'Halkasız giyilebilir! Avatar üstünde seğiren neon kulaklar ve yanaklarda parlayan bıyık.',
            palette: ['#4ADE80', '#86EFAC', '#ECFDF5', '#22D3EE', '#081C15'],
            prices: { avatar: 460, card: 560, nameplate: 400 }
        },
        {
            folder: 'elektrik-aurasi',
            slug: 'elektrik_aurasi',
            name: 'Elektrik Aurası',
            categoryLabel: 'Akış · Plazma',
            description: 'Çatallı yüksek voltaj plazma halkası ve kenar elektrik sıçramaları.',
            palette: ['#22D3EE', '#7C9BFF', '#F8FAFC', '#38BDF8', '#0A1020'],
            prices: { avatar: 500, card: 620, nameplate: 440 }
        },
        {
            folder: 'mekanik-rgb',
            slug: 'mekanik_rgb',
            name: 'Mekanik RGB Tuş',
            categoryLabel: 'Oyuncu · Absürt',
            description: 'Gerçekten basılıp kalkan RGB mekanik klavye tuşu ve komik efekt.',
            palette: ['#22D3EE', '#F472B6', '#FACC15', '#4ADE80', '#11131A'],
            prices: { avatar: 480, card: 590, nameplate: 420 }
        },
        {
            folder: 'ofke-hiz-cizgisi',
            slug: 'ofke_hiz_cizgisi',
            name: 'Öfke Hız Çizgisi',
            categoryLabel: 'Anime · Aksiyon',
            description: 'Anime hız çizgileri, patlayan comic şok dalgaları ve keskin çerçeve.',
            palette: ['#EF4444', '#F8FAFC', '#0F172A', '#FBBF24', '#0B0B0F'],
            prices: { avatar: 520, card: 640, nameplate: 460 }
        },
        {
            folder: 'sihirli-kurdele',
            slug: 'sihirli_kurdele',
            name: 'Sihirli Kurdele',
            categoryLabel: 'Anime · Büyülü',
            description: 'Uçuşan saten kurdeleler ve el çizimi anime parlama efektleri.',
            palette: ['#38BDF8', '#F9A8D4', '#FDE047', '#FFFFFF', '#12162A'],
            prices: { avatar: 470, card: 580, nameplate: 410 }
        },
        {
            folder: 'gece-mantalari',
            slug: 'gece_mantalari',
            name: 'Gece Mantaları',
            categoryLabel: 'Alaca Karanlık Denizleri',
            description: 'Karanlık denizaltı akıntısında süzülen biyolüminesan manta vatozları.',
            palette: ['#38BDF8', '#818CF8', '#0F172A', '#A5F3FC', '#070B18'],
            prices: { avatar: 530, card: 650, nameplate: 470 }
        },
        {
            folder: 'miskin-ekmek',
            slug: 'miskin_ekmek',
            name: 'Miskin Ekmek',
            categoryLabel: 'Chibi Kafe',
            description: 'Tost ekmeği maskotu, tereyağı damlası ve eğlenceli chibi plaka.',
            palette: ['#FBBF24', '#FDE68A', '#92400E', '#FFFBEB', '#26170C'],
            prices: { avatar: 440, card: 540, nameplate: 390 }
        },
        {
            folder: 'piksel-fiyonk',
            slug: 'piksel_fiyonk',
            name: 'Piksel Fiyonk',
            categoryLabel: 'Arcade · 8-Bit',
            description: '8-bit keskin piksel fiyonk, zıplayan piksel kalpler ve retro dantel.',
            palette: ['#F472B6', '#60A5FA', '#FDE047', '#FFFFFF', '#171426'],
            prices: { avatar: 460, card: 560, nameplate: 400 }
        },
        {
            folder: 'ay-tutulmasi',
            slug: 'ay_tutulmasi',
            name: 'Ay Tutulması',
            categoryLabel: 'Evren · Gotik',
            description: 'Karanlık tutulma halkası, gümüş korona alevi ve süzülen ay gölgesi.',
            palette: ['#F8FAFC', '#94A3B8', '#1E293B', '#7C9BFF', '#070910'],
            prices: { avatar: 540, card: 660, nameplate: 480 }
        }
    ];

    for (const pk of ZAYNORA_CATALOG_PACKS) {
        const base = `/img/zaynora-katalog/${pk.folder}`;
        const avId = `sk_${pk.slug}_avatar`;
        const cardId = `sk_${pk.slug}_card`;
        const plateId = `sk_${pk.slug}_plate`;
        const cols = pk.palette.slice(0, 2);

        BUNDLES[pk.slug] = {
            id: pk.slug,
            name: pk.name,
            subtitle: pk.categoryLabel,
            description: pk.description,
            palette: pk.palette.slice(),
            effectId: cardId,
            avatarDecorId: avId,
            nameplateId: plateId
        };

        AVATAR_DECORS[avId] = {
            id: avId,
            bundleId: pk.slug,
            name: `${pk.name} Süsü`,
            subtitle: pk.categoryLabel,
            description: pk.description,
            category: 'avatar',
            tier: 'Avatar Süsü',
            price: pk.prices.avatar,
            previewColors: cols,
            imageUrl: `${base}/avatar.webp?v=38`,
            posterUrl: `${base}/avatar_poster.webp?v=38`,
            scalePercent: 168
        };

        PROFILE_EFFECTS[cardId] = {
            id: cardId,
            bundleId: pk.slug,
            name: `${pk.name} Efekti`,
            subtitle: 'Kinetik Kart & Çerçeve',
            description: pk.description,
            category: 'card',
            tier: 'Kart Efekti',
            price: pk.prices.card,
            previewColors: cols,
            mediaType: 'webp',
            mediaUrl: `${base}/effect_loop.webp?v=38`,
            introWebmUrl: `${base}/effect_intro.webm?v=38`,
            introPosterUrl: `${base}/effect_intro_poster.webp?v=38`,
            posterUrl: `${base}/effect_intro_poster.webp?v=38`,
            frameUrl: `${base}/frame_anim.webp?v=38`,
            framePosterUrl: `${base}/frame.webp?v=38`,
            frameBox: Object.freeze({
                top: '0',
                left: '0',
                width: '100%',
                height: '100%'
            })
        };

        NAMEPLATES[plateId] = {
            id: plateId,
            bundleId: pk.slug,
            name: `${pk.name} Plakası`,
            subtitle: 'Sol-Şeffaf İsim Plakası',
            description: pk.description,
            category: 'nameplate',
            tier: 'İsim Plakası',
            price: pk.prices.nameplate,
            previewColors: cols,
            webpUrl: `${base}/nameplate.webp?v=38`,
            posterUrl: `${base}/nameplate_poster.webp?v=38`
        };
    }

    Object.freeze(BUNDLES);
    Object.freeze(AVATAR_DECORS);
    Object.freeze(NAMEPLATES);
    Object.freeze(PROFILE_EFFECTS);

    function getProfileEffect(id) {
        if (!id || typeof id !== 'string') return null;
        return PROFILE_EFFECTS[id] || null;
    }

    function getAvatarDecor(id) {
        if (!id || typeof id !== 'string') return null;
        return AVATAR_DECORS[id] || null;
    }

    function getNameplate(id) {
        if (!id || typeof id !== 'string') return null;
        return NAMEPLATES[id] || null;
    }

    function hasWebGLProfileEffect(id) {
        return Boolean(getProfileEffect(id));
    }

    function getBundle(id) {
        if (!id || typeof id !== 'string') return null;
        return BUNDLES[id] || null;
    }

    function listProfileEffects() {
        return Object.values(PROFILE_EFFECTS);
    }

    function mergeIntoStoreEffects(backendEffects) {
        const list = Array.isArray(backendEffects) ? backendEffects.slice() : [];
        const existing = new Set(list.map((item) => item && item.id));
        for (const item of [...Object.values(AVATAR_DECORS), ...Object.values(PROFILE_EFFECTS), ...Object.values(NAMEPLATES)]) {
            if (!existing.has(item.id)) {
                list.push({
                    id: item.id,
                    category: item.category,
                    name: item.name,
                    subtitle: item.subtitle,
                    description: item.description,
                    price: item.price,
                    tier: item.tier,
                    preview_colors: item.previewColors.slice()
                });
            }
        }
        return list;
    }

    return Object.freeze({
        BUNDLES,
        AVATAR_DECORS,
        NAMEPLATES,
        PROFILE_EFFECTS,
        getProfileEffect,
        getAvatarDecor,
        getNameplate,
        hasWebGLProfileEffect,
        getBundle,
        listProfileEffects,
        mergeIntoStoreEffects
    });
})();
