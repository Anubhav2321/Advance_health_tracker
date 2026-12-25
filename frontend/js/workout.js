// ==========================================
// BioNexus: Workout Engine
// ==========================================

document.addEventListener('DOMContentLoaded', async () => {

    const currentToken = localStorage.getItem('bionexus_token');
    if (!currentToken) { window.location.href = '/login'; return; }

    let userEmail = "";
    try {
        let base64Url = currentToken.split('.')[1];
        let base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        while (base64.length % 4) { base64 += '='; }
        const payload = JSON.parse(decodeURIComponent(window.atob(base64).split('').map(c =>
            '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)
        ).join('')));
        if (payload.sub) userEmail = payload.sub;
    } catch (e) {
        localStorage.removeItem('bionexus_token');
        window.location.href = '/login';
        return;
    }

    const spinner = document.getElementById('loading-spinner');
    const content = document.getElementById('workout-content');
    const workoutList = document.getElementById('workout-list');
    const progressCircle = document.getElementById('progress-circle');
    const progressTextEl = document.getElementById('progress-text');
    const completeBtn = document.getElementById('complete-btn');

    const today = new Date();
    const dateDisplay = document.getElementById('date-display');
    if (dateDisplay) dateDisplay.innerText = today.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

    let totalSets = 0;
    let completedSets = 0;
    let workoutData = [];
    let currentFilter = 'all';
    let userGoal = 'maintenance';

    const muscleCategories = {
        'chest': ['chest', 'pec'],
        'back': ['back', 'lat', 'trap', 'rhomboid'],
        'legs': ['quad', 'glute', 'hamstring', 'calf', 'leg'],
        'arms': ['bicep', 'tricep', 'arm', 'forearm', 'shoulder', 'delt'],
        'abs': ['ab', 'core', 'oblique'],
        'freehand': ['freehand', 'bodyweight', 'push-up', 'pushup', 'pull-up', 'pullup', 'burpee', 'plank'],
        'cardio': ['cardio', 'running', 'cycling', 'jump rope', 'skipping', 'rowing', 'endurance'],
        'fatburn': ['fat burn', 'hiit', 'mountain climber', 'jumping jack', 'high knee', 'jump squat', 'home']
    };

    function getExerciseCategory(muscle) {
        const m = (muscle || '').toLowerCase();
        for (const [category, keywords] of Object.entries(muscleCategories)) {
            if (keywords.some(k => m.includes(k))) return category;
        }
        return 'other';
    }

    function getDifficultyLevel(exercise) {
        const name = (exercise.name || '').toLowerCase();
        if (name.includes('deadlift') || name.includes('pull-up') || name.includes('squat')) return 3;
        if (name.includes('press') || name.includes('row') || name.includes('lunge')) return 2;
        return 1;
    }

    function playTimerChime() {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            [523.25, 659.25].forEach((freq, idx) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.value = freq;
                gain.gain.setValueAtTime(0.08, ctx.currentTime + idx * 0.14);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.14 + 0.3);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(ctx.currentTime + idx * 0.14);
                osc.stop(ctx.currentTime + idx * 0.14 + 0.32);
            });
        } catch (e) {}
    }

    async function fetchUserGoal() {
        try {
            const res = await fetch(`/api/profile/${userEmail}`);
            const data = await res.json();
            if (data.status === 'success' && data.data) {
                userGoal = data.data.goal || 'maintenance';
            }
        } catch (e) {
            console.error('Failed to fetch user goal:', e);
        }
    }

    await fetchUserGoal();

    async function loadWorkoutPlan() {
        try {
            const response = await fetch(`/api/workout/today/${userEmail}`);
            const result = await response.json();

            if (response.ok && result.status === "success") {
                workoutData = result.routine || [];

                if (workoutData.length === 0) {
                    workoutData = [
                        { name: "Bench Press", muscle: "Chest & Triceps", sets: 4, reps: 10 },
                        { name: "Barbell Squats", muscle: "Quads & Glutes", sets: 4, reps: 12 },
                        { name: "Deadlifts", muscle: "Back & Hamstrings", sets: 3, reps: 8 },
                        { name: "Pull-ups", muscle: "Freehand & Bodyweight", sets: 3, reps: 10 },
                        { name: "Overhead Press", muscle: "Shoulders & Triceps", sets: 3, reps: 10 },
                        { name: "Plank Hold", muscle: "Core & Abs", sets: 3, reps: 45 },
                        { name: "Lunges", muscle: "Legs & Glutes", sets: 3, reps: 12 },
                        { name: "Bicep Curls", muscle: "Biceps & Arms", sets: 3, reps: 12 }
                    ];

                    workoutData.forEach(ex => {
                        if (!ex.set_details) {
                            ex.set_details = [];
                            for (let i = 0; i < ex.sets; i++) {
                                ex.set_details.push({ kg: 0, reps: ex.reps, completed: false });
                            }
                        }
                    });
                }

                renderWorkoutList(workoutData);
                updateProgress();
                updateStats();

                spinner.style.display = 'none';
                content.style.display = '';
                content.classList.add('is-ready');
            } else {
                throw new Error("Failed to load routine");
            }
        } catch (error) {
            console.error("Workout Loading Error:", error);
            spinner.innerHTML = '<i class="fa-solid fa-triangle-exclamation" style="color: var(--danger-red);"></i> Failed to load workout.';
        }
    }

    loadWorkoutPlan();

    function renderWorkoutList(routines, expandedIndex = -1) {
        workoutList.innerHTML = '';
        totalSets = 0;
        completedSets = 0;

        let visibleCount = 0;

        routines.forEach((exercise, exIndex) => {
            const category = getExerciseCategory(exercise.muscle);
            if (currentFilter !== 'all' && category !== currentFilter) return;
            visibleCount++;

            if (!exercise.set_details) {
                exercise.set_details = Array.from({ length: exercise.sets }, () => ({ kg: 0, reps: exercise.reps, completed: false }));
            }
            exercise.sets = exercise.set_details.length;

            totalSets += exercise.sets;
            const difficulty = getDifficultyLevel(exercise);

            const card = document.createElement('div');
            card.classList.add('exercise-card');
            if (exIndex === expandedIndex) card.classList.add('active');
            card.id = `ex-card-${exIndex}`;
            card.dataset.category = category;

            let difficultyDots = '';
            for (let d = 1; d <= 3; d++) {
                difficultyDots += `<span class="${d <= difficulty ? 'filled' : ''}"></span>`;
            }

            let headerHTML = `
                <div class="ex-header" onclick="toggleAccordion(${exIndex})">
                    <div class="ex-info">
                        <h4>${exercise.name}</h4>
                        <div class="ex-meta">
                            <span class="muscle-badge">${exercise.muscle}</span>
                            <span style="font-size:0.72rem;color:var(--text-tertiary);font-weight:600;">${exercise.sets} sets</span>
                            <div class="difficulty-dots">${difficultyDots}</div>
                        </div>
                    </div>
                    <div class="ex-header-actions">
                        <button type="button" class="ex-delete-btn" title="Remove Exercise" onclick="removeExercise(event, ${exIndex})">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                        <div class="ex-toggle"><i class="fa-solid fa-chevron-down"></i></div>
                    </div>
                </div>
                <div class="ex-body">
                    <div class="set-cols-header">
                        <span>Set</span>
                        <span>Weight · Reps · Done</span>
                    </div>
            `;

            const setsArray = exercise.set_details;
            for (let i = 1; i <= exercise.sets; i++) {
                const sIndex = i - 1;
                const setDetail = setsArray[sIndex] || { kg: 0, reps: exercise.reps, completed: false };
                if (setDetail.completed) completedSets++;

                const isChecked = setDetail.completed ? 'checked' : '';
                const kgVal = setDetail.kg > 0 ? setDetail.kg : '';
                const repVal = setDetail.reps > 0 ? setDetail.reps : exercise.reps;

                headerHTML += `
                    <div class="set-row">
                        <div class="set-number">Set ${i}</div>
                        <div class="set-inputs">
                            <div class="set-input-box">
                                <input type="number" id="ex${exIndex}-s${i}-kg" placeholder="0" value="${kgVal}" min="0" aria-label="Weight in kg" onblur="updateSetData(${exIndex}, ${i})">
                                <span class="set-unit-label">kg</span>
                            </div>
                            <div class="set-input-box">
                                <input type="number" id="ex${exIndex}-s${i}-rep" placeholder="10" value="${repVal}" min="1" aria-label="Reps" onblur="updateSetData(${exIndex}, ${i})">
                                <span class="set-unit-label">rep</span>
                            </div>
                            <div class="cyber-check ${isChecked}" id="check-${exIndex}-${i}" onclick="toggleSet(this, ${exIndex}, ${i})">
                                <i class="fa-solid fa-check"></i>
                            </div>
                        </div>
                    </div>
                `;
            }

            headerHTML += `
                <div class="ex-footer-actions">
                    <button type="button" class="set-manage-btn" onclick="addSet(${exIndex})">
                        <i class="fa-solid fa-plus"></i> Add Set
                    </button>
                    ${exercise.sets > 1 ? `<button type="button" class="set-manage-btn" onclick="removeLastSet(${exIndex})">
                        <i class="fa-solid fa-minus"></i> Remove Set
                    </button>` : ''}
                </div>
            </div>`;

            card.innerHTML = headerHTML;
            workoutList.appendChild(card);
            checkCardCompletion(exIndex);
        });

        if (visibleCount === 0) {
            workoutList.innerHTML = `<div class="glass-card" style="padding:26px;text-align:center;color:var(--text-secondary);font-size:0.86rem;">No exercises match this muscle group. Tap <strong>Add Move</strong> to add one.</div>`;
        }

        document.getElementById('stat-exercises').textContent = routines.length;
    }

    window.toggleAccordion = function (index) {
        const card = document.getElementById(`ex-card-${index}`);
        if (card) card.classList.toggle('active');
    };

    window.addSet = function (exIndex) {
        const ex = workoutData[exIndex];
        if (!ex) return;
        const last = ex.set_details[ex.set_details.length - 1] || { kg: 0, reps: ex.reps || 10 };
        ex.set_details.push({ kg: last.kg || 0, reps: last.reps || ex.reps || 10, completed: false });
        ex.sets = ex.set_details.length;
        renderWorkoutList(workoutData, exIndex);
        updateProgress();
        updateStats();
        autoSyncToDB();
    };

    window.removeLastSet = function (exIndex) {
        const ex = workoutData[exIndex];
        if (!ex || ex.set_details.length <= 1) return;
        ex.set_details.pop();
        ex.sets = ex.set_details.length;
        renderWorkoutList(workoutData, exIndex);
        updateProgress();
        updateStats();
        autoSyncToDB();
    };

    window.removeExercise = function (event, exIndex) {
        event.stopPropagation();
        const removed = workoutData.splice(exIndex, 1);
        renderWorkoutList(workoutData);
        updateProgress();
        updateStats();
        autoSyncToDB();
        if (removed[0] && window.showToast) window.showToast(`Removed ${removed[0].name}`, 'info');
    };

    window.updateSetData = function (exIndex, i) {
        const sIndex = i - 1;
        const kgEl = document.getElementById(`ex${exIndex}-s${i}-kg`);
        const repEl = document.getElementById(`ex${exIndex}-s${i}-rep`);
        if (!kgEl || !repEl) return;

        const kg = parseFloat(kgEl.value) || 0;
        const rep = parseInt(repEl.value) || 0;

        if (workoutData[exIndex] && workoutData[exIndex].set_details) {
            workoutData[exIndex].set_details[sIndex].kg = kg;
            workoutData[exIndex].set_details[sIndex].reps = rep;
        }
        updateStats();
        autoSyncToDB();
    };

    window.toggleSet = function (element, exIndex, i) {
        const sIndex = i - 1;
        element.classList.toggle('checked');
        const isCompleted = element.classList.contains('checked');

        if (isCompleted) completedSets++;
        else completedSets--;

        if (workoutData[exIndex] && workoutData[exIndex].set_details) {
            workoutData[exIndex].set_details[sIndex].completed = isCompleted;
            window.updateSetData(exIndex, i);
        }

        updateProgress();
        checkCardCompletion(exIndex);
        updateStats();
        autoSyncToDB();
    };

    function checkCardCompletion(exIndex) {
        const card = document.getElementById(`ex-card-${exIndex}`);
        if (!card) return;
        const allChecks = card.querySelectorAll('.cyber-check');
        let allDone = allChecks.length > 0;
        allChecks.forEach(check => {
            if (!check.classList.contains('checked')) allDone = false;
        });
        if (allDone) {
            card.classList.add('completed');
        } else {
            card.classList.remove('completed');
        }
    }

    function updateProgress() {
        if (totalSets === 0) {
            progressTextEl.innerText = '0%';
            progressCircle.style.strokeDashoffset = 408;
            completeBtn.classList.remove('ready');
            completeBtn.innerHTML = '<i class="fa-solid fa-lock"></i> Complete Workout';
            return;
        }
        const percentage = Math.round((completedSets / totalSets) * 100);
        progressTextEl.innerText = `${percentage}%`;

        const offset = 408 - (408 * percentage) / 100;
        progressCircle.style.strokeDashoffset = offset;

        if (percentage === 100) {
            completeBtn.classList.add('ready');
            completeBtn.innerHTML = '<i class="fa-solid fa-trophy"></i> Complete Workout';
        } else {
            completeBtn.classList.remove('ready');
            completeBtn.innerHTML = '<i class="fa-solid fa-lock"></i> Complete Workout';
        }
    }

    function updateStats() {
        let totalVolume = 0;
        workoutData.forEach(ex => {
            if (ex.set_details) {
                ex.set_details.forEach(s => {
                    if (s.completed) totalVolume += (s.kg * s.reps);
                });
            }
        });

        document.getElementById('stat-volume').innerHTML = `${Math.round(totalVolume)}<small style="font-size: 0.68rem; color: var(--text-secondary);">kg</small>`;
        const estCalories = Math.round(totalVolume * 0.05) + Math.round(completedSets * 5);
        document.getElementById('stat-calories').textContent = estCalories;
    }

    // Filter tabs
    const filterTabs = document.querySelectorAll('.filter-tab');
    filterTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            filterTabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            currentFilter = tab.dataset.filter;
            renderWorkoutList(workoutData);
            updateProgress();
        });
    });

    // Rest timer
    let timerSeconds = 90;
    let timerInterval = null;
    let timerRunning = false;
    const timerDisplay = document.getElementById('timer-display');
    const timerWidget = document.getElementById('rest-timer');
    const timerStartBtn = document.getElementById('timer-start-btn');

    function formatTime(seconds) {
        const m = Math.floor(seconds / 60);
        const s = seconds % 60;
        return `${m}:${s.toString().padStart(2, '0')}`;
    }

    function updateTimerDisplay() {
        if (timerDisplay) timerDisplay.textContent = formatTime(timerSeconds);
    }

    window.adjustTimer = function (delta) {
        if (timerRunning) return;
        timerSeconds = Math.max(15, Math.min(300, timerSeconds + delta));
        updateTimerDisplay();
    };

    document.getElementById('rest-timer-btn').addEventListener('click', () => {
        timerWidget.classList.toggle('active');
        updateTimerDisplay();
    });

    if (timerStartBtn) {
        timerStartBtn.addEventListener('click', () => {
            if (timerRunning) {
                clearInterval(timerInterval);
                timerRunning = false;
                timerStartBtn.textContent = 'Start';
                updateTimerDisplay();
            } else {
                timerRunning = true;
                timerStartBtn.textContent = 'Stop';
                let remaining = timerSeconds;

                timerInterval = setInterval(() => {
                    remaining--;
                    timerDisplay.textContent = formatTime(remaining);

                    if (remaining <= 0) {
                        clearInterval(timerInterval);
                        timerRunning = false;
                        timerStartBtn.textContent = 'Start';
                        timerDisplay.textContent = '0:00';
                        playTimerChime();
                        if (window.showToast) window.showToast('Rest complete — ready for your next set!', 'success');

                        timerDisplay.style.color = 'var(--accent-green)';
                        setTimeout(() => {
                            timerDisplay.style.color = '';
                            updateTimerDisplay();
                        }, 1800);
                    }
                }, 1000);
            }
        });
    }

    // Add Custom Exercise Modal
    const addExBtn = document.getElementById('add-exercise-btn');
    const addExModal = document.getElementById('add-exercise-modal');
    const closeAddExBtn = document.getElementById('close-add-exercise-modal');
    const addExForm = document.getElementById('add-exercise-form');

    if (addExBtn && addExModal) {
        addExBtn.addEventListener('click', () => addExModal.classList.add('active'));
    }
    if (closeAddExBtn && addExModal) {
        closeAddExBtn.addEventListener('click', () => addExModal.classList.remove('active'));
    }
    if (addExModal) {
        addExModal.addEventListener('click', (e) => {
            if (e.target === addExModal) addExModal.classList.remove('active');
        });
    }
    if (addExForm) {
        addExForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const name = document.getElementById('custom-ex-name').value.trim();
            const muscle = document.getElementById('custom-ex-muscle').value;
            const sets = Math.max(1, Math.min(10, parseInt(document.getElementById('custom-ex-sets').value) || 3));
            const reps = Math.max(1, parseInt(document.getElementById('custom-ex-reps').value) || 10);
            if (!name) return;

            const newExercise = {
                name,
                muscle,
                sets,
                reps,
                set_details: Array.from({ length: sets }, () => ({ kg: 0, reps, completed: false }))
            };
            workoutData.push(newExercise);
            currentFilter = 'all';
            filterTabs.forEach(t => t.classList.toggle('active', t.dataset.filter === 'all'));

            renderWorkoutList(workoutData, workoutData.length - 1);
            updateProgress();
            updateStats();
            await autoSyncToDB();

            addExForm.reset();
            document.getElementById('custom-ex-sets').value = 3;
            document.getElementById('custom-ex-reps').value = 10;
            addExModal.classList.remove('active');
            if (window.showToast) window.showToast(`${name} added`, 'success');
        });
    }

    // AI Generate Routine
    const aiGenerateBtn = document.getElementById('ai-generate-btn');

    aiGenerateBtn.addEventListener('click', async () => {
        const existingModal = document.getElementById('ai-muscle-modal');
        if (existingModal) {
            existingModal.classList.toggle('active');
            return;
        }

        const modal = document.createElement('div');
        modal.id = 'ai-muscle-modal';
        modal.className = 'ai-muscle-modal active';
        modal.innerHTML = `
            <div class="ai-modal-content">
                <div class="ai-modal-header">
                    <h3><i class="fa-solid fa-wand-magic-sparkles"></i> AI Workout Generator</h3>
                    <button class="ai-modal-close" id="close-ai-modal">&times;</button>
                </div>
                <div class="ai-modal-body">
                    <label class="ai-label">Target Muscle Group</label>
                    <select id="ai-muscle-select" class="ai-select">
                        <option value="full body">Full Body</option>
                        <option value="chest">Chest</option>
                        <option value="back">Back</option>
                        <option value="legs">Legs</option>
                        <option value="shoulders">Shoulders</option>
                        <option value="arms (biceps and triceps)">Arms</option>
                        <option value="core and abs">Core & Abs</option>
                        <option value="freehand bodyweight">Freehand / Bodyweight</option>
                        <option value="cardio and endurance">Cardio & Endurance</option>
                        <option value="fat burn home workout">Fat Burn (Home)</option>
                    </select>
                    <label class="ai-label">Fitness Level</label>
                    <select id="ai-level-select" class="ai-select">
                        <option value="beginner">Beginner</option>
                        <option value="intermediate" selected>Intermediate</option>
                        <option value="advanced">Advanced</option>
                    </select>
                    <div class="ai-goal-badge">
                        <i class="fa-solid fa-bullseye"></i> Goal: <strong>${userGoal.replace('_', ' ')}</strong>
                    </div>
                    <button id="ai-generate-confirm" class="ai-generate-confirm-btn">
                        <i class="fa-solid fa-bolt"></i> Generate Routine
                    </button>
                    <div id="ai-generate-status" class="ai-generate-status" style="display:none;"></div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        document.getElementById('close-ai-modal').addEventListener('click', () => {
            modal.classList.remove('active');
            setTimeout(() => modal.remove(), 250);
        });

        document.getElementById('ai-generate-confirm').addEventListener('click', async () => {
            const muscleSelect = document.getElementById('ai-muscle-select');
            const levelSelect = document.getElementById('ai-level-select');
            const statusEl = document.getElementById('ai-generate-status');
            const confirmBtn = document.getElementById('ai-generate-confirm');

            confirmBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Generating...';
            confirmBtn.disabled = true;
            statusEl.style.display = 'block';
            statusEl.innerHTML = '<i class="fa-solid fa-brain"></i> Designing routine...';
            statusEl.style.color = 'var(--accent-text)';

            try {
                const res = await fetch('/api/workout/generate-ai', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        user_email: userEmail,
                        target_muscle: muscleSelect.value,
                        fitness_level: levelSelect.value,
                        fitness_goal: userGoal
                    })
                });

                const data = await res.json();

                if (data.status === 'success' && data.exercises && data.exercises.length > 0) {
                    workoutData = data.exercises;
                    statusEl.innerHTML = `<i class="fa-solid fa-check-circle"></i> ${data.message}`;
                    statusEl.style.color = 'var(--accent-green)';

                    setTimeout(() => {
                        renderWorkoutList(workoutData);
                        updateProgress();
                        updateStats();
                        modal.classList.remove('active');
                        setTimeout(() => modal.remove(), 250);
                    }, 900);
                } else {
                    statusEl.innerHTML = data.message || 'AI could not generate routine.';
                    statusEl.style.color = 'var(--danger-red)';
                    confirmBtn.innerHTML = '<i class="fa-solid fa-bolt"></i> Try Again';
                    confirmBtn.disabled = false;
                }
            } catch (error) {
                statusEl.innerHTML = 'Connection failed.';
                statusEl.style.color = 'var(--danger-red)';
                confirmBtn.innerHTML = '<i class="fa-solid fa-bolt"></i> Try Again';
                confirmBtn.disabled = false;
            }
        });
    });

    // Reset workout
    document.getElementById('reset-workout-btn').addEventListener('click', async () => {
        if (!confirm('Reset all workout progress for today?')) return;
        try {
            await fetch('/api/workout/reset', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_email: userEmail })
            });
            window.location.reload();
        } catch (error) {
            if (window.showToast) window.showToast('Failed to reset workout', 'error');
        }
    });

    async function autoSyncToDB() {
        let totalVolume = 0;
        workoutData.forEach(ex => {
            if (ex.set_details) {
                ex.set_details.forEach(s => {
                    if (s.completed) totalVolume += (s.kg * s.reps);
                });
            }
        });

        const postData = {
            user_email: userEmail,
            date: new Date().toISOString().split('T')[0],
            exercises: workoutData,
            total_volume_kg: totalVolume
        };

        try {
            await fetch('/api/workout/log', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(postData)
            });
        } catch (error) {
            console.error("Auto-Sync Failed:", error);
        }
    }

    if (completeBtn) {
        completeBtn.addEventListener('click', async () => {
            if (!completeBtn.classList.contains('ready')) return;
            completeBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Saving...';
            await autoSyncToDB();
            completeBtn.style.background = 'var(--accent-green)';
            completeBtn.style.color = '#fff';
            completeBtn.innerHTML = '<i class="fa-solid fa-check-double"></i> Workout Complete!';
            if (window.showToast) window.showToast('Workout saved!', 'success');
            setTimeout(() => { window.location.href = '/dashboard'; }, 1100);
        });
    }
});
