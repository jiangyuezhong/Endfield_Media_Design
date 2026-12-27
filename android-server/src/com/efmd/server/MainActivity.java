package com.efmd.server;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.SslErrorHandler;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.io.File;

public class MainActivity extends Activity {
    private static final int REQ_STORAGE = 41;
    private static final int REQ_NOTICE = 42;
    private static final int REQ_FILE = 43;
    private WebView web;
    private TextView status;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean serverRequested = false;
    private boolean dialogShown = false;
    private int retries = 0;
    private ValueCallback<Uri[]> filePathCallback;
    private String startPath = "/";
    private static java.lang.ref.WeakReference<WebView> sWeb = new java.lang.ref.WeakReference<>(null);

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

    private void applySystemBars(boolean dark) {
        int color = dark ? Color.rgb(0x19, 0x19, 0x19) : Color.rgb(0xF3, 0xF1, 0xEA);
        android.view.Window window = getWindow();
        window.setStatusBarColor(color);
        window.setNavigationBarColor(color);
        int flags = dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (!dark && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        window.getDecorView().setSystemUiVisibility(flags);
    }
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

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(0xF3, 0xF1, 0xEA));
        web = new WebView(this);
        sWeb = new java.lang.ref.WeakReference<>(web);
        web.setBackgroundColor(Color.rgb(0xF3, 0xF1, 0xEA));
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        status = new TextView(this);
        status.setText("EFMD Server\n正在准备本地服务...");
        status.setTextColor(Color.rgb(0x08, 0x0A, 0x08));
        status.setTextSize(16);
        status.setGravity(Gravity.CENTER);
        status.setBackgroundColor(Color.rgb(0xF3, 0xF1, 0xEA));
        root.addView(status, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        String requestedPath = getIntent() != null ? getIntent().getStringExtra("path") : null;
        if (requestedPath != null && requestedPath.startsWith("/")) startPath = requestedPath;
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        web.addJavascriptInterface(new NativeBridge(), "EFMD_NATIVE");
        web.setWebChromeClient(new WebChromeClient() {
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
        web.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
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
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                if (url != null && url.startsWith("http://127.0.0.1:8787")) status.setVisibility(View.GONE);
            }
            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                if (sslDialogShowing) { handler.cancel(); return; }
                sslDialogShowing = true;
                String reason;
                switch (error != null ? error.getPrimaryError() : -1) {
                    case SslError.SSL_EXPIRED: reason = "证书已过期。"; break;
                    case SslError.SSL_NOTYETVALID: reason = "证书还没有生效。"; break;
                    case SslError.SSL_IDMISMATCH: reason = "证书域名与访问地址不匹配。"; break;
                    case SslError.SSL_UNTRUSTED: reason = "证书签发机构不受信任（可能是自签名证书）。"; break;
                    case SslError.SSL_DATE_INVALID: reason = "证书日期无效。"; break;
                    case SslError.SSL_INVALID: reason = "证书格式或内容无效。"; break;
                    default: reason = "无法验证服务器证书。"; break;
                }
                String target = error != null ? error.getUrl() : "";
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("证书校验失败")
                        .setMessage("服务器：" + target + "\n\n" + reason + "\n\n继续访问可能被中间人窃听或篡改。")
                        .setPositiveButton("仍然继续", (d, w) -> { sslDialogShowing = false; handler.proceed(); })
                        .setNegativeButton("取消", (d, w) -> { sslDialogShowing = false; handler.cancel(); })
                        .setOnCancelListener(d -> { sslDialogShowing = false; handler.cancel(); })
                        .show();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) retry();
            }
            @SuppressWarnings("deprecation")
            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                retry();
            }
        });

        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTICE);
        }
        ensureStorage();
    }

    private boolean hasStorage() {
        if (Build.VERSION.SDK_INT >= 30) return Environment.isExternalStorageManager();
        return checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
    }

    private void ensureStorage() {
        if (hasStorage()) {
            startServer();
            return;
        }
        if (Build.VERSION.SDK_INT < 30) {
            requestPermissions(new String[]{Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_STORAGE);
            return;
        }
        if (dialogShown) return;
        dialogShown = true;
        new AlertDialog.Builder(this)
                .setTitle("访问媒体文件夹")
                .setMessage("EFMD Server 需要读取 /sdcard/EFMD/library。请在系统设置中允许“所有文件访问权限”。")
                .setPositiveButton("去授权", (d, w) -> openAllFilesSettings())
                .setNegativeButton("稍后", null)
                .show();
    }

    private void openAllFilesSettings() {
        try {
            Intent intent = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                    Uri.parse("package:" + getPackageName()));
            startActivity(intent);
        } catch (Exception e) {
            try {
                startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION));
            } catch (Exception ignored) {}
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == REQ_STORAGE) ensureStorage();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (!serverRequested && hasStorage()) startServer();
    }

    private void startServer() {
        if (serverRequested) return;
        serverRequested = true;
        status.setVisibility(View.VISIBLE);
        status.setText("EFMD Server\n正在启动本地服务...");
        File library = new File("/sdcard/EFMD/library");
        if (!library.exists()) library.mkdirs();
        Intent intent = new Intent(this, ServerService.class);
        if (Build.VERSION.SDK_INT >= 26) startForegroundService(intent);
        else startService(intent);
        loadWithRetry();
    }

    private void loadWithRetry() {
        retries++;
        if (retries > 60) {
            status.setText("服务启动超时\n请查看应用日志，或重新打开 EFMD Server。");
            return;
        }
        web.loadUrl("http://127.0.0.1:8787" + startPath);
        handler.postDelayed(() -> {
            if (status.getVisibility() == View.VISIBLE) loadWithRetry();
        }, 1000);
    }

    private void retry() {
        handler.postDelayed(this::loadWithRetry, 800);
    }

    private final class NativeBridge {
        @JavascriptInterface
        public String getMonetPalette() {
            return monetPaletteJson();
        }

        @JavascriptInterface
        public void setDarkMode(boolean dark) {
            runOnUiThread(() -> applySystemBars(dark));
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
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (sWeb.get() == web) sWeb = new java.lang.ref.WeakReference<>(null);
        super.onDestroy();
    }
}
