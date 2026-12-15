FROM debian:trixie-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ocrmypdf tesseract-ocr tesseract-ocr-eng python3-pil python3-argon2 fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*
COPY tools.py /tools.py
ENTRYPOINT ["python3", "/tools.py"]
