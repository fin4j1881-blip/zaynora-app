/* ZAYNORA — En Sol Sunucu Çubuğu Sürükle-Bırak Sıralama ve Klasör Sistemi */
window.ZaynoraServerFolders = (() => {
    'use strict';

    const FOLDER_COLORS = ['#5865F2', '#7C9BFF', '#10B981', '#F59E0B', '#EC4899', '#A855F7', '#EF4444', '#0EA5E9'];
    const STORAGE_KEY = 'zaynora_rail_layout';
    const esc = (s) => M3UI.escapeHtml(s);

    const fState = {
        layout: [],
        drag: null, // { commId, fromFolderId }
        saveTimer: 0,
        editFolderId: ''
    };

    function parseSavedLayout() {
        const raw = window.App.state.me?.rail_layout || localStorage.getItem(STORAGE_KEY) || '';
        if (!raw) return [];
        try {
            const arr = JSON.parse(raw);
            return Array.isArray(arr) ? arr : [];
        } catch (_) {
            return [];
        }
    }

    function syncLayoutWithMine(mine) {
        const mineMap = new Map((mine || []).map((c) => [c.public_id, c]));
        let saved = fState.layout.length ? fState.layout : parseSavedLayout();
        const used = new Set();
        const next = [];

        for (const node of saved) {
            if (!node || typeof node !== 'object') continue;
            if (node.type === 'comm' && mineMap.has(node.id) && !used.has(node.id)) {
                used.add(node.id);
                next.push({ type: 'comm', id: node.id });
            } else if (node.type === 'folder' && Array.isArray(node.items)) {
                const items = node.items.filter((cid) => mineMap.has(cid) && !used.has(cid));
                items.forEach((cid) => used.add(cid));
                if (items.length >= 2) {
                    next.push({
                        type: 'folder',
                        id: node.id || ('fld_' + Math.random().toString(36).slice(2, 8)),
                        name: node.name || 'Klasör',
                        color: node.color || '#5865F2',
                        open: node.open !== false,
                        items
                    });
                } else if (items.length === 1) {
                    next.push({ type: 'comm', id: items[0] });
                }
            }
        }
        for (const c of mine || []) {
            if (!used.has(c.public_id)) {
                used.add(c.public_id);
                next.push({ type: 'comm', id: c.public_id });
            }
        }
        fState.layout = next;
        return mineMap;
    }

    function persistLayout() {
        const str = JSON.stringify(fState.layout);
        localStorage.setItem(STORAGE_KEY, str);
        if (window.App.state.me) window.App.state.me.rail_layout = str;
        clearTimeout(fState.saveTimer);
        fState.saveTimer = setTimeout(() => {
            if (!window.App.state.me) return;
            window.App.api('/api/me/rail-layout', {
                method: 'PUT',
                body: JSON.stringify({ layout: fState.layout })
            }).catch(() => {});
        }, 350);
    }

    function removeCommFromLayout(commId) {
        const cleaned = [];
        for (const node of fState.layout) {
            if (node.type === 'comm') {
                if (node.id !== commId) cleaned.push(node);
            } else if (node.type === 'folder') {
                node.items = node.items.filter((id) => id !== commId);
                if (node.items.length >= 2) cleaned.push(node);
                else if (node.items.length === 1) cleaned.push({ type: 'comm', id: node.items[0] });
            }
        }
        fState.layout = cleaned;
    }

    function renderCommButton(c, activePubId, folderId = '') {
        return `
            <button type="button"
                    class="sb-comm-item ${c.public_id === activePubId ? 'active' : ''}"
                    draggable="true"
                    data-comm-id="${esc(c.public_id)}"
                    data-folder-id="${esc(folderId)}"
                    data-discover="${c.discover_status === 'approved' ? '1' : '0'}"
                    data-tooltip="${esc(c.name)}"
                    onclick="ZaynoraCommunities.openCommunity('${esc(c.public_id)}')"
                    oncontextmenu="ZaynoraCommunityAdmin.openCommunityContextMenu(event, '${esc(c.public_id)}')">
                <div class="sb-comm-emblem" style="background:${c.icon_color === 'transparent' ? 'transparent' : esc(c.icon_color || '#5B76E8')};">
                    ${c.icon_url ? `<img src="${esc(c.icon_url)}" alt="">` : esc((c.name || '?')[0].toUpperCase())}
                </div>
            </button>`;
    }

    function renderSidebarRail() {
        const rail = document.getElementById('sidebarCommunitiesRail');
        if (!rail) return;
        const me = window.App.state.me;
        const mine = me ? (window.ZaynoraCommunities?.state?.mine || []) : [];
        const activePubId = window.App.state.view === 'community-detail'
            ? (window.ZaynoraCommunities?.state?.activeDetail?.community?.public_id || '') : '';

        if (!me) {
            rail.innerHTML = `
                <button type="button" class="sb-comm-action-btn" data-tooltip="Topluluk Kur" onclick="ZaynoraCommunities.openCreateModal()"><span class="ms-icon">add</span></button>
                <button type="button" class="sb-comm-action-btn" data-tooltip="Toplulukları Keşfet" onclick="App.navigate('communities')"><span class="ms-icon">explore</span></button>`;
            return;
        }

        const mineMap = syncLayoutWithMine(mine);
        const nodesHtml = fState.layout.map((node) => {
            if (node.type === 'comm') {
                const c = mineMap.get(node.id);
                return c ? renderCommButton(c, activePubId, '') : '';
            }
            const children = node.items.map((cid) => mineMap.get(cid)).filter(Boolean);
            if (!children.length) return '';
            const mini = children.slice(0, 4).map((c) => `
                <span class="rail-folder-mini" style="background:${c.icon_color === 'transparent' ? 'transparent' : esc(c.icon_color || '#5B76E8')};">
                    ${c.icon_url ? `<img src="${esc(c.icon_url)}" alt="">` : esc((c.name || '?')[0].toUpperCase())}
                </span>`).join('');
            return `
                <div class="rail-folder-wrap" data-folder-id="${esc(node.id)}" style="--folder-col:${esc(node.color || '#5865F2')};">
                    <button type="button"
                            class="rail-folder-btn ${node.open ? 'is-open' : ''}"
                            data-tooltip="${esc(node.name)} (${children.length})"
                            onclick="ZaynoraServerFolders.toggleFolder('${esc(node.id)}')"
                            oncontextmenu="ZaynoraServerFolders.openFolderMenu(event, '${esc(node.id)}')">
                        ${node.open ? `<span class="ms-icon" style="color:${esc(node.color || '#5865F2')};">folder_open</span>` : mini}
                    </button>
                    ${node.open ? `<div class="rail-folder-children">${children.map((c) => renderCommButton(c, activePubId, node.id)).join('')}</div>` : ''}
                </div>`;
        }).join('');

        rail.innerHTML = `
            ${nodesHtml}
            <button type="button" class="sb-comm-action-btn" data-tooltip="Topluluk Kur / Katıl" onclick="ZaynoraCommunities.openCreateModal()">
                <span class="ms-icon">add</span>
            </button>
            <button type="button" class="sb-comm-action-btn" data-tooltip="Toplulukları Keşfet" onclick="App.navigate('communities')">
                <span class="ms-icon">explore</span>
            </button>`;

        bindRailDnd(rail);
        window.ZaynoraEmbeds?.applyRailMentionBadges?.();
    }

    function clearRailDropMarks(rail) {
        rail.querySelectorAll('.rail-drop-before,.rail-drop-after,.rail-drop-merge').forEach((el) => {
            el.classList.remove('rail-drop-before', 'rail-drop-after', 'rail-drop-merge');
        });
    }

    function bindRailDnd(rail) {
        if (rail.dataset.dndBound === '1') return;
        rail.dataset.dndBound = '1';

        rail.addEventListener('dragstart', (e) => {
            const btn = e.target.closest('.sb-comm-item[data-comm-id]');
            if (!btn) return;
            fState.drag = { commId: btn.dataset.commId, fromFolderId: btn.dataset.folderId || '' };
            e.dataTransfer.effectAllowed = 'move';
        });

        rail.addEventListener('dragend', () => { fState.drag = null; clearRailDropMarks(rail); });

        rail.addEventListener('dragover', (e) => {
            if (!fState.drag) return;
            e.preventDefault();
            clearRailDropMarks(rail);
            const targetBtn = e.target.closest('.sb-comm-item[data-comm-id]');
            const targetFolder = e.target.closest('.rail-folder-wrap[data-folder-id]');
            if (targetBtn && targetBtn.dataset.commId !== fState.drag.commId) {
                const rect = targetBtn.getBoundingClientRect();
                const ratio = (e.clientY - rect.top) / (rect.height || 1);
                if (!targetBtn.dataset.folderId && ratio > 0.25 && ratio < 0.75) {
                    targetBtn.classList.add('rail-drop-merge');
                } else {
                    targetBtn.classList.add(ratio <= 0.5 ? 'rail-drop-before' : 'rail-drop-after');
                }
            } else if (targetFolder) {
                targetFolder.classList.add('rail-drop-merge');
            }
        });

        rail.addEventListener('drop', (e) => {
            if (!fState.drag) return;
            e.preventDefault();
            const drag = fState.drag;
            fState.drag = null;
            clearRailDropMarks(rail);

            const targetBtn = e.target.closest('.sb-comm-item[data-comm-id]');
            const targetFolder = e.target.closest('.rail-folder-wrap[data-folder-id]');

            if (targetBtn && targetBtn.dataset.commId !== drag.commId) {
                const tid = targetBtn.dataset.commId;
                const tFolderId = targetBtn.dataset.folderId || '';
                const rect = targetBtn.getBoundingClientRect();
                const ratio = (e.clientY - rect.top) / (rect.height || 1);

                removeCommFromLayout(drag.commId);

                if (!tFolderId && ratio > 0.25 && ratio < 0.75) {
                    const idx = fState.layout.findIndex((n) => n.type === 'comm' && n.id === tid);
                    if (idx >= 0) {
                        fState.layout.splice(idx, 1, {
                            type: 'folder',
                            id: 'fld_' + Date.now().toString(36),
                            name: 'Yeni Klasör',
                            color: '#5865F2',
                            open: true,
                            items: [tid, drag.commId]
                        });
                    }
                } else if (tFolderId) {
                    const fld = fState.layout.find((n) => n.type === 'folder' && n.id === tFolderId);
                    if (fld) {
                        let idx = fld.items.indexOf(tid);
                        if (ratio > 0.5) idx++;
                        fld.items.splice(Math.max(0, idx), 0, drag.commId);
                    }
                } else {
                    let idx = fState.layout.findIndex((n) => n.type === 'comm' && n.id === tid);
                    if (ratio > 0.5) idx++;
                    fState.layout.splice(Math.max(0, idx), 0, { type: 'comm', id: drag.commId });
                }
            } else if (targetFolder) {
                const fid = targetFolder.dataset.folderId;
                removeCommFromLayout(drag.commId);
                const fld = fState.layout.find((n) => n.type === 'folder' && n.id === fid);
                if (fld) { fld.open = true; fld.items.push(drag.commId); }
            } else {
                removeCommFromLayout(drag.commId);
                fState.layout.push({ type: 'comm', id: drag.commId });
            }

            persistLayout();
            renderSidebarRail();
        });
    }

    function toggleFolder(fid) {
        const fld = fState.layout.find((n) => n.type === 'folder' && n.id === fid);
        if (!fld) return;
        fld.open = !fld.open;
        persistLayout();
        renderSidebarRail();
    }

    function openFolderMenu(ev, fid) {
        ev.preventDefault();
        ev.stopPropagation();
        const fld = fState.layout.find((n) => n.type === 'folder' && n.id === fid);
        if (!fld) return;
        const menu = document.getElementById('commContextMenu');
        if (!menu) return;
        menu.innerHTML = `
            <div class="ctx-head">${esc(fld.name)}</div>
            <button type="button" class="ctx-item" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraServerFolders.openFolderModal('${esc(fid)}')">
                <span class="ms-icon">edit</span><span>Klasörü Özelleştir</span>
            </button>
            <button type="button" class="ctx-item danger" onclick="ZaynoraCommunityAdmin.closeMemberContextMenu();ZaynoraServerFolders.ungroupFolder('${esc(fid)}')">
                <span class="ms-icon">folder_off</span><span>Klasörü Dağıt</span>
            </button>`;
        menu.classList.remove('hidden');
        menu.style.left = `${Math.max(8, Math.min(ev.clientX, window.innerWidth - 220))}px`;
        menu.style.top = `${Math.max(8, Math.min(ev.clientY, window.innerHeight - 160))}px`;
    }

    function ungroupFolder(fid) {
        const idx = fState.layout.findIndex((n) => n.type === 'folder' && n.id === fid);
        if (idx < 0) return;
        const items = fState.layout[idx].items.map((id) => ({ type: 'comm', id }));
        fState.layout.splice(idx, 1, ...items);
        persistLayout();
        renderSidebarRail();
    }

    function openFolderModal(fid) {
        const fld = fState.layout.find((n) => n.type === 'folder' && n.id === fid);
        if (!fld) return;
        fState.editFolderId = fid;
        const dlg = document.getElementById('railFolderDialog');
        if (!dlg) return;
        const renderDlg = () => {
            dlg.innerHTML = `
                <div class="modal-header">
                    <div><h2>Klasörü Özelleştir</h2><p>Klasör adını ve vurgu rengini seç.</p></div>
                    <button class="m3-icon-btn" onclick="M3UI.closeModal('railFolderModal')"><span class="ms-icon">close</span></button>
                </div>
                <label class="m3-field">
                    <span>Klasör Adı</span>
                    <input type="text" id="rfNameInput" class="m3-input" maxlength="32" value="${esc(fld.name)}">
                </label>
                <div class="m3-field">
                    <span>Klasör Rengi</span>
                    <div class="color-dots">
                        ${FOLDER_COLORS.map((col) => `<button type="button" class="color-dot-btn ${fld.color === col ? 'active' : ''}" style="background:${col};" onclick="ZaynoraServerFolders.setModalColor('${col}')"></button>`).join('')}
                    </div>
                </div>
                <div class="modal-footer" style="justify-content:space-between;">
                    <button type="button" class="m3-btn m3-btn-outlined small" style="color:var(--md-dnd);" onclick="M3UI.closeModal('railFolderModal');ZaynoraServerFolders.ungroupFolder('${esc(fid)}')">Klasörü Dağıt</button>
                    <button type="button" class="m3-btn m3-btn-filled" onclick="ZaynoraServerFolders.saveFolderModal()">Kaydet</button>
                </div>`;
        };
        fState._renderDlg = renderDlg;
        renderDlg();
        M3UI.openModal('railFolderModal');
    }

    return {
        getLayout: () => fState.layout,
        renderSidebarRail,
        toggleFolder,
        openFolderMenu,
        ungroupFolder,
        openFolderModal,
        setModalColor: (col) => {
            const fld = fState.layout.find((n) => n.type === 'folder' && n.id === fState.editFolderId);
            if (!fld) return;
            const inp = document.getElementById('rfNameInput');
            if (inp) fld.name = inp.value;
            fld.color = col;
            fState._renderDlg?.();
        },
        saveFolderModal: () => {
            const fld = fState.layout.find((n) => n.type === 'folder' && n.id === fState.editFolderId);
            if (!fld) return;
            const inp = document.getElementById('rfNameInput');
            fld.name = (inp?.value || '').trim() || 'Klasör';
            M3UI.closeModal('railFolderModal');
            persistLayout();
            renderSidebarRail();
        }
    };
})();
