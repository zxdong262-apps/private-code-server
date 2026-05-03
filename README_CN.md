# Private Code Server

[English](README.md) | 中文

一个 Cloudflare Worker，向经过身份验证的客户端提供私有 GitHub 仓库的 tarball 包。

## 接口

| 接口 | 需要认证 | 说明 |
|------|----------|------|
| `GET /health` | 否 | 返回 `OK` |
| `GET /code?repository={owner/repo}&branch={branch_or_commit}` | 是 | 返回仓库 tarball 包 |

## 身份验证

`/code` 接口要求 `X-API-Secret` 请求头与 `API_SECRET` 环境变量匹配。

```
GET /code?repository=owner/repo&branch=main
X-API-Secret: your-secret-here
```

如果 secret 缺失或不正确，返回 `403 Forbidden`。

## 查询参数

| 参数 | 必填 | 说明 |
|------|------|------|
| `repository` | 是 | 仓库名称，格式为 `owner/repo` |
| `branch` | 是 | 分支名、标签或 commit SHA |

## 环境变量

通过 Cloudflare Worker secrets 设置：

```bash
wrangler secret put GITHUB_TOKEN
wrangler secret put API_SECRET
```

| 变量 | 说明 |
|------|------|
| `GITHUB_TOKEN` | GitHub 个人访问令牌，需要 `repo` 权限 |
| `API_SECRET` | 客户端在 `X-API-Secret` 请求头中必须提供的密钥 |

## 安装

```bash
npm install
```

## 开发

```bash
npm run dev
```

## 部署

```bash
npm run deploy
```

## GitHub Actions 部署

在 GitHub 仓库中添加以下 secrets：

- `CLOUDFLARE_API_TOKEN` - Cloudflare API 令牌
- `CLOUDFLARE_ACCOUNT_ID` - Cloudflare 账户 ID

然后通过 Wrangler 添加 Worker secrets：

```bash
wrangler secret put GITHUB_TOKEN
wrangler secret put API_SECRET
```

推送到 `main` 分支即可触发自动部署。

## 使用示例

```bash
# 健康检查
curl https://your-worker.workers.dev/health

# 获取 tarball 包
curl -H "X-API-Secret: your-secret" \
  "https://your-worker.workers.dev/code?repository=owner/repo&branch=main" \
  -o repo.tar.gz

# 获取特定 commit
curl -H "X-API-Secret: your-secret" \
  "https://your-worker.workers.dev/code?repository=owner/repo&branch=abc1234" \
  -o repo.tar.gz
```

## 许可证

MIT
