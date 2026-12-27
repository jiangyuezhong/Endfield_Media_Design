package com.efmd.archive;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native playback bridge for the web player.
 *
 * While the web app is playing music, MainActivity forwards compact song state
 * through EFMD_NATIVE.updateMediaState().  This foreground service (type
 * mediaPlayback) then:
 *   - publishes title/artist/album/artwork + transport controls to the system
 *     MediaSession, so the lockscreen, notification shade, Bluetooth headsets
 *     and Android's media player card all stay in sync with the web player;
 *   - routes system play/pause/next/previous/seek commands back into the page
 *     via MainActivity.evalInWeb();
 *   - holds a PARTIAL_WAKE_LOCK + Wi-Fi lock while playing so audio and the
 *     loopback media stream keep running with the screen off.
 */
public class PlaybackService extends Service {
    private static final String TAG = "EFMD-PLAY";
    private static final String ACTION_STATE = "com.efmd.server.media.STATE";
    private static final String ACTION_TOGGLE = "com.efmd.server.media.TOGGLE";
    private static final String ACTION_PLAY = "com.efmd.server.media.PLAY";
    private static final String ACTION_PAUSE = "com.efmd.server.media.PAUSE";
    private static final String ACTION_PREV = "com.efmd.server.media.PREV";
    private static final String ACTION_NEXT = "com.efmd.server.media.NEXT";
    private static final String ACTION_STOP = "com.efmd.server.media.STOP";
    private static final String EXTRA_STATE = "state";
    private static final String CHANNEL = "efmd_playback";
    private static final int NOTICE = 1819;
    private static final int ART_MAX_BYTES = 4 * 1024 * 1024;
    private static final long NOTICE_PROGRESS_INTERVAL = 4000L;

    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static PlaybackService sInstance;

    // ---- web -> native entry points (called from the JavaBridge thread) ----
    public static void updateFromWeb(Context context, String json) {
        if (json == null) return;
        final Context app = context.getApplicationContext();
        MAIN.post(() -> {
            try {
                PlaybackService current = sInstance;
                if (current != null) {
                    current.applyState(json);
                    return;
                }
                org.json.JSONObject parsed = safeParse(json);
                if (parsed == null || !parsed.optBoolean("playing", false)) return;
                Intent intent = new Intent(app, PlaybackService.class)
                        .setAction(ACTION_STATE)
                        .putExtra(EXTRA_STATE, json);
                if (Build.VERSION.SDK_INT >= 26) app.startForegroundService(intent);
                else app.startService(intent);
            } catch (Throwable t) {
                Log.w(TAG, "updateFromWeb failed", t);
            }
        });
    }

    public static void stopFromWeb(Context context) {
        MAIN.post(() -> {
            if (sInstance != null) sInstance.shutdown();
        });
    }

    public static boolean isSessionActive() {
        PlaybackService current = sInstance;
        return current != null && current.session != null;
    }

    private static org.json.JSONObject safeParse(String json) {
        try {
            return new org.json.JSONObject(json);
        } catch (Throwable t) {
            return null;
        }
    }

    private final ExecutorService artExecutor = Executors.newSingleThreadExecutor();
    private MediaSession session;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;

    private String mediaId = "";
    private String title = "";
    private String artist = "";
    private String album = "";
    private String artUrl = "";
    private long durationMs = 0L;
    private long positionMs = 0L;
    private boolean playing = false;
    private boolean foreground = false;
    private int trackIndex = 0;
    private int trackCount = 0;

    private Bitmap artBitmap;
    private int artSeq = 0;
    private long lastNoticeAt = 0L;
    private String lastNoticeKey = "";

    @Override
    public void onCreate() {
        super.onCreate();
        sInstance = this;
        ensureChannel();
        buildSession();
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "efmd:playback");
            wakeLock.setReferenceCounted(false);
        }
        try {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
            if (wm != null) {
                if (Build.VERSION.SDK_INT >= 29) {
                    wifiLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_LOW_LATENCY, "efmd:playback");
                } else {
                    wifiLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "efmd:playback");
                }
                wifiLock.setReferenceCounted(false);
            }
        } catch (Throwable t) {
            Log.w(TAG, "wifi lock unavailable", t);
            wifiLock = null;
        }
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        try {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm == null) return;
            NotificationChannel channel = new NotificationChannel(CHANNEL, "播放控制", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("锁屏与通知栏的歌曲信息和播放控制");
            channel.setShowBadge(false);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            channel.enableLights(false);
            channel.enableVibration(false);
            channel.setSound(null, null);
            nm.createNotificationChannel(channel);
        } catch (Throwable t) {
            Log.w(TAG, "channel failed", t);
        }
    }

    private void buildSession() {
        session = new MediaSession(this, "EFMDPlayback");
        session.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
        session.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                dispatch("play");
            }

            @Override
            public void onPause() {
                dispatch("pause");
            }

            @Override
            public void onSkipToNext() {
                dispatch("next");
            }

            @Override
            public void onSkipToPrevious() {
                dispatch("prev");
            }

            @Override
            public void onSeekTo(long pos) {
                dispatchSeek(pos);
            }

            @Override
            public void onStop() {
                dispatch("stop");
            }
        });
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null && intent.getAction() != null ? intent.getAction() : ACTION_STATE;
        switch (action) {
            case ACTION_STATE: {
                String json = intent != null ? intent.getStringExtra(EXTRA_STATE) : null;
                if (json != null) applyState(json);
                break;
            }
            case ACTION_TOGGLE:
                dispatch("toggle");
                break;
            case ACTION_PLAY:
                dispatch("play");
                break;
            case ACTION_PAUSE:
                dispatch("pause");
                break;
            case ACTION_PREV:
                dispatch("prev");
                break;
            case ACTION_NEXT:
                dispatch("next");
                break;
            case ACTION_STOP:
                dispatch("stop");
                shutdown();
                break;
            default:
                break;
        }
        return START_NOT_STICKY;
    }

    private void dispatch(String command) {
        MainActivity.evalInWeb("window.EFMDMedia&&window.EFMDMedia.command('" + command + "');");
    }

    private void dispatchSeek(long posMs) {
        double seconds = Math.max(0d, posMs / 1000d);
        MainActivity.evalInWeb("window.EFMDMedia&&window.EFMDMedia.command('seek'," + seconds + ");");
    }

    private void applyState(String json) {
        org.json.JSONObject o = safeParse(json);
        if (o == null) return;
        boolean wasPlaying = playing;
        String nextTitle = o.optString("title", "未知曲目");
        String nextArtist = o.optString("artist", "未标注作者");
        String nextAlbum = o.optString("album", "");
        String nextId = o.optString("id", "");
        String nextArt = o.optString("artUrl", "");
        long nextDuration = Math.max(0L, o.optLong("durationMs", 0L));
        long nextPosition = Math.max(0L, o.optLong("positionMs", 0L));
        boolean nextPlaying = o.optBoolean("playing", false);
        int nextIndex = o.optInt("index", 0);
        int nextCount = o.optInt("count", 0);

        boolean metadataChanged = !nextTitle.equals(title)
                || !nextArtist.equals(artist)
                || !nextAlbum.equals(album)
                || !nextId.equals(mediaId)
                || nextDuration != durationMs
                || nextIndex != trackIndex
                || nextCount != trackCount;
        boolean artChanged = !nextArt.equals(artUrl);
        boolean playChanged = nextPlaying != playing;

        title = nextTitle;
        artist = nextArtist;
        album = nextAlbum;
        mediaId = nextId;
        durationMs = nextDuration;
        positionMs = nextPosition;
        playing = nextPlaying;
        trackIndex = nextIndex;
        trackCount = nextCount;

        if (artChanged) {
            artUrl = nextArt;
            artBitmap = null;
            lastNoticeKey = "";
            if (!artUrl.isEmpty()) loadArtwork(artUrl);
        }

        if (metadataChanged) {
            updateMetadata();
            lastNoticeKey = "";
        }
        updatePlaybackState();

        if (playing) {
            acquireLocks();
            if (!foreground) {
                // Must be called promptly after startForegroundService().
                Notification n = buildNotification();
                startForegroundCompat(n);
                lastNoticeAt = System.currentTimeMillis();
                lastNoticeKey = noticeKey();
            } else {
                maybeUpdateNotification(metadataChanged || playChanged || !wasPlaying);
            }
        } else {
            releaseLocks();
            if (!foreground) {
                // Started only to report a paused state: nothing to keep alive.
                shutdown();
                return;
            }
            maybeUpdateNotification(metadataChanged || playChanged || true);
        }
    }

    private String noticeKey() {
        return mediaId + "\u0001" + title + "\u0001" + artist + "\u0001" + album + "\u0001" + playing + "\u0001" + (artBitmap != null ? artBitmap.hashCode() : 0);
    }

    private void maybeUpdateNotification(boolean force) {
        long now = System.currentTimeMillis();
        String key = noticeKey();
        boolean keyChanged = !key.equals(lastNoticeKey);
        if (!force && !keyChanged && now - lastNoticeAt < NOTICE_PROGRESS_INTERVAL) return;
        lastNoticeAt = now;
        lastNoticeKey = key;
        Notification n = buildNotification();
        try {
            if (foreground) {
                NotificationManager nm = getSystemService(NotificationManager.class);
                if (nm != null) nm.notify(NOTICE, n);
            }
        } catch (Throwable t) {
            Log.w(TAG, "notify failed", t);
        }
    }

    private void startForegroundCompat(Notification n) {
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTICE, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(NOTICE, n);
            }
            foreground = true;
        } catch (Throwable t) {
            Log.e(TAG, "startForeground failed", t);
        }
    }

    private void updateMetadata() {
        if (session == null) return;
        try {
            MediaMetadata.Builder mb = new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_MEDIA_ID, mediaId)
                    .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
                    .putString(MediaMetadata.METADATA_KEY_ALBUM, album)
                    .putLong(MediaMetadata.METADATA_KEY_DURATION, durationMs);
            if (trackCount > 0) {
                mb.putLong(MediaMetadata.METADATA_KEY_TRACK_NUMBER, trackIndex + 1);
                mb.putLong(MediaMetadata.METADATA_KEY_NUM_TRACKS, trackCount);
            }
            if (artBitmap != null) {
                mb.putBitmap(MediaMetadata.METADATA_KEY_ART, artBitmap);
                mb.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, artBitmap);
            }
            session.setMetadata(mb.build());
        } catch (Throwable t) {
            Log.w(TAG, "metadata failed", t);
        }
    }

    private void updatePlaybackState() {
        if (session == null) return;
        try {
            long actions = PlaybackState.ACTION_PLAY
                    | PlaybackState.ACTION_PAUSE
                    | PlaybackState.ACTION_PLAY_PAUSE
                    | PlaybackState.ACTION_SKIP_TO_NEXT
                    | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                    | PlaybackState.ACTION_SEEK_TO
                    | PlaybackState.ACTION_STOP;
            int state = playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
            session.setPlaybackState(new PlaybackState.Builder()
                    .setActions(actions)
                    .setState(state, positionMs, playing ? 1f : 0f, SystemClock.elapsedRealtime())
                    .build());
            session.setActive(true);
        } catch (Throwable t) {
            Log.w(TAG, "playback state failed", t);
        }
    }

    private Notification buildNotification() {
        PendingIntent open = null;
        try {
            Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
            if (launch == null) launch = new Intent(this, MainActivity.class);
            launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            open = PendingIntent.getActivity(this, 0, launch, pendingFlags());
        } catch (Throwable ignored) {}

        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) b = new Notification.Builder(this, CHANNEL);
        else b = new Notification.Builder(this);
        int smallIcon = getResources().getIdentifier("ic_stat_efmd", "drawable", getPackageName());
        if (smallIcon == 0) smallIcon = android.R.drawable.ic_media_play;
        b.setSmallIcon(smallIcon)
                .setContentTitle(title.isEmpty() ? "EFMD" : title)
                .setContentText(artist)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCategory(Notification.CATEGORY_TRANSPORT)
                .setShowWhen(false)
                .setOngoing(playing)
                .setOnlyAlertOnce(true)
                .setDeleteIntent(actionIntent(ACTION_STOP, 9));
        if (!album.isEmpty()) b.setSubText(album);
        if (open != null) b.setContentIntent(open);
        if (artBitmap != null) b.setLargeIcon(artBitmap);

        b.addAction(new Notification.Action.Builder(android.R.drawable.ic_media_previous, "上一首", actionIntent(ACTION_PREV, 1)).build());
        b.addAction(new Notification.Action.Builder(
                playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                playing ? "暂停" : "播放",
                actionIntent(ACTION_TOGGLE, 2)).build());
        b.addAction(new Notification.Action.Builder(android.R.drawable.ic_media_next, "下一首", actionIntent(ACTION_NEXT, 3)).build());
        b.addAction(new Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel, "停止", actionIntent(ACTION_STOP, 4)).build());
        if (session != null) {
            b.setStyle(new Notification.MediaStyle()
                    .setMediaSession(session.getSessionToken())
                    .setShowActionsInCompactView(0, 1, 2));
        }
        if (durationMs > 0) {
            int progress = (int) Math.min(1000L, Math.max(0L, Math.round(positionMs * 1000.0 / durationMs)));
            b.setProgress(1000, progress, playing);
        } else {
            b.setProgress(0, 0, false);
        }
        return b.build();
    }

    private int pendingFlags() {
        return PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    }

    private PendingIntent actionIntent(String action, int requestCode) {
        Intent intent = new Intent(this, PlaybackService.class).setAction(action);
        return PendingIntent.getService(this, requestCode, intent, pendingFlags());
    }

    private void loadArtwork(final String url) {
        final int seq = ++artSeq;
        if (url.isEmpty()) return;
        artExecutor.execute(() -> {
            final Bitmap bitmap = fetchArtwork(url);
            MAIN.post(() -> {
                if (seq != artSeq || bitmap == null) return;
                artBitmap = bitmap;
                updateMetadata();
                lastNoticeKey = "";
                if (foreground) maybeUpdateNotification(true);
            });
        });
    }

    private static Bitmap fetchArtwork(String rawUrl) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(rawUrl);
            String protocol = url.getProtocol();
            if (!"http".equalsIgnoreCase(protocol) && !"https".equalsIgnoreCase(protocol)) return null;
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(2500);
            conn.setReadTimeout(4000);
            conn.setInstanceFollowRedirects(true);
            if (conn.getResponseCode() != 200) return null;
            int length = conn.getContentLength();
            if (length > ART_MAX_BYTES) return null;
            try (InputStream in = conn.getInputStream()) {
                return BitmapFactory.decodeStream(in);
            }
        } catch (Throwable t) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private void acquireLocks() {
        if (wakeLock != null) {
            try {
                if (!wakeLock.isHeld()) wakeLock.acquire();
            } catch (Throwable t) {
                Log.w(TAG, "wake lock failed", t);
            }
        }
        if (wifiLock != null) {
            try {
                if (!wifiLock.isHeld()) wifiLock.acquire();
            } catch (Throwable t) {
                Log.w(TAG, "wifi lock failed", t);
            }
        }
    }

    private void releaseLocks() {
        if (wakeLock != null) {
            try {
                if (wakeLock.isHeld()) wakeLock.release();
            } catch (Throwable ignored) {}
        }
        if (wifiLock != null) {
            try {
                if (wifiLock.isHeld()) wifiLock.release();
            } catch (Throwable ignored) {}
        }
    }

    private void shutdown() {
        playing = false;
        releaseLocks();
        try {
            if (session != null) {
                session.setActive(false);
                session.release();
                session = null;
            }
        } catch (Throwable ignored) {}
        try {
            if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE);
            else stopForeground(true);
        } catch (Throwable ignored) {}
        try {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.cancel(NOTICE);
        } catch (Throwable ignored) {}
        foreground = false;
        stopSelf();
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // The task (and therefore the WebView player) is gone; remove stale media controls.
        shutdown();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        playing = false;
        releaseLocks();
        try {
            if (session != null) {
                session.setActive(false);
                session.release();
                session = null;
            }
        } catch (Throwable ignored) {}
        try {
            artExecutor.shutdownNow();
        } catch (Throwable ignored) {}
        if (sInstance == this) sInstance = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
