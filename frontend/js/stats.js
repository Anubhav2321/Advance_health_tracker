// ==========================================
// BioNexus: Health Analytics (Stats Page)
// ==========================================

document.addEventListener('DOMContentLoaded', async () => {

    const currentToken = localStorage.getItem('bionexus_token');
    if (!currentToken) { window.location.href = '/login'; return; }

    let userEmail = "";
    try {
        const payload = JSON.parse(atob(currentToken.split('.')[1]));
        if (payload.sub) userEmail = payload.sub;
    } catch (e) { window.location.href = '/login'; return; }

    const rootStyles = getComputedStyle(document.documentElement);
    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    const accentHex = rootStyles.getPropertyValue('--accent-color').trim() || '#06b6d4';
    const accentTextHex = rootStyles.getPropertyValue('--accent-text').trim() || accentHex;
    const tickColor = rootStyles.getPropertyValue('--text-secondary').trim() || '#98a2b3';
    const gridColor = isLight ? 'rgba(15, 23, 42, 0.06)' : 'rgba(255, 255, 255, 0.06)';
    const tooltipBg = isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(20, 24, 34, 0.94)';
    const tooltipText = isLight ? '#0f172a' : '#f4f6fa';
    const tooltipBorder = isLight ? 'rgba(15, 23, 42, 0.10)' : 'rgba(255, 255, 255, 0.14)';

    function parseRGB(hex) {
        const clean = hex.replace('#', '');
        const r = parseInt(clean.slice(0, 2), 16) || 6;
        const g = parseInt(clean.slice(2, 4), 16) || 182;
        const b = parseInt(clean.slice(4, 6), 16) || 212;
        return { r, g, b };
    }
    const accentRGB = parseRGB(accentTextHex);

    const hasChartLib = typeof Chart !== 'undefined';
    if (hasChartLib) {
        Chart.defaults.color = tickColor;
        Chart.defaults.font.family = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', sans-serif";
    }

    function createGradient(ctx, r, g, b) {
        const grad = ctx.createLinearGradient(0, 0, 0, 200);
        grad.addColorStop(0, `rgba(${r},${g},${b}, 0.30)`);
        grad.addColorStop(1, `rgba(${r},${g},${b}, 0.01)`);
        return grad;
    }

    const commonOptions = {
        responsive: true,
        maintainAspectRatio: false,
        devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
        animation: { duration: 360 },
        plugins: {
            legend: { display: false },
            tooltip: {
                backgroundColor: tooltipBg,
                titleColor: tooltipText,
                bodyColor: tooltipText,
                borderColor: tooltipBorder,
                borderWidth: 1,
                padding: 10,
                cornerRadius: 10,
                displayColors: false
            }
        },
        scales: {
            y: {
                beginAtZero: true,
                grid: { color: gridColor },
                border: { display: false },
                ticks: { color: tickColor, font: { size: 11 } }
            },
            x: {
                grid: { display: false },
                border: { display: false },
                ticks: { color: tickColor, font: { size: 10 }, maxTicksLimit: 10 }
            }
        }
    };

    const chartInstances = {};

    function destroyCharts() {
        Object.values(chartInstances).forEach(ch => ch && ch.destroy());
    }

    async function loadStats(days = 7) {
        try {
            const res = await fetch(`/api/stats/weekly/${userEmail}?days=${days}`);
            const data = await res.json();

            if (data.status === "success") {
                const labels = data.labels;
                const charts = data.charts;
                const summary = data.summary;

                document.getElementById('ui-streak').innerHTML = `${summary.active_streak} <i class="fa-solid fa-fire" style="color: var(--accent-red); font-size: 0.95rem;"></i>`;
                const avgCalEl = document.getElementById('ui-avg-cal');
                const workoutsEl = document.getElementById('ui-total-workouts');
                const avgSleepEl = document.getElementById('ui-avg-sleep');
                if (window.BioNexusMotion && window.BioNexusMotion.animateNumber) {
                    window.BioNexusMotion.animateNumber(avgCalEl, Number(summary.avg_calories) || 0);
                    window.BioNexusMotion.animateNumber(workoutsEl, Number(summary.total_workouts) || 0);
                    window.BioNexusMotion.animateNumber(avgSleepEl, Number(summary.avg_sleep) || 0, {
                        decimals: (Number(summary.avg_sleep) || 0) % 1 === 0 ? 0 : 1
                    });
                } else {
                    avgCalEl.innerText = summary.avg_calories;
                    workoutsEl.innerText = summary.total_workouts;
                    avgSleepEl.innerText = summary.avg_sleep;
                }

                const highlightsStrip = document.getElementById('highlights-strip');
                if (highlightsStrip) {
                    const chips = [];
                    if (summary.total_water !== undefined) {
                        chips.push(`<div class="highlight-chip"><i class="fa-solid fa-droplet"></i> Total Water: <strong>${summary.total_water} L</strong></div>`);
                    }
                    if (summary.best_day) {
                        chips.push(`<div class="highlight-chip"><i class="fa-solid fa-award"></i> Peak Calorie Day: <strong>${summary.best_day}</strong></div>`);
                    }
                    chips.push(`<div class="highlight-chip"><i class="fa-solid fa-calendar-days"></i> Window: <strong>Last ${days} Days</strong></div>`);
                    highlightsStrip.innerHTML = chips.join('');
                }

                if (!hasChartLib) {
                    document.querySelectorAll('.chart-canvas-wrap').forEach(wrap => {
                        wrap.innerHTML = '<div style="height:100%;display:flex;align-items:center;justify-content:center;color:var(--text-tertiary);font-size:0.84rem;">Charts unavailable offline.</div>';
                    });
                } else {
                    destroyCharts();

                    const calCtx = document.getElementById('calorieChart').getContext('2d');
                    chartInstances.cal = new Chart(calCtx, {
                        type: 'line',
                        data: {
                            labels,
                            datasets: [{
                                label: 'Calories',
                                data: charts.calories,
                                borderColor: accentTextHex,
                                backgroundColor: createGradient(calCtx, accentRGB.r, accentRGB.g, accentRGB.b),
                                fill: true, tension: 0.38, pointRadius: days > 14 ? 2 : 4, pointBackgroundColor: accentTextHex, borderWidth: 2
                            }]
                        },
                        options: commonOptions
                    });

                    const volCtx = document.getElementById('volumeChart').getContext('2d');
                    chartInstances.vol = new Chart(volCtx, {
                        type: 'bar',
                        data: {
                            labels,
                            datasets: [{
                                label: 'Volume (Kg)',
                                data: charts.volume,
                                backgroundColor: 'rgba(168, 85, 247, 0.55)',
                                borderColor: '#a855f7', borderWidth: 1, borderRadius: 5
                            }]
                        },
                        options: commonOptions
                    });

                    const stepsCtx = document.getElementById('stepsChart').getContext('2d');
                    chartInstances.steps = new Chart(stepsCtx, {
                        type: 'line',
                        data: {
                            labels,
                            datasets: [{
                                label: 'Steps',
                                data: charts.steps,
                                borderColor: '#22c55e',
                                backgroundColor: createGradient(stepsCtx, 34, 197, 94),
                                fill: true, tension: 0.38, pointRadius: days > 14 ? 2 : 4, pointBackgroundColor: '#22c55e', borderWidth: 2
                            }]
                        },
                        options: commonOptions
                    });

                    const sleepCtx = document.getElementById('sleepChart').getContext('2d');
                    chartInstances.sleep = new Chart(sleepCtx, {
                        type: 'bar',
                        data: {
                            labels,
                            datasets: [{
                                label: 'Sleep (hrs)',
                                data: charts.sleep,
                                backgroundColor: 'rgba(192, 132, 252, 0.5)',
                                borderColor: '#c084fc', borderWidth: 1, borderRadius: 5
                            }]
                        },
                        options: commonOptions
                    });

                    const waterCtx = document.getElementById('waterChart').getContext('2d');
                    chartInstances.water = new Chart(waterCtx, {
                        type: 'bar',
                        data: {
                            labels,
                            datasets: [{
                                label: 'Water (L)',
                                data: charts.water,
                                backgroundColor: 'rgba(56, 189, 248, 0.5)',
                                borderColor: '#38bdf8', borderWidth: 1, borderRadius: 5
                            }]
                        },
                        options: commonOptions
                    });

                    const carbsCtx = document.getElementById('carbsChart').getContext('2d');
                    chartInstances.carbs = new Chart(carbsCtx, {
                        type: 'line',
                        data: {
                            labels,
                            datasets: [{
                                label: 'Carbs (g)',
                                data: charts.carbs || [],
                                borderColor: '#fb923c',
                                backgroundColor: createGradient(carbsCtx, 251, 146, 60),
                                fill: true, tension: 0.38, pointRadius: days > 14 ? 2 : 4, pointBackgroundColor: '#fb923c', borderWidth: 2
                            }]
                        },
                        options: commonOptions
                    });

                    const proteinCtx = document.getElementById('proteinChart').getContext('2d');
                    chartInstances.protein = new Chart(proteinCtx, {
                        type: 'bar',
                        data: {
                            labels,
                            datasets: [{
                                label: 'Protein (g)',
                                data: charts.protein || [],
                                backgroundColor: 'rgba(244, 114, 182, 0.5)',
                                borderColor: '#f472b6', borderWidth: 1, borderRadius: 5
                            }]
                        },
                        options: commonOptions
                    });

                    const fatsCtx = document.getElementById('fatsChart').getContext('2d');
                    chartInstances.fats = new Chart(fatsCtx, {
                        type: 'bar',
                        data: {
                            labels,
                            datasets: [{
                                label: 'Fats (g)',
                                data: charts.fats || [],
                                backgroundColor: 'rgba(251, 191, 36, 0.5)',
                                borderColor: '#fbbf24', borderWidth: 1, borderRadius: 5
                            }]
                        },
                        options: commonOptions
                    });
                }

                document.getElementById('loading-spinner').style.display = 'none';
                document.getElementById('stats-content').style.display = 'flex';
                const now = new Date();
                document.getElementById('stats-refresh-time').innerText = `Last updated: ${now.toLocaleTimeString()}`;
            }
        } catch (error) {
            console.error('Stats fetch error:', error);
            document.getElementById('loading-spinner').innerHTML = '<i class="fa-solid fa-exclamation-triangle"></i> Failed to load analytics';
        }
    }

    document.querySelectorAll('.range-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.range-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            loadStats(parseInt(btn.dataset.days, 10) || 7);
        });
    });

    loadStats(7);
});
