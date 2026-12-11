const express = require('express');
const https = require('https');
const path = require('path');
const { PDFDocument } = require('pdf-lib');

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use(express.static(path.join(__dirname, '.')));

const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY;

// Credenciais por empresa
const CV_EMPRESAS = {
  manager: {
    base: 'manager.cvcrm.com.br',
    token: process.env.CV_TOKEN,
    email: process.env.CV_EMAIL || 'gustavo@casasmanager.com.br'
  },
  kapaz: {
    base: 'kapaz.cvcrm.com.br',
    token: process.env.CV_TOKEN_KAPAZ,
    email: process.env.CV_EMAIL_KAPAZ || 'gustavo@casasmanager.com.br'
  }
};

function getCreds(req) {
  const empresa = req.query.empresa === 'kapaz' ? 'kapaz' : 'manager';
  return CV_EMPRESAS[empresa];
}

// Mantém compatibilidade com código legado
const CV_TOKEN = process.env.CV_TOKEN;
const CV_EMAIL = process.env.CV_EMAIL || 'gustavo@casasmanager.com.br';
const CV_BASE = 'manager.cvcrm.com.br';

// Helper: HTTPS request com timeout de 30s
function httpsRequest(options, body = null, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Timeout após ${timeoutMs/1000}s`));
    });
    if (body) req.write(body);
    req.end();
  });
}

// CV API: busca documentos do pré-cadastro
app.get('/api/cv/precadastro/:id/documentos', async (req, res) => {
  try {
    const { base, token, email } = getCreds(req);
    const result = await httpsRequest({
      hostname: base, path: `/api/v1/comercial/precadastro/${req.params.id}/documentos`,
      method: 'GET', headers: { 'email': email, 'token': token, 'Content-Type': 'application/json' }
    });
    res.status(result.status).json(JSON.parse(result.body));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// CV API: busca informações do pré-cadastro
app.get('/api/cv/precadastro/:id', async (req, res) => {
  try {
    const { base, token, email } = getCreds(req);
    const result = await httpsRequest({
      hostname: base, path: `/api/v1/comercial/precadastro/${req.params.id}`,
      method: 'GET', headers: { 'email': email, 'token': token, 'Content-Type': 'application/json' }
    });
    res.status(result.status).json(JSON.parse(result.body));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// CV API: busca documentos da reserva
app.get('/api/cv/reserva/:id/documentos', async (req, res) => {
  try {
    const { base, token, email } = getCreds(req);
    const result = await httpsRequest({
      hostname: base, path: `/api/v1/comercial/reservas/${req.params.id}/documentos`,
      method: 'GET', headers: { 'email': email, 'token': token, 'Content-Type': 'application/json' }
    });
    res.status(result.status).json(JSON.parse(result.body));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// CV API: busca informações da reserva
app.get('/api/cv/reserva/:id', async (req, res) => {
  try {
    const { base, token, email } = getCreds(req);
    const result = await httpsRequest({
      hostname: base, path: `/api/v1/comercial/reservas/${req.params.id}`,
      method: 'GET', headers: { 'email': email, 'token': token, 'Content-Type': 'application/json' }
    });
    res.status(result.status).json(JSON.parse(result.body));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// CV API: busca documentos do repasse
app.get('/api/cv/repasse/:id/documentos', async (req, res) => {
  try {
    const { base, token, email } = getCreds(req);
    const id = req.params.id;
    const paths = [`/api/v1/financeiro/repasses/${id}/documentos`, `/api/v1/comercial/repasses/${id}/documentos`];
    let result;
    for (const p of paths) {
      result = await httpsRequest({ hostname: base, path: p, method: 'GET', headers: { 'email': email, 'token': token, 'Content-Type': 'application/json' } });
      if (result.status !== 405 && result.status !== 404) break;
    }
    res.status(result.status).json(JSON.parse(result.body));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// CV API: busca informações do repasse
app.get('/api/cv/repasse/:id', async (req, res) => {
  try {
    const { base, token, email } = getCreds(req);
    const id = req.params.id;
    const paths = [`/api/v1/financeiro/repasses/${id}`, `/api/v1/comercial/repasses/${id}`];
    let result;
    for (const p of paths) {
      result = await httpsRequest({ hostname: base, path: p, method: 'GET', headers: { 'email': email, 'token': token, 'Content-Type': 'application/json' } });
      if (result.status !== 405 && result.status !== 404) break;
    }
    res.status(result.status).json(JSON.parse(result.body));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// CV API: baixa arquivo do documento
app.get('/api/cv/documento/arquivo', async (req, res) => {
  try {
    const url = req.query.url;
    if (!url) return res.status(400).json({ error: 'URL não informada' });

    const urlObj = new URL(url);
    const empresa = req.query.empresa === 'kapaz' ? 'kapaz' : 'manager';
    const { token: tok, email: eml } = CV_EMPRESAS[empresa];
    const result = await new Promise((resolve, reject) => {
      const options = {
        hostname: urlObj.hostname,
        path: urlObj.pathname + urlObj.search,
        method: 'GET',
        headers: {
          'email': eml,
          'token': tok
        }
      };
      const req2 = https.request(options, (resp) => {
        const chunks = [];
        resp.on('data', chunk => chunks.push(chunk));
        resp.on('end', () => resolve({
          status: resp.statusCode,
          headers: resp.headers,
          body: Buffer.concat(chunks)
        }));
      });
      req2.on('error', reject);
      req2.end();
    });

    const b64 = result.body.toString('base64');
    const contentType = result.headers['content-type'] || 'application/octet-stream';
    res.json({ base64: b64, contentType, status: result.status });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Anthropic proxy (não-streaming — usado para certidão, filhos, etc.)
app.post('/api/analyze', async (req, res) => {
  try {
    const payload = req.body.payload;
    if (!payload) return res.status(400).json({ error: 'Payload não informado' });

    const payloadStr = JSON.stringify(payload);
    const headers = {
      'Content-Type': 'application/json',
      'x-api-key': ANTHROPIC_KEY,
      'anthropic-version': '2023-06-01',
      'Content-Length': Buffer.byteLength(payloadStr)
    };

    let result, parsed;
    for (let tentativa = 1; tentativa <= 4; tentativa++) {
      result = await httpsRequest({ hostname: 'api.anthropic.com', path: '/v1/messages', method: 'POST', headers }, payloadStr);
      parsed = JSON.parse(result.body);
      if (result.status === 529 || result.status === 429) {
        if (tentativa < 4) {
          const espera = tentativa * 30000;
          console.warn(`Anthropic ${result.status} (tentativa ${tentativa}/4). Aguardando ${espera/1000}s...`);
          await new Promise(r => setTimeout(r, espera));
          continue;
        }
      }
      break;
    }

    res.status(result.status).json(parsed);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Anthropic proxy com streaming — evita timeout no Railway para análises longas
app.post('/api/analyze-stream', (req, res) => {
  try {
    const payload = req.body.payload;
    if (!payload) return res.status(400).json({ error: 'Payload não informado' });

    payload.stream = true;
    // Desabilita extended thinking (claude-5 ativa por padrão; parser só lida com text_delta)
    if (!payload.thinking) payload.thinking = { type: 'disabled' };
    const payloadStr = JSON.stringify(payload);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Connection', 'keep-alive');

    // Ping imediato para manter conexão ativa enquanto Anthropic processa o payload
    res.write(': aguardando Anthropic\n\n');
    const keepAlive = setInterval(() => {
      if (!res.writableEnded) res.write(': ping\n\n');
    }, 10000);

    const apiReq = https.request({
      hostname: 'api.anthropic.com',
      path: '/v1/messages',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_KEY,
        'anthropic-version': '2023-06-01',
        'Content-Length': Buffer.byteLength(payloadStr)
      }
    }, (apiRes) => {
      clearInterval(keepAlive);
      if (apiRes.statusCode !== 200) {
        // Coleta o corpo de erro e converte para evento SSE legível pelo cliente
        let errBody = '';
        apiRes.on('data', d => errBody += d);
        apiRes.on('end', () => {
          try {
            const ej = JSON.parse(errBody);
            const msg = ej.error?.message || errBody;
            res.write(`data: ${JSON.stringify({ type: 'error', error: { message: `Anthropic ${apiRes.statusCode}: ${msg}` } })}\n\n`);
          } catch {
            res.write(`data: ${JSON.stringify({ type: 'error', error: { message: `Anthropic HTTP ${apiRes.statusCode}: ${errBody.substring(0, 300)}` } })}\n\n`);
          }
          res.end();
        });
      } else {
        apiRes.pipe(res);
      }
    });

    apiReq.on('error', (e) => {
      clearInterval(keepAlive);
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ type: 'error', error: { message: 'Erro de rede: ' + e.message } })}\n\n`);
        res.end();
      }
    });

    apiReq.write(payloadStr);
    apiReq.end();
  } catch (e) {
    if (!res.headersSent) res.status(500).json({ error: e.message });
  }
});

// Gera PDF simples com o conteúdo do relatório
function gerarPDF(conteudo) {
  // Substitui caracteres especiais por equivalentes ASCII para compatibilidade PDF
  const texto = conteudo
    .replace(/[áàãâä]/g, 'a').replace(/[ÁÀÃÂÄ]/g, 'A')
    .replace(/[éèêë]/g, 'e').replace(/[ÉÈÊË]/g, 'E')
    .replace(/[íìîï]/g, 'i').replace(/[ÍÌÎÏ]/g, 'I')
    .replace(/[óòõôö]/g, 'o').replace(/[ÓÒÕÔÖ]/g, 'O')
    .replace(/[úùûü]/g, 'u').replace(/[ÚÙÛÜ]/g, 'U')
    .replace(/ç/g, 'c').replace(/Ç/g, 'C')
    .replace(/[^\x20-\x7E\n]/g, '?');

  const linhas = texto.split('\n');
  let streamContent = 'BT\n/F1 10 Tf\n';
  let y = 750;
  for (const linha of linhas) {
    const safe = linha.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    streamContent += `100 ${y} Td (${safe}) Tj 0 0 Td\n`;
    y -= 14;
    if (y < 50) { streamContent += 'ET\nBT\n/F1 10 Tf\n'; y = 750; }
  }
  streamContent += 'ET';

  const stream = Buffer.from(streamContent);
  const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length ${stream.length}>>
stream
${streamContent}
endstream
endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Courier>>endobj
xref
trailer<</Size 6/Root 1 0 R>>
startxref
0
%%EOF`;
  return Buffer.from(pdf);
}

// CV API: salva relatório no pré-cadastro
app.post('/api/cv/precadastro/:id/salvar-relatorio', async (req, res) => {
  try {
    const { base, token, email } = getCreds(req);
    const precadastroId = req.params.id;
    const { pdfBase64, fileName } = req.body;
    const dataHoje = new Date().toLocaleDateString('pt-BR').replace(/\//g,'-');
    const nome = fileName || `Analise da Renda pelo Validador - PreCadastro ${precadastroId} - ${dataHoje}.pdf`;
    const payload = JSON.stringify({ idprecadastro: parseInt(precadastroId), idtipo: 28, nome, documento_base64: pdfBase64 });
    const result = await httpsRequest({
      hostname: base, path: '/api/v1/comercial/precadastro/documentos', method: 'POST',
      headers: { 'email': email, 'token': token, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
    }, payload);
    res.status(result.status).json({ ok: result.status < 300, raw: result.body });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// CV API: salva relatório na reserva
app.post('/api/cv/reserva/:id/salvar-relatorio', async (req, res) => {
  try {
    const { base, token, email } = getCreds(req);
    const reservaId = req.params.id;
    const { pdfBase64, fileName } = req.body;
    const dataHoje = new Date().toLocaleDateString('pt-BR').replace(/\//g,'-');
    const nome = fileName || `Analise da Renda pelo Validador - Reserva ${reservaId} - ${dataHoje}.pdf`;
    const payload = JSON.stringify({ idreserva: parseInt(reservaId), idtipo: 28, nome, documento_base64: pdfBase64 });
    const result = await httpsRequest({
      hostname: base, path: '/api/v1/comercial/reservas/documentos', method: 'POST',
      headers: { 'email': email, 'token': token, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
    }, payload);
    res.status(result.status).json({ ok: result.status < 300, raw: result.body });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// CV API: salva relatório no repasse
app.post('/api/cv/repasse/:id/salvar-relatorio', async (req, res) => {
  try {
    const { base, token, email } = getCreds(req);
    const repasseId = req.params.id;
    const { pdfBase64, fileName } = req.body;
    const dataHoje = new Date().toLocaleDateString('pt-BR').replace(/\//g,'-');
    const nome = fileName || `Analise da Renda pelo Validador - Repasse ${repasseId} - ${dataHoje}.pdf`;
    const payload = JSON.stringify({ idrepasse: parseInt(repasseId), idtipo: 28, nome, documento_base64: pdfBase64 });
    const result = await httpsRequest({
      hostname: base, path: '/api/v1/financeiro/repasses/documentos', method: 'POST',
      headers: { 'email': email, 'token': token, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
    }, payload);
    res.status(result.status).json({ ok: result.status < 300, raw: result.body });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Divide PDF grande em chunks de até PAGES_PER_CHUNK páginas
app.post('/api/split-pdf', async (req, res) => {
  try {
    const { base64, pagesPerChunk } = req.body;
    if (!base64) return res.status(400).json({ error: 'base64 não informado' });
    const chunk = Math.min(Math.max(parseInt(pagesPerChunk) || 80, 10), 100);

    const bytes = Buffer.from(base64, 'base64');
    const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const total = srcDoc.getPageCount();

    const chunks = [];
    for (let start = 0; start < total; start += chunk) {
      const end = Math.min(start + chunk, total);
      const newDoc = await PDFDocument.create();
      const pages = await newDoc.copyPages(srcDoc, Array.from({ length: end - start }, (_, i) => start + i));
      pages.forEach(p => newDoc.addPage(p));
      const chunkBytes = await newDoc.save();
      chunks.push({
        base64: Buffer.from(chunkBytes).toString('base64'),
        pages: end - start,
        startPage: start + 1,
        endPage: end
      });
    }
    res.json({ total, chunks });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/logo.jpg', (req, res) => {
  res.sendFile(path.join(__dirname, 'logo.jpg'));
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Servidor rodando na porta ' + PORT));
