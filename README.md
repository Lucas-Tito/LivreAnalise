# LivreAnalise

Aplicativo de desktop para **codificação qualitativa de documentos** — a análise que
normalmente se faz no ATLAS.ti ou no NVivo, em software livre, rodando inteiramente na
sua máquina.

Nenhum dado sai do computador: o projeto é um arquivo `.liva` (SQLite) no seu disco, e
não existe conta, servidor ou nuvem em nenhuma parte do fluxo. Isso importa quando o
material analisado é entrevista com participante identificável.

[![CI](https://github.com/Lucas-Tito/LivreAnalise/actions/workflows/ci.yml/badge.svg)](https://github.com/Lucas-Tito/LivreAnalise/actions/workflows/ci.yml)

<!-- imagem: codificacao de um documento -- a arvore de grupos, categorias e
     codigos a esquerda e as etiquetas alinhadas na margem direita.
     Arraste o print aqui ao editar o README pelo GitHub. -->

## Download

Os instaladores de cada versão ficam na
[página de releases](https://github.com/Lucas-Tito/LivreAnalise/releases):

| Sistema | Arquivo |
| --- | --- |
| Linux | `LivreAnalise-<versão>.AppImage` ou `.deb` |
| Windows | `LivreAnalise-<versão>-setup.exe` |
| macOS | `LivreAnalise-<versão>-<arch>.dmg` |

<!-- imagem: tela inicial -- pontos de entrada e projetos recentes -->

Os binários **não são assinados**. No Windows o SmartScreen avisa que o aplicativo não é
reconhecido na primeira execução; no macOS é preciso abrir pelo menu de contexto
(botão direito → Abrir) na primeira vez.

### Instalar e atualizar no Ubuntu

Um comando só, que baixa a versão mais recente e instala por cima da anterior:

```bash
cd /tmp && curl -fL -o LivreAnalise.deb "$(curl -fsSL https://api.github.com/repos/Lucas-Tito/LivreAnalise/releases/latest | grep -o 'https://[^"]*\.deb')" && sudo apt install -y ./LivreAnalise.deb
```

Ele pergunta a URL do `.deb` para a API do GitHub em vez de trazer o nome do arquivo
fixo, então continua funcionando quando a versão mudar. Seus projetos `.liva` não são
tocados pela instalação.

Feche o aplicativo antes de rodar: instalar por cima de um binário em execução funciona,
mas a janela aberta segue na versão antiga até você reiniciar.

## Funcionalidades

### Documentos

Importa `.pdf`, `.docx` e `.txt` para dentro do projeto. O conteúdo é copiado para o
`.liva`, então mover ou apagar o arquivo original depois não quebra o projeto. O texto
de `.docx` e `.txt` pode ser editado dentro do app, e as codificações existentes
acompanham a edição em vez de se deslocarem.

#### PDF

O PDF não é convertido em texto: ele aparece como é, página por página, como num leitor
de PDF, e você seleciona e codifica o texto por cima da página. Tem rolagem contínua,
zoom (ajustar à largura, `Ctrl +`, `Ctrl −`, `Ctrl` + roda), ida direto para uma página
e busca (`Ctrl+F`).

- **O arquivo inteiro vai para dentro do `.liva`.** Cada versão automática do projeto é
  uma cópia do `.liva`, então um PDF grande pesa também nas versões.
- **A citação é uma posição no texto do PDF**, o mesmo que o REFI-QDA define. Por isso
  contagem, busca, notas de trecho e exportação para IA funcionam igual aos outros
  documentos. O texto do PDF não pode ser editado.
- **Citação por área.** O botão **Área** troca a seleção de texto por um retângulo:
  arraste sobre uma figura, uma tabela ou uma página digitalizada e aplique o código ou
  crie uma nota, como num trecho. A área selecionada pode ser movida e redimensionada
  pelas alças. `Esc` ou o mesmo botão voltam à seleção de texto. Na lista de citações, nas
  notas e na exportação para IA a área aparece como "área, página N": o texto que o
  retângulo cobre não é usado, porque numa figura ou página digitalizada ele costuma ser
  lixo.
- **PDF digitalizado (só imagem)** é importado e pode ser lido; como não há texto para
  selecionar, a codificação é por área.
- **PDF com senha** não é importado. Remova a senha antes, por exemplo imprimindo para
  PDF.
- **No `.qdpx`** o PDF vai inteiro, com as citações e as notas (veja abaixo).

Os PDFs são lidos com o [pdf.js](https://github.com/mozilla/pdf.js), da Mozilla, o mesmo
leitor do Firefox.

#### Pastas e características

Código, categoria e grupo classificam trechos. Pastas e características classificam o
documento inteiro.

- **Pastas** organizam a lista de documentos, com subpastas. Crie pela seta ao lado de
  **Importar documentos** ou pelo botão direito na lista; o documento muda de pasta pelo
  menu dele, em **Mover para pasta…**. Excluir uma pasta não apaga documento: os dela
  voltam para fora das pastas.
- **Características** são perguntas feitas a todos os documentos, como Gênero, Idade,
  Cidade ou Data da entrevista. Cada uma é texto, número, data ou lista de opções, e
  cada documento tem no máximo um valor de cada. Crie em **Características dos
  documentos** (a mesma seta) e preencha no menu do documento, em **Características…**.
  Passar o mouse no nome do documento mostra os valores dele.

Quem não usa pastas nem características vê a lista de documentos como sempre foi.

### Codificação

Selecione um trecho do texto e aplique um código. As áreas codificadas aparecem
destacadas na cor do código, com etiquetas na margem direita alinhadas ao início de cada
trecho. Codificações do mesmo código que se sobrepõem são mescladas automaticamente, e a
extensão de uma citação pode ser ajustada arrastando as extremidades.

### Código, categoria e grupo

A hierarquia tem exatamente três níveis:

- **código** — o átomo. É o único nível que recebe citação.
- **categoria** — reúne códigos e também pode ser criada vazia. Uma categoria não
  pode ser aplicada a um trecho.
- **grupo** — reúne categorias e códigos, de forma transversal.

Categoria e grupo podem nascer vazios ou a partir de quem eles reúnem ("criar
categoria com este código", "criar grupo com esta categoria").

No código-fonte os nomes são os antigos: categoria é `group` (`groupIds`,
`createGroupFromCodes`) e grupo é `Collection` (tabela `code_groups`).

### Citações e métricas

Cada código mostra quantas vezes foi usado, e dá para listar todos os trechos de um
código. A tela inicial exibe as métricas de cada projeto recente (documentos, códigos,
citações).

### Importação e exportação REFI-QDA (`.qdpx`)

Interopera com o ATLAS.ti pelo formato aberto REFI-QDA. Abrir um `.qdpx` (pelo "Abrir projeto") cria um
projeto novo — a importação não mistura dados em um projeto existente.

O mapeamento é direto nos dois sentidos:

| LivreAnalise | `.qdpx` |
| --- | --- |
| código | `Code` folha |
| categoria | `Code` aninhado |
| grupo | `Set` + `MemberCode` |
| citação | `PlainTextSelection` + `Coding` |
| documento PDF | `PDFSource` com o arquivo e a `Representation` em texto |
| citação num PDF | `PlainTextSelection` na `Representation` + um `PDFSelection` por página |
| citação por área num PDF | `PDFSelection` só, sem seleção de texto |
| característica de documento | `Variable` + `VariableValue` na fonte |
| pasta de documentos | `Set` + `MemberSource`, marcado na Descrição |

O REFI-QDA não tem lista de opções nem pasta. A característica de lista sai como
variável de texto, com as opções na última linha da Descrição ("Opções da lista: A | B"),
e a pasta sai como grupo de documentos. Na importação também entram as variáveis de um
`Case` (o valor vale para cada documento do caso) e o grupo de documentos que o ATLAS.ti
usa como variável, chamado "variável: valor" ou "variável::valor", que vira uma
característica de lista.

A hierarquia de códigos para em dois níveis, igual ao ATLAS.ti, que também só oferece
código dentro de código.

No PDF, o LivreAnalise segue o que o ATLAS.ti grava: cada citação sai como posição no
texto do PDF e também como retângulo na página, com o mesmo identificador. A citação
que atravessa páginas vira um retângulo por página, porque o formato não aceita
retângulo em mais de uma.

Ao importar, as citações de texto são localizadas pelo conteúdo. Cada programa extrai o
texto do PDF com quebras de linha e espaços diferentes, então as posições do outro
programa não servem direto. Citação por área (um `PDFSelection` sem seleção de texto,
como uma figura) entra como área, no mesmo lugar da página, com os códigos e as notas.

### Transcrição

Gera a transcrição de um áudio ou vídeo **localmente**, sem enviar nada para nenhuma API.
Usa o [whisper.cpp](https://github.com/ggml-org/whisper.cpp) com os modelos Whisper da
OpenAI em formato ggml. O texto aparece na tela conforme é reconhecido, e a barra de
progresso mostra a fração de áudio já processada — não uma roda girando.

O resultado é salvo como `<arquivo>_transcricao.txt`, no formato
`[HH:MM:SS.mmm -> HH:MM:SS.mmm] texto`, para você importar como documento no projeto.

Em **Avançado** dá para escolher o modelo, o idioma e o caminho do executável.

<!-- imagem: tela de transcricao com as opcoes avancadas abertas -->

#### Pontos de atenção

- **O modelo é baixado no primeiro uso.** O padrão é o `medium` quantizado, com
  **514 MB**. O app pergunta antes de baixar, mostrando o tamanho exato informado pelo
  servidor, com barra de progresso própria e retomada se a conexão cair. O download só é
  aceito se o tamanho final conferir — download truncado é recusado em vez de virar um
  modelo corrompido que falha muito depois.
- **O modelo quantizado não é um downgrade.** O `faster-whisper` com `compute_type="int8"`
  também roda quantizado; o `medium-q5_0` é o equivalente em ggml, com um terço do
  download do modelo completo (514 MB contra 1462 MB).
- **macOS precisa do executável instalado à parte.** O whisper.cpp não publica binário de
  CLI para macOS, então o app baixa automaticamente só no Linux e no Windows. No Mac,
  instale (por exemplo `brew install whisper-cpp`) e informe o caminho em Avançado.
- **O ffmpeg vem embutido**, então não é preciso instalar nada para transcrever vídeo.
  Ele é usado para extrair a trilha de áudio e para descobrir a duração, que é o
  denominador da barra de progresso. O binário embutido é uma build **GPLv3** do ffmpeg —
  veja a seção de licença.
- **Uma transcrição por vez**, e o processamento é em CPU: uma hora de áudio leva
  bastante tempo. Cancelar descarta tudo — não fica arquivo parcial.
- **Não identifica quem falou.** Separar locutores (diarização) não é função do Whisper e
  exigiria outro modelo; está fora do escopo por enquanto.

## Desenvolvimento

```bash
npm install
npm run dev          # abre o app em modo desenvolvimento
npm test             # roda a suíte de testes
npm run typecheck    # verifica os tipos do main, do preload e do renderer
npm run dist:linux   # gera os instaladores localmente
```

Electron + React + TypeScript, com SQLite via better-sqlite3 e Drizzle, e Tailwind na
interface.

### O detalhe do módulo nativo

O `better-sqlite3` é compilado, e o ABI do Electron é diferente do ABI do Node. Por isso
`npm test` recompila o módulo para o Node antes de rodar (`pretest`) e devolve para o
Electron depois (`posttest`).

Consequência prática: **não rode `npx vitest` direto** — os testes de banco falham com
erro de ABI. Use `npm test`. Para o modo watch, rode `npm run rebuild:node` antes e
`npm run rebuild` depois, na mão.

### Branches e CI

- **`develop`** é onde o trabalho acontece. Cada push roda os testes e o typecheck.
- **`master`** é protegida: só recebe pull request com os testes passando.
- Todo merge na `master` gera os instaladores de Linux, Windows e macOS e publica na
  release correspondente à versão do `package.json`.

Testes e empacotamento ficam em jobs separados de propósito: o `pretest` recompila o
módulo nativo para o ABI do Node e quebraria o binário empacotado.

### Versionamento

A versão mora **só no `package.json`**. É ela que nomeia a tag da release, os
arquivos dos instaladores e o que aparece em Créditos. Quem precisa da versão
dentro do código importa de `@shared/version` — nunca escreve o número à mão,
porque uma cópia literal sai de sincronia sem ninguém perceber (foi o que
aconteceu com o `APP_ORIGIN` do QDPX, que carimbou `0.1.0` em todo projeto
exportado muito depois de a versão ter mudado).

**Todo PR para a `master` incrementa a versão.** Não é etiqueta, é consequência:
a tag da release vem daí, então um PR que não incrementa faz o merge
*sobrescrever* os instaladores da release anterior em vez de publicar uma nova.
A CI recusa o PR que esquecer.

Como escolher o incremento:

| Mudança | Incrementa | Exemplo |
| --- | --- | --- |
| Correção de bug, ajuste pequeno, campo novo (`fix:`) | o último número | `0.2.0` → `0.2.1` |
| Funcionalidade nova ou mudança maior (`feat:`) | o do meio, zerando o último | `0.2.1` → `0.3.0` |
| Quebra de compatibilidade ou virada de produto | o primeiro, zerando os outros | `0.3.0` → `1.0.0` |

O primeiro número muda pouco. Ele serve para avisar que **algo com que a pessoa
contava deixou de valer**: um projeto antigo que não abre mais, uma exportação
que muda de formato, uma funcionalidade removida, ou uma reescrita que faz o app
ser outro produto. Também é o número que marca o `1.0.0`, quando o projeto
deixar de ser experimental.

A régua é o susto: se a pessoa atualizar e precisar reaprender ou refazer
alguma coisa, é o primeiro número.

Quando o PR junta várias mudanças, vale a maior: um `feat:` no meio de três
`fix:` faz o incremento ser do número do meio.

### Convenção de commits

Conventional Commits em português, só o título, sem corpo. Exemplo:
`fix(renderer): manter destaque da seleção ao abrir popover`.

Em um clone novo, ative os hooks do repositório uma vez:

```bash
git config core.hooksPath .githooks
```

## Licença

O projeto se declara MIT no `package.json`, mas o arquivo `LICENSE` ainda não existe no
repositório — veja a
[issue #27](https://github.com/Lucas-Tito/LivreAnalise/issues/27). Enquanto isso não for
resolvido, considere os direitos como reservados.

Os instaladores incluem um binário do **ffmpeg** compilado com `--enable-gpl
--enable-version3`, ou seja **GPLv3**. Isso não altera a licença do código deste
repositório, que roda em processo separado, mas cria obrigações de distribuição para o
binário em si (disponibilizar o fonte correspondente e o texto da licença). A alternativa
é trocar por uma build LGPL, que é suficiente para o que o app faz — nenhum componente GPL
(x264, x265) é usado aqui. Isso também está registrado na issue #27.
