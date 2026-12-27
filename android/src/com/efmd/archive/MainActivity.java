package com.efmd.archive;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.Manifest;
import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.SslErrorHandler;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public class MainActivity extends Activity {
    private static final String DISCOVERY_URL = "file:///android_asset/discovery.html";
    private static final String VERSION = "1.2.0";
    private static final int REQ_FILE = 47;
    private static final int REQ_NOTICE = 48;
    private static java.lang.ref.WeakReference<WebView> sWeb = new java.lang.ref.WeakReference<>(null);
    private static String sMediaShim = null;

    /** Evaluate a small script in the page (used by the media session service). */
    public static void evalInWeb(final String script) {
        final WebView target = sWeb.get();
        if (target == null) return;
        target.post(() -> {
            try {
                target.evaluateJavascript(script, null);
            } catch (Throwable ignored) {}
        });
    }

    private WebView webView;
    private SharedPreferences prefs;
    private volatile boolean scanning = false;
    private boolean showingDiscovery = true;
    private String pendingError = null;
    private ValueCallback<Uri[]> filePathCallback;
    private boolean sslDialogShowing = false;

    private String monetPaletteJson() {
        if (Build.VERSION.SDK_INT < 31) return "{\"supported\":false,\"reason\":\"api\"}";
        try {
            int accent = getResources().getColor(android.R.color.system_accent1_500, getTheme());
            int accent2 = getResources().getColor(android.R.color.system_accent2_500, getTheme());
            int neutral = getResources().getColor(android.R.color.system_neutral1_500, getTheme());
            return String.format("{\"supported\":true,\"source\":\"monet\",\"accent\":\"#%06X\",\"accent2\":\"#%06X\",\"neutral\":\"#%06X\"}", accent & 0xFFFFFF, accent2 & 0xFFFFFF, neutral & 0xFFFFFF);
        } catch (Exception e) {
            return "{\"supported\":false,\"reason\":\"resources\"}";
        }
    }
    private final Map<String, String> knownNames = new LinkedHashMap<>();

    private void applySystemBars(boolean dark) {
        int color = dark ? Color.rgb(0x19, 0x19, 0x19) : Color.rgb(0xF3, 0xF1, 0xEA);
        Window window = getWindow();
        window.setStatusBarColor(color);
        window.setNavigationBarColor(color);
        int flags = dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (!dark && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        window.getDecorView().setSystemUiVisibility(flags);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences("efmd", MODE_PRIVATE);

        applySystemBars(false);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(0xF3, 0xF1, 0xEA));
        webView = new WebView(this);
        sWeb = new java.lang.ref.WeakReference<>(webView);
        webView.setBackgroundColor(Color.rgb(0xF3, 0xF1, 0xEA));
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setLoadWithOverviewMode(false);
        settings.setUseWideViewPort(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);

        webView.addJavascriptInterface(new Bridge(), "EFMD");
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), REQ_FILE);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "无法打开文件选择器", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }
        });
        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
            try {
                String fileName = URLUtil.guessFileName(url, contentDisposition, mimeType);
                DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
                request.setMimeType(mimeType);
                request.setTitle(fileName);
                request.setDescription("EFMD 下载");
                request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
                DownloadManager manager = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                manager.enqueue(request);
                Toast.makeText(this, "已加入下载：" + fileName, Toast.LENGTH_SHORT).show();
            } catch (Exception e) {
                Toast.makeText(this, "下载失败：" + e.getMessage(), Toast.LENGTH_LONG).show();
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUri(request.getUrl());
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUri(Uri.parse(url));
            }

            private boolean handleUri(Uri uri) {
                String scheme = uri.getScheme();
                if (uri.toString().startsWith("file:///android_asset/")) return false;
                if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
                    if (uri.getPath() != null && uri.getPath().endsWith(".apk")) {
                        try {
                            startActivity(new Intent(Intent.ACTION_VIEW, uri));
                        } catch (Exception ignored) {}
                        return true;
                    }
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {}
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (url != null && (url.startsWith("http://") || url.startsWith("https://"))) {
                    injectMediaShim(view);
                }
                if (url != null && url.startsWith("file:///android_asset/") && pendingError != null) {
                    String message = pendingError;
                    pendingError = null;
                    eval("window.EFMD_showError && window.EFMD_showError(" + JSONObject.quote(message) + ");");
                }
            }

            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                if (sslDialogShowing) { handler.cancel(); return; }
                sslDialogShowing = true;
                String reason = sslReason(error != null ? error.getPrimaryError() : -1);
                String target = error != null ? error.getUrl() : "";
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("证书校验失败")
                        .setMessage("服务器：" + target + "\n\n" + reason + "\n\n继续访问可能被中间人窃听或篡改。只有在你确认这是自己的服务器、并且接受该证书时才继续。")
                        .setPositiveButton("仍然继续", (d, w) -> { sslDialogShowing = false; handler.proceed(); })
                        .setNegativeButton("取消", (d, w) -> { sslDialogShowing = false; handler.cancel(); })
                        .setOnCancelListener(d -> { sslDialogShowing = false; handler.cancel(); })
                        .show();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request.isForMainFrame()) {
                    String desc = error != null ? String.valueOf(error.getDescription()) : "无法连接";
                    pendingError = "无法连接这个地址：" + desc + "。确认电脑上的服务仍在运行，手机和电脑在同一个 Wi-Fi。";
                    showDiscoveryInternal();
                }
            }
        });

        root.addView(webView);
        setContentView(root);
        webView.loadUrl(DISCOVERY_URL);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTICE);
        }
    }

    private void eval(String js) {
        if (webView == null) return;
        runOnUiThread(() -> {
            try {
                webView.evaluateJavascript(js, null);
            } catch (Exception ignored) {}
        });
    }

    private void emitScan(String state, String message) {
        eval("window.EFMD_onScan && window.EFMD_onScan(" + JSONObject.quote(state) + "," + JSONObject.quote(message) + ");");
    }

    private void emitServers(List<DiscoveryClient.Server> servers) {
        JSONArray array = new JSONArray();
        for (DiscoveryClient.Server server : servers) {
            try {
                JSONObject item = new JSONObject();
                item.put("name", server.name);
                item.put("version", server.version);
                item.put("url", server.getUrl());
                item.put("host", server.host);
                item.put("port", server.port);
                array.put(item);
                knownNames.put(server.getUrl(), server.name);
            } catch (Exception ignored) {}
        }
        eval("window.EFMD_onServers && window.EFMD_onServers(" + JSONObject.quote(array.toString()) + ");");
    }

    private void startScan() {
        if (scanning) return;
        scanning = true;
        emitScan("searching", "正在搜索同一 Wi-Fi 下的服务器");
        new Thread(() -> {
            List<DiscoveryClient.Server> servers = DiscoveryClient.discover(MainActivity.this);
            scanning = false;
            runOnUiThread(() -> {
                emitServers(servers);
                if (servers.isEmpty()) {
                    emitScan("done", "没有收到服务器回应。确认服务已启动，并在同一个 Wi-Fi。");
                } else {
                    emitScan("done", "找到 " + servers.size() + " 个服务器。");
                }
            });
        }, "efmd-discovery").start();
    }

    /** Client-side fallback so Super Island / MediaSession works even when
     * connected to an older EFMD server whose web app has no native bridge. */
    private void injectMediaShim(WebView view) {
        if (view == null) return;
        if (sMediaShim == null) {
            try (InputStream in = getAssets().open("media-shim.js")) {
                byte[] buf = new byte[16384];
                java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                sMediaShim = new String(out.toByteArray(), StandardCharsets.UTF_8);
            } catch (Throwable ignored) {
                sMediaShim = "";
            }
        }
        if (!sMediaShim.isEmpty()) {
            try { view.evaluateJavascript(sMediaShim, null); } catch (Throwable ignored) {}
        }
    }

    private String normalizeUrl(String raw) {
        String value = raw == null ? "" : raw.trim();
        if (!value.matches("(?i)^https?://.*")) value = "http://" + value;
        if (value.length() > 600) return null;
        Uri uri = Uri.parse(value);
        String scheme = uri.getScheme();
        if (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)) return null;
        String host = uri.getHost();
        if (host == null || host.isEmpty()) return null;
        if (host.startsWith("[") && host.endsWith("]")) host = host.substring(1, host.length() - 1);
        boolean secure = "https".equalsIgnoreCase(scheme);
        String urlHost = host.contains(":") ? "[" + host.replace("%", "%25") + "]" : host;
        StringBuilder out = new StringBuilder(scheme.toLowerCase()).append("://").append(urlHost);
        int port = uri.getPort();
        if (port > 0) out.append(':').append(port);
        else if (!secure) out.append(":8787");
        String path = uri.getEncodedPath();
        if (path != null && !path.isEmpty() && !"/".equals(path)) out.append(path);
        String query = uri.getEncodedQuery();
        if (query != null && !query.isEmpty()) out.append('?').append(query);
        String fragment = uri.getEncodedFragment();
        if (fragment != null && !fragment.isEmpty()) out.append('#').append(fragment);
        return out.toString();
    }

    private boolean isPrivateHost(String host) {
        String h = host == null ? "" : host.toLowerCase();
        if (h.startsWith("[") && h.endsWith("]")) h = h.substring(1, h.length() - 1);
        if (h.contains("%")) h = h.substring(0, h.indexOf('%'));
        return h.equals("localhost") || h.equals("127.0.0.1") || h.equals("::1")
                || h.matches("^10\\.\\d+\\.\\d+\\.\\d+$")
                || h.matches("^192\\.168\\.\\d+\\.\\d+$")
                || h.matches("^172\\.(1[6-9]|2\\d|3[01])\\.\\d+\\.\\d+$")
                || h.matches("^fe[89ab][0-9a-f]{1,3}:.*")
                || h.matches("^f[cd][0-9a-f]{2}:.*")
                || h.endsWith(".local");
    }

    private String sslReason(int code) {
        switch (code) {
            case SslError.SSL_EXPIRED: return "证书已过期。";
            case SslError.SSL_NOTYETVALID: return "证书还没有生效。";
            case SslError.SSL_IDMISMATCH: return "证书域名与访问地址不匹配。";
            case SslError.SSL_UNTRUSTED: return "证书签发机构不受信任（可能是自签名证书）。";
            case SslError.SSL_DATE_INVALID: return "证书日期无效。";
            case SslError.SSL_INVALID: return "证书格式或内容无效。";
            default: return "无法验证服务器证书。";
        }
    }

    private void openServer(String url, String name) {
        remember(url, name);
        showingDiscovery = false;
        webView.loadUrl(url);
    }

    private void connect(String rawUrl) {
        String url = normalizeUrl(rawUrl);
        if (url == null) {
            toast("地址格式不对。写成 192.168.1.5:8787、[fd00::1]:8787 或 https://你的域名。");
            return;
        }
        Uri uri = Uri.parse(url);
        String host = uri.getHost();
        String name = knownNames.get(url);
        if (name == null) name = host;
        boolean secure = "https".equalsIgnoreCase(uri.getScheme());
        boolean privateHost = isPrivateHost(host);
        if (privateHost) {
            openServer(url, name);
            return;
        }
        final String targetUrl = url;
        final String targetName = name == null ? host : name;
        String title = secure ? "HTTPS 连接确认" : "HTTP 明文连接警告";
        String message = secure
                ? "即将通过 HTTPS 连接：\n" + url + "\n\nHTTPS 只能说明传输被加密，不能证明服务器身份。请确认域名属于你信任的服务器；如果证书过期或域名不匹配，系统还会单独警告。"
                : "即将通过未加密的 HTTP 连接：\n" + url + "\n\n内网穿透或公网环境下，登录信息、上传文件和媒体内容可能被监听或篡改。建议改用 HTTPS 地址。";
        new AlertDialog.Builder(this)
                .setTitle(title)
                .setMessage(message)
                .setPositiveButton("继续", (d, w) -> openServer(targetUrl, targetName))
                .setNegativeButton("取消", null)
                .show();
    }

    private void remember(String url, String name) {
        try {
            JSONArray current = new JSONArray(prefs.getString("recent", "[]"));
            JSONArray next = new JSONArray();
            JSONObject head = new JSONObject();
            head.put("url", url);
            head.put("name", name == null || name.isEmpty() ? url : name);
            next.put(head);
            for (int i = 0; i < current.length() && next.length() < 8; i++) {
                JSONObject item = current.optJSONObject(i);
                if (item == null) continue;
                if (url.equals(item.optString("url"))) continue;
                next.put(item);
            }
            prefs.edit().putString("recent", next.toString()).apply();
        } catch (Exception ignored) {}
    }

    private void showDiscoveryInternal() {
        showingDiscovery = true;
        if (webView != null) webView.loadUrl(DISCOVERY_URL);
    }

    private void toast(String text) {
        runOnUiThread(() -> Toast.makeText(this, text, Toast.LENGTH_SHORT).show());
    }

    private final class Bridge {
        @JavascriptInterface
        public void scan() {
            startScan();
        }

        @JavascriptInterface
        public void connect(String url) {
            runOnUiThread(() -> MainActivity.this.connect(url));
        }

        @JavascriptInterface
        public String getRecent() {
            String raw = prefs.getString("recent", "[]");
            try {
                new JSONArray(raw);
                return raw;
            } catch (Exception e) {
                return "[]";
            }
        }

        @JavascriptInterface
        public String getVersion() {
            return VERSION;
        }

        @JavascriptInterface
        public String getMonetPalette() {
            return monetPaletteJson();
        }

        @JavascriptInterface
        public void setDarkMode(boolean dark) {
            runOnUiThread(() -> applySystemBars(dark));
        }

        @JavascriptInterface
        public void showDiscovery() {
            runOnUiThread(MainActivity.this::showDiscoveryInternal);
        }

        @JavascriptInterface
        public void updateMediaState(String json) {
            PlaybackService.updateFromWeb(getApplicationContext(), json);
        }

        @JavascriptInterface
        public void mediaStop() {
            PlaybackService.stopFromWeb(getApplicationContext());
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE) {
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            }
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
        }
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript("(window.EFMD_back ? window.EFMD_back() : false)", value -> {
            if ("true".equals(value)) return;
            proceedBack();
        });
    }

    private void proceedBack() {
        if (showingDiscovery) {
            super.onBackPressed();
            return;
        }
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        showDiscoveryInternal();
    }

    @Override
    protected void onPause() {
        // Keep the WebView alive while a media session is active so screen-off
        // playback, lyrics sync and notification controls keep working.
        if (webView != null && !PlaybackService.isSessionActive()) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        PlaybackService.stopFromWeb(getApplicationContext());
        if (sWeb.get() == webView) sWeb = new java.lang.ref.WeakReference<>(null);
        if (webView != null) {
            webView.removeJavascriptInterface("EFMD");
            webView.loadUrl("about:blank");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
