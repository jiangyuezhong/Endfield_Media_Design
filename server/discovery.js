import dgram from 'node:dgram';

export const DISCOVERY_PORT = 45888;
export const DISCOVERY_MAGIC = 'EFMD_DISCOVER_V1';

export function startDiscovery({ port, name, version, getAddresses, scheme = 'http', log = console.log }) {
  const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  let closed = false;

  socket.on('message', (msg, rinfo) => {
    let text = '';
    try {
      text = msg.toString('utf8').trim();
    } catch {
      return;
    }
    const isMagic = text === DISCOVERY_MAGIC || text.startsWith('EFMD_DISCOVER');
    if (!isMagic) return;
    const reply = Buffer.from(
      JSON.stringify({
        service: 'efmd',
        protocol: 1,
        name,
        version,
        port,
        scheme,
        addresses: getAddresses(),
        path: '/',
      }),
      'utf8',
    );
    try {
      socket.send(reply, rinfo.port, rinfo.address);
    } catch (e) {
      log(`discovery reply failed: ${e.message}`);
    }
  });

  socket.on('error', (e) => {
    log(`discovery socket: ${e.message}`);
    if (!closed) {
      try {
        socket.close();
      } catch {}
    }
  });

  socket.bind(DISCOVERY_PORT, '0.0.0.0', () => {
    try {
      socket.setBroadcast(true);
    } catch {}
    log(`discovery listening on udp://0.0.0.0:${DISCOVERY_PORT}`);
  });

  return {
    close() {
      closed = true;
      try {
        socket.close();
      } catch {}
    },
  };
}
