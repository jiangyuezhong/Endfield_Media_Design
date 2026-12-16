# Contributing

Thanks for trying EFMD.

1. Fork the repository and create a branch.
2. Keep the server dependency on Node 18+.
3. Run `npm install` and `npm start`; open <http://127.0.0.1:8787>.
4. For UI changes, test at 390, 768 and 1440 px.
5. Do not commit `node_modules/`, `security.json`, personal `library/` media, `shared/`, `data/`, `tools/`, or build outputs.
6. For Android changes, build with `npm run apk` (client) or `npm run server-apk` (embedded server; requires NDK + nodejs-mobile).
7. Keep third-party license files in place.

Please describe the change, the platforms tested, and any security implications in the pull request.
