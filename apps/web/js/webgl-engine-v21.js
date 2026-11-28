/* ============================================================
   ZAYNORA v21.1 Pure Native WebGL + GLSL Rendering Engine
   - Offscreen 2D Canvas -> gl.texImage2D (sampler2D) Bridge
   - Smooth 8-Direction Gaussian Aura (ZERO ghost duplicates)
   - Seamless Circular Edge Feather for Avatars (ZERO square box clip)
   - Aspect-Preserving Cover UV Mapping for Cards (ZERO squishing)
   - Organic UV Warping, 5-Octave FBM Volumetric Aura, Rim Glow,
     Specular Sweep, Cursor u_mouse, Intro u_intro (0->1)
   - Phase-Preserving pause() / resume for silky hover transitions
   ============================================================ */
window.ZaynoraWebGLEngineV21 = (() => {
    'use strict';

    const VERT_SRC = `
        attribute vec2 a_pos;
        varying vec2 v_uv;
        void main() {
            v_uv = a_pos * 0.5 + 0.5;
            v_uv.y = 1.0 - v_uv.y;
            gl_Position = vec4(a_pos, 0.0, 1.0);
        }
    `;

    const FRAG_SRC = `
        precision highp float;
        varying vec2 v_uv;

        uniform sampler2D u_tex;
        uniform float u_time;
        uniform float u_intro;
        uniform vec2 u_mouse;
        uniform vec2 u_res;
        uniform vec2 u_texRes;
        uniform float u_kind;
        uniform vec3 u_colA;
        uniform vec3 u_colB;
        uniform vec3 u_colC;
        uniform vec4 u_params; // x:warpAmp, y:fbmPower, z:rimPower, w:styleMode

        float hash21(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            float a = hash21(i);
            float b = hash21(i + vec2(1.0, 0.0));
            float c = hash21(i + vec2(0.0, 1.0));
            float d = hash21(i + vec2(1.0, 1.0));
            return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float fbm(vec2 p) {
            float v = 0.0;
            float amp = 0.52;
            mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
            for (int i = 0; i < 5; i++) {
                v += amp * vnoise(p);
                p = rot * p * 2.04 + vec2(1.7, 9.2);
                amp *= 0.50;
            }
            return v;
        }

        vec4 sampleSafe(vec2 uv) {
            float inB = step(0.002, uv.x) * step(uv.x, 0.998) * step(0.002, uv.y) * step(uv.y, 0.998);
            return texture2D(u_tex, clamp(uv, 0.002, 0.998)) * inB;
        }

        void main() {
            vec2 uv = v_uv;
            vec2 center = vec2(0.5, 0.5);
            vec2 delta = uv - center;
            float dist = length(delta);

            // 1. Intro entrance scale-burst (0.0 -> 1.0)
            float introEase = 1.0 - pow(1.0 - clamp(u_intro, 0.0, 1.0), 3.0);
            float introScale = mix(1.16, 1.0, introEase);

            // 2. Full-frame non-cropping UV mapping:
            //    - Cards (u_kind > 0.5): 512x512 POT texture fills all 4 edges & corners cleanly without cropping off crests/wings
            //    - Avatars (u_kind < 0.5): 1.14x padded mapping inside 168% canvas so ornaments hug avatar ring & fade cleanly
            vec2 mappedUv = (u_kind > 0.5) ? uv : (center + delta * 1.14);

            vec2 iuv = center + (mappedUv - center) * introScale;

            // 3. Organic UV Warping (wing flutter, wind sway, breathing + cursor ripple)
            float t = u_time;
            float edgeW = smoothstep(0.08, 0.48, dist);
            float warpAmp = u_params.x * (0.50 + 0.50 * edgeW);
            vec2 mDelta = uv - u_mouse;
            float mDist = length(mDelta);
            float mInfluence = exp(-mDist * 4.2);

            float wx = sin(iuv.y * 7.2 - t * 2.3) * 0.65 + cos((iuv.x + iuv.y) * 5.0 + t * 1.65) * 0.35;
            float wy = cos(iuv.x * 6.5 + t * 2.0) * 0.65 + sin((iuv.x - iuv.y) * 4.6 - t * 1.85) * 0.35;
            vec2 warpedUv = iuv + vec2(wx, wy) * warpAmp;
            warpedUv += normalize(mDelta + vec2(0.0001)) * mInfluence * 0.009 * sin(t * 2.6 - mDist * 9.0);

            vec4 texel = sampleSafe(warpedUv);
            float baseAlpha = texel.a;
            vec3 baseRGB = baseAlpha > 0.002 ? (texel.rgb / max(baseAlpha, 0.002)) : vec3(0.0);

            // 4. Smooth 8-Direction Tight Gaussian Aura (ZERO ghost duplicates!)
            vec2 px1 = vec2(2.2) / max(u_texRes, vec2(256.0));
            vec2 px2 = vec2(5.2) / max(u_texRes, vec2(256.0));
            float aNear = (
                sampleSafe(warpedUv + vec2( px1.x, 0.0)).a +
                sampleSafe(warpedUv + vec2(-px1.x, 0.0)).a +
                sampleSafe(warpedUv + vec2(0.0,  px1.y)).a +
                sampleSafe(warpedUv + vec2(0.0, -px1.y)).a
            ) * 0.25;
            float haloA = (
                sampleSafe(warpedUv + vec2( px2.x, 0.0)).a +
                sampleSafe(warpedUv + vec2(-px2.x, 0.0)).a +
                sampleSafe(warpedUv + vec2(0.0,  px2.y)).a +
                sampleSafe(warpedUv + vec2(0.0, -px2.y)).a +
                sampleSafe(warpedUv + vec2( px2.x * 0.71,  px2.y * 0.71)).a +
                sampleSafe(warpedUv + vec2(-px2.x * 0.71,  px2.y * 0.71)).a +
                sampleSafe(warpedUv + vec2( px2.x * 0.71, -px2.y * 0.71)).a +
                sampleSafe(warpedUv + vec2(-px2.x * 0.71, -px2.y * 0.71)).a
            ) * 0.125;

            // 5. Domain-Warped 5-Octave FBM Volumetric Aura / Fire / Mist / Plasma Flow
            vec2 fbmUv = uv * (u_kind > 0.5 ? vec2(3.2, 4.4) : vec2(4.0, 4.0));
            float flowDir = (u_params.w < 1.5) ? 1.0 : -0.65;
            vec2 q = vec2(
                fbm(fbmUv + vec2(0.0, t * 0.42 * flowDir)),
                fbm(fbmUv + vec2(5.2, -t * 0.35))
            );
            float f = fbm(fbmUv + 2.1 * q + vec2(t * 0.22, t * 0.52 * flowDir));
            float fbmWave = smoothstep(0.24, 0.86, f);

            vec3 auraCol = mix(u_colA, u_colB, smoothstep(0.22, 0.72, f));
            auraCol = mix(auraCol, u_colC, smoothstep(0.68, 0.96, f) * 0.75);

            // Seamless circular edge feather for avatars so alpha hits 0.0 BEFORE reaching the square canvas boundary!
            float circFeather = (u_kind > 0.5) ? 1.0 : (1.0 - smoothstep(0.38, 0.485, dist));
            float avRingGlow = smoothstep(0.26, 0.35, dist) * (1.0 - smoothstep(0.37, 0.46, dist)) * 0.52;
            float frameMask = (u_kind > 0.5)
                ? (smoothstep(0.18, 0.56, dist) * 0.54 + haloA * 0.96)
                : ((avRingGlow + haloA * 0.85) * circFeather);
            float auraAlpha = clamp(frameMask * fbmWave * u_params.y * 0.74 * introEase, 0.0, 0.80);

            // 6. Dynamic Alpha-Edge Rim Glow & Diagonal Metallic Specular Sweep
            float rimEdge = clamp((baseAlpha - aNear) * 2.5 + (haloA * (1.0 - baseAlpha)) * 0.95, 0.0, 1.0) * circFeather;
            float sweepPos = fract(t * 0.28 + (u_mouse.x - 0.5) * 0.35) * 2.6 - 0.8;
            float diag = (uv.x * 0.78 + uv.y * 0.62);
            float specBand = exp(-pow((diag - sweepPos) * 7.2, 2.0));
            float mouseGlow = mInfluence * 0.58;

            vec3 litArt = baseRGB;
            litArt += mix(u_colB, u_colC, 0.6) * (specBand * 0.45 + mouseGlow * 0.35) * (0.45 + 0.55 * fbmWave);
            litArt += mix(u_colA, u_colC, 0.5) * rimEdge * u_params.z * (0.55 + 0.45 * sin(t * 3.1 + dist * 9.0));

            // 7. Intro luminous burst ring (fades cleanly to 0 at u_intro=1.0)
            float burstProg = clamp(u_intro, 0.0, 1.0);
            float burstRing = exp(-pow((dist - burstProg * 0.72) * 14.0, 2.0)) * (1.0 - burstProg) * circFeather;
            vec3 burstCol = mix(u_colB, u_colC, 0.65) * burstRing * 1.3;
            float burstAlpha = burstRing * 0.6;

            float effBaseA = baseAlpha * circFeather;
            float outA = clamp(effBaseA + auraAlpha * (1.0 - effBaseA) + burstAlpha * (1.0 - effBaseA), 0.0, 1.0) * introEase;
            vec3 compRGB = auraCol * auraAlpha * (1.0 - effBaseA)
                         + litArt * effBaseA
                         + burstCol * (1.0 - effBaseA * 0.5)
                         + auraCol * rimEdge * 0.30;

            gl_FragColor = vec4(compRGB * introEase, outA);
        }
    `;

    function compileShader(gl, type, src) {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
            console.warn('ZAYNORA WebGL shader error:', gl.getShaderInfoLog(sh));
            gl.deleteShader(sh);
            return null;
        }
        return sh;
    }

    function createGLPipeline(canvas) {
        const gl = canvas.getContext('webgl', {
            alpha: true,
            premultipliedAlpha: true,
            antialias: true,
            preserveDrawingBuffer: true,
            powerPreference: 'high-performance'
        });
        if (!gl) return null;

        const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
        const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
        if (!vs || !fs) return null;

        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            gl.deleteProgram(prog);
            return null;
        }

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
        const aPos = gl.getAttribLocation(prog, 'a_pos');

        const locs = {
            aPos,
            tex: gl.getUniformLocation(prog, 'u_tex'),
            time: gl.getUniformLocation(prog, 'u_time'),
            intro: gl.getUniformLocation(prog, 'u_intro'),
            mouse: gl.getUniformLocation(prog, 'u_mouse'),
            res: gl.getUniformLocation(prog, 'u_res'),
            texRes: gl.getUniformLocation(prog, 'u_texRes'),
            kind: gl.getUniformLocation(prog, 'u_kind'),
            colA: gl.getUniformLocation(prog, 'u_colA'),
            colB: gl.getUniformLocation(prog, 'u_colB'),
            colC: gl.getUniformLocation(prog, 'u_colC'),
            params: gl.getUniformLocation(prog, 'u_params')
        };
        return { gl, prog, buf, locs, textures: new Map() };
    }

    function getOrUploadTexture(pipe, effectId) {
        if (pipe.textures.has(effectId)) return pipe.textures.get(effectId);
        const srcCanvas = window.ZaynoraWebGLTexturesV21?.getTextureCanvas?.(effectId);
        if (!srcCanvas) return null;
        const { gl } = pipe;
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, srcCanvas);
        const rec = { tex, w: srcCanvas.width, h: srcCanvas.height };
        pipe.textures.set(effectId, rec);
        return rec;
    }

    function renderPipeFrame(pipe, effectId, w, h, elapsedSec, introVal, mx, my) {
        const meta = window.ZaynoraWebGLTexturesV21?.META?.[effectId];
        if (!meta || !pipe || w < 2 || h < 2) return false;
        const rec = getOrUploadTexture(pipe, effectId);
        if (!rec) return false;
        const { gl, prog, buf, locs } = pipe;
        if (gl.canvas.width !== w || gl.canvas.height !== h) {
            gl.canvas.width = w;
            gl.canvas.height = h;
        }
        gl.viewport(0, 0, w, h);
        gl.clearColor(0.0, 0.0, 0.0, 0.0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.enableVertexAttribArray(locs.aPos);
        gl.vertexAttribPointer(locs.aPos, 2, gl.FLOAT, false, 0, 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, rec.tex);
        gl.uniform1i(locs.tex, 0);
        gl.uniform1f(locs.time, elapsedSec);
        gl.uniform1f(locs.intro, introVal);
        gl.uniform2f(locs.mouse, mx, my);
        gl.uniform2f(locs.res, w, h);
        gl.uniform2f(locs.texRes, rec.w, rec.h);
        gl.uniform1f(locs.kind, meta.kind);
        gl.uniform3fv(locs.colA, meta.colA);
        gl.uniform3fv(locs.colB, meta.colB);
        gl.uniform3fv(locs.colC, meta.colC);
        gl.uniform4fv(locs.params, meta.params);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        return true;
    }

    /* Shared Offscreen WebGL Pipelines (zero 2D/WebGL context lock & zero 16-context limit!) */
    let sharedAvatarPipe = null;
    let sharedCardPipe = null;
    function getSharedPipe(kind) {
        if (kind === 1) {
            if (!sharedCardPipe || sharedCardPipe.gl.isContextLost()) {
                const cv = document.createElement('canvas');
                cv.width = 512; cv.height = 512;
                sharedCardPipe = createGLPipeline(cv);
            }
            return sharedCardPipe;
        }
        if (!sharedAvatarPipe || sharedAvatarPipe.gl.isContextLost()) {
            const cv = document.createElement('canvas');
            cv.width = 256; cv.height = 256;
            sharedAvatarPipe = createGLPipeline(cv);
        }
        return sharedAvatarPipe;
    }

    function draw2DFallback(ctx2, effectId, bw, bh, t, introVal) {
        const src = window.ZaynoraWebGLTexturesV21?.getTextureCanvas?.(effectId);
        if (!src || !ctx2) return;
        ctx2.save();
        ctx2.clearRect(0, 0, bw, bh);
        ctx2.globalAlpha = Math.max(0.01, Math.min(1, introVal));
        const swayX = Math.sin(t * 1.8) * bw * 0.008;
        const swayY = Math.cos(t * 1.5) * bh * 0.008;
        ctx2.drawImage(src, swayX, swayY, bw, bh);
        ctx2.restore();
    }

    const pointer = { x: 0.5, y: 0.5, active: false };
    window.addEventListener('pointermove', (e) => {
        pointer.x = e.clientX; pointer.y = e.clientY; pointer.active = true;
    }, { passive: true });

    const runs = new WeakMap();
    const savedPhases = new WeakMap();

    function isAlwaysLiveCanvas(canvas) {
        return canvas.id === 'profileDecorCanvas'
            || canvas.id === 'editDecorPreviewCanvas'
            || canvas.hasAttribute('data-store-decor');
    }

    function syncSize(canvas) {
        const rect = canvas.getBoundingClientRect();
        const cssW = Math.round(rect.width || canvas.clientWidth || 0);
        const cssH = Math.round(rect.height || canvas.clientHeight || 0);
        if (cssW < 4 || cssH < 4) return { cssW: 0, cssH: 0, bw: 0, bh: 0, dpr: 1 };
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const bw = Math.max(4, Math.round(cssW * dpr));
        const bh = Math.max(4, Math.round(cssH * dpr));
        if (canvas.width !== bw || canvas.height !== bh) {
            canvas.width = bw;
            canvas.height = bh;
        }
        return { cssW, cssH, bw, bh, dpr };
    }

    function computeLocalMouse(canvas, t) {
        if (pointer.active) {
            const r = canvas.getBoundingClientRect();
            if (r.width > 4 && r.height > 4) {
                const lx = (pointer.x - r.left) / r.width;
                const ly = (pointer.y - r.top) / r.height;
                if (lx >= -0.35 && lx <= 1.35 && ly >= -0.35 && ly <= 1.35) {
                    return [Math.max(0, Math.min(1, lx)), Math.max(0, Math.min(1, ly))];
                }
            }
        }
        return [0.5 + Math.cos(t * 0.7) * 0.28, 0.5 + Math.sin(t * 0.55) * 0.24];
    }

    const retryObservers = new WeakMap();

    function paintFrameToCanvas(canvas, effectId, t, introVal = 1.0, mx = 0.62, my = 0.36) {
        const meta = window.ZaynoraWebGLTexturesV21?.META?.[effectId];
        if (!meta) return false;
        const { bw, bh } = syncSize(canvas);
        if (bw < 4 || bh < 4) return false;
        const ctx2 = canvas.getContext('2d');
        if (!ctx2) return false;
        const pipe = getSharedPipe(meta.kind);
        const maxDim = meta.kind === 1 ? 512 : 192;
        const scale = Math.min(1, maxDim / Math.max(bw, bh));
        const rw = Math.max(4, Math.round(bw * scale));
        const rh = Math.max(4, Math.round(bh * scale));
        if (pipe && renderPipeFrame(pipe, effectId, rw, rh, t, introVal, mx, my)) {
            ctx2.clearRect(0, 0, bw, bh);
            ctx2.drawImage(pipe.gl.canvas, 0, 0, rw, rh, 0, 0, bw, bh);
        } else {
            draw2DFallback(ctx2, effectId, bw, bh, t, introVal);
        }
        canvas.dataset.decorDrawn = effectId;
        return true;
    }

    function clearRetry(canvas) {
        const r = retryObservers.get(canvas);
        if (r) {
            if (r.ro) r.ro.disconnect();
            if (r.tm) clearTimeout(r.tm);
            retryObservers.delete(canvas);
        }
    }

    function stop(canvas) {
        if (!canvas) return;
        clearRetry(canvas);
        const st = runs.get(canvas);
        if (st) {
            st.stopped = true;
            if (st.rafId) cancelAnimationFrame(st.rafId);
            if (st.ro) st.ro.disconnect();
            if (st.io) st.io.disconnect();
            runs.delete(canvas);
        }
        const ctx2 = canvas.getContext('2d');
        if (ctx2) ctx2.clearRect(0, 0, canvas.width, canvas.height);
    }

    function pause(canvas) {
        if (!canvas) return;
        const st = runs.get(canvas);
        let effId = canvas.getAttribute('data-avatar-decor') || canvas.dataset.decorDrawn || '';
        let phase = savedPhases.get(canvas) ?? 1.65;
        if (st) {
            effId = st.effectId || effId;
            phase = st.lastT || phase;
            savedPhases.set(canvas, phase);
            st.stopped = true;
            if (st.rafId) cancelAnimationFrame(st.rafId);
            if (st.ro) st.ro.disconnect();
            if (st.io) st.io.disconnect();
            runs.delete(canvas);
        }
        // Always guarantee a crisp frozen frame remains visible after hover-out or quick pointer flick
        if (effId && window.ZaynoraWebGLTexturesV21?.has?.(effId) && document.body.contains(canvas)) {
            paintFrameToCanvas(canvas, effId, phase, 1.0, 0.62, 0.36);
        }
    }

    function drawStatic(canvas, effectId) {
        if (!canvas || !window.ZaynoraWebGLTexturesV21?.has?.(effectId)) return;
        clearRetry(canvas);
        const st = runs.get(canvas);
        if (st) {
            savedPhases.set(canvas, st.lastT || 1.65);
            st.stopped = true;
            if (st.rafId) cancelAnimationFrame(st.rafId);
            if (st.ro) st.ro.disconnect();
            if (st.io) st.io.disconnect();
            runs.delete(canvas);
        }
        const t = savedPhases.get(canvas) ?? 1.65;
        savedPhases.set(canvas, t);
        if (!paintFrameToCanvas(canvas, effectId, t, 1.0, 0.62, 0.36)) {
            const rec = { ro: null, tm: 0 };
            const attempt = () => {
                if (!document.body.contains(canvas) || runs.has(canvas)) { clearRetry(canvas); return; }
                if (paintFrameToCanvas(canvas, effectId, savedPhases.get(canvas) ?? 1.65, 1.0, 0.62, 0.36)) {
                    clearRetry(canvas);
                }
            };
            if (typeof ResizeObserver !== 'undefined') {
                rec.ro = new ResizeObserver(attempt);
                rec.ro.observe(canvas);
            }
            rec.tm = setTimeout(attempt, 180);
            retryObservers.set(canvas, rec);
        } else if (typeof ResizeObserver !== 'undefined') {
            // Keep static canvas painted if sidebar/DM resizes it (resizing clears 2D buffer!)
            const rec = { ro: null, tm: 0 };
            let lastW = canvas.width, lastH = canvas.height;
            rec.ro = new ResizeObserver(() => {
                if (!document.body.contains(canvas)) { clearRetry(canvas); return; }
                if (runs.has(canvas)) return;
                const r = canvas.getBoundingClientRect();
                const dpr = Math.min(window.devicePixelRatio || 1, 2);
                const nw = Math.round((r.width || 0) * dpr);
                const nh = Math.round((r.height || 0) * dpr);
                if (nw >= 4 && nh >= 4 && (nw !== lastW || nh !== lastH || canvas.width !== nw || canvas.height !== nh)) {
                    lastW = nw; lastH = nh;
                    paintFrameToCanvas(canvas, effectId, savedPhases.get(canvas) ?? 1.65, 1.0, 0.62, 0.36);
                }
            });
            rec.ro.observe(canvas);
            retryObservers.set(canvas, rec);
        }
    }

    function start(canvas, effectId, opts = {}) {
        if (!canvas || !window.ZaynoraWebGLTexturesV21?.has?.(effectId)) return;
        const existing = runs.get(canvas);
        if (existing && !existing.stopped && existing.effectId === effectId && existing.loop === Boolean(opts.loop)) {
            return;
        }
        clearRetry(canvas);
        if (opts.resume) {
            if (existing) {
                savedPhases.set(canvas, existing.lastT || 1.65);
                existing.stopped = true;
                if (existing.rafId) cancelAnimationFrame(existing.rafId);
                if (existing.ro) existing.ro.disconnect();
                if (existing.io) existing.io.disconnect();
                runs.delete(canvas);
            }
        } else {
            stop(canvas);
        }
        const meta = window.ZaynoraWebGLTexturesV21.META[effectId];
        const ctx2 = canvas.getContext('2d');
        if (!ctx2) return;
        const alwaysLive = isAlwaysLiveCanvas(canvas);

        const basePhase = opts.resume ? (savedPhases.get(canvas) ?? 1.65) : 0;
        const st = {
            canvas,
            effectId,
            loop: Boolean(opts.loop),
            resume: Boolean(opts.resume),
            stopped: false,
            inView: true,
            startMs: performance.now(),
            lastDraw: 0,
            basePhase,
            lastT: basePhase,
            mx: 0.5,
            my: 0.5,
            rafId: 0,
            ro: null,
            io: null
        };
        if (typeof ResizeObserver !== 'undefined') {
            st.ro = new ResizeObserver(() => {
                if (st.stopped) return;
                paintFrameToCanvas(canvas, effectId, st.lastT || basePhase, 1.0, st.mx, st.my);
            });
            st.ro.observe(canvas);
        }
        // Only use IntersectionObserver on chat/member avatar lists (never freeze Profile/Edit modals or Store cards!)
        if (!alwaysLive && typeof IntersectionObserver !== 'undefined') {
            st.io = new IntersectionObserver((entries) => {
                const vis = !entries[0] || entries[0].isIntersecting;
                if (vis && !st.inView && !st.stopped) {
                    st.inView = true;
                    st.rafId = requestAnimationFrame(frame);
                } else {
                    st.inView = vis;
                }
            }, { threshold: 0.02 });
            st.io.observe(canvas);
        }

        function frame(now) {
            if (st.stopped || !document.body.contains(canvas)) { pause(canvas); return; }
            if (!st.inView || document.hidden) {
                st.rafId = document.hidden ? requestAnimationFrame(frame) : 0;
                return;
            }
            // Smooth 30fps cap for low GPU/CPU overhead
            if (now - st.lastDraw < 30) {
                st.rafId = requestAnimationFrame(frame);
                return;
            }
            st.lastDraw = now;
            const { bw, bh } = syncSize(canvas);
            if (bw < 4 || bh < 4) {
                st.rafId = requestAnimationFrame(frame);
                return;
            }
            const rawSec = (now - st.startMs) * 0.001;
            let introVal = st.resume ? 1.0 : Math.min(1.0, Math.max(0.28, rawSec / 0.72));
            const t = st.resume ? (st.basePhase + rawSec) : (st.loop ? (rawSec + 0.01) : rawSec);
            st.lastT = t;
            const [tx, ty] = computeLocalMouse(canvas, t);
            st.mx += (tx - st.mx) * 0.14;
            st.my += (ty - st.my) * 0.14;
            paintFrameToCanvas(canvas, effectId, t, introVal, st.mx, st.my);
            st.rafId = requestAnimationFrame(frame);
        }

        runs.set(canvas, st);
        canvas.dataset.decorDrawn = effectId;
        st.rafId = requestAnimationFrame(frame);
    }

    return { start, stop, pause, drawStatic, has: (id) => Boolean(window.ZaynoraWebGLTexturesV21?.has?.(id)) };
})();
