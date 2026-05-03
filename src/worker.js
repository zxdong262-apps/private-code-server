/**
 * Private Code Server - Cloudflare Worker
 *
 * Environment variables (set as Cloudflare secrets):
 *   GITHUB_TOKEN  - GitHub Personal Access Token with repo scope
 *   API_SECRET    - Secret that clients must send in X-API-Secret header
 */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'X-API-Secret',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (path === '/health') {
      return new Response('OK', {
        status: 200,
        headers: { 'Content-Type': 'text/plain', ...corsHeaders },
      });
    }

    if (path === '/code') {
      return handleCodeRequest(request, env, corsHeaders);
    }

    return new Response('Not Found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain', ...corsHeaders },
    });
  },
};

async function handleCodeRequest(request, env, corsHeaders) {
  const apiSecret = request.headers.get('X-API-Secret');
  if (!apiSecret || apiSecret !== env.API_SECRET) {
    return new Response('Forbidden', {
      status: 403,
      headers: { 'Content-Type': 'text/plain', ...corsHeaders },
    });
  }

  if (!env.GITHUB_TOKEN) {
    return new Response('Server misconfiguration: GITHUB_TOKEN not set', {
      status: 500,
      headers: { 'Content-Type': 'text/plain', ...corsHeaders },
    });
  }

  const url = new URL(request.url);
  const repository = url.searchParams.get('repository');
  const branch = url.searchParams.get('branch');

  if (!repository) {
    return new Response(JSON.stringify({ error: 'Missing required parameter: repository' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  }

  if (!branch) {
    return new Response(JSON.stringify({ error: 'Missing required parameter: branch' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  }

  // Regex: owner/repo format with alphanumeric, dots, hyphens, underscores
  if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repository)) {
    return new Response(JSON.stringify({ error: 'Invalid repository format. Expected: owner/repo' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  }

  try {
    const githubUrl = `https://api.github.com/repos/${repository}/tarball/${branch}`;

    const githubResponse = await fetch(githubUrl, {
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'private-code-server',
      },
      redirect: 'follow',
    });

    if (!githubResponse.ok) {
      const errorText = await githubResponse.text();
      let errorMessage;

      switch (githubResponse.status) {
        case 401:
          errorMessage = 'GitHub authentication failed. Check GITHUB_TOKEN.';
          break;
        case 403:
          errorMessage = 'GitHub access denied. Token may lack repo scope or rate limited.';
          break;
        case 404:
          errorMessage = `Repository not found or inaccessible: ${repository}`;
          break;
        default:
          errorMessage = `GitHub API error (${githubResponse.status}): ${errorText}`;
      }

      return new Response(JSON.stringify({ error: errorMessage }), {
        status: githubResponse.status === 404 ? 404 : 502,
        headers: { 'Content-Type': 'application/json', ...corsHeaders },
      });
    }

    const headers = new Headers(corsHeaders);
    headers.set('Content-Type', 'application/gzip');
    headers.set('Content-Disposition', `attachment; filename="${repository.replace('/', '_')}-${branch}.tar.gz"`);

    const contentLength = githubResponse.headers.get('Content-Length');
    if (contentLength) {
      headers.set('Content-Length', contentLength);
    }

    return new Response(githubResponse.body, {
      status: 200,
      headers,
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: `Internal error: ${error.message}` }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...corsHeaders },
    });
  }
}
