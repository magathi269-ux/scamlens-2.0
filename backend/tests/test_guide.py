import io
import os
import unittest
from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont
from backend.main import app
from backend.guide import redact, validate_intent
from backend import screenshot

class GuideTests(unittest.TestCase):
    def setUp(self):
        self.client=TestClient(app)
    def test_mask_common_private_details(self):
        original="Send OTP: 123456 to example@example.test; https://example.test/private?key=abc or 98765 43210"
        masked=redact(original)
        for item in ["123456","example@example.test","key=abc","98765","43210"]:
            self.assertNotIn(item,masked)
        self.assertEqual(redact(masked),masked)
    def test_grounded_intent(self):
        self.assertIsNone(validate_intent({"id":"credentials","quote":"not there"},"Hello"))
        self.assertIsNone(validate_intent({"id":"invented","quote":"Hello"},"Hello"))
        self.assertEqual(validate_intent({"id":"payment","quote":"send money"},"send money now")["source"],"llm")
    def test_llm_changes_guide_for_indirect_request(self):
        message="Read out the six digits that appeared in your banking app just now."
        fixture={"intent":{"id":"credentials","quote":"Read out the six digits"},"evidence":[]}
        with patch.dict(os.environ,{"SCAMLENS_LOCAL_LLM":"1"}), patch("backend.providers.context_analysis",new_callable=AsyncMock,return_value=fixture) as model:
            result=self.client.post("/api/analyze",json={"text":message,"allow_online":True}).json()
            self.assertEqual(result["intent"]["id"],"credentials")
            self.assertEqual(result["source"],"rules+ai")
            self.assertIn("Credential request",[e["category"] for e in result["evidence"]])
            self.assertTrue(model.called)
    def test_fabricated_model_intent_rejected(self):
        with patch.dict(os.environ,{"SCAMLENS_LOCAL_LLM":"1"}), patch("backend.providers.context_analysis",new_callable=AsyncMock,return_value={"intent":{"id":"payment","quote":"pay now"},"evidence":[]}):
            result=self.client.post("/api/analyze",json={"text":"Hello there","allow_online":True}).json()
            self.assertNotIn("intent",result)
            self.assertEqual(result["score"],0)
    def test_direct_api_redacts_before_model(self):
        with patch.dict(os.environ,{"SCAMLENS_LOCAL_LLM":"1"}), patch("backend.providers.context_analysis",new_callable=AsyncMock,return_value={"evidence":[]}) as model:
            self.client.post("/api/analyze",json={"text":"OTP: 123456", "allow_online":True})
            self.assertNotIn("123456",model.call_args.args[0])
    def test_screenshot_consent(self):
        with patch("backend.screenshot.available",return_value=True):
            r=self.client.post("/api/screenshot",files={"file":("scan.png",b"bad","image/png")})
            self.assertEqual(r.status_code,400)
            r=self.client.post("/api/screenshot",data={"consent":"true"},files={"file":("scan.png",b"bad","image/png")})
            self.assertEqual(r.status_code,400)
    @unittest.skipUnless(screenshot.available(),"Tesseract not installed")
    def test_real_screenshot_ocr(self):
        im=Image.new("RGB",(920,160),"white")
        font=ImageFont.load_default(size=40)
        ImageDraw.Draw(im).text((20,35),"Verify the message first",font=font,fill="black")
        buffer=io.BytesIO();im.save(buffer,format="PNG")
        response=self.client.post("/api/screenshot",data={"consent":"true"},files={"file":("scan.png",buffer.getvalue(),"image/png")})
        self.assertEqual(response.status_code,200,response.text)
        self.assertIn("message",response.json()["text"].lower())
