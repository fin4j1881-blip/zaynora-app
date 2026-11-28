/* ============================================================
   ZAYNORA WebGLProfilEfekti — Yeniden Kullanılabilir Three.js / WebGL
   Sprite Sheet & PNG Kare Dizisi Profil Efekti Oynatıcısı
   - GIF yerine PNG sprite sheet (atlas) veya ayrı PNG kare dizisi
   - Siyah arka plan için Luminance-Alpha veya AdditiveBlending ShaderMaterial
   - Dış kapsayıcıda overflow:hidden + kartla aynı border-radius garantisi
   - IntersectionObserver + hover / active / always görünürlük ve etkileşim kontrolü
   - prefers-reduced-motion: reduce desteği (statik poster / ilk kare)
   - Tam kaynak temizliği: geometry, material, texture, renderer.dispose()
   ============================================================ */
(function () {
    'use strict';

    const VERTEX_SHADER = `
        varying vec2 vUv;
        void main() {
            vUv = uv;
            gl_Position = vec4(position.xy, 0.0, 1.0);
        }
    `;

    // Siyah arka planlı efekt görsellerinde luminance + kanal maksimumu ile
    // siyah zemini şeffaflaştıran (veya AdditiveBlending ile parlatan) shader.
    const FRAGMENT_SHADER = `
        precision highp float;

        uniform sampler2D uTexture;
        uniform vec2 uGrid;            // (cols, rows)
        uniform float uFrame;          // aktif kare indeksi [0..frameCount-1]
        uniform float uNextFrame;      // sonraki kare indeksi (60fps ara harmanlama)
        uniform float uFrameBlend;     // [0..1] kare-arası yumuşak geçiş
        uniform vec2 uCoverScale;      // aspect-ratio cover UV ölçeği
        uniform vec2 uCoverOffset;     // aspect-ratio cover UV kaydırması
        uniform float uOpacity;
        uniform float uLumaLow;
        uniform float uLumaHigh;
        uniform float uMaxChWeight;
        uniform float uBoost;
        uniform float uAdditive;       // 1.0: AdditiveBlending, 0.0: Luminance-Alpha
        uniform float uFlipY;          // 1.0: Three.js (UV.y 0=alt), 0.0: Native WebGL

        varying vec2 vUv;

        vec4 sampleCell(float frameIdx, vec2 localUv, float cols, float rows) {
            float col = mod(frameIdx, cols);
            float row = floor(frameIdx / cols);
            // Sprite sheet üst-sol (row 0, col 0) başlangıçlıdır
            float cellU = (col + localUv.x) / cols;
            float cellV = uFlipY > 0.5
                ? 1.0 - ((row + (1.0 - localUv.y)) / rows)
                : (row + localUv.y) / rows;
            return texture2D(uTexture, vec2(cellU, cellV));
        }

        void main() {
            // En-boy oranını koruyan cover UV haritalaması (karttan taşmadan / sünmeden doldur)
            vec2 localUv = vUv * uCoverScale + uCoverOffset;
            if (localUv.x < 0.0 || localUv.x > 1.0 || localUv.y < 0.0 || localUv.y > 1.0) {
                discard;
            }

            float cols = max(uGrid.x, 1.0);
            float rows = max(uGrid.y, 1.0);

            vec4 texA = sampleCell(uFrame, localUv, cols, rows);
            vec4 texel = uFrameBlend > 0.001
                ? mix(texA, sampleCell(uNextFrame, localUv, cols, rows), uFrameBlend)
                : texA;
            vec3 rgb = texel.rgb;

            // Rec.709 luminance + max(r,g,b) karışımı:
            // Saf siyah (0,0,0) -> alpha 0, koyu kırmızı duman & katana parlaması korunur.
            float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
            float maxCh = max(rgb.r, max(rgb.g, rgb.b));
            float signal = mix(luma, maxCh, clamp(uMaxChWeight, 0.0, 1.0));
            float alpha = smoothstep(uLumaLow, uLumaHigh, signal) * texel.a;

            if (alpha <= 0.002) {
                discard;
            }

            vec3 outRgb = min(rgb * uBoost, vec3(1.5));
            float outA = clamp(alpha * uOpacity, 0.0, 1.0);

            if (uAdditive > 0.5) {
                // AdditiveBlending (SRC_ALPHA, ONE) için siyah zemin sıfır katkı verir
                gl_FragColor = vec4(outRgb, outA);
            } else {
                gl_FragColor = vec4(outRgb, outA);
            }
        }
    `;

    // Fallback Native WebGL vertex shader (Three.js CDN erişilemezse devreye girer)
    const NATIVE_VERT_SHADER = `
        attribute vec2 aPos;
        varying vec2 vUv;
        void main() {
            vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
            gl_Position = vec4(aPos, 0.0, 1.0);
        }
    `;

    const instancesByContainer = new WeakMap();
    const activeInstances = new Set();

    const reducedMotionQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    function prefersReducedMotion() {
        return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
    }

    function resolveEffect(effectOrId) {
        if (!effectOrId) return null;
        if (typeof effectOrId === 'string') {
            return window.ZaynoraCosmeticCatalog?.getProfileEffect?.(effectOrId) || null;
        }
        return effectOrId;
    }

    async function resolveThreeLib() {
        if (window.THREE && typeof window.THREE.WebGLRenderer === 'function') {
            return window.THREE;
        }
        if (window.__zaynoraThreePromise) {
            try {
                const mod = await window.__zaynoraThreePromise;
                if (mod && typeof mod.WebGLRenderer === 'function') {
                    window.THREE = mod;
                    return mod;
                }
            } catch (_) {
                // CDN çevrimdışıysa native WebGL fallback kullanılacak
            }
        }
        return null;
    }

    function loadHtmlImage(url) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.decoding = 'async';
            img.onload = () => resolve(img);
            img.onerror = (err) => reject(err);
            img.src = url;
        });
    }

    function computeCoverUV(canvasW, canvasH, frameW, frameH) {
        if (!canvasW || !canvasH || !frameW || !frameH) {
            return { sx: 1, sy: 1, ox: 0, oy: 0 };
        }
        const canvasAspect = canvasW / canvasH;
        const frameAspect = frameW / frameH;
        let sx = 1;
        let sy = 1;
        if (canvasAspect > frameAspect) {
            // Kart daha geniş -> dikeyden kırp
            sy = frameAspect / canvasAspect;
        } else {
            // Kart daha uzun -> yataydan kırp
            sx = canvasAspect / frameAspect;
        }
        return {
            sx,
            sy,
            ox: (1 - sx) * 0.5,
            oy: (1 - sy) * 0.5
        };
    }

    class WebGLProfilEfekti {
        /**
         * @param {HTMLElement} container
         * @param {string | import('./cosmetic-catalog').ProfileEffectDef} effectOrId
         * @param {import('./cosmetic-catalog').WebGLProfilEfektiOptions} [options]
         */
        constructor(container, effectOrId, options = {}) {
            if (!container) throw new Error('WebGLProfilEfekti: container gerekli.');

            // Aynı kapsayıcıda önceki örnek varsa önce tamamen temizle
            if (instancesByContainer.has(container)) {
                instancesByContainer.get(container).dispose();
            }

            this.container = container;
            this.effect = resolveEffect(effectOrId);
            this.options = {
                playMode: options.playMode || 'hover',
                interactionEl: options.interactionEl || container,
                active: Boolean(options.active),
                idleDisposeMs: typeof options.idleDisposeMs === 'number' ? options.idleDisposeMs : 1600,
                borderRadius: options.borderRadius || 'inherit',
                maxDpr: options.maxDpr || 2,
                respectReducedMotion: options.respectReducedMotion !== false,
                oneShot: Boolean(options.oneShot),
                entranceStyle: options.entranceStyle || ''
            };

            this.isDisposed = false;
            this.isPlaying = false;
            this.hasCompletedOneShot = false;
            this.isVisible = true;
            this.isHovered = false;
            this.isFocused = false;
            this.isActive = this.options.active;
            this.isTabVisible = document.visibilityState !== 'hidden';

            this._rafId = 0;
            this._idleTimer = 0;
            this._introTimer = 0;
            this._lastTickMs = 0;
            this._elapsedSec = 0;
            this._currentFrame = 0;
            this._backend = null; // { kind: 'three' | 'native', ... }
            this._initToken = 0;
            this._frameSize = { w: 360, h: 640 };
            this.introVideoEl = null;

            this._buildDom();
            this._bindObservers();

            instancesByContainer.set(container, this);
            activeInstances.add(this);

            this._evaluatePlayback();
        }

        _buildDom() {
            const c = this.container;
            const prevPos = window.getComputedStyle(c).position;
            if (prevPos === 'static') {
                c.style.position = 'relative';
            }

            // Kart sınırları dışına taşmayı engellemek için dış kapsayıcıya overflow:hidden + border-radius
            const layer = document.createElement('div');
            layer.className = 'webgl-profil-efekti-layer';
            layer.setAttribute('aria-hidden', 'true');
            if (this.effect?.id) {
                layer.dataset.effectId = this.effect.id;
            }
            if (this.options.borderRadius && this.options.borderRadius !== 'inherit') {
                layer.style.borderRadius = this.options.borderRadius;
            }
            if (this.options.oneShot) {
                layer.classList.add('is-oneshot');
                const sweepIds = new Set([
                    'dark_samurai',
                    'sk_kizil_kuzgunlar_card',
                    'sk_beyaz_kuzgunlar_card',
                    'sk_phonk_glitch_card',
                    'sk_gece_mantalari_card',
                    'sk_ofke_hiz_cizgisi_card',
                    'sk_elektrik_aurasi_card',
                    'sk_sihirli_kurdele_card'
                ]);
                const style = (this.options.entranceStyle === 'sweep' || this.options.entranceStyle === 'depth')
                    ? this.options.entranceStyle
                    : (sweepIds.has(this.effect?.id) ? 'sweep' : 'depth');
                layer.classList.add(style === 'sweep' ? 'is-entrance-sweep' : 'is-entrance-depth');
            }

            // Varsayılan statik poster / ilk kare katmanı (WebGL kapalıyken veya reduced-motion'da görünür)
            const poster = document.createElement('img');
            poster.className = 'webgl-pe-poster';
            poster.alt = '';
            poster.decoding = 'async';
            poster.loading = 'lazy';
            if (this.effect?.posterUrl) {
                poster.src = this.effect.posterUrl;
            } else if (this.effect?.source?.mode === 'frames' && this.effect.source.frameUrls?.[0]) {
                poster.src = this.effect.source.frameUrls[0];
            }
            if (this.effect?.mediaType === 'webp') {
                poster.classList.add('is-rgba');
            } else if (this.effect?.shader?.blendMode === 'additive') {
                poster.classList.add('is-additive');
            }
            layer.appendChild(poster);

            this.animImgEl = null;
            if (this.effect?.mediaType === 'webp' && this.effect?.mediaUrl) {
                const animImg = document.createElement('img');
                animImg.className = 'webgl-pe-anim-img';
                animImg.alt = '';
                animImg.decoding = 'async';
                animImg.loading = 'lazy';
                layer.appendChild(animImg);
                this.animImgEl = animImg;
            }

            c.appendChild(layer);
            this.layerEl = layer;
            this.posterEl = poster;
            this.canvasEl = null;
        }

        _bindObservers() {
            this._onPointerEnter = () => {
                this.isHovered = true;
                this._evaluatePlayback();
            };
            this._onPointerLeave = () => {
                this.isHovered = false;
                this._evaluatePlayback();
            };
            this._onFocusIn = () => {
                this.isFocused = true;
                this._evaluatePlayback();
            };
            this._onFocusOut = () => {
                this.isFocused = false;
                this._evaluatePlayback();
            };
            this._onVisibilityChange = () => {
                this.isTabVisible = document.visibilityState !== 'hidden';
                this._evaluatePlayback();
            };
            this._onReducedMotionChange = () => {
                this._evaluatePlayback();
            };

            const target = this.options.interactionEl;
            if (target && this.options.playMode === 'hover') {
                target.addEventListener('pointerenter', this._onPointerEnter, { passive: true });
                target.addEventListener('pointerleave', this._onPointerLeave, { passive: true });
                target.addEventListener('focusin', this._onFocusIn, { passive: true });
                target.addEventListener('focusout', this._onFocusOut, { passive: true });
            }

            document.addEventListener('visibilitychange', this._onVisibilityChange);

            if (reducedMotionQuery) {
                if (typeof reducedMotionQuery.addEventListener === 'function') {
                    reducedMotionQuery.addEventListener('change', this._onReducedMotionChange);
                } else if (typeof reducedMotionQuery.addListener === 'function') {
                    reducedMotionQuery.addListener(this._onReducedMotionChange);
                }
            }

            if (typeof IntersectionObserver !== 'undefined') {
                this._io = new IntersectionObserver((entries) => {
                    const entry = entries[0];
                    this.isVisible = !entry || entry.isIntersecting;
                    this._evaluatePlayback();
                }, { threshold: 0.05 });
                this._io.observe(this.layerEl);
            }

            if (typeof ResizeObserver !== 'undefined') {
                this._ro = new ResizeObserver(() => this.resize());
                this._ro.observe(this.layerEl);
            }
        }

        _shouldAnimate() {
            if (this.isDisposed || !this.effect) return false;
            if (this.options.oneShot && this.hasCompletedOneShot) return false;
            if (!this.isTabVisible || !this.isVisible) return false;
            if (this.options.respectReducedMotion && prefersReducedMotion()) return false;

            if (this.options.playMode === 'always') return true;
            if (this.options.playMode === 'active') return this.isActive;
            // 'hover' modu: görünür + hover/focus/aktif etkileşimi
            return this.isHovered || this.isFocused || this.isActive;
        }

        _evaluatePlayback() {
            if (this.isDisposed) return;

            const reduced = this.options.respectReducedMotion && prefersReducedMotion();
            this.layerEl?.classList.toggle('is-reduced-motion', reduced);

            if (this._shouldAnimate()) {
                this._clearIdleTimer();
                this.play();
            } else {
                this.pause();
                // Liste/hover kartlarında etkileşim bitince GPU context'ini boşalt
                if (this.options.playMode !== 'always' && this.options.idleDisposeMs > 0 && this._backend) {
                    this._scheduleIdleDispose();
                } else if (reduced && this._backend) {
                    this._disposeWebGL();
                }
            }
        }

        _clearIdleTimer() {
            if (this._idleTimer) {
                clearTimeout(this._idleTimer);
                this._idleTimer = 0;
            }
        }

        _scheduleIdleDispose() {
            this._clearIdleTimer();
            this._idleTimer = setTimeout(() => {
                this._idleTimer = 0;
                if (!this.isDisposed && !this._shouldAnimate()) {
                    this._disposeWebGL();
                }
            }, this.options.idleDisposeMs);
        }

        setActive(active) {
            this.isActive = Boolean(active);
            this._evaluatePlayback();
        }

        _clearIntroVideo() {
            if (this._introTimer) {
                clearTimeout(this._introTimer);
                this._introTimer = 0;
            }
            if (this.introVideoEl) {
                const vid = this.introVideoEl;
                this.introVideoEl = null;
                vid.onended = null;
                vid.onerror = null;
                try {
                    vid.pause();
                    vid.removeAttribute('src');
                    vid.load();
                } catch (_) {}
                vid.remove();
            }
            this.layerEl?.classList.remove('is-intro-playing');
        }

        _startLoopWebp() {
            if (this.isDisposed || !this.isPlaying || !this.animImgEl) return;
            if (!this.animImgEl.getAttribute('src')) {
                this.animImgEl.src = this.effect.mediaUrl;
            }
            this.layerEl?.classList.remove('is-intro-playing');
            this.layerEl?.classList.add('is-playing');
        }

        _finishOneShot() {
            if (this.isDisposed) return;
            this.hasCompletedOneShot = true;
            this.isPlaying = false;
            this._clearIdleTimer();
            this._clearIntroVideo();
            this._disposeWebGL();
            this.layerEl?.classList.remove('is-playing', 'is-intro-playing');
            this.layerEl?.classList.add('is-finished');
        }

        play() {
            if (this.isDisposed || !this.effect) return;
            if (this.options.oneShot && this.hasCompletedOneShot) return;
            if (this.options.respectReducedMotion && prefersReducedMotion()) return;
            if (this.isPlaying) return;

            this.isPlaying = true;
            this._lastTickMs = performance.now();

            if (this.effect.mediaType === 'webp' && this.animImgEl) {
                if (this.options.oneShot && this.effect.introWebmUrl && this.layerEl) {
                    this._clearIntroVideo();
                    this.layerEl.style.setProperty('--pe-oneshot-dur', '3.1s');
                    const vid = document.createElement('video');
                    vid.className = 'webgl-pe-intro-vid';
                    vid.muted = true;
                    vid.playsInline = true;
                    vid.autoplay = true;
                    vid.loop = false;
                    vid.preload = 'auto';
                    vid.poster = this.effect.introPosterUrl || this.effect.posterUrl || '';
                    vid.src = this.effect.introWebmUrl;
                    this.layerEl.appendChild(vid);
                    this.introVideoEl = vid;
                    this.layerEl.classList.add('is-playing', 'is-intro-playing');

                    const finish = () => this._finishOneShot();
                    vid.onended = finish;
                    vid.onerror = finish;
                    this._introTimer = setTimeout(finish, 3200);
                    try {
                        const p = vid.play();
                        if (p && typeof p.catch === 'function') p.catch(finish);
                    } catch (_) {
                        finish();
                    }
                    return;
                }
                if (this.effect.introWebmUrl && this.layerEl) {
                    this._clearIntroVideo();
                    if (!this.animImgEl.getAttribute('src')) {
                        this.animImgEl.src = this.effect.mediaUrl;
                    }
                    const vid = document.createElement('video');
                    vid.className = 'webgl-pe-intro-vid';
                    vid.muted = true;
                    vid.playsInline = true;
                    vid.autoplay = true;
                    vid.loop = false;
                    vid.preload = 'auto';
                    vid.poster = this.effect.introPosterUrl || this.effect.posterUrl || '';
                    vid.src = this.effect.introWebmUrl;
                    this.layerEl.appendChild(vid);
                    this.introVideoEl = vid;
                    this.layerEl.classList.add('is-playing', 'is-intro-playing');

                    const finishIntro = () => {
                        if (this.isDisposed) return;
                        this._clearIntroVideo();
                        this._startLoopWebp();
                    };
                    vid.onended = finishIntro;
                    vid.onerror = finishIntro;
                    this._introTimer = setTimeout(finishIntro, 3600);
                    try {
                        const p = vid.play();
                        if (p && typeof p.catch === 'function') {
                            p.catch(finishIntro);
                        }
                    } catch (_) {
                        finishIntro();
                    }
                    return;
                }
                if (!this.animImgEl.getAttribute('src')) {
                    this.animImgEl.src = this.effect.mediaUrl;
                }
                this.layerEl?.classList.add('is-playing');
                return;
            }

            if (!this._backend) {
                this._initWebGL();
            } else {
                this.layerEl?.classList.add('is-playing');
                this._rafId = requestAnimationFrame((now) => this._tick(now));
            }
        }

        pause() {
            this.isPlaying = false;
            if (this._rafId) {
                cancelAnimationFrame(this._rafId);
                this._rafId = 0;
            }
            this._clearIntroVideo();
            this.layerEl?.classList.remove('is-playing');
            if (this.animImgEl && this.options.playMode !== 'always') {
                this.animImgEl.removeAttribute('src');
            }
            // Varsayılan durumda ilk kare / statik poster görünür
            this._currentFrame = 0;
            this._elapsedSec = 0;
        }

        async _initWebGL() {
            const token = ++this._initToken;
            if (!this.effect || this.isDisposed) return;

            const THREE = await resolveThreeLib();
            if (this.isDisposed || token !== this._initToken || !this.isPlaying) return;

            try {
                if (THREE) {
                    await this._initThreeBackend(THREE, token);
                } else {
                    await this._initNativeBackend(token);
                }
            } catch (err) {
                if (this.isDisposed || token !== this._initToken) return;
                // Three.js başarısız olduysa Native WebGL dene
                if (THREE) {
                    try {
                        await this._initNativeBackend(token);
                    } catch (_) {
                        this.pause();
                        return;
                    }
                } else {
                    console.warn('WebGLProfilEfekti başlatılamadı:', err);
                    this.pause();
                    return;
                }
            }

            if (this.isDisposed || token !== this._initToken) {
                this._disposeWebGL();
                return;
            }

            if (this.isPlaying && this._backend) {
                this.resize();
                this._renderFrame(0);
                if (this.options.oneShot) {
                    const oneShotDur = Math.max(2.1, (this._backend.frameCount / this._backend.fps) * 1.2);
                    this._oneShotDur = oneShotDur;
                    this.layerEl?.style.setProperty('--pe-oneshot-dur', `${oneShotDur.toFixed(2)}s`);
                }
                this.layerEl?.classList.add('is-playing');
                this._lastTickMs = performance.now();
                this._rafId = requestAnimationFrame((now) => this._tick(now));
            }
        }

        async _initThreeBackend(THREE, token) {
            const { source, shader } = this.effect;
            const rect = this.layerEl.getBoundingClientRect();
            const w = Math.max(2, Math.round(rect.width || this.layerEl.clientWidth || 300));
            const h = Math.max(2, Math.round(rect.height || this.layerEl.clientHeight || 400));

            const renderer = new THREE.WebGLRenderer({
                alpha: true,
                antialias: true,
                powerPreference: 'high-performance',
                premultipliedAlpha: false
            });
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.options.maxDpr));
            renderer.setSize(w, h, false);
            renderer.setClearColor(0x000000, 0);

            const canvas = renderer.domElement;
            canvas.className = 'webgl-pe-canvas';

            const scene = new THREE.Scene();
            const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

            const loader = new THREE.TextureLoader();
            loader.setCrossOrigin('anonymous');

            const loadThreeTex = (url) => new Promise((resolve, reject) => {
                loader.load(url, (tex) => {
                    tex.minFilter = THREE.LinearFilter;
                    tex.magFilter = THREE.LinearFilter;
                    tex.wrapS = THREE.ClampToEdgeWrapping;
                    tex.wrapT = THREE.ClampToEdgeWrapping;
                    tex.generateMipmaps = false;
                    tex.flipY = true;
                    tex.needsUpdate = true;
                    resolve(tex);
                }, undefined, reject);
            });

            /** @type {any[]} */
            let textures = [];
            let cols = 1;
            let rows = 1;
            let frameCount = 1;

            if (source.mode === 'frames' && Array.isArray(source.frameUrls) && source.frameUrls.length > 0) {
                textures = await Promise.all(source.frameUrls.map((u) => loadThreeTex(u)));
                frameCount = textures.length;
                const img0 = textures[0]?.image;
                if (img0) this._frameSize = { w: img0.width || 360, h: img0.height || 640 };
            } else {
                const tex = await loadThreeTex(source.atlasUrl);
                textures = [tex];
                cols = Math.max(1, source.cols || 1);
                rows = Math.max(1, source.rows || 1);
                frameCount = Math.max(1, source.frameCount || cols * rows);
                const img = tex?.image;
                if (img) {
                    this._frameSize = {
                        w: Math.max(1, Math.round((img.width || 360) / cols)),
                        h: Math.max(1, Math.round((img.height || 640) / rows))
                    };
                }
            }

            if (this.isDisposed || token !== this._initToken) {
                textures.forEach((t) => t.dispose());
                renderer.dispose();
                return;
            }

            const isAdditive = shader.blendMode === 'additive';
            const cover = computeCoverUV(w, h, this._frameSize.w, this._frameSize.h);

            const uniforms = {
                uTexture: { value: textures[0] },
                uGrid: { value: new THREE.Vector2(cols, rows) },
                uFrame: { value: 0 },
                uNextFrame: { value: 0 },
                uFrameBlend: { value: 0 },
                uCoverScale: { value: new THREE.Vector2(cover.sx, cover.sy) },
                uCoverOffset: { value: new THREE.Vector2(cover.ox, cover.oy) },
                uOpacity: { value: shader.opacity ?? 0.95 },
                uLumaLow: { value: shader.lumaLow ?? 0.03 },
                uLumaHigh: { value: shader.lumaHigh ?? 0.28 },
                uMaxChWeight: { value: shader.maxChannelWeight ?? 0.72 },
                uBoost: { value: shader.boost ?? 1.15 },
                uAdditive: { value: isAdditive ? 1.0 : 0.0 },
                uFlipY: { value: 1.0 }
            };

            const geometry = new THREE.PlaneGeometry(2, 2);
            const material = new THREE.ShaderMaterial({
                vertexShader: VERTEX_SHADER,
                fragmentShader: FRAGMENT_SHADER,
                uniforms,
                transparent: true,
                depthWrite: false,
                depthTest: false,
                blending: isAdditive ? THREE.AdditiveBlending : THREE.NormalBlending
            });

            const mesh = new THREE.Mesh(geometry, material);
            scene.add(mesh);

            this.canvasEl = canvas;
            this.layerEl.appendChild(canvas);

            this._backend = {
                kind: 'three',
                renderer,
                scene,
                camera,
                geometry,
                material,
                mesh,
                textures,
                uniforms,
                mode: source.mode === 'frames' ? 'frames' : 'spritesheet',
                frameCount,
                fps: Math.max(1, source.fps || 12)
            };
        }

        async _initNativeBackend(token) {
            const { source, shader } = this.effect;
            const canvas = document.createElement('canvas');
            canvas.className = 'webgl-pe-canvas';

            const gl = canvas.getContext('webgl', {
                alpha: true,
                antialias: true,
                premultipliedAlpha: false,
                powerPreference: 'high-performance'
            });
            if (!gl) throw new Error('WebGL bağlamı oluşturulamadı.');

            const compile = (type, src) => {
                const sh = gl.createShader(type);
                gl.shaderSource(sh, src);
                gl.compileShader(sh);
                if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
                    const info = gl.getShaderInfoLog(sh);
                    gl.deleteShader(sh);
                    throw new Error(`Shader hatası: ${info}`);
                }
                return sh;
            };

            const vs = compile(gl.VERTEX_SHADER, NATIVE_VERT_SHADER);
            const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
            const program = gl.createProgram();
            gl.attachShader(program, vs);
            gl.attachShader(program, fs);
            gl.linkProgram(program);
            if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
                gl.deleteShader(vs);
                gl.deleteShader(fs);
                gl.deleteProgram(program);
                throw new Error('WebGL program link hatası.');
            }

            const uploadImg = (img) => {
                const tex = gl.createTexture();
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
                return tex;
            };

            let textures = [];
            let cols = 1;
            let rows = 1;
            let frameCount = 1;

            if (source.mode === 'frames' && Array.isArray(source.frameUrls) && source.frameUrls.length > 0) {
                const imgs = await Promise.all(source.frameUrls.map((u) => loadHtmlImage(u)));
                if (this.isDisposed || token !== this._initToken) {
                    gl.deleteShader(vs); gl.deleteShader(fs); gl.deleteProgram(program);
                    return;
                }
                textures = imgs.map((img) => uploadImg(img));
                frameCount = textures.length;
                if (imgs[0]) this._frameSize = { w: imgs[0].naturalWidth || 360, h: imgs[0].naturalHeight || 640 };
            } else {
                const img = await loadHtmlImage(source.atlasUrl);
                if (this.isDisposed || token !== this._initToken) {
                    gl.deleteShader(vs); gl.deleteShader(fs); gl.deleteProgram(program);
                    return;
                }
                textures = [uploadImg(img)];
                cols = Math.max(1, source.cols || 1);
                rows = Math.max(1, source.rows || 1);
                frameCount = Math.max(1, source.frameCount || cols * rows);
                this._frameSize = {
                    w: Math.max(1, Math.round((img.naturalWidth || 360) / cols)),
                    h: Math.max(1, Math.round((img.naturalHeight || 640) / rows))
                };
            }

            const buffer = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.bufferData(
                gl.ARRAY_BUFFER,
                new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
                gl.STATIC_DRAW
            );

            const locs = {
                aPos: gl.getAttribLocation(program, 'aPos'),
                uTexture: gl.getUniformLocation(program, 'uTexture'),
                uGrid: gl.getUniformLocation(program, 'uGrid'),
                uFrame: gl.getUniformLocation(program, 'uFrame'),
                uNextFrame: gl.getUniformLocation(program, 'uNextFrame'),
                uFrameBlend: gl.getUniformLocation(program, 'uFrameBlend'),
                uCoverScale: gl.getUniformLocation(program, 'uCoverScale'),
                uCoverOffset: gl.getUniformLocation(program, 'uCoverOffset'),
                uOpacity: gl.getUniformLocation(program, 'uOpacity'),
                uLumaLow: gl.getUniformLocation(program, 'uLumaLow'),
                uLumaHigh: gl.getUniformLocation(program, 'uLumaHigh'),
                uMaxChWeight: gl.getUniformLocation(program, 'uMaxChWeight'),
                uBoost: gl.getUniformLocation(program, 'uBoost'),
                uAdditive: gl.getUniformLocation(program, 'uAdditive'),
                uFlipY: gl.getUniformLocation(program, 'uFlipY')
            };

            gl.enable(gl.BLEND);
            if (shader.blendMode === 'additive') {
                gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
            } else {
                gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            }

            this.canvasEl = canvas;
            this.layerEl.appendChild(canvas);

            this._backend = {
                kind: 'native',
                gl,
                vs,
                fs,
                program,
                buffer,
                locs,
                textures,
                cols,
                rows,
                isAdditive: shader.blendMode === 'additive',
                mode: source.mode === 'frames' ? 'frames' : 'spritesheet',
                frameCount,
                fps: Math.max(1, source.fps || 12)
            };
        }

        resize() {
            if (this.isDisposed || !this._backend || !this.layerEl) return;
            const rect = this.layerEl.getBoundingClientRect();
            const cssW = Math.max(2, Math.round(rect.width || this.layerEl.clientWidth || 0));
            const cssH = Math.max(2, Math.round(rect.height || this.layerEl.clientHeight || 0));
            if (cssW < 2 || cssH < 2) return;

            const dpr = Math.min(window.devicePixelRatio || 1, this.options.maxDpr);
            const cover = computeCoverUV(cssW, cssH, this._frameSize.w, this._frameSize.h);

            if (this._backend.kind === 'three') {
                this._backend.renderer.setPixelRatio(dpr);
                this._backend.renderer.setSize(cssW, cssH, false);
                this._backend.uniforms.uCoverScale.value.set(cover.sx, cover.sy);
                this._backend.uniforms.uCoverOffset.value.set(cover.ox, cover.oy);
            } else {
                const bw = Math.max(2, Math.round(cssW * dpr));
                const bh = Math.max(2, Math.round(cssH * dpr));
                if (this.canvasEl.width !== bw || this.canvasEl.height !== bh) {
                    this.canvasEl.width = bw;
                    this.canvasEl.height = bh;
                }
                this._backend.cover = cover;
            }
        }

        _renderFrame(frameFloat) {
            const b = this._backend;
            if (!b || this.isDisposed) return;

            const wrapped = ((frameFloat % b.frameCount) + b.frameCount) % b.frameCount;
            const idx = Math.floor(wrapped);
            const nextIdx = (idx + 1) % b.frameCount;
            const smooth = this.effect?.shader?.smoothFrames !== false && b.mode === 'spritesheet';
            const blend = smooth ? (wrapped - idx) : 0;

            if (b.kind === 'three') {
                if (b.mode === 'frames') {
                    b.uniforms.uTexture.value = b.textures[idx];
                    b.uniforms.uFrame.value = 0;
                    b.uniforms.uNextFrame.value = 0;
                    b.uniforms.uFrameBlend.value = 0;
                } else {
                    b.uniforms.uFrame.value = idx;
                    b.uniforms.uNextFrame.value = nextIdx;
                    b.uniforms.uFrameBlend.value = blend;
                }
                b.renderer.render(b.scene, b.camera);
                return;
            }

            const { gl, program, buffer, locs, shader } = { ...b, shader: this.effect.shader };
            if (gl.isContextLost()) return;
            const cw = this.canvasEl.width;
            const ch = this.canvasEl.height;
            if (cw < 2 || ch < 2) return;

            const cover = b.cover || computeCoverUV(cw, ch, this._frameSize.w, this._frameSize.h);

            gl.viewport(0, 0, cw, ch);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.useProgram(program);
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.enableVertexAttribArray(locs.aPos);
            gl.vertexAttribPointer(locs.aPos, 2, gl.FLOAT, false, 0, 0);

            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, b.mode === 'frames' ? b.textures[idx] : b.textures[0]);
            gl.uniform1i(locs.uTexture, 0);
            gl.uniform2f(locs.uGrid, b.cols, b.rows);
            gl.uniform1f(locs.uFrame, b.mode === 'frames' ? 0 : idx);
            gl.uniform1f(locs.uNextFrame, b.mode === 'frames' ? 0 : nextIdx);
            gl.uniform1f(locs.uFrameBlend, b.mode === 'frames' ? 0 : blend);
            gl.uniform2f(locs.uCoverScale, cover.sx, cover.sy);
            gl.uniform2f(locs.uCoverOffset, cover.ox, cover.oy);
            gl.uniform1f(locs.uOpacity, shader.opacity ?? 0.95);
            gl.uniform1f(locs.uLumaLow, shader.lumaLow ?? 0.03);
            gl.uniform1f(locs.uLumaHigh, shader.lumaHigh ?? 0.28);
            gl.uniform1f(locs.uMaxChWeight, shader.maxChannelWeight ?? 0.72);
            gl.uniform1f(locs.uBoost, shader.boost ?? 1.15);
            gl.uniform1f(locs.uAdditive, b.isAdditive ? 1.0 : 0.0);
            gl.uniform1f(locs.uFlipY, 0.0);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
        }

        _tick(now) {
            if (this.isDisposed || !this.isPlaying || !this._backend) {
                this._rafId = 0;
                return;
            }
            if (!document.body.contains(this.container)) {
                this.dispose();
                return;
            }

            const dt = Math.min(0.1, Math.max(0, (now - this._lastTickMs) * 0.001));
            this._lastTickMs = now;
            this._elapsedSec += dt;

            let exactFrame;
            if (this.options.oneShot) {
                const dur = this._oneShotDur || Math.max(2.1, (this._backend.frameCount / this._backend.fps) * 1.2);
                const p = this._elapsedSec / dur;
                if (p >= 1) {
                    this._finishOneShot();
                    return;
                }
                exactFrame = Math.min(this._backend.frameCount - 1.001, p * this._backend.frameCount);
            } else {
                exactFrame = (this._elapsedSec * this._backend.fps) % this._backend.frameCount;
            }
            const smooth = this.effect?.shader?.smoothFrames !== false && this._backend.mode === 'spritesheet';
            const intFrame = Math.floor(exactFrame);

            if (smooth || intFrame !== this._currentFrame || this._elapsedSec < 0.05) {
                this._currentFrame = intFrame;
                this._renderFrame(smooth ? exactFrame : intFrame);
            }

            this._rafId = requestAnimationFrame((t) => this._tick(t));
        }

        _disposeWebGL() {
            this._initToken++;
            if (this._rafId) {
                cancelAnimationFrame(this._rafId);
                this._rafId = 0;
            }
            this.layerEl?.classList.remove('is-playing');

            const b = this._backend;
            this._backend = null;

            if (b) {
                if (b.kind === 'three') {
                    try {
                        b.scene?.remove?.(b.mesh);
                        b.geometry?.dispose?.();
                        b.material?.dispose?.();
                        (b.textures || []).forEach((t) => t?.dispose?.());
                        b.renderer?.dispose?.();
                        b.renderer?.forceContextLoss?.();
                    } catch (_) {}
                } else if (b.kind === 'native') {
                    try {
                        const gl = b.gl;
                        (b.textures || []).forEach((t) => gl.deleteTexture(t));
                        if (b.buffer) gl.deleteBuffer(b.buffer);
                        if (b.program) gl.deleteProgram(b.program);
                        if (b.vs) gl.deleteShader(b.vs);
                        if (b.fs) gl.deleteShader(b.fs);
                        gl.getExtension('WEBGL_lose_context')?.loseContext?.();
                    } catch (_) {}
                }
            }

            if (this.canvasEl) {
                this.canvasEl.remove();
                this.canvasEl = null;
            }
        }

        dispose() {
            if (this.isDisposed) return;
            this.isDisposed = true;
            this.isPlaying = false;

            this._clearIdleTimer();
            this._clearIntroVideo();
            this._disposeWebGL();

            if (this._io) {
                this._io.disconnect();
                this._io = null;
            }
            if (this._ro) {
                this._ro.disconnect();
                this._ro = null;
            }

            const target = this.options.interactionEl;
            if (target && this.options.playMode === 'hover') {
                target.removeEventListener('pointerenter', this._onPointerEnter);
                target.removeEventListener('pointerleave', this._onPointerLeave);
                target.removeEventListener('focusin', this._onFocusIn);
                target.removeEventListener('focusout', this._onFocusOut);
            }
            document.removeEventListener('visibilitychange', this._onVisibilityChange);

            if (reducedMotionQuery) {
                if (typeof reducedMotionQuery.removeEventListener === 'function') {
                    reducedMotionQuery.removeEventListener('change', this._onReducedMotionChange);
                } else if (typeof reducedMotionQuery.removeListener === 'function') {
                    reducedMotionQuery.removeListener(this._onReducedMotionChange);
                }
            }

            if (this.layerEl) {
                this.layerEl.remove();
                this.layerEl = null;
                this.posterEl = null;
            }

            if (instancesByContainer.get(this.container) === this) {
                instancesByContainer.delete(this.container);
            }
            activeInstances.delete(this);
        }

        static mount(container, effectOrId, options = {}) {
            if (!container) return null;
            const resolved = resolveEffect(effectOrId);
            if (!resolved) return null;
            return new WebGLProfilEfekti(container, resolved, options);
        }

        static getInstance(container) {
            return (container && instancesByContainer.get(container)) || null;
        }

        static unmount(container) {
            if (!container) return;
            const inst = instancesByContainer.get(container);
            if (inst) inst.dispose();
        }

        static unmountAllIn(root) {
            if (!root) return;
            for (const inst of Array.from(activeInstances)) {
                if (inst.container === root || root.contains?.(inst.container)) {
                    inst.dispose();
                }
            }
        }

        static disposeAll() {
            for (const inst of Array.from(activeInstances)) {
                inst.dispose();
            }
        }
    }

    window.addEventListener('pagehide', () => WebGLProfilEfekti.disposeAll(), { passive: true });

    window.WebGLProfilEfekti = WebGLProfilEfekti;
})();
