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

  function reconhecer(texto) {
    const comando = texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .trim().replace(/[.!]+$/, '').replace(/\s+/g, ' ');
    const pedidoOutlook = comando
      .replace(/^(?:bebi[, ]+)?(?:por favor[, ]+)?/, '')
      .replace(/[, ]+por favor[?]?$/, '')
      .replace(/[?]$/, '');
    if (/^(?:(?:agora )?faca (?:com |cpom )?q(?:ue)? (?:ela|a bebi) )?(?:abra|abre|abrir|inicie) (?:a )?calculadora(?: do windows)?(?: agora)?$/.test(pedidoOutlook) || pedidoOutlook === 'calculadora') return 'calculadora';
    const naWeb = / (?:na web|no navegador|online|web)$/.test(pedidoOutlook);
    const pedidoEmail = pedidoOutlook
      .replace(/ (?:na web|no navegador|online|web)$/, '')
      .replace(/ (?:agora|para mim|pra mim)$/, '')
      .replace(/ no (?:meu )?(?:pc|windows|computador)$/, '')
      .replace(/ (?:para mim|pra mim)$/, '');
    const destinoOutlook = pedidoEmail
      .replace(/^(?:(?:(?:voce )?(?:pode|poderia|consegue)|quero|gostaria de|preciso) abrir|(?:abra|abrir|abre|inicie|iniciar)(?: no pc)?) /, '')
      .replace(/^(?:[oa] )?(?:(?:meu|minha) )?/, '')
      .replace(/^(?:aplicativo|app|programa|e[ -]?mail|caixa de entrada) (?:(?:do|de) )?/, '');
    if (/^(?:microsoft )?(?:outlo{1,3}k|out look|autluque|emailoutlo{2,3}k)(?: e[ -]?mail)?$/.test(destinoOutlook)) {
      return naWeb ? 'outlook-web' : 'outlook';
    }

    const app = pedidoOutlook.match(
      /^(?:(?:(?:voce )?(?:pode|poderia|consegue)|quero|gostaria de|preciso) abrir|abrir|abra|abre)(?: no pc)? (?:(?:o|a) )?(.+?)(?: para mim| pra mim)?(?: no (?:meu )?(?:pc|windows|computador))?$/
    )?.[1];
    if (app) {
      const conhecido = Object.keys(aplicativos).find(id => aplicativos[id].includes(app.replace(/-/g, ' ')));
      if (conhecido) return conhecido;
      if (/^[a-z0-9][a-z0-9 -]{0,59}$/.test(app)) return 'aplicativo/' + encodeURIComponent(app);
    }

    if (/^(?:ligar|ligue) (?:o |meu )?(?:pc|windows|computador)$/.test(comando)) return 'ligar';

    const bloquearPC = /^(?:(?:voce )?(?:pode|poderia|consegue) |quero |preciso )?(?:bloquear|bloqueia|bloqueie|travar|trave|trava) (?:(?:o |a )?(?:meu |minha )?)?(?:pc|computador|windows|tela|sessao)(?: agora)?$/;
    if (bloquearPC.test(pedidoOutlook)) return 'bloquear';

    const energia = comando.match(/^(desligar?|desligue|reiniciar?|reinicie|bloquear?|bloqueie)(?: (?:o |meu )?(?:pc|windows|computador))?$/)?.[1];
    if (energia?.startsWith('deslig')) return 'desligar';
    if (energia?.startsWith('reinici')) return 'reiniciar';
    if (energia?.startsWith('bloque')) return 'bloquear';
    return null;
  }

  function mostrar(texto, acao, acessoPC = false) {
    appendMessage('user', texto);
    if (acao === 'ligar') {
      appendMessage('ai', 'Para ligar um PC que já está desligado, use o botão físico ou configure Wake-on-LAN em outro dispositivo.');
      return;
    }
    const outlook = acao === 'outlook' || acao === 'outlook-web';
    const windows = /^win/i.test(navigator.userAgentData?.platform || navigator.platform);
    const abrirOutlookWeb = outlook && (acao === 'outlook-web' || !windows || !acessoPC);
    if (!windows && !abrirOutlookWeb) {
      appendMessage('ai', 'Para executar esse comando, abra a Bebi no próprio PC com Windows e instale o assistente local.');
      return;
    }
    if (abrirOutlookWeb) {
      appendMessage('ai', 'Abrindo o Outlook no navegador. Se a página não carregar, acesse ' + OUTLOOK_WEB);
      window.location.assign(OUTLOOK_WEB);
      return;
    }
    if (outlook) {
      appendMessage('ai', 'Confirme a abertura na janela Bebi PC. Se ela não aparecer, acesse o Outlook pelo navegador em ' + OUTLOOK_WEB);
      try {
        window.location.assign('bebi-pc://executar/outlook');
      } catch {
        appendMessage('ai', 'O navegador bloqueou a chamada ao Windows. Para acessar o e-mail, diga ou digite “abrir Outlook na web”.');
      }
      return;
    }
    const calculadora = acao === 'calculadora';
    const mensagem = calculadora
      ? 'Solicitei a abertura da Calculadora. Se o navegador pedir, confirme a abertura.'
      : 'Autorize a abertura do Bebi PC e confirme na janela do Windows. Se nenhuma janela aparecer, verifique se o assistente local atualizado está instalado neste PC.';
    appendMessage('ai', mensagem);
    window.location.assign(calculadora ? 'calculator:' : 'bebi-pc://executar/' + acao);
  }

  return { reconhecer, mostrar };
})();
