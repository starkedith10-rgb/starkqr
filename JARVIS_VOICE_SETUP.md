# R&R Team JARVIS — Free English + Kannada Telegram Voice

This branch replaces paid speech APIs with self-hosted open-source speech models. No ElevenLabs or OpenAI speech API key is used for voice.

## Architecture
- Existing Node.js Render service remains the private Telegram bot and monitoring controller.
- A separate Render Docker service runs Whisper.cpp for voice recognition and small ONNX models for Indian English and Kannada speech synthesis.
- The speech API is protected by a shared secret. It does not connect to Google Sheets or receive scanner serial/LPN field values.
- Audio is processed in temporary files and removed after each request.

## Create the speech service on Render
Create a **new Web Service** from this repository:
- Name: `rr-jarvis-speech`
- Runtime: Docker
- Branch: `jarvis-kannada-english-conversation`
- Root Directory: `speech-service`
- Plan: Free for initial testing
- Health Check Path: `/healthz`

Add `JARVIS_SPEECH_SECRET` to this new service using a long random value. After deployment, copy the service URL.

## Configure the existing JARVIS service
In the existing `starkqr-oq7x` Render service, add:
- `JARVIS_SPEECH_URL`: the speech service URL, without a trailing slash
- `JARVIS_SPEECH_SECRET`: the exact same secret

Do not add any `ELEVENLABS_*` variables. Keep existing Telegram, Google Sheets, webhook and monitoring settings unchanged. Redeploy after merging the PR.

## Test
1. Open the speech service `/healthz`; all three model checks should be true.
2. In a private Telegram chat using an authorized admin account, send an English voice note.
3. Confirm JARVIS returns transcript, normal text answer and voice reply.
4. Test Kannada script: "ಇವತ್ತು ಯಾರು ಸ್ಕ್ಯಾನಿಂಗ್ ಮಾಡುತ್ತಿದ್ದಾರೆ?"
5. Test Kannada spoken in English letters and mixed Kannada-English. Confirm recognition with real recordings.

## Free-tier limitations
- Whisper.cpp multilingual tiny supports Kannada, but short/noisy/rapid or code-switched speech can be misrecognized.
- English and Kannada TTS use separate small CPU/ONNX voices. They are practical starter voices, not a custom movie-quality JARVIS voice.
- Free Render services can sleep when idle. The speech service may cold-start and voice replies may be delayed.
- Free instances have tight RAM/CPU limits. If the model build fails, the service runs out of memory, or inference is too slow, the free instance may not be sufficient; do not move these models into the main monitoring service.
- Model cards: `sulabhkatiyar/indic-tiny-tts-english` and `sulabhkatiyar/indic-tiny-tts-kannada`. Their ONNX acoustic weights are CC-BY-4.0; include model and training-data attribution when redistributing.
- Whisper.cpp: https://github.com/ggml-org/whisper.cpp

## Privacy
The Telegram voice handler remains private-chat/admin-only. The speech service requires the shared secret. Never commit the secret to GitHub or expose it in public messages.
