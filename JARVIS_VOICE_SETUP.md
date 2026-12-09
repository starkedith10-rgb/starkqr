# R&R Team JARVIS — Telegram Voice Setup

This change adds private Telegram voice-note input and spoken replies using ElevenLabs.

## Render environment variables

Add these in the Render service environment:

| Variable | Value |
|---|---|
| `ELEVENLABS_API_KEY` | Your ElevenLabs API key (secret) |
| `JARVIS_ENGLISH_VOICE_ID` | `Fahco4VZzobUeiPqni1S` (Archer) |
| `JARVIS_KANNADA_VOICE_ID` | `jtyEMdWULw6XHzgQFVCt` (Srivatsa) |
| `JARVIS_TTS_MODEL` | `eleven_v4` |
| `JARVIS_STT_MODEL` | `scribe_v2` |

Do not commit the API key to GitHub or send it in Telegram/chat. Keep the existing `BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, and `TELEGRAM_ADMIN_IDS` settings.

After adding the key, restart/redeploy the Render service so the environment is loaded.

## Telegram behavior

- Text message: existing JARVIS text conversation remains unchanged.
- Voice note: Telegram OGG voice file is downloaded in memory, transcribed by ElevenLabs Scribe, and passed to the existing JARVIS answer path.
- Voice-note reply: JARVIS sends the recognized transcript, the normal text answer, then a Telegram voice reply.
- Kannada-detected replies use Srivatsa; English replies use Archer.
- The webhook remains restricted to private chats and IDs in `TELEGRAM_ADMIN_IDS`.
- Voice notes longer than 120 seconds or larger than 20 MB are rejected.
- If speech generation fails, the text answer is still delivered.

The server does not write the downloaded audio or transcript to its own database or logs. Audio is transmitted to ElevenLabs for transcription and generated reply audio is transmitted back through Telegram; review those providers' privacy and retention terms before enabling the feature.

## First test

1. In a private Telegram chat with the bot, send a short English voice note: "JARVIS, check W2R pending quantity."
2. Confirm the bot returns the transcript, text answer, and Archer voice note.
3. Send a Kannada voice note: "ಇವತ್ತು ಯಾರು ಸ್ಕ್ಯಾನಿಂಗ್ ಮಾಡುತ್ತಿದ್ದಾರೆ?"
4. Confirm the transcript, text answer, and Srivatsa voice note.
5. Try a mixed Kannada-English sentence and verify the reply language.

## Billing notes

- ElevenLabs speech-to-text is billed by audio duration.
- Text-to-speech is billed by generated characters under the account's plan.
- Keep voice notes short during initial testing. The server caps voice reply text at 1,200 characters.
- The one-time sample estimates are separate from ongoing Telegram conversation usage.
