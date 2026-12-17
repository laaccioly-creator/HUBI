import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';
import { vitePluginReaPoison, type ShieldMode } from './packages/anti-rea-shield/src';

function setupBuscaFotosMiddleware(middlewares: any) {
  middlewares.use('/api/buscar-fotos-web', async (req: any, res: any) => {
    // Adiciona headers de CORS para permitir acesso seguro a partir de qualquer porta / PWA
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    try {
      const urlObj = new URL(req.url || '', 'http://localhost:3000');
      const q = urlObj.searchParams.get('q') || '';
      if (!q.trim()) {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ results: [] }));
        return;
      }

      const ddgRes = await fetch(`https://duckduckgo.com/?q=${encodeURIComponent(q.trim())}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });
      const html = await ddgRes.text();
      const vqdMatch = html.match(/vqd=([0-9-]+)/) || html.match(/vqd=["']([0-9-]+)["']/);
      const vqd = vqdMatch ? vqdMatch[1] : null;

      if (!vqd) {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ results: [] }));
        return;
      }

      const iUrl = `https://duckduckgo.com/i.js?l=wt-wt&o=json&q=${encodeURIComponent(q.trim())}&vqd=${vqd}&f=,,,&p=1`;
      const iRes = await fetch(iUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'Accept': 'application/json, text/javascript, */*; q=0.01',
          'Referer': 'https://duckduckgo.com/'
        }
      });
      const data = await iRes.json();
      const rawList = Array.isArray(data.results) ? data.results : [];
      const results = rawList.slice(0, 24).map((r: any) => ({
        title: r.title || q,
        image: r.image,
        thumbnail: r.thumbnail
      }));

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ results }));
    } catch (err: any) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ results: [], error: err.message }));
    }
  });

  // Middleware proxy exclusivo para Serper.dev (Google Images / Shopping / Search) em desenvolvimento local
  middlewares.use('/api/buscar-fotos-serpapi', async (req: any, res: any) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Authorization');

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    try {
      const urlObj = new URL(req.url || '', 'http://localhost:3000');
      const action = urlObj.searchParams.get('action');
      const apiKey = (urlObj.searchParams.get('api_key') || '').trim();

      if (action === 'account') {
        if (!apiKey) {
          res.statusCode = 401;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Chave do Serper.dev não informada', error_type: 'auth' }));
          return;
        }

        const checkRes = await fetch('https://google.serper.dev/images', {
          method: 'POST',
          headers: {
            'X-API-KEY': apiKey,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ q: 'teste', gl: 'br', hl: 'pt-br', num: 1 })
        });
        const checkData = await checkRes.json().catch(() => ({}));
        res.statusCode = checkRes.status;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify(
            checkRes.ok
              ? { ok: true, provider: 'serper.dev' }
              : { error: checkData.message || 'Chave do Serper.dev inválida ou expirada.', error_type: checkRes.status === 429 ? 'quota' : 'auth' }
          )
        );
        return;
      }

      const q = urlObj.searchParams.get('q') || '';
      const engine = urlObj.searchParams.get('engine') || 'google_images';
      const num = Math.min(Math.max(parseInt(urlObj.searchParams.get('num') || '30', 10) || 30, 1), 30);
      const safeParam = (urlObj.searchParams.get('safe') || '').trim().toLowerCase();
      const ramoAtividade = (urlObj.searchParams.get('ramo_atividade') || '').trim().toLowerCase();
      if (!apiKey) {
        res.statusCode = 401;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Chave do Serper.dev não informada', error_type: 'auth' }));
        return;
      }

      if (!q.trim()) {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ images_results: [], shopping_results: [], results: [] }));
        return;
      }

      const serperEndpoint =
        engine === 'google_shopping' || engine === 'shopping'
          ? 'https://google.serper.dev/shopping'
          : engine === 'google' || engine === 'search'
          ? 'https://google.serper.dev/search'
          : 'https://google.serper.dev/images';

      const ramoNorm = ramoAtividade.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const ehNichoAdulto = /\b(sex\s*shop|sexshop|erotic[oa]s?|intim[oa]s?|adult[oa]s?|sensua(?:l|is))\b/i.test(ramoNorm);
      const safeOff = safeParam === 'off' || ehNichoAdulto;

      const serperRes = await fetch(serperEndpoint, {
        method: 'POST',
        headers: {
          'X-API-KEY': apiKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          q: q.trim(),
          gl: 'br',
          hl: 'pt-br',
          num: engine === 'google_images' ? 30 : num,
          ...(safeOff ? { safe: 'off' } : {})
        })
      });

      const serperData = await serperRes.json().catch(() => ({}));

      if (serperRes.ok) {
        if (engine === 'google_shopping' || engine === 'shopping' || engine === 'google' || engine === 'search') {
          const shoppingList = Array.isArray(serperData.shopping) ? serperData.shopping : [];
          const organicList = Array.isArray(serperData.organic) ? serperData.organic : [];
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({
            shopping: shoppingList,
            shopping_results: shoppingList,
            organic: organicList,
            organic_results: organicList,
            results: shoppingList.length > 0 ? shoppingList : organicList
          }));
          return;
        }

        const imagesMapped = (Array.isArray(serperData.images) ? serperData.images : []).map((img: any, index: number) => ({
          imageUrl: img?.imageUrl || '',
          thumbnailUrl: img?.thumbnailUrl || img?.imageUrl || '',
          title: img?.title || q.trim(),
          source: img?.source || img?.domain || 'Google Imagens',
          link: img?.link || '',
          imageWidth: typeof img?.imageWidth === 'number' ? img.imageWidth : img?.width,
          imageHeight: typeof img?.imageHeight === 'number' ? img.imageHeight : img?.height,
          position: img?.position || index + 1
        }));

        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({
          images_results: imagesMapped,
          results: imagesMapped,
          images: imagesMapped
        }));
        return;
      }

      if (
        serperRes.status === 401 ||
        serperRes.status === 403 ||
        serperData?.message?.toLowerCase?.().includes('unauthorized') ||
        serperData?.message?.toLowerCase?.().includes('invalid api key')
      ) {
        res.statusCode = 401;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Chave do Serper.dev inválida ou expirada.', error_type: 'auth' }));
        return;
      }

      if (
        serperRes.status === 429 ||
        serperData?.message?.toLowerCase?.().includes('credit') ||
        serperData?.message?.toLowerCase?.().includes('quota')
      ) {
        res.statusCode = 429;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Limite de cota de pesquisas gratuitas do Serper.dev atingido.', error_type: 'quota' }));
        return;
      }

      res.statusCode = serperRes.status || 502;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        error: serperData?.message || 'Erro ao consultar a API do Serper.dev.',
        error_type: 'general'
      }));
    } catch (err: any) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: err.message, error_type: 'general' }));
    }
  });
}

function setupShippingProxyMiddleware(middlewares: any) {
  middlewares.use('/api/shipping/melhor-envio', async (req: any, res: any) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    try {
      let bodyStr = '';
      for await (const chunk of req) {
        bodyStr += chunk;
      }
      const { endpoint, token, payload } = JSON.parse(bodyStr || '{}');

      const meRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'User-Agent': 'HUBI Sistema (suporte@hubi.app)'
        },
        body: JSON.stringify(payload)
      });

      const data = await meRes.text();
      res.statusCode = meRes.status;
      res.setHeader('Content-Type', 'application/json');
      res.end(data);
    } catch (err: any) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: err.message }));
    }
  });

  middlewares.use('/api/shipping/uber-token', async (req: any, res: any) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    try {
      let bodyStr = '';
      for await (const chunk of req) {
        bodyStr += chunk;
      }
      const { client_id, client_secret } = JSON.parse(bodyStr || '{}');

      const params = new URLSearchParams();
      params.append('client_id', client_id);
      params.append('client_secret', client_secret);
      params.append('grant_type', 'client_credentials');
      params.append('scope', 'eats.deliveries');

      const tokenRes = await fetch('https://login.uber.com/oauth/v2/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: params.toString()
      });

      const data = await tokenRes.text();
      res.statusCode = tokenRes.status;
      res.setHeader('Content-Type', 'application/json');
      res.end(data);
    } catch (err: any) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: err.message }));
    }
  });

  middlewares.use('/api/shipping/uber-quote', async (req: any, res: any) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    try {
      let bodyStr = '';
      for await (const chunk of req) {
        bodyStr += chunk;
      }
      const { endpoint, token, payload } = JSON.parse(bodyStr || '{}');

      const quoteRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      const data = await quoteRes.text();
      res.statusCode = quoteRes.status;
      res.setHeader('Content-Type', 'application/json');
      res.end(data);
    } catch (err: any) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: err.message }));
    }
  });
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const rawShieldMode = (env.VITE_SHIELD_MODE || process.env.VITE_SHIELD_MODE || '').toLowerCase().trim();
  const shieldMode: ShieldMode =
    rawShieldMode === 'production' || rawShieldMode === 'development' || rawShieldMode === 'simulation'
      ? (rawShieldMode as ShieldMode)
      : mode === 'development'
      ? 'development'
      : 'production';
  const shieldSeed = env.VITE_SHIELD_SECRET_SEED || process.env.VITE_SHIELD_SECRET_SEED;
  const enableHttps = (env.VITE_ENABLE_HTTPS || process.env.VITE_ENABLE_HTTPS || '').toLowerCase().trim() === 'true';

  return {
    plugins: [
      react(),
      ...(enableHttps ? [basicSsl()] : []),
      vitePluginReaPoison({ mode: shieldMode, secretSeed: shieldSeed }),
      VitePWA({
      registerType: 'prompt',
      injectRegister: 'auto',
      includeAssets: ['favicon.ico', 'favicon.svg', 'logo.png', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'manifest.json'],
      manifest: {
        name: 'Rubi - Gestão & PDV Inteligente',
        short_name: 'Rubi',
        description: 'Plataforma completa de gestão, PDV e vendas com Rubi IA para lojistas e autônomos',
        theme_color: '#FFFFFF',
        background_color: '#0B0F17',
        display: 'standalone',
        display_override: ['fullscreen', 'standalone', 'minimal-ui'],
        orientation: 'portrait',
        id: '/',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/pwa-192x192.png?v=3',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable'
          },
          {
            src: '/pwa-512x512.png?v=3',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        ignoreURLParametersMatching: [/^v$/]
      }
    }),
    {
      name: 'api-busca-fotos-internet',
      configureServer(server) {
        setupBuscaFotosMiddleware(server.middlewares);
        setupShippingProxyMiddleware(server.middlewares);
      },
      configurePreviewServer(server) {
        setupBuscaFotosMiddleware(server.middlewares);
        setupShippingProxyMiddleware(server.middlewares);
      }
    }
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  },
  server: {
    port: 3000,
    host: '0.0.0.0',
    strictPort: true,
    allowedHosts: true,
    cors: true,
    ...(enableHttps ? { https: true as any } : {}),
    proxy: {
      '/local-functions': {
        target: 'http://127.0.0.1:54321',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/local-functions/, '/functions/v1')
      }
    }
  },
  preview: {
    port: 3000,
    host: '0.0.0.0',
    strictPort: true,
    ...(enableHttps ? { https: true as any } : {})
  }
  };
});
