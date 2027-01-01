package de.leselicht.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/**
 * Keeps reading while the screen is off: a media notification with play/pause and skip buttons,
 * lock-screen and headset controls (MediaSession), audio focus and a partial wake lock.
 */
public class PlaybackService extends Service {

    static final String ACTION_UPDATE = "de.leselicht.app.UPDATE";
    static final String ACTION_CMD = "de.leselicht.app.CMD";
    static final String CHANNEL = "vorlesen";

    /** Set by MainActivity; forwards a command ("play", "pause", "next", "prev") to the web app. */
    static volatile java.util.function.Consumer<String> commands;

    private MediaSession session;
    private PowerManager.WakeLock wake;
    private AudioManager audio;
    private AudioFocusRequest focus;
    private boolean playing = false;
    /** a phone call or another app interrupted the reading; it goes on by itself afterwards */
    private boolean resume = false;
    private boolean listening = false;
    /** headphones were pulled out or switched off: never go on through the loudspeaker */
    private final BroadcastReceiver noisy = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(i.getAction())) { resume = false; send("pause"); } }
    };
    private String title = "LeseLight";

    static void update(Context ctx, boolean playing, String title) {
        Intent i = new Intent(ctx, PlaybackService.class).setAction(ACTION_UPDATE)
                .putExtra("playing", playing).putExtra("title", title == null ? "" : title);
        try {
            if (playing) ctx.startForegroundService(i); else ctx.startService(i);
        } catch (Exception ignored) { }
    }

    static void end(Context ctx) {
        ctx.stopService(new Intent(ctx, PlaybackService.class));
        ctx.getSystemService(NotificationManager.class).cancel(1);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Vorlesen", NotificationManager.IMPORTANCE_LOW);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
        audio = getSystemService(AudioManager.class);
        session = new MediaSession(this, "LeseLight");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { send("play"); }
            @Override public void onPause() { resume = false; send("pause"); }
            @Override public void onStop() { resume = false; send("pause"); }
            @Override public void onSkipToNext() { send("next"); }
            @Override public void onSkipToPrevious() { send("prev"); }
        });
        session.setActive(true);
        PowerManager pm = getSystemService(PowerManager.class);
        wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "LeseLight:vorlesen");
        wake.setReferenceCounted(false);
    }

    private void send(String cmd) {
        java.util.function.Consumer<String> c = commands;
        if (c != null) c.accept(cmd);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_CMD.equals(action)) {
            String c = intent.getStringExtra("cmd");
            if ("pause".equals(c)) resume = false;
            if (commands != null) send(c);
            else { getSystemService(NotificationManager.class).cancel(1); stopSelf(); }   // the app itself is gone
            return START_NOT_STICKY;
        }
        if (ACTION_UPDATE.equals(action)) {
            playing = intent.getBooleanExtra("playing", false);
            String t = intent.getStringExtra("title");
            if (t != null && !t.isEmpty()) title = t;
        }
        Notification n = build();
        if (playing) {
            if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(1, n);
            wake.acquire(6 * 60 * 60 * 1000L);
            resume = false;
            requestFocus();
            listen(true);
        } else {
            getSystemService(NotificationManager.class).notify(1, n);
            // while a call interrupts, stay in the foreground: Android would not let the reading start again otherwise
            if (!resume) {
                stopForeground(STOP_FOREGROUND_DETACH);
                if (focus != null) audio.abandonAudioFocusRequest(focus);   // music that was playing before may go on
            }
            listen(false);
            if (wake.isHeld()) wake.release();
        }
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                        | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_STOP)
                .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f)
                .build());
        session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, "LeseLight liest vor")
                .build());
        return START_NOT_STICKY;
    }

    private void requestFocus() {
        if (focus == null) {
            focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                    .setOnAudioFocusChangeListener(change -> {
                        if (change == AudioManager.AUDIOFOCUS_LOSS) {
                            boolean waiting = resume;
                            resume = false;
                            send("pause");
                            if (waiting && !playing) stopForeground(STOP_FOREGROUND_DETACH);
                        }
                        else if (change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) { if (playing) resume = true; send("pause"); }
                        else if (change == AudioManager.AUDIOFOCUS_GAIN && resume) { resume = false; wake.acquire(15000); send("play"); }
                    })
                    .build();
        }
        audio.requestAudioFocus(focus);
    }

    private void listen(boolean on) {
        if (on == listening) return;
        listening = on;
        if (on) registerReceiver(noisy, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
        else unregisterReceiver(noisy);
    }

    private PendingIntent cmd(String c, int code) {
        Intent i = new Intent(this, PlaybackService.class).setAction(ACTION_CMD).putExtra("cmd", c);
        return PendingIntent.getService(this, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private Notification build() {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent content = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Action prev = new Notification.Action.Builder(Icon.createWithResource(this, android.R.drawable.ic_media_previous), "Zurück", cmd("prev", 1)).build();
        Notification.Action pp = playing
                ? new Notification.Action.Builder(Icon.createWithResource(this, android.R.drawable.ic_media_pause), "Pause", cmd("pause", 2)).build()
                : new Notification.Action.Builder(Icon.createWithResource(this, android.R.drawable.ic_media_play), "Weiter", cmd("play", 3)).build();
        Notification.Action next = new Notification.Action.Builder(Icon.createWithResource(this, android.R.drawable.ic_media_next), "Vor", cmd("next", 4)).build();
        return new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_fg)
                .setContentTitle(title)
                .setContentText(playing ? "LeseLight liest vor" : "Pausiert")
                .setContentIntent(content)
                .setOngoing(playing)
                .setShowWhen(false)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .addAction(prev).addAction(pp).addAction(next)
                .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2))
                .build();
    }

    @Override
    public void onDestroy() {
        listen(false);
        if (wake != null && wake.isHeld()) wake.release();
        if (focus != null) audio.abandonAudioFocusRequest(focus);
        if (session != null) session.release();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
