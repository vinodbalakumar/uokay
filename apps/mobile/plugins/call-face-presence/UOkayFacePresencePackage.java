package io.livekit.reactnative.webrtc;

import android.graphics.Bitmap;
import android.graphics.PointF;
import android.media.FaceDetector;
import android.os.SystemClock;
import com.facebook.react.BaseReactPackage;
import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.LifecycleEventListener;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.common.LifecycleState;
import com.facebook.react.module.model.ReactModuleInfo;
import com.facebook.react.module.model.ReactModuleInfoProvider;
import java.nio.ByteBuffer;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import livekit.org.webrtc.MediaStreamTrack;
import livekit.org.webrtc.VideoFrame;
import livekit.org.webrtc.VideoSink;
import livekit.org.webrtc.VideoTrack;

/** Observes already-authorized local and authenticated-room remote video only. */
public final class UOkayFacePresencePackage extends BaseReactPackage {
    private static final String NAME = "UOkayFacePresence";
    @Override public NativeModule getModule(String name, ReactApplicationContext reactContext) {
        return NAME.equals(name) ? new DetectorModule(reactContext) : null;
    }
    @Override public ReactModuleInfoProvider getReactModuleInfoProvider() {
        return () -> Collections.singletonMap(NAME, new ReactModuleInfo(NAME, NAME, false, false, false, false));
    }

    public static final class DetectorModule extends ReactContextBaseJavaModule implements LifecycleEventListener {
        private final ReactApplicationContext context;
        private final ExecutorService detectorQueue = Executors.newFixedThreadPool(2);
        private volatile boolean foreground;
        private volatile Pair current;
        DetectorModule(ReactApplicationContext context) {
            super(context);
            this.context = context;
            foreground = context.getLifecycleState() == LifecycleState.RESUMED;
            context.addLifecycleEventListener(this);
        }
        @Override public String getName() { return NAME; }
        @ReactMethod public void observe(String generation, String localId, String remoteId, double remotePcId, Promise result) {
            if (!foreground || context.getLifecycleState() != LifecycleState.RESUMED || generation.isEmpty() || remotePcId < 0 || remotePcId != (int) remotePcId) {
                result.resolve(false); return;
            }
            // Installed WebRTC package's worker owns track maps and sink lifecycle.
            ThreadUtils.runOnExecutor(() -> {
                try {
                    if (!foreground) { result.resolve(false); return; }
                    WebRTCModule webRtc = context.getNativeModule(WebRTCModule.class);
                    MediaStreamTrack local = webRtc == null ? null : webRtc.getTrack(-1, localId);
                    MediaStreamTrack remote = webRtc == null ? null : webRtc.getTrack((int) remotePcId, remoteId);
                    if (!(local instanceof VideoTrack) || !(remote instanceof VideoTrack) || local == remote) {
                        result.resolve(false); return;
                    }
                    if (current != null) current.close();
                    Pair pair = new Pair(generation, (VideoTrack) local, (VideoTrack) remote, detectorQueue);
                    current = pair;
                    if (!foreground) { pair.close(); current = null; result.resolve(false); return; }
                    pair.attach();
                    result.resolve(true);
                } catch (RuntimeException error) {
                    if (current != null) current.close();
                    current = null; result.resolve(false);
                }
            });
        }
        @ReactMethod public void samples(String generation, Promise result) {
            Pair pair = current;
            if (!foreground || pair == null || !pair.generation.equals(generation)) { result.resolve(null); return; }
            WritableMap values = Arguments.createMap();
            values.putMap("local", pair.local.sample());
            values.putMap("remote", pair.remote.sample());
            result.resolve(values);
        }
        @ReactMethod public void stop(String generation, Promise result) {
            ThreadUtils.runOnExecutor(() -> {
                Pair pair = current;
                if (pair != null && pair.generation.equals(generation)) {
                    pair.close(); current = null;
                }
                result.resolve(null);
            });
        }
        private void stopAll() {
            // Invalidate both observations synchronously, even while JS is suspended.
            foreground = false;
            Pair pair = current;
            if (pair != null) pair.invalidate();
            ThreadUtils.runOnExecutor(() -> {
                Pair pending = current;
                if (pending != null) { pending.close(); current = null; }
            });
        }
        @Override public void onHostResume() { foreground = true; }
        @Override public void onHostPause() { stopAll(); }
        @Override public void onHostDestroy() { stopAll(); }
        @Override public void invalidate() {
            context.removeLifecycleEventListener(this);
            stopAll();
            detectorQueue.shutdown(); // queued frame releases still run
            super.invalidate();
        }
    }

    private static final class Pair {
        final String generation;
        final VideoTrack localTrack, remoteTrack;
        final SampleSink local, remote;
        Pair(String generation, VideoTrack localTrack, VideoTrack remoteTrack, ExecutorService executor) {
            this.generation = generation; this.localTrack = localTrack; this.remoteTrack = remoteTrack;
            local = new SampleSink(executor); remote = new SampleSink(executor);
        }
        void attach() { localTrack.addSink(local); remoteTrack.addSink(remote); }
        void invalidate() { local.close(); remote.close(); }
        void close() {
            invalidate();
            try { localTrack.removeSink(local); } catch (RuntimeException ignored) {}
            try { remoteTrack.removeSink(remote); } catch (RuntimeException ignored) {}
        }
    }

    private static final class SampleSink implements VideoSink {
        private final ExecutorService executor;
        private boolean closed, pending, face;
        private long sampleAt = -1, lastAttempt = -1000;
        SampleSink(ExecutorService executor) { this.executor = executor; }
        @Override public synchronized void onFrame(VideoFrame frame) {
            long now = SystemClock.elapsedRealtime();
            if (closed || pending || now - lastAttempt < 333) return;
            lastAttempt = now; pending = true; frame.retain();
            try {
                executor.execute(() -> {
                    boolean detected = false;
                    try { detected = detect(frame); }
                    catch (RuntimeException ignored) { /* detection failure is absence */ }
                    finally {
                        frame.release();
                        synchronized (this) {
                            if (!closed) { face = detected; sampleAt = now; }
                            pending = false;
                        }
                    }
                });
            } catch (RuntimeException rejected) { frame.release(); pending = false; face = false; sampleAt = -1; }
        }
        synchronized WritableMap sample() {
            if (closed || sampleAt < 0) return null;
            WritableMap result = Arguments.createMap();
            result.putBoolean("facePresent", face);
            result.putDouble("ageMs", SystemClock.elapsedRealtime() - sampleAt);
            return result;
        }
        synchronized void close() { closed = true; face = false; sampleAt = -1; }
    }

    /** Frontal face detection only, using a small ephemeral luminance bitmap; no photo or landmarks leave this function. */
    private static boolean detect(VideoFrame frame) {
        VideoFrame.I420Buffer yuv = frame.getBuffer().toI420();
        if (yuv == null) return false;
        Bitmap bitmap = null;
        try {
            int sw = yuv.getWidth(), sh = yuv.getHeight(), rotation = frame.getRotation();
            int dw = rotation % 180 == 0 ? sw : sh, dh = rotation % 180 == 0 ? sh : sw;
            if (dw < 80 || dh < 80) return false;
            double scale = Math.min(1.0, 256.0 / Math.max(dw, dh));
            int width = ((int) (dw * scale)) & ~1, height = (int) (dh * scale);
            if (width < 64 || height < 64) return false;
            int[] pixels = new int[width * height];
            ByteBuffer plane = yuv.getDataY();
            int stride = yuv.getStrideY();
            for (int row = 0; row < height; row++) {
                int dy = row * dh / height;
                for (int column = 0; column < width; column++) {
                    int dx = column * dw / width;
                    int sx = dx, sy = dy;
                    if (rotation == 90) { sx = dy; sy = sh - 1 - dx; }
                    else if (rotation == 180) { sx = sw - 1 - dx; sy = sh - 1 - dy; }
                    else if (rotation == 270) { sx = sw - 1 - dy; sy = dx; }
                    int value = plane.get(sy * stride + sx) & 255;
                    pixels[row * width + column] = 0xff000000 | (value << 16) | (value << 8) | value;
                }
            }
            bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.RGB_565);
            bitmap.setPixels(pixels, 0, width, 0, 0, width, height);
            FaceDetector.Face[] faces = new FaceDetector.Face[1];
            int count = new FaceDetector(width, height, faces.length).findFaces(bitmap, faces);
            if (count < 1 || faces[0] == null || faces[0].confidence() < FaceDetector.Face.CONFIDENCE_THRESHOLD) return false;
            PointF midpoint = new PointF();
            faces[0].getMidPoint(midpoint);
            float eyes = faces[0].eyesDistance();
            return eyes >= width * 0.075f && midpoint.x > eyes && midpoint.x < width - eyes &&
                midpoint.y > eyes * 0.6f && midpoint.y < height - eyes;
        } finally {
            if (bitmap != null) bitmap.recycle();
            yuv.release();
        }
    }
}
