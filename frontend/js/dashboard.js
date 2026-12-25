// ==========================================
// BioNexus: Main Dashboard UI + Data Engine
// ==========================================

function parseJwt(token) {
    try {
        let base64Url = token.split('.')[1];
        let base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        while (base64.length % 4) { base64 += '='; }
        let jsonPayload = decodeURIComponent(window.atob(base64).split('').map(function (c) {
            return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
        }).join(''));
        return JSON.parse(jsonPayload);
    } catch (e) {
        return null;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const urlParams = new URLSearchParams(window.location.search);
    const tokenFromUrl = urlParams.get('token');
    const shouldOpenLogModal = urlParams.get('log') === '1';

    if (tokenFromUrl || shouldOpenLogModal) {
        if (tokenFromUrl) localStorage.setItem('bionexus_token', tokenFromUrl);
        window.history.replaceState({}, document.title, window.location.pathname);
    }

    const currentToken = localStorage.getItem('bionexus_token');
    if (!currentToken) {
        window.location.href = '/login';
        return;
    }

    let userEmail = "";
    let userName = "User";

    const payload = parseJwt(currentToken);
    if (!payload || !payload.sub) {
        localStorage.removeItem('bionexus_token');
        window.location.href = '/login';
        return;
    }

    userEmail = payload.sub;
    if (payload.name) userName = payload.name;

    const greetingNameElement = document.getElementById('user-greeting-name');
    if (greetingNameElement) greetingNameElement.innerText = userName.split(' ')[0];

    const profileInitial = document.getElementById('profile-initial');
    if (profileInitial && userName) profileInitial.innerText = userName.charAt(0).toUpperCase();

    const dateEl = document.getElementById('current-date');
    if (dateEl) {
        const now = new Date();
        dateEl.innerText = now.toLocaleDateString('en-US', {
            weekday: 'long', month: 'long', day: 'numeric'
        });
    }

    // Track latest daily health log so modal & quick increments never wipe existing values
    let latestHealthLog = {
        calories: 0,
        water_liters: 0,
        sleep_hours: 0,
        steps: 0,
        mood: '',
        energy_level: 0,
        weight_kg: 0,
        heart_rate: 0,
        notes: ''
    };

    const RING_CIRCUMFERENCE = 2 * Math.PI * 50;
    const INNER_RING_CIRCUMFERENCE = 2 * Math.PI * 39;
    const calorieRing = document.getElementById('calorie-ring');
    const hydrationRing = document.getElementById('hydration-ring');

    function setCalorieRing(percent) {
        if (!calorieRing) return;
        const clampedPercent = Math.min(Math.max(percent, 0), 100);
        const offset = RING_CIRCUMFERENCE - (RING_CIRCUMFERENCE * clampedPercent / 100);
        calorieRing.style.strokeDashoffset = offset;
    }

    function setHydrationRing(percent) {
        if (!hydrationRing) return;
        const clampedPercent = Math.min(Math.max(percent, 0), 100);
        const offset = INNER_RING_CIRCUMFERENCE - (INNER_RING_CIRCUMFERENCE * clampedPercent / 100);
        hydrationRing.style.strokeDashoffset = offset;
    }

    function renderCheckinBadges(log) {
        const row = document.getElementById('checkin-badges-row');
        if (!row) return;
        const items = [];
        if (log.mood) items.push(`<div class="checkin-pill js-open-detailed"><i class="fa-regular fa-face-smile"></i> Mood: <strong>${log.mood}</strong></div>`);
        if (log.energy_level) items.push(`<div class="checkin-pill js-open-detailed"><i class="fa-solid fa-bolt"></i> Energy: <strong>${log.energy_level}/5</strong></div>`);
        if (log.heart_rate > 0) items.push(`<div class="checkin-pill js-open-detailed"><i class="fa-solid fa-heart-pulse"></i> HR: <strong>${log.heart_rate} bpm</strong></div>`);
        if (log.weight_kg > 0) items.push(`<div class="checkin-pill js-open-detailed"><i class="fa-solid fa-weight-scale"></i> Weight: <strong>${log.weight_kg} kg</strong></div>`);

        row.innerHTML = items.join('');
        row.classList.toggle('visible', items.length > 0);
        row.querySelectorAll('.js-open-detailed').forEach(el => {
            el.addEventListener('click', () => openLogModal('detailed'));
        });
    }

    async function loadDashboardData() {
        try {
            const today = new Date().toISOString().split('T')[0];

            const [profileRes, logRes, dietRes] = await Promise.all([
                fetch(`/api/profile/${userEmail}`),
                fetch(`/api/health-log/${userEmail}?target_date=${today}`),
                fetch(`/api/diet/today/${userEmail}`)
            ]);

            const profileResult = await profileRes.json();
            const logResult = await logRes.json();
            const dietResult = await dietRes.json();

            let targetCalories = 2000;
            let targetProtein = 0, targetCarbs = 0, targetFats = 0, targetWater = 0;

            if (profileResult.status === "success" && profileResult.data) {
                const profile = profileResult.data;

                targetCalories = profile.target_calories || 2000;
                targetProtein = profile.target_protein_g || 0;
                targetCarbs = profile.target_carbs_g || 0;
                targetFats = profile.target_fats_g || 0;
                targetWater = profile.target_water_l || 0;

                const goalBadge = document.getElementById('ui-goal-badge');
                if (goalBadge && profile.goal) {
                    goalBadge.innerText = profile.goal.replace('_', ' ');
                }

                const profileBtn = document.getElementById('profile-btn');
                if (profile.profile_image && profile.profile_image.trim() !== "") {
                    let highResImg = profile.profile_image;
                    if (highResImg.includes('googleusercontent.com')) {
                        highResImg = highResImg.replace(/=s\d+-c/g, '=s400-c');
                    }
                    profileBtn.innerHTML = `<img src="${highResImg}" alt="Profile" style="width: 100%; height: 100%; border-radius: 50%; object-fit: cover; display: block;">`;
                } else {
                    profileBtn.innerHTML = `<span id="profile-initial">${userName.charAt(0).toUpperCase()}</span>`;
                }
            }

            let consumedProtein = 0, consumedCarbs = 0, consumedFats = 0, consumedCalories = 0;

            if (dietResult.status === "success" && dietResult.data) {
                consumedProtein = dietResult.data.daily_total_protein || 0;
                consumedCarbs = dietResult.data.daily_total_carbs || 0;
                consumedFats = dietResult.data.daily_total_fats || 0;
                consumedCalories = dietResult.data.daily_total_calories || 0;
            }

            let healthLogCal = 0;
            let loggedWater = 0;
            if (logResult.status === "success" && logResult.data) {
                const log = logResult.data;
                latestHealthLog = {
                    calories: log.calories || 0,
                    water_liters: log.water_liters || 0,
                    sleep_hours: log.sleep_hours || 0,
                    steps: log.steps || 0,
                    mood: log.mood || '',
                    energy_level: log.energy_level || 0,
                    weight_kg: log.weight_kg || 0,
                    heart_rate: log.heart_rate || 0,
                    notes: log.notes || ''
                };

                healthLogCal = latestHealthLog.calories;
                loggedWater = latestHealthLog.water_liters;

                const stepsEl = document.getElementById('val-steps');
                const waterEl = document.getElementById('val-water');
                const sleepEl = document.getElementById('val-sleep');
                const moveEl = document.getElementById('val-move');
                const burnedKcal = Math.round(latestHealthLog.steps * 0.04);

                if (window.BioNexusMotion && window.BioNexusMotion.animateNumber) {
                    window.BioNexusMotion.animateNumber(stepsEl, latestHealthLog.steps);
                    window.BioNexusMotion.animateNumber(waterEl, Number(loggedWater), {
                        decimals: loggedWater % 1 === 0 ? 1 : 2
                    });
                    window.BioNexusMotion.animateNumber(sleepEl, Number(latestHealthLog.sleep_hours), {
                        decimals: Number(latestHealthLog.sleep_hours) % 1 === 0 ? 0 : 1
                    });
                    window.BioNexusMotion.animateNumber(moveEl, burnedKcal);
                } else {
                    stepsEl.innerText = latestHealthLog.steps.toLocaleString();
                    waterEl.innerText = Number(loggedWater).toFixed(loggedWater % 1 === 0 ? 1 : 2).replace(/\.00$/, '.0');
                    sleepEl.innerText = latestHealthLog.sleep_hours;
                    moveEl.innerText = burnedKcal;
                }

                renderCheckinBadges(latestHealthLog);
            }

            const totalConsumed = consumedCalories > 0 ? consumedCalories : healthLogCal;
            const remainingCalories = Math.max(targetCalories - totalConsumed, 0);

            const calEl = document.getElementById('val-calories');
            if (window.BioNexusMotion && window.BioNexusMotion.animateNumber) {
                window.BioNexusMotion.animateNumber(calEl, remainingCalories);
            } else {
                calEl.innerText = remainingCalories.toLocaleString();
            }
            const calPercent = Math.min((totalConsumed / targetCalories) * 100, 100) || 0;
            const proteinPct = targetProtein > 0 ? Math.min((consumedProtein / targetProtein) * 100, 100) : 0;
            const carbsPct = targetCarbs > 0 ? Math.min((consumedCarbs / targetCarbs) * 100, 100) : 0;
            const fatsPct = targetFats > 0 ? Math.min((consumedFats / targetFats) * 100, 100) : 0;
            const waterPct = targetWater > 0 ? Math.min((loggedWater / targetWater) * 100, 100) : 0;
            requestAnimationFrame(() => {
                setCalorieRing(calPercent);
                setHydrationRing(waterPct > 0 ? waterPct : Math.min((proteinPct + carbsPct + fatsPct) / 3, 100));
            });

            document.getElementById('ui-protein').innerText = `${Math.round(consumedProtein)}/${targetProtein}g`;
            document.getElementById('ui-carbs').innerText = `${Math.round(consumedCarbs)}/${targetCarbs}g`;
            document.getElementById('ui-fats').innerText = `${Math.round(consumedFats)}/${targetFats}g`;
            document.getElementById('ui-macro-water').innerText = `${Number(loggedWater).toFixed(1)}/${targetWater}L`;

            document.getElementById('bar-protein').style.width = `${proteinPct}%`;
            document.getElementById('bar-carbs').style.width = `${carbsPct}%`;
            document.getElementById('bar-fats').style.width = `${fatsPct}%`;
            document.getElementById('bar-water').style.width = `${waterPct}%`;
        } catch (error) {
            console.error("Failed to fetch dashboard data:", error);
        }
    }

    loadDashboardData();

    // ==========================================
    // QUICK 1-TAP HYDRATION & STEP INCREMENTS
    // ==========================================
    async function quickIncrementMetric(deltaWater, deltaSteps, label) {
        const nextLog = {
            user_email: userEmail,
            log_date: new Date().toISOString().split('T')[0],
            calories: latestHealthLog.calories || 0,
            water_liters: Math.round(((latestHealthLog.water_liters || 0) + deltaWater) * 100) / 100,
            sleep_hours: latestHealthLog.sleep_hours || 0,
            steps: (latestHealthLog.steps || 0) + deltaSteps
        };
        try {
            const res = await fetch('/api/log-health', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(nextLog)
            });
            if (res.ok) {
                await loadDashboardData();
                if (window.showToast) window.showToast(label, 'success');
            }
        } catch (err) {
            console.error("Quick log error:", err);
            if (window.showToast) window.showToast('Unable to save quick log', 'error');
        }
    }

    document.querySelectorAll('[data-quick-water]').forEach(btn => {
        btn.addEventListener('click', () => {
            const amt = parseFloat(btn.dataset.quickWater) || 0.25;
            quickIncrementMetric(amt, 0, `+${Math.round(amt * 1000)}ml water logged`);
        });
    });

    document.querySelectorAll('[data-quick-steps]').forEach(btn => {
        btn.addEventListener('click', () => {
            const amt = parseInt(btn.dataset.quickSteps, 10) || 1000;
            quickIncrementMetric(0, amt, `+${amt.toLocaleString()} steps added`);
        });
    });

    // ==========================================
    // PROFILE DROPDOWN & LOGOUT
    // ==========================================
    const profileBtn = document.getElementById('profile-btn');
    const profileMenu = document.getElementById('profile-menu');
    const logoutBtn = document.getElementById('logout-btn');

    if (profileBtn && profileMenu) {
        profileBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            profileMenu.classList.toggle('hidden');
        });
    }

    window.addEventListener('click', () => {
        if (profileMenu && !profileMenu.classList.contains('hidden')) {
            profileMenu.classList.add('hidden');
        }
    });

    if (logoutBtn) {
        logoutBtn.addEventListener('click', (e) => {
            e.preventDefault();
            localStorage.removeItem('bionexus_token');
            window.location.href = '/login';
        });
    }

    // ==========================================
    // LOG HEALTH DATA MODAL (PRE-FILLED)
    // ==========================================
    const addDataBtn = document.getElementById('add-data-btn');
    const dataModal = document.getElementById('data-modal');
    const closeDataModalBtn = document.getElementById('close-data-modal');
    const healthForm = document.getElementById('health-form');
    const detailedForm = document.getElementById('detailed-health-form');
    const tabs = document.querySelectorAll('.modal-tab');
    const moodOptions = document.querySelectorAll('.mood-option');
    const energyBars = document.querySelectorAll('.energy-bar');

    let selectedMood = '';
    let selectedEnergy = 0;

    function switchModalTab(tabKey) {
        tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === tabKey));
        document.querySelectorAll('.tab-panel').forEach(p => {
            if (p.id === 'tab-quick' || p.id === 'tab-detailed') {
                p.classList.toggle('active', p.id === `tab-${tabKey}`);
            }
        });
    }

    function openLogModal(defaultTab = 'quick') {
        if (!dataModal) return;
        // Pre-fill existing today values so updating one field preserves others
        const calInput = document.getElementById('input-cal');
        const waterInput = document.getElementById('input-water');
        const sleepInput = document.getElementById('input-sleep');
        const stepsInput = document.getElementById('input-steps');
        if (calInput) calInput.value = latestHealthLog.calories || '';
        if (waterInput) waterInput.value = latestHealthLog.water_liters || '';
        if (sleepInput) sleepInput.value = latestHealthLog.sleep_hours || '';
        if (stepsInput) stepsInput.value = latestHealthLog.steps || '';

        const wInput = document.getElementById('input-weight');
        const hrInput = document.getElementById('input-heart-rate');
        const notesInput = document.getElementById('input-notes');
        if (wInput && latestHealthLog.weight_kg) wInput.value = latestHealthLog.weight_kg;
        if (hrInput && latestHealthLog.heart_rate) hrInput.value = latestHealthLog.heart_rate;
        if (notesInput && latestHealthLog.notes) notesInput.value = latestHealthLog.notes;

        if (latestHealthLog.mood) {
            selectedMood = latestHealthLog.mood;
            moodOptions.forEach(o => o.classList.toggle('selected', o.dataset.mood === selectedMood));
        }
        if (latestHealthLog.energy_level) {
            selectedEnergy = latestHealthLog.energy_level;
            energyBars.forEach(b => b.classList.toggle('active', parseInt(b.dataset.level) <= selectedEnergy));
        }

        switchModalTab(defaultTab);
        dataModal.classList.remove('hidden');
    }

    if (addDataBtn) addDataBtn.addEventListener('click', () => openLogModal('quick'));
    document.querySelectorAll('.js-open-log-modal').forEach(btn => {
        btn.addEventListener('click', () => {
            openLogModal(btn.dataset.openDetailed === '1' ? 'detailed' : 'quick');
        });
    });
    if (shouldOpenLogModal) openLogModal('quick');
    if (closeDataModalBtn) closeDataModalBtn.addEventListener('click', () => dataModal.classList.add('hidden'));

    window.addEventListener('click', (e) => {
        if (dataModal && e.target === dataModal) dataModal.classList.add('hidden');
    });

    tabs.forEach(tab => {
        tab.addEventListener('click', () => switchModalTab(tab.dataset.tab));
    });

    moodOptions.forEach(opt => {
        opt.addEventListener('click', () => {
            moodOptions.forEach(o => o.classList.remove('selected'));
            opt.classList.add('selected');
            selectedMood = opt.dataset.mood;
        });
    });

    energyBars.forEach(bar => {
        bar.addEventListener('click', () => {
            const level = parseInt(bar.dataset.level);
            selectedEnergy = level;
            energyBars.forEach(b => {
                b.classList.toggle('active', parseInt(b.dataset.level) <= level);
            });
        });
    });

    if (healthForm) {
        healthForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const submitBtn = document.getElementById('submit-health-btn');
            submitBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Saving...';

            const logData = {
                user_email: userEmail,
                log_date: new Date().toISOString().split('T')[0],
                calories: parseInt(document.getElementById('input-cal').value) || 0,
                water_liters: parseFloat(document.getElementById('input-water').value) || 0,
                sleep_hours: parseFloat(document.getElementById('input-sleep').value) || 0,
                steps: parseInt(document.getElementById('input-steps').value) || 0
            };

            try {
                const response = await fetch('/api/log-health', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(logData)
                });
                const result = await response.json();

                if (response.ok) {
                    submitBtn.innerHTML = '<i class="fa-solid fa-check"></i> Saved!';
                    submitBtn.classList.add('success');
                    await loadDashboardData();
                    if (window.showToast) window.showToast('Daily metrics updated', 'success');

                    setTimeout(() => {
                        dataModal.classList.add('hidden');
                        submitBtn.innerHTML = '<i class="fa-solid fa-check"></i> Save Daily Metrics';
                        submitBtn.classList.remove('success');
                    }, 900);

                    const chatBody = document.querySelector('.ria-chat-body');
                    if (chatBody && result.ai_insight) {
                        appendMessage(result.ai_insight, false);
                    }
                }
            } catch (error) {
                console.error("Error logging health data:", error);
                submitBtn.innerHTML = '<i class="fa-solid fa-exclamation-triangle"></i> Error';
                setTimeout(() => {
                    submitBtn.innerHTML = '<i class="fa-solid fa-check"></i> Save Daily Metrics';
                }, 1800);
            }
        });
    }

    if (detailedForm) {
        detailedForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const submitBtn = document.getElementById('submit-detailed-btn');
            submitBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Saving...';

            const logData = {
                user_email: userEmail,
                log_date: new Date().toISOString().split('T')[0],
                mood: selectedMood || 'okay',
                energy_level: selectedEnergy || 3,
                weight_kg: parseFloat(document.getElementById('input-weight').value) || 0,
                heart_rate: parseInt(document.getElementById('input-heart-rate').value) || 0,
                notes: document.getElementById('input-notes').value || ''
            };

            try {
                const response = await fetch('/api/log-health-detailed', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(logData)
                });

                if (response.ok) {
                    submitBtn.innerHTML = '<i class="fa-solid fa-check"></i> Saved!';
                    submitBtn.classList.add('success');
                    await loadDashboardData();
                    if (window.showToast) window.showToast('Wellness check-in saved', 'success');

                    setTimeout(() => {
                        dataModal.classList.add('hidden');
                        submitBtn.innerHTML = '<i class="fa-solid fa-check"></i> Save Detailed Check-in';
                        submitBtn.classList.remove('success');
                    }, 900);
                }
            } catch (error) {
                console.error("Error saving detailed log:", error);
                submitBtn.innerHTML = '<i class="fa-solid fa-exclamation-triangle"></i> Error';
                setTimeout(() => {
                    submitBtn.innerHTML = '<i class="fa-solid fa-check"></i> Save Detailed Check-in';
                }, 1800);
            }
        });
    }

    // ==========================================
    // RIA AI CHAT
    // ==========================================
    const riaBotBtn = document.getElementById('ria-bot-btn');
    const headerRiaBtn = document.getElementById('header-ria-btn');
    const riaChatModal = document.getElementById('ria-chat-modal');
    const closeRiaModalBtn = document.getElementById('close-ria-modal');

    const openRiaModal = () => riaChatModal && riaChatModal.classList.remove('hidden');
    if (riaBotBtn) riaBotBtn.addEventListener('click', openRiaModal);
    if (headerRiaBtn) headerRiaBtn.addEventListener('click', openRiaModal);
    if (closeRiaModalBtn) closeRiaModalBtn.addEventListener('click', () => riaChatModal.classList.add('hidden'));

    window.addEventListener('click', (e) => {
        if (riaChatModal && e.target === riaChatModal) riaChatModal.classList.add('hidden');
    });

    const chatInput = document.querySelector('.chat-input');
    const sendBtn = document.querySelector('.send-btn');
    const micBtn = document.querySelector('.mic-btn');
    const chatBody = document.querySelector('.ria-chat-body');

    if (micBtn && chatInput) {
        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        let recognition = null;
        let isDictating = false;

        micBtn.addEventListener('click', () => {
            if (!SpeechRec) {
                chatInput.focus();
                return;
            }
            if (isDictating && recognition) {
                recognition.stop();
                return;
            }
            recognition = new SpeechRec();
            recognition.lang = 'en-US';
            recognition.interimResults = false;
            isDictating = true;
            micBtn.classList.add('recording');

            recognition.onresult = (event) => {
                const transcript = event.results[0]?.[0]?.transcript || '';
                if (transcript) {
                    chatInput.value = transcript;
                    chatInput.focus();
                }
            };
            recognition.onend = () => {
                isDictating = false;
                micBtn.classList.remove('recording');
            };
            recognition.onerror = () => {
                isDictating = false;
                micBtn.classList.remove('recording');
            };
            try { recognition.start(); } catch (e) {
                isDictating = false;
                micBtn.classList.remove('recording');
            }
        });
    }

    window.appendMessage = function (text, isUser = false) {
        if (!chatBody) return;
        const msgDiv = document.createElement('div');
        msgDiv.classList.add('chat-msg');

        if (!isUser) {
            msgDiv.classList.add('ria-msg');
        } else {
            msgDiv.classList.add('user-msg');
            msgDiv.style.justifyContent = 'flex-end';
        }

        const bubbleDiv = document.createElement('div');
        bubbleDiv.classList.add('msg-bubble');
        bubbleDiv.innerText = text;
        msgDiv.appendChild(bubbleDiv);
        chatBody.appendChild(msgDiv);
        chatBody.scrollTop = chatBody.scrollHeight;
    };

    if (chatInput && sendBtn && chatBody) {
        async function sendMessage() {
            const message = chatInput.value.trim();
            if (!message) return;

            window.appendMessage(message, true);
            chatInput.value = '';
            window.appendMessage("RIA is typing...", false);
            const typingMsg = chatBody.lastChild;

            try {
                const response = await fetch('/api/chat', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ user_message: message, user_email: userEmail })
                });
                const data = await response.json();
                chatBody.removeChild(typingMsg);

                if (response.ok) window.appendMessage(data.reply, false);
                else window.appendMessage("Oops, I lost connection!", false);
            } catch (error) {
                chatBody.removeChild(typingMsg);
                window.appendMessage("Connection error.", false);
            }
        }

        sendBtn.addEventListener('click', sendMessage);
        chatInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') sendMessage(); });
    }
});
