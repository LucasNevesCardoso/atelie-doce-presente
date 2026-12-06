import { criarAplicacao } from './app.ts';
import { carregarArquivoEnv, lerConfiguracao } from './config.ts';

const HORA_MS = 60 * 60 * 1000;

async function iniciar(): Promise<void> {
  carregarArquivoEnv();
  const config = lerConfiguracao();
  const app = await criarAplicacao(config);

  const limpeza = setInterval(() => app.autenticacao.limparSessoesVencidas().catch(console.error), HORA_MS);
  limpeza.unref();

  app.servidor.listen(config.porta, config.host, () => {
    const endereco = `http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.porta}`;
    // o endereço do painel é secreto: não vai para o terminal nem para log
    console.log('Painel:        endereço em PAINEL_ROTA (backend/.env)');
    console.log(`Preços (API):  ${endereco}/api/precos`);
    if (config.pastaSite) console.log(`Site:          ${endereco}/`);
    console.log(`Banco:         ${config.banco.tipo}`);
    console.log(`Captcha:       ${config.captcha ? 'Turnstile' : 'DESLIGADO (só para uso local)'}`);
  });

  const encerrar = () => {
    clearInterval(limpeza);
    app.fechar().finally(() => process.exit(0));
  };
  process.on('SIGINT', encerrar);
  process.on('SIGTERM', encerrar);
}

iniciar().catch((erro) => {
  console.error(erro instanceof Error ? erro.message : erro);
  process.exit(1);
});
