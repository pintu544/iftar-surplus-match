"""Deploy ShipYear to Netlify via the REST API (file-digest method).

Builds the site, bundles the review function with esbuild, creates the
site if needed (team vikash99921), creates a digest deploy, uploads the
required files + the zipped function, and polls until ready.

Usage:
  python3 ~/workspace/custom-connectors/custom.netlify/bin/deploy.py

Prints JSON with site_id, site_url, deploy_id, deploy state.
Never prints the Netlify token or any GitHub token.
"""
import hashlib
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request  # noqa: E402

HOST = "api.netlify.com"
CONNECTOR = "custom.netlify"
PROJECT = "/home/hatch/workspace/buildgood/app"
SITE_NAMES = ["iftar-surplus-match", "iftar-surplus-match-2026"]
ACCOUNT_SLUG = "vikash99921"
WORK = "/home/hatch/workspace/buildgood/.deploy-work"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise RuntimeError("redirect refused, verify the endpoint")


def api(path, method="GET", body=None, content_type="application/json", timeout=60):
    url = f"https://{HOST}{path}"
    data = None
    if body is not None:
        data = json.dumps(body).encode() if content_type == "application/json" else body
    req = urllib.request.Request(url, data=data, method=method)
    if data is not None:
        req.add_header("Content-Type", content_type)
    add_surrogate_to_request(req, CONNECTOR, allowed_hosts=[HOST])
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=timeout) as resp:
            raw = resp.read()
            try:
                return resp.status, json.loads(raw.decode())
            except ValueError:
                return resp.status, raw
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{method} {path} -> HTTP {e.code}: {e.read().decode()[:600]}")


def sha1_of(path):
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def run(cmd, cwd=PROJECT):
    print(f"+ {' '.join(cmd)}", file=sys.stderr)
    r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stdout[-2000:], file=sys.stderr)
        print(r.stderr[-2000:], file=sys.stderr)
        raise RuntimeError(f"command failed ({r.returncode}): {' '.join(cmd)}")
    return r.stdout


def main():
    os.makedirs(WORK, exist_ok=True)

    # 1. Build the site.
    run(["npm", "run", "build"])

    # 2. Bundle the review function (ESM) and zip it. The createRequire
    # banner lets bundled CJS deps (@google/genai -> google-auth-library)
    # use dynamic require inside the ESM bundle.
    bundle = os.path.join(WORK, "api.mjs")
    run([
        "node_modules/.bin/esbuild", "netlify/functions/api.mjs",
        "--bundle", "--platform=node", "--format=esm",
        "--banner:js=import { createRequire } from 'node:module'; "
        "const require = createRequire(import.meta.url);",
        f"--outfile={bundle}", "--log-level=warning",
    ])
    fn_zip = os.path.join(WORK, "api.zip")
    with zipfile.ZipFile(fn_zip, "w", zipfile.ZIP_DEFLATED) as z:
        z.write(bundle, "api.mjs")
    fn_sha256 = hashlib.sha256(open(fn_zip, "rb").read()).hexdigest()

    # 3. File digest: dist/ + netlify.toml at the root.
    files = {}       # "/path" -> sha1
    by_sha1 = {}     # sha1 -> ("/path", local path)
    dist = os.path.join(PROJECT, "dist")
    for root, _dirs, names in os.walk(dist):
        for name in names:
            local = os.path.join(root, name)
            rel = os.path.relpath(local, dist).replace(os.sep, "/")
            key = "/" + rel
            digest = sha1_of(local)
            files[key] = digest
            by_sha1.setdefault(digest, (key, local))
    toml = os.path.join(PROJECT, "netlify.toml")
    digest = sha1_of(toml)
    files["/netlify.toml"] = digest
    by_sha1.setdefault(digest, ("/netlify.toml", toml))
    print(f"files: {len(files)}, function sha256: {fn_sha256[:12]}...", file=sys.stderr)

    # 4. Find or create the site on team vikash99921.
    _status, sites = api("/api/v1/sites")
    site = next((s for s in sites if s.get("name") in SITE_NAMES), None)
    if site:
        site_id = site["id"]
        print(f"reusing site {site['name']} ({site_id})", file=sys.stderr)
    else:
        site = None
        last_err = None
        for name in SITE_NAMES:
            try:
                _s, site = api("/api/v1/sites", method="POST",
                               body={"name": name, "account_slug": ACCOUNT_SLUG})
                break
            except RuntimeError as e:
                last_err = e
                print(f"site name {name!r} failed: {e}", file=sys.stderr)
        if site is None:
            raise RuntimeError(f"could not create site: {last_err}")
        site_id = site["id"]
        print(f"created site {site['name']} ({site_id})", file=sys.stderr)

    # 5. Create the digest deploy.
    _s, deploy = api(f"/api/v1/sites/{site_id}/deploys", method="POST",
                     body={"files": files, "functions": {"api": fn_sha256}})
    deploy_id = deploy["id"]
    print(f"deploy {deploy_id} state={deploy.get('state')}", file=sys.stderr)

    # 6. Upload required files (one PUT per required SHA1).
    for digest in deploy.get("required") or []:
        key, local = by_sha1[digest]
        path = key.lstrip("/")
        with open(local, "rb") as f:
            data = f.read()
        api(f"/api/v1/deploys/{deploy_id}/files/{urllib.parse.quote(path, safe='/')}",
            method="PUT", body=data, content_type="application/octet-stream", timeout=120)
        print(f"uploaded {key}", file=sys.stderr)

    # 7. Upload the function zip if required.
    if fn_sha256 in (deploy.get("required_functions") or []):
        with open(fn_zip, "rb") as f:
            data = f.read()
        api(f"/api/v1/deploys/{deploy_id}/functions/api?runtime=js",
            method="PUT", body=data, content_type="application/octet-stream", timeout=120)
        print("uploaded function api", file=sys.stderr)

    # 8. Poll until ready (or error), up to ~6 minutes.
    state = deploy.get("state")
    deadline = time.time() + 360
    while state not in ("ready", "error"):
        if time.time() > deadline:
            raise RuntimeError(f"deploy {deploy_id} stuck in state {state!r}")
        time.sleep(10)
        _s, deploy = api(f"/api/v1/deploys/{deploy_id}")
        state = deploy.get("state")
        print(f"deploy state={state}", file=sys.stderr)
    if state == "error":
        raise RuntimeError(f"deploy failed: {deploy.get('error_message') or deploy}")

    print(json.dumps({
        "site_id": site_id,
        "site_name": site.get("name"),
        "site_url": site.get("ssl_url") or site.get("url"),
        "deploy_id": deploy_id,
        "deploy_url": deploy.get("deploy_url"),
        "state": state,
    }, indent=2))


if __name__ == "__main__":
    main()
