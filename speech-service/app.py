import os, secrets, subprocess, tempfile, sys, shutil, time
from pathlib import Path
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel

MODEL_DIR=Path(os.getenv("JARVIS_TTS_MODEL_DIR","/opt/jarvis-models"))
WHISPER_BIN=os.getenv("WHISPER_BIN","/usr/local/bin/whisper-cli")
WHISPER_MODEL=os.getenv("WHISPER_MODEL","/opt/whisper/ggml-tiny.bin")
SECRET=os.getenv("JARVIS_SPEECH_SECRET","")
app=FastAPI(title="R&R Team JARVIS Speech",docs_url=None,redoc_url=None)

def auth(value):
    if not SECRET or not value or not secrets.compare_digest(value,SECRET):
        raise HTTPException(status_code=401,detail="Unauthorized")

class Speak(BaseModel):
    text:str
    language:str="en"

@app.get("/healthz")
def health():
    return {"success":True,"service":"JARVIS free speech",
            "whisper_model":Path(WHISPER_MODEL).exists(),
            "whisper_binary":Path(WHISPER_BIN).exists(),
            "whisper_executable":os.access(WHISPER_BIN,os.X_OK),
            "ffmpeg_available":shutil.which("ffmpeg") is not None,
            "english_tts_model":(MODEL_DIR/"en").exists(),
            "kannada_tts_model":(MODEL_DIR/"kn").exists(),
            "secret_configured":bool(SECRET)}

@app.post("/transcribe")
async def transcribe(file:UploadFile=File(...),x_jarvis_speech_secret:str|None=Header(default=None)):
    auth(x_jarvis_speech_secret)
    audio=await file.read()
    if not audio or len(audio)>20*1024*1024:
        raise HTTPException(status_code=413,detail="Audio empty or larger than 20 MB.")
    with tempfile.TemporaryDirectory(prefix="jarvis-asr-") as td:
        d=Path(td); src=d/"input.ogg"; wav=d/"input.wav"; prefix=d/"transcript"; src.write_bytes(audio)
        try:
            cv=subprocess.run(["ffmpeg","-nostdin","-y","-i",str(src),"-ar","16000","-ac","1","-c:a","pcm_s16le",str(wav)],capture_output=True,text=True,timeout=30)
        except Exception as e:
            print("JARVIS_FFMPEG_EXCEPTION",repr(e),flush=True)
            raise HTTPException(status_code=500,detail="Audio decoder error: "+str(e)[:500])
        if cv.returncode:
            diagnostic=(cv.stderr or cv.stdout or "No ffmpeg diagnostic output")[-700:]
            print("JARVIS_FFMPEG_FAILED",diagnostic,flush=True)
            raise HTTPException(status_code=422,detail="Telegram audio could not be decoded: "+diagnostic)
        cmd=[WHISPER_BIN,"-m",WHISPER_MODEL,"-f",str(wav),"-otxt","-of",str(prefix),"-nt","-np","-l","auto","-t","2","-bs","1","-bo","1"]
        started=time.monotonic()
        try:
            result=subprocess.run(cmd,capture_output=True,text=True,timeout=240)
        except subprocess.TimeoutExpired:
            elapsed=round(time.monotonic()-started,1)
            print("JARVIS_WHISPER_TIMEOUT seconds=",elapsed,flush=True)
            raise HTTPException(status_code=504,detail=f"Speech recognition timed out after {elapsed} seconds.")
        except Exception as e:
            print("JARVIS_WHISPER_EXCEPTION",repr(e),flush=True)
            raise HTTPException(status_code=500,detail="Whisper could not start: "+str(e)[:500])
        print("JARVIS_WHISPER_FINISHED seconds=",round(time.monotonic()-started,1),"exit_code=",result.returncode,flush=True)
        txt=prefix.with_suffix(".txt")
        transcript=txt.read_text(encoding="utf-8").strip() if txt.exists() else ""
        if result.returncode:
            diagnostic=(result.stderr or result.stdout or "No Whisper diagnostic output")[-700:]
            print("JARVIS_WHISPER_FAILED exit_code=",result.returncode,"diagnostic=",diagnostic,flush=True)
            raise HTTPException(status_code=500,detail="Whisper failed (exit "+str(result.returncode)+"): "+diagnostic)
        if not transcript:
            diagnostic=(result.stderr or result.stdout or "Whisper returned no transcript.")[-500:]
            print("JARVIS_WHISPER_EMPTY",diagnostic,flush=True)
            raise HTTPException(status_code=422,detail="No speech detected. "+diagnostic)
        return {"success":True,"text":transcript[:3000]}

@app.post("/synthesize")
def synthesize(payload:Speak,x_jarvis_speech_secret:str|None=Header(default=None)):
    auth(x_jarvis_speech_secret)
    text=payload.text.strip(); lang="kn" if payload.language.lower().startswith("kn") else "en"
    if not text: raise HTTPException(status_code=400,detail="Text is required.")
    if len(text)>1000: raise HTTPException(status_code=413,detail="Reply is too long.")
    model=MODEL_DIR/lang
    if not model.exists(): raise HTTPException(status_code=503,detail=f"{lang} voice model is not installed.")
    with tempfile.TemporaryDirectory(prefix="jarvis-tts-") as td:
        d=Path(td); wav=d/"reply.wav"; ogg=d/"reply.ogg"
        try:
            sys.path.insert(0,str(model))
            from indic_tiny_tts import TinyTTSOnnx
            engine=TinyTTSOnnx.from_pretrained(str(model))
            audio=engine.synthesize(text,voice="male")
            engine.save_wav(audio,str(wav))
            del engine
        except Exception as e:
            import traceback
            print("JARVIS_TTS_FAILED", repr(e), flush=True)
            traceback.print_exc()
            raise HTTPException(status_code=500,detail=f"TTS failed: {type(e).__name__}: {str(e)[:300]}")
        cv=subprocess.run(["ffmpeg","-nostdin","-y","-i",str(wav),"-c:a","libopus","-b:a","48k","-vbr","on","-application","voip",str(ogg)],capture_output=True,text=True,timeout=30)
        if cv.returncode or not ogg.exists(): raise HTTPException(status_code=500,detail="Could not encode Telegram voice reply.")
        return Response(content=ogg.read_bytes(),media_type="audio/ogg",headers={"Content-Disposition": 'attachment; filename="jarvis-reply.ogg"'})