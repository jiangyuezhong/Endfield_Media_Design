# Release artifacts

Local latest builds, ready to attach to a GitHub Release.

| File | Size | Git |
| --- | --- | --- |
| `EFMD-Archive.apk` | ~0.5 MB | can be committed |
| `EFMD-Setup.exe` | ~213 MB | **ignored by git** |
| `EFMD-Server.apk` | ~101.7 MB | **ignored by git** (over GitHub's 100 MB file limit) |

GitHub blocks files larger than 100 MB. Do **not** force-add the Server APK or Setup EXE. Create a release and attach them:

```bash
gh release create v1.4.0 \
  release/EFMD-Archive.apk \
  release/EFMD-Setup.exe \
  release/EFMD-Server.apk \
  --title "EFMD v1.4.0" --notes-file release/RELEASE_NOTES.md
```

The files in this folder remain local; the repository is source-first. The full Server APK can always be rebuilt with `npm run server-apk` (requires NDK + nodejs-mobile) or downloaded from the Release.

SHA-256: see `SHA256SUMS.txt`.
