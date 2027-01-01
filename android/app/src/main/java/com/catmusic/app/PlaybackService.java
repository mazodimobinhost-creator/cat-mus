package com.catmusic.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import android.util.Base64;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ConcurrentLinkedQueue;

/**
 * Cat Music playback service.
 * - Keeps the process alive (and the WebView's audio playing) while the screen is off / app is in background.
 * - Owns a real Android MediaSession (framework android.media.session) with title, artist, artwork and
 *   transport controls, so the lock screen and the notification show the correct track and the
 *   prev / play-pause / next buttons work: those buttons queue actions that MainActivity forwards to the
 *   web app (window.__catMediaAction), and the web app pushes state back through window.__catNow().
 */
public class PlaybackService extends Service {
    public static final String ACTION_UPDATE = "com.catmusic.app.action.UPDATE";
    public static final String ACTION_TOGGLE = "com.catmusic.app.action.TOGGLE";
    public static final String ACTION_PREV = "com.catmusic.app.action.PREV";
    public static final String ACTION_NEXT = "com.catmusic.app.action.NEXT";
    public static final String ACTION_STOP = "com.catmusic.app.action.STOP";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_ARTIST = "artist";
    public static final String EXTRA_ART = "art";
    public static final String EXTRA_PLAYING = "playing";
    public static final String EXTRA_DURATION = "duration";
    public static final String EXTRA_POSITION = "position";
    private static final String CHANNEL_ID = "catmusic_playback";
    private static final int NOTIFICATION_ID = 41;
    private static final int REQ_TOGGLE = 1;
    private static final int REQ_PREV = 2;
    private static final int REQ_NEXT = 3;
    private static final int REQ_OPEN = 4;
    private static final int REQ_STOP = 5;

    // True while the foreground service is alive (read by MainActivity).
    public static volatile boolean RUNNING = false;

    // Actions queued for the WebView (polled by MainActivity).
    private static final ConcurrentLinkedQueue<String> PENDING = new ConcurrentLinkedQueue<>();

    public static String pollAction() {
        return PENDING.poll();
    }

    private static void enqueue(String action) {
        if (PENDING.size() < 8) PENDING.add(action);
    }

    private PowerManager.WakeLock wakeLock;
    private MediaSession session;
    private String title = "";
    private String artist = "";
    private String artUrl = "";
    private String loadedArtUrl = "";
    private Bitmap art;
    private boolean playing = false;
    private long duration = 0L;
    private long position = 0L;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        RUNNING = true;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm != null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, getString(R.string.channel_name), NotificationManager.IMPORTANCE_LOW);
            ch.setDescription(getString(R.string.channel_desc));
            ch.setShowBadge(false);
            ch.enableLights(false);
            ch.enableVibration(false);
            ch.setSound(null, null);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        }
        session = new MediaSession(this, "CatMusic");
        session.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
        session.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                PENDING.add("play");
            }

            @Override
            public void onPause() {
                PENDING.add("pause");
            }

            @Override
            public void onSkipToNext() {
                PENDING.add("next");
            }

            @Override
            public void onSkipToPrevious() {
                PENDING.add("prev");
            }

            @Override
            public void onStop() {
                PENDING.add("stop");
            }
        });
        session.setActive(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_TOGGLE.equals(action)) {
            enqueue("toggle");
            return START_NOT_STICKY;
        }
        if (ACTION_PREV.equals(action)) {
            enqueue("prev");
            return START_NOT_STICKY;
        }
        if (ACTION_NEXT.equals(action)) {
            enqueue("next");
            return START_NOT_STICKY;
        }
        if (ACTION_STOP.equals(action)) {
            enqueue("stop");
            releaseWakeLock();
            try {
                stopForeground(true);
            } catch (Exception ignored) {
            }
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_UPDATE.equals(action) && intent != null) {
            String t = intent.getStringExtra(EXTRA_TITLE);
            String a = intent.getStringExtra(EXTRA_ARTIST);
            String u = intent.getStringExtra(EXTRA_ART);
            if (t != null) title = t;
            if (a != null) artist = a;
            if (u != null) artUrl = u;
            playing = intent.getBooleanExtra(EXTRA_PLAYING, playing);
            duration = intent.getLongExtra(EXTRA_DURATION, duration);
            position = intent.getLongExtra(EXTRA_POSITION, position);
            if (title.isEmpty()) title = getString(R.string.app_name);
            updateSession();
            if (artUrl != null && !artUrl.isEmpty() && !artUrl.equals(loadedArtUrl)) {
                loadArtwork(artUrl);
            }
            Notification n = buildNotification();
            try {
                if (Build.VERSION.SDK_INT >= 29) {
                    startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
                } else {
                    startForeground(NOTIFICATION_ID, n);
                }
            } catch (Exception e) {
                // Notification permission missing or foreground start not allowed right now:
                // keep the service alive and retry on the next update.
                return START_NOT_STICKY;
            }
            holdWakeLock();
            return START_NOT_STICKY;
        }
        // Service restarted without extras: keep running only if we already have a track.
        return START_NOT_STICKY;
    }

    private void updateSession() {
        if (session == null) return;
        MediaMetadata.Builder md = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST, artist)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, Math.max(0L, duration));
        if (art != null) md.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, art);
        if (art != null) md.putBitmap(MediaMetadata.METADATA_KEY_ART, art);
        session.setMetadata(md.build());
        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_STOP;
        PlaybackState.Builder st = new PlaybackState.Builder()
                .setActions(actions)
                .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, Math.max(0L, position), playing ? 1f : 0f);
        session.setPlaybackState(st.build());
        session.setActive(true);
    }

    private void loadArtwork(final String url) {
        loadedArtUrl = url;
        new Thread(new Runnable() {
            @Override
            public void run() {
                Bitmap bmp = null;
                HttpURLConnection conn = null;
                if (url.startsWith("data:")) {
                    try {
                        int comma = url.indexOf(',');
                        if (comma > 0 && url.substring(0, comma).contains(";base64")) {
                            byte[] raw = Base64.decode(url.substring(comma + 1), Base64.DEFAULT);
                            bmp = BitmapFactory.decodeByteArray(raw, 0, raw.length);
                        }
                    } catch (Exception ignored) {
                    }
                    if (bmp == null) return;
                    art = bmp;
                    updateSession();
                    try {
                        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                        if (nm != null) nm.notify(NOTIFICATION_ID, buildNotification());
                    } catch (Exception ignored) {
                    }
                    return;
                }
                try {
                    URL u = new URL(url);
                    conn = (HttpURLConnection) u.openConnection();
                    conn.setConnectTimeout(8000);
                    conn.setReadTimeout(8000);
                    conn.setInstanceFollowRedirects(true);
                    InputStream in = conn.getInputStream();
                    bmp = BitmapFactory.decodeStream(in);
                    in.close();
                } catch (Exception ignored) {
                } finally {
                    if (conn != null) conn.disconnect();
                }
                if (bmp == null) return;
                art = bmp;
                updateSession();
                try {
                    NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                    if (nm != null) nm.notify(NOTIFICATION_ID, buildNotification());
                } catch (Exception ignored) {
                }
            }
        }).start();
    }

    private PendingIntent serviceIntent(int req, String action) {
        Intent i = new Intent(this, PlaybackService.class);
        i.setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getService(this, req, i, flags);
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int openFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) openFlags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent pi = PendingIntent.getActivity(this, REQ_OPEN, open, openFlags);

        Notification.Action prev = new Notification.Action.Builder(android.R.drawable.ic_media_previous, "Previous", serviceIntent(REQ_PREV, ACTION_PREV)).build();
        Notification.Action toggle = new Notification.Action.Builder(
                playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                playing ? "Pause" : "Play",
                serviceIntent(REQ_TOGGLE, ACTION_TOGGLE)).build();
        Notification.Action next = new Notification.Action.Builder(android.R.drawable.ic_media_next, "Next", serviceIntent(REQ_NEXT, ACTION_NEXT)).build();
        Notification.Action stop = new Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel, "Stop", serviceIntent(REQ_STOP, ACTION_STOP)).build();

        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        b.setContentTitle(title)
                .setContentText(artist)
                .setSmallIcon(R.drawable.ic_stat_cat)
                .setContentIntent(pi)
                .setDeleteIntent(serviceIntent(REQ_TOGGLE, ACTION_TOGGLE))
                .setOngoing(true)
                .setShowWhen(false)
                .setCategory(Notification.CATEGORY_TRANSPORT)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setColor(0xFF1DB954)
                .addAction(prev)
                .addAction(toggle)
                .addAction(next)
                .addAction(stop);
        if (art != null) {
            b.setLargeIcon(art);
        }
        if (session != null && session.getSessionToken() != null) {
            Notification.MediaStyle style = new Notification.MediaStyle()
                    .setMediaSession(session.getSessionToken())
                    .setShowActionsInCompactView(0, 1, 2);
            b.setStyle(style);
        }
        return b.build();
    }

    private void holdWakeLock() {
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "catmusic:playback");
                    wakeLock.setReferenceCounted(false);
                }
            }
            if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire();
        } catch (Exception ignored) {
        }
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        } catch (Exception ignored) {
        }
        wakeLock = null;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        stopForeground(true);
        stopSelf();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        RUNNING = false;
        releaseWakeLock();
        try {
            if (session != null) {
                session.setActive(false);
                session.release();
            }
        } catch (Exception ignored) {
        }
        super.onDestroy();
    }
}
