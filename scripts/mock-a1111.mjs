import http from 'node:http';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAFElEQVR4nGP8z8Dwn4GBgYGJAQ0AAB0AAx0gF2YAAAAASUVORK5CYII=';
const server = http.createServer((req, res) => {
  const send = (data) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(data));
  };
  if (req.url.startsWith('/sdapi/v1/sd-models')) return send([{ title: 'mock-model.safetensors', model_name: 'mock-model', hash: 'deadbeef' }]);
  if (req.url.startsWith('/sdapi/v1/samplers')) return send([{ name: 'Euler a' }, { name: 'DPM++ 2M' }]);
  if (req.url.startsWith('/sdapi/v1/progress')) return send({ progress: 0.42, eta_relative: 3.1, state: { job_count: 1 } });
  if (req.url.startsWith('/sdapi/v1/txt2img') || req.url.startsWith('/sdapi/v1/img2img')) {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      send({ images: [PNG], info: JSON.stringify({ seed: 12345, sd_model_name: 'mock-model', sampler_name: 'Euler a' }) });
    });
    return;
  }
  if (req.url.startsWith('/sdapi/v1/extra-single-image')) return send({ image: PNG });
  res.statusCode = 404;
  send({ detail: 'not found' });
});
server.listen(7861, '127.0.0.1', () => console.log('mock a1111 on 7861'));
