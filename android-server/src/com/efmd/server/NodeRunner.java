package com.efmd.server;

public final class NodeRunner {
    static {
        System.loadLibrary("node");
        System.loadLibrary("efmd_node");
    }

    private NodeRunner() {}

    public static native int startNode(String projectDir, String script);
    public static native String nodeVersion();
}
