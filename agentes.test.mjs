import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';

const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const script = fs.readFileSync(new URL('./agentes.js', import.meta.url), 'utf8');
const layout = fs.readFileSync(new URL('./sw.js', import.meta.url), 'utf8');

test('o painel monta o catálogo, envia só a pergunta e exibe fontes como texto', async () => {
  const nos = {};
  function novo() {
    return {
      value:'', textContent:'', disabled:true, eventos:{}, filhos:[],
      addEventListener(evento, handler) { this.eventos[evento] = handler; },
      showModal() { this.aberto = true; },
      replaceChildren(...filhos) { this.filhos = filhos; if (filhos[0]?.value) this.value=filhos[0].value; },
      appendChild(filho) { this.filhos.push(filho); },
    };
  }
  const chamadas=[];
  const contexto = vm.createContext({ document:{
    getElementById(id) { assert.ok(html.includes('id="'+id+'"'), 'ID no HTML: '+id); return nos[id] ??= novo(); },
    createElement: novo,
  }, Option: function(text,value){ this.textContent=text;this.value=value; },
  fecharPainel:()=>{}, URL, AbortSignal, AbortController, fetch:async (url, opts)=>{
    chamadas.push([url,opts]);
    return {ok:true,json:async()=>opts?.method
      ? {status:'confirmado',reply:'<b>Artemis II</b>',fontes:[
        {titulo:'NASA oficial',url:'https://www.nasa.gov/mission/artemis-ii/'},
        {titulo:'inválida',url:'javascript:alert(1)'},
      ]}
      : {agentes:[{id:'nasa',nome:'Exploração espacial',exemplo:'Artemis II'}]}};
  }});
  assert.match(html, /iniciarPainelAgentes\(WORKER_URL\)/);
  assert.match(layout, /agentes\.js/);
  vm.runInContext(script+"\niniciarPainelAgentes('https://bebi.test');", contexto);
  await nos['abrir-agentes'].eventos.click();
  assert.equal(nos['painel-agentes'].aberto,true);
  assert.equal(nos['agente-consultar'].disabled,false);
  assert.equal(nos['agente-tipo'].value,'nasa');
  assert.match(nos['agente-exemplo'].textContent,/Artemis II/);
  nos['agente-pergunta'].value='  Artemis II  ';
  await nos['agente-form'].eventos.submit({preventDefault(){}});
  assert.equal(chamadas[1][0],'https://bebi.test/v1/agentes');
  assert.deepEqual(JSON.parse(chamadas[1][1].body),{tool:'nasa',pergunta:'Artemis II'});
  assert.equal(nos['agente-status'].textContent,'Dados da fonte');
  assert.equal(nos['agente-resposta'].textContent,'<b>Artemis II</b>');
  assert.equal(nos['agente-fontes'].filhos.length,1);
  assert.equal(nos['agente-fontes'].filhos[0].filhos[0].textContent,'NASA oficial');
});
