import dgram from 'node:dgram';
import os from 'node:os';

export const DISCOVERY_PORT = 45888;
export const DISCOVERY_MAGIC = 'EFMD_DISCOVER_V1';

/**
 * UDP discovery for both address families.
 * IPv4 keeps using broadcast; IPv6 listens on :: (and joins link-local
 * all-nodes multicast ff02::1 when the OS/interface permits it).
 */
export function startDiscovery({ port, name, version, getAddresses, scheme = 'http', log = console.log }) {
  const sockets = [];
  let closed = false;

  const reply = (socket, msg, rinfo) => {
    let text = '';
    try {
      text = msg.toString('utf8').trim();
    } catch {
      return;
    }
    const isMagic = text === DISCOVERY_MAGIC || text.startsWith('EFMD_DISCOVER');
    if (!isMagic) return;
    const buffer = Buffer.from(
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
      socket.send(buffer, rinfo.port, rinfo.address);
    } catch (error) {
      log(`discovery reply failed: ${error.message}`);
    }
  };

  const closeSocket = (socket) => {
    try { socket.close(); } catch {}
  };

  // IPv4 (also keeps compatibility with broadcast-only Android clients).
  const v4 = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  sockets.push(v4);
  v4.on('message', (msg, rinfo) => reply(v4, msg, rinfo));
  v4.on('error', (error) => {
    log(`discovery IPv4 socket: ${error.message}`);
    if (!closed) closeSocket(v4);
  });
  v4.bind(DISCOVERY_PORT, '0.0.0.0', () => {
    try { v4.setBroadcast(true); } catch {}
    log(`discovery listening on udp://0.0.0.0:${DISCOVERY_PORT}`);
  });

  // IPv6: bind separately (ipv6Only) so it never conflicts with the IPv4 socket.
  let v6 = null;
  try {
    v6 = dgram.createSocket({ type: 'udp6', reuseAddr: true, ipv6Only: true });
    sockets.push(v6);
    v6.on('message', (msg, rinfo) => reply(v6, msg, rinfo));
    v6.on('error', (error) => {
      log(`discovery IPv6 socket: ${error.message}`);
      if (!closed && v6) closeSocket(v6);
    });
    v6.bind(DISCOVERY_PORT, '::', () => {
      log(`discovery listening on udp://[::]:${DISCOVERY_PORT}`);
      // Best-effort: welcome ff02::1 discovery datagrams on IPv6 LAN links.
      try {
        for (const list of Object.values(os.networkInterfaces())) {
          for (const a of list || []) {
            const isV6 = a.family === 'IPv6' || a.family === 6;
            if (!isV6 || a.internal) continue;
            try { v6.addMembership('ff02::1', a.address); } catch {}
          }
        }
      } catch {}
    });
  } catch (error) {
    log(`discovery IPv6 not available: ${error.message}`);
  }

  return {
    close() {
      closed = true;
      for (const socket of sockets) closeSocket(socket);
    },
  };
}
