package com.xuzih.suichoutiku;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CharsetDecoder;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/**
 * 组卷宝 · Android 壳
 * WebView 加载内置离线前端（assets/www），并提供文件读取、保存、剪贴板与系统栏适配桥接。
 */
public class MainActivity extends Activity {
    private static final String TAG = "Zujuanbao";
    private static final String START_URL = "file:///android_asset/www/index.html";
    // 沿用旧 SharedPreferences 文件名，覆盖升级后保留已选主题
    private static final String PREFS = "suichou_prefs";
    private static final String KEY_DARK = "dark_theme";
    private static final int REQ_PICK_FILE = 4101;
    private static final int REQ_LEGACY_STORAGE = 4102;
    private static final long MAX_FILE_BYTES = 8L * 1024 * 1024; // 8 MB（题库文本与 PDF 共用）
    private static final String LIGHT_BAR_BG = "#F5F0E6";
    private static final String DARK_BAR_BG = "#131817";
    private static final String SPLASH_BG = "#071A34";
    private static final String EXPORT_FOLDER = "组卷宝";

    private WebView webView;
    private boolean pageReady = false;
    private String pendingPickMode = "import";
    private boolean backPending = false;
    private int backToken = 0;
    private boolean splashActive = true;
    private boolean lastDarkTheme = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        final boolean dark = getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(KEY_DARK, false);
        lastDarkTheme = dark;
        getWindow().setBackgroundDrawable(new ColorDrawable(Color.parseColor(SPLASH_BG)));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor(SPLASH_BG));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);

        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setAllowFileAccess(true);
        ws.setAllowContentAccess(true);
        ws.setAllowFileAccessFromFileURLs(true);
        ws.setAllowUniversalAccessFromFileURLs(true);
        ws.setLoadsImagesAutomatically(true);
        ws.setBlockNetworkImage(false);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        ws.setSupportZoom(false);
        ws.setBuiltInZoomControls(false);
        ws.setDisplayZoomControls(false);
        ws.setTextZoom(100);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);
        ws.setUserAgentString(ws.getUserAgentString() + " Zujuanbao/2.5.0");

        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return true;
                String scheme = uri.getScheme();
                if ("file".equals(scheme)) {
                    return uri.toString().indexOf("file:///android_asset/") != 0;
                }
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception e) {
                        Toast.makeText(MainActivity.this, "无法打开链接", Toast.LENGTH_SHORT).show();
                    }
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageReady = true;
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage cm) {
                Log.d(TAG, "[web] " + cm.message() + " @" + cm.lineNumber() + " " + cm.sourceId());
                return true;
            }
        });

        setContentView(webView);
        applySplashBars();
        requestLegacyStorageIfNeeded();
        webView.loadUrl(START_URL);
    }

    /* ============================================================
       系统栏：启动阶段使用深蓝启动背景，启动完成后跟随页面主题
       ============================================================ */
    @SuppressLint("DeprecatedMethod")
    private void applySplashBars() {
        applyBarColors(SPLASH_BG, false);
    }

    @SuppressLint("DeprecatedMethod")
    private void applySystemBars(boolean dark) {
        applyBarColors(dark ? DARK_BAR_BG : LIGHT_BAR_BG, !dark);
    }

    @SuppressLint("DeprecatedMethod")
    private void applyBarColors(String bgColor, boolean lightIcons) {
        Window window = getWindow();
        int color = Color.parseColor(bgColor);
        window.setStatusBarColor(color);
        window.setNavigationBarColor(color);
        View decor = window.getDecorView();
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = window.getInsetsController();
            if (controller != null) {
                int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    mask |= WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                }
                controller.setSystemBarsAppearance(lightIcons ? mask : 0, mask);
            }
        } else {
            int flags = decor.getSystemUiVisibility();
            flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            if (lightIcons) {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                }
            }
            decor.setSystemUiVisibility(flags);
        }
    }

    private void requestLegacyStorageIfNeeded() {
        if (Build.VERSION.SDK_INT <= 28 &&
                checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_LEGACY_STORAGE);
        }
    }

    /* ============================================================
       文件选择
       ============================================================ */
    private void launchPicker(String mode) {
        pendingPickMode = "backup".equals(mode) ? "backup"
                : ("import-q".equals(mode) ? "import-q" : ("import-a".equals(mode) ? "import-a" : "import"));
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            String title = "backup".equals(pendingPickMode) ? "选择备份文件"
                    : ("import-q".equals(pendingPickMode) ? "选择题目文件"
                    : ("import-a".equals(pendingPickMode) ? "选择答案文件" : "选择题库文件"));
            startActivityForResult(Intent.createChooser(intent, title), REQ_PICK_FILE);
        } catch (Exception e) {
            postPickError(pendingPickMode, "无法打开系统文件选择器：" + safeMsg(e));
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_PICK_FILE) return;
        final String mode = pendingPickMode;
        pendingPickMode = "import";
        if (resultCode != RESULT_OK || data == null || data.getData() == null) return; // 用户取消
        final Uri uri = data.getData();
        Thread reader = new Thread(new Runnable() {
            @Override
            public void run() {
                readPickedFile(mode, uri);
            }
        }, "zujuanbao-file-reader");
        reader.setDaemon(true);
        reader.start();
    }

    private static boolean isPdfFile(String name, byte[] bytes) {
        if (name != null && name.toLowerCase(Locale.ROOT).endsWith(".pdf")) return true;
        if (bytes == null || bytes.length < 5) return false;
        int lim = Math.min(bytes.length - 5, 1024);
        for (int i = 0; i <= lim; i++) {
            if (bytes[i] == '%' && bytes[i + 1] == 'P' && bytes[i + 2] == 'D' && bytes[i + 3] == 'F' && bytes[i + 4] == '-') {
                return true;
            }
        }
        return false;
    }

    private void readPickedFile(String mode, Uri uri) {
        String name = queryDisplayName(uri, "已选文件");
        try {
            byte[] bytes = readLimited(uri, MAX_FILE_BYTES);
            if (bytes == null) {
                postPickError(mode, "文件超过 8 MB，无法读取。请拆分题库，或复制文字后使用“粘贴内容”。");
                return;
            }
            // PDF 不走文本解码：以 base64 把原始字节交给前端 pdf.js 离线提取文字
            if ("import".equals(mode) && isPdfFile(name, bytes)) {
                String b64 = Base64.encodeToString(bytes, Base64.NO_WRAP);
                postPickedPdf(mode, name, b64);
                return;
            }
            String text = decodeText(bytes);
            postPicked(mode, name, text);
        } catch (Exception e) {
            Log.w(TAG, "read picked file failed", e);
            postPickError(mode, "读取文件失败：" + safeMsg(e));
        }
    }

    private byte[] readLimited(Uri uri, long limit) throws IOException {
        InputStream in = getContentResolver().openInputStream(uri);
        if (in == null) throw new IOException("无法打开文件");
        try {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            long total = 0;
            int r;
            while ((r = in.read(buf)) != -1) {
                total += r;
                if (total > limit) return null;
                bos.write(buf, 0, r);
            }
            return bos.toByteArray();
        } finally {
            try { in.close(); } catch (IOException ignored) { /* ignore */ }
        }
    }

    private static String decodeText(byte[] bytes) {
        if (bytes == null || bytes.length == 0) return "";
        if (bytes.length >= 2) {
            int b0 = bytes[0] & 0xFF;
            int b1 = bytes[1] & 0xFF;
            if (b0 == 0xFF && b1 == 0xFE) {
                return stripBom(new String(bytes, 2, bytes.length - 2, StandardCharsets.UTF_16LE));
            }
            if (b0 == 0xFE && b1 == 0xFF) {
                return stripBom(new String(bytes, 2, bytes.length - 2, StandardCharsets.UTF_16BE));
            }
        }
        int offset = 0;
        if (bytes.length >= 3 && (bytes[0] & 0xFF) == 0xEF && (bytes[1] & 0xFF) == 0xBB && (bytes[2] & 0xFF) == 0xBF) {
            offset = 3;
        }
        byte[] body = offset == 0 ? bytes : Arrays.copyOfRange(bytes, offset, bytes.length);
        try {
            CharsetDecoder decoder = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT);
            return stripBom(decoder.decode(ByteBuffer.wrap(body)).toString());
        } catch (CharacterCodingException e) {
            try {
                return stripBom(new String(body, Charset.forName("GB18030")));
            } catch (Exception ignored) {
                return new String(body, StandardCharsets.UTF_8);
            }
        }
    }

    private static String stripBom(String s) {
        if (s == null) return "";
        if (!s.isEmpty() && s.charAt(0) == '\uFEFF') return s.substring(1);
        return s;
    }

    private String queryDisplayName(Uri uri, String fallback) {
        String result = null;
        Cursor c = null;
        try {
            c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null);
            if (c != null && c.moveToFirst()) {
                int idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String n = c.getString(idx);
                    if (n != null && !n.trim().isEmpty()) result = n;
                }
            }
        } catch (Exception ignored) {
            // 某些文档提供方不支持查询显示名，回退到路径末段
        } finally {
            if (c != null) {
                try { c.close(); } catch (Exception ignored) { /* ignore */ }
            }
        }
        if (result != null) return result;
        String last = uri.getLastPathSegment();
        if (last == null || last.isEmpty()) return fallback;
        int slash = last.lastIndexOf('/');
        if (slash >= 0 && slash < last.length() - 1) last = last.substring(slash + 1);
        try {
            return Uri.decode(last);
        } catch (Exception e) {
            return last;
        }
    }

    private void postPicked(String mode, String name, String text) {
        final String js = "(function(){try{if(window.__onFilePicked){window.__onFilePicked("
                + JSONObject.quote(mode) + "," + JSONObject.quote(name) + "," + quoteForJs(text)
                + ");return 'ok';}return 'no-hook';}catch(e){return 'err:'+e;}})()";
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView != null) webView.evaluateJavascript(js, null);
            }
        });
    }

    private void postPickedPdf(String mode, String name, String base64) {
        final String js = "(function(){try{if(window.__onPdfPicked){window.__onPdfPicked("
                + JSONObject.quote(mode) + "," + JSONObject.quote(name) + "," + JSONObject.quote(base64)
                + ");return 'ok';}return 'no-hook';}catch(e){return 'err:'+e;}})()";
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView != null) webView.evaluateJavascript(js, null);
            }
        });
    }

    private void postPickError(String mode, String message) {
        final String js = "(function(){try{if(window.__onFilePickError){window.__onFilePickError("
                + JSONObject.quote(mode) + "," + JSONObject.quote(message) + ");return 'ok';}return 'no-hook';}catch(e){return 'err:'+e;}})()";
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView != null) webView.evaluateJavascript(js, null);
            }
        });
    }

    /** JSON 字符串字面量，额外转义旧版 WebView 可能不接受的 U+2028 / U+2029 */
    private static String quoteForJs(String s) {
        String q = JSONObject.quote(s == null ? "" : s);
        return q.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
    }

    /* ============================================================
       导出文件到“下载/组卷宝”
       ============================================================ */
    private static String sanitizeFilename(String name) {
        String s = name == null ? "" : name;
        s = s.replaceAll("[\\\\/:*?\"<>|\\r\\n]+", "_").trim();
        if (s.length() > 70) s = s.substring(0, 70);
        if (s.isEmpty() || ".".equals(s) || "..".equals(s)) s = "组卷宝导出.txt";
        return s;
    }

    private String saveFileInternal(String filename, String mime, String content) {
        String safeName = sanitizeFilename(filename);
        String mimeType = (mime == null || mime.trim().isEmpty()) ? "text/plain" : mime.trim();
        byte[] data = (content == null ? "" : content).getBytes(StandardCharsets.UTF_8);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                return saveWithMediaStore(safeName, mimeType, data);
            }
            return saveLegacy(safeName, data);
        } catch (Exception e) {
            Log.w(TAG, "save file failed", e);
            return "保存失败：" + safeMsg(e);
        }
    }

    private String saveWithMediaStore(String safeName, String mimeType, byte[] data) {
        ContentResolver resolver = getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
        values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + EXPORT_FOLDER);
        values.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri collection = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
        Uri item = resolver.insert(collection, values);
        if (item == null) return "保存失败：无法在“下载”目录创建文件";
        try {
            OutputStream os = resolver.openOutputStream(item);
            if (os == null) throw new IOException("无法打开输出流");
            try {
                os.write(data);
                os.flush();
            } finally {
                os.close();
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(item, done, null, null);
        } catch (Exception e) {
            try { resolver.delete(item, null, null); } catch (Exception ignored) { /* ignore */ }
            return "保存失败：" + safeMsg(e);
        }
        String actual = queryDisplayName(item, safeName);
        return "已保存到 下载/" + EXPORT_FOLDER + "/" + actual;
    }

    private String saveLegacy(String safeName, byte[] data) {
        File publicDir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), EXPORT_FOLDER);
        try {
            if (!publicDir.exists() && !publicDir.mkdirs()) throw new IOException("无法创建下载目录");
            File out = uniqueFile(publicDir, safeName);
            writeBytes(out, data);
            return "已保存到 下载/" + EXPORT_FOLDER + "/" + out.getName();
        } catch (Exception publicErr) {
            try {
                File ext = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (ext == null) ext = getFilesDir();
                File appDir = new File(ext, EXPORT_FOLDER);
                if (!appDir.exists() && !appDir.mkdirs()) throw new IOException("无法创建应用目录");
                File out = uniqueFile(appDir, safeName);
                writeBytes(out, data);
                return "已保存到应用目录：" + out.getAbsolutePath();
            } catch (Exception e) {
                return "保存失败：" + safeMsg(e);
            }
        }
    }

    private static File uniqueFile(File dir, String name) {
        File f = new File(dir, name);
        if (!f.exists()) return f;
        String base = name;
        String ext = "";
        int dot = name.lastIndexOf('.');
        if (dot > 0) {
            base = name.substring(0, dot);
            ext = name.substring(dot);
        }
        for (int i = 1; i < 1000; i++) {
            File cand = new File(dir, base + " (" + i + ")" + ext);
            if (!cand.exists()) return cand;
        }
        return new File(dir, base + "_" + System.currentTimeMillis() + ext);
    }

    private static void writeBytes(File out, byte[] data) throws IOException {
        FileOutputStream fos = new FileOutputStream(out);
        try {
            fos.write(data);
            fos.flush();
        } finally {
            fos.close();
        }
    }

    /* ============================================================
       主页线程同步调用
       ============================================================ */
    private String callOnUi(final Callable<String> task) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            try {
                return task.call();
            } catch (Exception e) {
                return "操作失败：" + safeMsg(e);
            }
        }
        final AtomicReference<String> result = new AtomicReference<String>("");
        final CountDownLatch latch = new CountDownLatch(1);
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    result.set(task.call());
                } catch (Exception e) {
                    result.set("操作失败：" + safeMsg(e));
                } finally {
                    latch.countDown();
                }
            }
        });
        try {
            if (!latch.await(5, TimeUnit.SECONDS)) return "操作失败：等待系统响应超时";
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return "操作失败：操作被中断";
        }
        String r = result.get();
        return r == null ? "" : r;
    }

    private static String safeMsg(Throwable t) {
        if (t == null) return "未知错误";
        String m = t.getMessage();
        return (m == null || m.trim().isEmpty()) ? t.getClass().getSimpleName() : m;
    }

    /* ============================================================
       JS Bridge
       ============================================================ */
    private class Bridge {
        @JavascriptInterface
        public void pickFile(final String mode) {
            final String m = "backup".equals(mode) ? "backup"
                    : ("import-q".equals(mode) ? "import-q" : ("import-a".equals(mode) ? "import-a" : "import"));
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    launchPicker(m);
                }
            });
        }

        @JavascriptInterface
        public void copyText(final String text) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                        if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("组卷宝", text == null ? "" : text));
                    } catch (Exception e) {
                        Log.w(TAG, "copyText failed", e);
                    }
                }
            });
        }

        @JavascriptInterface
        public String readClipboard() {
            return callOnUi(new Callable<String>() {
                @Override
                public String call() {
                    try {
                        ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                        if (cm == null || !cm.hasPrimaryClip()) return "";
                        ClipData clip = cm.getPrimaryClip();
                        if (clip == null) return "";
                        StringBuilder sb = new StringBuilder();
                        for (int i = 0; i < clip.getItemCount(); i++) {
                            CharSequence cs = clip.getItemAt(i).coerceToText(MainActivity.this);
                            if (cs != null) {
                                if (sb.length() > 0) sb.append('\n');
                                sb.append(cs);
                            }
                        }
                        return sb.toString();
                    } catch (Exception e) {
                        Log.w(TAG, "readClipboard failed", e);
                        return "";
                    }
                }
            });
        }

        @JavascriptInterface
        public String saveFile(final String filename, final String mime, final String content) {
            return callOnUi(new Callable<String>() {
                @Override
                public String call() {
                    return saveFileInternal(filename, mime, content);
                }
            });
        }

        @JavascriptInterface
        public void setTheme(final String theme) {
            final boolean dark = "dark".equals(theme);
            lastDarkTheme = dark;
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean(KEY_DARK, dark).apply();
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (splashActive) return;
                    applySystemBars(dark);
                    if (webView != null) {
                        webView.setBackgroundColor(Color.parseColor(dark ? DARK_BAR_BG : LIGHT_BAR_BG));
                    }
                }
            });
        }

        @JavascriptInterface
        public void setSplashDone() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (!splashActive) return;
                    splashActive = false;
                    applySystemBars(lastDarkTheme);
                    if (webView != null) {
                        webView.setBackgroundColor(Color.parseColor(lastDarkTheme ? DARK_BAR_BG : LIGHT_BAR_BG));
                    }
                }
            });
        }

        @JavascriptInterface
        public void openUrl(final String url) {
            final String target = url == null ? "" : url.trim();
            String lower = target.toLowerCase(Locale.ROOT);
            if (!lower.startsWith("http://") && !lower.startsWith("https://")) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(target)));
                    } catch (Exception e) {
                        Toast.makeText(MainActivity.this, "无法打开链接", Toast.LENGTH_SHORT).show();
                    }
                }
            });
        }
    }

    /* ============================================================
       返回键
       ============================================================ */
    @SuppressLint("DeprecatedMethod")
    @Override
    public void onBackPressed() {
        if (webView == null || !pageReady) {
            super.onBackPressed();
            return;
        }
        if (backPending) return;
        backPending = true;
        final int token = ++backToken;
        // 兜底：JS 未及时回调（如页面正在切换）时直接退出，避免返回键卡死
        webView.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (backPending && token == backToken) {
                    backPending = false;
                    finish();
                }
            }
        }, 1500);
        webView.evaluateJavascript(
                "(function(){try{return window.__androidBack?window.__androidBack():false;}catch(e){return false;}})()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (token != backToken) return;
                        backPending = false;
                        if (!"true".equals(value)) finish();
                    }
                });
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            try {
                webView.removeJavascriptInterface("AndroidBridge");
                webView.stopLoading();
                webView.destroy();
            } catch (Exception ignored) {
                // ignore
            }
            webView = null;
        }
        super.onDestroy();
    }
}
