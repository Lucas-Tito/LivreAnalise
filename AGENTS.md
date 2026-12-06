# LivreAnalise

Instruções para quem contribui com este repositório, pessoa ou agente de código
(Claude Code, Codex, Cursor...). O `CLAUDE.md` importa este arquivo.

## Commits

Cada commit é do autor humano que o fez. **Não adicionar `Co-Authored-By` de IA**
em commit nenhum, nem assinatura de ferramenta em descrição de PR.

Conventional Commits em português, só o título, sem corpo:
`fix(renderer): manter destaque da seleção ao abrir popover`.

## Revisão de PR

Revisão de PR de outra pessoa vai **só em comentários na linha do código**.
Nada de comentário geral: sem abertura, agradecimento, resumo ou "vou segurar
este PR". Cada comentário diz o problema concreto e o que fazer, de forma
simples e sucinta. O texto da revisão passa pelo Lucas antes de ser enviado.

## Decisões de produto (não propor de novo)

Cada item já foi testado ou decidido pelo Lucas. Não reintroduzir, não sugerir
e não aceitar em PR sem ele reabrir o assunto. Cada item diz o motivo, para que
uma variação da mesma ideia também seja reconhecida.

Nova decisão de rejeição entra aqui **com o motivo**.

### Faixa listrada nos trechos com vários códigos

**Rejeitada.** Num trecho marcado por mais de um código, o fundo listrado com a
cor de cada código foi testado mais de uma vez e piora conforme os códigos se
sobrepõem: com três ou quatro, as listras viram ruído e nenhuma cor se lê.

**No lugar:** o trecho mostra a cor de um código só. Para ver qual código é
qual, passa-se o mouse na etiqueta à direita do texto, que destaca os trechos
daquele código.

### Campo "memo" em código, categoria ou grupo

**Rejeitado.** O memo duplica a **Descrição**, que já existe. Ter os dois obriga
quem pesquisa a escolher onde escrever a mesma coisa. Além disso:
- a Descrição é o que o ATLAS.ti lê no `.qdpx` (o comentário do código);
- o memo ia para o `.qdpx` como uma nota solta "Memo: X", que o ATLAS não liga
  ao código como descrição;
- o memo de grupo nem era exportado.

**No lugar:** código, categoria e grupo têm a mesma Descrição, editada do mesmo
jeito nos três e levada para a exportação para IA.

### Menu do botão direito diferente do `···`

**Rejeitado.** Quem clica com o botão direito espera as mesmas ações do `···`.
Duas listas escritas à mão divergem a cada mudança: uma ação nova entra num menu
e some do outro.

**No lugar:** o botão direito de um código, categoria ou grupo é espelho do
`···` do mesmo item, gerado da mesma lista.

## Versão

Ver a seção **Versionamento** do README. O resumo: a versão mora só no
`package.json`, quem precisa dela no código importa de `@shared/version`, e todo
PR para a `master` incrementa — senão o merge sobrescreve os instaladores da
release anterior.

## Testes

Rodar sempre `npm test`, **nunca `npx vitest` direto**. O `better-sqlite3` é
compilado e o ABI do Electron é diferente do ABI do Node: o `pretest` recompila
para o Node e o `posttest` devolve para o Electron. Sem isso, os testes que
tocam o banco falham com erro de ABI.
