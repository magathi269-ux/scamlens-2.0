import os
import unittest
from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient
from backend.main import app
from backend.detector import analyze_rules, merge_ai

class DetectorTests(unittest.TestCase):
    def test_scam(self):
        r = analyze_rules("Send your OTP immediately. https://bit.ly/example")
        self.assertEqual(r["level"], "High")
        self.assertTrue(r["evidence"])
        self.assertEqual(r["links"][0]["status"], "Caution")
    def test_languages(self):
        for text,lang in [("உடனே பணம் அனுப்ப", "Tamil"), ("तुरंत पैसे भेज", "Hindi"), ("otp anuppunga", "Tanglish"), ("otp bhejo", "Hinglish")]:
            with self.subTest(lang=lang):
                self.assertGreater(analyze_rules(text,language=lang)["score"],0)
    def test_social_and_context(self):
        result = analyze_rules("Someone said you are worthless", "social")
        self.assertTrue(result["review_recommended"])
        self.assertTrue(result["notices"])
        self.assertEqual(analyze_rules("Hello, have a nice day", "social")["score"],0)
        self.assertEqual(analyze_rules("People from that community do not belong", "social")["level"], "High")
    def test_no_fabricated_evidence(self):
        r = merge_ai(analyze_rules("Hello"), "Hello", {"evidence":[{"quote":"not there","category":"Credential request","reason":"Not valid"}]})
        self.assertEqual(r["score"],0)
    def test_claim(self):
        self.assertIsNone(analyze_rules("A viral claim","claim")["score"])

class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
    def test_health(self):
        response = self.client.get("/api/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["cache-control"], "no-store")
    def test_text_no_consent(self):
        with patch.dict(os.environ, {"GROQ_API_KEY":"mock"}), patch("backend.providers.context_analysis",new_callable=AsyncMock) as ai:
            r = self.client.post("/api/analyze",json={"text":"Send your OTP","mode":"scam"}).json()
            self.assertEqual(r["source"],"server-rules")
            ai.assert_not_called()
    def test_ai_fallback(self):
        with patch.dict(os.environ, {"GROQ_API_KEY":"mock"}), patch("backend.providers.context_analysis",new_callable=AsyncMock,side_effect=RuntimeError):
            r = self.client.post("/api/analyze",json={"text":"Hello","allow_online":True}).json()
            self.assertEqual(r["score"],0)
            self.assertTrue(r["notices"])
    def test_ai_valid_evidence(self):
        with patch.dict(os.environ, {"GROQ_API_KEY":"mock"}), patch("backend.providers.context_analysis",new_callable=AsyncMock,return_value={"evidence":[{"quote":"give me the login code","category":"Credential request","reason":"Possible request for a private code"}]}):
            r = self.client.post("/api/analyze",json={"text":"give me the login code","allow_online":True}).json()
            self.assertEqual(r["source"],"rules+ai")
            self.assertEqual(r["level"],"High")
    def test_claim_unverified_without_key(self):
        with patch.dict(os.environ, {"FACTCHECK_API_KEY":""}):
            r = self.client.post("/api/analyze",json={"text":"Viral claim","mode":"claim","allow_online":True}).json()
            self.assertEqual(r["level"],"Unverified")
            self.assertIsNone(r["score"])
    def test_factcheck_related_not_verdict(self):
        review = {"claim":"Related claim","publisher":"Test","rating":"Example rating","url":"https://example.com/review","date":"2025-01-01"}
        with patch.dict(os.environ, {"FACTCHECK_API_KEY":"mock"}), patch("backend.providers.factcheck",new_callable=AsyncMock,return_value=[review]):
            r = self.client.post("/api/analyze",json={"text":"Viral claim","mode":"claim","allow_online":True}).json()
            self.assertEqual(r["verification"]["status"],"related_reviews")
            self.assertEqual(r["level"],"Unverified")
    def test_audio_consent_and_config(self):
        def post(consent): return self.client.post("/api/audio",data={"consent":consent},files={"file":("sample.wav",b"example","audio/wav")})
        with patch.dict(os.environ, {"GROQ_API_KEY":""}):
            self.assertEqual(post("false").status_code,400)
            self.assertEqual(post("true").status_code,503)
    def test_audio_mock_timestamp(self):
        with patch.dict(os.environ, {"GROQ_API_KEY":"mock"}), patch("backend.providers.transcribe",new_callable=AsyncMock,return_value=("you are worthless",[{"text":"you are worthless","start":0,"end":2}])), patch("backend.providers.context_analysis",new_callable=AsyncMock,return_value={"evidence":[]}):
            r = self.client.post("/api/audio",data={"consent":"true"},files={"file":("sample.wav",b"example","audio/wav")}).json()
            self.assertEqual(r["evidence"][0]["start_time"],0)
            self.assertEqual(r["transcript"],"you are worthless")
    def test_validation(self):
        self.assertEqual(self.client.post("/api/analyze",json={"text":"   "}).status_code,400)
        self.assertEqual(self.client.post("/api/analyze",json={"text":"x"*5001}).status_code,422)
