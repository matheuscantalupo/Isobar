#define _POSIX_C_SOURCE 200809L
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <unistd.h>

#define MAGIC_LEN 32

static void build_magic(char out[MAGIC_LEN]) {
    const char *p1 = "__COOLTOOLS_";
    const char *p2 = "APPIMAGE_TARGZ_V1__\n";
    memcpy(out, p1, 12);
    memcpy(out + 12, p2, 20);
}

static long find_payload_offset(FILE *fp) {
    char magic[MAGIC_LEN];
    build_magic(magic);

    unsigned char buf[65536];
    size_t n;
    long pos = 0;
    long last_offset = -1;

    if (fseek(fp, 0, SEEK_SET) != 0) return -1;
    while ((n = fread(buf, 1, sizeof(buf), fp)) > 0) {
        for (size_t i = 0; i + MAGIC_LEN <= n; i++) {
            if (memcmp(buf + i, magic, MAGIC_LEN) == 0) {
                last_offset = pos + (long)i + MAGIC_LEN;
            }
        }
        if (n < sizeof(buf)) break;
        pos += (long)(n - MAGIC_LEN);
        if (fseek(fp, pos, SEEK_SET) != 0) return -1;
    }
    return last_offset;
}

static int extract_payload(const char *exe_path, long offset, const char *dest_dir) {
    FILE *fp = fopen(exe_path, "rb");
    if (!fp) {
        perror("fopen self");
        return 1;
    }
    if (fseek(fp, offset, SEEK_SET) != 0) {
        perror("fseek payload");
        fclose(fp);
        return 1;
    }

    int pipefd[2];
    if (pipe(pipefd) != 0) {
        perror("pipe");
        fclose(fp);
        return 1;
    }

    pid_t pid = fork();
    if (pid < 0) {
        perror("fork");
        fclose(fp);
        return 1;
    }

    if (pid == 0) {
        close(pipefd[1]);
        dup2(pipefd[0], STDIN_FILENO);
        close(pipefd[0]);
        execlp("tar", "tar", "-xzf", "-", "-C", dest_dir, (char *)NULL);
        _exit(127);
    }

    close(pipefd[0]);
    unsigned char buf[32768];
    size_t n;
    while ((n = fread(buf, 1, sizeof(buf), fp)) > 0) {
        size_t written = 0;
        while (written < n) {
            ssize_t w = write(pipefd[1], buf + written, n - written);
            if (w <= 0) break;
            written += (size_t)w;
        }
    }
    close(pipefd[1]);
    fclose(fp);

    int status = 0;
    waitpid(pid, &status, 0);
    return WIFEXITED(status) ? WEXITSTATUS(status) : 1;
}

static void rm_rf(const char *dir) {
    pid_t pid = fork();
    if (pid == 0) {
        execlp("rm", "rm", "-rf", dir, (char *)NULL);
        _exit(1);
    } else if (pid > 0) {
        int st = 0;
        waitpid(pid, &st, 0);
    }
}

int main(int argc, char **argv) {
    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--appimage-version") == 0) {
            printf("Isobar AppImage Runtime 2.0 (x86_64, no-FUSE self-extracting)\n");
            return 0;
        }
        if (strcmp(argv[i], "--appimage-help") == 0 || strcmp(argv[i], "--help") == 0) {
            printf("Isobar — Suíte Termodinâmica de Refrigeração Linux .AppImage\n");
            printf("Uso: %s [OPÇÕES]\n", argv[0]);
            printf("  --appimage-extract    Extrai o conteúdo AppDir para ./squashfs-root\n");
            printf("  --appimage-version    Exibe a versão do runtime AppImage\n");
            return 0;
        }
    }

    char exe_path[4096];
    ssize_t len = readlink("/proc/self/exe", exe_path, sizeof(exe_path) - 1);
    if (len < 0) {
        perror("readlink /proc/self/exe");
        return 1;
    }
    exe_path[len] = '\0';

    FILE *fp = fopen(exe_path, "rb");
    if (!fp) {
        perror("fopen");
        return 1;
    }
    long offset = find_payload_offset(fp);
    fclose(fp);

    if (offset < 0) {
        fprintf(stderr, "Erro: payload AppDir não encontrado dentro do .AppImage.\n");
        return 1;
    }

    for (int i = 1; i < argc; i++) {
        if (strcmp(argv[i], "--appimage-extract") == 0) {
            mkdir("squashfs-root", 0755);
            if (extract_payload(exe_path, offset, "squashfs-root") != 0) {
                fprintf(stderr, "Falha ao extrair AppDir para ./squashfs-root\n");
                return 1;
            }
            printf("Extraído com sucesso em: squashfs-root/\n");
            return 0;
        }
    }

    char tmp_template[] = "/tmp/isobar-appimage-XXXXXX";
    char *tmpdir = mkdtemp(tmp_template);
    if (!tmpdir) {
        perror("mkdtemp");
        return 1;
    }

    if (extract_payload(exe_path, offset, tmpdir) != 0) {
        fprintf(stderr, "Falha ao descompactar payload Isobar.\n");
        rm_rf(tmpdir);
        return 1;
    }

    char apprun_path[4096];
    snprintf(apprun_path, sizeof(apprun_path), "%s/AppRun", tmpdir);
    setenv("APPDIR", tmpdir, 1);
    setenv("APPIMAGE", exe_path, 1);

    pid_t pid = fork();
    if (pid == 0) {
        argv[0] = apprun_path;
        execv(apprun_path, argv);
        perror("execv AppRun");
        _exit(127);
    }

    int status = 0;
    if (pid > 0) {
        waitpid(pid, &status, 0);
    }
    rm_rf(tmpdir);
    return WIFEXITED(status) ? WEXITSTATUS(status) : 1;
}
