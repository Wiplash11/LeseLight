package de.leselicht.app;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Point;
import android.util.Base64;

import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import org.json.JSONArray;
import org.json.JSONObject;

/** Reads the text in a photo or scanned page on the phone itself (ML Kit, bundled model): no internet, no key. */
final class Ocr {
    private Ocr() { }

    interface Done { void result(String json, String error); }

    private static TextRecognizer client;

    private static synchronized TextRecognizer client() {
        if (client == null) client = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        return client;
    }

    static void run(String jpegBase64, Done done) {
        new Thread(() -> {
            try {
                byte[] b = Base64.decode(jpegBase64, Base64.DEFAULT);
                Bitmap bmp = BitmapFactory.decodeByteArray(b, 0, b.length);
                if (bmp == null) { done.result(null, "Bild nicht lesbar"); return; }
                client().process(InputImage.fromBitmap(bmp, 0))
                        .addOnSuccessListener(t -> { try { done.result(lines(t, bmp.getWidth(), bmp.getHeight()), null); } catch (Exception e) { done.result(null, String.valueOf(e.getMessage())); } })
                        .addOnFailureListener(e -> done.result(null, String.valueOf(e.getMessage())));
            } catch (Throwable e) {
                done.result(null, String.valueOf(e.getMessage()));
            }
        }, "ocr").start();
    }

    private static double dist(Point a, Point b) { return Math.hypot(a.x - b.x, a.y - b.y); }

    private static String lines(Text t, int w, int h) throws Exception {
        JSONArray out = new JSONArray();
        for (Text.TextBlock bl : t.getTextBlocks()) for (Text.Line l : bl.getLines()) {
            Point[] p = l.getCornerPoints();
            if (p == null || p.length < 4) continue;
            out.put(new JSONObject().put("text", l.getText())
                    .put("cx", (p[0].x + p[1].x + p[2].x + p[3].x) / 4.0).put("cy", (p[0].y + p[1].y + p[2].y + p[3].y) / 4.0)
                    .put("w", dist(p[0], p[1])).put("h", dist(p[0], p[3]))
                    .put("a", Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x)));
        }
        return new JSONObject().put("w", w).put("h", h).put("lines", out).toString();
    }
}
