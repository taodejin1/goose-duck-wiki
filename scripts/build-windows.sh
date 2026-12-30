#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
FRONTEND_DIR="$ROOT_DIR/frontend"
BACKEND_DIR="$ROOT_DIR/backend"
EMBED_DIST_DIR="$BACKEND_DIR/internal/webui/dist"
RELEASE_ROOT="$ROOT_DIR/dist-release"
PKG_DIR="$RELEASE_ROOT/goose-duck-wiki-windows"
ZIP_PATH="$RELEASE_ROOT/goose-duck-wiki-windows.zip"

cleanup() {
  rm -rf "$EMBED_DIST_DIR"
}
trap cleanup EXIT

echo "==> 1. 构建前端 (frontend/dist)"
source "$HOME/.nvm/nvm.sh"
nvm use 22.17.1 >/dev/null
cd "$FRONTEND_DIR"
npm run build

echo "==> 2. 同步前端静态资源到 Go embed 目录"
rm -rf "$EMBED_DIST_DIR"
mkdir -p "$EMBED_DIST_DIR"
cp -R "$FRONTEND_DIR/dist/." "$EMBED_DIST_DIR/"

echo "==> 3. 交叉编译 Windows amd64 单文件程序"
export PATH="$HOME/.local/go/bin:$HOME/go/bin:$PATH"
rm -rf "$PKG_DIR" "$ZIP_PATH"
mkdir -p "$PKG_DIR"

cd "$BACKEND_DIR"
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build \
  -tags embed_web \
  -trimpath \
  -ldflags="-s -w" \
  -o "$PKG_DIR/goose-duck-wiki.exe" .

cat > "$PKG_DIR/使用说明.txt" <<'EOF'
鹅鸭杀手游图鉴 & 单局记牌器（Windows 便携版）
================================================

使用方法：
1. 将本压缩包完整解压到任意文件夹（不要直接在压缩包内双击运行）。
2. 双击 goose-duck-wiki.exe 启动。
3. 浏览器会自动打开：
   - 图鉴首页：http://localhost:8080
   - 单局记牌器：http://localhost:8080/tracker
   （若 8080 端口被占用，程序会自动切换 8081~8090 并在黑色窗口中提示实际地址）
4. 用完直接关闭黑色命令行窗口，或按 Ctrl+C 即可退出。

注意事项：
- 若 Windows Defender SmartScreen 提示“未知发布者”，点击“更多信息 -> 仍要运行”即可。
- 首次启动会自动在同级目录生成 data\goose_duck.db（内置最新 86 个角色及职业基准评分）和 uploads\ 目录。
- 管理后台默认口令：dev-admin-123（如需自定义，可在启动前设置环境变量 ADMIN_TOKEN）。
- 备份数据只需保存同级目录的 data\ 和 uploads\ 文件夹。
- 单局记牌器的每局记录保存在浏览器本地（localStorage）中。
EOF

echo "==> 4. 打包 Zip 压缩包"
cd "$RELEASE_ROOT"
zip -r -q "$ZIP_PATH" "goose-duck-wiki-windows"

echo "==> 完成！"
ls -lh "$PKG_DIR/goose-duck-wiki.exe" "$ZIP_PATH"
