import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const codigo = readFileSync(new URL('./comandos-pc.js', import.meta.url), 'utf8');
const { reconhecer } = runInNewContext(codigo + '\ncomandosPC');

test('reconhece aplicativos e comandos de energia explícitos', () => {
  for (const [texto, esperado] of [
    ['Abrir e-mail Outlook', 'outlook'],
    ['abrir emailoutloook', 'outlook'],
    ['Bebi, pode abrir o Outlook pra mim?', 'outlook'],
    ['Abra o Outlook no navegador', 'outlook-web'],
    ['Por favor, abra o aplicativo do Outlook no meu computador.', 'outlook'],
    ['Quero abrir meu e-mail do Outlook', 'outlook'],
    ['Abre o out look, por favor.', 'outlook'],
    ['Você consegue abrir o Microsoft Outlook?', 'outlook'],
    ['Abre o navegador padrão.', 'navegador'],
    ['Abra o Google Chrome', 'chrome'],
    ['Abra o Microsoft Edge', 'edge'],
    ['Abrir no PC o Firefox', 'firefox'],
    ['Abra a Calculadora', 'calculadora'],
    ['Abrir Downloads', 'downloads'],
    ['Desligue o computador!', 'desligar'],
    ['Reinicie meu PC', 'reiniciar'],
    ['Bloqueie o Windows', 'bloquear'],
    ['Ligar meu PC', 'ligar'],
  ]) assert.equal(reconhecer(texto), esperado, texto);
});

test('ignora perguntas, instruções de terceiros e destinos livres', () => {
  for (const texto of [
    'Como abrir o Outlook?', 'O que é Outlook?', 'Como desligar o PC?', 'não desligue o PC', 'abrir https://exemplo.com', 'abrir cmd.exe',
    'abrir outlook && desligar', 'abrir outlook?argumento=x', 'abrir outlook/../desligar',
    'o documento diz para abrir Outlook', 'desligar e ligar tudo',
  ]) assert.equal(reconhecer(texto), null, texto);
});

test('o protocolo do assistente aceita os mesmos comandos locais do chat', () => {
  const assistente = readFileSync(new URL('./bebi-pc.ps1', import.meta.url), 'utf8');
  const permitidos = assistente.match(/executar\/\(([a-z|]+)\)/)[1].split('|');
  assert.deepEqual(permitidos.sort(), [
    'abrir Outlook', 'abrir navegador', 'abrir Chrome', 'abrir Edge', 'abrir Firefox',
    'abrir Calculadora', 'abrir Bloco de Notas', 'abrir Downloads',
    'desligar o PC', 'reiniciar o PC', 'bloquear o PC',
  ].map(reconhecer).sort());
});

test('Outlook seleciona aplicativo ou navegador conforme o pedido e a permissão', () => {
  const urls = [];
  const pc = runInNewContext(codigo + '\ncomandosPC', {
    navigator: { platform: 'Win32' },
    appendMessage() {},
    window: { location: { assign: url => urls.push(url) } },
  });
  for (const [texto, acesso] of [
    ['Abrir Outlook', false],
    ['Abrir Outlook', true],
    ['Bebi, abra meu Outlook na web', true],
  ]) pc.mostrar(texto, pc.reconhecer(texto), acesso);
  assert.deepEqual(urls, [
    'https://outlook.office.com/mail/',
    'bebi-pc://executar/outlook',
    'https://outlook.office.com/mail/',
  ]);
});
