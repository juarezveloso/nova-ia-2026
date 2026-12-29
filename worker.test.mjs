import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import worker from './worker.js';

const url = 'https://bebi.test/';
const mensagem = (content) => ({ role: 'user', content });
const chamar = (body, run, extras = {}, headers = {}) => worker.fetch(new Request(url, {
  method: 'POST',
  body: JSON.stringify(body),
  headers,
}), { AI: { run }, ...extras });

function sse(...partes) {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controlador) {
      for (const parte of partes) controlador.enqueue(encoder.encode(parte));
      controlador.close();
    },
  });
}

test('valida JSON, histórico, origem e modelo', async () => {
  const run = async (modelo, entrada) => {
    assert.equal(typeof modelo, 'string');
    assert.equal(entrada.messages.at(-1).content, 'Olá');
    return { response: 'Tudo bem' };
  };
  assert.equal((await chamar(null, run)).status, 400);
  assert.equal((await chamar({ messages: [] }, run)).status, 400);
  assert.equal((await chamar({}, run, {}, { Origin: 'https://outro.test' })).status, 403);
  const resposta = await chamar({ modelo: '__proto__', messages: [null, mensagem('Olá')] }, run);
  assert.equal(resposta.status, 200);
  assert.equal((await resposta.json()).reply, 'Tudo bem');
});

test('limita o corpo da requisição mesmo sem Content-Length', async () => {
  const resposta = await chamar({ system: 'x'.repeat(16 * 1024 * 1024) }, () => assert.fail());
  assert.equal(resposta.status, 413);
});

test('usa a hora de Brasília sem chamar a IA', async () => {
  const resposta = await chamar({ messages: [mensagem('Que horas são?')], fluxo: true }, () => assert.fail());
  assert.match(await resposta.text(), /horário de Brasília/);
});

test('preserva o final da pergunta e limita o contexto', async () => {
  const pergunta = 'x'.repeat(60000) + ' Qual é a conclusão?';
  const resposta = await chamar({ system: 'z'.repeat(30000), messages: [mensagem(pergunta)] }, async (_, entrada) => {
    assert.match(entrada.messages.at(-1).content, /Qual é a conclusão\?$/);
    assert.ok(entrada.messages.reduce((total, m) => total + m.content.length, 0) <= 48000);
    return { response: 'ok' };
  });
  assert.equal(resposta.status, 200);
});

test('pesquisa BUSCAR fragmentado em SSE e preserva zero e a última linha', async (t) => {
  t.mock.method(globalThis, 'fetch', async (endereco) => {
    const host = new URL(endereco).hostname;
    if (host === 'pt.wikipedia.org') return Response.json({ query: { pages: { 1: { title: 'Assunto', extract: 'Referência' } } } });
    return new Response('');
  });
  let chamadas = 0;
  const resposta = await chamar({ messages: [mensagem('Explique o assunto')], fluxo: true }, async (_, entrada) => {
    if (++chamadas === 1) return sse('data: {"response":"BUS"}\n', 'data: {"response":"CAR: Assunto"}');
    assert.match(entrada.messages.at(-1).content, /Referência/);
    return sse('data: {"response":"Valor: "}\n', 'data: {"response":0}');
  });
  const eventos = (await resposta.text()).trim().split('\n').map(JSON.parse);
  assert.equal(chamadas, 2);
  assert.equal(eventos[0].fontes[0].titulo, 'Wikipédia: Assunto');
  assert.equal(eventos.filter(e => e.tipo === 'texto').map(e => e.t).join(''), 'Valor: 0');
  assert.equal(eventos.at(-1).tipo, 'fim');
});

test('consulta somente as duas séries do IPCA, em paralelo', async (t) => {
  const pendentes = [];
  t.mock.method(globalThis, 'fetch', (endereco) => new Promise((resolver) => {
    const destino = new URL(endereco);
    assert.equal(destino.hostname, 'api.bcb.gov.br');
    pendentes.push({ caminho: destino.pathname, resolver });
    if (pendentes.length === 2) {
      for (const p of pendentes) p.resolver(Response.json([{ valor: '3.5', data: '01/10/2026' }]));
    }
  }));
  const resposta = await chamar({ messages: [mensagem('Qual o IPCA atual?')] }, async (_, entrada) => {
    assert.match(entrada.messages.at(-1).content, /IPCA do mês: 3.5%/);
    return { response: '3.5%' };
  });
  assert.equal(resposta.status, 200);
  assert.deepEqual(pendentes.map(p => p.caminho.match(/sgs\.(\d+)/)[1]), ['13522', '433']);
});

test('valida o destino antes de ler e bloqueia redirecionamento não permitido', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    new Response(null, { status: 302, headers: { Location: 'https://outro.test/' } }));
  for (const link of ['https://outro.test/doc', 'https://www.nasa.gov/doc']) {
    const resposta = await chamar({ messages: [mensagem('Leia ' + link)] }, async (_, entrada) => {
      assert.match(entrada.messages.at(-1).content, /Não foi possível ler o link/);
      return { response: 'Sem acesso' };
    });
    assert.equal(resposta.status, 200);
  }
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(fetch.mock.calls[0].arguments[1].redirect, 'manual');
});

test('a licença só é aceita por POST autenticado', async () => {
  let chamadas = 0;
  const env = { CHAVE_LICENCA: 'chave-de-teste', AI: { run: async () => { chamadas++; } } };
  const rota = url + 'aceitar-licenca';
  assert.equal((await worker.fetch(new Request(rota + '?confirmar=sim'), env)).status, 200);
  for (const chave of ['inválida', env.CHAVE_LICENCA]) {
    const resposta = await worker.fetch(new Request(rota, {
      method: 'POST', headers: { Origin: new URL(url).origin }, body: new URLSearchParams({ chave }),
    }), env);
    assert.equal(resposta.status, chave === env.CHAVE_LICENCA ? 200 : 403);
  }
  assert.equal(chamadas, 1);
});

test('mantém geração, análise de imagens e transcrição nos modelos dedicados', async () => {
  const imagem = 'aW1hZ2Vt';
  const gerar = await chamar({ desenhar: 'Uma flor' }, async (modelo) => {
    if (modelo.includes('flux')) return { image: imagem };
    return { response: 'A flower' };
  });
  assert.equal((await gerar.json()).imagem, imagem);

  const analisar = await chamar({ image: imagem, messages: [mensagem('Que horas são?')] },
    async (modelo, entrada) => {
      assert.match(modelo, /vision/);
      assert.match(entrada.prompt, /Que horas são/);
      return { description: 'Relógio' };
    });
  assert.equal((await analisar.json()).reply, 'Relógio');

  const audio = await chamar({ audio: imagem }, async (modelo, entrada) => {
    assert.match(modelo, /whisper/);
    assert.equal(entrada.language, 'pt');
    return { text: ' Teste de voz ' };
  });
  assert.equal((await audio.json()).texto, 'Teste de voz');
});

test('reconhece os cômodos da planta e descarta linhas duplicadas', async () => {
  const resposta = await chamar({ planta: 'aW1hZ2Vt' }, async () => ({
    response: 'SALA;1;3 m x 4 m\nSALA;1;3 m x 4 m\nQUARTO;2;3 m x 3 m',
  }));
  assert.equal(resposta.status, 200);
  const { comodos } = await resposta.json();
  assert.deepEqual(comodos.map(({ nome, area }) => [nome, area]), [['SALA', 12], ['QUARTO', 9]]);
});

test('modo código não consulta links nem segue pedidos BUSCAR do modelo', async (t) => {
  const rede = t.mock.method(globalThis, 'fetch', () => assert.fail('consulta externa'));
  const resposta = await chamar({
    codigo: true, messages: [mensagem('Revise o preço atual em https://www.nasa.gov/')],
  }, async () => ({ response: 'BUSCAR: um termo' }));
  assert.equal(resposta.status, 200);
  assert.equal(rede.mock.callCount(), 0);
});

test('retoma o assunto econômico anterior em perguntas curtas', async (t) => {
  const rede = t.mock.method(globalThis, 'fetch', async (endereco) => {
    assert.match(String(endereco), /sgs\.432\//);
    return Response.json([{ valor: '12.25', data: '19/11/2026' }]);
  });
  const r = await chamar({ messages: [
    mensagem('O que é Selic?'), { role: 'assistant', content: 'É a taxa básica.' }, mensagem('E hoje?'),
  ] }, async (_, dados) => {
    assert.match(dados.messages.at(-1).content, /12\.25%/);
    assert.match(dados.messages.at(-1).content, /19\/11\/2026/);
    return { response: '12,25%' };
  });
  assert.equal(r.status, 200);
  assert.equal(rede.mock.callCount(), 1);
});

test('usa a moeda explicitamente pedida e cita o provedor que respondeu', async (t) => {
  const chamadas = [];
  t.mock.method(globalThis, 'fetch', async (endereco) => {
    chamadas.push(String(endereco));
    if (String(endereco).includes('frankfurter')) return new Response('', { status: 503 });
    assert.match(String(endereco), /latest\/EUR$/);
    return Response.json({ rates: { BRL: 6.32 }, time_last_update_utc: '24/11/2026' });
  });
  const r = await chamar({ messages: [mensagem('Qual é a PTAX de hoje?'), mensagem('E o euro?')] },
    async (_, dados) => {
      assert.match(dados.messages.at(-1).content, /Euro: R\$ 6\.3200/);
      assert.doesNotMatch(dados.messages.at(-1).content, /Dólar|Banco Central/);
      return { response: 'R$ 6,32' };
    });
  assert.equal(r.status, 200);
  assert.equal(chamadas.length, 2);
  assert.match((await r.json()).fontes[0].titulo, /ExchangeRate-API/);
});

test('uma retomada ambígua não dispara pesquisa automática', async (t) => {
  const rede = t.mock.method(globalThis, 'fetch', () => assert.fail('busca sem assunto'));
  const r = await chamar({ messages: [mensagem('Compare euro e Selic.'), mensagem('E agora?')] },
    async (_, dados) => {
      assert.equal(dados.messages.at(-1).content, 'E agora?');
      return { response: 'Você quer saber do euro ou da Selic?' };
    });
  assert.equal(r.status, 200);
  assert.equal(rede.mock.callCount(), 0);
});

const agora = '2026-12-28T16:00:00Z';
function item(titulo, url, data = agora, resumo = '') {
  return '<item><title>' + titulo + '</title><link>' + url + '</link><pubDate>' +
    data + '</pubDate><description>' + resumo + '</description></item>';
}
const semModelo = () => assert.fail('não deve chamar o modelo');

test('Cuba sem a palavra hoje dispara consultas simultâneas e separa ataque de invasão', async t => {
  t.mock.timers.enable({apis:['Date'], now:new Date(agora)});
  const pendentes = [];
  t.mock.method(globalThis, 'fetch', url => new Promise(resolve => {
    pendentes.push({url,resolve});
    if (pendentes.length === 5) {
      pendentes[0].resolve(new Response('',{status:503}));
      for (const p of pendentes.slice(1)) {
        p.resolve(new Response(
          item('EUA atacam Cuba', 'https://g1.globo.com/a') +
          item('Trump ataca Cuba', 'https://g1.globo.com/b') +
          item('Trump e Cuba negociam', 'https://c.test/') +
          item('EUA atacam outro país', 'https://d.test/') +
          item('Ataque dos EUA em Havana', 'https://e.test/', '2026-12-28T02:55:00Z') +
          item('Cuba e EUA após ataque', 'https://f.test/', '2026-12-28T22:00:00Z') +
          item('Ataque americano a Cuba', 'https://g.test/', 'inválida')));
      }
    }
  }));
  const d=await (await chamar({messages:[mensagem('Os EUA invadiram Cuba?')]}, semModelo)).json();
  assert.equal(new Set(pendentes.map(p=>new URL(p.url).hostname)).size,5);
  assert.match(d.reply,/ataques aéreos em Havana/);
  assert.match(d.reply,/não confirmam uma invasão terrestre/);
  assert.equal(d.fontes.length,3);
  assert.equal(d.fontes[2].url,'https://g1.globo.com/a');
});

test('retomada de Cuba em fluxo mantém a data e não apresenta notícia de ontem como nova', async t => {
  t.mock.timers.enable({apis:['Date'], now:new Date('2026-12-29T04:10:00Z')});
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('indisponível'); });
  const r=await chamar({fluxo:true,messages:[mensagem('Trump invadiu Cuba?'),{role:'assistant',content:'Em 1961...'},mensagem('me respondeu isso mas hj ele fez')]},semModelo);
  const eventos=(await r.text()).trim().split('\n').map(JSON.parse);
  assert.equal(eventos[0].fontes.length,2);
  assert.match(eventos[1].t,/28\/12\/2026.*não comprova um novo ataque hoje \(29\/12\/2026\)/);
  assert.equal(eventos[2].tipo,'fim');
});

test('consulta histórica de 1961 não dispara cobertura de hoje', async t=>{
  const rede=t.mock.method(globalThis,'fetch',semModelo);
  const d=await (await chamar({messages:[mensagem('Os EUA invadiram Cuba em 1961?')]},async()=>({response:'Baía dos Porcos'}))).json();
  assert.equal(rede.mock.callCount(),0);
  assert.match(d.reply,/Baía dos Porcos/);
});

test('busca pública combina fontes distintas e envia ao modelo os trechos relevantes',async t=>{
  const hosts=new Set();
  t.mock.method(globalThis,'fetch',async url=>{
    const host=new URL(url).hostname;
    hosts.add(host);
    if(host==='pt.wikipedia.org') return Response.json({query:{pages:{1:{title:'Canadá',extract:'A capital é Ottawa.'}}}});
    return new Response(url.includes('/search?format=rss')?
      item('Canadá', 'https://exemplo.test/',agora,'Ottawa é a capital do Canadá.')+
      item('Capital financeiro', 'https://fora.test/'):'');
  });
  const r=await chamar({messages:[mensagem('Qual é a capital do Canadá?')]},async(_,opts)=>{
    const contexto=opts.messages.at(-1).content;
    assert.match(contexto,/exemplo.test/);
    assert.match(contexto,/pt.wikipedia.org/);
    assert.doesNotMatch(contexto,/financeiro/);
    return {response:'Ottawa'};
  });
  assert.ok(hosts.size>=5);
  assert.equal((await r.json()).fontes.length,2);
});

test('mantém dados pessoais e documentos fora dos buscadores',async t=>{
  const rede=t.mock.method(globalThis,'fetch',semModelo);
  for(const q of ['Qual é minha agenda de hoje?', 'Qual é a senha de teste@exemplo.com?', '=== DOCUMENTO: dados ===\nnotícias de hoje']){
    await chamar({messages:[mensagem(q)]},async()=>({response:'BUSCAR: exemplo'}));
  }
  assert.equal(rede.mock.callCount(),0);
});

test('notícia sem fonte recente fica sem confirmação e não gera negativa categórica',async t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(agora)});
  t.mock.method(globalThis,'fetch',async()=>new Response(item('Ataque da Rússia à Ucrânia','https://a.test','2026-12-15T10:00:00Z')));
  const r=await chamar({messages:[mensagem('Rússia atacou a Ucrânia?')]},semModelo);
  const d=await r.json();
  assert.equal(d.status,'nao_confirmado');
  assert.equal(d.fontes.length,0);
});

test('SpaceX seleciona voo concluído e ignora missões futuras e matérias mais novas', async t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(agora)});
  const registro = {name:'Falcon 9 | exemplo',launch_service_provider:{name:'SpaceX'},status:{id:3},net:'2026-12-27T01:30:00Z'};
  const rede=t.mock.method(globalThis,'fetch',async url=>url.includes('ll.thespacedevs.com')?
    Response.json({results:[{...registro,name:'Missão futura',net:'2026-12-30T00:00:00Z'},registro]}):
    new Response(item('SpaceX lança Starship','https://jornal.test/')));
  const d=await (await chamar({messages:[mensagem('Qual foi o utimo foguete lançado pela space x?')]},semModelo)).json();
  assert.match(d.reply,/Falcon 9.*26\/12\/2026/);
  assert.doesNotMatch(d.reply,/Starship|futura/);
  assert.equal(d.fontes.length,2);
  assert.equal(rede.mock.callCount(),6);
});

test('indisponibilidade do catálogo não transforma a última manchete no último lançamento', async t=>{
  t.mock.timers.enable({apis:['Date'],now:new Date(agora)});
  t.mock.method(globalThis,'fetch',async()=>new Response(item('SpaceX lança Starship','https://jornal.test/')));
  const d=await (await chamar({messages:[mensagem('Último lançamento da SpaceX')]},semModelo)).json();
  assert.match(d.reply,/Não pude confirmar.*voo mais recente/);
  assert.doesNotMatch(d.reply,/Starship/);
});

test('consulta o cadastro de países do IBGE por nome completo e traz o link da ficha', async t=>{
  t.mock.method(globalThis,'fetch',async url=>url.endsWith('/paises/')?
    Response.json([{id:{'ISO-3166-1-ALPHA-2':'PT'},nome:{abreviado:'Portugal'},governo:{capital:{nome:'Lisboa'}}}]):new Response(''));
  const d=await (await chamar({messages:[mensagem('Qual é a capital de Portugal?')]},async(_,opts)=>{
    assert.match(opts.messages.at(-1).content,/Lisboa/);
    return {response:'Lisboa'};
  })).json();
  assert.equal(d.fontes[0].url,'https://servicodados.ibge.gov.br/api/v1/paises/PT');
});

test('vistas do Rio destacam o Cristo inteiro e preservam o estilo solicitado', async () => {
  for (const pedido of ['gera uma imagem do Rio de Janeiro', 'faz uma imagem do rio', 'Cristo Redentor', 'Rio de Janeiro em aquarela']) {
    const resposta = await chamar({desenhar:pedido},async (modelo,entrada)=>{
      if (modelo.includes('vision')) return {description:'YES'};
      if (!modelo.includes('flux')) return {response:'Watercolor, blue sky.'};
      const prompt = entrada.multipart ? (await lerFormFoto(entrada)).get('prompt') : entrada.prompt;
      assert.match(prompt,/^Christ the Redeemer/);
      assert.match(prompt,/both hands inside the frame/);
      if (pedido.includes('aquarela')) assert.match(prompt,/Watercolor/);
      return {image:btoa('vista')};
    });
    assert.equal((await resposta.json()).verificacao,'visivel');
  }
});

test('respeita exclusões, rios, outros temas e enquadramentos específicos', async () => {
  for (const pedido of ['um rio na floresta','Rio de Janeiro sem o Cristo','apenas a praia de Copacabana no Rio de Janeiro','mapa do Rio de Janeiro', 'Rio Grande do Sul','um retrato no Rio de Janeiro', 'foto de Salvador']) {
    const d=await (await chamar({desenhar:pedido}, async modelo => modelo.includes('flux') ?
      {image:btoa('foto')} : {response:'Requested composition'})).json();
    assert.equal(d.prompt,'Requested composition');
    assert.equal(d.verificacao,undefined);
  }
});

test('verifica de novo e limita a uma segunda geração se o Cristo ficar cortado',async()=>{
  let imagens=0;
  const d=await (await chamar({desenhar:'Rio de Janeiro'},async modelo=> {
    if(modelo.includes('flux')) return {image:btoa('foto'+(++imagens))};
    return {response:'NO'};
  })).json();
  assert.equal(imagens,2);
  assert.equal(d.imagem,btoa('foto2'));
  assert.equal(d.verificacao,'rever');
  assert.match(d.prompt,/Close aerial/);
});

test('preserva a primeira imagem se faltar visão ou a segunda geração falhar',async()=>{
  for(const falha of ['visao','imagem']){
    let imagens=0;
    const d=await (await chamar({desenhar:'Rio de Janeiro'}, async modelo=>{
      if(modelo.includes('flux') && ++imagens===1) return {image:btoa('vista')};
      if(modelo.includes('vision') && falha==='imagem') return {response:'NO'};
      throw new Error('indisponível');
    })).json();
    assert.equal(d.imagem,btoa('vista'));
    assert.equal(d.verificacao,falha==='visao'?'indisponivel':'rever');
    assert.equal(imagens,falha==='visao'?1:2);
  }
});

test('dá identidade à orla de Havana sem substituir destinos específicos ou estilos',async()=>{
  for(const pedido of ['Cuba','foto de Cuba','gerar uma imagem de Cuba','faz uma foto de Havana','Cuba ao estilo de aquarela','uma foto de Varadero em Cuba','Rio de Janeiro e Cuba juntos']){
    const d=await (await chamar({desenhar:pedido},async modelo=>modelo.includes('flux')?
      {image:btoa('vista')}:{response:'Custom scene'})).json();
    if (/aquarela|Varadero|juntos/.test(pedido)) assert.equal(d.prompt,'Custom scene');
    else {
      assert.match(d.prompt,/Malecón.*Havana/);
      assert.match(d.prompt,/One distinctive 1950s Cuban car/);
    }
    assert.equal(d.verificacao,undefined);
  }
});

test('na edição de uma foto, mantém o original no fluxo de edição sem impor uma vista padrão',async()=>{
  for(const pedido of ['Rio de Janeiro','Cuba']){
    const d=await (await chamar({desenhar:pedido,origem:btoa('foto')},async (modelo,entrada)=>{
      if(!entrada.image_b64) return {response:'Edit original photo'};
      assert.equal(entrada.image_b64,btoa('foto'));
      assert.equal(entrada.prompt,'Edit original photo');
      return new Response('resultado').body;
    })).json();
    assert.equal(d.imagem,btoa('resultado'));
    assert.equal(d.verificacao,undefined);
  }
});

test('aceita respostas da visão em português e preserva a imagem em caso de dúvida',async()=>{
  for(const [texto,status,tentativas] of [['**Sim.**','visivel',1],['Não. Está cortado.','rever',2],['Não consigo identificar.','indisponivel',1],['Incerto','indisponivel',1]]){
    let geradas=0;
    const d=await (await chamar({desenhar:'gera uma imagem do Rio de Janeiro'},async modelo=>{
      if(modelo.includes('flux')) return {image:btoa('foto'+(++geradas))};
      return {response:texto};
    })).json();
    assert.equal(d.verificacao,status);
    assert.equal(geradas,tentativas);
  }
});

function lerFormFoto({multipart}) {
  return new Response(multipart.body, {headers:{'Content-Type':multipart.contentType}}).formData();
}

test('fotografia com perspectiva natural, orientação e tipos de arquivo', async()=>{
  for (const [pedido,largura,altura,tema] of [
    ['Gere uma imagem realista do Rio',1216,832,/soapstone mosaic/],
    ['Cuba mais realista',1216,832,/wide weathered asphalt/i],
    ['foto vertical de uma praça',832,1216,/photograph/],
    ['foto quadrada de Havana',1024,1024,/photograph/]
  ]) {
    const d=await (await chamar({desenhar:pedido},async(modelo,entrada)=>{
      if(modelo.includes('vision'))return {response:'Sim'};
      if(!modelo.includes('flux')){
        assert.match(entrada.messages[0].content,/documentary photograph/);
        return {response:'A photograph'};
      }
      assert.match(modelo,/flux-2-klein-4b/);
      const form=await lerFormFoto(entrada);
      assert.equal(+form.get('width'),largura);
      assert.equal(+form.get('height'),altura);
      assert.match(form.get('prompt'),tema);
      return {image:'iVBORw0KGgo='};
    })).json();
    assert.equal(d.tipo,'image/png');
  }
});

test('indisponibilidade técnica usa modelo anterior e mantém o assunto',async()=>{
  const modelos=[];
  const d=await (await chamar({desenhar:'Havana'},async (modelo,entrada)=>{
    modelos.push(modelo);
    if(entrada.multipart)throw new Error('3040 out of capacity');
    assert.match(entrada.prompt,/Malecón/);
    return {image:btoa('ok')};
  })).json();
  assert.equal(modelos.length,2);
  assert.match(d.modelo,/flux-1-schnell/);
});

test('não repete a geração em caso de rejeição de conteúdo',async()=>{
  let chamadas=0;
  const r=await chamar({desenhar:'Havana'},async()=>{chamadas++;throw new Error('moderation rejected')});
  assert.equal(r.status,502);
  assert.equal(chamadas,1);
});

test('mais realista reaproveita a descrição da última imagem e preserva o assunto',async()=>{
  const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
  const trecho=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
  const obter=new Function(trecho('function normalizarBuscaBebi','function fonteDoAssunto')+
    trecho('function pedidoMaisRealista','async function desenharNaConversa')+';return pedidoMaisRealista')();
  const anterior={papel:'ai',texto:'🎨 [imagem gerada: Havana in watercolor]'};
  const q='agora ajuste pra algo mais real';
  assert.equal(obter(q,anterior),'Havana in watercolor');
  assert.equal(obter('mais realista',anterior),'Havana in watercolor');
  assert.equal(obter('mais realista',{papel:'ai',texto:'Oi'}),'');
  assert.equal(obter('mais realista',{...anterior,papel:'user'}),'');
  assert.equal(obter('qual é a capital de Cuba?',anterior),'');
  const d=await (await chamar({desenhar:obter(q,anterior),realismo:true},async(modelo,entrada)=>{
    if(entrada.multipart)return {image:btoa('foto')};
    assert.match(entrada.messages.at(-1).content,/fotografia documental.*Havana/);
    return {response:'Photo of Havana'};
  })).json();
  assert.equal(d.realismo,true);
  assert.match(d.modelo,/flux-2-klein/);
});
