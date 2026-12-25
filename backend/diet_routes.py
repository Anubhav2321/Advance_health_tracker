from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import List, Optional
import logging
import os
import json
import base64
from datetime import datetime
from groq import AsyncGroq, Groq
from backend.database import Database

router = APIRouter()
logger = logging.getLogger(__name__)

# ==========================================
# PYDANTIC MODELS (DATA VALIDATION)
# ==========================================
class MealItem(BaseModel):
    food_name: str
    calories: int
    protein: float
    carbs: float
    fats: float

class DietLogSubmit(BaseModel):
    user_email: str
    date: str
    meal_type: str  
    items: List[MealItem]
    total_calories: int
    total_protein: float
    total_carbs: float
    total_fats: float

class AIWarningRequest(BaseModel):
    user_email: str
    food_name: str

class RIADietChat(BaseModel):
    user_email: str
    user_message: str

class FoodAnalysisRequest(BaseModel):
    user_email: str
    image_base64: str

class MealDeleteRequest(BaseModel):
    user_email: str
    date: Optional[str] = None
    meal_index: int

# ==========================================
# HYBRID FOOD DATABASE (MOCK)
# ==========================================
FOOD_MATRIX_DB = {
    "chicken breast": {"calories": 165, "protein": 31.0, "carbs": 0.0, "fats": 3.6},
    "rice": {"calories": 130, "protein": 2.7, "carbs": 28.0, "fats": 0.3},
    "egg": {"calories": 78, "protein": 6.0, "carbs": 0.6, "fats": 5.0},
    "roti": {"calories": 120, "protein": 4.0, "carbs": 20.0, "fats": 3.0},
    "dal": {"calories": 116, "protein": 9.0, "carbs": 20.0, "fats": 1.0},
    "whey protein": {"calories": 120, "protein": 24.0, "carbs": 3.0, "fats": 1.5},
    "apple": {"calories": 95, "protein": 0.5, "carbs": 25.0, "fats": 0.3},
    "banana": {"calories": 105, "protein": 1.3, "carbs": 27.0, "fats": 0.3},
    "milk": {"calories": 42, "protein": 3.4, "carbs": 5.0, "fats": 1.0},
    "paneer": {"calories": 265, "protein": 18.0, "carbs": 1.2, "fats": 20.0},
    "oats": {"calories": 389, "protein": 16.9, "carbs": 66.3, "fats": 6.9},
    "biryani": {"calories": 450, "protein": 15.0, "carbs": 60.0, "fats": 18.0},
    "pizza": {"calories": 285, "protein": 12.0, "carbs": 36.0, "fats": 10.0}
}

# ==========================================
# HELPER FOR GROQ AI
# ==========================================
def get_groq_client():
    groq_api_key = os.environ.get("GROQ_API_KEY", "YOUR_GROQ_API_KEY_HERE")
    if groq_api_key == "YOUR_GROQ_API_KEY_HERE":
        return None
    return AsyncGroq(api_key=groq_api_key)

# ==========================================
# EXISTING CORE ROUTES
# ==========================================
@router.get("/search")
async def search_food(query: str):
    try:
        query_lower = query.lower().strip()
        for food_name, macros in FOOD_MATRIX_DB.items():
            if food_name in query_lower or query_lower in food_name:
                return {"status": "success", "data": {"name": food_name.title(), **macros}}
        
        estimated_data = {"name": query.title(), "calories": 200, "protein": 5.0, "carbs": 20.0, "fats": 10.0}
        return {"status": "success", "data": estimated_data, "message": "Estimated via BioNexus DB"}
    except Exception as e:
        logger.error(f"Search error: {e}")
        raise HTTPException(status_code=500, detail="Search failed")

@router.post("/log")
async def log_diet(diet: DietLogSubmit):
    try:
        db = Database.db
        log_data = diet.model_dump()
        await db.diet_logs.update_one(
            {"user_email": diet.user_email, "date": diet.date},
            {
                "$push": {"meals": log_data},
                "$inc": {
                    "daily_total_calories": diet.total_calories,
                    "daily_total_protein": diet.total_protein,
                    "daily_total_carbs": diet.total_carbs,
                    "daily_total_fats": diet.total_fats
                }
            },
            upsert=True
        )
        return {"status": "success", "message": f"{diet.meal_type} synced."}
    except Exception as e:
        logger.error(f"Diet log error: {e}")
        raise HTTPException(status_code=500, detail="Failed to log diet")

@router.get("/today/{user_email}")
async def get_todays_diet(user_email: str):
    try:
        db = Database.db
        today = datetime.utcnow().strftime("%Y-%m-%d")
        diet_log = await db.diet_logs.find_one({"user_email": user_email, "date": today})
        
        if not diet_log:
            return {"status": "success", "data": {"meals": [], "daily_total_calories": 0}}
        diet_log.pop("_id", None)
        return {"status": "success", "data": diet_log}
    except Exception as e:
        raise HTTPException(status_code=500, detail="Failed to fetch diet logs")


@router.delete("/meal")
async def delete_logged_meal(req: MealDeleteRequest):
    """Deletes a specific meal entry from a day's diet log and recalculates totals."""
    try:
        db = Database.db
        target_date = req.date or datetime.utcnow().strftime("%Y-%m-%d")
        diet_log = await db.diet_logs.find_one({"user_email": req.user_email, "date": target_date})

        if not diet_log or not diet_log.get("meals"):
            raise HTTPException(status_code=404, detail="Diet log not found")

        meals = list(diet_log["meals"])
        if req.meal_index < 0 or req.meal_index >= len(meals):
            raise HTTPException(status_code=400, detail="Invalid meal index")

        meals.pop(req.meal_index)
        total_cal = sum(int(m.get("total_calories", 0)) for m in meals)
        total_pro = round(sum(float(m.get("total_protein", 0)) for m in meals), 1)
        total_carb = round(sum(float(m.get("total_carbs", 0)) for m in meals), 1)
        total_fat = round(sum(float(m.get("total_fats", 0)) for m in meals), 1)

        await db.diet_logs.update_one(
            {"user_email": req.user_email, "date": target_date},
            {"$set": {
                "meals": meals,
                "daily_total_calories": total_cal,
                "daily_total_protein": total_pro,
                "daily_total_carbs": total_carb,
                "daily_total_fats": total_fat
            }}
        )
        return {"status": "success", "message": "Meal removed"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Delete meal error: {e}")
        raise HTTPException(status_code=500, detail="Failed to delete meal")


# ==========================================
# 🚀 NEW AI FEATURES (WARNING, PLANNER, RIA)
# ==========================================

@router.post("/ai-warning")
async def ai_food_warning(req: AIWarningRequest):
    """Checks if the food matches user's goal and gives a warning/alternative."""
    try:
        db = Database.db
        user = await db.users.find_one({"email": req.user_email})
        goal = user.get("goal", "maintenance") if user else "maintenance"
        
        client = get_groq_client()
        if not client:
            return {"status": "success", "warning": None} # Skip if no API key

        prompt = f"""
        The user's fitness goal is '{goal}'. They are about to eat '{req.food_name}'.
        If this food is bad for their goal (e.g. Biryani for weight loss), write a short, friendly warning starting with 'WARNING:' and suggest a smart, healthy alternative.
        If it is good for their goal, give a short encouraging response with 'GOOD CHOICE:'.
        Keep it under 3 sentences. Be strict but polite.
        """
        
        completion = await client.chat.completions.create(
            messages=[{"role": "user", "content": prompt}],
            model="openai/gpt-oss-20b", temperature=0.6, max_tokens=150
        )
        return {"status": "success", "warning": completion.choices[0].message.content}
    except Exception as e:
        logger.error(f"AI Warning Error: {e}")
        return {"status": "error", "warning": "AI analysis unavailable."}


@router.get("/ai-planner/{user_email}")
async def ai_meal_planner(user_email: str):
    """Generates a 1-click full day meal plan + Grocery List."""
    try:
        db = Database.db
        user = await db.users.find_one({"email": user_email})
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
            
        goal = user.get("goal", "maintenance")
        target_cal = user.get("target_calories", 2000)
        
        client = get_groq_client()
        if not client:
            return {"status": "error", "message": "API key required for Planner."}

        prompt = f"""
        Act as a professional AI dietitian. Create a strict 1-day meal plan for a user whose goal is {goal} and target is {target_cal} kcal.
        Format exactly like this (use HTML bold tags <b> for headings):
        <b>Breakfast:</b> [details]<br>
        <b>Lunch:</b> [details]<br>
        <b>Snacks:</b> [details]<br>
        <b>Dinner:</b> [details]<br>
        <b>Water Intake:</b> [details]<br>
        <br><b>🛒 Grocery List:</b> [comma separated list of items needed]
        Do not add extra conversational text.
        """
        
        completion = await client.chat.completions.create(
            messages=[{"role": "user", "content": prompt}],
            model="openai/gpt-oss-20b", temperature=0.7, max_tokens=350
        )
        return {"status": "success", "plan": completion.choices[0].message.content}
    except Exception as e:
        logger.error(f"AI Planner Error: {e}")
        raise HTTPException(status_code=500, detail="Failed to generate plan.")


@router.post("/ria-consult")
async def ria_diet_consult(req: RIADietChat):
    """Context-aware RIA chat for the Diet Page."""
    try:
        db = Database.db
        today = datetime.utcnow().strftime("%Y-%m-%d")
        
        # Fetch Context
        user = await db.users.find_one({"email": req.user_email})
        diet_log = await db.diet_logs.find_one({"user_email": req.user_email, "date": today})
        
        target_cal = user.get("target_calories", 2000) if user else 2000
        consumed_cal = diet_log.get("daily_total_calories", 0) if diet_log else 0
        remaining_cal = target_cal - consumed_cal
        
        client = get_groq_client()
        if not client:
            return {"status": "success", "reply": "RIA is offline. Core LLaMA API missing."}

        system_prompt = f"""
        You are RIA, an advanced AI health coach created by Anubhav. You are currently in the 'Diet Matrix' module.
        Context: The user has a target of {target_cal} kcal. They have consumed {consumed_cal} kcal today. Remaining: {remaining_cal} kcal.
        Rules:
        1. Answer their query keeping their remaining calories in mind.
        2. STRICT RULE: You must ONLY talk about health, diet, fitness, and nutrition. If they ask about anything else (coding, weather, general chat), output a warning and gently refuse, guiding them back to health.
        3. Keep it short, cute, and use emojis.
        """
        
        completion = await client.chat.completions.create(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": req.user_message}
            ],
            model="openai/gpt-oss-20b", temperature=0.6, max_tokens=200
        )
        return {"status": "success", "reply": completion.choices[0].message.content}
    except Exception as e:
        logger.error(f"RIA Consult Error: {e}")
        return {"status": "error", "reply": "Connection lost. Try again! 📡"}


# ==========================================
# AI NUTRITION COACH — FOOD PHOTO ANALYSIS
# ==========================================
def get_sync_groq_client():
    groq_api_key = os.environ.get("GROQ_API_KEY", "YOUR_GROQ_API_KEY_HERE")
    if groq_api_key == "YOUR_GROQ_API_KEY_HERE":
        return None
    return Groq(api_key=groq_api_key)

def _extract_json_object(raw_text: str) -> str:
    """Strip reasoning tags and markdown fences and extract the JSON object."""
    import re
    cleaned = re.sub(r"<think>[\s\S]*?</think>", "", raw_text or "").strip()
    if "```" in cleaned:
        json_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
        if json_match:
            cleaned = json_match.group(1).strip()
        else:
            cleaned = cleaned.replace("```json", "").replace("```", "").strip()
    if not cleaned.startswith("{"):
        start_idx = cleaned.find("{")
        end_idx = cleaned.rfind("}") + 1
        if start_idx != -1 and end_idx > start_idx:
            cleaned = cleaned[start_idx:end_idx]
    return cleaned


def _prepare_image_data_url(raw_image: str) -> tuple[str | None, str | None]:
    """Validate and preserve MIME type for a base64-encoded image."""
    import re
    value = (raw_image or "").strip()
    if not value:
        return None, "No food image provided. Please upload or capture a photo first."

    mime_type = "image/jpeg"
    b64_payload = value
    if value.startswith("data:"):
        header, sep, payload = value.partition(",")
        if not sep:
            return None, "Invalid image data format. Please re-select your photo."
        mime_match = re.match(
            r"^data:(image/(?:jpeg|jpg|png|webp|gif));base64$",
            header.strip(),
            re.IGNORECASE,
        )
        if mime_match:
            detected = mime_match.group(1).lower()
            mime_type = "image/jpeg" if detected == "image/jpg" else detected
        b64_payload = payload.strip()

    b64_payload = re.sub(r"\s+", "", b64_payload)
    if not b64_payload:
        return None, "Selected image is empty. Please choose another photo."

    # Stay safely under Groq Vision's 4MB base64 payload limit
    if len(b64_payload) > 5_200_000:
        return None, "Image is too large for scanning. Please upload a smaller photo."

    return f"data:{mime_type};base64,{b64_payload}", None


@router.post("/analyze-food")
async def analyze_food_photo(req: FoodAnalysisRequest):
    """
    AI Nutrition Coach: Accepts a base64-encoded food image,
    uses Groq Vision model to identify the food and provide
    detailed nutritional analysis with health rating.
    """
    from groq import AsyncGroq

    try:
        groq_api_key = os.environ.get("GROQ_API_KEY", "")
        if not groq_api_key or groq_api_key == "YOUR_GROQ_API_KEY_HERE":
            return {"status": "error", "message": "API key required for Food Analysis."}

        image_data_url, image_err = _prepare_image_data_url(req.image_base64)
        if image_err:
            return {"status": "error", "message": image_err}

        system_prompt = """You are BioNexus Nutrition AI — an expert food analyst specializing in Indian, Asian, and global cuisines.

CRITICAL RULES:
1. You MUST output ONLY a raw JSON object. No markdown. No code fences. No explanation text. No thinking.
2. Identify the food using its authentic cultural name (e.g., "Chicken Biryani", "Paneer Tikka Masala", "Aloo Paratha", "Dal Makhani", "Chole Bhature", "Pav Bhaji").
3. For Indian foods, use the Hindi/regional name that Indians commonly use (e.g., "Rajma Chawal" not "Kidney Bean Curry with Rice").
4. The description must explain what the dish IS — its ingredients, cooking style, and origin. NOT what you see in the image.
5. Points should include: nutritional benefits, who should eat it, best time to eat, cultural significance, and a healthy tip.

You know all Indian foods: Biryani, Pulao, Khichdi, Dal (all types), Roti, Naan, Paratha, Dosa, Idli, Sambar, Rasam, Paneer dishes, Sabzi varieties, Raita, Papad, Pickle, Mithai, Halwa, Gulab Jamun, Jalebi, Ladoo, Vada, Bhaji, Pakora, Chaat, Pani Puri, Samosa, Kachori, Dhokla, Upma, Poha, etc."""

        user_prompt = """Analyze this food image. Output ONLY this JSON structure (no other text):

{"food_name":"Exact dish name","description":"2-3 sentence description of what this dish is, its key ingredients and how it is traditionally prepared","calories":350,"protein":15.5,"carbs":45.0,"fat":12.0,"fiber":3.5,"sugar":8.0,"health_rating":7,"serving_size":"1 plate (approx 300g)","points":["Nutritional benefit of this food","Who should eat this and who should avoid","Best time of day to consume this","Cultural or regional significance","One healthy tip or alternative"]}"""

        # Active Groq Vision models
        VISION_MODELS = [
            "qwen/qwen3.8-27b",
        ]

        raw_response = None
        vision_success = False
        last_error = ""
        client = AsyncGroq(api_key=groq_api_key)

        for model_id in VISION_MODELS:
            try:
                completion = await client.chat.completions.create(
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {
                            "role": "user",
                            "content": [
                                {"type": "text", "text": user_prompt},
                                {"type": "image_url", "image_url": {"url": image_data_url}},
                            ],
                        },
                    ],
                    model=model_id,
                    temperature=0.2,
                    max_tokens=1200,
                )
                raw_response = (completion.choices[0].message.content or "").strip()
                if raw_response:
                    vision_success = True
                    logger.info(f"Vision analysis succeeded with model: {model_id}")
                    break
            except Exception as model_err:
                last_error = str(model_err)
                logger.warning(f"Vision model {model_id} failed: {model_err}")
                continue

        if not vision_success or not raw_response:
            logger.error(f"All vision models failed. Last error: {last_error}")
            err_lower = last_error.lower()
            if "413" in err_lower or "too large" in err_lower:
                msg = "Image is too large for scanning. Please upload a smaller or cropped photo."
            elif "429" in err_lower or "rate" in err_lower:
                msg = "AI scanner is busy right now due to rate limits. Please wait a moment and try again."
            else:
                msg = "Could not analyze the food photo right now. Please try a clearer food photo or search for your meal above."
            return {"status": "error", "message": msg}

        cleaned_response = _extract_json_object(raw_response)

        try:
            food_data = json.loads(cleaned_response)
        except json.JSONDecodeError:
            logger.warning("Model returned non-JSON. Attempting AI re-parse...")
            logger.debug(f"Raw: {raw_response[:500]}")
            try:
                fix_completion = await client.chat.completions.create(
                    messages=[
                        {"role": "system", "content": "You extract food data from text and return ONLY a JSON object. No other text."},
                        {
                            "role": "user",
                            "content": f"""Extract the food information from this AI response and return ONLY valid JSON:

{raw_response[:1200]}

Return this exact JSON format:
{{"food_name":"Indian/cultural name of the food","description":"2-3 sentences about what this dish is and its ingredients","calories":350,"protein":15.0,"carbs":45.0,"fat":12.0,"fiber":3.0,"sugar":5.0,"health_rating":7,"serving_size":"1 plate","points":["Benefit 1","Benefit 2","Benefit 3","Benefit 4","Tip"]}}""",
                        },
                    ],
                    model="openai/gpt-oss-120b",
                    temperature=0.1,
                    max_tokens=700,
                )
                fix_response = _extract_json_object(fix_completion.choices[0].message.content or "")
                food_data = json.loads(fix_response)
                logger.info("Successfully re-parsed food data via text model")
            except Exception as reparse_err:
                logger.warning(f"Re-parse also failed: {reparse_err}")
                return {
                    "status": "error",
                    "message": "Could not extract structured nutrition details from this image. Please retry with a clearer photo or search for your meal above.",
                }

        if not isinstance(food_data, dict) or not food_data.get("food_name"):
            return {
                "status": "error",
                "message": "No recognizable food dish found in the image. Please take a closer, well-lit photo of your meal.",
            }

        food_data.setdefault("description", "")
        food_data.setdefault("calories", 0)
        food_data.setdefault("protein", 0)
        food_data.setdefault("carbs", 0)
        food_data.setdefault("fat", 0)
        food_data.setdefault("fiber", 0)
        food_data.setdefault("sugar", 0)
        food_data.setdefault("health_rating", 5)
        food_data.setdefault("serving_size", "1 serving")
        if not isinstance(food_data.get("points"), list):
            food_data["points"] = []

        return {"status": "success", "data": food_data}

    except Exception as e:
        logger.error(f"Food Analysis Error: {e}")
        return {"status": "error", "message": f"Food analysis failed: {str(e)}"}