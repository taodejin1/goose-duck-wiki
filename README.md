# 《鹅鸭杀》手游角色图鉴（Go + React 19.3 + SQLite）

轻量、移动端优先的《鹅鸭杀》手游角色介绍文档与互动图鉴，支持：

- **角色资料浏览**：按鹅 / 鸭 / 中立阵营筛选、关键词搜索、按强度或收藏排序
- **强度打星**：免登录（基于浏览器 `localStorage` 匿名设备 ID）提交或修改 1~5 星评分，事务内实时重算均分与人数
- **角色收藏**：一键收藏 / 取消收藏，“我的收藏”独立筛选与导航角标
- **简易后台管理页 (`/admin`)**：环境变量口令（`ADMIN_TOKEN`）保护，支持新增 / 编辑 / 删除角色与上传头像图片

## 环境要求

- **Go 1.22+**（本机已安装 Go 1.27.5 至 `~/.local/go`）
- **Node.js 22+**（通过 `nvm use` 自动切换到 `frontend/.nvmrc` 指定的 `22.17.1`）

## 本地启动

### 1. 启动后端（`:8080`）

```bash
cd backend
go run .
```

首次启动会自动创建 `backend/data/goose_duck.db` 并导入 15 个经典角色种子数据。

### 2. 启动前端（`:5173`）

```bash
cd frontend
nvm use
npm install   # 首次需要
npm run dev
```

打开浏览器访问：
- 图鉴首页：`http://localhost:5173`
- 简易后台：`http://localhost:5173/admin`（本地默认口令：`dev-admin-123`）

## 后端环境变量

| 变量名 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `PORT` | `8080` | HTTP 监听端口 |
| `DB_PATH` | `./data/goose_duck.db` | SQLite 数据库文件路径 |
| `UPLOAD_DIR` | `./uploads` | 上传头像保存目录 |
| `ADMIN_TOKEN` | `dev-admin-123` | 后台管理口令（上线前请务必修改） |
| `CORS_ORIGIN` | `*` | 允许的跨域来源 |

## 接口一览

| 方法与路径 | 说明 |
| :--- | :--- |
| `GET /api/health` | 健康检查 |
| `GET /api/roles` | 角色列表（支持 `faction`、`q`、`sort`、`favorites=true`） |
| `GET /api/roles/:id` | 角色详情（支持数字 ID 或 `slug`） |
| `PUT /api/roles/:id/rating` | 提交/修改 1~5 星评分（需 `X-Visitor-Id`） |
| `DELETE /api/roles/:id/rating` | 清除我的评分（需 `X-Visitor-Id`） |
| `POST /api/roles/:id/favorite` | 收藏角色（需 `X-Visitor-Id`） |
| `DELETE /api/roles/:id/favorite` | 取消收藏（需 `X-Visitor-Id`） |
| `GET /api/admin/verify` | 校验管理口令（需 `X-Admin-Token`） |
| `POST /api/admin/roles` | 新增角色（需 `X-Admin-Token`） |
| `PUT /api/admin/roles/:id` | 编辑角色（需 `X-Admin-Token`） |
| `DELETE /api/admin/roles/:id` | 删除角色并清理关联评分/收藏（需 `X-Admin-Token`） |
| `POST /api/admin/upload` | 上传角色头像（`file`，PNG/JPEG/WebP/GIF，≤ 2MB） |

## 测试与构建

```bash
# 后端测试与零 CGO 编译检查
cd backend && go test -v ./... && CGO_ENABLED=0 go build -o /tmp/ggd-server .

# 前端类型检查与生产构建
cd frontend && npx tsc --noEmit && npm run build
```

> 玩家自制非官方攻略文档，仅作学习与交流用途。
