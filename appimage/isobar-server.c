#define _POSIX_C_SOURCE 200809L
#define _DEFAULT_SOURCE

#include <arpa/inet.h>
#include <ctype.h>
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <netinet/in.h>
#include <poll.h>
#include <pthread.h>
#include <pwd.h>
#include <signal.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/time.h>
#include <sys/types.h>
#include <time.h>
#include <unistd.h>

#ifndef PATH_MAX
#define PATH_MAX 4096
#endif

#define MAX_HEADER_BYTES (16 * 1024)
#define MAX_BODY_BYTES (2 * 1024 * 1024)
#define MAX_JSON_DEPTH 64
#define MAX_SCENARIOS 64

static volatile sig_atomic_t g_running = 1;
static pthread_mutex_t g_xdg_mutex = PTHREAD_MUTEX_INITIALIZER;
static char g_dist_real[PATH_MAX];

static void handle_signal(int sig) {
    (void)sig;
    g_running = 0;
}

/* =========================================================================
 * Dynamic String Builder
 * ========================================================================= */

typedef struct {
    char *data;
    size_t len;
    size_t cap;
    bool oom;
} StrBuf;

static void sb_init(StrBuf *sb) {
    sb->data = NULL;
    sb->len = 0;
    sb->cap = 0;
    sb->oom = false;
}

static void sb_free(StrBuf *sb) {
    free(sb->data);
    sb->data = NULL;
    sb->len = 0;
    sb->cap = 0;
}

static bool sb_reserve(StrBuf *sb, size_t extra) {
    if (sb->oom) return false;
    if (sb->len + extra + 1 <= sb->cap) return true;
    size_t new_cap = sb->cap ? sb->cap : 256;
    while (new_cap < sb->len + extra + 1) {
        if (new_cap > (size_t)(16 * 1024 * 1024)) {
            sb->oom = true;
            return false;
        }
        new_cap *= 2;
    }
    char *p = (char *)realloc(sb->data, new_cap);
    if (!p) {
        sb->oom = true;
        return false;
    }
    sb->data = p;
    sb->cap = new_cap;
    return true;
}

static void sb_append_n(StrBuf *sb, const char *s, size_t n) {
    if (!sb_reserve(sb, n)) return;
    if (n > 0) memcpy(sb->data + sb->len, s, n);
    sb->len += n;
    sb->data[sb->len] = '\0';
}

static void sb_append_str(StrBuf *sb, const char *s) {
    if (!s) return;
    sb_append_n(sb, s, strlen(s));
}

static void sb_append_char(StrBuf *sb, char c) {
    sb_append_n(sb, &c, 1);
}

static void sb_append_fmt(StrBuf *sb, const char *fmt, ...) {
    va_list ap;
    va_list ap2;
    va_start(ap, fmt);
    va_copy(ap2, ap);
    int n = vsnprintf(NULL, 0, fmt, ap);
    va_end(ap);
    if (n < 0) {
        va_end(ap2);
        return;
    }
    if (!sb_reserve(sb, (size_t)n)) {
        va_end(ap2);
        return;
    }
    vsnprintf(sb->data + sb->len, (size_t)n + 1, fmt, ap2);
    sb->len += (size_t)n;
    va_end(ap2);
}

static char *xstrdup(const char *s) {
    if (!s) return NULL;
    size_t len = strlen(s);
    char *out = (char *)malloc(len + 1);
    if (!out) return NULL;
    memcpy(out, s, len + 1);
    return out;
}

/* =========================================================================
 * Lightweight Recursive-Descent JSON Parser & Serializer
 * ========================================================================= */

typedef enum {
    J_NULL = 0,
    J_BOOL,
    J_NUMBER,
    J_STRING,
    J_ARRAY,
    J_OBJECT
} JsonType;

typedef struct JsonVal JsonVal;

typedef struct {
    char *key;
    JsonVal *val;
} JsonEntry;

struct JsonVal {
    JsonType type;
    union {
        bool b;
        struct {
            double num;
            char *raw;
        } n;
        char *s;
        struct {
            JsonVal **items;
            size_t count;
            size_t cap;
        } arr;
        struct {
            JsonEntry *entries;
            size_t count;
            size_t cap;
        } obj;
    } u;
};

static JsonVal *json_new(JsonType t) {
    JsonVal *v = (JsonVal *)calloc(1, sizeof(JsonVal));
    if (v) v->type = t;
    return v;
}

static JsonVal *json_null(void) {
    return json_new(J_NULL);
}

static JsonVal *json_bool(bool b) {
    JsonVal *v = json_new(J_BOOL);
    if (v) v->u.b = b;
    return v;
}

static JsonVal *json_number_d(double num) {
    JsonVal *v = json_new(J_NUMBER);
    if (v) {
        v->u.n.num = num;
        char buf[64];
        snprintf(buf, sizeof(buf), "%.15g", num);
        v->u.n.raw = xstrdup(buf);
    }
    return v;
}

static JsonVal *json_number_raw(double num, const char *raw) {
    JsonVal *v = json_new(J_NUMBER);
    if (v) {
        v->u.n.num = num;
        v->u.n.raw = xstrdup(raw);
    }
    return v;
}

static JsonVal *json_string(const char *s) {
    JsonVal *v = json_new(J_STRING);
    if (v) v->u.s = xstrdup(s ? s : "");
    return v;
}

static JsonVal *json_array(void) {
    return json_new(J_ARRAY);
}

static JsonVal *json_object(void) {
    return json_new(J_OBJECT);
}

static void json_free(JsonVal *v) {
    if (!v) return;
    switch (v->type) {
        case J_NULL:
        case J_BOOL:
            break;
        case J_NUMBER:
            free(v->u.n.raw);
            break;
        case J_STRING:
            free(v->u.s);
            break;
        case J_ARRAY:
            for (size_t i = 0; i < v->u.arr.count; i++) {
                json_free(v->u.arr.items[i]);
            }
            free(v->u.arr.items);
            break;
        case J_OBJECT:
            for (size_t i = 0; i < v->u.obj.count; i++) {
                free(v->u.obj.entries[i].key);
                json_free(v->u.obj.entries[i].val);
            }
            free(v->u.obj.entries);
            break;
    }
    free(v);
}

static bool json_arr_push(JsonVal *arr, JsonVal *item) {
    if (!arr || arr->type != J_ARRAY || !item) return false;
    if (arr->u.arr.count == arr->u.arr.cap) {
        size_t ncap = arr->u.arr.cap ? arr->u.arr.cap * 2 : 8;
        JsonVal **p = (JsonVal **)realloc(arr->u.arr.items, ncap * sizeof(JsonVal *));
        if (!p) return false;
        arr->u.arr.items = p;
        arr->u.arr.cap = ncap;
    }
    arr->u.arr.items[arr->u.arr.count++] = item;
    return true;
}

static bool json_obj_set(JsonVal *obj, const char *key, JsonVal *val) {
    if (!obj || obj->type != J_OBJECT || !key || !val) return false;
    for (size_t i = 0; i < obj->u.obj.count; i++) {
        if (strcmp(obj->u.obj.entries[i].key, key) == 0) {
            json_free(obj->u.obj.entries[i].val);
            obj->u.obj.entries[i].val = val;
            return true;
        }
    }
    if (obj->u.obj.count == obj->u.obj.cap) {
        size_t ncap = obj->u.obj.cap ? obj->u.obj.cap * 2 : 8;
        JsonEntry *p = (JsonEntry *)realloc(obj->u.obj.entries, ncap * sizeof(JsonEntry));
        if (!p) return false;
        obj->u.obj.entries = p;
        obj->u.obj.cap = ncap;
    }
    obj->u.obj.entries[obj->u.obj.count].key = xstrdup(key);
    obj->u.obj.entries[obj->u.obj.count].val = val;
    obj->u.obj.count++;
    return true;
}

static JsonVal *json_obj_get(const JsonVal *obj, const char *key) {
    if (!obj || obj->type != J_OBJECT || !key) return NULL;
    for (size_t i = 0; i < obj->u.obj.count; i++) {
        if (strcmp(obj->u.obj.entries[i].key, key) == 0) {
            return obj->u.obj.entries[i].val;
        }
    }
    return NULL;
}

static JsonVal *json_clone(const JsonVal *v) {
    if (!v) return NULL;
    switch (v->type) {
        case J_NULL:
            return json_null();
        case J_BOOL:
            return json_bool(v->u.b);
        case J_NUMBER:
            return json_number_raw(v->u.n.num, v->u.n.raw);
        case J_STRING:
            return json_string(v->u.s);
        case J_ARRAY: {
            JsonVal *arr = json_array();
            for (size_t i = 0; i < v->u.arr.count; i++) {
                json_arr_push(arr, json_clone(v->u.arr.items[i]));
            }
            return arr;
        }
        case J_OBJECT: {
            JsonVal *obj = json_object();
            for (size_t i = 0; i < v->u.obj.count; i++) {
                json_obj_set(obj, v->u.obj.entries[i].key, json_clone(v->u.obj.entries[i].val));
            }
            return obj;
        }
    }
    return NULL;
}

typedef struct {
    const char *p;
    const char *end;
    int depth;
} JsonParser;

static void jp_skip_ws(JsonParser *jp) {
    while (jp->p < jp->end) {
        char c = *jp->p;
        if (c == ' ' || c == '\t' || c == '\r' || c == '\n') {
            jp->p++;
        } else {
            break;
        }
    }
}

static int hex_val(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return 10 + (c - 'a');
    if (c >= 'A' && c <= 'F') return 10 + (c - 'A');
    return -1;
}

static bool parse_hex4(const char *p, uint32_t *out) {
    uint32_t v = 0;
    for (int i = 0; i < 4; i++) {
        int h = hex_val(p[i]);
        if (h < 0) return false;
        v = (v << 4) | (uint32_t)h;
    }
    *out = v;
    return true;
}

static void sb_append_utf8(StrBuf *sb, uint32_t cp) {
    if (cp <= 0x7F) {
        sb_append_char(sb, (char)cp);
    } else if (cp <= 0x7FF) {
        sb_append_char(sb, (char)(0xC0 | (cp >> 6)));
        sb_append_char(sb, (char)(0x80 | (cp & 0x3F)));
    } else if (cp <= 0xFFFF) {
        sb_append_char(sb, (char)(0xE0 | (cp >> 12)));
        sb_append_char(sb, (char)(0x80 | ((cp >> 6) & 0x3F)));
        sb_append_char(sb, (char)(0x80 | (cp & 0x3F)));
    } else if (cp <= 0x10FFFF) {
        sb_append_char(sb, (char)(0xF0 | (cp >> 18)));
        sb_append_char(sb, (char)(0x80 | ((cp >> 12) & 0x3F)));
        sb_append_char(sb, (char)(0x80 | ((cp >> 6) & 0x3F)));
        sb_append_char(sb, (char)(0x80 | (cp & 0x3F)));
    }
}

static char *jp_parse_raw_string(JsonParser *jp) {
    if (jp->p >= jp->end || *jp->p != '"') return NULL;
    jp->p++;
    StrBuf sb;
    sb_init(&sb);
    while (jp->p < jp->end) {
        unsigned char c = (unsigned char)*jp->p++;
        if (c == '"') {
            if (!sb.data) sb_append_str(&sb, "");
            return sb.data;
        }
        if (c < 0x20) {
            sb_free(&sb);
            return NULL;
        }
        if (c == '\\') {
            if (jp->p >= jp->end) {
                sb_free(&sb);
                return NULL;
            }
            char esc = *jp->p++;
            switch (esc) {
                case '"': sb_append_char(&sb, '"'); break;
                case '\\': sb_append_char(&sb, '\\'); break;
                case '/': sb_append_char(&sb, '/'); break;
                case 'b': sb_append_char(&sb, '\b'); break;
                case 'f': sb_append_char(&sb, '\f'); break;
                case 'n': sb_append_char(&sb, '\n'); break;
                case 'r': sb_append_char(&sb, '\r'); break;
                case 't': sb_append_char(&sb, '\t'); break;
                case 'u': {
                    if (jp->end - jp->p < 4) {
                        sb_free(&sb);
                        return NULL;
                    }
                    uint32_t u1 = 0;
                    if (!parse_hex4(jp->p, &u1)) {
                        sb_free(&sb);
                        return NULL;
                    }
                    jp->p += 4;
                    if (u1 >= 0xD800 && u1 <= 0xDBFF) {
                        if (jp->end - jp->p >= 6 && jp->p[0] == '\\' && jp->p[1] == 'u') {
                            uint32_t u2 = 0;
                            if (parse_hex4(jp->p + 2, &u2) && u2 >= 0xDC00 && u2 <= 0xDFFF) {
                                jp->p += 6;
                                uint32_t cp = 0x10000 + (((u1 - 0xD800) << 10) | (u2 - 0xDC00));
                                sb_append_utf8(&sb, cp);
                                break;
                            }
                        }
                        sb_append_utf8(&sb, 0xFFFD);
                    } else {
                        sb_append_utf8(&sb, u1);
                    }
                    break;
                }
                default:
                    sb_free(&sb);
                    return NULL;
            }
        } else {
            sb_append_char(&sb, (char)c);
        }
    }
    sb_free(&sb);
    return NULL;
}

static JsonVal *jp_parse_value(JsonParser *jp);

static JsonVal *jp_parse_number(JsonParser *jp) {
    const char *start = jp->p;
    if (jp->p < jp->end && *jp->p == '-') jp->p++;
    if (jp->p >= jp->end) return NULL;
    if (*jp->p == '0') {
        jp->p++;
    } else if (*jp->p >= '1' && *jp->p <= '9') {
        while (jp->p < jp->end && isdigit((unsigned char)*jp->p)) jp->p++;
    } else {
        return NULL;
    }
    if (jp->p < jp->end && *jp->p == '.') {
        jp->p++;
        if (jp->p >= jp->end || !isdigit((unsigned char)*jp->p)) return NULL;
        while (jp->p < jp->end && isdigit((unsigned char)*jp->p)) jp->p++;
    }
    if (jp->p < jp->end && (*jp->p == 'e' || *jp->p == 'E')) {
        jp->p++;
        if (jp->p < jp->end && (*jp->p == '+' || *jp->p == '-')) jp->p++;
        if (jp->p >= jp->end || !isdigit((unsigned char)*jp->p)) return NULL;
        while (jp->p < jp->end && isdigit((unsigned char)*jp->p)) jp->p++;
    }
    size_t len = (size_t)(jp->p - start);
    char *raw = (char *)malloc(len + 1);
    if (!raw) return NULL;
    memcpy(raw, start, len);
    raw[len] = '\0';
    errno = 0;
    char *endptr = NULL;
    double val = strtod(raw, &endptr);
    if (endptr == raw || errno == ERANGE) {
        free(raw);
        return NULL;
    }
    JsonVal *out = json_number_raw(val, raw);
    free(raw);
    return out;
}

static JsonVal *jp_parse_array(JsonParser *jp) {
    if (jp->depth >= MAX_JSON_DEPTH) return NULL;
    jp->depth++;
    jp->p++; /* '[' */
    JsonVal *arr = json_array();
    if (!arr) {
        jp->depth--;
        return NULL;
    }
    jp_skip_ws(jp);
    if (jp->p < jp->end && *jp->p == ']') {
        jp->p++;
        jp->depth--;
        return arr;
    }
    while (jp->p < jp->end) {
        JsonVal *item = jp_parse_value(jp);
        if (!item || !json_arr_push(arr, item)) {
            json_free(item);
            json_free(arr);
            jp->depth--;
            return NULL;
        }
        jp_skip_ws(jp);
        if (jp->p < jp->end && *jp->p == ',') {
            jp->p++;
            jp_skip_ws(jp);
            continue;
        }
        if (jp->p < jp->end && *jp->p == ']') {
            jp->p++;
            jp->depth--;
            return arr;
        }
        break;
    }
    json_free(arr);
    jp->depth--;
    return NULL;
}

static JsonVal *jp_parse_object(JsonParser *jp) {
    if (jp->depth >= MAX_JSON_DEPTH) return NULL;
    jp->depth++;
    jp->p++; /* '{' */
    JsonVal *obj = json_object();
    if (!obj) {
        jp->depth--;
        return NULL;
    }
    jp_skip_ws(jp);
    if (jp->p < jp->end && *jp->p == '}') {
        jp->p++;
        jp->depth--;
        return obj;
    }
    while (jp->p < jp->end) {
        jp_skip_ws(jp);
        char *key = jp_parse_raw_string(jp);
        if (!key) {
            json_free(obj);
            jp->depth--;
            return NULL;
        }
        jp_skip_ws(jp);
        if (jp->p >= jp->end || *jp->p != ':') {
            free(key);
            json_free(obj);
            jp->depth--;
            return NULL;
        }
        jp->p++;
        JsonVal *val = jp_parse_value(jp);
        if (!val || !json_obj_set(obj, key, val)) {
            free(key);
            json_free(val);
            json_free(obj);
            jp->depth--;
            return NULL;
        }
        free(key);
        jp_skip_ws(jp);
        if (jp->p < jp->end && *jp->p == ',') {
            jp->p++;
            continue;
        }
        if (jp->p < jp->end && *jp->p == '}') {
            jp->p++;
            jp->depth--;
            return obj;
        }
        break;
    }
    json_free(obj);
    jp->depth--;
    return NULL;
}

static JsonVal *jp_parse_value(JsonParser *jp) {
    jp_skip_ws(jp);
    if (jp->p >= jp->end) return NULL;
    char c = *jp->p;
    if (c == '"') {
        char *s = jp_parse_raw_string(jp);
        if (!s) return NULL;
        JsonVal *v = json_new(J_STRING);
        if (!v) {
            free(s);
            return NULL;
        }
        v->u.s = s;
        return v;
    }
    if (c == '{') return jp_parse_object(jp);
    if (c == '[') return jp_parse_array(jp);
    if (c == 't' && jp->end - jp->p >= 4 && memcmp(jp->p, "true", 4) == 0) {
        jp->p += 4;
        return json_bool(true);
    }
    if (c == 'f' && jp->end - jp->p >= 5 && memcmp(jp->p, "false", 5) == 0) {
        jp->p += 5;
        return json_bool(false);
    }
    if (c == 'n' && jp->end - jp->p >= 4 && memcmp(jp->p, "null", 4) == 0) {
        jp->p += 4;
        return json_null();
    }
    if (c == '-' || isdigit((unsigned char)c)) return jp_parse_number(jp);
    return NULL;
}

static JsonVal *json_parse(const char *txt, size_t len) {
    if (!txt) return NULL;
    JsonParser jp = {txt, txt + len, 0};
    JsonVal *v = jp_parse_value(&jp);
    if (!v) return NULL;
    jp_skip_ws(&jp);
    if (jp.p != jp.end) {
        json_free(v);
        return NULL;
    }
    return v;
}

static void sb_append_json_str(StrBuf *sb, const char *s) {
    sb_append_char(sb, '"');
    if (s) {
        for (const unsigned char *p = (const unsigned char *)s; *p; p++) {
            unsigned char c = *p;
            switch (c) {
                case '"': sb_append_str(sb, "\\\""); break;
                case '\\': sb_append_str(sb, "\\\\"); break;
                case '\b': sb_append_str(sb, "\\b"); break;
                case '\f': sb_append_str(sb, "\\f"); break;
                case '\n': sb_append_str(sb, "\\n"); break;
                case '\r': sb_append_str(sb, "\\r"); break;
                case '\t': sb_append_str(sb, "\\t"); break;
                default:
                    if (c < 0x20) {
                        sb_append_fmt(sb, "\\u%04x", (unsigned int)c);
                    } else {
                        sb_append_char(sb, (char)c);
                    }
                    break;
            }
        }
    }
    sb_append_char(sb, '"');
}

static void json_write_rec(StrBuf *sb, const JsonVal *v, bool pretty, int level) {
    if (!v) {
        sb_append_str(sb, "null");
        return;
    }
    switch (v->type) {
        case J_NULL:
            sb_append_str(sb, "null");
            break;
        case J_BOOL:
            sb_append_str(sb, v->u.b ? "true" : "false");
            break;
        case J_NUMBER:
            sb_append_str(sb, v->u.n.raw ? v->u.n.raw : "0");
            break;
        case J_STRING:
            sb_append_json_str(sb, v->u.s);
            break;
        case J_ARRAY:
            if (v->u.arr.count == 0) {
                sb_append_str(sb, "[]");
                break;
            }
            sb_append_char(sb, '[');
            if (pretty) sb_append_char(sb, '\n');
            for (size_t i = 0; i < v->u.arr.count; i++) {
                if (pretty) {
                    for (int k = 0; k < (level + 1) * 2; k++) sb_append_char(sb, ' ');
                }
                json_write_rec(sb, v->u.arr.items[i], pretty, level + 1);
                if (i + 1 < v->u.arr.count) sb_append_char(sb, ',');
                if (pretty) sb_append_char(sb, '\n');
            }
            if (pretty) {
                for (int k = 0; k < level * 2; k++) sb_append_char(sb, ' ');
            }
            sb_append_char(sb, ']');
            break;
        case J_OBJECT:
            if (v->u.obj.count == 0) {
                sb_append_str(sb, "{}");
                break;
            }
            sb_append_char(sb, '{');
            if (pretty) sb_append_char(sb, '\n');
            for (size_t i = 0; i < v->u.obj.count; i++) {
                if (pretty) {
                    for (int k = 0; k < (level + 1) * 2; k++) sb_append_char(sb, ' ');
                }
                sb_append_json_str(sb, v->u.obj.entries[i].key);
                sb_append_str(sb, pretty ? ": " : ":");
                json_write_rec(sb, v->u.obj.entries[i].val, pretty, level + 1);
                if (i + 1 < v->u.obj.count) sb_append_char(sb, ',');
                if (pretty) sb_append_char(sb, '\n');
            }
            if (pretty) {
                for (int k = 0; k < level * 2; k++) sb_append_char(sb, ' ');
            }
            sb_append_char(sb, '}');
            break;
    }
}

static char *json_stringify(const JsonVal *v, bool pretty, size_t *out_len) {
    StrBuf sb;
    sb_init(&sb);
    json_write_rec(&sb, v, pretty, 0);
    if (pretty) sb_append_char(&sb, '\n');
    if (sb.oom) {
        sb_free(&sb);
        return NULL;
    }
    if (out_len) *out_len = sb.len;
    return sb.data;
}

/* =========================================================================
 * Time & String Helpers
 * ========================================================================= */

static void now_iso8601(char *buf, size_t sz) {
    struct timespec ts;
    clock_gettime(CLOCK_REALTIME, &ts);
    struct tm tm_utc;
    gmtime_r(&ts.tv_sec, &tm_utc);
    char base[32];
    if (strftime(base, sizeof(base), "%Y-%m-%dT%H:%M:%S", &tm_utc) == 0) {
        snprintf(buf, sz, "1970-01-01T00:00:00.000Z");
        return;
    }
    int ms = (int)(ts.tv_nsec / 1000000L) % 1000;
    if (ms < 0) ms = 0;
    snprintf(buf, sz, "%s.%03dZ", base, ms);
}

static long long now_epoch_ms(void) {
    struct timespec ts;
    clock_gettime(CLOCK_REALTIME, &ts);
    return (long long)ts.tv_sec * 1000LL + (long long)(ts.tv_nsec / 1000000L);
}

static char *trim_and_slice_utf8(const char *s, size_t max_chars) {
    if (!s) return NULL;
    while (*s && isspace((unsigned char)*s)) s++;
    size_t len = strlen(s);
    while (len > 0 && isspace((unsigned char)s[len - 1])) len--;
    if (len == 0) return xstrdup("");

    /* Slice up to max_chars UTF-8 codepoints without breaking multi-byte chars */
    size_t i = 0;
    size_t chars = 0;
    while (i < len && chars < max_chars) {
        unsigned char c = (unsigned char)s[i];
        size_t step = 1;
        if ((c & 0x80) == 0) step = 1;
        else if ((c & 0xE0) == 0xC0) step = 2;
        else if ((c & 0xF0) == 0xE0) step = 3;
        else if ((c & 0xF8) == 0xF0) step = 4;
        if (i + step > len) break;
        i += step;
        chars++;
    }
    char *out = (char *)malloc(i + 1);
    if (!out) return NULL;
    memcpy(out, s, i);
    out[i] = '\0';
    return out;
}

static char *ascii_lowercase_copy(const char *s) {
    if (!s) return xstrdup("");
    size_t len = strlen(s);
    char *out = (char *)malloc(len + 1);
    if (!out) return NULL;
    for (size_t i = 0; i < len; i++) {
        out[i] = (char)tolower((unsigned char)s[i]);
    }
    out[len] = '\0';
    return out;
}

static bool ascii_contains_ci(const char *hay, const char *needle) {
    if (!hay || !needle || !*needle) return false;
    size_t nlen = strlen(needle);
    for (const char *p = hay; *p; p++) {
        if (strncasecmp(p, needle, nlen) == 0) return true;
    }
    return false;
}

static bool looks_like_valid_date(const char *s) {
    if (!s || strlen(s) < 10) return false;
    /* ISO 8601 basic check: YYYY-MM-DD... */
    if (!isdigit((unsigned char)s[0]) || !isdigit((unsigned char)s[1]) ||
        !isdigit((unsigned char)s[2]) || !isdigit((unsigned char)s[3]) ||
        s[4] != '-' || !isdigit((unsigned char)s[5]) || !isdigit((unsigned char)s[6]) ||
        s[7] != '-' || !isdigit((unsigned char)s[8]) || !isdigit((unsigned char)s[9])) {
        return false;
    }
    return true;
}

/* =========================================================================
 * XDG Path Resolution & Atomic File Operations
 * ========================================================================= */

typedef struct {
    char config_dir[PATH_MAX];
    char data_dir[PATH_MAX];
    char settings_file[PATH_MAX];
    char scenarios_file[PATH_MAX];
    char migration_file[PATH_MAX];
} XdgPaths;

static void join_clean_path(char *dst, size_t sz, const char *base, const char *leaf) {
    size_t blen = strlen(base);
    while (blen > 1 && base[blen - 1] == '/') blen--;
    snprintf(dst, sz, "%.*s/%s", (int)blen, base, leaf);
}

static void resolve_xdg_paths(XdgPaths *out) {
    const char *home_env = getenv("HOME");
    char home_buf[PATH_MAX];
    if (home_env && home_env[0] != '\0') {
        snprintf(home_buf, sizeof(home_buf), "%s", home_env);
    } else {
        struct passwd *pw = getpwuid(getuid());
        if (pw && pw->pw_dir && pw->pw_dir[0] != '\0') {
            snprintf(home_buf, sizeof(home_buf), "%s", pw->pw_dir);
        } else {
            snprintf(home_buf, sizeof(home_buf), "/tmp");
        }
    }

    char cfg_base[PATH_MAX];
    const char *xdg_cfg = getenv("XDG_CONFIG_HOME");
    if (xdg_cfg && xdg_cfg[0] != '\0') {
        snprintf(cfg_base, sizeof(cfg_base), "%s", xdg_cfg);
    } else {
        join_clean_path(cfg_base, sizeof(cfg_base), home_buf, ".config");
    }

    char data_base[PATH_MAX];
    const char *xdg_data = getenv("XDG_DATA_HOME");
    if (xdg_data && xdg_data[0] != '\0') {
        snprintf(data_base, sizeof(data_base), "%s", xdg_data);
    } else {
        join_clean_path(data_base, sizeof(data_base), home_buf, ".local/share");
    }

    join_clean_path(out->config_dir, sizeof(out->config_dir), cfg_base, "isobar");
    join_clean_path(out->data_dir, sizeof(out->data_dir), data_base, "isobar");
    join_clean_path(out->settings_file, sizeof(out->settings_file), out->config_dir, "settings.v2.json");
    join_clean_path(out->scenarios_file, sizeof(out->scenarios_file), out->data_dir, "scenarios.v2.json");
    join_clean_path(out->migration_file, sizeof(out->migration_file), out->data_dir, "migration-state.json");
}

static JsonVal *xdg_paths_to_json(const XdgPaths *p) {
    JsonVal *obj = json_object();
    json_obj_set(obj, "configDir", json_string(p->config_dir));
    json_obj_set(obj, "dataDir", json_string(p->data_dir));
    json_obj_set(obj, "settingsFile", json_string(p->settings_file));
    json_obj_set(obj, "scenariosFile", json_string(p->scenarios_file));
    json_obj_set(obj, "migrationFile", json_string(p->migration_file));
    return obj;
}

static bool mkdir_p(const char *path, mode_t mode) {
    char tmp[PATH_MAX];
    size_t len = strlen(path);
    if (len == 0 || len >= sizeof(tmp)) {
        errno = ENAMETOOLONG;
        return false;
    }
    memcpy(tmp, path, len + 1);
    if (len > 1 && tmp[len - 1] == '/') tmp[len - 1] = '\0';

    for (char *p = tmp + 1; *p; p++) {
        if (*p == '/') {
            *p = '\0';
            if (mkdir(tmp, mode) != 0 && errno != EEXIST) {
                return false;
            }
            *p = '/';
        }
    }
    if (mkdir(tmp, mode) != 0 && errno != EEXIST) {
        return false;
    }
    return true;
}

static bool is_confined_path(const char *base_dir, const char *target_path) {
    if (!base_dir || !target_path) return false;
    if (strstr(target_path, "/../") || strstr(target_path, "/..\\")) return false;
    size_t blen = strlen(base_dir);
    if (blen == 0) return false;
    if (strncmp(target_path, base_dir, blen) != 0) return false;
    if (target_path[blen] != '/') return false;
    return true;
}

static bool write_all_fd(int fd, const char *buf, size_t len) {
    size_t sent = 0;
    while (sent < len) {
        ssize_t w = write(fd, buf + sent, len - sent);
        if (w < 0) {
            if (errno == EINTR) continue;
            return false;
        }
        sent += (size_t)w;
    }
    return true;
}

static bool atomic_write_json(const char *base_dir, const char *target_path, const JsonVal *doc, char *err_buf, size_t err_sz) {
    if (!is_confined_path(base_dir, target_path)) {
        snprintf(err_buf, err_sz, "Acesso negado fora do diretorio XDG autorizado");
        return false;
    }
    if (!mkdir_p(base_dir, 0700)) {
        snprintf(err_buf, err_sz, "Falha ao criar diretorio XDG (%.220s): %.180s", base_dir, strerror(errno));
        return false;
    }

    size_t out_len = 0;
    char *serialized = json_stringify(doc, true, &out_len);
    if (!serialized) {
        snprintf(err_buf, err_sz, "Falha ao serializar JSON");
        return false;
    }

    const char *slash = strrchr(target_path, '/');
    const char *base_name = slash ? slash + 1 : target_path;
    char tmp_path[PATH_MAX];
    int n = snprintf(tmp_path, sizeof(tmp_path), "%s/.%s.XXXXXX", base_dir, base_name);
    if (n < 0 || (size_t)n >= sizeof(tmp_path)) {
        free(serialized);
        snprintf(err_buf, err_sz, "Caminho temporario XDG excede limite");
        return false;
    }

    int fd = mkstemp(tmp_path);
    if (fd < 0) {
        free(serialized);
        snprintf(err_buf, err_sz, "Falha ao criar arquivo temporario (%.220s): %.180s", tmp_path, strerror(errno));
        return false;
    }

    (void)fchmod(fd, 0600);
    bool ok = write_all_fd(fd, serialized, out_len);
    free(serialized);

    if (ok && fsync(fd) != 0) {
        ok = false;
    }
    int saved_err = errno;
    if (close(fd) != 0 && ok) {
        ok = false;
        saved_err = errno;
    }

    if (!ok) {
        unlink(tmp_path);
        snprintf(err_buf, err_sz, "Falha ao gravar arquivo XDG (%.220s): %.180s", target_path, strerror(saved_err));
        return false;
    }

    if (rename(tmp_path, target_path) != 0) {
        saved_err = errno;
        unlink(tmp_path);
        snprintf(err_buf, err_sz, "Falha ao renomear arquivo XDG (%.220s): %.180s", target_path, strerror(saved_err));
        return false;
    }

    return true;
}

static bool read_file_bytes(const char *path, size_t max_bytes, char **out_buf, size_t *out_len, bool *not_found, char *err_buf, size_t err_sz) {
    *not_found = false;
    *out_buf = NULL;
    *out_len = 0;

    int fd = open(path, O_RDONLY);
    if (fd < 0) {
        if (errno == ENOENT) {
            *not_found = true;
            return false;
        }
        snprintf(err_buf, err_sz, "%s", strerror(errno));
        return false;
    }

    struct stat st;
    if (fstat(fd, &st) != 0 || !S_ISREG(st.st_mode)) {
        int e = errno;
        close(fd);
        snprintf(err_buf, err_sz, "%s", st.st_mode && !S_ISREG(st.st_mode) ? "Nao e arquivo regular" : strerror(e));
        return false;
    }

    if ((uint64_t)st.st_size > max_bytes) {
        close(fd);
        snprintf(err_buf, err_sz, "Arquivo excede o limite permitido");
        return false;
    }

    size_t sz = (size_t)st.st_size;
    char *buf = (char *)malloc(sz + 1);
    if (!buf) {
        close(fd);
        snprintf(err_buf, err_sz, "Memoria insuficiente");
        return false;
    }

    size_t off = 0;
    while (off < sz) {
        ssize_t r = read(fd, buf + off, sz - off);
        if (r < 0) {
            if (errno == EINTR) continue;
            snprintf(err_buf, err_sz, "%s", strerror(errno));
            free(buf);
            close(fd);
            return false;
        }
        if (r == 0) break;
        off += (size_t)r;
    }
    close(fd);
    buf[off] = '\0';
    *out_buf = buf;
    *out_len = off;
    return true;
}

static JsonVal *read_json_file_safe(const char *path, bool *exists, char *err_buf, size_t err_sz) {
    *exists = false;
    char *raw = NULL;
    size_t len = 0;
    bool not_found = false;
    if (!read_file_bytes(path, MAX_BODY_BYTES, &raw, &len, &not_found, err_buf, err_sz)) {
        return NULL;
    }
    *exists = true;
    bool only_ws = true;
    for (size_t i = 0; i < len; i++) {
        if (!isspace((unsigned char)raw[i])) {
            only_ws = false;
            break;
        }
    }
    if (only_ws) {
        free(raw);
        return NULL;
    }
    JsonVal *parsed = json_parse(raw, len);
    free(raw);
    if (!parsed) {
        snprintf(err_buf, err_sz, "JSON invalido ou corrompido em %.256s", path);
    }
    return parsed;
}

/* =========================================================================
 * Schema v2 Normalization (Parity with xdgPersistence.ts)
 * ========================================================================= */

static JsonVal *normalize_settings(const JsonVal *raw) {
    const JsonVal *obj = (raw && raw->type == J_OBJECT) ? raw : NULL;
    const JsonVal *u_sys = json_obj_get(obj, "unitSystem");
    const JsonVal *p_unit = json_obj_get(obj, "siPressureUnit");
    const JsonVal *p_basis = json_obj_get(obj, "pressureBasis");
    const JsonVal *h_datum = json_obj_get(obj, "enthalpyDatum");

    const char *unit_system = (u_sys && u_sys->type == J_STRING && strcmp(u_sys->u.s, "IP") == 0) ? "IP" : "SI";
    const char *si_pressure = (p_unit && p_unit->type == J_STRING && strcmp(p_unit->u.s, "kPa") == 0) ? "kPa" : "bar";
    const char *pressure_basis = (p_basis && p_basis->type == J_STRING && strcmp(p_basis->u.s, "gauge") == 0) ? "gauge" : "abs";
    const char *enthalpy_datum = (h_datum && h_datum->type == J_STRING && strcmp(h_datum->u.s, "ASHRAE") == 0) ? "ASHRAE" : "IIR";

    JsonVal *out = json_object();
    json_obj_set(out, "unitSystem", json_string(unit_system));
    json_obj_set(out, "siPressureUnit", json_string(si_pressure));
    json_obj_set(out, "pressureBasis", json_string(pressure_basis));
    json_obj_set(out, "enthalpyDatum", json_string(enthalpy_datum));
    return out;
}

static JsonVal *normalize_scenario(const JsonVal *raw, size_t index) {
    if (!raw || raw->type != J_OBJECT) return NULL;
    const JsonVal *name_v = json_obj_get(raw, "name");
    const JsonVal *cfg_v = json_obj_get(raw, "config");
    if (!name_v || name_v->type != J_STRING) return NULL;
    if (!cfg_v || cfg_v->type != J_OBJECT) return NULL;

    const JsonVal *ref_v = json_obj_get(cfg_v, "refrigerantId");
    const JsonVal *evap_v = json_obj_get(cfg_v, "tEvapC");
    if (!ref_v || ref_v->type != J_STRING || !evap_v || evap_v->type != J_NUMBER) {
        return NULL;
    }

    char *trimmed_name = trim_and_slice_utf8(name_v->u.s, 180);
    if (!trimmed_name || trimmed_name[0] == '\0') {
        free(trimmed_name);
        return NULL;
    }

    char *id_str = NULL;
    const JsonVal *id_v = json_obj_get(raw, "id");
    if (id_v && id_v->type == J_STRING) {
        char *tmp_id = trim_and_slice_utf8(id_v->u.s, 120);
        if (tmp_id && tmp_id[0] != '\0') {
            id_str = tmp_id;
        } else {
            free(tmp_id);
        }
    }
    if (!id_str) {
        char gen[64];
        snprintf(gen, sizeof(gen), "migrated-%lld-%zu", now_epoch_ms(), index);
        id_str = xstrdup(gen);
    }

    char now_buf[40];
    now_iso8601(now_buf, sizeof(now_buf));

    const JsonVal *saved_v = json_obj_get(raw, "savedAt");
    const char *saved_at = (saved_v && saved_v->type == J_STRING && looks_like_valid_date(saved_v->u.s))
        ? saved_v->u.s
        : now_buf;

    const JsonVal *upd_v = json_obj_get(raw, "updatedAt");
    const char *updated_at = (upd_v && upd_v->type == J_STRING && looks_like_valid_date(upd_v->u.s))
        ? upd_v->u.s
        : saved_at;

    char *notes_str = NULL;
    const JsonVal *notes_v = json_obj_get(raw, "notes");
    if (notes_v && notes_v->type == J_STRING && notes_v->u.s[0] != '\0') {
        /* Preserve leading/trailing spaces except slice to 2000 chars like JS .slice(0, 2000) */
        size_t i = 0;
        size_t chars = 0;
        size_t slen = strlen(notes_v->u.s);
        while (i < slen && chars < 2000) {
            unsigned char c = (unsigned char)notes_v->u.s[i];
            size_t step = 1;
            if ((c & 0x80) == 0) step = 1;
            else if ((c & 0xE0) == 0xC0) step = 2;
            else if ((c & 0xF0) == 0xE0) step = 3;
            else if ((c & 0xF8) == 0xF0) step = 4;
            if (i + step > slen) break;
            i += step;
            chars++;
        }
        notes_str = (char *)malloc(i + 1);
        if (notes_str) {
            memcpy(notes_str, notes_v->u.s, i);
            notes_str[i] = '\0';
        }
    }

    JsonVal *out = json_object();
    json_obj_set(out, "id", json_string(id_str));
    json_obj_set(out, "name", json_string(trimmed_name));
    json_obj_set(out, "savedAt", json_string(saved_at));
    json_obj_set(out, "updatedAt", json_string(updated_at));
    if (notes_str && notes_str[0] != '\0') {
        json_obj_set(out, "notes", json_string(notes_str));
    }
    json_obj_set(out, "config", json_clone(cfg_v));

    free(id_str);
    free(trimmed_name);
    free(notes_str);
    return out;
}

static JsonVal *normalize_scenarios_array(const JsonVal *raw) {
    JsonVal *out = json_array();
    if (!raw || raw->type != J_ARRAY) return out;

    for (size_t i = 0; i < raw->u.arr.count && out->u.arr.count < MAX_SCENARIOS; i++) {
        JsonVal *item = normalize_scenario(raw->u.arr.items[i], i);
        if (!item) continue;
        const JsonVal *id_v = json_obj_get(item, "id");
        const char *orig_id = id_v ? id_v->u.s : "";

        bool dup = false;
        for (size_t k = 0; k < out->u.arr.count; k++) {
            const JsonVal *prev_id = json_obj_get(out->u.arr.items[k], "id");
            if (prev_id && strcmp(prev_id->u.s, orig_id) == 0) {
                dup = true;
                break;
            }
        }
        if (dup) {
            size_t new_len = strlen(orig_id) + 32;
            char *uniq = (char *)malloc(new_len);
            if (uniq) {
                snprintf(uniq, new_len, "%s-%zu", orig_id, i);
                json_obj_set(item, "id", json_string(uniq));
                free(uniq);
            }
        }
        json_arr_push(out, item);
    }
    return out;
}

static JsonVal *build_settings_doc(JsonVal *normalized_settings) {
    char now_buf[40];
    now_iso8601(now_buf, sizeof(now_buf));
    JsonVal *doc = json_object();
    json_obj_set(doc, "schemaVersion", json_number_d(2));
    json_obj_set(doc, "updatedAt", json_string(now_buf));
    json_obj_set(doc, "settings", normalized_settings);
    return doc;
}

static JsonVal *build_scenarios_doc(JsonVal *normalized_scenarios) {
    char now_buf[40];
    now_iso8601(now_buf, sizeof(now_buf));
    JsonVal *doc = json_object();
    json_obj_set(doc, "schemaVersion", json_number_d(2));
    json_obj_set(doc, "updatedAt", json_string(now_buf));
    json_obj_set(doc, "scenarios", normalized_scenarios);
    return doc;
}

static JsonVal *bootstrap_xdg_state(XdgPaths *paths) {
    resolve_xdg_paths(paths);
    JsonVal *warnings = json_array();
    bool migrated_from_v1 = false;

    /* 1) Settings */
    JsonVal *settings = NULL;
    char err_buf[512];
    bool exists = false;
    err_buf[0] = '\0';
    JsonVal *v2_set = read_json_file_safe(paths->settings_file, &exists, err_buf, sizeof(err_buf));
    if (exists && !v2_set) {
        char w[640];
        snprintf(w, sizeof(w), "Falha ao ler configuracoes em %.240s: %.320s", paths->settings_file, err_buf);
        json_arr_push(warnings, json_string(w));
    } else if (v2_set && v2_set->type == J_OBJECT) {
        const JsonVal *inner = json_obj_get(v2_set, "settings");
        settings = normalize_settings(inner ? inner : v2_set);
    } else if (!exists) {
        char leg1[PATH_MAX], leg2[PATH_MAX];
        join_clean_path(leg1, sizeof(leg1), paths->config_dir, "settings.v1.json");
        join_clean_path(leg2, sizeof(leg2), paths->config_dir, "settings.json");
        const char *legs[2] = {leg1, leg2};
        for (int i = 0; i < 2; i++) {
            bool leg_ex = false;
            err_buf[0] = '\0';
            JsonVal *parsed = read_json_file_safe(legs[i], &leg_ex, err_buf, sizeof(err_buf));
            if (parsed && parsed->type == J_OBJECT) {
                const JsonVal *inner = json_obj_get(parsed, "settings");
                settings = normalize_settings(inner ? inner : parsed);
                JsonVal *doc = build_settings_doc(json_clone(settings));
                char werr[512];
                if (atomic_write_json(paths->config_dir, paths->settings_file, doc, werr, sizeof(werr))) {
                    migrated_from_v1 = true;
                } else {
                    json_arr_push(warnings, json_string(werr));
                }
                json_free(doc);
                json_free(parsed);
                break;
            }
            json_free(parsed);
        }
    }
    json_free(v2_set);
    if (!settings) {
        settings = normalize_settings(NULL);
    }

    /* 2) Scenarios */
    JsonVal *scenarios = NULL;
    exists = false;
    err_buf[0] = '\0';
    JsonVal *v2_scen = read_json_file_safe(paths->scenarios_file, &exists, err_buf, sizeof(err_buf));
    if (exists && !v2_scen) {
        char w[640];
        snprintf(w, sizeof(w), "Falha ao ler cenarios em %.240s: %.320s", paths->scenarios_file, err_buf);
        json_arr_push(warnings, json_string(w));
    } else if (v2_scen && v2_scen->type == J_ARRAY) {
        scenarios = normalize_scenarios_array(v2_scen);
    } else if (v2_scen && v2_scen->type == J_OBJECT) {
        const JsonVal *inner = json_obj_get(v2_scen, "scenarios");
        if (inner && inner->type == J_ARRAY) {
            scenarios = normalize_scenarios_array(inner);
        }
    } else if (!exists) {
        char leg1[PATH_MAX], leg2[PATH_MAX];
        join_clean_path(leg1, sizeof(leg1), paths->data_dir, "scenarios.v1.json");
        join_clean_path(leg2, sizeof(leg2), paths->data_dir, "scenarios.json");
        const char *legs[2] = {leg1, leg2};
        for (int i = 0; i < 2; i++) {
            bool leg_ex = false;
            err_buf[0] = '\0';
            JsonVal *parsed = read_json_file_safe(legs[i], &leg_ex, err_buf, sizeof(err_buf));
            const JsonVal *list = NULL;
            if (parsed && parsed->type == J_ARRAY) {
                list = parsed;
            } else if (parsed && parsed->type == J_OBJECT) {
                const JsonVal *inner = json_obj_get(parsed, "scenarios");
                if (inner && inner->type == J_ARRAY) list = inner;
            }
            if (list) {
                scenarios = normalize_scenarios_array(list);
                JsonVal *doc = build_scenarios_doc(json_clone(scenarios));
                char werr[512];
                if (atomic_write_json(paths->data_dir, paths->scenarios_file, doc, werr, sizeof(werr))) {
                    migrated_from_v1 = true;
                } else {
                    json_arr_push(warnings, json_string(werr));
                }
                json_free(doc);
                json_free(parsed);
                break;
            }
            json_free(parsed);
        }
    }
    json_free(v2_scen);
    if (!scenarios) {
        scenarios = json_array();
    }

    JsonVal *resp = json_object();
    json_obj_set(resp, "schemaVersion", json_number_d(2));
    json_obj_set(resp, "storageMode", json_string("xdg"));
    json_obj_set(resp, "paths", xdg_paths_to_json(paths));
    json_obj_set(resp, "settings", settings);
    json_obj_set(resp, "scenarios", scenarios);
    json_obj_set(resp, "migratedFromV1", json_bool(migrated_from_v1));
    json_obj_set(resp, "warnings", warnings);
    return resp;
}

/* =========================================================================
 * HTTP Helpers & Static File Security
 * ========================================================================= */

static const char *status_text(int code) {
    switch (code) {
        case 200: return "OK";
        case 204: return "No Content";
        case 400: return "Bad Request";
        case 403: return "Forbidden";
        case 404: return "Not Found";
        case 405: return "Method Not Allowed";
        case 413: return "Payload Too Large";
        case 500: return "Internal Server Error";
        default: return "Error";
    }
}

static void send_http_response(
    int fd,
    int status,
    const char *content_type,
    const char *cache_control,
    const char *body,
    size_t body_len,
    bool head_only
) {
    char hdr[1024];
    int hlen = snprintf(
        hdr,
        sizeof(hdr),
        "HTTP/1.1 %d %s\r\n"
        "Content-Type: %s\r\n"
        "Content-Length: %zu\r\n"
        "Cache-Control: %s\r\n"
        "X-Content-Type-Options: nosniff\r\n"
        "Connection: close\r\n"
        "\r\n",
        status,
        status_text(status),
        content_type,
        body_len,
        cache_control
    );
    if (hlen > 0) {
        write_all_fd(fd, hdr, (size_t)hlen);
    }
    if (!head_only && body && body_len > 0) {
        write_all_fd(fd, body, body_len);
    }
}

static void send_json_resp(int fd, int status, const JsonVal *v, bool head_only) {
    size_t len = 0;
    char *txt = json_stringify(v, false, &len);
    if (!txt) {
        const char *fallback = "{\"ok\":false,\"error\":\"Erro de serializacao\"}";
        send_http_response(fd, 500, "application/json; charset=utf-8", "no-store", fallback, strlen(fallback), head_only);
        return;
    }
    send_http_response(fd, status, "application/json; charset=utf-8", "no-store", txt, len, head_only);
    free(txt);
}

static void send_error_json(int fd, int status, const char *msg, bool head_only) {
    JsonVal *obj = json_object();
    json_obj_set(obj, "ok", json_bool(false));
    json_obj_set(obj, "error", json_string(msg));
    send_json_resp(fd, status, obj, head_only);
    json_free(obj);
}

static const char *mime_for_path(const char *p) {
    const char *slash = strrchr(p, '/');
    const char *base = slash ? slash + 1 : p;
    const char *dot = strrchr(base, '.');
    if (!dot) return "application/octet-stream";
    if (strcasecmp(dot, ".html") == 0) return "text/html; charset=utf-8";
    if (strcasecmp(dot, ".js") == 0 || strcasecmp(dot, ".mjs") == 0) return "application/javascript; charset=utf-8";
    if (strcasecmp(dot, ".css") == 0) return "text/css; charset=utf-8";
    if (strcasecmp(dot, ".svg") == 0) return "image/svg+xml";
    if (strcasecmp(dot, ".json") == 0) return "application/json; charset=utf-8";
    if (strcasecmp(dot, ".png") == 0) return "image/png";
    if (strcasecmp(dot, ".woff2") == 0) return "font/woff2";
    if (strcasecmp(dot, ".woff") == 0) return "font/woff";
    if (strcasecmp(dot, ".ttf") == 0) return "font/ttf";
    if (strcasecmp(dot, ".wasm") == 0) return "application/wasm";
    if (strcasecmp(dot, ".ico") == 0) return "image/x-icon";
    return "application/octet-stream";
}

static bool decode_url_path(const char *raw, char *out, size_t out_sz) {
    size_t j = 0;
    for (size_t i = 0; raw[i] != '\0'; i++) {
        char c = raw[i];
        unsigned char decoded = (unsigned char)c;
        if (c == '%') {
            int h1 = hex_val(raw[i + 1]);
            int h2 = (h1 >= 0) ? hex_val(raw[i + 2]) : -1;
            if (h1 < 0 || h2 < 0) return false;
            decoded = (unsigned char)((h1 << 4) | h2);
            i += 2;
        }
        if (decoded == 0 || decoded == '\\') return false;
        if (j + 1 >= out_sz) return false;
        out[j++] = (char)decoded;
    }
    out[j] = '\0';
    return true;
}

static bool has_traversal_segment(const char *decoded) {
    const char *p = decoded;
    while (*p) {
        while (*p == '/') p++;
        if (!*p) break;
        const char *seg_start = p;
        while (*p && *p != '/') p++;
        size_t slen = (size_t)(p - seg_start);
        if ((slen == 2 && seg_start[0] == '.' && seg_start[1] == '.') ||
            (slen == 1 && seg_start[0] == '.')) {
            if (slen == 2) return true;
        }
    }
    return false;
}

static bool has_file_extension(const char *path) {
    const char *slash = strrchr(path, '/');
    const char *base = slash ? slash + 1 : path;
    const char *dot = strrchr(base, '.');
    return dot != NULL && dot != base && dot[1] != '\0';
}

static bool is_inside_dist(const char *resolved) {
    size_t dlen = strlen(g_dist_real);
    if (strncmp(resolved, g_dist_real, dlen) != 0) return false;
    return resolved[dlen] == '/' || resolved[dlen] == '\0';
}

static void stream_static_file(int fd, const char *filepath, bool head_only) {
    int ffd = open(filepath, O_RDONLY);
    if (ffd < 0) {
        send_error_json(fd, 404, "Arquivo nao encontrado", head_only);
        return;
    }
    struct stat st;
    if (fstat(ffd, &st) != 0 || !S_ISREG(st.st_mode)) {
        close(ffd);
        send_error_json(fd, 404, "Arquivo invalido", head_only);
        return;
    }

    const char *mime = mime_for_path(filepath);
    char hdr[1024];
    int hlen = snprintf(
        hdr,
        sizeof(hdr),
        "HTTP/1.1 200 OK\r\n"
        "Content-Type: %s\r\n"
        "Content-Length: %lld\r\n"
        "Cache-Control: no-cache\r\n"
        "X-Content-Type-Options: nosniff\r\n"
        "Connection: close\r\n"
        "\r\n",
        mime,
        (long long)st.st_size
    );
    if (hlen > 0) {
        if (!write_all_fd(fd, hdr, (size_t)hlen)) {
            close(ffd);
            return;
        }
    }
    if (!head_only) {
        char buf[32768];
        while (true) {
            ssize_t r = read(ffd, buf, sizeof(buf));
            if (r < 0) {
                if (errno == EINTR) continue;
                break;
            }
            if (r == 0) break;
            if (!write_all_fd(fd, buf, (size_t)r)) break;
        }
    }
    close(ffd);
}

static void handle_static_request(int fd, const char *raw_path, bool head_only) {
    if (strstr(raw_path, "..") != NULL || strchr(raw_path, '\\') != NULL) {
        send_error_json(fd, 403, "Acesso negado: caminho fora do diretorio autorizado", head_only);
        return;
    }

    char decoded[PATH_MAX];
    if (!decode_url_path(raw_path, decoded, sizeof(decoded))) {
        send_error_json(fd, 400, "Caminho de URL invalido", head_only);
        return;
    }

    if (has_traversal_segment(decoded)) {
        send_error_json(fd, 403, "Acesso negado: tentativa de travessia de diretorio", head_only);
        return;
    }

    const char *rel = decoded;
    while (*rel == '/') rel++;

    char candidate[PATH_MAX + 32];
    if (*rel == '\0') {
        snprintf(candidate, sizeof(candidate), "%s/index.html", g_dist_real);
    } else {
        int n = snprintf(candidate, sizeof(candidate), "%s/%s", g_dist_real, rel);
        if (n < 0 || (size_t)n >= sizeof(candidate)) {
            send_error_json(fd, 400, "Caminho demasiado longo", head_only);
            return;
        }
    }

    char resolved[PATH_MAX];
    if (realpath(candidate, resolved) != NULL) {
        if (!is_inside_dist(resolved)) {
            send_error_json(fd, 403, "Acesso negado: symlink fora de dist/", head_only);
            return;
        }
        struct stat st;
        if (stat(resolved, &st) == 0 && S_ISREG(st.st_mode)) {
            stream_static_file(fd, resolved, head_only);
            return;
        }
        if (stat(resolved, &st) == 0 && S_ISDIR(st.st_mode)) {
            char dir_idx[PATH_MAX + 32];
            int dn = snprintf(dir_idx, sizeof(dir_idx), "%s/index.html", resolved);
            char res_idx[PATH_MAX];
            if (dn > 0 && (size_t)dn < sizeof(dir_idx) && realpath(dir_idx, res_idx) != NULL && is_inside_dist(res_idx)) {
                struct stat st2;
                if (stat(res_idx, &st2) == 0 && S_ISREG(st2.st_mode)) {
                    stream_static_file(fd, res_idx, head_only);
                    return;
                }
            }
        }
    }

    /* Clean SPA fallback only for extensionless client routes */
    if (!has_file_extension(decoded)) {
        char index_path[PATH_MAX + 32];
        snprintf(index_path, sizeof(index_path), "%s/index.html", g_dist_real);
        stream_static_file(fd, index_path, head_only);
        return;
    }

    send_error_json(fd, 404, "Recurso nao encontrado", head_only);
}

/* =========================================================================
 * Request Parsing & API Routing
 * ========================================================================= */

static bool read_http_request(
    int fd,
    char *method,
    size_t method_sz,
    char *req_path,
    size_t path_sz,
    char **out_body,
    size_t *out_body_len,
    int *out_err_status,
    char *err_msg,
    size_t err_sz
) {
    *out_body = NULL;
    *out_body_len = 0;
    *out_err_status = 400;

    char *buf = (char *)malloc(MAX_HEADER_BYTES + 1);
    if (!buf) {
        *out_err_status = 500;
        snprintf(err_msg, err_sz, "Memoria insuficiente");
        return false;
    }

    size_t total = 0;
    char *hdr_end = NULL;
    while (total < MAX_HEADER_BYTES) {
        ssize_t r = recv(fd, buf + total, MAX_HEADER_BYTES - total, 0);
        if (r < 0) {
            if (errno == EINTR) continue;
            free(buf);
            return false;
        }
        if (r == 0) break;
        total += (size_t)r;
        buf[total] = '\0';
        hdr_end = strstr(buf, "\r\n\r\n");
        if (hdr_end) break;
    }

    if (!hdr_end) {
        free(buf);
        *out_err_status = (total >= MAX_HEADER_BYTES) ? 431 : 400;
        snprintf(err_msg, err_sz, "Cabecalho HTTP invalido ou ausente");
        return false;
    }

    size_t hdr_len = (size_t)(hdr_end - buf);
    size_t extra_len = total - (hdr_len + 4);

    /* Parse request line */
    char *line_end = strstr(buf, "\r\n");
    if (!line_end || line_end > hdr_end) {
        free(buf);
        snprintf(err_msg, err_sz, "Linha de requisicao HTTP invalida");
        return false;
    }
    *line_end = '\0';

    char *sp1 = strchr(buf, ' ');
    char *sp2 = sp1 ? strchr(sp1 + 1, ' ') : NULL;
    if (!sp1 || !sp2) {
        free(buf);
        snprintf(err_msg, err_sz, "Linha de requisicao HTTP malformada");
        return false;
    }
    *sp1 = '\0';
    *sp2 = '\0';

    snprintf(method, method_sz, "%s", buf);
    char *raw_target = sp1 + 1;
    char *qmark = strchr(raw_target, '?');
    if (qmark) *qmark = '\0';
    snprintf(req_path, path_sz, "%s", raw_target);

    /* Parse headers */
    long long content_length = 0;
    bool has_cl = false;
    bool chunked = false;

    char *cur = line_end + 2;
    while (cur < hdr_end) {
        char *next = strstr(cur, "\r\n");
        if (!next) break;
        *next = '\0';
        char *colon = strchr(cur, ':');
        if (colon) {
            *colon = '\0';
            char *val = colon + 1;
            while (*val == ' ' || *val == '\t') val++;
            if (strcasecmp(cur, "Content-Length") == 0) {
                errno = 0;
                char *ep = NULL;
                long long cl = strtoll(val, &ep, 10);
                if (errno != 0 || ep == val || cl < 0) {
                    free(buf);
                    *out_err_status = 400;
                    snprintf(err_msg, err_sz, "Content-Length invalido");
                    return false;
                }
                content_length = cl;
                has_cl = true;
            } else if (strcasecmp(cur, "Transfer-Encoding") == 0) {
                if (ascii_contains_ci(val, "chunked")) {
                    chunked = true;
                }
            }
        }
        cur = next + 2;
    }

    if (chunked) {
        free(buf);
        *out_err_status = 400;
        snprintf(err_msg, err_sz, "Transfer-Encoding chunked nao suportado; use Content-Length");
        return false;
    }

    if (content_length > MAX_BODY_BYTES) {
        free(buf);
        *out_err_status = 413;
        snprintf(err_msg, err_sz, "Payload excede o limite de 2 MiB");
        return false;
    }

    size_t need = has_cl ? (size_t)content_length : 0;
    if (need > 0) {
        char *body = (char *)malloc(need + 1);
        if (!body) {
            free(buf);
            *out_err_status = 500;
            snprintf(err_msg, err_sz, "Memoria insuficiente");
            return false;
        }
        size_t copied = extra_len < need ? extra_len : need;
        if (copied > 0) {
            memcpy(body, hdr_end + 4, copied);
        }
        while (copied < need) {
            ssize_t r = recv(fd, body + copied, need - copied, 0);
            if (r < 0) {
                if (errno == EINTR) continue;
                free(body);
                free(buf);
                *out_err_status = 400;
                snprintf(err_msg, err_sz, "Conexao encerrada durante leitura do corpo");
                return false;
            }
            if (r == 0) {
                free(body);
                free(buf);
                *out_err_status = 400;
                snprintf(err_msg, err_sz, "Corpo HTTP incompleto");
                return false;
            }
            copied += (size_t)r;
        }
        body[need] = '\0';
        *out_body = body;
        *out_body_len = need;
    }

    free(buf);
    return true;
}

static JsonVal *parse_json_body(const char *body, size_t body_len, char *err_buf, size_t err_sz) {
    if (!body || body_len == 0) {
        return json_object();
    }
    bool only_ws = true;
    for (size_t i = 0; i < body_len; i++) {
        if (!isspace((unsigned char)body[i])) {
            only_ws = false;
            break;
        }
    }
    if (only_ws) return json_object();
    JsonVal *v = json_parse(body, body_len);
    if (!v) {
        snprintf(err_buf, err_sz, "JSON invalido no corpo da requisicao");
        return NULL;
    }
    return v;
}

static void graceful_close_client(int fd, bool drain_unread) {
    shutdown(fd, SHUT_WR);
    if (drain_unread) {
        struct timeval drain_tv = {0, 150000}; /* 150 ms max */
        setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &drain_tv, sizeof(drain_tv));
        char discard[8192];
        size_t drained = 0;
        while (drained < (size_t)(4 * 1024 * 1024)) {
            ssize_t r = recv(fd, discard, sizeof(discard), 0);
            if (r <= 0) break;
            drained += (size_t)r;
        }
    }
    close(fd);
}

static void handle_client(int fd) {
    struct timeval tv;
    tv.tv_sec = 15;
    tv.tv_usec = 0;
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));

    char method[16] = {0};
    char req_path[PATH_MAX] = {0};
    char *body = NULL;
    size_t body_len = 0;
    int err_status = 400;
    char err_msg[256] = {0};

    if (!read_http_request(fd, method, sizeof(method), req_path, sizeof(req_path),
                           &body, &body_len, &err_status, err_msg, sizeof(err_msg))) {
        if (err_msg[0] != '\0') {
            send_error_json(fd, err_status, err_msg, false);
        }
        graceful_close_client(fd, err_status == 413 || err_status == 431);
        return;
    }

    bool head_only = (strcmp(method, "HEAD") == 0);

    if (strcmp(req_path, "/api/persistence/bootstrap") == 0 && (strcmp(method, "GET") == 0 || head_only)) {
        pthread_mutex_lock(&g_xdg_mutex);
        XdgPaths paths;
        JsonVal *resp = bootstrap_xdg_state(&paths);
        pthread_mutex_unlock(&g_xdg_mutex);
        send_json_resp(fd, 200, resp, head_only);
        json_free(resp);
        free(body);
        close(fd);
        return;
    }

    if (strcmp(req_path, "/api/persistence/settings") == 0 && strcmp(method, "PUT") == 0) {
        char perr[256] = {0};
        JsonVal *parsed = parse_json_body(body, body_len, perr, sizeof(perr));
        if (!parsed) {
            send_error_json(fd, 400, perr, false);
            free(body);
            close(fd);
            return;
        }
        const JsonVal *raw_settings = (parsed->type == J_OBJECT) ? json_obj_get(parsed, "settings") : NULL;
        JsonVal *norm = normalize_settings(raw_settings ? raw_settings : parsed);
        JsonVal *doc = build_settings_doc(norm);

        pthread_mutex_lock(&g_xdg_mutex);
        XdgPaths paths;
        resolve_xdg_paths(&paths);
        char werr[512] = {0};
        bool ok = atomic_write_json(paths.config_dir, paths.settings_file, doc, werr, sizeof(werr));
        pthread_mutex_unlock(&g_xdg_mutex);

        if (!ok) {
            send_error_json(fd, 500, werr, false);
        } else {
            JsonVal *resp = json_object();
            json_obj_set(resp, "ok", json_bool(true));
            json_obj_set(resp, "paths", xdg_paths_to_json(&paths));
            json_obj_set(resp, "document", doc);
            doc = NULL;
            send_json_resp(fd, 200, resp, false);
            json_free(resp);
        }
        json_free(doc);
        json_free(parsed);
        free(body);
        close(fd);
        return;
    }

    if (strcmp(req_path, "/api/persistence/scenarios") == 0 && strcmp(method, "PUT") == 0) {
        char perr[256] = {0};
        JsonVal *parsed = parse_json_body(body, body_len, perr, sizeof(perr));
        if (!parsed) {
            send_error_json(fd, 400, perr, false);
            free(body);
            close(fd);
            return;
        }
        const JsonVal *raw_scenarios = (parsed->type == J_OBJECT) ? json_obj_get(parsed, "scenarios") : NULL;
        JsonVal *norm = normalize_scenarios_array(raw_scenarios ? raw_scenarios : parsed);
        JsonVal *doc = build_scenarios_doc(norm);

        pthread_mutex_lock(&g_xdg_mutex);
        XdgPaths paths;
        resolve_xdg_paths(&paths);
        char werr[512] = {0};
        bool ok = atomic_write_json(paths.data_dir, paths.scenarios_file, doc, werr, sizeof(werr));
        pthread_mutex_unlock(&g_xdg_mutex);

        if (!ok) {
            send_error_json(fd, 500, werr, false);
        } else {
            JsonVal *resp = json_object();
            json_obj_set(resp, "ok", json_bool(true));
            json_obj_set(resp, "paths", xdg_paths_to_json(&paths));
            json_obj_set(resp, "document", doc);
            doc = NULL;
            send_json_resp(fd, 200, resp, false);
            json_free(resp);
        }
        json_free(doc);
        json_free(parsed);
        free(body);
        close(fd);
        return;
    }

    if (strcmp(req_path, "/api/persistence/migrate-localstorage") == 0 && strcmp(method, "POST") == 0) {
        char perr[256] = {0};
        JsonVal *parsed = parse_json_body(body, body_len, perr, sizeof(perr));
        if (!parsed) {
            send_error_json(fd, 400, perr, false);
            free(body);
            close(fd);
            return;
        }

        pthread_mutex_lock(&g_xdg_mutex);
        XdgPaths paths;
        JsonVal *boot = bootstrap_xdg_state(&paths);
        JsonVal *curr_settings = json_clone(json_obj_get(boot, "settings"));
        JsonVal *curr_scenarios = json_clone(json_obj_get(boot, "scenarios"));
        json_free(boot);

        bool merged_settings = false;
        size_t merged_count = 0;
        char werr[512] = {0};
        bool ok = true;

        const JsonVal *in_settings = (parsed->type == J_OBJECT) ? json_obj_get(parsed, "settings") : NULL;
        if (access(paths.settings_file, F_OK) != 0 && in_settings && in_settings->type == J_OBJECT) {
            json_free(curr_settings);
            curr_settings = normalize_settings(in_settings);
            JsonVal *sdoc = build_settings_doc(json_clone(curr_settings));
            ok = atomic_write_json(paths.config_dir, paths.settings_file, sdoc, werr, sizeof(werr));
            json_free(sdoc);
            if (ok) merged_settings = true;
        }

        if (ok) {
            const JsonVal *in_scenarios = (parsed->type == J_OBJECT) ? json_obj_get(parsed, "scenarios") : NULL;
            JsonVal *incoming = normalize_scenarios_array(in_scenarios);
            JsonVal *additions = json_array();

            for (size_t i = 0; i < incoming->u.arr.count; i++) {
                const JsonVal *item = incoming->u.arr.items[i];
                const char *iid = json_obj_get(item, "id")->u.s;
                const char *iname = json_obj_get(item, "name")->u.s;
                char *iname_low = ascii_lowercase_copy(iname);

                bool dup = false;
                for (size_t j = 0; j < curr_scenarios->u.arr.count; j++) {
                    const JsonVal *ex = curr_scenarios->u.arr.items[j];
                    const char *eid = json_obj_get(ex, "id")->u.s;
                    const char *ename = json_obj_get(ex, "name")->u.s;
                    if (strcmp(iid, eid) == 0) {
                        dup = true;
                        break;
                    }
                    char *ename_low = ascii_lowercase_copy(ename);
                    bool same_key = (strcmp(iid, eid) == 0 && strcmp(iname_low, ename_low) == 0);
                    free(ename_low);
                    if (same_key) {
                        dup = true;
                        break;
                    }
                }
                if (!dup) {
                    for (size_t j = 0; j < additions->u.arr.count; j++) {
                        const char *aid = json_obj_get(additions->u.arr.items[j], "id")->u.s;
                        if (strcmp(iid, aid) == 0) {
                            dup = true;
                            break;
                        }
                    }
                }
                free(iname_low);

                if (!dup && (curr_scenarios->u.arr.count + additions->u.arr.count) < MAX_SCENARIOS) {
                    json_arr_push(additions, json_clone(item));
                }
            }
            json_free(incoming);

            if (additions->u.arr.count > 0) {
                merged_count = additions->u.arr.count;
                for (size_t i = 0; i < additions->u.arr.count && curr_scenarios->u.arr.count < MAX_SCENARIOS; i++) {
                    json_arr_push(curr_scenarios, json_clone(additions->u.arr.items[i]));
                }
                JsonVal *scdoc = build_scenarios_doc(json_clone(curr_scenarios));
                ok = atomic_write_json(paths.data_dir, paths.scenarios_file, scdoc, werr, sizeof(werr));
                json_free(scdoc);
            }
            json_free(additions);
        }

        if (ok) {
            char now_buf[40];
            now_iso8601(now_buf, sizeof(now_buf));
            JsonVal *mdoc = json_object();
            json_obj_set(mdoc, "schemaVersion", json_number_d(2));
            json_obj_set(mdoc, "migratedLocalStorageAt", json_string(now_buf));
            json_obj_set(mdoc, "mergedScenariosCount", json_number_d((double)merged_count));
            json_obj_set(mdoc, "mergedSettings", json_bool(merged_settings));
            ok = atomic_write_json(paths.data_dir, paths.migration_file, mdoc, werr, sizeof(werr));
            json_free(mdoc);
        }
        pthread_mutex_unlock(&g_xdg_mutex);

        if (!ok) {
            send_error_json(fd, 500, werr, false);
        } else {
            JsonVal *resp = json_object();
            json_obj_set(resp, "ok", json_bool(true));
            json_obj_set(resp, "paths", xdg_paths_to_json(&paths));
            json_obj_set(resp, "settings", curr_settings);
            json_obj_set(resp, "scenarios", curr_scenarios);
            curr_settings = NULL;
            curr_scenarios = NULL;
            json_obj_set(resp, "mergedScenariosCount", json_number_d((double)merged_count));
            json_obj_set(resp, "mergedSettings", json_bool(merged_settings));
            send_json_resp(fd, 200, resp, false);
            json_free(resp);
        }
        json_free(curr_settings);
        json_free(curr_scenarios);
        json_free(parsed);
        free(body);
        close(fd);
        return;
    }

    if (strncmp(req_path, "/api/", 5) == 0) {
        send_error_json(fd, 404, "Endpoint nao encontrado", head_only);
        free(body);
        close(fd);
        return;
    }

    if (strcmp(method, "GET") != 0 && !head_only) {
        send_error_json(fd, 405, "Metodo nao permitido", false);
        free(body);
        close(fd);
        return;
    }

    handle_static_request(fd, req_path, head_only);
    free(body);
    close(fd);
}

static void *worker_thread(void *arg) {
    int fd = *(int *)arg;
    free(arg);
    handle_client(fd);
    return NULL;
}

int main(int argc, char **argv) {
    if (argc < 2) {
        fprintf(stderr, "Uso: %s <dist_dir> [porta]\n", argv[0]);
        return 1;
    }

    const char *dist_arg = argv[1];
    long port_long = 0;
    if (argc >= 3 && argv[2][0] != '\0') {
        char *ep = NULL;
        errno = 0;
        port_long = strtol(argv[2], &ep, 10);
        if (errno != 0 || ep == argv[2] || *ep != '\0' || port_long < 0 || port_long > 65535) {
            fprintf(stderr, "Erro: porta invalida '%s' (permitido: 0..65535)\n", argv[2]);
            return 1;
        }
    }

    if (realpath(dist_arg, g_dist_real) == NULL) {
        fprintf(stderr, "Erro: diretorio dist invalido (%s): %s\n", dist_arg, strerror(errno));
        return 1;
    }
    struct stat dist_st;
    if (stat(g_dist_real, &dist_st) != 0 || !S_ISDIR(dist_st.st_mode)) {
        fprintf(stderr, "Erro: %s nao e um diretorio valido\n", g_dist_real);
        return 1;
    }

    signal(SIGPIPE, SIG_IGN);
    struct sigaction sa;
    memset(&sa, 0, sizeof(sa));
    sa.sa_handler = handle_signal;
    sigemptyset(&sa.sa_mask);
    sigaction(SIGINT, &sa, NULL);
    sigaction(SIGTERM, &sa, NULL);
    sigaction(SIGHUP, &sa, NULL);

    int listen_fd = socket(AF_INET, SOCK_STREAM, 0);
    if (listen_fd < 0) {
        fprintf(stderr, "Erro ao criar socket IPv4: %s\n", strerror(errno));
        return 1;
    }

    int opt = 1;
    setsockopt(listen_fd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK); /* 127.0.0.1 exclusively */
    addr.sin_port = htons((uint16_t)port_long);

    if (bind(listen_fd, (struct sockaddr *)&addr, sizeof(addr)) != 0) {
        int e = errno;
        fprintf(stderr, "Erro ao vincular 127.0.0.1:%ld: %s\n", port_long, strerror(e));
        close(listen_fd);
        return 2;
    }

    if (listen(listen_fd, 64) != 0) {
        fprintf(stderr, "Erro em listen(): %s\n", strerror(errno));
        close(listen_fd);
        return 1;
    }

    struct sockaddr_in bound_addr;
    socklen_t bound_len = sizeof(bound_addr);
    if (getsockname(listen_fd, (struct sockaddr *)&bound_addr, &bound_len) != 0) {
        fprintf(stderr, "Erro ao consultar porta vinculada: %s\n", strerror(errno));
        close(listen_fd);
        return 1;
    }

    printf("LISTENING %u\n", (unsigned int)ntohs(bound_addr.sin_port));
    fflush(stdout);

    while (g_running) {
        struct pollfd pfd;
        pfd.fd = listen_fd;
        pfd.events = POLLIN;
        pfd.revents = 0;

        int pr = poll(&pfd, 1, 200);
        if (pr < 0) {
            if (errno == EINTR) continue;
            break;
        }
        if (pr == 0) continue;

        if (pfd.revents & POLLIN) {
            int client_fd = accept(listen_fd, NULL, NULL);
            if (client_fd < 0) {
                if (errno == EINTR || errno == EAGAIN || errno == EWOULDBLOCK) continue;
                break;
            }
            int *fd_arg = (int *)malloc(sizeof(int));
            if (!fd_arg) {
                close(client_fd);
                continue;
            }
            *fd_arg = client_fd;

            pthread_attr_t attr;
            pthread_attr_init(&attr);
            pthread_attr_setdetachstate(&attr, PTHREAD_CREATE_DETACHED);
            pthread_attr_setstacksize(&attr, 512 * 1024);

            pthread_t tid;
            if (pthread_create(&tid, &attr, worker_thread, fd_arg) != 0) {
                pthread_attr_destroy(&attr);
                free(fd_arg);
                handle_client(client_fd);
            } else {
                pthread_attr_destroy(&attr);
            }
        }
    }

    close(listen_fd);
    return 0;
}
