# Third-party notices

The project code is MIT-licensed. The following components retain their own licenses.

| Component | License | Notes |
| --- | --- | --- |
| **Node.js** | MIT | Runtime for the server; nodejs-mobile 18.20.4 for the Android Server. |
| **nodejs-mobile** | MIT | Embeddable Node runtime used by `EFMD-Server.apk`. |
| **Express** | MIT | HTTP routing. |
| **busboy** | MIT | Multipart upload parsing. |
| **sharp** | Apache-2.0 | Optional image transcoding/thumbnails; the Android Server uses a fallback instead. |
| **music-metadata** | MIT | Audio tags and duration. |
| **exifr** | MIT | EXIF read. |
| **image-size** | MIT | Image dimensions without native code. |
| **lamejs** | LGPL | MP3 encoding in the browser. `public/assets/lame.min.js` is an unmodified copy; see `public/assets/lame-LICENSE.txt`. |
| **RhineLabUI** | MIT | UI direction and v3 terminal base; see `v3/LICENSE`. |
| **Saira** | SIL Open Font License 1.1 | `public/assets/Saira-OFL.txt`. |
| **MiSans** | Xiaomi font license | `public/fonts/MiSans-license.pdf`, `NOTICE.txt`. |
| **Playwright / Playwright Core** | Apache-2.0 | Development testing only; not shipped in the web app. |

Demo images and audio in `library/` were generated for this project; they do not contain game assets.

No game artwork, audio, or proprietary Rhine Lab assets are included.
