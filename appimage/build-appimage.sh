#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(node -p "require('${ROOT_DIR}/package.json').version")"
OUT_DIR="${ROOT_DIR}/.appimage-out"
STAGE_DIR="${OUT_DIR}/AppDir"
APPIMAGE_OUT="${OUT_DIR}/Isobar-${VERSION}-x86_64.AppImage"
RUNTIME_FILE="${ROOT_DIR}/appimage/runtime-x86_64"
DIST_DESKTOP_DIR="${ROOT_DIR}/dist-desktop"

cd "$ROOT_DIR"
if [ ! -f "${DIST_DESKTOP_DIR}/index.html" ] || [ "${REBUILD_DESKTOP:-0}" = "1" ]; then
  echo "[1/5] Compilando aplicação desktop offline (dist-desktop/)..."
  npm run build:desktop
else
  echo "[1/5] Reutilizando dist-desktop/ pré-compilado."
fi

echo "[2/5] Montando estrutura AppDir (Type 2) e compilando binários nativos C..."
rm -rf "$STAGE_DIR"
mkdir -p "${STAGE_DIR}/usr/share/isobar" "${STAGE_DIR}/usr/share/doc/isobar" "${STAGE_DIR}/usr/bin"
cp -r "${ROOT_DIR}/appimage/AppDir/." "${STAGE_DIR}/"
cp -r "${DIST_DESKTOP_DIR}" "${STAGE_DIR}/usr/share/isobar/dist"
rm -rf "${STAGE_DIR}/usr/share/isobar/dist/assets/aistudio"

# Keep desktop file version aligned with package.json
sed -i "s/^X-AppImage-Version=.*/X-AppImage-Version=${VERSION}/" "${STAGE_DIR}/isobar.desktop"

for doc in LICENSE LICENSES.md THIRD_PARTY_NOTICES.md README.md BUILD.md CHANGELOG.md SECURITY.md CONTRIBUTING.md TEST_REPORT.md; do
  if [ -f "${ROOT_DIR}/${doc}" ]; then
    cp "${ROOT_DIR}/${doc}" "${STAGE_DIR}/usr/share/doc/isobar/${doc}"
  fi
done

if [ -d "${ROOT_DIR}/licenses" ]; then
  cp -r "${ROOT_DIR}/licenses" "${STAGE_DIR}/usr/share/doc/isobar/licenses"
fi

gcc -O2 -s -Wall -Wextra -Werror -pthread "${ROOT_DIR}/appimage/isobar-server.c" -o "${STAGE_DIR}/usr/bin/isobar-server"
gcc -O2 -s -Wall -Wextra -Werror "${ROOT_DIR}/appimage/isobar-webview.c" -ldl -o "${STAGE_DIR}/usr/bin/isobar-webview"
chmod +x "${STAGE_DIR}/AppRun" "${STAGE_DIR}/usr/bin/isobar-server" "${STAGE_DIR}/usr/bin/isobar-webview"

if [ ! -f "$RUNTIME_FILE" ]; then
  echo "Erro: runtime oficial AppImage Type 2 ausente em ${RUNTIME_FILE}." >&2
  exit 1
fi

# Strict GLIBC symbol baseline gate across ALL ELF files in AppDir + external runtime-x86_64
if ! command -v objdump >/dev/null 2>&1; then
  echo "ERRO: objdump ausente — impossível validar o baseline GLIBC_2.34." >&2
  exit 1
fi

echo "[GLIBC] Validando baseline GLIBC_2.34 em todos os arquivos ELF de AppDir e no runtime-x86_64..."
python3 - "$STAGE_DIR" "$RUNTIME_FILE" <<'PYGLIBC'
import os, re, subprocess, sys

stage_dir, runtime_file = sys.argv[1], sys.argv[2]
MAX_ALLOWED = (2, 34)
GLIBC_RE = re.compile(r"GLIBC_(\d+)\.(\d+)")

def is_elf(path):
    try:
        with open(path, "rb") as f:
            return f.read(4) == b"\x7fELF"
    except OSError:
        return False

def check_elf(path, label, is_runtime=False):
    if not os.path.isfile(path):
        raise SystemExit(f"ERRO [GLIBC]: arquivo ausente: {label}")
    if not is_elf(path):
        if is_runtime:
            raise SystemExit(f"ERRO [GLIBC]: runtime externo não é um arquivo ELF válido: {label}")
        return False
    proc = subprocess.run(
        ["objdump", "-T", path],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    if proc.returncode != 0:
        raise SystemExit(
            f"ERRO [GLIBC]: falha ao examinar {label} com objdump -T (rc={proc.returncode}): {proc.stderr.strip()}"
        )
    versions = sorted({(int(m.group(1)), int(m.group(2))) for m in GLIBC_RE.finditer(proc.stdout)})
    if not versions:
        # Confirm static linkage with readelf/objdump -f when no dynamic GLIBC symbols exist
        fproc = subprocess.run(
            ["objdump", "-f", path],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        if fproc.returncode != 0:
            raise SystemExit(f"ERRO [GLIBC]: falha ao ler cabeçalho ELF de {label}")
        print(f"  {label}: OK (sem símbolos dinâmicos GLIBC — link estático/PIE)")
        return True
    max_v = versions[-1]
    max_str = f"GLIBC_{max_v[0]}.{max_v[1]}"
    if max_v > MAX_ALLOWED:
        raise SystemExit(
            f"ERRO [GLIBC]: {label} requer {max_str}, acima do baseline permitido GLIBC_2.34 "
            "(compile em Ubuntu 22.04/GLIBC<=2.34 para compatibilidade ampla)."
        )
    print(f"  {label}: OK (máximo requerido = {max_str})")
    return True

# 1) Runtime externo obrigatório
check_elf(runtime_file, "appimage/runtime-x86_64", is_runtime=True)

# 2) Todos os arquivos ELF dentro de AppDir (por cabeçalho real, independentemente de extensão)
elf_count = 0
for root, _dirs, files in os.walk(stage_dir):
    for name in sorted(files):
        full = os.path.join(root, name)
        if os.path.islink(full):
            continue
        rel = os.path.relpath(full, stage_dir)
        if check_elf(full, f"AppDir/{rel}"):
            elf_count += 1

if elf_count == 0:
    raise SystemExit("ERRO [GLIBC]: nenhum binário ELF encontrado dentro de AppDir.")
print(f"  Total verificado: {elf_count} ELF(s) em AppDir + runtime-x86_64 (todos <= GLIBC_2.34).")
PYGLIBC

if command -v desktop-file-validate >/dev/null 2>&1; then
  echo "[3/5] Validando isobar.desktop..."
  desktop-file-validate "${STAGE_DIR}/isobar.desktop"
else
  echo "[3/5] desktop-file-validate ausente — prosseguindo para empacotamento."
fi

if [ ! -f "$RUNTIME_FILE" ]; then
  echo "Erro: runtime oficial AppImage Type 2 ausente em ${RUNTIME_FILE}." >&2
  exit 1
fi

if command -v appimagetool >/dev/null 2>&1; then
  echo "[4/5] Empacotando AppImage Type 2 oficial com appimagetool + SquashFS..."
  ARCH=x86_64 appimagetool --runtime-file "$RUNTIME_FILE" "$STAGE_DIR" "$APPIMAGE_OUT"
elif command -v mksquashfs >/dev/null 2>&1; then
  echo "[4/5] Empacotando AppImage Type 2 com runtime-x86_64 + mksquashfs..."
  mksquashfs "$STAGE_DIR" "${OUT_DIR}/payload.squashfs" -root-owned -noappend -comp zstd >/dev/null
  cat "$RUNTIME_FILE" "${OUT_DIR}/payload.squashfs" > "$APPIMAGE_OUT"
  rm -f "${OUT_DIR}/payload.squashfs"
elif command -v python3 >/dev/null 2>&1 && [ -f "${ROOT_DIR}/appimage/make_squashfs.py" ]; then
  echo "[4/5] Empacotando AppImage Type 2 oficial (runtime-x86_64 + SquashFS 4.0 zlib)..."
  python3 "${ROOT_DIR}/appimage/make_squashfs.py" "$STAGE_DIR" "${OUT_DIR}/payload.squashfs"
  cat "$RUNTIME_FILE" "${OUT_DIR}/payload.squashfs" > "$APPIMAGE_OUT"
  rm -f "${OUT_DIR}/payload.squashfs"
else
  echo "Erro: nenhuma ferramenta válida para gerar AppImage Type 2 encontrada." >&2
  echo "Instale 'appimagetool' ou 'squashfs-tools' (mksquashfs), ou garanta 'python3' + appimage/make_squashfs.py." >&2
  exit 1
fi

chmod +x "$APPIMAGE_OUT"

echo "[5/5] Verificando integridade ELF x86_64, magic AI\\x02 e SquashFS do AppImage gerado..."
python3 - "$APPIMAGE_OUT" "$RUNTIME_FILE" <<'PYEOF'
import os, struct, sys

appimage_path, runtime_path = sys.argv[1], sys.argv[2]
runtime_size = os.path.getsize(runtime_path)
with open(appimage_path, "rb") as f:
    hdr = f.read(20)
    if hdr[:4] != b"\x7fELF":
        raise SystemExit("ERRO: cabeçalho ELF ausente")
    if hdr[4] != 2 or struct.unpack("<H", hdr[18:20])[0] != 62:
        raise SystemExit("ERRO: arquitetura não é ELF64 x86_64")
    if hdr[8:11] != b"AI\x02":
        raise SystemExit(f"ERRO: assinatura AppImage Type 2 esperada AI\\x02, obtido {hdr[8:11]!r}")
    f.seek(runtime_size)
    sq_magic = f.read(4)
    if sq_magic != b"hsqs":
        raise SystemExit(f"ERRO: magic SquashFS esperado b'hsqs', obtido {sq_magic!r}")
print(f"OK: AppImage Type 2 válido ({os.path.getsize(appimage_path)} bytes, runtime={runtime_size} bytes)")
PYEOF

sha256sum "$APPIMAGE_OUT"
