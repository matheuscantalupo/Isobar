#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="${ROOT_DIR}/.appimage-out"
STAGE_DIR="${OUT_DIR}/AppDir"
APPIMAGE_OUT="${OUT_DIR}/Isobar-1.0-x86_64.AppImage"
RUNTIME_FILE="${ROOT_DIR}/appimage/runtime-x86_64"

echo "[1/4] Compilando aplicação web offline (dist/)..."
cd "$ROOT_DIR"
npm run build

echo "[2/4] Montando estrutura AppDir (Type 2) e compilando janela nativa GTK4/GTK3 WebKitGTK..."
rm -rf "$STAGE_DIR"
mkdir -p "${STAGE_DIR}/usr/share/isobar" "${STAGE_DIR}/usr/bin"
cp -r "${ROOT_DIR}/appimage/AppDir/." "${STAGE_DIR}/"
cp -r "${ROOT_DIR}/dist" "${STAGE_DIR}/usr/share/isobar/dist"
gcc -O2 -s -Wall "${ROOT_DIR}/appimage/isobar-webview.c" -ldl -o "${STAGE_DIR}/usr/bin/isobar-webview"
chmod +x "${STAGE_DIR}/AppRun" "${STAGE_DIR}/usr/bin/isobar-webview"

if command -v appimagetool >/dev/null 2>&1; then
  echo "[3/4] Empacotando AppImage Type 2 oficial com appimagetool + SquashFS..."
  if [ -f "$RUNTIME_FILE" ]; then
    ARCH=x86_64 appimagetool --runtime-file "$RUNTIME_FILE" "$STAGE_DIR" "$APPIMAGE_OUT"
  else
    ARCH=x86_64 appimagetool "$STAGE_DIR" "$APPIMAGE_OUT"
  fi
elif command -v mksquashfs >/dev/null 2>&1 && [ -f "$RUNTIME_FILE" ]; then
  echo "[3/4] Empacotando AppImage Type 2 com runtime-x86_64 + mksquashfs..."
  mksquashfs "$STAGE_DIR" "${OUT_DIR}/payload.squashfs" -root-owned -noappend -comp zstd >/dev/null
  cat "$RUNTIME_FILE" "${OUT_DIR}/payload.squashfs" > "$APPIMAGE_OUT"
  chmod +x "$APPIMAGE_OUT"
else
  echo "Erro: appimagetool ou mksquashfs é necessário para gerar AppImage Type 2." >&2
  exit 1
fi

echo "[4/4] Concluído: $APPIMAGE_OUT"
sha256sum "$APPIMAGE_OUT"
