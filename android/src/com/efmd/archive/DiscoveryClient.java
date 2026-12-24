package com.efmd.archive;

import android.content.Context;
import android.net.wifi.WifiManager;

import org.json.JSONObject;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Enumeration;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Actively asks the LAN for EFMD servers. There is no fixed server address:
 * the app broadcasts to the local subnet and listens for the unicast reply.
 */
public final class DiscoveryClient {
    public static final int PORT = 45888;
    public static final String MAGIC = "EFMD_DISCOVER_V1";

    private DiscoveryClient() {}

    public static final class Server {
        public final String host;
        public final int port;
        public final String scheme;
        public final String name;
        public final String version;

        Server(String host, int port, String name, String version, String scheme) {
            this.host = host;
            this.port = port;
            this.scheme = scheme == null || scheme.isEmpty() ? "http" : scheme;
            this.name = name;
            this.version = version;
        }

        public String getUrl() {
            return scheme + "://" + urlHost(host) + ":" + port;
        }
    }

    static String urlHost(String host) {
        String h = host == null ? "" : host;
        if (h.startsWith("[")) return h;
        if (h.contains(":")) return "[" + h.replace("%", "%25") + "]";
        return h;
    }

    private static boolean usableIpv6Candidate(String value) {
        if (value == null) return false;
        String h = value.trim().toLowerCase();
        if (!h.contains(":") || h.startsWith("::") || h.startsWith("fe80:") || h.startsWith("fe9")
                || h.startsWith("fea") || h.startsWith("feb") || h.startsWith("2001:0:")) return false;
        if (isEui64Ipv6(h)) return false;
        return true;
    }

    private static boolean isEui64Ipv6(String value) {
        try {
            String h = value.replaceAll("%.*$", "");
            byte[] bytes = InetAddress.getByName(h).getAddress();
            // Interface ID bytes 3 and 4 are ff:fe for MAC-derived EUI-64.
            return bytes.length == 16 && (bytes[11] & 0xff) == 0xff && (bytes[12] & 0xff) == 0xfe;
        } catch (Exception ignored) {
            return false;
        }
    }

    /**
     * Blocking call. Run it on a worker thread. It waits at most about 3.4s.
     */
    public static List<Server> discover(Context context) {
        WifiManager.MulticastLock lock = null;
        DatagramSocket socket = null;
        Map<String, Server> found = new LinkedHashMap<>();
        try {
            WifiManager wm = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                try {
                    lock = wm.createMulticastLock("efmd-discovery");
                    lock.setReferenceCounted(false);
                    lock.acquire();
                } catch (Exception ignored) {
                    lock = null;
                }
            }

            socket = new DatagramSocket();
            socket.setBroadcast(true);
            socket.setSoTimeout(260);

            Set<String> targets = new LinkedHashSet<>();
            targets.add("255.255.255.255");
            try {
                Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
                while (interfaces != null && interfaces.hasMoreElements()) {
                    NetworkInterface nif = interfaces.nextElement();
                    if (!nif.isUp() || nif.isLoopback()) continue;
                    for (InterfaceAddress address : nif.getInterfaceAddresses()) {
                        InetAddress broadcast = address.getBroadcast();
                        if (broadcast != null) targets.add(broadcast.getHostAddress());
                    }
                }
            } catch (Exception ignored) {}
            // Useful on an emulator or a device that is its own test server.
            targets.add("127.0.0.1");

            byte[] payload = MAGIC.getBytes(StandardCharsets.UTF_8);
            long deadline = System.currentTimeMillis() + 3400;
            int round = 0;
            while (System.currentTimeMillis() < deadline) {
                if (round < 4) {
                    for (String target : targets) {
                        try {
                            socket.send(new DatagramPacket(payload, payload.length, InetAddress.getByName(target), PORT));
                        } catch (Exception ignored) {}
                    }
                    round++;
                }
                try {
                    byte[] buf = new byte[4096];
                    DatagramPacket packet = new DatagramPacket(buf, buf.length);
                    socket.receive(packet);
                    String text = new String(packet.getData(), packet.getOffset(), packet.getLength(), StandardCharsets.UTF_8);
                    JSONObject json = new JSONObject(text);
                    if (!"efmd".equals(json.optString("service"))) continue;
                    int port = json.optInt("port", 0);
                    if (port <= 0 || port > 65535) continue;
                    String host = packet.getAddress().getHostAddress();
                    String scheme = json.optString("scheme", "http");
                    String key = scheme + "://" + host + ":" + port;
                    String name = json.optString("name", "EFMD ARCHIVE");
                    String version = json.optString("version", "");
                    found.put(key, new Server(host, port, name, version, scheme));
                    // The IPv4 broadcast reply also carries the server's IPv6
                    // addresses. Expose usable global/ULA IPv6 candidates so
                    // the client can connect over IPv6 when the LAN supports it.
                    org.json.JSONArray addresses = json.optJSONArray("addresses");
                    if (addresses != null) {
                        for (int i = 0; i < addresses.length(); i++) {
                            String candidate = addresses.optString(i, "");
                            if (!usableIpv6Candidate(candidate)) continue;
                            String v6key = scheme + "://" + urlHost(candidate) + ":" + port;
                            if (!found.containsKey(v6key)) found.put(v6key, new Server(candidate, port, name, version, scheme));
                        }
                    }
                } catch (SocketTimeoutException ignored) {
                    // keep asking until the deadline
                } catch (Exception ignored) {
                    // one bad packet does not stop the scan
                }
            }
        } catch (Exception ignored) {
            // no network / broadcast denied: the empty list is reported by the UI
        } finally {
            if (socket != null) {
                try { socket.close(); } catch (Exception ignored) {}
            }
            if (lock != null) {
                try { lock.release(); } catch (Exception ignored) {}
            }
        }

        List<Server> out = new ArrayList<>(found.values());
        Collections.sort(out, new Comparator<Server>() {
            @Override
            public int compare(Server a, Server b) {
                int n = a.name.compareToIgnoreCase(b.name);
                return n != 0 ? n : a.getUrl().compareToIgnoreCase(b.getUrl());
            }
        });
        return out;
    }
}
