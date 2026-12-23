// Somente texto digitado no chat passa por este reconhecedor local.
const comandosPC = (() => {
  const OUTLOOK_WEB = 'https://outlook.office.com/mail/';
  const aplicativos = {
    navegador: ['navegador', 'navegador padrao', 'browser', 'internet'],
    chrome: ['chrome', 'google chrome'],
    edge: ['edge', 'microsoft edge'],
    firefox: ['firefox', 'mozilla firefox'],
    calculadora: ['calculadora'],
    bloco: ['bloco de notas', 'notepad'],
    downloads: ['downloads', 'pasta downloads', 'pasta de downloads'],
  };
  const titulos = {
    outlook: 'Abrir o Outlook', navegador: 'Abrir o navegador padrão', chrome: 'Abrir o Chrome',
    edge: 'Abrir o Edge', firefox: 'Abrir o Firefox', calculadora: 'Abrir a Calculadora',
    bloco: 'Abrir o Bloco de Notas', downloads: 'Abrir Downloads', desligar: 'Desligar o PC',
    reiniciar: 'Reiniciar o PC', bloquear: 'Bloquear o PC',
  };

  function reconhecer(texto) {
    const comando = texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .trim().replace(/[.!]+$/, '').replace(/\s+/g, ' ');
    const pedidoOutlook = comando
      .replace(/^(?:bebi[, ]+)?(?:por favor[, ]+)?/, '')
      .replace(/[, ]+por favor[?]?$/, '')
      .replace(/[?]$/, '');
    if (/^(?:(?:agora )?faca (?:com |cpom )?q(?:ue)? (?:ela|a bebi) )?(?:abra|abre|abrir|inicie) (?:a )?calculadora(?: do windows)?(?: agora)?$/.test(pedidoOutlook) || pedidoOutlook === 'calculadora') return 'calculadora';
    const naWeb = / (?:na web|no navegador|online)$/.test(pedidoOutlook);
    const destinoOutlook = pedidoOutlook.replace(/ (?:na web|no navegador|online)$/, '').match(
      /^(?:(?:pode|poderia|voce pode|voce poderia|consegue|voce consegue) abrir|(?:abra|abrir|abre)(?: no pc)?|(?:quero|gostaria de|preciso) abrir) (.+?)(?: para mim| pra mim)?(?: no (?:meu )?(?:pc|windows|computador))?$/
    )?.[1];
    if (destinoOutlook && /^(?:(?:o|meu) )?(?:(?:aplicativo|app|programa|e[ -]?mail|caixa de entrada)(?: (?:do|de))? )?(?:microsoft )?(?:outlo{2,3}k|out look|autluque|emailoutlo{2,3}k)(?: e[ -]?mail)?$/.test(destinoOutlook)) {
      return naWeb ? 'outlook-web' : 'outlook';
    }

    const app = pedidoOutlook.match(
      /^(?:(?:(?:voce )?(?:pode|poderia|consegue)|quero|gostaria de|preciso) abrir|abrir|abra|abre)(?: no pc)? (?:(?:o|a) )?(.+?)(?: para mim| pra mim)?(?: no (?:meu )?(?:pc|windows|computador))?$/
    )?.[1];
    if (app) return Object.keys(aplicativos).find((id) => aplicativos[id].includes(app.replace(/-/g, ' '))) || null;

    if (/^(?:ligar|ligue) (?:o |meu )?(?:pc|windows|computador)$/.test(comando)) return 'ligar';

    const bloquearPC = /^(?:(?:voce )?(?:pode|poderia|consegue) |quero |preciso )?(?:bloquear|bloqueia|bloqueie|travar|trave|trava) (?:(?:o |a )?(?:meu |minha )?)?(?:pc|computador|windows|tela|sessao)(?: agora)?$/;
    if (bloquearPC.test(pedidoOutlook)) return 'bloquear';

    const energia = comando.match(/^(desligar?|desligue|reiniciar?|reinicie|bloquear?|bloqueie)(?: (?:o |meu )?(?:pc|windows|computador))?$/)?.[1];
    if (energia?.startsWith('deslig')) return 'desligar';
    if (energia?.startsWith('reinici')) return 'reiniciar';
    if (energia?.startsWith('bloque')) return 'bloquear';
    return null;
  }

  function mostrar(texto, acao) {
    appendMessage('user', texto);
    if (acao === 'ligar') {
      appendMessage('ai', 'Para ligar um PC que já está desligado, use o botão físico ou configure Wake-on-LAN em outro dispositivo.');
      return;
    }
    const outlook = acao === 'outlook' || acao === 'outlook-web';
    const windows = /^win/i.test(navigator.userAgentData?.platform || navigator.platform);
    const abrirOutlookWeb = outlook && (acao === 'outlook-web' || !windows);
    if (!windows && !abrirOutlookWeb) {
      appendMessage('ai', 'Para executar esse comando, abra a Bebi no próprio PC com Windows e instale o assistente local.');
      return;
    }
    const mensagem = abrirOutlookWeb ? 'Abrindo o Outlook na web. Se a aba não abrir, use o botão abaixo.'
      : acao === 'desligar' || acao === 'reiniciar'
      ? 'Salve seus arquivos antes de continuar. O Windows pedirá confirmação.'
      : acao === 'bloquear'
      ? 'Autorize o navegador a abrir Bebi PC e confirme o bloqueio no Windows. Se a janela não aparecer, clique em Bloquear o PC. Se o navegador pedir um aplicativo, instale o assistente para Windows pelo botão abaixo.'
      : 'Confirme a ação na janela do assistente local.';
    const calculadora = acao === 'calculadora';
    const bolha = appendMessage('ai', calculadora ? 'Clique em Abrir a Calculadora e autorize o navegador a abrir o aplicativo. Se o Windows não oferecer essa opção, tente pelo assistente local.' : mensagem);
    const acoes = document.createElement('div');
    acoes.className = 'dispositivos-acoes';
    const abrir = document.createElement('a');
    abrir.className = 'btn-baixar destaque';
    abrir.textContent = titulos[outlook ? 'outlook' : acao];
    abrir.href = 'bebi-pc://executar/' + (outlook ? 'outlook' : acao);
    const instalar = document.createElement('a');
    instalar.className = 'btn-baixar';
    instalar.textContent = 'Instalar assistente para Windows';
    instalar.href = 'bebi-pc.ps1';
    instalar.download = 'bebi-pc.ps1';
    if (calculadora) {
      const nativo = document.createElement('a');
      nativo.href = 'calculator:';
      nativo.className = 'btn-baixar destaque';
      nativo.textContent = 'Abrir a Calculadora';
      acoes.append(nativo);
      abrir.textContent = 'Usar assistente local';
    }
    acoes.append(abrir);
    if (outlook) {
      const web = document.createElement('a');
      web.className = 'btn-baixar';
      web.textContent = 'Abrir Outlook na web';
      web.href = OUTLOOK_WEB;
      web.target = '_blank';
      web.rel = 'noopener noreferrer';
      acoes.append(web);
    }
    acoes.append(instalar);
    bolha.appendChild(acoes);
    const msgs = document.getElementById('messages');
    msgs.scrollTop = msgs.scrollHeight;

    // O envio acontece durante o clique ou Enter do usuário, antes de qualquer
    // chamada ao Worker. O cartão também permite repetir a abertura.
    if (abrirOutlookWeb && navigator.onLine) window.open(OUTLOOK_WEB, '_blank', 'noopener,noreferrer');
    else if (windows && !['calculadora', 'desligar', 'reiniciar'].includes(acao)) window.location.assign(abrir.href);
  }

  return { reconhecer, mostrar };
})();
