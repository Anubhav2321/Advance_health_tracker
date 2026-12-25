// BioNexus: Theme Loader & Shared Toast Utility (Runs BEFORE paint)
// Must be included in <head> of every page

(function () {
    const root = document.documentElement;

    const accentMap = {
        cyan: {
            hex: '#06b6d4',
            rgb: '6, 182, 212',
            btnBg: '#0891b2',
            btnFg: '#ffffff',
            darkText: '#22d3ee',
            lightText: '#0e7490',
            name: 'Ocean Cyan'
        },
        purple: {
            hex: '#a855f7',
            rgb: '168, 85, 247',
            btnBg: '#7c3aed',
            btnFg: '#ffffff',
            darkText: '#c084fc',
            lightText: '#6d28d9',
            name: 'Iris Purple'
        },
        green: {
            hex: '#22c55e',
            rgb: '34, 197, 94',
            btnBg: '#16a34a',
            btnFg: '#ffffff',
            darkText: '#4ade80',
            lightText: '#15803d',
            name: 'Vitality Green'
        },
        orange: {
            hex: '#f97316',
            rgb: '249, 115, 22',
            btnBg: '#ea580c',
            btnFg: '#ffffff',
            darkText: '#fb923c',
            lightText: '#c2410c',
            name: 'Solar Orange'
        },
        pink: {
            hex: '#ec4899',
            rgb: '236, 72, 153',
            btnBg: '#db2777',
            btnFg: '#ffffff',
            darkText: '#f472b6',
            lightText: '#be185d',
            name: 'Coral Rose'
        },
        blue: {
            hex: '#3b82f6',
            rgb: '59, 130, 246',
            btnBg: '#2563eb',
            btnFg: '#ffffff',
            darkText: '#60a5fa',
            lightText: '#1d4ed8',
            name: 'Sapphire Blue'
        }
    };

    function resolveEffectiveMode(mode) {
        if (mode === 'system') {
            return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
        }
        return mode === 'light' ? 'light' : 'dark';
    }

    function applyThemeTokens(accentKey, modeKey) {
        const effectiveMode = resolveEffectiveMode(modeKey);
        const accent = accentMap[accentKey] || accentMap.cyan;

        root.setAttribute('data-theme', effectiveMode);
        root.style.setProperty('--accent-color', accent.hex);
        root.style.setProperty('--accent-rgb', accent.rgb);
        root.style.setProperty('--accent-btn-bg', accent.btnBg);
        root.style.setProperty('--accent-btn-fg', accent.btnFg);
        root.style.setProperty('--accent-text', effectiveMode === 'light' ? accent.lightText : accent.darkText);
    }

    const savedMode = localStorage.getItem('bionexus_theme_mode') || 'dark';
    const savedAccent = localStorage.getItem('bionexus_theme_accent') || 'cyan';
    applyThemeTokens(savedAccent, savedMode);

    const mediaQuery = window.matchMedia('(prefers-color-scheme: light)');
    const onSystemChange = function () {
        const activeMode = localStorage.getItem('bionexus_theme_mode') || 'dark';
        const activeAccent = localStorage.getItem('bionexus_theme_accent') || 'cyan';
        if (activeMode === 'system') {
            applyThemeTokens(activeAccent, 'system');
        }
    };
    if (mediaQuery.addEventListener) {
        mediaQuery.addEventListener('change', onSystemChange);
    }

    function showToast(message, type) {
        if (!document.body) return;
        let container = document.getElementById('bn-toast-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'bn-toast-container';
            container.className = 'bn-toast-container';
            document.body.appendChild(container);
        }
        const toast = document.createElement('div');
        toast.className = 'bn-toast ' + (type || 'info');
        const iconMap = {
            success: 'fa-circle-check',
            error: 'fa-circle-exclamation',
            warning: 'fa-triangle-exclamation',
            info: 'fa-circle-info'
        };
        const icon = iconMap[type] || iconMap.info;
        toast.innerHTML = '<i class="fa-solid ' + icon + '"></i><span></span>';
        toast.querySelector('span').textContent = message;
        container.appendChild(toast);
        requestAnimationFrame(() => toast.classList.add('show'));
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 260);
        }, 2800);
    }

    function animateNumber(el, targetValue, options) {
        if (!el) return;
        const opts = options || {};
        const duration = typeof opts.duration === 'number' ? opts.duration : 420;
        const decimals = typeof opts.decimals === 'number' ? opts.decimals : 0;
        const suffix = opts.suffix || '';
        const prefix = opts.prefix || '';
        const formatLocale = opts.locale !== false;
        const end = Number(targetValue);
        if (!Number.isFinite(end)) return;

        const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const formatOut = (val) => {
            const fixed = decimals > 0 ? Number(val.toFixed(decimals)) : Math.round(val);
            const str = formatLocale
                ? fixed.toLocaleString(undefined, decimals > 0 ? { minimumFractionDigits: decimals, maximumFractionDigits: decimals } : undefined)
                : (decimals > 0 ? fixed.toFixed(decimals) : String(fixed));
            return prefix + str + suffix;
        };

        if (prefersReduced) {
            el.textContent = formatOut(end);
            el.dataset.bnVal = String(end);
            return;
        }

        const startAttr = parseFloat(el.dataset.bnVal);
        const start = Number.isFinite(startAttr) ? startAttr : 0;
        el.dataset.bnVal = String(end);

        if (el._bnAnimRaf) cancelAnimationFrame(el._bnAnimRaf);
        const startTime = performance.now();

        function step(now) {
            const elapsed = now - startTime;
            const t = Math.min(elapsed / duration, 1);
            // Smooth iOS cubic deceleration curve
            const eased = 1 - Math.pow(1 - t, 3);
            const current = start + (end - start) * eased;
            el.textContent = formatOut(current);
            if (t < 1) {
                el._bnAnimRaf = requestAnimationFrame(step);
            } else {
                el.textContent = formatOut(end);
                el._bnAnimRaf = null;
            }
        }
        el._bnAnimRaf = requestAnimationFrame(step);
    }

    function initAmbientAndGlint() {
        if (!document.body) return;

        // Ambient liquid depth orbs behind frosted glass surfaces
        if (!document.querySelector('.bn-ambient-canvas')) {
            const canvas = document.createElement('div');
            canvas.className = 'bn-ambient-canvas';
            canvas.setAttribute('aria-hidden', 'true');
            canvas.innerHTML = '<div class="bn-orb bn-orb-1"></div><div class="bn-orb bn-orb-2"></div><div class="bn-orb bn-orb-3"></div>';
            document.body.prepend(canvas);
        }

        // Pointer specular sheen tracking strictly on fine-pointer desktop devices
        if (window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
            let activeCard = null;
            let rafId = null;
            let lastX = 0;
            let lastY = 0;

            document.addEventListener('pointermove', (e) => {
                const target = e.target.closest('.bn-glass-glint');
                if (!target) {
                    activeCard = null;
                    return;
                }
                activeCard = target;
                lastX = e.clientX;
                lastY = e.clientY;
                if (!rafId) {
                    rafId = requestAnimationFrame(() => {
                        rafId = null;
                        if (!activeCard) return;
                        const rect = activeCard.getBoundingClientRect();
                        activeCard.style.setProperty('--mx', (lastX - rect.left) + 'px');
                        activeCard.style.setProperty('--my', (lastY - rect.top) + 'px');
                    });
                }
            }, { passive: true });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initAmbientAndGlint);
    } else {
        initAmbientAndGlint();
    }

    window.BioNexusTheme = {
        accentMap: accentMap,
        apply: applyThemeTokens,
        resolveEffectiveMode: resolveEffectiveMode
    };
    window.BioNexusMotion = {
        animateNumber: animateNumber
    };
    window.showToast = showToast;
})();
