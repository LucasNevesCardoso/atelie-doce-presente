// O painel não sabe o próprio endereço (ele é secreto e muda por instalação):
// a API fica sempre em "api/" ao lado da página aberta.

/** Base da API a partir do caminho da página: "/x/" ou "/x/index.html" → "/x/api/". */
export function baseDaApi(caminhoDaPagina: string): string {
  return caminhoDaPagina.slice(0, caminhoDaPagina.lastIndexOf('/') + 1) + 'api/';
}
