import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';
const req=q=>new Request('https://bebi.test/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:[{role:'user',content:q}]})});
test('aceita UF entre parênteses e consulta a fonte em vez de pedir UF novamente',async t=>{
  const net=t.mock.method(globalThis,'fetch',async url=>{
    assert.match(String(url),/estados\/SP\/municipios/);
    return Response.json([{'municipio-nome':'Cubatão','municipio-id':3513504,'UF-sigla':'SP'}]);
  });
  const d=await (await worker.fetch(req('No cadastro do IBGE, qual é o código do município de Cubatão (sp)?!'),{AI:{run:()=>assert.fail()}})).json();
  assert.equal(d.dados?.[0]?.codigo,3513504); assert.equal(net.mock.callCount(),1);
});
test('uma menção ao IBGE não sequestra um lote de assuntos',async t=>{
  t.mock.method(globalThis,'fetch',()=>assert.fail('não dispara pesquisa para um lote inteiro'));
  const prompt='Q0001: Qual é o código IBGE de Cubatão, SP?\nQ0002: Quem escreveu Dom Casmurro?\nQ0003: Qual o status da Artemis II da NASA?';
  const r=await (await worker.fetch(req(prompt),{AI:{run:async (_,opts)=>{assert.equal(opts.messages.at(-1).content,prompt); return {response:'passou ao modelo'};}}})).json();
  assert.equal(r.reply,'passou ao modelo');
});
test('perguntar o significado da sigla IBGE não é consulta municipal',async t=>{
  t.mock.method(globalThis,'fetch',()=>assert.fail());
  const r=await (await worker.fetch(req('O que significa IBGE?'),{AI:{run:async()=>({response:'Instituto Brasileiro de Geografia e Estatística'})}})).json();
  assert.match(r.reply,/Instituto Brasileiro/);
});
const lote='Q0001: Capital do Canadá?\nQ0002: Em que ano foi promulgada a Constituição brasileira?\nQ0003: 2+2?';
test('resposta em lote preserva respostas válidas e não exibe BUSCAR por item', async t=>{
  t.mock.method(globalThis,'fetch',()=>assert.fail('não busca para o lote inteiro'));
  const r=await (await worker.fetch(req(lote),{AI:{run:async()=>({response:'Q0001: Ottawa\nQ0002: BUSCAR: constituição\nQ0003: 4'})}})).json();
  assert.equal(r.reply,'Q0001: Ottawa\nQ0002: Não consegui confirmar.\nQ0003: 4');
});
test('se BUSCAR vier dividido no streaming de lote, não vaza trecho do comando', async t=>{
  t.mock.method(globalThis,'fetch',()=>assert.fail());
  const reqStream=new Request('https://bebi.test/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fluxo:true,messages:[{role:'user',content:lote}]})});
  const parts=['Q0001: Ottawa\nQ0002: BU','SCAR: constituição\nQ0003: ','4'];
  const output=new ReadableStream({start(c){const en=new TextEncoder();for(const response of parts)c.enqueue(en.encode('data: '+JSON.stringify({response})+'\n\n'));c.close();}});
  const r=await worker.fetch(reqStream,{AI:{run:async()=>output}});
  const result=(await r.text()).trim().split('\n').map(JSON.parse).filter(x=>x.tipo==='texto').map(x=>x.t).join('');
  assert.equal(result,'Q0001: Ottawa\nQ0002: Não consegui confirmar.\nQ0003: 4');
});
