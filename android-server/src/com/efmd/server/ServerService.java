package com.efmd.server;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;
import java.io.File;

public class ServerService extends Service {
    public static final String ACTION_STOP = "com.efmd.server.STOP";
    private static final String CHANNEL = "efmd_server";
    private static final int NOTICE = 1818;
    private static final String TAG = "EFMD-SERVER";
    private Thread worker;
    private volatile boolean running = false;

    @Override
    public void onCreate() {
        super.onCreate();
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "EFMD Server", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Local EFMD media server");
            nm.createNotificationChannel(channel);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopServer();
            return START_NOT_STICKY;
        }
        startInForeground("Starting EFMD server...");
        if (!running) {
            running = true;
            worker = new Thread(this::runNode, "efmd-node");
            worker.start();
        }
        return START_STICKY;
    }

    private void startInForeground(String text) {
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, CHANNEL)
                : new Notification.Builder(this);
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent openPi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Intent stop = new Intent(this, ServerService.class).setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(this, 1, stop, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        builder.setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentTitle("EFMD Server")
                .setContentText(text)
                .setOngoing(true)
                .setContentIntent(openPi)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop", stopPi);
        Notification notification = builder.build();
        if (Build.VERSION.SDK_INT >= 34) {
            // Android 15 enforces a 6-hour lifetime on dataSync foreground services.
            // A local archive server is meant to stay reachable all day, so use
            // the declared specialUse type (no timeout) on Android 14+.
            startForeground(NOTICE, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTICE, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(NOTICE, notification);
        }
    }

    private void runNode() {
        try {
            File project = new File(getFilesDir(), "nodejs-project");
            startInForeground("Extracting server files...");
            AssetExtractor.extract(this, project);
            startInForeground("Starting local media library...");
            Log.i(TAG, "Starting node in " + project);
            int code = NodeRunner.startNode(project.getAbsolutePath(), "main.cjs");
            Log.i(TAG, "Node exited: " + code);
        } catch (Throwable t) {
            Log.e(TAG, "Node failed", t);
        } finally {
            running = false;
            stopForeground(true);
            stopSelf();
        }
    }

    private void stopServer() {
        running = false;
        stopForeground(true);
        stopSelf();
        if (worker != null) worker.interrupt();
        android.os.Process.killProcess(android.os.Process.myPid());
    }

    @Override
    public void onDestroy() {
        running = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
