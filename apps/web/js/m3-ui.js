/* ============================================================
   ZAYNORA Material Design 3 UI Helpers:
   Ink Ripples, Portal M3Select Menu, Animated Modals, Toasts
   ============================================================ */

(function () {
    const modalCloseHooks = new Map();
    const openSelects = new Set();

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // Delegated Material Ink Ripple on interactive controls
    document.addEventListener('pointerdown', (e) => {
        const target = e.target.closest('.m3-btn, .m3-nav-item, .m3-chip, .m3-icon-btn, .m3-select-trigger');
        if (!target) return;
        const rect = target.getBoundingClientRect();
        const size = Math.max(rect.width, rect.height);
        const ink = document.createElement('span');
        ink.className = 'm3-ripple-ink';
        ink.style.width = ink.style.height = `${size}px`;
        ink.style.left = `${e.clientX - rect.left - size / 2}px`;
        ink.style.top = `${e.clientY - rect.top - size / 2}px`;
        target.appendChild(ink);
        setTimeout(() => ink.remove(), 550);
    });

    // Global click-outside & Escape handler
    document.addEventListener('click', (e) => {
        openSelects.forEach((inst) => {
            const inTrigger = inst.root.contains(e.target);
            const inMenu = inst.menuEl && inst.menuEl.contains(e.target);
            if (!inTrigger && !inMenu) inst.close();
        });
    });

    window.addEventListener('resize', () => {
        openSelects.forEach((inst) => inst.close());
    });

    document.addEventListener('scroll', (e) => {
        openSelects.forEach((inst) => {
            if (inst.menuEl && inst.menuEl.contains(e.target)) return;
            inst.close();
        });
    }, true);

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            openSelects.forEach((inst) => inst.close());
            const openModalEl = Array.from(document.querySelectorAll('.m3-modal-backdrop.is-open')).pop();
            if (openModalEl) closeModal(openModalEl.id);
        }
    });

    class M3Select {
        constructor(mountEl, config) {
            this.mountEl = mountEl;
            this.options = config.options || [];
            this.value = config.value ?? (this.options[0] ? this.options[0].value : '');
            this.compact = Boolean(config.compact);
            this.alignRight = Boolean(config.alignRight);
            this.preferUp = Boolean(config.preferUp);
            this.onChange = config.onChange || (() => {});

            this.root = document.createElement('div');
            this.root.className = `m3-select ${this.compact ? 'compact' : ''}`.trim();
            this.menuEl = null;
            this.mountEl.innerHTML = '';
            this.mountEl.appendChild(this.root);
            this.render();
        }

        setOptions(options, newValue) {
            this.options = options || [];
            if (newValue !== undefined) this.value = newValue;
            this.close();
            this.render();
        }

        setValue(val) {
            this.value = val;
            this.render();
        }

        getSelected() {
            return this.options.find((o) => o.value === this.value) || this.options[0] || { value: '', label: 'Seçiniz' };
        }

        toggle() {
            if (this.menuEl) {
                this.close();
            } else {
                openSelects.forEach((inst) => {
                    if (inst !== this) inst.close();
                });
                this.openPortalMenu();
            }
        }

        openPortalMenu() {
            const trigger = this.root.querySelector('.m3-select-trigger');
            if (!trigger) return;
            const rect = trigger.getBoundingClientRect();
            const cur = this.getSelected();

            const menu = document.createElement('div');
            menu.className = 'm3-select-menu-portal';
            menu.setAttribute('role', 'listbox');
            menu.innerHTML = this.options.map((opt) => `
                <button type="button" class="m3-select-option ${opt.value === cur.value ? 'selected' : ''}" data-val="${escapeHtml(opt.value)}">
                    ${this.renderLeading(opt)}
                    <span class="m3-opt-texts">
                        <span class="m3-opt-label">${escapeHtml(opt.label)}</span>
                        ${opt.subtitle ? `<span class="m3-opt-sub">${escapeHtml(opt.subtitle)}</span>` : ''}
                    </span>
                    <span class="ms-icon m3-opt-check">check</span>
                </button>
            `).join('');

            menu.style.visibility = 'hidden';
            menu.style.minWidth = `${Math.max(rect.width, 200)}px`;
            document.body.appendChild(menu);

            const menuRect = menu.getBoundingClientRect();
            const spaceBelow = window.innerHeight - rect.bottom - 10;
            const spaceAbove = rect.top - 10;
            const openUp = (this.preferUp && spaceAbove >= 120) || (spaceBelow < menuRect.height && spaceAbove > spaceBelow);

            let top = openUp
                ? Math.max(10, rect.top - menuRect.height - 6)
                : Math.min(window.innerHeight - menuRect.height - 10, rect.bottom + 6);

            let left = this.alignRight ? (rect.right - menuRect.width) : rect.left;
            left = Math.max(10, Math.min(left, window.innerWidth - menuRect.width - 10));

            menu.style.top = `${top}px`;
            menu.style.left = `${left}px`;
            menu.style.transformOrigin = openUp ? 'bottom center' : 'top center';
            menu.style.visibility = 'visible';

            requestAnimationFrame(() => {
                menu.classList.add('open');
            });

            menu.querySelectorAll('.m3-select-option').forEach((btn) => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const nextVal = btn.dataset.val;
                    this.value = nextVal;
                    this.close();
                    this.render();
                    this.onChange(nextVal);
                });
            });

            this.menuEl = menu;
            this.root.classList.add('open');
            openSelects.add(this);
        }

        close() {
            this.root.classList.remove('open');
            openSelects.delete(this);
            if (this.menuEl) {
                const m = this.menuEl;
                this.menuEl = null;
                m.classList.remove('open');
                setTimeout(() => m.remove(), 170);
            }
        }

        renderLeading(opt) {
            if (opt.dotColor) {
                return `<span class="status-dot-sm" style="background:${escapeHtml(opt.dotColor)}"></span>`;
            }
            if (opt.icon) {
                return `<span class="ms-icon">${escapeHtml(opt.icon)}</span>`;
            }
            return '';
        }

        render() {
            const cur = this.getSelected();
            this.root.innerHTML = `
                <button type="button" class="m3-select-trigger" aria-haspopup="listbox">
                    <span class="m3-select-value">
                        ${this.renderLeading(cur)}
                        <span>${escapeHtml(cur.label)}</span>
                    </span>
                    <span class="ms-icon m3-select-chevron">expand_more</span>
                </button>
            `;
            const trigger = this.root.querySelector('.m3-select-trigger');
            trigger.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggle();
            });
        }
    }

    function onModalClose(id, fn) {
        modalCloseHooks.set(id, fn);
    }

    function openModal(id) {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.remove('is-closing');
        el.style.display = 'grid';
        requestAnimationFrame(() => {
            el.classList.add('is-open');
        });
    }

    function closeModal(id) {
        openSelects.forEach((inst) => inst.close());
        const el = document.getElementById(id);
        if (!el || !el.classList.contains('is-open')) return;
        el.classList.remove('is-open');
        el.classList.add('is-closing');
        setTimeout(() => {
            el.classList.remove('is-closing');
            el.style.display = 'none';
            const hook = modalCloseHooks.get(id);
            if (hook) hook();
        }, 230);
    }

    function showToast({ title, body, icon, avatarHtml, badge, onClick, duration = 4200 }) {
        const host = document.getElementById('toastHost');
        if (!host) return;
        const el = document.createElement('div');
        el.className = 'm3-toast';
        el.innerHTML = `
            ${avatarHtml || `<span class="ms-icon" style="color:var(--md-primary)">${escapeHtml(icon || 'notifications')}</span>`}
            <div class="toast-copy">
                <div class="toast-title">
                    <span>${escapeHtml(title)}</span>
                    ${badge ? `<span class="unread-badge">${escapeHtml(badge)}</span>` : ''}
                </div>
                ${body ? `<div class="toast-body">${escapeHtml(body)}</div>` : ''}
            </div>
        `;
        const dismiss = () => {
            el.classList.add('out');
            setTimeout(() => el.remove(), 220);
        };
        el.addEventListener('click', () => {
            if (onClick) onClick();
            dismiss();
        });
        host.appendChild(el);
        setTimeout(dismiss, duration);
    }

    window.M3UI = {
        escapeHtml,
        M3Select,
        openModal,
        closeModal,
        onModalClose,
        showToast
    };
})();
