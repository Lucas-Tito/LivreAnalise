@AGENTS.md

## Conta do GitHub

Este repositório é pessoal, mas a máquina tem duas contas autenticadas no `gh` e
a ativa costuma ser a profissional (`lucastito-v360`), que **não é colaboradora
aqui** — qualquer `gh issue`, `gh pr` ou `gh release` falha com "must be a
collaborator".

**Não usar `gh auth switch`.** A conta ativa do `gh` é global: trocar aqui muda
também a conta dos repositórios de trabalho. Em vez disso, passar o token da
conta pessoal por comando:

```bash
GH_TOKEN=$(gh auth token --user Lucas-Tito) gh issue create ...
```

O `gh auth token --user` lê o token direto do keyring e **não altera a conta
ativa**. O git não precisa de nada: o remoto usa o alias SSH `github-pessoal`,
então push e fetch já saem pela conta pessoal.
