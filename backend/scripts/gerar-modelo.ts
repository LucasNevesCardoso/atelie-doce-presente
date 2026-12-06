// Gera a planilha padrão de preços fora do painel (mesmo arquivo do botão "Baixar planilha padrão").
// Uso: npm run modelo -- [caminho/de/saida.xlsx]   (padrão: ../dados/precos-modelo.xlsx)
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { abrirRepositorios, relogioDoSistema } from '../src/app.ts';
import { criarServicoPrecos } from '../src/aplicacao/precos.ts';
import { carregarArquivoEnv, lerConfiguracao } from '../src/config.ts';
import { carregarCatalogoCsv, catalogoAberto } from '../src/infra/catalogo-csv.ts';

carregarArquivoEnv();
const config = lerConfiguracao();
const destino = resolve(process.argv[2] ?? '../dados/precos-modelo.xlsx');
const repositorios = abrirRepositorios(config.banco);
try {
  const servico = criarServicoPrecos({
    precos: repositorios.precos,
    catalogo: config.catalogoCsv ? carregarCatalogoCsv(config.catalogoCsv) : catalogoAberto,
    relogio: relogioDoSistema,
    fusoLoja: config.fusoLoja,
  });
  writeFileSync(destino, await servico.modeloPlanilha());
  console.log(`Planilha padrão: ${destino}`);
} finally {
  await repositorios.fechar();
}
