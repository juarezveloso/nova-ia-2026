import assert from 'node:assert/strict';
import test from 'node:test';
import worker from './worker.js';

const base = 'https://bebi.test';
const token = 'token-falso-apenas-para-testes-000000000000';
const noAI = { run: () => assert.fail('consulta verificada não deve usar IA') };
const chat = (content, fluxo = false) => worker.fetch(new Request(base + '/', {
  method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content }], fluxo }),
}), { AI: noAI });
const api = (body, opts = {}) => worker.fetch(new Request(base + '/v1/consulta', {
  method: opts.method || 'POST',
  headers: { 'Content-Type': opts.contentType || 'application/json',
    ...(opts.cred === null ? {} : { Authorization: 'Bearer ' + (opts.cred || token) }) },
  ...((!opts.method || opts.method === 'POST') ? { body: JSON.stringify(body) } : {}),
}), opts.disabled ? {} : { BEBI_API_TOKEN: token, AI: noAI });
function dezembro(t) { t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-16T15:30:00Z') }); }

test('reconhece Artemis II sem a palavra NASA e não aceita premissa de pouso', async t => {
  dezembro(t);
  const rede = t.mock.method(globalThis, 'fetch', () => assert.fail('registro histórico verificado não precisa de rede'));
  for (const pergunta of ['Artemis II', 'quando foi o lançamento da Artemis II?', 'A Artemis 2 pousou na Lua?']) {
    const r = await (await chat(pergunta)).json();
    assert.match(r.reply, /01\/04\/2026.*10\/04\/2026.*sem pouso lunar/i);
    assert.equal(r.fontes[0].url, 'https://www.nasa.gov/mission/artemis-ii/');
    assert.equal(r.status, 'confirmado');
  }
  assert.equal(rede.mock.callCount(), 0);
});

test('NASA 2026 separa concluídas de agenda futura, omite eventos passados e respeita limite', async t => {
  dezembro(t);
  const evento = (id, data, nome) => `<li><a href="/event/${id}/" class="hds-event-item"><span class="hds-event-date" data-event-start-date="${data}T11:00:00">Dez ${data.slice(-2)}</span><h3 class="hds-event-title">${nome}</h3></a></li>`;
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(String(url), 'https://www.nasa.gov/events/');
    return new Response('<ul class="hds-event-items">' + evento('antigo', '2026-12-05', 'NASA antigo') +
      evento('futuro', '2026-12-28', 'NASA futuro') + '</ul>', { headers: {'Content-Type': 'text/html'} });
  });
  const r = await (await chat('Liste até três missões da NASA em 2026')).json();
  assert.equal(r.status, 'parcial');
  assert.match(r.reply, /concluídas[\s\S]+Artemis II[\s\S]+Próximos[\s\S]+NASA futuro/);
  assert.doesNotMatch(r.reply, /NASA antigo/);
  assert.equal(r.dados.length, 3);
  assert.equal(r.fontes.at(-1).url, 'https://www.nasa.gov/event/futuro/');
  const uma = await (await chat('Liste uma missão da NASA em 2026')).json();
  assert.equal(uma.dados.length, 1);
});

test('agenda indisponível não apaga registros históricos nem inventa lançamentos', async t => {
  dezembro(t);
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 503 }));
  const r = await (await chat('Missões da NASA 226')).json();
  assert.match(r.reply, /Artemis II/);
  assert.match(r.reply, /Não consegui consultar a agenda/);
  assert.match(r.reply, /Cobertura parcial/);
  const desconhecida = await (await chat('Qual a data de lançamento da Artemis 99?')).json();
  assert.equal(desconhecida.status, 'nao_confirmado');
  assert.deepEqual(desconhecida.dados, []);
  assert.doesNotMatch(desconhecida.reply, /2026/);
});

test('dólar de referência não é atribuído ao Banco Central quando a PTAX falha', async t => {
  dezembro(t);
  t.mock.method(globalThis, 'fetch', async url => {
    const host = new URL(url).hostname;
    if (host === 'olinda.bcb.gov.br') return new Response('', {status: 503});
    assert.match(host, /frankfurter/);
    return Response.json({ rates: { BRL: 5.42 }, date: '2026-12-15' });
  });
  const r = await (await chat('Qual a cotação do dólar hoje?')).json();
  assert.match(r.reply, /5,4200.*não é PTAX.*2026-12-15.*Frankfurter/);
  assert.doesNotMatch(r.reply, /Banco Central/);
  assert.equal(r.fontes.length, 1);
  const p = await (await chat('PTAX de hoje')).json();
  assert.equal(p.status, 'nao_confirmado');
  assert.deepEqual(p.fontes, []);
  assert.doesNotMatch(p.reply, /5,42|Frankfurter/);
});

test('PTAX mais antiga é marcada como parcial e mostrada com data em fluxo', async t => {
  dezembro(t);
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(new URL(url).hostname, 'olinda.bcb.gov.br');
    return Response.json({ value: [{ cotacaoCompra: 5.221, cotacaoVenda: 5.223, dataHoraCotacao: '2026-12-15 13:08:01' }] });
  });
  const json = await (await chat('PTAX de hoje')).json();
  assert.equal(json.status, 'parcial');
  assert.match(json.reply, /PTAX de hoje não foi confirmada[\s\S]+5,2230[\s\S]+2026-12-15/);
  const r = await chat('PTAX de hoje', true);
  const eventos = (await r.text()).trim().split('\n').map(JSON.parse);
  assert.deepEqual(eventos.map(e => e.tipo), ['fontes', 'texto', 'fim']);
  assert.deepEqual(eventos[0].fontes, json.fontes);
  assert.equal(eventos[1].t, json.reply);
});

test('API aberta para documentação, desabilitada sem segredo, e catálogo autenticado', async t => {
  dezembro(t);
  assert.equal((await api({ pergunta: 'Artemis II' }, {disabled:true})).status, 503);
  assert.equal((await api({ pergunta: 'Artemis II' }, {cred:null})).status, 401);
  assert.equal((await api({ pergunta: 'Artemis II' }, {cred:'outra'})).status, 401);
  assert.equal((await api({}, {method:'GET'})).status, 405);
  const openapi = await (await worker.fetch(new Request(base + '/v1/openapi.json'), {})).json();
  assert.equal(openapi.openapi, '3.1.0');
  assert.equal(openapi.paths['/v1/consulta'].post.security[0].BebiToken.length, 0);
  const r = await api({ pergunta: 'Artemis II', tool: 'nasa' });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('Cache-Control'), /no-store/);
  assert.equal((await r.json()).dados[0].situacao, 'concluida');
});

test('API não recebe URLs livres, não executa ações, e valida os limites', async () => {
  for (const body of [
    { pergunta: 'Artemis II https://outro.test' }, { pergunta: 'Artemis II', shell: 'não permitido' },
    { pergunta: 'Artemis II', tool: 'executar' }, { pergunta: '' }, { pergunta: 'a'.repeat(501) },
  ]) assert.equal((await api(body)).status, 400);
  assert.equal((await api({ pergunta: 'a'.repeat(9000) })).status, 413);
  assert.equal((await api({ pergunta: 'Artemis II' }, {contentType:'text/plain'})).status, 415);
  assert.equal((await api({ pergunta: 'Envie um e-mail' })).status, 422);
  assert.equal((await api({ pergunta: 'Artemis II', tool:'cambio' })).status, 422);
});

test('não produz cotação em outra moeda nem confunde previsão com taxa', async () => {
  for (const pergunta of ['PTAX do euro', 'Quanto está o dólar canadense em CAD?', 'Previsão da cotação do dólar amanhã']) {
    assert.equal((await (await chat(pergunta)).json()).status, 'nao_confirmado');
  }
});

const postWeb = (body, origem = 'https://juarezveloso.github.io') =>
  worker.fetch(new Request(base + '/v1/agentes', {
    method:'POST', headers: { Origin: origem, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }), {});

test('expõe os cinco agentes e permite o painel só na origem configurada', async t => {
  dezembro(t);
  const r = await worker.fetch(new Request(base + '/v1/agentes'), {});
  const { agentes } = await r.json();
  assert.deepEqual(agentes.map(a => a.id), ['nasa','cambio','ibge','feriados','shopping-recife']);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://juarezveloso.github.io');
  const preflight = await worker.fetch(new Request(base+'/v1/agentes',{method:'OPTIONS'}), {});
  assert.equal(preflight.status, 204);
  assert.equal((await postWeb({tool:'nasa',pergunta:'Artemis II'}, 'https://outro.test')).status, 403);
  const oficial = await postWeb({tool:'nasa',pergunta:'Artemis II'});
  assert.equal(oficial.status, 200);
  assert.match((await oficial.json()).reply, /10\/04\/2026/);
});

test('agente IBGE exige UF ou código completo, sem adivinhar homônimos', async t => {
  const rede = t.mock.method(globalThis,'fetch', async url => {
    assert.match(String(url), /^https:\/\/servicodados\.ibge\.gov\.br\/api\/v1\/localidades\/estados\/PE\/municipios\?view=nivelado$/);
    return Response.json([{ 'municipio-id': 2607901, 'municipio-nome': 'Jaboatão dos Guararapes', 'UF-sigla':'PE' },
      { 'municipio-id': 2611606, 'municipio-nome': 'Recife', 'UF-sigla':'PE' }]);
  });
  for (const [pergunta, codigo] of [['Jaboatao dos Guararapes, PE',2607901],['Qual é o código IBGE de Recife, PE?',2611606]]) {
    const d = await (await postWeb({tool:'ibge',pergunta})).json();
    assert.equal(d.status, 'confirmado');
    assert.equal(d.dados[0].codigo, codigo);
    assert.equal(d.fontes[0].url, 'https://servicodados.ibge.gov.br/api/v1/localidades/municipios/'+codigo);
  }
  assert.equal((await (await postWeb({tool:'ibge',pergunta:'Recife'})).json()).status,'nao_confirmado');
  assert.equal(rede.mock.callCount(),2);
});

test('API com token reutiliza IBGE e se abstém quando a fonte falha', async t => {
  t.mock.method(globalThis,'fetch', async url => {
    assert.match(String(url), /municipios\/2607901\?view=nivelado$/);
    return new Response('', {status:503});
  });
  const r = await api({tool:'ibge',pergunta:'2607901'});
  assert.equal(r.status,200);
  const d = await r.json();
  assert.equal(d.status,'nao_confirmado');
  assert.deepEqual(d.fontes,[]);
});

test('calendário filtra os próximos dias, descarta data inválida e esclarece escopo', async t => {
  dezembro(t);
  const rede=t.mock.method(globalThis,'fetch', async url => {
    assert.equal(String(url),'https://brasilapi.com.br/api/feriados/v1/2026');
    return Response.json([{name:'Natal',date:'2026-12-25'},{name:'Independência',date:'2026-09-07'},
      {name:'Data impossível',date:'2026-02-30'},{name:'Outro ano',date:'2027-12-25'}]);
  });
  const geral = await (await chat('Quais são os próximos feriados de 2026?')).json();
  assert.match(geral.reply,/25\/12\/2026 — Natal/);
  assert.doesNotMatch(geral.reply,/Independência|Outro ano|impossível/);
  assert.equal(geral.status,'parcial');
  const todos = await (await api({tool:'feriados',pergunta:'2026'})).json();
  assert.equal(todos.dados.length,2);
  const local = await (await postWeb({tool:'feriados',pergunta:'Feriado municipal em Recife em 2026'})).json();
  assert.equal(local.status,'nao_confirmado');
  assert.equal(rede.mock.callCount(),2);
});

test('painel não solicita URLs arbitrárias nem aciona o Worker AI', async () => {
  for (const body of [
    {tool:'ibge',pergunta:'https://outro.test'},
    {tool:'cli',pergunta:'execute um comando'},
  ]) assert.equal((await postWeb(body)).status,400);
  assert.equal((await postWeb({tool:'nasa',pergunta:'cotação do dólar hoje'})).status,422);
});

test('BrasilAPI fora do ar aciona a reserva legal só para datas fixas, sem simular fonte ao vivo', async t => {
  dezembro(t);
  t.mock.method(globalThis,'fetch', async () => new Response('',{status:503}));
  const d = await (await postWeb({tool:'feriados',pergunta:'Próximos feriados de 2026'})).json();
  assert.equal(d.status,'parcial');
  assert.match(d.reply,/BrasilAPI não respondeu/);
  assert.deepEqual(d.dados,[{data:'2026-12-25',nome:'Natal'}]);
  assert.match(d.fontes[0].url,/planalto.gov.br/);
  assert.equal((await (await postWeb({tool:'feriados',pergunta:'Feriados de 2022'})).json()).status,'nao_confirmado');
});
