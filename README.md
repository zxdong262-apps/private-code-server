# Private Code Server

[中文](README_CN.md) | English

A Cloudflare Worker that serves private GitHub repository tarballs to authenticated clients.

## Endpoints

| Endpoint | Auth Required | Description |
|----------|---------------|-------------|
| `GET /health` | No | Returns `OK` |
| `GET /code?repository={owner/repo}&branch={branch_or_commit}` | Yes | Returns repository tarball |

## Authentication

The `/code` endpoint requires the `X-API-Secret` header to match the `API_SECRET` environment variable.

```
GET /code?repository=owner/repo&branch=main
X-API-Secret: your-secret-here
```

Returns `403 Forbidden` if the secret is missing or incorrect.

## Query Parameters

| Parameter | Required | Description |
|-----------|----------|-------------|
| `repository` | Yes | Repository in `owner/repo` format |
| `branch` | Yes | Branch name, tag, or commit SHA |

## Environment Variables

Set these as Cloudflare Worker secrets:

```bash
wrangler secret put GITHUB_TOKEN
wrangler secret put API_SECRET
```

| Variable | Description |
|----------|-------------|
| `GITHUB_TOKEN` | GitHub Personal Access Token with `repo` scope |
| `API_SECRET` | Secret clients must send in `X-API-Secret` header |

## Setup

```bash
npm install
```

## Development

```bash
npm run dev
```

## Deploy

```bash
npm run deploy
```

## GitHub Actions Deployment

Add these secrets to your GitHub repository:

- `CLOUDFLARE_API_TOKEN` - Cloudflare API token
- `CLOUDFLARE_ACCOUNT_ID` - Cloudflare account ID

Then add the Worker secrets via Wrangler:

```bash
wrangler secret put GITHUB_TOKEN
wrangler secret put API_SECRET
```

Push to `main` to trigger automatic deployment.

## Example Usage

```bash
# Health check
curl https://your-worker.workers.dev/health

# Fetch tarball
curl -H "X-API-Secret: your-secret" \
  "https://your-worker.workers.dev/code?repository=owner/repo&branch=main" \
  -o repo.tar.gz

# Fetch specific commit
curl -H "X-API-Secret: your-secret" \
  "https://your-worker.workers.dev/code?repository=owner/repo&branch=abc1234" \
  -o repo.tar.gz
```

## License

MIT
