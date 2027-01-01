package de.leselicht.app;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;

import com.k2fsa.sherpa.onnx.GeneratedAudio;
import com.k2fsa.sherpa.onnx.GenerationConfig;
import com.k2fsa.sherpa.onnx.OfflineTts;
import com.k2fsa.sherpa.onnx.OfflineTtsConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsSupertonicModelConfig;

import org.apache.commons.compress.archivers.tar.TarArchiveEntry;
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream;
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream;
import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Natural offline voices: Supertonic 3 (31 languages incl. German, 10 voices) running on the phone via sherpa-onnx.
 * The model is downloaded once (about 129 MB), after that reading needs no internet and no key.
 * Passages are synthesised a little ahead of playback and played gap-free through one AudioTrack.
 */
public class NeuralVoice {

    public interface Listener { void onEvent(JSONObject ev); }

    static final String MODEL = "sherpa-onnx-supertonic-3-tts-int8-2026-05-11";
    static final String URL_MODEL = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/" + MODEL + ".tar.bz2";
    static final long MODEL_BYTES = 128774318L;

    private final Context ctx;
    private volatile Listener listener;
    private final File dir;
    private volatile String state;
    private volatile int progress = 0;
    private volatile String error = "";
    private OfflineTts tts;
    private final Object ttsLock = new Object();
    private Session session;

    private static NeuralVoice only;

    /** One for the whole app: a second one would load the voices twice and disturb a running download. */
    static synchronized NeuralVoice get(Context ctx, Listener listener) {
        if (only == null) only = new NeuralVoice(ctx, listener); else only.listener = listener;
        return only;
    }

    private NeuralVoice(Context ctx, Listener listener) {
        this.ctx = ctx.getApplicationContext();
        this.listener = listener;
        this.dir = new File(this.ctx.getFilesDir(), "voices/" + MODEL);
        this.state = new File(dir, ".ok").exists() ? "ready" : "missing";
    }

    // ---------- model download ----------

    synchronized JSONObject status() {
        JSONObject o = new JSONObject();
        try { o.put("state", state); o.put("progress", progress); o.put("error", error); o.put("mb", MODEL_BYTES / 1000000); } catch (Exception ignored) { }
        return o;
    }

    private void emitStatus() {
        JSONObject o = status();
        try { o.put("t", "dl"); } catch (Exception ignored) { }
        listener.onEvent(o);
    }

    synchronized void download() {
        if ("ready".equals(state) || "downloading".equals(state) || "unpacking".equals(state)) { emitStatus(); return; }
        state = "downloading"; progress = 0; error = "";
        emitStatus();
        new Thread(() -> {
            File tmp = new File(ctx.getCacheDir(), MODEL + ".tar.bz2");
            boolean loaded = false;
            try {
                for (int go = 0; ; go++) {
                    try { fetch(tmp); break; }
                    catch (IOException e) {   // the connection broke: go on where it stopped
                        if (go >= 4) throw new Exception("Verbindung unterbrochen. Beim nächsten Mal geht es an dieser Stelle weiter");
                        Thread.sleep(2000L << go);
                    }
                }
                loaded = true;
                if (dir.getParentFile().getUsableSpace() < 180000000L && dir.getParentFile().exists()) throw new FullException();
                state = "unpacking"; progress = 0; emitStatus();
                File work = new File(dir.getParentFile(), MODEL + ".part");
                deleteTree(work);
                work.mkdirs();
                unpack(tmp, work);
                File inner = new File(work, MODEL);
                if (!new File(inner, "tts.json").exists()) throw new Exception("Modell unvollständig");
                deleteTree(dir);
                if (!inner.renameTo(dir)) throw new Exception("Konnte Stimmen nicht speichern");
                deleteTree(work);
                new File(dir, ".ok").createNewFile();
                tmp.delete();
                state = "ready"; progress = 100;
            } catch (Exception e) {
                state = "error"; error = String.valueOf(e.getMessage());
                // a half download stays and is continued next time, a damaged or finished one goes
                if (loaded && !(e instanceof FullException)) tmp.delete();
            }
            emitStatus();
        }, "nv-download").start();
    }

    private static class FullException extends Exception {
        FullException() { super("Zu wenig Speicherplatz. Bitte etwa 400 MB frei machen"); }
    }

    private void fetch(File out) throws Exception {
        long have = out.exists() ? out.length() : 0;
        HttpURLConnection c = (HttpURLConnection) new URL(URL_MODEL).openConnection();
        c.setInstanceFollowRedirects(true);
        c.setConnectTimeout(20000);
        c.setReadTimeout(60000);
        if (have > 0) c.setRequestProperty("Range", "bytes=" + have + "-");
        int code = c.getResponseCode();
        // GitHub redirects to its file host; follow by hand if the platform did not
        for (int i = 0; i < 5 && (code == 301 || code == 302 || code == 303 || code == 307 || code == 308); i++) {
            String loc = c.getHeaderField("Location");
            c.disconnect();
            c = (HttpURLConnection) new URL(loc).openConnection();
            c.setConnectTimeout(20000);
            c.setReadTimeout(60000);
            if (have > 0) c.setRequestProperty("Range", "bytes=" + have + "-");
            code = c.getResponseCode();
        }
        if (code == 416) {   // nothing left to fetch, or the file does not fit: start clean unless it is complete
            c.disconnect();
            if (have == MODEL_BYTES) return;
            out.delete();
            throw new IOException("neu beginnen");
        }
        if (code >= 500) throw new IOException("Server " + code);
        if (code != 200 && code != 206) throw new Exception("Download fehlgeschlagen (" + code + ")");
        boolean append = code == 206;
        if (!append) have = 0;
        long total = have + Math.max(0, c.getContentLengthLong());
        if (total <= have) total = MODEL_BYTES;
        if (out.getParentFile().getUsableSpace() < total - have + 20000000L) { c.disconnect(); throw new FullException(); }
        try (InputStream in = new BufferedInputStream(c.getInputStream()); OutputStream os = new FileOutputStream(out, append)) {
            byte[] buf = new byte[65536];
            int n; long done = have; int last = -1;
            while ((n = in.read(buf)) > 0) {
                os.write(buf, 0, n); done += n;
                int p = (int) (done * 100 / total);
                if (p != last) { last = p; progress = p; emitStatus(); }
            }
            if (done < total) throw new IOException("unvollständig");
        } finally { c.disconnect(); }
    }

    private void unpack(File tarBz2, File into) throws Exception {
        long total = tarBz2.length(), read = 0; int last = -1;
        try (FileInputStream fis = new FileInputStream(tarBz2);
             CountingStream cs = new CountingStream(new BufferedInputStream(fis));
             TarArchiveInputStream tar = new TarArchiveInputStream(new BZip2CompressorInputStream(cs))) {
            TarArchiveEntry e;
            byte[] buf = new byte[65536];
            String base = into.getCanonicalPath() + File.separator;
            while ((e = tar.getNextTarEntry()) != null) {
                File f = new File(into, e.getName());
                if (!f.getCanonicalPath().startsWith(base)) continue;
                if (e.isDirectory()) { f.mkdirs(); continue; }
                f.getParentFile().mkdirs();
                try (OutputStream os = new FileOutputStream(f)) {
                    int n;
                    while ((n = tar.read(buf)) > 0) {
                        os.write(buf, 0, n);
                        int p = (int) (cs.count * 100 / total);
                        if (p != last) { last = p; progress = p; emitStatus(); }
                    }
                }
            }
        }
    }

    private static class CountingStream extends java.io.FilterInputStream {
        volatile long count = 0;
        CountingStream(InputStream in) { super(in); }
        @Override public int read() throws java.io.IOException { int r = super.read(); if (r >= 0) count++; return r; }
        @Override public int read(byte[] b, int off, int len) throws java.io.IOException { int r = super.read(b, off, len); if (r > 0) count += r; return r; }
    }

    private static void deleteTree(File f) {
        if (f == null || !f.exists()) return;
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteTree(k);
        f.delete();
    }

    synchronized void deleteModel() {
        stop();
        synchronized (ttsLock) { if (tts != null) { tts.release(); tts = null; } }
        deleteTree(dir);
        state = "missing"; progress = 0;
        emitStatus();
    }

    // ---------- synthesis ----------

    private OfflineTts engine() {
        if (tts != null) return tts;
        String d = dir.getAbsolutePath() + "/";
        OfflineTtsSupertonicModelConfig st = new OfflineTtsSupertonicModelConfig();
        st.setDurationPredictor(d + "duration_predictor.int8.onnx");
        st.setTextEncoder(d + "text_encoder.int8.onnx");
        st.setVectorEstimator(d + "vector_estimator.int8.onnx");
        st.setVocoder(d + "vocoder.int8.onnx");
        st.setTtsJson(d + "tts.json");
        st.setUnicodeIndexer(d + "unicode_indexer.bin");
        st.setVoiceStyle(d + "voice.bin");
        OfflineTtsModelConfig mc = new OfflineTtsModelConfig();
        mc.setSupertonic(st);
        mc.setNumThreads(Math.max(2, Math.min(4, Runtime.getRuntime().availableProcessors() / 2)));
        mc.setDebug(false);
        mc.setProvider("cpu");
        OfflineTtsConfig cfg = new OfflineTtsConfig();
        cfg.setModel(mc);
        tts = new OfflineTts(null, cfg);
        return tts;
    }

    /** @return null when the reading was stopped while this passage waited for its turn */
    private float[] synth(Session s, Item it, int[] rateOut) {
        synchronized (ttsLock) {
            if (s.stopped) return null;
            OfflineTts t = engine();
            GenerationConfig g = new GenerationConfig();
            g.setSid(it.sid);
            g.setSpeed(it.speed / it.tone);   // shape() changes the length again when it changes the pitch
            g.setNumSteps(it.steps);
            Map<String, String> extra = new HashMap<>();
            extra.put("lang", it.lang);
            g.setExtra(extra);
            GeneratedAudio a = t.generateWithConfig(it.text, g);
            rateOut[0] = a.getSampleRate();
            return a.getSamples();
        }
    }

    // ---------- playback queue ----------

    static class Item {
        String id, text, lang = "de";
        int sid = 0, steps = 6, pauseMs = 0;
        float speed = 1f, tone = 1f, gain = 1f, tilt = 0f;
        volatile float[] audio;
        volatile int rate = 44100;
        volatile String fail;
    }

    private class Session {
        final List<Item> items = new ArrayList<>();
        volatile boolean stopped = false;
        volatile int playing = 0;
        AudioTrack track;
        /** seconds of speech that are ready but not yet started */
        double ahead(int upTo) {
            double sec = 0;
            for (int k = playing + 1; k < upTo && k < items.size(); k++) { float[] a = items.get(k).audio; if (a != null) sec += a.length / (double) items.get(k).rate; }
            return sec;
        }
    }

    private static List<Item> parse(String json) {
        List<Item> out = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(json);
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                Item it = new Item();
                it.id = o.optString("id");
                it.text = o.optString("text");
                it.lang = o.optString("lang", "de");
                it.sid = o.optInt("sid", 0);
                it.steps = o.optInt("steps", 6);
                it.speed = (float) o.optDouble("speed", 1.0);
                it.pauseMs = o.optInt("pause", 0);
                it.tone = Math.max(0.8f, Math.min(1.2f, (float) o.optDouble("tone", 1.0)));
                it.gain = Math.max(0.5f, Math.min(1.4f, (float) o.optDouble("gain", 1.0)));
                it.tilt = Math.max(-8f, Math.min(6f, (float) o.optDouble("tilt", 0.0)));
                if (!it.text.trim().isEmpty()) out.add(it);
            }
        } catch (Exception ignored) { }
        return out;
    }

    private void emit(String t, String id, Object... kv) {
        JSONObject o = new JSONObject();
        try {
            o.put("t", t);
            if (id != null) o.put("id", id);
            for (int i = 0; i + 1 < kv.length; i += 2) o.put(String.valueOf(kv[i]), kv[i + 1]);
        } catch (Exception ignored) { }
        listener.onEvent(o);
    }

    synchronized void play(String json) {
        stop();
        if (!"ready".equals(state)) { emit("err", null, "msg", "not_ready"); return; }
        Session s = new Session();
        s.items.addAll(parse(json));
        session = s;
        new Thread(() -> synthLoop(s), "nv-synth").start();
        new Thread(() -> playLoop(s), "nv-play").start();
    }

    synchronized void add(String json) {
        Session s = session;
        if (s == null || s.stopped) return;
        synchronized (s) { s.items.addAll(parse(json)); s.notifyAll(); }
    }

    synchronized void stop() {
        Session s = session;
        session = null;
        if (s == null) return;
        synchronized (s) { s.stopped = true; s.notifyAll(); }
        AudioTrack t = s.track;
        if (t != null) { try { t.pause(); t.flush(); } catch (Exception ignored) { } }
    }

    boolean isPlaying() { Session s = session; return s != null && !s.stopped; }

    private volatile int slow = 0;

    /**
     * Every recording comes with about half a second of silence at each end, and the voices differ in loudness.
     * Cut the silence down to a natural edge and bring all voices to the same level, so passages join smoothly.
     */
    static float[] polish(float[] a, int rate) {
        int win = Math.max(1, rate / 100), n = a.length / win;
        if (n < 8) return a;
        float[] e = new float[n];
        float max = 0;
        for (int i = 0; i < n; i++) {
            double q = 0;
            for (int k = i * win; k < (i + 1) * win; k++) q += a[k] * (double) a[k];
            e[i] = (float) Math.sqrt(q / win);
            if (e[i] > max) max = e[i];
        }
        if (max < 1e-4f) return a;
        float th = Math.max(0.0015f, max * 0.02f);
        int first = 0, last = n - 1;
        while (first < last && e[first] < th) first++;
        while (last > first && e[last] < th) last--;
        int from = Math.max(0, (first - 4) * win), to = Math.min(a.length, (last + 9) * win);
        double q = 0;
        int c = 0;
        float peak = 0;
        for (int i = first; i <= last; i++) if (e[i] > max * 0.1f) { q += e[i] * (double) e[i]; c++; }
        for (int i = from; i < to; i++) { float v = Math.abs(a[i]); if (v > peak) peak = v; }
        float gain = c == 0 ? 1f : (float) (0.085 / Math.sqrt(q / c));
        gain = Math.max(0.7f, Math.min(1.6f, gain));
        if (peak * gain > 0.96f) gain = 0.96f / peak;
        float[] out = new float[to - from];
        int fade = Math.min(out.length / 2, rate / 125);
        for (int i = 0; i < out.length; i++) {
            float g = gain;
            if (i < fade) g *= i / (float) fade;
            if (out.length - 1 - i < fade) g *= (out.length - 1 - i) / (float) fade;
            out[i] = a[from + i] * g;
        }
        return out;
    }

    /** Colours a recording: tone above 1 is higher, tilt in dB makes it brighter (+) or softer (-), gain is loudness. */
    static float[] shape(float[] a, int rate, float tone, float gain, float tilt) {
        if (a.length < 8 || (Math.abs(tone - 1f) < 0.003f && Math.abs(gain - 1f) < 0.01f && Math.abs(tilt) < 0.1f)) return a;
        int n = (int) ((a.length - 3) / tone);
        float[] out = new float[n];
        float k = (float) (1 - Math.exp(-2 * Math.PI * 2200 / rate)), low = 0, high = (float) Math.pow(10, tilt / 20), peak = 0;
        for (int j = 0; j < n; j++) {
            double x = j * (double) tone;
            int i = (int) x;
            float f = (float) (x - i), p0 = a[Math.max(0, i - 1)], p1 = a[i], p2 = a[i + 1], p3 = a[i + 2];
            float y = p1 + 0.5f * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
            low += k * (y - low);
            y = (low + (y - low) * high) * gain;
            out[j] = y;
            if (Math.abs(y) > peak) peak = Math.abs(y);
        }
        if (peak > 0.96f) { float g = 0.96f / peak; for (int j = 0; j < n; j++) out[j] *= g; }
        return out;
    }

    private void synthLoop(Session s) {
        int i = 0;
        while (true) {
            Item it;
            synchronized (s) {
                // keep a good stretch of speech ready (short lines of dialogue need more passages), but not the whole book
                while (!s.stopped && (i >= s.items.size() || (i > s.playing + 2 && s.ahead(i) > 40))) {
                    try { s.wait(300); } catch (InterruptedException e) { return; }
                }
                if (s.stopped) return;
                it = s.items.get(i);
            }
            try {
                int[] rate = new int[]{44100};
                long t0 = System.nanoTime();
                if (slow > 0) it.steps = Math.max(3, it.steps - slow);
                float[] a = synth(s, it, rate);
                if (s.stopped) return;
                if (a == null || a.length == 0) throw new Exception("leere Aufnahme");
                double took = (System.nanoTime() - t0) / 1e9, sec = a.length / (double) rate[0];
                // an older phone that can hardly keep up gets fewer refinement steps instead of gaps
                if (sec > 2) { if (took > sec * 0.85 && slow < 3) slow++; else if (took < sec * 0.35 && slow > 0) slow--; }
                a = shape(polish(a, rate[0]), rate[0], it.tone, it.gain, it.tilt);
                it.rate = rate[0];
                it.audio = a;
            } catch (Throwable e) {
                it.fail = String.valueOf(e.getMessage());
            }
            synchronized (s) { s.notifyAll(); }
            if (s.stopped) return;
            i++;
        }
    }

    private void playLoop(Session s) {
        AudioTrack track = null;
        int trackRate = 0;
        long written = 0;
        try {
            for (int i = 0; ; i++) {
                Item it;
                boolean done = false;
                synchronized (s) {
                    if (s.stopped) return;
                    if (i >= s.items.size()) { done = true; it = null; }
                    else {
                        it = s.items.get(i);
                        s.playing = i;
                        s.notifyAll();
                        while (!s.stopped && it.audio == null && it.fail == null) {
                            try { s.wait(200); } catch (InterruptedException e) { return; }
                        }
                    }
                }
                if (s.stopped) return;
                if (done) {
                    // let the last words finish before the track is closed
                    while (!s.stopped && track != null && head(track) < written - trackRate / 50) { try { Thread.sleep(40); } catch (InterruptedException e) { return; } }
                    if (!s.stopped) emit("done", null);
                    return;
                }
                if (it.fail != null) { emit("err", it.id, "msg", it.fail); return; }
                if (track == null || trackRate != it.rate) {
                    if (track != null) track.release();
                    trackRate = it.rate;
                    written = 0;
                    int min = AudioTrack.getMinBufferSize(trackRate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT);
                    track = new AudioTrack.Builder()
                            .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                            .setAudioFormat(new AudioFormat.Builder().setSampleRate(trackRate).setEncoding(AudioFormat.ENCODING_PCM_FLOAT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                            .setBufferSizeInBytes(Math.max(min, trackRate * 4 / 2))
                            .setTransferMode(AudioTrack.MODE_STREAM)
                            .build();
                    s.track = track;
                    track.play();
                }
                float[] a = it.audio;
                int padFrames = (int) ((long) Math.min(it.pauseMs, 3000) * trackRate / 1000);
                long start = written;
                boolean started = false;
                // sound first, then the pause, written straight on so nothing ever clicks or drops out
                float[] pad = new float[padFrames];
                long lastProg = 0;
                for (int part = 0; part < 2; part++) {
                    float[] src = part == 0 ? a : pad;
                    int off = 0;
                    while (off < src.length && !s.stopped) {
                        int w = track.write(src, off, Math.min(2048, src.length - off), AudioTrack.WRITE_BLOCKING);
                        if (w <= 0) break;
                        off += w;
                        written += w;
                        long played = head(track) - start;
                        if (!started && played >= 0) { started = true; emit("start", it.id, "dur", a.length / (double) trackRate); }
                        long now = System.currentTimeMillis();
                        if (started && now - lastProg > 200) { lastProg = now; emit("prog", it.id, "f", Math.max(0, Math.min(1.0, played / (double) a.length))); }
                    }
                }
                // stay with this passage until it has nearly been heard; the rest of the buffer bridges to the next one
                int lead = Math.min(trackRate / 5, padFrames + trackRate / 20);
                final long end = written;
                long lastHead = -1, since = System.currentTimeMillis();
                while (!s.stopped) {
                    long h = head(track), played = h - start, t = System.currentTimeMillis();
                    if (h != lastHead) { lastHead = h; since = t; }
                    else if (h < end && t - since > 180) {
                        // a player only starts once its buffer is full: a single short word needs silence behind it
                        int w = track.write(new float[trackRate / 10], 0, trackRate / 10, AudioTrack.WRITE_NON_BLOCKING);
                        if (w > 0) written += w;
                        else if (t - since > 5000) throw new Exception("Tonausgabe steht");
                    }
                    if (!started && played >= 0) { started = true; emit("start", it.id, "dur", a.length / (double) trackRate); }
                    if (h >= end - lead) break;
                    if (started) emit("prog", it.id, "f", Math.max(0, Math.min(1.0, played / (double) a.length)));
                    try { Thread.sleep(60); } catch (InterruptedException e) { return; }
                }
                if (s.stopped) return;
                if (!started) emit("start", it.id, "dur", a.length / (double) trackRate);
                emit("end", it.id);
                it.audio = null;
            }
        } catch (Throwable e) {
            if (!s.stopped) emit("err", null, "msg", String.valueOf(e.getMessage()));
        } finally {
            if (track != null) { try { track.pause(); track.flush(); track.release(); } catch (Exception ignored) { } }
        }
    }

    private static long head(AudioTrack t) { return t.getPlaybackHeadPosition() & 0xffffffffL; }
}
