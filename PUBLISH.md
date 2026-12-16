# Publish to GitHub

This folder is a clean, source-first repository. Large release binaries are present locally but ignored by git because GitHub rejects files over 100 MB.

## First push

```bash
cd github
git init -b main
git add .
git commit -m "Initial open-source release: EFMD v1.1.0"
git remote add origin git@github.com:<you>/<repo>.git
git push -u origin main
```

Before pushing, replace `<you>/<repo>` and check that no personal media or secrets are staged:

```bash
git status
git ls-files | grep -E 'security\.json|config\.json|library/|shared/' || true
```

## Release assets

GitHub file limit: **100 MB per file**.

| File | Status |
| --- | --- |
| `release/EFMD-Archive.apk` | tracked, ~0.5 MB |
| `release/EFMD-Setup.exe` | ignored, ~71 MB |
| `release/EFMD-Server.apk` | ignored, ~100.2 MB |

Create a release and attach the ignored files from your local folder:

```bash
gh release create v1.1.0 \
  release/EFMD-Archive.apk \
  release/EFMD-Setup.exe \
  release/EFMD-Server.apk \
  --title "EFMD v1.1.0" \
  --notes-file release/RELEASE_NOTES.md
```

Do **not** use `git add -f release/EFMD-Server.apk`; the push will be rejected. The Server APK is also rebuildable from source with `npm run server-apk`.

## Checklist

- [ ] `security.json` is absent or ignored.
- [ ] `config.json` is absent or contains no private absolute paths.
- [ ] `library/` contains only the generated sample, not personal media.
- [ ] `shared/` is absent.
- [ ] `node_modules/`, `tools/`, `data/`, `ref/`, `dist/`, `v3/dist/` are absent.
- [ ] `release/EFMD-Archive.apk` SHA-256 matches `release/SHA256SUMS.txt`.
- [ ] Third-party notices and font licenses are present.
- [ ] `README.md` screenshots resolve.
- [ ] Login is documented as **off by default**.
