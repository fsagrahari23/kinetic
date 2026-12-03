# Security Policy

Kinetic runs other people's code on volunteers' GPUs, so security reports are
taken seriously and handled before anything else.

## Reporting a vulnerability

**Please do not open a public issue for security problems.**

Use GitHub's private vulnerability reporting: open the repository's
**Security** tab and choose **Report a vulnerability**. Include:

- what an attacker can do, and who is affected (renters, providers, admins);
- steps or a proof of concept to reproduce it;
- the commit or release you tested.

You should get an acknowledgement within 3 days. Once a fix is ready we'll
agree on a disclosure date with you and credit you in the release notes unless
you'd rather stay anonymous.

## Supported versions

Only the latest release on the `main` branch receives security fixes.

## Threat model in brief

| Party | Trusted with |
|---|---|
| Hub operator (backend admin) | User accounts, job routing, session URLs |
| Provider (GPU owner) | Their own machine; can see and stop containers running on it |
| Renter | Their own session only |

Things that are **in scope**: a renter reaching another renter's session or the
provider's host, a provider or anyone else impersonating another machine,
reading other users' session tokens, bypassing quotas, or getting code execution
on the backend.

Known limitations (tracked as roadmap items, not vulnerabilities):

- **VRAM limits are best-effort.** They are applied through PyTorch/TensorFlow
  inside the container and can be bypassed by code that allocates GPU memory
  directly. Hard isolation (for example HAMi-core or NVIDIA MPS) is planned.
- **Providers can see renter workloads.** A provider owns the hardware and
  can inspect containers on it. Don't rent untrusted machines for sensitive data.
- **Containers are not a full sandbox.** They run without Linux capabilities and
  with `no-new-privileges`, but share the host kernel.

## Deployment checklist

- Set `KINETIC_ENV=production`. The backend then refuses to start without a
  strong `JWT_SECRET_KEY` and `ADMIN_PASSWORD`.
- Set `CORS_ORIGINS` to your frontend's exact origin(s).
- Serve the backend over HTTPS.
- Never share a Tailscale auth key through the hub. Providers who use Tailscale
  supply their own key.
