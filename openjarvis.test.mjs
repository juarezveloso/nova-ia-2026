import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const fonte=readFileSync(new URL('openjarvis.js',import.meta.url),'utf8');
const api=new Function(fonte+';return bebiJarvis')();
const worker='https://bebi.test';
const base='http://127.0.0.1:8000/v1';
const token='chave-apenas-do-teste';

test('atalhos de texto e voz deixam a conversa comum intacta',()=>{
  for (const t of ['ata','tarefas','email','dados']) assert.deepEqual(api.interpretar('/'+t+' notas'),{tarefa:t,local:false,texto:'notas'});
  for (const q of ['Jarvis, bom dia','OpenJarvis: bom dia','/jarvis bom dia']) assert.deepEqual(api.interpretar(q),{tarefa:'conversa',local:true,texto:'bom dia'});
  for(const q of ['Quem é Jarvis?', 'Jarvison', 'Abra Outlook', 'foto de Cuba','/dadosx']) assert.equal(api.interpretar(q),null);
});

test('o servidor precisa listar o modelo antes do chat, sem anexos, ferramentas ou histórico',async()=>{
  const urls=[];
  const cliente=api.cliente(worker,async (url,o)=>{
    urls.push(url);
    assert.equal(o.headers.Authorization,'Bearer '+token);
    assert.equal(o.credentials,'omit');
    assert.equal(o.redirect,'error');
    if(o.method==='GET')return Response.json({data:[{id:'modelo'},{id:'modelo'},{}]});
    const body=JSON.parse(o.body);
    assert.equal(body.stream,false);
    assert.equal(body.model,'modelo');
    assert.deepEqual(body.messages.map(m=>m.role),['system','user']);
    assert.equal(body.messages[1].content,'olá');
    assert.ok(!('tools' in body));
    assert.doesNotMatch(o.body,/chave-apenas-do-teste/);
    return Response.json({choices:[{message:{content:' Oi! '}}]});
  });
  await assert.rejects(cliente.perguntar('conversa','olá','modelo'),/Conecte/);
  assert.deepEqual(await cliente.conectar(token),['modelo']);
  await assert.rejects(cliente.perguntar('conversa','olá','outro'),/Conecte/);
  assert.equal(await cliente.perguntar('conversa','olá','modelo'),'Oi!');
  cliente.desligar();
  await assert.rejects(cliente.perguntar('conversa','olá','modelo'),/Conecte/);
  assert.deepEqual(urls,[base+'/models',base+'/chat/completions']);
});

test('falha local não envia texto ou chave à nuvem',async()=>{
  const urls=[];
  const cliente=api.cliente(worker,async(url,o)=>{
    urls.push(url);
    if(o.method==='GET') return Response.json({data:[{id:'abc'}]});
    throw new TypeError('rede');
  });
  await cliente.conectar(token);
  await assert.rejects(cliente.perguntar('ata','notas internas','abc'),/rede local/);
  assert.deepEqual(urls,[base+'/models',base+'/chat/completions']);
});

test('nenhuma chave local sai no pedido de uma tarefa com a Bebi',async()=>{
  const cliente=api.cliente(worker,async(url,o)=>{
    if(o.method==='GET')return Response.json({data:[{id:'exemplo'}]});
    assert.equal(url,worker);
    assert.ok(!o.headers.Authorization);
    assert.doesNotMatch(o.body,/chave-apenas-do-teste/);
    const d=JSON.parse(o.body);
    assert.equal(d.codigo,true);
    assert.equal(d.messages.length,1);
    assert.match(d.system,/rascunho/);
    return Response.json({reply:'Olá'});
  });
  await cliente.conectar(token);
  assert.equal(await cliente.perguntar('email','escreva um e-mail',null),'Olá');
  await assert.rejects(cliente.perguntar('dados','x'.repeat(12001),null),/12 mil/);
});

test('chave inválida, ausência de modelos e cancelamento mantêm o modo desconectado',async()=>{
  for(const [obj,erro] of [[new Response('',{status:401}),/recusado/],[Response.json({data:[]}),/modelos/]]){
    const c=api.cliente(worker,async()=>obj);
    await assert.rejects(c.conectar(token),erro);
    assert.equal(c.conectado(),false);
  }
  const c=api.cliente(worker,async(u,o)=>new Promise((resolve,reject)=>o.signal.addEventListener('abort',()=>reject(new Error()))));
  const consulta=c.conectar(token);
  c.cancelar();
  await assert.rejects(consulta,/cancelada/);
  assert.equal(c.conectado(),false);
});

test('painel integrado antes de qualquer comando do PC e busca de texto',()=>{
  const h=readFileSync(new URL('index.html',import.meta.url),'utf8');
  const ids=[...fonte.matchAll(/porId\('([^']+)'\)/g)].map(m=>m[1]);
  for(const id of ids)assert.ok(h.includes('id="oj-'+id+'"'),id);
  const enviar=h.slice(h.indexOf('async function sendMessage()'));
  assert.ok(enviar.indexOf('abrirJarvis(comando)')>=0);
  assert.ok(enviar.indexOf('abrirJarvis(comando)')<enviar.indexOf('comandosPC.reconhecer'));
  assert.ok(h.indexOf('src="openjarvis.js')<h.indexOf('bebiJarvis.iniciar'));
  assert.doesNotMatch(fonte,/innerHTML|localStorage|sessionStorage/);
});
