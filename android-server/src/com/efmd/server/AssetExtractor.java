package com.efmd.server;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.res.AssetManager;
import java.io.FileInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

public final class AssetExtractor {
    private static final String PREFS = "efmd_server";
    private static final String KEY = "asset_version";
    private static final String PROJECT = "nodejs-project";
    // App-private server state that must survive an APK update. The bundled
    // nodejs-project.zip only contains code/public assets; everything else
    // (login accounts, API keys, installed themes/plugins and notes) lives in
    // the extracted working directory.
    private static final String[] PRESERVE = {
        "config.json", "security.json", "notes.json", "themes", "extensions", "data", "plugins"
    };

    private AssetExtractor() {}

    public static void extract(Context context, File target) throws Exception {
        long version = 1;
        try {
            PackageInfo info = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            version = info.lastUpdateTime;
        } catch (Exception ignored) {}
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (target.exists() && prefs.getLong(KEY, 0) == version) return;
        File workParent = target.getParentFile();
        File next = new File(workParent, PROJECT + ".next");
        File previous = new File(workParent, PROJECT + ".previous");
        delete(next);
        next.mkdirs();
        try {
            try (ZipInputStream zip = new ZipInputStream(context.getAssets().open("nodejs-project.zip"))) {
                ZipEntry entry;
                byte[] buffer = new byte[32768];
                while ((entry = zip.getNextEntry()) != null) {
                    String name = entry.getName().replace('\\', '/');
                    File out = new File(next, name);
                    if (entry.isDirectory()) {
                        out.mkdirs();
                    } else {
                        File parent = out.getParentFile();
                        if (parent != null) parent.mkdirs();
                        try (OutputStream os = new FileOutputStream(out)) {
                            int read;
                            while ((read = zip.read(buffer)) != -1) os.write(buffer, 0, read);
                        }
                    }
                    zip.closeEntry();
                }
            }
        } catch (Exception e) {
            copyDir(context.getAssets(), PROJECT, next);
        }
        if (target.exists()) {
            for (String name : PRESERVE) {
                File old = new File(target, name);
                if (old.exists()) copyExisting(old, new File(next, name));
            }
        }
        delete(previous);
        if (target.exists() && !target.renameTo(previous)) {
            throw new IOException("cannot stage previous project directory");
        }
        if (!next.renameTo(target)) {
            if (previous.exists()) previous.renameTo(target);
            throw new IOException("cannot activate extracted project directory");
        }
        delete(previous);
        prefs.edit().putLong(KEY, version).apply();
    }

    private static void copyExisting(File from, File to) throws IOException {
        if (from.isDirectory()) {
            if (!to.exists()) to.mkdirs();
            File[] children = from.listFiles();
            if (children != null) {
                for (File child : children) copyExisting(child, new File(to, child.getName()));
            }
            return;
        }
        File parent = to.getParentFile();
        if (parent != null) parent.mkdirs();
        try (InputStream in = new FileInputStream(from); OutputStream out = new FileOutputStream(to)) {
            byte[] buffer = new byte[32768];
            int read;
            while ((read = in.read(buffer)) != -1) out.write(buffer, 0, read);
        }
    }

    private static void copyDir(AssetManager assets, String from, File to) throws IOException {
        String[] children = assets.list(from);
        if (children == null || children.length == 0) {
            copyFile(assets, from, to);
            return;
        }
        if (!to.exists()) to.mkdirs();
        for (String child : children) {
            copyDir(assets, from + "/" + child, new File(to, child));
        }
    }

    private static void copyFile(AssetManager assets, String from, File to) throws IOException {
        File parent = to.getParentFile();
        if (parent != null) parent.mkdirs();
        try (InputStream in = assets.open(from); OutputStream out = new FileOutputStream(to)) {
            byte[] buffer = new byte[32768];
            int read;
            while ((read = in.read(buffer)) != -1) out.write(buffer, 0, read);
        }
    }

    private static void delete(File file) {
        if (file == null || !file.exists()) return;
        File[] children = file.listFiles();
        if (children != null) for (File child : children) delete(child);
        file.delete();
    }
}
