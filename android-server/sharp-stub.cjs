const fs = require('fs');
const { imageSize } = require('image-size');
function sharp(input) {
  let buf;
  if (Buffer.isBuffer(input)) buf = input;
  else buf = fs.readFileSync(input);
  const api = {
    metadata: async () => {
      try {
        const d = imageSize(buf);
        return { width: d.width || null, height: d.height || null, orientation: 1 };
      } catch {
        return { width: null, height: null, orientation: 1 };
      }
    },
    rotate: () => api,
    resize: () => api,
    jpeg: () => api,
    webp: () => api,
    png: () => api,
    toBuffer: async () => buf,
  };
  return api;
}
module.exports = sharp;
module.exports.default = sharp;
