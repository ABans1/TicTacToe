# Deployment Guide

This document outlines one production deployment path. Equivalent steps can be applied on AWS, GCP, Azure, or DigitalOcean.

## 1) Deploy Nakama (DigitalOcean droplet example)

1. Provision Ubuntu VM (2 vCPU / 4 GB RAM minimum).
2. Install Docker and Docker Compose plugin.
3. Copy this project to the server.
4. Configure DNS:
   - `api.your-domain.com` -> Nakama endpoint
   - `game.your-domain.com` -> frontend endpoint
5. Add reverse proxy (Nginx or Caddy) for TLS termination.

### Example Nginx upstreams

- Route `https://api.your-domain.com` to `http://127.0.0.1:7350`
- Protect `7351` console behind VPN/IP allowlist

### Start services

```bash
docker compose pull
docker compose up -d
```

### Health checks

- Nakama API health: `GET /` on port `7350`
- Console health: `GET /` on `7351` (restricted)
- Prometheus metrics: `:9100/metrics`

## 2) Production hardening checklist

- Change default database password
- Rotate Nakama `--session.encryption_key` and `--runtime.http_key`
- Restrict console exposure (`7351`) to private network
- Enable centralized logs and metrics
- Configure daily PostgreSQL backups
- Add uptime and error alerting

## 3) Deploy frontend

Deploy the `frontend/` directory as a static site:

- Vercel / Netlify / Cloudflare Pages / S3 + CloudFront
- Set `host`, `port`, and `ssl` in `frontend/main.js` to your public Nakama endpoint
  - Example: `host: "api.your-domain.com"`, `port: "443"`, `ssl: true`

## 4) Release validation

1. Open frontend on two mobile devices.
2. Authenticate and run auto matchmaking.
3. Verify:
   - Both players join same authoritative match
   - Invalid/out-of-turn move is rejected
   - Board updates are near real-time
   - Disconnect of one player ends match gracefully

## 5) Optional CI/CD

- Backend:
  - Run runtime smoke tests (match create, move validation)
  - Build and push a pinned Nakama image
- Frontend:
  - Static deploy on merge to `main`
  - Basic browser smoke test for connect + match join flow
