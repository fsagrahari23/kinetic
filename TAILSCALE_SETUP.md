# Tailscale (optional, provider-side)

Kinetic doesn't need Tailscale. Host agents reach the hub over ordinary outbound
HTTPS, authenticate with their own machine key, and renters connect to sessions
through Cloudflare tunnels.

Some providers still like to have their GPU machine on **their own** tailnet,
for example to SSH into it remotely. The install scripts support that.

## Never share a hub-wide auth key

Earlier versions of Kinetic embedded one reusable Tailscale auth key in the
public install script, so anyone who downloaded the script could join the
hub operator's private network. That flow has been removed. A Tailscale auth
key must stay with the person whose tailnet it belongs to.

## Joining your own tailnet during install

1. In *your* Tailscale admin console, create an auth key
   (https://login.tailscale.com/admin/settings/keys). A one-off, non-reusable key is safest.
2. Pass it to the installer alongside your Kinetic enrollment token:

   ```bash
   curl -sSL https://<kinetic-backend>/install-script \
     | TAILSCALE_AUTHKEY=tskey-auth-... KINETIC_ENROLL_TOKEN=ket_... bash
   ```

   ```powershell
   $env:TAILSCALE_AUTHKEY='tskey-auth-...'; $env:KINETIC_ENROLL_TOKEN='ket_...'
   irm https://<kinetic-backend>/install-script-windows | iex
   ```

If `TAILSCALE_AUTHKEY` is not set, the installer skips Tailscale entirely.
