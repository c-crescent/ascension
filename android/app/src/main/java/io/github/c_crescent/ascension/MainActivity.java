package io.github.c_crescent.ascension;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

/** Shows the published game, sideways and full screen. The page keeps its own copy for when there is no connection. */
public class MainActivity extends Activity {
    private static final String GAME = "https://c-crescent.github.io/ascension/";
    /** After this long away, coming back loads the newest game. The page saves every move, so nothing is lost. */
    private static final long STALE_MS = 30 * 60 * 1000;
    /** Closes the window on top, and says whether there was one. */
    private static final String CLOSE_WINDOW = "(() => {"
            + "const top = [...document.querySelectorAll('dialog[open]')].at(-1);"
            + "if (top) top.requestClose ? top.requestClose() : top.close();"
            + "return Boolean(top); })()";
    private static final String NOT_LOADED = "<meta name=viewport content='width=device-width'>"
            + "<body style='background:#14181f;color:#e8e6e1;font:18px sans-serif;text-align:center;padding-top:30vh'>"
            + "<p>The game could not be loaded. The first start needs a connection.</p>"
            + "<p><a style='color:#e6bb62' href='" + GAME + "'>Try again</a></p>";

    private WebView web;
    private long leftAt;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);

        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.background));
        web.setWebViewClient(new Client());
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        // The table has exact sizes, so the phone's font size must not change them.
        settings.setTextZoom(100);
        settings.setUserAgentString(settings.getUserAgentString() + " AscensionApp/" + BuildConfig.VERSION_NAME);

        FrameLayout frame = new FrameLayout(this);
        frame.addView(web);
        // Keeps the game clear of the camera and the keyboard.
        frame.setOnApplyWindowInsetsListener((view, insets) -> {
            android.graphics.Insets edge = insets.getInsets(WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            view.setPadding(edge.left, edge.top, edge.right, edge.bottom);
            return WindowInsets.CONSUMED;
        });
        getWindow().setDecorFitsSystemWindows(false);
        setContentView(frame);
        web.loadUrl(GAME);
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        WindowInsetsController bars = getWindow().getInsetsController();
        if (!focused || bars == null) return;
        bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsets.Type.systemBars());
    }

    @Override
    protected void onStart() {
        super.onStart();
        web.onResume();
        if (leftAt > 0 && SystemClock.elapsedRealtime() - leftAt > STALE_MS) web.loadUrl(GAME);
    }

    @Override
    protected void onStop() {
        super.onStop();
        web.onPause();
        leftAt = SystemClock.elapsedRealtime();
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        ((FrameLayout) web.getParent()).removeView(web);
        web.destroy();
    }

    /** Back closes an open window first, then leaves the game. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript(CLOSE_WINDOW, closed -> {
            if (!"true".equals(closed)) moveTaskToBack(true);
        });
    }

    private class Client extends WebViewClient {
        /** Only the game opens here. Other links go to the browser. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri link = request.getUrl();
            if (link.toString().startsWith(GAME)) return false;
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, link));
            } catch (ActivityNotFoundException nothingOpensIt) {
                // Nothing on the phone opens this link, so it does nothing.
            }
            return true;
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) view.loadDataWithBaseURL(null, NOT_LOADED, "text/html", "utf-8", null);
        }

        /** Android can stop the page to free memory. Starting again continues the saved game. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            recreate();
            return true;
        }
    }
}
