package com.catmusic.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Window;
import android.webkit.ConsoleMessage;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;
import org.json.JSONTokener;

/**
 * Cat Music for Android: a thin WebView shell around the bundled single-file web app
 * (assets/cat-music.html, served at https://appassets.androidplatform.net/assets/cat-music.html so
 * localStorage and IndexedDB work like on a normal web origin).
 */
public class MainActivity extends Activity {
    private static final String START_URL = "https://appassets.androidplatform.net/assets/cat-music.html";
    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_NOTIFICATIONS = 1002;
    private static final long POLL_MS = 1500L;
    private static final long EXIT_WINDOW_MS = 2000L;

    // Hardware back: close the top overlay, then step back in the app's own history.
    // Returns false when the app is on its start screen (nothing left to go back to).
    private static final String JS_BACK =
            "(function(){try{" +
            "var c=function(e){if(e){e.click();return true;}return false;};" +
            "var np=document.querySelector('.np .np-close');if(np)return c(np);" +
            "var q=document.querySelector('.queue-panel .queue-head .icon-btn');if(q)return c(q);" +
            "var m=document.querySelector('.modal-backdrop .modal-head .icon-btn');if(m)return c(m);" +
            "var b=document.querySelector('.topbar-nav .nav-round:not([disabled])');if(b)return c(b);" +
            "}catch(e){}return false;})()";

    // Reads the player state from the page. The web app exposes window.__catNow() with the real
    // current track (title, artist, artwork, playing, position, duration) for any engine
    // (HTML audio, hls.js relay, SoundCloud widget, YouTube). Fallback: the desktop player-bar labels.
    private static final String JS_STATE =
            "(function(){try{" +
            "if(window.__catNow){return window.__catNow();}" +
            "var a=document.querySelector('audio');" +
            "var p=!!(a&&!a.paused&&!a.ended);" +
            "var t=document.querySelector('.pb-title');var r=document.querySelector('.pb-artist');" +
            "return JSON.stringify({p:p,t:t?t.textContent.trim():'',a:r?r.textContent.trim():''});" +
            "}catch(e){return '';}})()";

    private static final String JS_MEDIA_ACTION_PREFIX = "(function(){try{if(window.__catMediaAction){window.__catMediaAction('";
    private static final String JS_MEDIA_ACTION_SUFFIX = "');}return true;}catch(e){return false;}})()";

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private long lastBackPress = 0L;
    private boolean serviceRunning = false;
    private boolean askedNotifForPlayback = false;
    private boolean lastPlaying = false;
    private String lastTitle = "";
    private String lastArtist = "";
    private String lastArt = "";
    private long lastPos = -100L;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable poller = new Runnable() {
        @Override
        public void run() {
            drainMediaActions();
            pollState();
            handler.postDelayed(this, POLL_MS);
        }
    };

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFF000000);
        webView = new WebView(this);
        webView.setBackgroundColor(0xFF000000);
        root.addView(webView, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("appassets.androidplatform.net".equals(uri.getHost())) return false;
                // Links to other sites (for example the YouTube search opened by the video button) go to the system browser.
                openExternally(uri);
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("audio/*");
                String[] accept = params.getAcceptTypes();
                if (accept != null && accept.length == 1 && accept[0] != null && accept[0].startsWith("audio/")) {
                    intent.setType(accept[0]);
                }
                if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                }
                try {
                    startActivityForResult(Intent.createChooser(intent, getString(R.string.pick_audio)), REQ_FILE_CHOOSER);
                } catch (Exception e) {
                    filePathCallback = null;
                    if (callback != null) callback.onReceiveValue(null);
                    return false;
                }
                return true;
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                return true;
            }
        });

        askNotificationPermission();

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            String url = START_URL;
            // Server URL baked in at build time (-PCAT_SERVER_URL=...) -> single build ?api= override.
            if (BuildConfig.CAT_SERVER_URL != null && !BuildConfig.CAT_SERVER_URL.isEmpty()) {
                url += "?api=" + Uri.encode(BuildConfig.CAT_SERVER_URL);
            }
            // Relay base URL baked in at build time (-PCAT_RELAY_URL=...) -> ?relay= override.
            if (BuildConfig.CAT_RELAY_URL != null && !BuildConfig.CAT_RELAY_URL.isEmpty()) {
                url += (url.contains("?") ? "&" : "?") + "relay=" + Uri.encode(BuildConfig.CAT_RELAY_URL);
            }
            webView.loadUrl(url);
        }
        handler.postDelayed(poller, POLL_MS);
    }

    private void openExternally(Uri uri) {
        String scheme = uri.getScheme();
        if (!"http".equals(scheme) && !"https".equals(scheme)) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {
        }
    }

    private void askNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, REQ_NOTIFICATIONS);
        }
    }

    // ---- playback state -> foreground service + notification ----

    private void pollState() {
        if (webView == null) return;
        webView.evaluateJavascript(JS_STATE, this::handleState);
    }

    private void drainMediaActions() {
        if (webView == null) return;
        String act;
        while ((act = PlaybackService.pollAction()) != null) {
            String js = JS_MEDIA_ACTION_PREFIX + act + JS_MEDIA_ACTION_SUFFIX;
            webView.evaluateJavascript(js, null);
        }
    }

    private void handleState(String raw) {
        if (raw == null) return;
        try {
            Object first = new JSONTokener(raw).nextValue();
            if (!(first instanceof String)) return;
            String json = (String) first;
            if (json.isEmpty()) return;
            JSONObject o = new JSONObject(json);
            boolean playing = o.optBoolean("p", false);
            String title = o.optString("t", "");
            String artist = o.optString("a", "");
            String art = o.optString("art", "");
            long duration = o.optLong("d", 0);
            long position = o.optLong("pos", 0);
            boolean hasTrack = title != null && !title.isEmpty();
            if (playing && hasTrack && !askedNotifForPlayback && Build.VERSION.SDK_INT >= 33
                    && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                askedNotifForPlayback = true;
                askNotificationPermission();
            }
            if (!PlaybackService.RUNNING) serviceRunning = false;
            if (hasTrack) {
                boolean changed = !serviceRunning || playing != lastPlaying || !title.equals(lastTitle) || !artist.equals(lastArtist) || !art.equals(lastArt) || Math.abs(position - lastPos) >= 5;
                if (changed) {
                    startPlayback(title, artist, art, playing, duration, position);
                }
            } else if (serviceRunning) {
                stopPlayback();
            }
            lastPlaying = playing;
            lastTitle = title;
            lastArtist = artist;
            lastArt = art;
            lastPos = position;
        } catch (Exception ignored) {
        }
    }

    private void startPlayback(String title, String artist, String art, boolean playing, long duration, long position) {
        Intent i = new Intent(this, PlaybackService.class);
        i.setAction(PlaybackService.ACTION_UPDATE);
        i.putExtra(PlaybackService.EXTRA_TITLE, title);
        i.putExtra(PlaybackService.EXTRA_ARTIST, artist);
        i.putExtra(PlaybackService.EXTRA_ART, art == null ? "" : art);
        i.putExtra(PlaybackService.EXTRA_PLAYING, playing);
        i.putExtra(PlaybackService.EXTRA_DURATION, duration);
        i.putExtra(PlaybackService.EXTRA_POSITION, position);
        try {
            if (PlaybackService.RUNNING || serviceRunning) {
                // The foreground service is already alive: plain startService is always allowed.
                startService(i);
            } else if (Build.VERSION.SDK_INT >= 26) {
                startForegroundService(i);
                serviceRunning = true;
            } else {
                startService(i);
                serviceRunning = true;
            }
        } catch (Exception ignored) {
            // Android 12+ can refuse a foreground-service start from the background.
            // serviceRunning stays false and the next poll retries.
        }
    }

    private void stopPlayback() {
        try {
            stopService(new Intent(this, PlaybackService.class));
        } catch (Exception ignored) {
        }
        serviceRunning = false;
    }

    // ---- file picker for the web app's "add local file" button ----

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE_CHOOSER) {
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    results = new Uri[n];
                    for (int k = 0; k < n; k++) {
                        results[k] = data.getClipData().getItemAt(k).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    // ---- hardware back ----

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(JS_BACK, value -> {
            if ("true".equals(value)) return; // the app handled it (overlay closed or went back one step)
            long now = System.currentTimeMillis();
            if (now - lastBackPress < EXIT_WINDOW_MS) {
                finish();
            } else {
                lastBackPress = now;
                Toast.makeText(MainActivity.this, R.string.press_again_exit, Toast.LENGTH_SHORT).show();
            }
        });
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        if (webView != null) webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(poller);
        if (isFinishing()) stopPlayback();
        if (webView != null) {
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
