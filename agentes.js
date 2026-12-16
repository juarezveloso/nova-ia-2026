/* Painel de ferramentas de consulta. Não envia histórico, anexos ou chaves. */
function iniciarPainelAgentes(workerUrl) {
  const get = id => document.getElementById(id);
  const dialogo = get('painel-agentes');
  const tipo = get('agente-tipo');
  const pergunta = get('agente-pergunta');
  const botao = get('agente-consultar');
  const status = get('agente-status');
  const resposta = get('agente-resposta');
  const fontes = get('agente-fontes');
  const exemplo = get('agente-exemplo');
  const endpoint = workerUrl + '/v1/agentes';
  let catalogo = [];
  let carregando = false;
  let busca;
  function mostrarExemplo() {
    const item = catalogo.find(a => a.id === tipo.value);
    exemplo.textContent = item ? 'Exemplo: ' + item.exemplo : '';
    pergunta.placeholder = item?.exemplo || '';
  }
  get('abrir-agentes').addEventListener('click', async function () {
    fecharPainel();
    dialogo.showModal();
    if (catalogo.length || carregando) return;
    carregando = true;
    status.textContent = 'Carregando agentes…';
    try {
      const r = await fetch(endpoint, { signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error();
      const d = await r.json();
      if (!Array.isArray(d.agentes)) throw new Error();
      catalogo = d.agentes.filter(a => a && ['nasa','cambio','ibge','feriados'].includes(a.id) &&
        typeof a.nome === 'string' && typeof a.exemplo === 'string');
      if (!catalogo.length) throw new Error();
      tipo.replaceChildren(...catalogo.map(a => new Option(a.nome, a.id)));
      tipo.disabled = botao.disabled = false;
      mostrarExemplo();
      status.textContent = '';
    } catch {
      status.textContent = 'Agentes indisponíveis: confira a conexão ou a versão do Worker e tente reabrir.';
    } finally { carregando = false; }
  });
  dialogo.addEventListener('close', () => {
    if (!busca) return;
    busca.abort();
    busca = undefined;
    tipo.disabled = botao.disabled = !catalogo.length;
    status.textContent = '';
  });
  tipo.addEventListener('change', () => {
    mostrarExemplo();
    resposta.textContent = '';
    status.textContent = '';
    fontes.replaceChildren();
  });
  get('agente-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (busca || !catalogo.some(a => a.id === tipo.value)) return;
    const texto = pergunta.value.trim();
    if (!texto) return;
    const controller = new AbortController();
    busca = controller;
    tipo.disabled = botao.disabled = true;
    resposta.textContent = '';
    fontes.replaceChildren();
    status.textContent = 'Consultando a fonte…';
    try {
      const r = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool: tipo.value, pergunta: texto }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(18000)]),
      });
      const d = await r.json();
      if (busca !== controller) return;
      if (!r.ok) {
        status.textContent = typeof d.error === 'string' ? d.error : 'Não foi possível concluir a consulta.';
        return;
      }
      if (typeof d.reply !== 'string' || !Array.isArray(d.fontes)) throw new Error();
      status.textContent = d.status === 'confirmado' ? 'Dados da fonte' :
        d.status === 'parcial' ? 'Resultado parcial' : 'Não confirmado';
      resposta.textContent = d.reply;
      for (const f of d.fontes) {
        let url;
        try { url = new URL(f?.url); } catch { continue; }
        if (url.protocol !== 'https:' || url.username || url.password || typeof f.titulo !== 'string') continue;
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = url.href; a.textContent = f.titulo; a.target = '_blank'; a.rel = 'noopener noreferrer';
        li.appendChild(a); fontes.appendChild(li);
      }
    } catch {
      if (busca === controller) status.textContent = 'A consulta falhou ou demorou demais. Tente novamente.';
    } finally {
      if (busca === controller) {
        busca = undefined;
        tipo.disabled = botao.disabled = false;
      }
    }
  });
}
