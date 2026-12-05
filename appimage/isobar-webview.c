#define _POSIX_C_SOURCE 200809L
#include <dlfcn.h>
#include <stdio.h>
#include <stdlib.h>

#include <string.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

/* GLib / GObject */
typedef void (*fn_g_set_prgname)(const char *);
typedef unsigned long (*fn_g_signal_connect_data)(
    void *, const char *, void (*)(void), void *, void *, int);
typedef void *(*fn_g_main_loop_new)(void *, int);
typedef void (*fn_g_main_loop_run)(void *);
typedef void (*fn_g_main_loop_quit)(void *);
typedef void (*fn_g_main_loop_unref)(void *);
typedef const char *(*fn_g_get_user_special_dir)(int);
typedef char *(*fn_g_filename_to_uri)(const char *, const char *, void **);
typedef void (*fn_g_free)(void *);

/* GTK4 */
typedef int (*fn_gtk4_init_check)(void);
typedef void *(*fn_gtk4_window_new)(void);
typedef void (*fn_gtk_window_set_title)(void *, const char *);
typedef void (*fn_gtk_window_set_default_size)(void *, int, int);
typedef void (*fn_gtk_window_set_icon_name)(void *, const char *);
typedef void (*fn_gtk4_window_set_child)(void *, void *);
typedef void (*fn_gtk4_window_present)(void *);

/* GTK3 */
typedef int (*fn_gtk3_init_check)(int *, char ***);
typedef void *(*fn_gtk3_window_new)(int);
typedef void (*fn_gtk3_window_set_position)(void *, int);
typedef int (*fn_gtk3_window_set_icon_from_file)(void *, const char *, void **);
typedef void (*fn_gtk3_container_add)(void *, void *);
typedef void (*fn_gtk3_widget_show_all)(void *);
typedef void (*fn_gtk3_main)(void);
typedef void (*fn_gtk3_main_quit)(void);

/* WebKitGTK (shared symbols across 6.0 and 4.1/4.0) */
typedef void *(*fn_webkit_web_view_new)(void);
typedef void (*fn_webkit_web_view_load_uri)(void *, const char *);
typedef void *(*fn_webkit_web_view_get_network_session)(void *);
typedef void *(*fn_webkit_web_view_get_context)(void *);
typedef void (*fn_webkit_download_set_destination)(void *, const char *);

typedef struct {
    int is_wk6;
    fn_g_signal_connect_data p_signal;
    fn_g_get_user_special_dir p_special_dir;
    fn_g_filename_to_uri p_filename_to_uri;
    fn_g_free p_g_free;
    fn_webkit_download_set_destination p_set_dest;
} DownloadCtx;

static void ensure_dir_exists(const char *path) {
    char tmp[1024];
    size_t len = strlen(path);
    if (len == 0 || len >= sizeof(tmp)) return;
    memcpy(tmp, path, len + 1);
    for (size_t i = 1; i < len; i++) {
        if (tmp[i] == '/') {
            tmp[i] = '\0';
            mkdir(tmp, 0755);
            tmp[i] = '/';
        }
    }
    mkdir(tmp, 0755);
}

static void sanitize_filename(const char *raw, char *out, size_t out_sz) {
    if (!raw || !raw[0]) {
        snprintf(out, out_sz, "isobar-export-%ld.dat", (long)time(NULL));
        return;
    }
    const char *base = strrchr(raw, '/');
    base = base ? base + 1 : raw;
    size_t j = 0;
    for (size_t i = 0; base[i] != '\0' && j + 1 < out_sz; i++) {
        unsigned char c = (unsigned char)base[i];
        if (c < 32 || c == '/' || c == '\\') continue;
        out[j++] = (char)c;
    }
    out[j] = '\0';
    if (j == 0 || strcmp(out, ".") == 0 || strcmp(out, "..") == 0) {
        snprintf(out, out_sz, "isobar-export-%ld.dat", (long)time(NULL));
    }
}

static int on_decide_destination(void *download, const char *suggested_filename, void *user_data) {
    DownloadCtx *ctx = (DownloadCtx *)user_data;
    if (!ctx || !ctx->p_set_dest) return 0;

    char dl_dir[1024];
    const char *special = ctx->p_special_dir ? ctx->p_special_dir(2 /* G_USER_DIRECTORY_DOWNLOAD */) : NULL;
    if (special && special[0]) {
        snprintf(dl_dir, sizeof(dl_dir), "%s", special);
    } else {
        const char *home = getenv("HOME");
        snprintf(dl_dir, sizeof(dl_dir), "%s/Downloads", (home && home[0]) ? home : "/tmp");
    }
    ensure_dir_exists(dl_dir);

    char safe_name[256];
    sanitize_filename(suggested_filename, safe_name, sizeof(safe_name));

    char dest_path[1400];
    snprintf(dest_path, sizeof(dest_path), "%s/%s", dl_dir, safe_name);

    if (access(dest_path, F_OK) == 0) {
        char stem[220];
        const char *dot = strrchr(safe_name, '.');
        if (dot && dot != safe_name) {
            size_t stem_len = (size_t)(dot - safe_name);
            if (stem_len >= sizeof(stem)) stem_len = sizeof(stem) - 1;
            memcpy(stem, safe_name, stem_len);
            stem[stem_len] = '\0';
            for (int n = 1; n < 1000; n++) {
                snprintf(dest_path, sizeof(dest_path), "%s/%s-%d%s", dl_dir, stem, n, dot);
                if (access(dest_path, F_OK) != 0) break;
            }
        } else {
            for (int n = 1; n < 1000; n++) {
                snprintf(dest_path, sizeof(dest_path), "%s/%s-%d", dl_dir, safe_name, n);
                if (access(dest_path, F_OK) != 0) break;
            }
        }
    }

    if (ctx->is_wk6) {
        ctx->p_set_dest(download, dest_path);
        return 1;
    }

    if (ctx->p_filename_to_uri) {
        char *uri = ctx->p_filename_to_uri(dest_path, NULL, NULL);
        if (uri) {
            ctx->p_set_dest(download, uri);
            if (ctx->p_g_free) ctx->p_g_free(uri);
            return 1;
        }
    }

    char fallback_uri[1500];
    snprintf(fallback_uri, sizeof(fallback_uri), "file://%s", dest_path);
    ctx->p_set_dest(download, fallback_uri);
    return 1;
}

static void on_download_started(void *owner, void *download, void *user_data) {
    (void)owner;
    DownloadCtx *ctx = (DownloadCtx *)user_data;
    if (!ctx || !ctx->p_signal || !download) return;
    ctx->p_signal(
        download,
        "decide-destination",
        (void (*)(void))on_decide_destination,
        ctx,
        NULL,
        0
    );
}

static void *load_first(const char *const *names) {
    for (int i = 0; names[i] != NULL; i++) {
        void *h = dlopen(names[i], RTLD_LAZY | RTLD_GLOBAL);
        if (h) return h;
    }
    return NULL;
}

static void on_gtk4_destroy(void *widget, void *user_data) {
    (void)widget;
    void *glib = dlopen("libglib-2.0.so.0", RTLD_LAZY);
    if (!glib) return;
    fn_g_main_loop_quit p_quit = (fn_g_main_loop_quit)dlsym(glib, "g_main_loop_quit");
    if (p_quit && user_data) p_quit(user_data);
}

static int try_gtk4_webkit6(void *glib, void *gobj, const char *url) {
    static const char *const gtk4_names[] = {"libgtk-4.so.1", "libgtk-4.so", NULL};
    static const char *const wk6_names[] = {"libwebkitgtk-6.0.so.4", "libwebkitgtk-6.0.so", NULL};

    void *gtk4 = load_first(gtk4_names);
    void *wk6 = load_first(wk6_names);
    if (!gtk4 || !wk6) return 42;

    fn_gtk4_init_check p_init = (fn_gtk4_init_check)dlsym(gtk4, "gtk_init_check");
    fn_gtk4_window_new p_win_new = (fn_gtk4_window_new)dlsym(gtk4, "gtk_window_new");
    fn_gtk_window_set_title p_set_title =
        (fn_gtk_window_set_title)dlsym(gtk4, "gtk_window_set_title");
    fn_gtk_window_set_default_size p_set_size =
        (fn_gtk_window_set_default_size)dlsym(gtk4, "gtk_window_set_default_size");
    fn_gtk_window_set_icon_name p_set_icon_name =
        (fn_gtk_window_set_icon_name)dlsym(gtk4, "gtk_window_set_icon_name");
    fn_gtk4_window_set_child p_set_child =
        (fn_gtk4_window_set_child)dlsym(gtk4, "gtk_window_set_child");
    fn_gtk4_window_present p_present =
        (fn_gtk4_window_present)dlsym(gtk4, "gtk_window_present");

    fn_g_signal_connect_data p_signal =
        (fn_g_signal_connect_data)dlsym(gobj, "g_signal_connect_data");
    fn_g_main_loop_new p_loop_new = (fn_g_main_loop_new)dlsym(glib, "g_main_loop_new");
    fn_g_main_loop_run p_loop_run = (fn_g_main_loop_run)dlsym(glib, "g_main_loop_run");
    fn_g_main_loop_unref p_loop_unref = (fn_g_main_loop_unref)dlsym(glib, "g_main_loop_unref");

    fn_webkit_web_view_new p_wk_new =
        (fn_webkit_web_view_new)dlsym(wk6, "webkit_web_view_new");
    fn_webkit_web_view_load_uri p_wk_load =
        (fn_webkit_web_view_load_uri)dlsym(wk6, "webkit_web_view_load_uri");

    if (!p_init || !p_win_new || !p_set_title || !p_set_size || !p_set_child ||
        !p_present || !p_signal || !p_loop_new || !p_loop_run || !p_wk_new || !p_wk_load) {
        return 42;
    }

    if (!p_init()) {
        return 42;
    }

    void *loop = p_loop_new(NULL, 0);
    void *win = p_win_new();
    p_set_title(win, "Isobar — Engenharia Termodinâmica");
    p_set_size(win, 1360, 860);
    if (p_set_icon_name) p_set_icon_name(win, "isobar");

    void *webview = p_wk_new();
    DownloadCtx dl_ctx = {
        .is_wk6 = 1,
        .p_signal = p_signal,
        .p_special_dir = (fn_g_get_user_special_dir)dlsym(glib, "g_get_user_special_dir"),
        .p_filename_to_uri = (fn_g_filename_to_uri)dlsym(glib, "g_filename_to_uri"),
        .p_g_free = (fn_g_free)dlsym(glib, "g_free"),
        .p_set_dest = (fn_webkit_download_set_destination)dlsym(wk6, "webkit_download_set_destination"),
    };
    fn_webkit_web_view_get_network_session p_get_session =
        (fn_webkit_web_view_get_network_session)dlsym(wk6, "webkit_web_view_get_network_session");
    if (p_get_session && dl_ctx.p_set_dest) {
        void *session = p_get_session(webview);
        if (session) {
            p_signal(
                session,
                "download-started",
                (void (*)(void))on_download_started,
                &dl_ctx,
                NULL,
                0
            );
        }
    }

    p_set_child(win, webview);
    p_signal(win, "destroy", (void (*)(void))on_gtk4_destroy, loop, NULL, 0);

    p_wk_load(webview, url);
    p_present(win);
    p_loop_run(loop);
    if (p_loop_unref) p_loop_unref(loop);
    return 0;
}

static int try_gtk3_webkit2(
    int argc, char **argv, void *glib, void *gobj, const char *url, const char *icon_path
) {
    static const char *const gtk3_names[] = {"libgtk-3.so.0", "libgtk-3.so", NULL};
    static const char *const wk_names[] = {
        "libwebkit2gtk-4.1.so.0",
        "libwebkit2gtk-4.0.so.37",
        "libwebkit2gtk-4.0.so",
        NULL,
    };

    void *gtk = load_first(gtk3_names);
    void *wk = load_first(wk_names);
    if (!gtk || !wk) return 42;

    fn_g_signal_connect_data p_signal =
        (fn_g_signal_connect_data)dlsym(gobj, "g_signal_connect_data");
    fn_gtk3_init_check p_init = (fn_gtk3_init_check)dlsym(gtk, "gtk_init_check");
    fn_gtk3_window_new p_win_new = (fn_gtk3_window_new)dlsym(gtk, "gtk_window_new");
    fn_gtk_window_set_title p_set_title =
        (fn_gtk_window_set_title)dlsym(gtk, "gtk_window_set_title");
    fn_gtk_window_set_default_size p_set_size =
        (fn_gtk_window_set_default_size)dlsym(gtk, "gtk_window_set_default_size");
    fn_gtk3_window_set_position p_set_pos =
        (fn_gtk3_window_set_position)dlsym(gtk, "gtk_window_set_position");
    fn_gtk3_window_set_icon_from_file p_set_icon =
        (fn_gtk3_window_set_icon_from_file)dlsym(gtk, "gtk_window_set_icon_from_file");
    fn_gtk3_container_add p_add = (fn_gtk3_container_add)dlsym(gtk, "gtk_container_add");
    fn_gtk3_widget_show_all p_show =
        (fn_gtk3_widget_show_all)dlsym(gtk, "gtk_widget_show_all");
    fn_gtk3_main p_main = (fn_gtk3_main)dlsym(gtk, "gtk_main");
    fn_gtk3_main_quit p_quit = (fn_gtk3_main_quit)dlsym(gtk, "gtk_main_quit");

    fn_webkit_web_view_new p_wk_new =
        (fn_webkit_web_view_new)dlsym(wk, "webkit_web_view_new");
    fn_webkit_web_view_load_uri p_wk_load =
        (fn_webkit_web_view_load_uri)dlsym(wk, "webkit_web_view_load_uri");

    if (!p_signal || !p_init || !p_win_new || !p_set_title || !p_set_size ||
        !p_add || !p_show || !p_main || !p_quit || !p_wk_new || !p_wk_load) {
        return 42;
    }

    if (!p_init(&argc, &argv)) {
        return 42;
    }

    void *win = p_win_new(0);
    p_set_title(win, "Isobar — Engenharia Termodinâmica");
    p_set_size(win, 1360, 860);
    if (p_set_pos) p_set_pos(win, 1);
    if (icon_path && p_set_icon) p_set_icon(win, icon_path, NULL);

    void *webview = p_wk_new();
    DownloadCtx dl_ctx = {
        .is_wk6 = 0,
        .p_signal = p_signal,
        .p_special_dir = glib ? (fn_g_get_user_special_dir)dlsym(glib, "g_get_user_special_dir") : NULL,
        .p_filename_to_uri = glib ? (fn_g_filename_to_uri)dlsym(glib, "g_filename_to_uri") : NULL,
        .p_g_free = glib ? (fn_g_free)dlsym(glib, "g_free") : NULL,
        .p_set_dest = (fn_webkit_download_set_destination)dlsym(wk, "webkit_download_set_destination"),
    };
    fn_webkit_web_view_get_context p_get_ctx =
        (fn_webkit_web_view_get_context)dlsym(wk, "webkit_web_view_get_context");
    if (p_get_ctx && dl_ctx.p_set_dest) {
        void *wk_ctx = p_get_ctx(webview);
        if (wk_ctx) {
            p_signal(
                wk_ctx,
                "download-started",
                (void (*)(void))on_download_started,
                &dl_ctx,
                NULL,
                0
            );
        }
    }

    p_add(win, webview);
    p_signal(win, "destroy", p_quit, NULL, NULL, 0);

    p_wk_load(webview, url);
    p_show(win);
    p_main();
    return 0;
}

int main(int argc, char **argv) {
    if (argc < 2) {
        fprintf(stderr, "Uso: %s <URL> [icon_path]\n", argv[0]);
        return 1;
    }
    const char *url = argv[1];
    const char *icon_path = argc >= 3 ? argv[2] : NULL;

    setenv("WEBKIT_DISABLE_DMABUF_RENDERER", "1", 0);

    static const char *const glib_names[] = {"libglib-2.0.so.0", "libglib-2.0.so", NULL};
    static const char *const gobj_names[] = {"libgobject-2.0.so.0", "libgobject-2.0.so", NULL};
    void *glib = load_first(glib_names);
    void *gobj = load_first(gobj_names);
    if (!glib || !gobj) return 42;

    fn_g_set_prgname p_prg = (fn_g_set_prgname)dlsym(glib, "g_set_prgname");
    if (p_prg) p_prg("Isobar");

    /* Prefer GTK4 + WebKitGTK 6.0; fall back to GTK3 + WebKit2GTK */
    int rc = try_gtk4_webkit6(glib, gobj, url);
    if (rc != 42) return rc;

    return try_gtk3_webkit2(argc, argv, glib, gobj, url, icon_path);
}
