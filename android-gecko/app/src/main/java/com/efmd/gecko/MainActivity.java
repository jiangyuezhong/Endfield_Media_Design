package com.efmd.gecko;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;
import org.mozilla.geckoview.AllowOrDeny;
import org.mozilla.geckoview.GeckoResult;
import org.mozilla.geckoview.GeckoRuntime;
import org.mozilla.geckoview.GeckoRuntimeSettings;
import org.mozilla.geckoview.GeckoSession;
import org.mozilla.geckoview.GeckoSessionSettings;
import org.mozilla.geckoview.GeckoView;
import org.mozilla.geckoview.WebResponse;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * EFMD client shell built on GeckoView, so the archive renders with a bundled
 * modern engine instead of the system WebView.
 *
 * <p>The discovery screen is intentionally a small local WebView. That lets the
 * connection page keep the same HTML/CSS design as the other EFMD clients, and
 * it gives us a plain JavaScript bridge for UDP discovery. Once a server is
 * picked, all archive pages are rendered by GeckoView.</p>
 */
public class MainActivity extends Activity {
    private static final int REQ_FILE = 71;
    private static final String DISCOVERY_URL = "file:///android_asset/discovery.html";
    private static final String VERSION = "1.1.0";
    private static final String PAPER = "#F3F1EA";
    private static final String INK = "#191919";

    private SharedPreferences prefs;
    private FrameLayout root;
    private WebView discoveryView;
    private GeckoView geckoView;
    private GeckoSession session;
    private GeckoRuntime runtime;
    private ProgressBar spinner;

    private boolean discoveryVisible = false;
    private volatile boolean scanning = false;
    private boolean canGoBack = false;
    private boolean fullScreen = false;
    private String serverHost = "";

    private GeckoSession.PromptDelegate.FilePrompt pendingPrompt;
    private GeckoResult<GeckoSession.PromptDelegate.PromptResponse> pendingPromptResult;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences("efmd-gecko", MODE_PRIVATE);
        applyBars(false);

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor(PAPER));
        setContentView(root);

        spinner = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        spinner.setIndeterminate(true);
        spinner.setVisibility(View.GONE);
        FrameLayout.LayoutParams spinnerParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(3), Gravity.TOP);
        root.addView(spinner, spinnerParams);

        Uri launchUri = getIntent() != null ? getIntent().getData() : null;
        if (launchUri != null && launchUri.getHost() != null) {
            connect(launchUri.toString());
            return;
        }
        // Discovery contract: every open asks the LAN again; a changed server IP
        // only needs a server restart to be found.
        showConnectPanel();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private boolean systemDark() {
        return (getResources().getConfiguration().uiMode
                & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    private int systemColor(int resourceId, int fallback) {
        try {
            return getResources().getColor(resourceId, getTheme());
        } catch (Throwable error) {
            return fallback;
        }
    }

    private String hex(int color) {
        return String.format(Locale.US, "#%06X", color & 0xFFFFFF);
    }

    private static double luminance(int color) {
        double r = Color.red(color) / 255.0;
        double g = Color.green(color) / 255.0;
        double b = Color.blue(color) / 255.0;
        r = r <= 0.03928 ? r / 12.92 : Math.pow((r + 0.055) / 1.055, 2.4);
        g = g <= 0.03928 ? g / 12.92 : Math.pow((g + 0.055) / 1.055, 2.4);
        b = b <= 0.03928 ? b / 12.92 : Math.pow((b + 0.055) / 1.055, 2.4);
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }

    private static int readableOn(int background) {
        return luminance(background) > 0.45 ? Color.rgb(0x16, 0x16, 0x16) : Color.WHITE;
    }

    /**
     * Material You palette exposed to the discovery page. Android 12+ exposes a
     * tonal palette through the framework; OEMs that do not implement it simply
     * report unsupported and the page keeps its own paper/ink design.
     */
    private String monetPaletteJson() {
        if (Build.VERSION.SDK_INT < 31) {
            return "{\"supported\":false,\"reason\":\"api\"}";
        }
        try {
            boolean dark = systemDark();
            int accent = systemColor(dark ? android.R.color.system_accent1_200
                    : android.R.color.system_accent1_600, Color.parseColor("#FFB31F"));
            int accent2 = systemColor(dark ? android.R.color.system_accent2_200
                    : android.R.color.system_accent2_600, Color.parseColor("#FF00F0"));
            int accent3 = systemColor(dark ? android.R.color.system_accent3_200
                    : android.R.color.system_accent3_600, Color.parseColor("#00FFA2"));
            int paper = systemColor(dark ? android.R.color.system_neutral1_900
                    : android.R.color.system_neutral1_50, Color.parseColor(PAPER));
            int panel = systemColor(dark ? android.R.color.system_neutral1_800
                    : android.R.color.system_neutral1_0, Color.WHITE);
            int ink = systemColor(dark ? android.R.color.system_neutral1_50
                    : android.R.color.system_neutral1_900, Color.parseColor(INK));
            int ink2 = systemColor(dark ? android.R.color.system_neutral1_300
                    : android.R.color.system_neutral1_600, Color.parseColor("#5C5C5C"));
            int rule = systemColor(dark ? android.R.color.system_neutral2_700
                    : android.R.color.system_neutral2_200, Color.parseColor("#DCD8CC"));
            int chip = systemColor(dark ? android.R.color.system_neutral2_800
                    : android.R.color.system_neutral2_100, Color.parseColor("#E7E3D8"));

            JSONObject palette = new JSONObject();
            palette.put("paper", hex(paper));
            palette.put("panel", hex(panel));
            palette.put("ink", hex(ink));
            palette.put("ink2", hex(ink2));
            palette.put("rule", hex(rule));
            palette.put("chip", hex(chip));
            palette.put("signal", hex(accent));
            palette.put("on-signal", hex(readableOn(accent)));
            palette.put("tri-1", hex(accent));
            palette.put("tri-2", hex(accent2));
            palette.put("tri-3", hex(accent3));

            JSONObject out = new JSONObject();
            out.put("supported", true);
            out.put("source", "monet");
            out.put("dark", dark);
            out.put("accent", hex(accent));
            out.put("accent2", hex(accent2));
            out.put("neutral", hex(paper));
            out.put("palette", palette);
            return out.toString();
        } catch (Throwable error) {
            return "{\"supported\":false,\"reason\":\"resources\"}";
        }
    }

    private int monetPaper(int fallback) {
        try {
            JSONObject data = new JSONObject(monetPaletteJson());
            if (data.optBoolean("supported")) {
                return Color.parseColor(data.getJSONObject("palette").getString("paper"));
            }
        } catch (Throwable ignored) {
        }
        return fallback;
    }

    private boolean monetDark(boolean fallback) {
        try {
            JSONObject data = new JSONObject(monetPaletteJson());
            if (data.optBoolean("supported")) return data.optBoolean("dark", fallback);
        } catch (Throwable ignored) {
        }
        return fallback;
    }

    private void applyBars(boolean dark) {
        Window window = getWindow();
        boolean night = monetDark(dark);
        int surface = monetPaper(dark ? Color.BLACK : Color.parseColor(PAPER));
        window.setStatusBarColor(surface);
        window.setNavigationBarColor(surface);
        int flags = night ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (!night && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        window.getDecorView().setSystemUiVisibility(flags);
    }

    private void setSystemBarsFromPage(String color, boolean lightIcons) {
        try {
            int surface = Color.parseColor(color);
            Window window = getWindow();
            window.setStatusBarColor(surface);
            window.setNavigationBarColor(surface);
            int flags = lightIcons ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : 0;
            if (lightIcons && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            window.getDecorView().setSystemUiVisibility(flags);
        } catch (Throwable ignored) {
        }
    }

    private GeckoRuntime runtime() {
        if (runtime == null) {
            GeckoRuntimeSettings settings = new GeckoRuntimeSettings.Builder()
                    .javaScriptEnabled(true)
                    .consoleOutput(false)
                    .build();
            runtime = GeckoRuntime.create(this, settings);
        }
        return runtime;
    }

    private void ensureGecko() {
        if (geckoView != null) return;
        geckoView = new GeckoView(this);
        geckoView.setBackgroundColor(monetPaper(Color.parseColor(PAPER)));
        root.addView(geckoView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        geckoView.setVisibility(View.GONE);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void ensureDiscovery() {
        if (discoveryView != null) return;
        WebView view = new WebView(this);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setLoadWithOverviewMode(false);
        settings.setUseWideViewPort(true);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setDefaultTextEncodingName("utf-8");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            // The page paints its own Monet light/dark palette; do not let the
            // WebView force-invert it behind our back.
            settings.setForceDark(WebSettings.FORCE_DARK_OFF);
        }
        if (Build.VERSION.SDK_INT >= 33) {
            settings.setAlgorithmicDarkeningAllowed(false);
        }
        view.setBackgroundColor(monetPaper(Color.parseColor(PAPER)));
        view.setOverScrollMode(View.OVER_SCROLL_NEVER);
        view.setVerticalScrollBarEnabled(false);
        view.addJavascriptInterface(new DiscoveryBridge(), "EFMD");
        view.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView webView, WebResourceRequest request) {
                return handleDiscoveryUri(request.getUrl());
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView webView, String url) {
                return handleDiscoveryUri(Uri.parse(url));
            }

            private boolean handleDiscoveryUri(Uri uri) {
                if (uri == null) return true;
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.US);
                if ("file".equals(scheme)) {
                    return !uri.toString().startsWith("file:///android_asset/");
                }
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    connect(uri.toString());
                    return true;
                }
                if ("about".equals(scheme) || "data".equals(scheme) || "blob".equals(scheme)) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                }
                return true;
            }
        });
        discoveryView = view;
        root.addView(view, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void connect(String rawUrl) {
        connect(rawUrl, null);
    }

    private void connect(String rawUrl, String preferredName) {
        String url = normalize(rawUrl);
        if (url == null) {
            Toast.makeText(this, "地址无效", Toast.LENGTH_SHORT).show();
            return;
        }
        serverHost = Uri.parse(url).getHost();
        String recentName = preferredName == null || preferredName.trim().isEmpty()
                ? serverHost : preferredName.trim();
        prefs.edit().putString("lastUrl", url).apply();
        remember(url, recentName);
        hideConnectPanel();
        applyBars(false);
        ensureGecko();

        if (session == null) {
            boolean desktop = prefs.getBoolean("desktop", false);
            GeckoSessionSettings.Builder builder = new GeckoSessionSettings.Builder()
                    .viewportMode(desktop ? GeckoSessionSettings.VIEWPORT_MODE_DESKTOP
                            : GeckoSessionSettings.VIEWPORT_MODE_MOBILE)
                    .userAgentMode(desktop ? GeckoSessionSettings.USER_AGENT_MODE_DESKTOP
                            : GeckoSessionSettings.USER_AGENT_MODE_MOBILE);
            session = new GeckoSession(builder.build());
            session.setProgressDelegate(progressDelegate);
            session.setNavigationDelegate(navigationDelegate);
            session.setContentDelegate(contentDelegate);
            session.setPromptDelegate(promptDelegate);
            session.open(runtime());
        }
        geckoView.setSession(session);
        geckoView.setVisibility(View.VISIBLE);
        root.bringChildToFront(geckoView);
        root.bringChildToFront(spinner);
        spinner.setVisibility(View.VISIBLE);
        session.loadUri(url);
    }

    private String normalize(String raw) {
        String value = raw == null ? "" : raw.trim();
        if (value.isEmpty()) return null;
        if (!value.matches("(?i)^https?://.*")) value = "http://" + value;
        if (value.length() > 700) return null;
        try {
            Uri uri = Uri.parse(value);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (host == null || host.isEmpty()) return null;
            if (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)) return null;
            boolean secure = "https".equalsIgnoreCase(scheme);
            StringBuilder out = new StringBuilder(scheme.toLowerCase(Locale.US))
                    .append("://").append(host);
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
        } catch (Exception error) {
            return null;
        }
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
        } catch (Exception ignored) {
        }
    }

    private void showConnectPanel() {
        ensureDiscovery();
        discoveryVisible = true;
        discoveryView.setVisibility(View.VISIBLE);
        if (geckoView != null) geckoView.setVisibility(View.GONE);
        root.bringChildToFront(discoveryView);
        root.bringChildToFront(spinner);
        applyBars(false);
        // A fresh load also refreshes the recent-server list and starts a scan.
        discoveryView.loadUrl(DISCOVERY_URL);
    }

    private void hideConnectPanel() {
        discoveryVisible = false;
        if (discoveryView != null) discoveryView.setVisibility(View.GONE);
    }

    private void evalDiscovery(String js) {
        if (discoveryView == null) return;
        runOnUiThread(() -> {
            try {
                discoveryView.evaluateJavascript(js, null);
            } catch (Throwable ignored) {
            }
        });
    }

    private void emitScan(String state, String message) {
        evalDiscovery("window.EFMD_onScan && window.EFMD_onScan("
                + JSONObject.quote(state) + "," + JSONObject.quote(message) + ");");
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
            } catch (Exception ignored) {
            }
        }
        evalDiscovery("window.EFMD_onServers && window.EFMD_onServers("
                + JSONObject.quote(array.toString()) + ");");
    }

    private void startScan() {
        if (scanning || discoveryView == null) return;
        scanning = true;
        emitScan("searching", "正在搜索同一 Wi-Fi 下的服务器");
        new Thread(() -> {
            final List<DiscoveryClient.Server> servers = DiscoveryClient.discover(MainActivity.this);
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

    private final GeckoSession.ProgressDelegate progressDelegate = new GeckoSession.ProgressDelegate() {
        @Override
        public void onPageStart(GeckoSession geckoSession, String url) {
            spinner.setVisibility(View.VISIBLE);
        }

        @Override
        public void onPageStop(GeckoSession geckoSession, boolean success) {
            spinner.setVisibility(View.GONE);
            if (!success) Toast.makeText(MainActivity.this, "页面加载失败", Toast.LENGTH_SHORT).show();
        }

        @Override
        public void onProgressChange(GeckoSession geckoSession, int progress) {
            if (progress >= 90) spinner.setVisibility(View.GONE);
        }
    };

    private final GeckoSession.NavigationDelegate navigationDelegate = new GeckoSession.NavigationDelegate() {
        @Override
        public void onCanGoBack(GeckoSession geckoSession, boolean value) {
            canGoBack = value;
        }

        @Override
        public void onLocationChange(GeckoSession geckoSession, String url, List<GeckoSession.PermissionDelegate.ContentPermission> perms, Boolean hasUserGesture) {
            if (url != null) {
                Uri uri = Uri.parse(url);
                if (uri.getHost() != null) serverHost = uri.getHost();
            }
        }

        @Override
        public GeckoResult<AllowOrDeny> onLoadRequest(GeckoSession geckoSession, LoadRequest request) {
            String uri = request.uri == null ? "" : request.uri;
            if (uri.startsWith("http://") || uri.startsWith("https://")) {
                Uri parsed = Uri.parse(uri);
                String host = parsed.getHost();
                if (host == null || host.equals(serverHost) || host.equals("127.0.0.1") || host.equals("localhost")) {
                    return GeckoResult.fromValue(AllowOrDeny.ALLOW);
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, parsed));
                } catch (Exception ignored) {
                }
                return GeckoResult.fromValue(AllowOrDeny.DENY);
            }
            if (uri.startsWith("about:") || uri.startsWith("data:") || uri.startsWith("blob:")) {
                return GeckoResult.fromValue(AllowOrDeny.ALLOW);
            }
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(uri)));
            } catch (Exception ignored) {
            }
            return GeckoResult.fromValue(AllowOrDeny.DENY);
        }
    };

    private final GeckoSession.ContentDelegate contentDelegate = new GeckoSession.ContentDelegate() {
        @Override
        public void onTitleChange(GeckoSession geckoSession, String title) {
            setTitle(title == null || title.isEmpty() ? getString(R.string.app_name) : title);
        }

        @Override
        public void onFullScreen(GeckoSession geckoSession, boolean value) {
            fullScreen = value;
            Window window = getWindow();
            if (value) {
                window.addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                window.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
            } else {
                window.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                applyBars(false);
            }
        }

        @Override
        public void onExternalResponse(GeckoSession geckoSession, WebResponse response) {
            String uri = response.uri;
            if (uri == null) return;
            try {
                DownloadManager.Request request = new DownloadManager.Request(Uri.parse(uri));
                String name = android.webkit.URLUtil.guessFileName(uri, null, null);
                request.setTitle(name);
                request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
                DownloadManager manager = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                if (manager != null) manager.enqueue(request);
                Toast.makeText(MainActivity.this, "开始下载 " + name, Toast.LENGTH_SHORT).show();
            } catch (Exception error) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(uri)));
                } catch (Exception ignored) {
                }
            }
        }

        @Override
        public void onCrash(GeckoSession geckoSession) {
            Toast.makeText(MainActivity.this, "渲染进程重启中…", Toast.LENGTH_SHORT).show();
            geckoSession.loadUri(prefs.getString("lastUrl", ""));
        }
    };

    private final GeckoSession.PromptDelegate promptDelegate = new GeckoSession.PromptDelegate() {
        @Override
        public GeckoResult<PromptResponse> onFilePrompt(GeckoSession geckoSession, FilePrompt prompt) {
            pendingPrompt = prompt;
            pendingPromptResult = new GeckoResult<>();
            Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
            intent.setType("*/*");
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            // GeckoView's FilePrompt.type is 2 for `multiple` inputs, 1 for single.
            boolean multiple = prompt.type == 2;
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple);
            if (prompt.mimeTypes != null && prompt.mimeTypes.length > 0) {
                intent.putExtra(Intent.EXTRA_MIME_TYPES, prompt.mimeTypes);
            }
            try {
                startActivityForResult(Intent.createChooser(intent, "选择文件"), REQ_FILE);
            } catch (Exception error) {
                pendingPrompt = null;
                pendingPromptResult.complete(prompt.dismiss());
            }
            return pendingPromptResult;
        }
    };

    private final class DiscoveryBridge {
        @JavascriptInterface
        public void scan() {
            startScan();
        }

        @JavascriptInterface
        public void connect(String url, String name) {
            runOnUiThread(() -> MainActivity.this.connect(url, name));
        }

        @JavascriptInterface
        public String getRecent() {
            String raw = prefs.getString("recent", "[]");
            try {
                new JSONArray(raw);
                return raw;
            } catch (Exception error) {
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
        public void setSystemBars(String color, boolean lightIcons) {
            runOnUiThread(() -> setSystemBarsFromPage(color, lightIcons));
        }

        @JavascriptInterface
        public void setDarkMode(boolean dark) {
            runOnUiThread(() -> applyBars(dark));
        }

        @JavascriptInterface
        public void showDiscovery() {
            runOnUiThread(MainActivity.this::showConnectPanel);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_FILE || pendingPrompt == null) return;
        List<Uri> uris = new ArrayList<>();
        if (resultCode == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                for (int i = 0; i < data.getClipData().getItemCount(); i++) {
                    uris.add(data.getClipData().getItemAt(i).getUri());
                }
            } else if (data.getData() != null) {
                uris.add(data.getData());
            }
        }
        GeckoResult<GeckoSession.PromptDelegate.PromptResponse> result = pendingPromptResult;
        GeckoSession.PromptDelegate.FilePrompt prompt = pendingPrompt;
        pendingPrompt = null;
        pendingPromptResult = null;
        if (result == null) return;
        if (uris.isEmpty()) result.complete(prompt.dismiss());
        else if (uris.size() == 1) result.complete(prompt.confirm(this, uris.get(0)));
        else result.complete(prompt.confirm(this, uris.toArray(new Uri[0])));
    }

    @Override
    public void onBackPressed() {
        if (fullScreen) {
            fullScreen = false;
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
            applyBars(false);
            return;
        }
        if (discoveryVisible) {
            super.onBackPressed();
            return;
        }
        if (session != null && canGoBack) {
            session.goBack();
            return;
        }
        showConnectPanel();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        Uri uri = intent != null ? intent.getData() : null;
        if (uri != null && uri.getHost() != null) connect(uri.toString());
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyBars(false);
        evalDiscovery("window.EFMD_applyMonet && window.EFMD_applyMonet();");
    }

    @Override
    protected void onPause() {
        if (discoveryView != null) discoveryView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (discoveryView != null) discoveryView.onResume();
        applyBars(false);
        if (discoveryVisible) {
            evalDiscovery("window.EFMD_applyMonet && window.EFMD_applyMonet();");
        }
    }

    @Override
    protected void onDestroy() {
        if (session != null) {
            session.close();
            session = null;
        }
        if (discoveryView != null) {
            discoveryView.removeJavascriptInterface("EFMD");
            discoveryView.loadUrl("about:blank");
            discoveryView.destroy();
            discoveryView = null;
        }
        super.onDestroy();
    }
}
