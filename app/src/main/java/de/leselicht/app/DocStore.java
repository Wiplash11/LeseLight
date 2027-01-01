package de.leselicht.app;

import android.content.Context;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;

/** The texts of the library as plain files. A text is written completely before it replaces an older one. */
final class DocStore {
    private DocStore() { }

    private static File file(Context c, String id) {
        File dir = new File(c.getFilesDir(), "texte");
        if (!dir.exists()) dir.mkdirs();
        return new File(dir, id.replaceAll("[^A-Za-z0-9_-]", "_") + ".txt");
    }

    /** @return empty when saved, otherwise the reason */
    static synchronized String put(Context c, String id, String text) {
        File f = file(c, id), tmp = new File(f.getPath() + ".neu");
        try {
            byte[] b = text.getBytes(StandardCharsets.UTF_8);
            try (FileOutputStream os = new FileOutputStream(tmp)) { os.write(b); os.getFD().sync(); }
            if (tmp.length() != b.length) throw new Exception("unvollständig");
            Files.move(tmp.toPath(), f.toPath(), StandardCopyOption.REPLACE_EXISTING);
            return "";
        } catch (Exception e) {
            tmp.delete();
            return String.valueOf(e.getMessage());
        }
    }

    /** @return the text, or null when there is none */
    static synchronized String get(Context c, String id) {
        try { File f = file(c, id); return f.exists() ? new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8) : null; }
        catch (Exception e) { return null; }
    }

    static synchronized void delete(Context c, String id) { file(c, id).delete(); }
}
