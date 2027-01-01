"""Optional server-local OCR. No screenshot sent to a third-party provider."""
import io
import os
import shutil
import subprocess
from PIL import Image, UnidentifiedImageError

MAX_IMAGE = 8 * 1024 * 1024
MAX_PIXELS = 16_000_000

def available():
    return bool(shutil.which("tesseract"))

def extract_text(raw, language):
    if not raw or len(raw) > MAX_IMAGE:
        raise ValueError("Choose a non-empty screenshot under 8 MB.")
    try:
        with Image.open(io.BytesIO(raw)) as im:
            if im.format not in ("PNG","JPEG","WEBP") or im.width * im.height > MAX_PIXELS:
                raise ValueError("Choose a PNG, JPG or WebP image under 16 megapixels.")
            image = im.convert("RGB")
            buffer = io.BytesIO()
            image.save(buffer,format="PNG")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ValueError("The file is not a readable screenshot.") from exc
    # Language data is optional. Never take command options from an uploaded file.
    preferred = {"Tamil":"tam","Tanglish":"tam","Hindi":"hin","Hinglish":"hin"}.get(language)
    args = {"check":True,"stdout":subprocess.PIPE,"stderr":subprocess.PIPE,"timeout":20}
    langs = subprocess.run(["tesseract","--list-langs"],**args).stdout.decode("utf-8","replace").splitlines()
    requested = "eng+"+preferred if preferred and preferred in langs else "eng"
    out = subprocess.run(["tesseract","stdin","stdout","-l",requested,"--psm","6"],input=buffer.getvalue(),**args)
    return out.stdout.decode("utf-8","replace").strip()[:5000], requested
