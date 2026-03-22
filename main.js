pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

// ── State ──
let modeloBuffer = null;   // ArrayBuffer
let modeloName = '';     // filename com extensão
let pdfFiles = [];     // [{ file, name, data, error }]

// ── Toast ──
function toast(msg, isError = false) {
  const el = document.getElementById('toast');
  document.getElementById('toastMsg').textContent = msg;
  el.className = 'show ' + (isError ? 'toast-error' : 'toast-ok');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.className = '', 3400);
}

// ── Modelo upload ──
document.getElementById('modeloInput').addEventListener('change', e => {
  const file = e.target.files[0];
  if (!file) return;
  file.arrayBuffer().then(buf => {
    modeloBuffer = buf;
    modeloName = file.name;
    const st = document.getElementById('modeloStatus');
    document.getElementById('modeloStatusText').textContent = file.name;
    st.classList.add('show');
    checkReady();
    toast('Modelo carregado: ' + file.name);
  });
});
setupDragDrop('modeloZone', 'modeloInput');

// ── PDF upload ──
document.getElementById('pdfInput').addEventListener('change', e => {
  handlePDFFiles(Array.from(e.target.files));
  e.target.value = '';
});
setupDragDrop('pdfZone', 'pdfInput');

async function handlePDFFiles(files) {
  for (const file of files) {
    if (!file.name.toLowerCase().endsWith('.pdf')) continue;
    if (pdfFiles.find(f => f.name === file.name)) continue;
    const entry = { file, name: file.name, data: null, error: null };
    pdfFiles.push(entry);
    renderFileList();
    await extractFromPDF(entry);
    renderFileList();
    updatePreview();
    checkReady();
  }
}

async function extractFromPDF(entry) {
  try {
    const ab = await entry.file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: ab }).promise;
    let text = '';
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const items = (await page.getTextContent()).items;
      const byY = {};
      for (const item of items) {
        const y = Math.round(item.transform[5]);
        if (!byY[y]) byY[y] = [];
        byY[y].push({ x: item.transform[4], str: item.str });
      }
      const ys = Object.keys(byY).map(Number).sort((a, b) => b - a);
      for (const y of ys) {
        const row = byY[y].sort((a, b) => a.x - b.x).map(i => i.str).join(' ');
        text += row.trim() + '\n';
      }
    }
    entry.data = parseText(text);
  } catch (e) {
    entry.error = e.message;
  }
}

// ── Extração de dados ──
function parseText(text) {
  const d = {};
  let m;
  m = text.match(/Loca[çc][aã]o\s+(\d+)/i);
  d.numeroOR = m ? m[1] : '';
  m = text.match(/Entidade\s+\d+\s*-\s*(.+?)\s+Titulo/i);
  d.nomeEntidade = m ? m[1].trim() : '';
  m = text.match(/Resp\.?1\s+(.+?)\s+E-mail/i);
  d.nomeCliente = m ? m[1].trim() : '';
  m = text.match(/^\d+\s+(Sala .+?)\s+\d{2}\/\d{2}\/\d{4}/im);
  d.sala = m ? m[1].trim() : '';
  m = text.match(/\d+\s+Sala .+?\s+(\d{2}\/\d{2}\/\d{4})\s+\d{2}\/\d{2}\/\d{4}\s+(\d{2}:\d{2})\s+(\d{2}:\d{2})/i);
  if (m) { d.dataInicio = m[1]; d.horarioInicio = m[2]; d.horarioFim = m[3]; }
  else { d.dataInicio = d.horarioInicio = d.horarioFim = ''; }
  m = text.match(/\d+\s+([\d.,]+)\s+Recursos\s+\d+\s+([\d.,]+)\s+M/i);
  d.valorLocacao = m ? 'R$ ' + m[1] : '';
  d.valorRecursos = m ? 'R$ ' + m[2] : '';
  m = text.match(/^Total\s+\d+\s+([\d.,]+)/im);
  d.valorTotal = m ? 'R$ ' + m[1] : '';
  return d;
}

// ── File list ──
function renderFileList() {
  const list = document.getElementById('fileList');
  list.innerHTML = pdfFiles.map(entry => {
    const status = entry.error ? 'error' : entry.data ? 'ok' : 'pending';
    const label = entry.error ? 'Erro' : entry.data ? 'Extraído' : 'Lendo...';
    return `
      <div class="file-item">
        <svg class="file-icon" viewBox="0 0 28 28" fill="none">
          <rect width="28" height="28" rx="6" fill="rgba(201,168,76,.1)"/>
          <path d="M8 7h7l5 5v9a1 1 0 01-1 1H8a1 1 0 01-1-1V8a1 1 0 011-1z" stroke="#c9a84c" stroke-width="1.4"/>
          <path d="M15 7v5h5" stroke="#c9a84c" stroke-width="1.4"/>
        </svg>
        <span class="file-name">${entry.name}</span>
        <span class="file-status ${status}">${label}</span>
        <button class="file-remove" onclick="removePDF('${entry.name.replace(/'/g, "\\'")}')">×</button>
      </div>`;
  }).join('');
}

function removePDF(name) {
  pdfFiles = pdfFiles.filter(f => f.name !== name);
  renderFileList(); updatePreview(); checkReady();
}

// ── Preview ──
const LABELS = {
  numeroOR: 'Nº OR', nomeEntidade: 'Entidade', nomeCliente: 'Cliente / Resp.',
  sala: 'Sala', dataInicio: 'Data Início', horarioInicio: 'Horário Início',
  horarioFim: 'Horário Fim', valorLocacao: 'Valor Locação',
  valorRecursos: 'Valor Recursos', valorTotal: 'Valor Total',
};
function updatePreview() {
  const card = document.getElementById('previewCard');
  const body = document.getElementById('previewBody');
  const ready = pdfFiles.filter(f => f.data);
  if (!ready.length) { card.style.display = 'none'; return; }
  card.style.display = 'block';
  body.innerHTML = ready.map((entry, idx) => `
    ${ready.length > 1 ? `<p class="preview-sep" style="${idx > 0 ? 'margin-top:24px' : ''}">${entry.name}</p>` : ''}
    <table class="preview-table">
      ${Object.entries(LABELS).map(([k, label]) => {
    const val = entry.data[k];
    return `<tr><td>${label}</td><td class="${val ? '' : 'missing'}">${val || '— não encontrado'}</td></tr>`;
  }).join('')}
    </table>`).join('');
}

// ── Check ready ──
function checkReady() {
  document.getElementById('btnGerar').disabled =
    !(modeloBuffer && pdfFiles.some(f => f.data));
}

// ── Gerar ──
document.getElementById('btnGerar').addEventListener('click', async () => {
  const vencimento = document.getElementById('vencimento').value.trim();
  if (!vencimento) { toast('Preencha o texto de vencimento antes de gerar.', true); return; }

  const btn = document.getElementById('btnGerar');
  btn.disabled = true;
  btn.innerHTML = '<div class="spinner"></div> Gerando...';

  const resultCard = document.getElementById('results');
  const resultBody = document.getElementById('resultBody');
  resultBody.innerHTML = '';
  resultCard.style.display = 'block';
  resultCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  const isDocx = modeloName.toLowerCase().endsWith('.docx');
  let anyOk = false;

  for (const entry of pdfFiles.filter(f => f.data)) {
    try {
      let blob, dlName;
      if (isDocx) {
        blob = await preencherDOCX(modeloBuffer, entry.data, vencimento);
        dlName = `contrato_OR${entry.data.numeroOR || entry.name.replace('.pdf', '')}.docx`;
      } else {
        blob = preencherRTF(modeloBuffer, entry.data, vencimento);
        dlName = `contrato_OR${entry.data.numeroOR || entry.name.replace('.pdf', '')}.rtf`;
      }
      const url = URL.createObjectURL(blob);
      const fmt = isDocx ? '.docx (Word)' : '.rtf';
      resultBody.innerHTML += `
        <div class="result-item">
          <div class="result-icon ok"><svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg></div>
          <div class="result-info">
            <strong>${dlName}</strong>
            <span>OR ${entry.data.numeroOR} · ${entry.data.nomeCliente} · ${fmt}</span>
          </div>
          <a class="btn-download" href="${url}" download="${dlName}">↓ Baixar</a>
        </div>`;
      anyOk = true;
    } catch (e) {
      resultBody.innerHTML += `
        <div class="result-item">
          <div class="result-icon error"><svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></div>
          <div class="result-info"><strong>${entry.name}</strong><span style="color:var(--error)">${e.message}</span></div>
        </div>`;
    }
  }

  toast(anyOk ? 'Contratos gerados com sucesso!' : 'Nenhum contrato pôde ser gerado.', !anyOk);
  btn.disabled = false;
  btn.innerHTML = `<svg viewBox="0 0 24 24" stroke-width="2" fill="none"><path d="M12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 2 12 22Z"/><path d="M8 12L11 15L16 9"/></svg> Gerar Contratos`;
});

// ── DOCX: substitui placeholders nos XMLs internos via JSZip ──
async function preencherDOCX(buffer, d, vencimento) {
  const hoje = new Date();
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const subs = {
    '${numero da OR}': d.numeroOR || '',
    '${sala}': d.sala || '',
    '${data de inicio}': d.dataInicio || '',
    '${horario de inicio}': d.horarioInicio || '',
    '${horario do fim}': d.horarioFim || '',
    '${nome da entidade}': d.nomeEntidade || '',
    '${valor da locação}': d.valorLocacao || '',
    '${vencimento}': vencimento,
    '${valor de recursos}': d.valorRecursos || '',
    '${valor total}': d.valorTotal || '',
    '${dia atual}': String(hoje.getDate()).padStart(2, '0'),
    '${mes atual}': MESES[hoje.getMonth()],
    '${ano atual}': String(hoje.getFullYear()),
  };

  const zip = await JSZip.loadAsync(buffer);
  const newZip = new JSZip();

  for (const [name, file] of Object.entries(zip.files)) {
    if (file.dir) { newZip.folder(name); continue; }
    const isXML = name.endsWith('.xml') || name.endsWith('.rels');
    if (isXML) {
      let text = await file.async('text');
      for (const [k, v] of Object.entries(subs)) {
        // escapa o valor para XML antes de inserir
        const safe = v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        text = text.split(k).join(safe);
      }
      newZip.file(name, text);
    } else {
      newZip.file(name, await file.async('arraybuffer'));
    }
  }

  const out = await newZip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  return out;
}

// ── RTF: substitui placeholders em bytes ──
function preencherRTF(buffer, d, vencimento) {
  const hoje = new Date();
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

  function strToRtfBytes(text) {
    const parts = [];
    for (const ch of text) {
      const code = ch.codePointAt(0);
      if (code < 128) { parts.push(new Uint8Array([code])); }
      else {
        let fb = '3f';
        if (code <= 0xFF) fb = code.toString(16).padStart(2, '0');
        parts.push(new TextEncoder().encode(`\\u${code}\\'${fb}`));
      }
    }
    const total = parts.reduce((s, p) => s + p.length, 0);
    const out = new Uint8Array(total); let off = 0;
    for (const p of parts) { out.set(p, off); off += p.length; }
    return out;
  }

  function bufReplace(src, needle, rep) {
    const parts = []; let start = 0;
    while (true) {
      let idx = -1;
      for (let i = start; i <= src.length - needle.length; i++) {
        let ok = true;
        for (let j = 0; j < needle.length; j++) { if (src[i + j] !== needle[j]) { ok = false; break; } }
        if (ok) { idx = i; break; }
      }
      if (idx === -1) { parts.push(src.slice(start)); break; }
      parts.push(src.slice(start, idx), rep);
      start = idx + needle.length;
    }
    const total = parts.reduce((s, p) => s + p.length, 0);
    const out = new Uint8Array(total); let off = 0;
    for (const p of parts) { out.set(p, off); off += p.length; }
    return out;
  }

  const enc = s => strToRtfBytes(s || '');
  const n = s => new TextEncoder().encode(s);

  const subs = [
    [n('$\\{numero da OR\\}'), enc(d.numeroOR)],
    [n('$\\{sala\\}'), enc(d.sala)],
    [n('$\\{data de inicio\\}'), enc(d.dataInicio)],
    [n('$\\{horario de inicio\\}'), enc(d.horarioInicio)],
    [n('$\\{horario do fim\\}'), enc(d.horarioFim)],
    [n('$\\{nome da entidade\\}'), enc(d.nomeEntidade)],
    [n("$\\{valor da loca\\u231\\'e7\\u227\\'e3o\\}"), enc(d.valorLocacao)],
    [n('$\\{vencimento\\}'), enc(vencimento)],
    [n('$\\{valor de recursos\\}'), enc(d.valorRecursos)],
    [n('$\\{valor total\\}'), enc(d.valorTotal)],
    [n('$\\{dia atual\\}'), enc(String(hoje.getDate()).padStart(2, '0'))],
    [n('$\\{mes atual\\}'), enc(MESES[hoje.getMonth()])],
    [n('$\\{ano atual\\}'), enc(String(hoje.getFullYear()))],
  ];

  let result = new Uint8Array(buffer);
  for (const [needle, rep] of subs) result = bufReplace(result, needle, rep);
  return new Blob([result], { type: 'application/rtf' });
}

// ── Drag & drop ──
function setupDragDrop(zoneId, inputId) {
  const zone = document.getElementById(zoneId);
  const input = document.getElementById(inputId);
  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', e => {
    e.preventDefault(); zone.classList.remove('drag-over');
    const files = Array.from(e.dataTransfer.files);
    if (zoneId === 'pdfZone') {
      handlePDFFiles(files.filter(f => f.name.toLowerCase().endsWith('.pdf')));
    } else {
      const f = files.find(f => /\.(docx|rtf)$/i.test(f.name));
      if (f) { const dt = new DataTransfer(); dt.items.add(f); input.files = dt.files; input.dispatchEvent(new Event('change')); }
    }
  });
}