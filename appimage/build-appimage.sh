#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="${ROOT_DIR}/.appimage-out"
STAGE_DIR="${OUT_DIR}/AppDir"
APPIMAGE_OUT="${OUT_DIR}/Isobar-2.1.1-x86_64.AppImage"
RUNTIME_FILE="${ROOT_DIR}/appimage/runtime-x86_64"

echo "[1/5] Compilando aplicação web offline (dist/)..."
cd "$ROOT_DIR"
npm run build

echo "[2/5] Montando estrutura AppDir (Type 2) e compilando binários nativos C (isobar-server e isobar-webview)..."
rm -rf "$STAGE_DIR"
mkdir -p "${STAGE_DIR}/usr/share/isobar" "${STAGE_DIR}/usr/share/doc/isobar" "${STAGE_DIR}/usr/bin"
cp -r "${ROOT_DIR}/appimage/AppDir/." "${STAGE_DIR}/"
cp -r "${ROOT_DIR}/dist" "${STAGE_DIR}/usr/share/isobar/dist"
rm -rf "${STAGE_DIR}/usr/share/isobar/dist/assets/aistudio"

for doc in LICENSE LICENSES.md THIRD_PARTY_NOTICES.md README.md BUILD.md CHANGELOG.md TEST_REPORT.md; do
  if [ -f "${ROOT_DIR}/${doc}" ]; then
    cp "${ROOT_DIR}/${doc}" "${STAGE_DIR}/usr/share/doc/isobar/${doc}"
  fi
done

gcc -O2 -s -Wall -Wextra -Werror -pthread "${ROOT_DIR}/appimage/isobar-server.c" -o "${STAGE_DIR}/usr/bin/isobar-server"
gcc -O2 -s -Wall "${ROOT_DIR}/appimage/isobar-webview.c" -ldl -o "${STAGE_DIR}/usr/bin/isobar-webview"
chmod +x "${STAGE_DIR}/AppRun" "${STAGE_DIR}/usr/bin/isobar-server" "${STAGE_DIR}/usr/bin/isobar-webview"

if command -v desktop-file-validate >/dev/null 2>&1; then
  echo "[3/5] Validando isobar.desktop..."
  desktop-file-validate "${STAGE_DIR}/isobar.desktop"
else
  echo "[3/5] desktop-file-validate ausente — prosseguindo para empacotamento."
fi

if command -v appimagetool >/dev/null 2>&1; then
  echo "[4/5] Empacotando AppImage Type 2 oficial com appimagetool + SquashFS..."
  if [ -f "$RUNTIME_FILE" ]; then
    ARCH=x86_64 appimagetool --runtime-file "$RUNTIME_FILE" "$STAGE_DIR" "$APPIMAGE_OUT"
  else
    ARCH=x86_64 appimagetool "$STAGE_DIR" "$APPIMAGE_OUT"
  fi
elif command -v mksquashfs >/dev/null 2>&1 && [ -f "$RUNTIME_FILE" ]; then
  echo "[4/5] Empacotando AppImage Type 2 com runtime-x86_64 + mksquashfs..."
  mksquashfs "$STAGE_DIR" "${OUT_DIR}/payload.squashfs" -root-owned -noappend -comp zstd >/dev/null
  cat "$RUNTIME_FILE" "${OUT_DIR}/payload.squashfs" > "$APPIMAGE_OUT"
  rm -f "${OUT_DIR}/payload.squashfs"
  chmod +x "$APPIMAGE_OUT"
elif command -v python3 >/dev/null 2>&1 && [ -f "${ROOT_DIR}/appimage/make_squashfs.py" ] && [ -f "$RUNTIME_FILE" ]; then
  echo "[4/5] Empacotando AppImage Type 2 oficial (runtime-x86_64 + SquashFS 4.0 zlib)..."
  python3 "${ROOT_DIR}/appimage/make_squashfs.py" "$STAGE_DIR" "${OUT_DIR}/payload.squashfs"
  cat "$RUNTIME_FILE" "${OUT_DIR}/payload.squashfs" > "$APPIMAGE_OUT"
  rm -f "${OUT_DIR}/payload.squashfs"
  chmod +x "$APPIMAGE_OUT"
elif [ -f "${ROOT_DIR}/appimage/runtime.c" ]; then
  echo "[4/5] Empacotando AppImage auto-extraível (runtime.c + tar.gz)..."
  RUNTIME_BIN="${OUT_DIR}/runtime-elf"
  PAYLOAD_TGZ="${OUT_DIR}/payload.tar.gz"
  gcc -O2 -s -Wall "${ROOT_DIR}/appimage/runtime.c" -o "$RUNTIME_BIN"
  tar -czf "$PAYLOAD_TGZ" -C "$STAGE_DIR" .
  cat "$RUNTIME_BIN" <(printf '__COOLTOOLS_APPIMAGE_TARGZ_V1__\n') "$PAYLOAD_TGZ" > "$APPIMAGE_OUT"
  rm -f "$RUNTIME_BIN" "$PAYLOAD_TGZ"
  chmod +x "$APPIMAGE_OUT"
else
  echo "Erro: appimagetool, mksquashfs ou python3 + make_squashfs.py é necessário." >&2
  exit 1
fi

echo "[5/5] Concluído: $APPIMAGE_OUT"
sha256sum "$APPIMAGE_OUT"
