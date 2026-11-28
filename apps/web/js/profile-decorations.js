/* ============================================================
   ZAYNORA v43 Profile Decorations & Card Effects Adapter
   - Katalog efektleri (Karanlık Samuray, Gölge Ejderi, Kutsal Melek
     ve ZAYNORA Katalog paketleri) -> WebGLProfilEfekti
     (Three.js sprite sheet / RGBA WebP katmanı)
   - Klasik Kart Efektleri -> ZaynoraCardEffectsV18
   - Avatar Süsleri -> ZaynoraWebGLEngineV21 (Native WebGL + GLSL)
   ============================================================ */
(function () {
    'use strict';

    const reducedMotionMQ = typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    function isReducedMotion() { return Boolean(reducedMotionMQ && reducedMotionMQ.matches); }
    function isCard(id) { return Boolean(window.ZaynoraCardEffectsV18?.has?.(id)); }
    function isWebGLSpriteEffect(id) { return Boolean(window.ZaynoraCosmeticCatalog?.hasWebGLProfileEffect?.(id)); }

    function hostOf(targetEl, hostEl) {
        if (hostEl) return hostEl;
        if (!targetEl) return null;
        return targetEl.tagName === 'CANVAS' ? targetEl.parentElement : targetEl;
    }

    function unmountSprite(targetEl, hostEl) {
        if (!window.WebGLProfilEfekti) return;
        if (hostEl) window.WebGLProfilEfekti.unmount(hostEl);
        if (targetEl) {
            window.WebGLProfilEfekti.unmount(targetEl);
            if (targetEl.tagName === 'CANVAS' && targetEl.parentElement) window.WebGLProfilEfekti.unmount(targetEl.parentElement);
        }
    }

    /**
     * @param {HTMLElement|null} targetEl canvas veya efekt host öğesi
     * @param {string} effectId
     * @param {{ loop?: boolean, resume?: boolean, oneShot?: boolean, playMode?: 'always'|'hover'|'active', interactionEl?: HTMLElement|null, hostEl?: HTMLElement|null }} [opts]
     */
    function start(targetEl, effectId, opts = {}) {
        if (!targetEl || !effectId || effectId === 'none') return;

        if (isWebGLSpriteEffect(effectId) && window.WebGLProfilEfekti) {
            const host = hostOf(targetEl, opts.hostEl);
            if (!host) return;
            if (targetEl.tagName === 'CANVAS') {
                window.ZaynoraCardEffectsV18?.stop?.(targetEl);
                window.ZaynoraWebGLEngineV21?.stop?.(targetEl);
            }
            window.WebGLProfilEfekti.mount(host, effectId, {
                playMode: opts.playMode || 'always',
                interactionEl: opts.interactionEl || host,
                active: Boolean(opts.active),
                oneShot: Boolean(opts.oneShot),
                entranceStyle: opts.entranceStyle || ''
            });
            return;
        }

        // Aynı kapsayıcıda kalan eski sprite katmanını temizle
        unmountSprite(null, hostOf(targetEl, opts.hostEl));

        if (isCard(effectId)) { window.ZaynoraCardEffectsV18.start(targetEl, effectId, opts); return; }
        window.ZaynoraWebGLEngineV21?.start?.(targetEl, effectId, opts);
    }

    function drawStatic(canvas, effectId) {
        if (!canvas || !effectId || effectId === 'none') return;
        if (isWebGLSpriteEffect(effectId) && window.WebGLProfilEfekti) {
            const host = hostOf(canvas);
            if (host) window.WebGLProfilEfekti.mount(host, effectId, { playMode: 'hover' });
            return;
        }
        if (isCard(effectId)) { window.ZaynoraCardEffectsV18.drawStatic(canvas, effectId); return; }
        window.ZaynoraWebGLEngineV21?.drawStatic?.(canvas, effectId);
    }

    function pause(canvas) {
        if (!canvas) return;
        if (window.WebGLProfilEfekti) {
            const inst = window.WebGLProfilEfekti.getInstance(canvas)
                || (canvas.parentElement && window.WebGLProfilEfekti.getInstance(canvas.parentElement));
            if (inst) inst.pause();
        }
        window.ZaynoraCardEffectsV18?.stop?.(canvas);
        window.ZaynoraWebGLEngineV21?.pause?.(canvas);
    }

    function stop(canvas, hostEl) {
        unmountSprite(canvas, hostEl);
        if (canvas && canvas.tagName === 'CANVAS') {
            window.ZaynoraCardEffectsV18?.stop?.(canvas);
            window.ZaynoraWebGLEngineV21?.stop?.(canvas);
        }
    }

    function stopAllIn(container) {
        if (!container) return;
        window.WebGLProfilEfekti?.unmountAllIn?.(container);
        container.querySelectorAll('canvas').forEach((cv) => {
            window.ZaynoraCardEffectsV18?.stop?.(cv);
            window.ZaynoraWebGLEngineV21?.stop?.(cv);
        });
    }

    function replay(canvas, effectId, opts = {}) {
        stop(canvas, opts.hostEl);
        start(canvas, effectId, opts);
    }

    /** `[data-card-effect]` kapsayıcılarına hover + görünürlük bazlı sprite efekti bağlar. */
    function bindCardEffectsIn(container, itemSelector) {
        if (!container || !window.WebGLProfilEfekti) return;
        container.querySelectorAll('[data-card-effect]').forEach((host) => {
            const effId = host.getAttribute('data-card-effect');
            if (!effId || effId === 'none' || !isWebGLSpriteEffect(effId)) return;
            const interactionEl = itemSelector ? (host.closest(itemSelector) || host) : host;
            window.WebGLProfilEfekti.mount(host, effId, { playMode: 'hover', interactionEl });
        });
    }

    function bindHoverContainer(container, itemSelector) {
        if (!container || !itemSelector) return;
        requestAnimationFrame(() => {
            container.querySelectorAll('canvas[data-avatar-decor]').forEach((cv) => {
                const id = cv.getAttribute('data-avatar-decor');
                if (id && id !== 'none') drawStatic(cv, id);
            });
        });
        bindCardEffectsIn(container, itemSelector);
        if (container.dataset.decorHoverBound === '1') return;
        container.dataset.decorHoverBound = '1';
        container.addEventListener('pointerover', (e) => {
            if (isReducedMotion()) return;
            const item = e.target.closest(itemSelector);
            if (!item || !container.contains(item)) return;
            item.querySelectorAll('canvas[data-avatar-decor]').forEach((cv) => {
                const id = cv.getAttribute('data-avatar-decor');
                if (id && id !== 'none') start(cv, id, { loop: true, resume: true });
            });
        });
        container.addEventListener('pointerout', (e) => {
            const item = e.target.closest(itemSelector);
            if (!item || !container.contains(item) || (e.relatedTarget && item.contains(e.relatedTarget))) return;
            item.querySelectorAll('canvas[data-avatar-decor]').forEach((cv) => {
                const id = cv.getAttribute('data-avatar-decor');
                if (id && id !== 'none') pause(cv);
            });
        });
    }

    /**
     * Kart efektine ait dış çerçeve görselini (frame overlay) uygular veya gizler.
     * @param {HTMLImageElement|null} frameEl
     * @param {string} effectId
     */
    function applyFrameOverlay(frameEl, effectId) {
        if (!frameEl) return;
        const meta = window.ZaynoraCosmeticCatalog?.getProfileEffect?.(effectId);
        const src = isReducedMotion() ? (meta?.framePosterUrl || meta?.frameUrl) : meta?.frameUrl;
        if (!src) {
            frameEl.classList.add('hidden');
            frameEl.removeAttribute('src');
            return;
        }
        frameEl.src = src;
        const box = meta.frameBox;
        frameEl.style.top = box ? box.top : '';
        frameEl.style.left = box ? box.left : '';
        frameEl.style.width = box ? box.width : '';
        frameEl.style.height = box ? box.height : '';
        frameEl.classList.remove('hidden');
    }

    /** Kart efekti olarak kullanılabilir mi (klasik v18 veya katalog sprite efekti)? */
    function hasCardEffect(id) {
        return Boolean(id && id !== 'none' && (isCard(id) || isWebGLSpriteEffect(id)));
    }

    window.ZaynoraDecorations = {
        start, drawStatic, pause, bindHoverContainer, bindCardEffectsIn, stop, stopAllIn, replay,
        isWebGLSpriteEffect, applyFrameOverlay, hasCardEffect
    };
})();
