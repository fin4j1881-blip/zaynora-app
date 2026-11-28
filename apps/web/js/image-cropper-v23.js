/* ============================================================
   ZAYNORA v23 Interactive Image Cropper (User, Server & Bot Avatars)
   - Works standalone in BOTH main app (index.html) & Developer Portal
   - Smooth drag-to-pan, mouse-wheel zoom, slider zoom, circle/rounded mask
   - Exports crisp 512x512 PNG File ready for /api/upload
   ============================================================ */
window.ZaynoraImageCropper = (() => {
    'use strict';

    function injectStylesOnce() {
        if (document.getElementById('zaynoraCropperStyle')) return;
        const st = document.createElement('style');
        st.id = 'zaynoraCropperStyle';
        st.textContent = `
            .sn-crop-backdrop {
                position: fixed; inset: 0; z-index: 99999;
                background: rgba(6, 8, 14, 0.78); backdrop-filter: blur(8px);
                display: flex; align-items: center; justify-content: center; padding: 16px;
            }
            .sn-crop-dialog {
                width: min(520px, 96vw); border-radius: 20px;
                background: #141824; color: #f1f5f9; border: 1px solid rgba(255,255,255,.12);
                box-shadow: 0 24px 70px rgba(0,0,0,.65); overflow: hidden;
                display: flex; flex-direction: column;
            }
            .sn-crop-head {
                display: flex; align-items: center; justify-content: space-between;
                padding: 16px 20px; border-bottom: 1px solid rgba(255,255,255,.08);
            }
            .sn-crop-head h3 { margin: 0; font-size: 16px; font-weight: 700; }
            .sn-crop-close {
                background: transparent; border: 0; color: #94a3b8; cursor: pointer;
                width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center;
            }
            .sn-crop-close:hover { background: rgba(255,255,255,.08); color: #fff; }
            .sn-crop-stage {
                position: relative; width: 320px; height: 320px; margin: 18px auto 12px;
                border-radius: 14px; overflow: hidden; background: #090c14;
                cursor: grab; touch-action: none; user-select: none;
                border: 1px solid rgba(255,255,255,.12); max-width: calc(100% - 32px);
            }
            .sn-crop-stage.is-banner { width: 460px; height: 220px; }
            .sn-crop-stage:active { cursor: grabbing; }
            .sn-crop-stage canvas { display: block; width: 100%; height: 100%; }
            .sn-crop-controls {
                padding: 0 24px 16px; display: flex; align-items: center; gap: 12px;
            }
            .sn-crop-controls input[type="range"] { flex: 1; accent-color: #7c9bff; cursor: pointer; }
            .sn-crop-hint { text-align: center; font-size: 12px; color: #94a3b8; margin: 0 0 14px; }
            .sn-crop-foot {
                display: flex; justify-content: flex-end; gap: 10px;
                padding: 14px 20px; background: rgba(0,0,0,.22);
                border-top: 1px solid rgba(255,255,255,.08);
            }
            .sn-crop-btn {
                padding: 9px 18px; border-radius: 999px; border: 0; font-size: 13.5px;
                font-weight: 700; cursor: pointer; font-family: inherit;
            }
            .sn-crop-btn.ghost { background: transparent; color: #cbd5e1; }
            .sn-crop-btn.ghost:hover { background: rgba(255,255,255,.08); }
            .sn-crop-btn.primary { background: #7c9bff; color: #090d1a; }
            .sn-crop-btn.primary:hover { filter: brightness(1.08); }
        `;
        document.head.appendChild(st);
    }

    function cropFile(file, opts = {}) {
        if (!file || !file.type || !file.type.startsWith('image/')) return Promise.resolve(file);
        injectStylesOnce();
        const isGif = file.type === 'image/gif';

        return new Promise((resolve) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
            img.onload = () => {
                const shape = opts.shape === 'banner' ? 'banner' : (opts.shape === 'rounded' ? 'rounded' : 'circle');
                const isBanner = shape === 'banner';
                const title = opts.title || (isBanner ? 'Bannerı Kırp' : 'Görseli Kırp');
                const SW = isBanner ? 460 : 320;
                const SH = isBanner ? 220 : 320;
                const frameW = isBanner ? 416 : 264;
                const frameH = isBanner ? 160 : 264;
                const maskRX = frameW / 2;
                const maskRY = frameH / 2;
                const minScale = Math.max(frameW / img.naturalWidth, frameH / img.naturalHeight);
                let zoom = 1.0;
                let offX = 0;
                let offY = 0;
                let dragging = false;
                let lastX = 0, lastY = 0;

                const backdrop = document.createElement('div');
                backdrop.className = 'sn-crop-backdrop';
                backdrop.innerHTML = `
                    <div class="sn-crop-dialog">
                        <div class="sn-crop-head">
                            <h3>${title}</h3>
                            <button type="button" class="sn-crop-close" id="snCropX"><span class="ms-icon">close</span></button>
                        </div>
                        <div class="sn-crop-stage ${isBanner ? 'is-banner' : ''}" id="snCropStage">
                            <canvas width="${SW}" height="${SH}" id="snCropCanvas"></canvas>
                        </div>
                        <div class="sn-crop-controls">
                            <span class="ms-icon" style="font-size:18px;color:#94a3b8;">zoom_out</span>
                            <input type="range" id="snCropZoom" min="1" max="3.5" step="0.02" value="1">
                            <span class="ms-icon" style="font-size:18px;color:#94a3b8;">zoom_in</span>
                        </div>
                        <p class="sn-crop-hint">${isGif ? 'GIF animasyonunu korumak için "Orijinal GIF" ya da statik kırpma için "Kırp ve Yükle" seç.' : 'Sürükleyerek hizala, kaydırıcı veya tekerlek ile yakınlaştır.'}</p>
                        <div class="sn-crop-foot">
                            <button type="button" class="sn-crop-btn ghost" id="snCropCancel">Vazgeç</button>
                            ${isGif ? `<button type="button" class="sn-crop-btn ghost" style="border:1px solid rgba(124,155,255,.45);color:#93c5fd;" id="snCropKeepGif">Orijinal GIF</button>` : ''}
                            <button type="button" class="sn-crop-btn primary" id="snCropApply">Kırp ve Yükle</button>
                        </div>
                    </div>`;
                document.body.appendChild(backdrop);

                const cv = backdrop.querySelector('#snCropCanvas');
                const ctx = cv.getContext('2d');
                const stage = backdrop.querySelector('#snCropStage');
                const slider = backdrop.querySelector('#snCropZoom');

                function clampOffsets() {
                    const effScale = minScale * zoom;
                    const halfW = (img.naturalWidth * effScale) / 2;
                    const halfH = (img.naturalHeight * effScale) / 2;
                    const maxX = Math.max(0, halfW - maskRX);
                    const maxY = Math.max(0, halfH - maskRY);
                    offX = Math.max(-maxX, Math.min(maxX, offX));
                    offY = Math.max(-maxY, Math.min(maxY, offY));
                }

                function draw() {
                    clampOffsets();
                    const effScale = minScale * zoom;
                    const dw = img.naturalWidth * effScale;
                    const dh = img.naturalHeight * effScale;
                    ctx.clearRect(0, 0, SW, SH);
                    ctx.fillStyle = '#090c14';
                    ctx.fillRect(0, 0, SW, SH);
                    ctx.drawImage(img, (SW - dw) / 2 + offX, (SH - dh) / 2 + offY, dw, dh);

                    ctx.save();
                    ctx.fillStyle = 'rgba(6, 8, 16, 0.64)';
                    ctx.beginPath();
                    ctx.rect(0, 0, SW, SH);
                    if (shape === 'circle') {
                        ctx.arc(SW / 2, SH / 2, maskRX, 0, Math.PI * 2, true);
                        ctx.fill('evenodd');
                        ctx.strokeStyle = 'rgba(124, 155, 255, 0.9)';
                        ctx.lineWidth = 2.5;
                        ctx.beginPath();
                        ctx.arc(SW / 2, SH / 2, maskRX, 0, Math.PI * 2);
                        ctx.stroke();
                    } else {
                        const rad = isBanner ? 14 : 34;
                        ctx.roundRect(SW / 2 - maskRX, SH / 2 - maskRY, frameW, frameH, rad);
                        ctx.fill('evenodd');
                        ctx.strokeStyle = 'rgba(124, 155, 255, 0.9)';
                        ctx.lineWidth = 2.5;
                        ctx.beginPath();
                        ctx.roundRect(SW / 2 - maskRX, SH / 2 - maskRY, frameW, frameH, rad);
                        ctx.stroke();
                    }
                    ctx.restore();
                }

                function cleanup(result) {
                    URL.revokeObjectURL(url);
                    backdrop.remove();
                    resolve(result);
                }

                stage.addEventListener('pointerdown', (e) => {
                    dragging = true; lastX = e.clientX; lastY = e.clientY;
                    stage.setPointerCapture?.(e.pointerId);
                });
                stage.addEventListener('pointermove', (e) => {
                    if (!dragging) return;
                    offX += e.clientX - lastX;
                    offY += e.clientY - lastY;
                    lastX = e.clientX; lastY = e.clientY;
                    draw();
                });
                stage.addEventListener('pointerup', () => { dragging = false; });
                stage.addEventListener('wheel', (e) => {
                    e.preventDefault();
                    zoom = Math.max(1, Math.min(3.5, zoom - e.deltaY * 0.0018));
                    slider.value = zoom.toFixed(2);
                    draw();
                }, { passive: false });
                slider.addEventListener('input', () => { zoom = Number(slider.value) || 1; draw(); });

                backdrop.querySelector('#snCropX').onclick = () => cleanup(null);
                backdrop.querySelector('#snCropCancel').onclick = () => cleanup(null);
                const keepBtn = backdrop.querySelector('#snCropKeepGif');
                if (keepBtn) keepBtn.onclick = () => cleanup(file);
                backdrop.addEventListener('click', (e) => { if (e.target === backdrop) cleanup(null); });

                backdrop.querySelector('#snCropApply').onclick = () => {
                    const outW = isBanner ? 1280 : 512;
                    const outH = isBanner ? 492 : 512;
                    const outCv = document.createElement('canvas');
                    outCv.width = outW;
                    outCv.height = outH;
                    const octx = outCv.getContext('2d');
                    const effScale = minScale * zoom;
                    const srcW = frameW / effScale;
                    const srcH = frameH / effScale;
                    const srcX = (img.naturalWidth - srcW) / 2 - (offX / effScale);
                    const srcY = (img.naturalHeight - srcH) / 2 - (offY / effScale);
                    octx.imageSmoothingEnabled = true;
                    octx.imageSmoothingQuality = 'high';
                    octx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, outW, outH);
                    outCv.toBlob((blob) => {
                        if (!blob) { cleanup(file); return; }
                        const base = (file.name || (isBanner ? 'banner' : 'avatar')).replace(/\.[^.]+$/, '');
                        cleanup(new File([blob], `${base}_cropped.png`, { type: 'image/png' }));
                    }, 'image/png', 0.92);
                };

                draw();
            };
            img.src = url;
        });
    }

    return { cropFile };
})();
