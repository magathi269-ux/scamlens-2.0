import asyncio
import os
from pathlib import Path
from typing import Literal
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from dotenv import load_dotenv
from .detector import analyze_rules, associate_timestamps, merge_ai
from . import providers
from .guide import redact
from . import screenshot

load_dotenv(Path(__file__).with_name(".env"))
app = FastAPI(title="ScamLens 2.0", version="0.2.0")
origins = os.getenv("ALLOWED_ORIGINS","http://localhost:5173,http://127.0.0.1:5173,http://localhost,https://localhost").split(",")
app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in origins if o.strip()], allow_methods=["GET","POST"], allow_headers=["Content-Type"])
MAX_AUDIO = 10 * 1024 * 1024
provider_slots = asyncio.Semaphore(3)
Mode = Literal["scam", "social", "claim"]
Language = Literal["English", "Tamil", "Hindi", "Tanglish", "Hinglish"]

@app.middleware("http")
async def privacy_headers(request: Request, call_next):
    if request.url.path.startswith("/api/"):
        try:
            size = int(request.headers.get("content-length","0"))
        except ValueError:
            size = 0
        limit = MAX_AUDIO + 65536 if request.url.path == "/api/audio" else screenshot.MAX_IMAGE + 65536 if request.url.path == "/api/screenshot" else 65536
        if size > limit:
            from fastapi.responses import JSONResponse
            return JSONResponse(status_code=413, content={"detail":"Request is too large."})
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response

class AnalyzeRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    mode: Mode = "scam"
    language: Language = "English"
    allow_online: bool = False

@app.get("/api/health")
async def health():
    return {"status":"ok", "rules":True, "online_ai":providers.context_available(), "context_model":providers.context_model() if providers.context_available() else None, "context_provider":"local" if os.getenv("SCAMLENS_LOCAL_LLM") == "1" else "hosted", 
            "screenshot":screenshot.available(), "audio":bool(os.getenv("GROQ_API_KEY")), "factcheck":bool(os.getenv("FACTCHECK_API_KEY"))}

async def analyze(text, mode, language, online):
    result = analyze_rules(text, mode, language)
    if not online:
        return result
    if mode == "claim":
        if not os.getenv("FACTCHECK_API_KEY"):
            result["verification"]["message"] = "Online fact-check service is not configured. The claim remains unverified."
            return result
        try:
            async with provider_slots:
                reviews = await providers.factcheck(text)
            result["verification"] = {"status":"related_reviews" if reviews else "unverified","reviews":reviews,
                "message":"Related published reviews were found. Compare their exact claims and dates." if reviews else "No related published reviews found. This does not establish truth or falsity."}
            result["source"] = "factcheck-search"
        except Exception:
            result["verification"]["message"] = "Online fact-check search is unavailable. The claim remains unverified."
        return result
    if not providers.context_available():
        result["notices"].append("AI is not configured. Showing rule-based analysis.")
        return result
    try:
        async with provider_slots:
            masked = redact(text)
            result = merge_ai(result, masked, await providers.context_analysis(masked,mode,language))
            if masked != text:
                result["notices"].append("Common private details were masked before contextual analysis.")
    except Exception:
        result["notices"].append("Online AI is unavailable. Showing rule-based analysis.")
    return result

@app.post("/api/analyze")
async def analyze_text(request: AnalyzeRequest):
    if not request.text.strip():
        raise HTTPException(400, "Enter a message or claim.")
    return await analyze(request.text.strip(), request.mode, request.language, request.allow_online)

@app.post("/api/audio")
async def analyze_audio(file: UploadFile = File(...), mode: Mode = Form("social"),
                        language: Language = Form("English"), consent: bool = Form(False)):
    try:
        if not consent:
            raise HTTPException(400, "Consent is required to send audio to the transcription service.")
        if not os.getenv("GROQ_API_KEY"):
            raise HTTPException(503, "Audio transcription is not configured on this server.")
        suffix = Path(file.filename or "").suffix.lower()
        allowed = {".mp3",".mp4",".m4a",".wav",".ogg",".webm",".flac",".mpeg",".mpga"}
        mime = file.content_type or "application/octet-stream"
        if suffix not in allowed or not (mime.startswith("audio/") or mime in {"video/mp4","video/webm","application/octet-stream"}):
            raise HTTPException(415, "Choose a supported audio file (MP3, WAV, M4A, OGG, WebM or FLAC).")
        data = await file.read(MAX_AUDIO+1)
        if not data or len(data) > MAX_AUDIO:
            raise HTTPException(400, "Choose a non-empty audio file under 10 MB.")
        try:
            async with provider_slots:
                transcript, segments = await providers.transcribe(data, "audio"+suffix, mime)
        except Exception:
            raise HTTPException(502, "Transcription is unavailable. Please try again later.")
        if not transcript:
            raise HTTPException(422, "No speech was transcribed.")
        truncated = len(transcript) > 5000
        result = await analyze(transcript[:5000], mode, language, True)
        result["transcript"] = transcript[:5000]
        result["segments"] = segments[:500]
        if truncated:
            result["notices"].append("Only the first 5,000 transcript characters were analyzed.")
        result["notices"].append("Transcription may contain errors, especially with mixed languages. Check against the original audio.")
        return associate_timestamps(result, segments)
    finally:
        await file.close()

@app.post("/api/screenshot")
async def extract_screenshot(file: UploadFile = File(...), language: Language = Form("English"), consent: bool = Form(False)):
    try:
        if not consent:
            raise HTTPException(400, "Consent is required to send the screenshot to the server.")
        if not screenshot.available():
            raise HTTPException(503, "Screenshot OCR is not installed on this server. Paste the message instead.")
        if file.content_type not in {"image/png","image/jpeg","image/webp","application/octet-stream"}:
            raise HTTPException(415, "Choose a PNG, JPG or WebP screenshot.")
        raw = await file.read(screenshot.MAX_IMAGE+1)
        try:
            async with provider_slots:
                extracted, language_data = await asyncio.to_thread(screenshot.extract_text, raw, language)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        except Exception:
            raise HTTPException(502, "Could not extract text. Try a clearer screenshot or paste the message.")
        if not extracted:
            raise HTTPException(422, "No readable text was found. Try a clearer screenshot.")
        return {"text":extracted,"language_data":language_data,"notice":"Review extracted text for mistakes and remove private details before checking it."}
    finally:
        await file.close()

dist = Path(__file__).resolve().parents[1] / "frontend" / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
