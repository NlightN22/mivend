---
name: dev-host-exposure
description: Use before starting, publishing or exposing anything on the developer VPS (where code is written and Vite runs) (dev server, preview, API, database, nginx site, Docker port, firewall rule). That host is closed to the internet; access is by SSH tunnel. Not for integration, staging or production hosts.
---

# The developer VPS is closed

**Scope: only the developer VPS.** Integration, staging and dev contours on other hosts exchange data with other
systems and publish what that exchange needs, the same way production does. This rule never closes their ports.

Rule on that host: everything is denied unless it is needed for the host to work. Inbound: SSH (keys only) and
port 80 for certificate renewal. Nothing else is published permanently. Born from a real compromise: a public Vite
dev server gave remote code execution (CVE-2026-140097).

## How to reach a dev service
- Bind it to `127.0.0.1` (Vite `server.host`, preview, APIs, databases, `ports: "127.0.0.1:X:Y"` in compose).
- Use an SSH tunnel from your machine: `ssh -N -L 5173:127.0.0.1:5173 user@dev-host`.
- Never add a permanent `ufw allow`, a public nginx site or a `0.0.0.0` publish.

## Temporary opening (only when a tunnel really cannot work)
1. Needs the owner's word, a single source IPv4 address and a reason.
2. `dev-expose open <port> <ip> [minutes]` (default 30, max 60); it closes itself, also on reboot or `ufw reload`.
3. After testing: `dev-expose close <port> <ip>`, then `dev-expose status`.
4. Never open a dev server whose version has a known vulnerability; check before opening.

## Setting up a host
```
install -m 755 dev-expose /usr/local/sbin/dev-expose
install -m 644 docker-guard.service /etc/systemd/system/ && systemctl daemon-reload && systemctl enable --now docker-guard
ufw default deny incoming && ufw allow 22/tcp && ufw allow 80/tcp && ufw enable
sshd: PasswordAuthentication no, KbdInteractiveAuthentication no, PermitRootLogin prohibit-password
```
Docker publishes bypass ufw, hence `docker-guard`.

## Check
`ufw status`, `ss -ltnup` (nothing but sshd and nginx:80 reachable), `docker ps` (no `0.0.0.0`), `dev-expose status`.
