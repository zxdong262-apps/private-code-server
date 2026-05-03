import { describe, it, expect, vi } from 'vitest';
import worker from '../src/worker.js';

const TEST_API_SECRET = 'test-api-secret';
const TEST_GITHUB_TOKEN = 'test-github-token';

function createEnv(overrides = {}) {
  return {
    API_SECRET: TEST_API_SECRET,
    GITHUB_TOKEN: TEST_GITHUB_TOKEN,
    ...overrides,
  };
}

function createRequest(url, options = {}) {
  return new Request(url, options);
}

describe('Private Code Server', () => {
  describe('GET /health', () => {
    it('should return 200 OK without auth', async () => {
      const req = createRequest('https://example.com/health');
      const res = await worker.fetch(req, createEnv());

      expect(res.status).toBe(200);
      expect(await res.text()).toBe('OK');
    });

    it('should include CORS headers', async () => {
      const req = createRequest('https://example.com/health');
      const res = await worker.fetch(req, createEnv());

      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    });
  });

  describe('OPTIONS (CORS preflight)', () => {
    it('should return 204 with CORS headers', async () => {
      const req = createRequest('https://example.com/code', { method: 'OPTIONS' });
      const res = await worker.fetch(req, createEnv());

      expect(res.status).toBe(204);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(res.headers.get('Access-Control-Allow-Methods')).toBe('GET, OPTIONS');
      expect(res.headers.get('Access-Control-Allow-Headers')).toBe('X-API-Secret');
    });
  });

  describe('Unknown routes', () => {
    it('should return 404 for unknown paths', async () => {
      const req = createRequest('https://example.com/unknown');
      const res = await worker.fetch(req, createEnv());

      expect(res.status).toBe(404);
      expect(await res.text()).toBe('Not Found');
    });
  });

  describe('GET /code - Authentication', () => {
    it('should return 403 without X-API-Secret header', async () => {
      const req = createRequest('https://example.com/code?repository=owner/repo&branch=main');
      const res = await worker.fetch(req, createEnv());

      expect(res.status).toBe(403);
      expect(await res.text()).toBe('Forbidden');
    });

    it('should return 403 with wrong X-API-Secret header', async () => {
      const req = createRequest('https://example.com/code?repository=owner/repo&branch=main', {
        headers: { 'X-API-Secret': 'wrong-secret' },
      });
      const res = await worker.fetch(req, createEnv());

      expect(res.status).toBe(403);
      expect(await res.text()).toBe('Forbidden');
    });

    it('should return 403 with empty X-API-Secret header', async () => {
      const req = createRequest('https://example.com/code?repository=owner/repo&branch=main', {
        headers: { 'X-API-Secret': '' },
      });
      const res = await worker.fetch(req, createEnv());

      expect(res.status).toBe(403);
    });
  });

  describe('GET /code - Parameter validation', () => {
    const validHeaders = { 'X-API-Secret': TEST_API_SECRET };

    it('should return 400 when repository param is missing', async () => {
      const req = createRequest('https://example.com/code?branch=main', {
        headers: validHeaders,
      });
      const res = await worker.fetch(req, createEnv());

      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toContain('repository');
    });

    it('should return 400 when branch param is missing', async () => {
      const req = createRequest('https://example.com/code?repository=owner/repo', {
        headers: validHeaders,
      });
      const res = await worker.fetch(req, createEnv());

      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toContain('branch');
    });

    it('should return 400 when both params are missing', async () => {
      const req = createRequest('https://example.com/code', {
        headers: validHeaders,
      });
      const res = await worker.fetch(req, createEnv());

      expect(res.status).toBe(400);
    });

    it('should return 400 for invalid repository format (no slash)', async () => {
      const req = createRequest('https://example.com/code?repository=invalidrepo&branch=main', {
        headers: validHeaders,
      });
      const res = await worker.fetch(req, createEnv());

      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toContain('Invalid repository format');
    });

    it('should return 400 for invalid repository format (special chars)', async () => {
      const req = createRequest('https://example.com/code?repository=owner/repo@#$&branch=main', {
        headers: validHeaders,
      });
      const res = await worker.fetch(req, createEnv());

      expect(res.status).toBe(400);
    });

    it('should accept valid repository formats', async () => {
      const validRepos = ['owner/repo', 'my-org/my-repo', 'user123/repo.name'];

      for (const repo of validRepos) {
        const mockFetch = vi.fn().mockResolvedValue(
          new Response('tarball-content', {
            status: 200,
            headers: { 'Content-Length': '15' },
          })
        );
        vi.stubGlobal('fetch', mockFetch);

        const req = createRequest(`https://example.com/code?repository=${repo}&branch=main`, {
          headers: validHeaders,
        });
        const res = await worker.fetch(req, createEnv());

        expect(res.status).toBe(200);
        vi.restoreAllMocks();
      }
    });
  });

  describe('GET /code - GitHub API integration', () => {
    const validHeaders = { 'X-API-Secret': TEST_API_SECRET };

    it('should fetch tarball from GitHub with correct URL and headers', async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response('tarball-content', {
          status: 200,
          headers: { 'Content-Length': '15' },
        })
      );
      vi.stubGlobal('fetch', mockFetch);

      const req = createRequest('https://example.com/code?repository=owner/repo&branch=main', {
        headers: validHeaders,
      });
      await worker.fetch(req, createEnv());

      expect(mockFetch).toHaveBeenCalledOnce();
      const [url, options] = mockFetch.mock.calls[0];
      expect(url).toBe('https://api.github.com/repos/owner/repo/tarball/main');
      expect(options.headers.Authorization).toBe(`Bearer ${TEST_GITHUB_TOKEN}`);
      expect(options.headers['X-GitHub-Api-Version']).toBe('2022-11-28');
      expect(options.redirect).toBe('follow');

      vi.restoreAllMocks();
    });

    it('should support commit SHA as branch parameter', async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response('tarball-content', { status: 200 })
      );
      vi.stubGlobal('fetch', mockFetch);

      const sha = 'abc1234567890def';
      const req = createRequest(`https://example.com/code?repository=owner/repo&branch=${sha}`, {
        headers: validHeaders,
      });
      await worker.fetch(req, createEnv());

      const [url] = mockFetch.mock.calls[0];
      expect(url).toBe(`https://api.github.com/repos/owner/repo/tarball/${sha}`);

      vi.restoreAllMocks();
    });

    it('should return tarball with correct content headers', async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response('tarball-content', {
          status: 200,
          headers: { 'Content-Length': '15' },
        })
      );
      vi.stubGlobal('fetch', mockFetch);

      const req = createRequest('https://example.com/code?repository=owner/repo&branch=develop', {
        headers: validHeaders,
      });
      const res = await worker.fetch(req, createEnv());

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('application/gzip');
      expect(res.headers.get('Content-Disposition')).toContain('owner_repo-develop.tar.gz');
      expect(res.headers.get('Content-Length')).toBe('15');

      vi.restoreAllMocks();
    });

    it('should return 502 when GitHub returns 401', async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response('Bad credentials', { status: 401 })
      );
      vi.stubGlobal('fetch', mockFetch);

      const req = createRequest('https://example.com/code?repository=owner/repo&branch=main', {
        headers: validHeaders,
      });
      const res = await worker.fetch(req, createEnv());

      expect(res.status).toBe(502);
      const body = await res.json();
      expect(body.error).toContain('authentication failed');

      vi.restoreAllMocks();
    });

    it('should return 502 when GitHub returns 403', async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response('Rate limited', { status: 403 })
      );
      vi.stubGlobal('fetch', mockFetch);

      const req = createRequest('https://example.com/code?repository=owner/repo&branch=main', {
        headers: validHeaders,
      });
      const res = await worker.fetch(req, createEnv());

      expect(res.status).toBe(502);
      const body = await res.json();
      expect(body.error).toContain('access denied');

      vi.restoreAllMocks();
    });

    it('should return 404 when GitHub returns 404', async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response('Not Found', { status: 404 })
      );
      vi.stubGlobal('fetch', mockFetch);

      const req = createRequest('https://example.com/code?repository=owner/nonexistent&branch=main', {
        headers: validHeaders,
      });
      const res = await worker.fetch(req, createEnv());

      expect(res.status).toBe(404);
      const body = await res.json();
      expect(body.error).toContain('not found');

      vi.restoreAllMocks();
    });

    it('should return 500 when GITHUB_TOKEN is not set', async () => {
      const req = createRequest('https://example.com/code?repository=owner/repo&branch=main', {
        headers: validHeaders,
      });
      const res = await worker.fetch(req, createEnv({ GITHUB_TOKEN: '' }));

      expect(res.status).toBe(500);
      const body = await res.text();
      expect(body).toContain('GITHUB_TOKEN');
    });

    it('should return 500 when fetch throws network error', async () => {
      const mockFetch = vi.fn().mockRejectedValue(new Error('Network error'));
      vi.stubGlobal('fetch', mockFetch);

      const req = createRequest('https://example.com/code?repository=owner/repo&branch=main', {
        headers: validHeaders,
      });
      const res = await worker.fetch(req, createEnv());

      expect(res.status).toBe(500);
      const body = await res.json();
      expect(body.error).toContain('Network error');

      vi.restoreAllMocks();
    });
  });
});
