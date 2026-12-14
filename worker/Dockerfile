# SavieClip video worker. Runs on x86 and ARM (e.g. Oracle Cloud's free Ampere machines).
FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv ffmpeg ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
RUN python3 -m venv /venv
ENV PATH=/venv/bin:$PATH
COPY pyproject.toml ./
COPY savieclip_worker ./savieclip_worker
# The optional "ca" secret is only for building behind a proxy that re-signs HTTPS.
RUN --mount=type=secret,id=ca,required=false \
    if [ -f /run/secrets/ca ]; then export PIP_CERT=/run/secrets/ca; fi; \
    pip install . && rm -rf /root/.cache

# Idle mode: sleep between jobs so the database can pause, and wake on POST to this port.
ENV WORKER_WAKE_PORT=8080
EXPOSE 8080
USER ubuntu
HEALTHCHECK --interval=60s --timeout=5s CMD python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/')"
CMD ["savieclip-worker"]
