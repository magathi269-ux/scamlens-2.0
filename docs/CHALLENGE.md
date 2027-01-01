# Unleash LLM Innovation Challenge · ScamLens 2.0

**Team AMNEX | Recommended track: Financial Inclusion**

## Problem
Many people receive suspicious financial messages written in unfamiliar languages or under pressure. A generic red warning does not explain what a sender is requesting, how to verify it, or what to do if the recipient has already acted.

## The innovation: intent-to-action bridge

1. A recipient chooses text, a screenshot, or a voice message. Screenshot OCR produces editable text; users decide whether to analyze the words.
2. On-device rules inspect common warning indicators and link structure. This is the private fallback, not a fraud verdict.
3. With explicit consent, a masked message reaches an instruction-tuned LLM. The model identifies a *possible sender intent* from a small taxonomy (credentials, payment, account pressure, link/installation, reward, urgency, unknown) and points to a literal phrase.
4. FastAPI validates that the intent and evidence are well formed and that the quoted phrase actually occurs in the masked input. These checks cannot prove the model's interpretation is correct.
5. A small, curated, source-linked multilingual playbook selects fixed safety advice for the inferred intent **and the user's current situation** (not acted, shared details/clicked, sent money). The model cannot write a new hotline, URL or recovery process into this guidance.
6. The user can check off steps, hear them with an available local device voice, or share only the guidance with a trusted person. Reporting remains user-initiated.

This is structured semantic extraction and retrieval from a closed safety knowledge base, not a general chatbot, model-generated fraud probability, or externally searched RAG.

## LLM setup for a genuine challenge demo

Use the Apache-2.0 licensed Qwen2.5-7B-Instruct model via Ollama on the **same computer as FastAPI**.

- Model card: https://huggingface.co/Qwen/Qwen2.5-7B-Instruct
- Ollama API documentation: https://docs.ollama.com/api/openai-chat-completions
- Official challenge: https://www.unleashllm.in/

Install Ollama from its official website if you have permission to install software, open it, then run:

```powershell
ollama pull qwen2.5:7b
ollama list
```

Set the following in `backend/.env` and restart FastAPI:

```dotenv
SCAMLENS_LOCAL_LLM=1
OLLAMA_MODEL=qwen2.5:7b
```

Enable **Use AI to understand the request** in the app. Review the redacted preview, then run the check. If Ollama is unavailable, the visible result falls back to rules; do not present that fallback as a live LLM result. Model download, memory and response times depend on your computer. The hosted Groq integration is still available as an alternative (authorized credentials required); the challenge demonstration should use a model meeting the organizer's model criterion.

## Suggested demonstration

| Test | Show |
|---|---|
| “Send your OTP immediately.” | Offline indicators, quoted evidence, private-code intent, simple recommended actions. |
| “Read out the six digits that appeared in your banking app just now.” | Run first with rules, then enable the local LLM. Check whether the model correctly interprets the indirect request. Do not claim it always does. |
| “otp anuppunga, account block aagidum.” | Select Tamil or Tanglish and inspect the translated explanation and action plan. |
| Synthetic screenshot with a suspicious message | Extract the text (Tesseract server optional), edit it, then analyze it. |
| “I sent money” | Use the immediate reporting checklist even without entering a message. |
| Normal order collection notice | Demonstrate uncertainty and independent verification rather than a guaranteed “safe” verdict. |

## Evaluation and remaining work
- Automated tests cover rule matching, consent, structured model-response validation using mocks, masking, recovery selection, privacy of share summaries, false-claim uncertainty, and OCR.
- A designer flow test and real model evaluation on varied multilingual examples remain necessary; do not claim benchmark accuracy or fraud prevented.
- Live Groq/fact-check calls, actual Android install, speech voices and Web Share behavior must be checked on the target device. OCR needs Tesseract and each desired language pack.
- The app is a prototype. For public deployment add service abuse protection, audit privacy and security, validate translated guidance with native speakers, and periodically verify official reporting resources.

## Safety guidance sources
- Reserve Bank of India: https://rbi.org.in/press-releases/consumer-awareness-cyber-threats-and-frauds-53185
- Ministry of Home Affairs, cybercrime response: https://www.pib.gov.in/PressReleasePage.aspx?PRID=2287674&lang=2&reg=48
- National Cyber Crime Reporting Portal: https://cybercrime.gov.in/

The app does not submit complaints, promise recovery, check a bank account, confirm the sender's identity, or open suspicious links.
