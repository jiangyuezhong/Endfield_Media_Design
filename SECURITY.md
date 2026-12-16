# Security

EFMD is a self-hosted LAN application. Please read this before exposing it to the internet.

## Default state

- Login is **disabled by default**.
- Rate limiting is enabled by default (300 requests/minute/IP; 10 login attempts/5 minutes/IP).
- The public server listens on `0.0.0.0`; the configuration service listens on `127.0.0.1:8788` only.
- Uploads are limited to 2 GB per request, 30–40 files per request.

## Before exposing to the internet

1. Open `http://127.0.0.1:8788` on the host and create an `admin`.
2. Enable login.
3. Use HTTPS. Either configure `EFMD_TLS_CERT`/`EFMD_TLS_KEY`, or put EFMD behind Caddy/Nginx/Cloudflare Tunnel.
4. Add proxy-level authentication/access control if possible.
5. Do not publish `security.json`, `config.json`, personal `library/`, or `shared/` contents.
6. Keep Node.js and dependencies updated.

## Password / session handling

- Passwords are hashed with `scrypt` and a per-user random salt.
- Session tokens are random 32-byte values stored in process memory.
- Cookie: `efmd_session`, `HttpOnly`, `SameSite=Lax`, and `Secure` when HTTPS is detected.
- Restarting the server invalidates all sessions.
- The last admin cannot be deleted or demoted while login is enabled.

## Known limitations

- No CSRF token on the public API; SameSite=Lax and JSON content types are the current mitigation.
- No per-user upload quotas, audit log, or 2FA.
- Rate limiting is in-memory and resets on restart. Behind a reverse proxy, all clients may share the proxy IP.
- The localhost config service is unauthenticated by design. Do not forward its port or bind it to a non-loopback interface.
- Self-signed/expired certificates can be accepted manually in the APK after a warning; this weakens MITM protection.

## Reporting

Open a private security advisory on the GitHub repository, or contact the maintainer listed there. Do not include personal media or credentials in a public issue.
