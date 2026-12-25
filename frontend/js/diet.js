// ==========================================
// BioNexus: AI Diet System + Nutrition Coach
// ==========================================

document.addEventListener('DOMContentLoaded', async () => {
    
    // 1. Security Check
    const currentToken = localStorage.getItem('bionexus_token');
    if (!currentToken) { window.location.href = '/login'; return; }

    let userEmail = ""; 
    try {
        const payload = JSON.parse(atob(currentToken.split('.')[1]));
        if (payload.sub) userEmail = payload.sub;
    } catch (e) { window.location.href = '/login'; return; }

    // Theme is applied by theme-loader.js (loaded in HTML <head>)

    const spinner = document.getElementById('loading-spinner');
    const content = document.getElementById('diet-content');
    const mealsList = document.getElementById('logged-meals-list');
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('date-display').innerText = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

    let targetCalories = 2000;
    let targetProtein = 150, targetCarbs = 220, targetFats = 65;

    // --- Bottom Nav FAB Button ---
    const addDataBtn = document.getElementById('add-data-btn');
    if (addDataBtn) {
        addDataBtn.addEventListener('click', () => { window.location.href = '/dashboard?log=1'; });
    }

    // 2. Load Initial Data & Render Meal List
    async function loadDietData() {
        try {
            const [profileRes, dietRes] = await Promise.all([
                fetch(`/api/profile/${userEmail}`),
                fetch(`/api/diet/today/${userEmail}`)
            ]);
            const profileResult = await profileRes.json();
            const dietResult = await dietRes.json();

            if (profileResult.status === "success" && profileResult.data) {
                targetCalories = profileResult.data.target_calories || 2000;
                targetProtein = profileResult.data.target_protein_g || 150;
                targetCarbs = profileResult.data.target_carbs_g || 220;
                targetFats = profileResult.data.target_fats_g || 65;
                document.getElementById('ui-target-cal').innerText = targetCalories;
            }

            if (dietResult.status === "success" && dietResult.data) {
                const data = dietResult.data;
                const consumed = data.daily_total_calories || 0;
                const pro = Math.round(data.daily_total_protein || 0);
                const carb = Math.round(data.daily_total_carbs || 0);
                const fat = Math.round(data.daily_total_fats || 0);

                document.getElementById('ui-consumed-cal').innerText = consumed;
                const barFill = document.getElementById('diet-cal-bar-fill');
                if (barFill) {
                    const pct = targetCalories > 0 ? Math.min((consumed / targetCalories) * 100, 100) : 0;
                    barFill.style.width = `${pct}%`;
                }

                const proVal = document.getElementById('diet-pro-val');
                const carbVal = document.getElementById('diet-carb-val');
                const fatVal = document.getElementById('diet-fat-val');
                if (proVal) proVal.textContent = `${pro}/${targetProtein}g`;
                if (carbVal) carbVal.textContent = `${carb}/${targetCarbs}g`;
                if (fatVal) fatVal.textContent = `${fat}/${targetFats}g`;

                const proBar = document.getElementById('diet-pro-bar');
                const carbBar = document.getElementById('diet-carb-bar');
                const fatBar = document.getElementById('diet-fat-bar');
                if (proBar) proBar.style.width = `${Math.min((pro / targetProtein) * 100, 100)}%`;
                if (carbBar) carbBar.style.width = `${Math.min((carb / targetCarbs) * 100, 100)}%`;
                if (fatBar) fatBar.style.width = `${Math.min((fat / targetFats) * 100, 100)}%`;

                if (data.meals && Array.isArray(data.meals) && data.meals.length > 0) {
                    mealsList.innerHTML = '';
                    data.meals.forEach((log, idx) => {
                        const itemsArray = log.items || [];
                        let itemsText = itemsArray.map(i => i.food_name || 'Unknown Item').join(', ');

                        mealsList.innerHTML += `
                            <div class="meal-card">
                                <div class="meal-header">
                                    <h4>${log.meal_type || 'Meal'}</h4>
                                    <div class="meal-header-right">
                                        <span class="meal-kcal-badge">${log.total_calories || 0} kcal</span>
                                        <button type="button" class="meal-delete-btn" data-meal-idx="${idx}" title="Remove Meal" aria-label="Remove Meal">
                                            <i class="fa-solid fa-trash-can"></i>
                                        </button>
                                    </div>
                                </div>
                                <div class="meal-details">
                                    <p>${itemsText}</p>
                                    <p class="meal-macros">
                                        P: ${log.total_protein || 0}g · C: ${log.total_carbs || 0}g · F: ${log.total_fats || 0}g
                                    </p>
                                </div>
                            </div>
                        `;
                    });
                } else {
                    mealsList.innerHTML = '<div style="text-align: center; color: var(--text-secondary); padding: 20px;">No meals logged yet.</div>';
                }
            }
            spinner.style.display = 'none';
            content.style.display = 'flex';
        } catch (error) {
            console.error(error);
            spinner.innerHTML = '<div style="color: var(--danger-red);">Error loading Data.</div>';
        }
    }

    loadDietData();

    // Delete logged meal via event delegation
    mealsList.addEventListener('click', async (e) => {
        const delBtn = e.target.closest('.meal-delete-btn');
        if (!delBtn) return;
        const mealIndex = parseInt(delBtn.dataset.mealIdx, 10);
        if (isNaN(mealIndex)) return;

        try {
            const res = await fetch('/api/diet/meal', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_email: userEmail, date: today, meal_index: mealIndex })
            });
            if (res.ok) {
                await loadDietData();
                if (window.showToast) window.showToast('Meal removed', 'info');
            }
        } catch (err) {
            console.error('Failed to delete meal:', err);
        }
    });

    // Quick-Add Food Presets
    const FOOD_PRESETS = {
        eggs: { food_name: '2 Boiled Eggs', calories: 156, protein: 12, carbs: 1.2, fats: 10, meal_type: 'Breakfast' },
        whey: { food_name: 'Whey Protein Scoop', calories: 120, protein: 24, carbs: 3, fats: 1.5, meal_type: 'Snacks' },
        banana: { food_name: '1 Medium Banana', calories: 105, protein: 1.3, carbs: 27, fats: 0.3, meal_type: 'Snacks' },
        chicken: { food_name: '150g Grilled Chicken Breast', calories: 248, protein: 46.5, carbs: 0, fats: 5.4, meal_type: 'Lunch' },
        oats: { food_name: 'Oatmeal Bowl (65g)', calories: 250, protein: 10.5, carbs: 43, fats: 4.5, meal_type: 'Breakfast' }
    };

    document.querySelectorAll('.quick-food-chip').forEach(chip => {
        chip.addEventListener('click', async () => {
            const preset = FOOD_PRESETS[chip.dataset.preset];
            if (!preset) return;
            const postData = {
                user_email: userEmail,
                date: today,
                meal_type: preset.meal_type,
                items: [{
                    food_name: preset.food_name,
                    calories: preset.calories,
                    protein: preset.protein,
                    carbs: preset.carbs,
                    fats: preset.fats
                }],
                total_calories: preset.calories,
                total_protein: preset.protein,
                total_carbs: preset.carbs,
                total_fats: preset.fats
            };
            try {
                const res = await fetch('/api/diet/log', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(postData)
                });
                if (res.ok) {
                    await loadDietData();
                    if (window.showToast) window.showToast(`Logged ${preset.food_name}`, 'success');
                }
            } catch (err) {
                console.error('Quick food preset error:', err);
            }
        });
    });

    // Custom Meal Modal
    const openCmBtn = document.getElementById('open-custom-meal-btn');
    const closeCmBtn = document.getElementById('close-custom-meal-btn');
    const cmModal = document.getElementById('custom-meal-modal');
    const cmForm = document.getElementById('custom-meal-form');

    if (openCmBtn && cmModal) openCmBtn.addEventListener('click', () => cmModal.classList.add('active'));
    if (closeCmBtn && cmModal) closeCmBtn.addEventListener('click', () => cmModal.classList.remove('active'));
    if (cmModal) cmModal.addEventListener('click', (e) => { if (e.target === cmModal) cmModal.classList.remove('active'); });

    if (cmForm) {
        cmForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const foodName = document.getElementById('cm-name').value.trim();
            const mealType = document.getElementById('cm-type').value;
            const cals = parseInt(document.getElementById('cm-cal').value, 10) || 0;
            const pro = parseFloat(document.getElementById('cm-pro').value) || 0;
            const carb = parseFloat(document.getElementById('cm-carb').value) || 0;
            const fat = parseFloat(document.getElementById('cm-fat').value) || 0;
            if (!foodName) return;

            const postData = {
                user_email: userEmail,
                date: today,
                meal_type: mealType,
                items: [{ food_name: foodName, calories: cals, protein: pro, carbs: carb, fats: fat }],
                total_calories: cals,
                total_protein: pro,
                total_carbs: carb,
                total_fats: fat
            };
            try {
                const res = await fetch('/api/diet/log', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(postData)
                });
                if (res.ok) {
                    cmForm.reset();
                    cmModal.classList.remove('active');
                    await loadDietData();
                    if (window.showToast) window.showToast(`Logged ${foodName}`, 'success');
                }
            } catch (err) {
                console.error('Custom meal error:', err);
            }
        });
    }

    // 3. AI Meal Planner Logic
    const planBtn = document.getElementById('generate-plan-btn');
    const planBox = document.getElementById('ai-plan-box');
    
    if (planBtn) {
        planBtn.addEventListener('click', async () => {
            if(planBox.style.display === 'block') { planBox.style.display = 'none'; return; }
            
            planBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Generating Matrix Plan...';
            try {
                const res = await fetch(`/api/diet/ai-planner/${userEmail}`);
                const data = await res.json();
                
                if (data.status === "success") {
                    planBox.innerHTML = data.plan;
                    planBox.style.display = 'block';
                } else {
                    planBox.innerHTML = "API Key error. AI Offline.";
                    planBox.style.display = 'block';
                }
            } catch (e) {
                planBox.innerHTML = "Connection Failed.";
                planBox.style.display = 'block';
            }
            planBtn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> 1-Click AI Meal & Grocery Plan';
        });
    }

    // 4. Smart Search & AI Warning Logic
    const searchInput = document.getElementById('food-search-input');
    const searchBtn = document.getElementById('search-btn');
    const searchResults = document.getElementById('search-results');

    async function performSearch() {
        const query = searchInput.value.trim();
        if (!query) { searchResults.style.display = 'none'; return; }

        try {
            searchBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i>';
            
            const response = await fetch(`/api/diet/search?query=${query}`);
            const result = await response.json();
            
            if (result.status === "success" && result.data) {
                const food = result.data;
                window.currentFoodData = food; 
                
                // Inject Dynamic HTML without inline JS
                searchResults.innerHTML = `
                    <div class="result-item">
                        <div class="res-info">
                            <h4 id="res-food-name">${food.name}</h4>
                            <p id="res-food-macros">${food.calories} kcal | P: ${food.protein}g</p>
                        </div>
                        
                        <div class="ai-warning-box" id="ai-warning-box" style="display:none;"></div>
                        
                        <div class="add-actions">
                            <select class="add-meal-select" id="meal-type-select">
                                <option value="Breakfast">Breakfast</option>
                                <option value="Lunch">Lunch</option>
                                <option value="Snacks">Snacks</option>
                                <option value="Dinner">Dinner</option>
                            </select>
                            <button class="add-btn" id="log-meal-trigger-btn">Log Meal</button>
                        </div>
                    </div>
                `;
                searchResults.style.display = 'flex';

                // Call AI Warning API silently
                const warningBox = document.getElementById('ai-warning-box');
                const warningRes = await fetch('/api/diet/ai-warning', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ user_email: userEmail, food_name: food.name })
                });
                const warningData = await warningRes.json();
                
                if (warningData.status === "success" && warningData.warning) {
                    warningBox.innerText = warningData.warning;
                    warningBox.style.display = 'block';
                    if (warningData.warning.includes('WARNING:')) {
                        warningBox.style.background = 'rgba(255, 69, 58, 0.12)';
                        warningBox.style.borderLeftColor = 'var(--danger-red)';
                        warningBox.style.color = 'var(--danger-red)';
                    } else {
                        warningBox.style.background = 'rgba(48, 209, 88, 0.12)';
                        warningBox.style.borderLeftColor = 'var(--accent-green)';
                        warningBox.style.color = 'var(--accent-green)';
                    }
                }
            }
            searchBtn.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i>';
        } catch (error) {
            console.error(error);
            searchBtn.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i>';
        }
    }

    if (searchBtn) searchBtn.addEventListener('click', performSearch);
    if (searchInput) {
        searchInput.addEventListener('keypress', (e) => { 
            if (e.key === 'Enter') performSearch(); 
        });
    }

    // --- EVENT DELEGATION for Log Meal Button ---
    searchResults.addEventListener('click', async (e) => {
        if (e.target.id === 'log-meal-trigger-btn') {
            const food = window.currentFoodData;
            const mealTypeSelect = document.getElementById('meal-type-select');
            
            if (!food || !mealTypeSelect) return;
            const mealType = mealTypeSelect.value;

            const postData = {
                user_email: userEmail, 
                date: today, 
                meal_type: mealType,
                items: [{
                    food_name: food.name, 
                    calories: food.calories,
                    protein: food.protein,
                    carbs: food.carbs,
                    fats: food.fats
                }], 
                total_calories: food.calories, 
                total_protein: food.protein,
                total_carbs: food.carbs, 
                total_fats: food.fats
            };

            try {
                document.getElementById('res-food-name').innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Syncing...';
                e.target.disabled = true;

                const response = await fetch('/api/diet/log', {
                    method: 'POST', 
                    headers: { 'Content-Type': 'application/json' }, 
                    body: JSON.stringify(postData)
                });
                
                if (response.ok) {
                    searchResults.style.display = 'none';
                    searchInput.value = '';
                    await loadDietData(); // Instantly refresh the meal list
                } else {
                    document.getElementById('res-food-name').innerHTML = 'Sync Failed!';
                    e.target.disabled = false;
                }
            } catch (error) { 
                console.error("Network Error:", error); 
                e.target.disabled = false;
            }
        }
    });

    // 5. RIA Diet Chat Logic
    const riaInput = document.getElementById('ria-diet-input');
    const riaSendBtn = document.getElementById('ria-diet-send');
    const riaChatArea = document.getElementById('ria-diet-chat');

    async function sendRiaMsg() {
        const msg = riaInput.value.trim();
        if (!msg) return;

        riaChatArea.innerHTML += `<div class="user-msg">${msg}</div>`;
        riaInput.value = '';
        riaChatArea.innerHTML += `<div class="ria-msg" id="ria-typing">Typing...</div>`;
        riaChatArea.scrollTop = riaChatArea.scrollHeight;

        try {
            const response = await fetch('/api/diet/ria-consult', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_email: userEmail, user_message: msg })
            });
            const data = await response.json();
            const typingIndicator = document.getElementById('ria-typing');
            if (typingIndicator) typingIndicator.remove();
            
            if (data.status === "success") {
                riaChatArea.innerHTML += `<div class="ria-msg">${data.reply}</div>`;
            } else {
                riaChatArea.innerHTML += `<div class="ria-msg">Error.</div>`;
            }
            riaChatArea.scrollTop = riaChatArea.scrollHeight;
        } catch (e) {
            const typingIndicator = document.getElementById('ria-typing');
            if (typingIndicator) typingIndicator.remove();
            riaChatArea.innerHTML += `<div class="ria-msg">Connection lost.</div>`;
        }
    }

    if (riaSendBtn) riaSendBtn.addEventListener('click', sendRiaMsg);
    if (riaInput) {
        riaInput.addEventListener('keypress', (e) => { 
            if (e.key === 'Enter') sendRiaMsg(); 
        });
    }

    // ==========================================
    // AI NUTRITION COACH — FOOD PHOTO ANALYSIS
    // ==========================================
    
    const cameraScanBtn = document.getElementById('camera-scan-btn');
    const uploadScanBtn = document.getElementById('upload-scan-btn');
    const foodUploadInput = document.getElementById('food-upload-input');
    const imagePreviewArea = document.getElementById('image-preview-area');
    const previewImage = document.getElementById('preview-image');
    const analyzeFoodBtn = document.getElementById('analyze-food-btn');
    const cancelPreviewBtn = document.getElementById('cancel-preview-btn');
    const scannerLoading = document.getElementById('scanner-loading');
    const analysisResults = document.getElementById('analysis-results');
    
    // Camera elements
    const cameraModal = document.getElementById('camera-modal');
    const cameraVideo = document.getElementById('camera-video');
    const cameraCanvas = document.getElementById('camera-canvas');
    const cameraCaptureBtn = document.getElementById('camera-capture-btn');
    const cameraCloseBtn = document.getElementById('camera-close-btn');

    let currentFoodBase64 = null;
    let currentAnalyzedFood = null;
    let cameraStream = null;

    function compressFoodImage(file, maxDimension = 1280, quality = 0.85) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onerror = () => reject(new Error('Could not read the selected image file.'));
            reader.onload = (event) => {
                const rawDataUrl = event.target.result;
                const img = new Image();
                img.onload = () => {
                    try {
                        let w = img.naturalWidth || img.width;
                        let h = img.naturalHeight || img.height;
                        if (!w || !h) {
                            resolve(rawDataUrl);
                            return;
                        }
                        if (w > maxDimension || h > maxDimension) {
                            const scale = Math.min(maxDimension / w, maxDimension / h);
                            w = Math.max(1, Math.round(w * scale));
                            h = Math.max(1, Math.round(h * scale));
                        }
                        const canvas = document.createElement('canvas');
                        canvas.width = w;
                        canvas.height = h;
                        const ctx = canvas.getContext('2d');
                        if (!ctx) {
                            resolve(rawDataUrl);
                            return;
                        }
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, w, h);
                        ctx.drawImage(img, 0, 0, w, h);
                        let compressed = canvas.toDataURL('image/jpeg', quality);
                        // Ensure payload comfortably stays below Groq's base64 size limit
                        if (compressed.length > 4_000_000) {
                            const scale2 = Math.min(960 / w, 960 / h, 1);
                            canvas.width = Math.max(1, Math.round(w * scale2));
                            canvas.height = Math.max(1, Math.round(h * scale2));
                            ctx.fillStyle = '#ffffff';
                            ctx.fillRect(0, 0, canvas.width, canvas.height);
                            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                            compressed = canvas.toDataURL('image/jpeg', 0.72);
                        }
                        resolve(compressed);
                    } catch (err) {
                        resolve(rawDataUrl);
                    }
                };
                img.onerror = () => reject(new Error('Unsupported or corrupted image. Please choose a JPG, PNG, or WebP photo.'));
                img.src = rawDataUrl;
            };
            reader.readAsDataURL(file);
        });
    }

    // --- Upload Photo ---
    uploadScanBtn.addEventListener('click', () => {
        foodUploadInput.click();
    });

    foodUploadInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        foodUploadInput.value = ''; // Reset so same file can be re-selected
        if (!file) return;

        if (file.type && !file.type.startsWith('image/')) {
            if (typeof window.showToast === 'function') {
                window.showToast('Please select a valid image file (JPG, PNG, or WebP).', 'error');
            }
            return;
        }

        try {
            currentFoodBase64 = '';
            currentFoodBase64 = await compressFoodImage(file);
            previewImage.src = currentFoodBase64;
            imagePreviewArea.classList.add('active');
            analysisResults.classList.remove('active');
        } catch (err) {
            if (typeof window.showToast === 'function') {
                window.showToast(err.message || 'Could not load selected image.', 'error');
            }
        }
    });

    // --- Camera Capture ---
    cameraScanBtn.addEventListener('click', async () => {
        try {
            cameraStream = await navigator.mediaDevices.getUserMedia({ 
                video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } 
            });
            cameraVideo.srcObject = cameraStream;
            cameraModal.classList.add('active');
        } catch (err) {
            console.error("Camera access error:", err);
            alert("Camera access denied. Please allow camera access in your browser settings or use the Upload option.");
        }
    });

    cameraCaptureBtn.addEventListener('click', () => {
        // Capture frame from video
        cameraCanvas.width = cameraVideo.videoWidth;
        cameraCanvas.height = cameraVideo.videoHeight;
        const ctx = cameraCanvas.getContext('2d');
        ctx.drawImage(cameraVideo, 0, 0);
        
        currentFoodBase64 = cameraCanvas.toDataURL('image/jpeg', 0.85);
        previewImage.src = currentFoodBase64;
        imagePreviewArea.classList.add('active');
        analysisResults.classList.remove('active');

        // Close camera
        closeCameraModal();
    });

    cameraCloseBtn.addEventListener('click', closeCameraModal);

    function closeCameraModal() {
        cameraModal.classList.remove('active');
        if (cameraStream) {
            cameraStream.getTracks().forEach(track => track.stop());
            cameraStream = null;
        }
    }

    // --- Cancel Preview ---
    cancelPreviewBtn.addEventListener('click', () => {
        imagePreviewArea.classList.remove('active');
        analysisResults.classList.remove('active');
        currentFoodBase64 = null;
        currentAnalyzedFood = null;
    });

    // --- Analyze Food ---
    analyzeFoodBtn.addEventListener('click', async () => {
        if (!currentFoodBase64) return;

        imagePreviewArea.classList.remove('active');
        scannerLoading.classList.add('active');
        analysisResults.classList.remove('active');

        try {
            const response = await fetch('/api/diet/analyze-food', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    user_email: userEmail,
                    image_base64: currentFoodBase64
                })
            });

            const result = await response.json();
            scannerLoading.classList.remove('active');

            if (result.status === "success" && result.data) {
                currentAnalyzedFood = result.data;
                renderAnalysisResults(result.data);
            } else {
                analysisResults.innerHTML = `
                    <div style="text-align:center;padding:20px;color:#ff6b6b;font-size:0.85rem;">
                        <i class="fa-solid fa-triangle-exclamation" style="font-size:1.5rem;margin-bottom:8px;display:block;"></i>
                        ${result.message || 'Analysis failed. Please try with a clearer image.'}
                    </div>`;
                analysisResults.classList.add('active');
            }
        } catch (error) {
            console.error("Food analysis error:", error);
            scannerLoading.classList.remove('active');
            analysisResults.innerHTML = `
                <div style="text-align:center;padding:20px;color:#ff6b6b;font-size:0.85rem;">
                    <i class="fa-solid fa-wifi" style="font-size:1.5rem;margin-bottom:8px;display:block;"></i>
                    Connection failed. Please check your network.
                </div>`;
            analysisResults.classList.add('active');
        }
    });

    // --- Render Analysis Results ---
    function renderAnalysisResults(data) {
        const ratingClass = data.health_rating >= 7 ? 'good' : data.health_rating >= 4 ? 'mid' : 'bad';
        
        // Calculate macro percentages for bars (out of a reasonable daily max)
        const calPct = Math.min((data.calories / targetCalories) * 100, 100);
        const proPct = Math.min((data.protein / 150) * 100, 100);
        const carbPct = Math.min((data.carbs / 300) * 100, 100);
        const fatPct = Math.min((data.fat / 80) * 100, 100);

        let pointsHtml = '';
        if (data.points && Array.isArray(data.points)) {
            pointsHtml = data.points.map((point, i) => `
                <div class="analysis-point">
                    <div class="point-num">${i + 1}</div>
                    <div>${point}</div>
                </div>
            `).join('');
        }

        analysisResults.innerHTML = `
            <div class="analysis-food-header">
                <div>
                    <div class="analysis-food-name">${data.food_name || 'Unknown Food'}</div>
                    <div class="analysis-food-desc">${data.description || ''}</div>
                    ${data.serving_size ? `<div style="font-size:0.7rem;color:var(--accent-orange);margin-top:4px;"><i class="fa-solid fa-plate-wheat"></i> ${data.serving_size}</div>` : ''}
                </div>
                <div class="health-rating ${ratingClass}">
                    <div class="rating-num">${data.health_rating || '?'}</div>
                    <div class="rating-label">/ 10</div>
                </div>
            </div>

            <div class="macro-grid">
                <div class="macro-item macro-cal">
                    <div class="macro-item-header">
                        <span class="macro-item-label">Calories</span>
                        <span class="macro-item-value">${data.calories || 0} kcal</span>
                    </div>
                    <div class="macro-bar"><div class="macro-bar-fill" id="bar-cal"></div></div>
                </div>
                <div class="macro-item macro-pro">
                    <div class="macro-item-header">
                        <span class="macro-item-label">Protein</span>
                        <span class="macro-item-value">${data.protein || 0}g</span>
                    </div>
                    <div class="macro-bar"><div class="macro-bar-fill" id="bar-pro"></div></div>
                </div>
                <div class="macro-item macro-carb">
                    <div class="macro-item-header">
                        <span class="macro-item-label">Carbs</span>
                        <span class="macro-item-value">${data.carbs || 0}g</span>
                    </div>
                    <div class="macro-bar"><div class="macro-bar-fill" id="bar-carb"></div></div>
                </div>
                <div class="macro-item macro-fat">
                    <div class="macro-item-header">
                        <span class="macro-item-label">Fat</span>
                        <span class="macro-item-value">${data.fat || 0}g</span>
                    </div>
                    <div class="macro-bar"><div class="macro-bar-fill" id="bar-fat"></div></div>
                </div>
            </div>

            ${data.fiber !== undefined || data.sugar !== undefined ? `
                <div class="micro-chips-row">
                    ${data.fiber !== undefined ? `<div class="micro-stat-chip">
                        <span>Fiber</span>
                        <span style="color:var(--accent-green);">${data.fiber}g</span>
                    </div>` : ''}
                    ${data.sugar !== undefined ? `<div class="micro-stat-chip">
                        <span>Sugar</span>
                        <span style="color:var(--accent-pink);">${data.sugar}g</span>
                    </div>` : ''}
                </div>
            ` : ''}

            ${pointsHtml ? `
                <div class="analysis-points">
                    <h4><i class="fa-solid fa-clipboard-list"></i> Food Analysis</h4>
                    ${pointsHtml}
                </div>
            ` : ''}

            <div class="log-food-actions">
                <select id="analyzed-meal-type" class="add-meal-select">
                    <option value="Breakfast">Breakfast</option>
                    <option value="Lunch">Lunch</option>
                    <option value="Snacks" selected>Snacks</option>
                    <option value="Dinner">Dinner</option>
                </select>
                <button class="log-analyzed-btn" id="log-analyzed-food-btn">
                    <i class="fa-solid fa-plus-circle"></i> Log This Food
                </button>
            </div>
        `;

        analysisResults.classList.add('active');

        // Animate macro bars after render
        requestAnimationFrame(() => {
            setTimeout(() => {
                const barCal = document.getElementById('bar-cal');
                const barPro = document.getElementById('bar-pro');
                const barCarb = document.getElementById('bar-carb');
                const barFat = document.getElementById('bar-fat');
                if (barCal) barCal.style.width = calPct + '%';
                if (barPro) barPro.style.width = proPct + '%';
                if (barCarb) barCarb.style.width = carbPct + '%';
                if (barFat) barFat.style.width = fatPct + '%';
            }, 100);
        });

        // Log analyzed food button
        const logAnalyzedBtn = document.getElementById('log-analyzed-food-btn');
        if (logAnalyzedBtn) {
            logAnalyzedBtn.addEventListener('click', async () => {
                if (!currentAnalyzedFood) return;

                const selectedMealType = document.getElementById('analyzed-meal-type');
                const mealType = selectedMealType ? selectedMealType.value : 'Snacks';
                const postData = {
                    user_email: userEmail,
                    date: today,
                    meal_type: mealType,
                    items: [{
                        food_name: currentAnalyzedFood.food_name,
                        calories: Math.round(currentAnalyzedFood.calories || 0),
                        protein: parseFloat(currentAnalyzedFood.protein || 0),
                        carbs: parseFloat(currentAnalyzedFood.carbs || 0),
                        fats: parseFloat(currentAnalyzedFood.fat || 0)
                    }],
                    total_calories: Math.round(currentAnalyzedFood.calories || 0),
                    total_protein: parseFloat(currentAnalyzedFood.protein || 0),
                    total_carbs: parseFloat(currentAnalyzedFood.carbs || 0),
                    total_fats: parseFloat(currentAnalyzedFood.fat || 0)
                };

                try {
                    logAnalyzedBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Logging...';
                    logAnalyzedBtn.disabled = true;

                    const response = await fetch('/api/diet/log', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(postData)
                    });

                    if (response.ok) {
                        logAnalyzedBtn.innerHTML = '<i class="fa-solid fa-check-circle"></i> Logged Successfully!';
                        logAnalyzedBtn.style.borderColor = 'var(--accent-green)';
                        logAnalyzedBtn.style.color = 'var(--accent-green)';
                        await loadDietData();
                        
                        // Reset after 2 seconds
                        setTimeout(() => {
                            analysisResults.classList.remove('active');
                            currentAnalyzedFood = null;
                            currentFoodBase64 = null;
                        }, 2000);
                    } else {
                        logAnalyzedBtn.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> Failed to Log';
                        logAnalyzedBtn.disabled = false;
                    }
                } catch (error) {
                    console.error("Log food error:", error);
                    logAnalyzedBtn.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> Network Error';
                    logAnalyzedBtn.disabled = false;
                }
            });
        }
    }
});