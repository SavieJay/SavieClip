---
title: SavieClip worker
emoji: 🎬
colorFrom: red
colorTo: yellow
sdk: docker
app_port: 8080
pinned: false
---

Background worker for SavieClip: it finds clips in long videos and renders them with FFmpeg.
It sleeps between jobs and wakes when the web app sends a signed request. It has no pages of its own.
