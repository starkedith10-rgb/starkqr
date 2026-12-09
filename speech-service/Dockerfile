FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
RUN apt-get update && apt-get install -y --no-install-recommends build-essential cmake git ffmpeg curl libgomp1 && rm -rf /var/lib/apt/lists/*
RUN git clone --depth 1 https://github.com/ggml-org/whisper.cpp /tmp/whisper.cpp \
 && cmake -S /tmp/whisper.cpp -B /tmp/whisper.cpp/build -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=ON -DWHISPER_BUILD_SERVER=OFF -DGGML_NATIVE=OFF -DGGML_AVX=OFF -DGGML_AVX2=OFF -DGGML_FMA=OFF -DGGML_F16C=OFF -DGGML_AVX512=OFF -DGGML_BMI2=OFF \
 && cmake --build /tmp/whisper.cpp/build --config Release -j2 \
 && cmake --install /tmp/whisper.cpp/build \
 && cp /tmp/whisper.cpp/build/bin/whisper-cli /usr/local/bin/whisper-cli \
 && ldconfig \
 && ldd /usr/local/bin/whisper-cli \
 && /usr/local/bin/whisper-cli --help >/dev/null \
 && rm -rf /tmp/whisper.cpp
RUN mkdir -p /opt/whisper /opt/jarvis-models/en /opt/jarvis-models/kn \
 && curl -L --fail --retry 3 https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.bin -o /opt/whisper/ggml-tiny.bin
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
RUN python -c "from huggingface_hub import snapshot_download; snapshot_download('sulabhkatiyar/indic-tiny-tts-english',local_dir='/opt/jarvis-models/en',ignore_patterns=['*.safetensors']); snapshot_download('sulabhkatiyar/indic-tiny-tts-kannada',local_dir='/opt/jarvis-models/kn',ignore_patterns=['*.safetensors'])"
COPY app.py .
ENV JARVIS_TTS_MODEL_DIR=/opt/jarvis-models
CMD ["sh","-c","uvicorn app:app --host 0.0.0.0 --port $PORT"]