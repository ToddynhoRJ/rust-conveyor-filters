# Fork do Toddy

Cópia do [rust-conveyor-filters do Daniel](https://github.com/tostesdaniel/rust-conveyor-filters)
para uso próprio (logística de base no Twitch Rivals), rodando no ToddyLab.
A branch `toddy` tem as mudanças; a `main` acompanha o original.

## O que muda em relação ao original

- **Stream Deck.** Em _My Filters_, o botão **Stream Deck** baixa um perfil
  (`.streamDeckProfile`). Dois cliques no arquivo e o Stream Deck importa.
  - Cada filtro vira uma tecla com o ícone do item. A tecla usa a ação **Texto**
    nativa no modo colar: com a tela do conveyor aberta no jogo, apertar a tecla
    coloca o filtro no clipboard e dá o Ctrl+V.
  - Cada categoria vira uma pasta (moldura laranja), com subcategorias dentro.
    Filtros sem categoria ficam na primeira página.
  - Página cheia (15 teclas): o resto vai para a tecla **•••** no fim.
  - Mudou os filtros? Baixa o perfil de novo e importa. O perfil antigo pode
    ser apagado no Stream Deck.
  - Código: `src/lib/stream-deck/` e `src/app/api/stream-deck/profile/route.ts`.
- **Login pelo Cloudflare Access, sem Clerk.** Os imports `@clerk/*` apontam
  (via `paths` no `tsconfig.json`) para `src/lib/auth-shim/`, que responde com
  os mesmos nomes. O usuário vem do JWT do Access (`Cf-Access-Jwt-Assertion`),
  conferido com as chaves públicas do time do Access.
  - `AUTH_SINGLE_USER=toddy`: todo mundo que o Access deixar entrar é a conta
    `toddy`. Uma biblioteca só, para o time inteiro.
  - Sem `CF_ACCESS_AUD` (dev, ou antes do Access existir), quem abre o site é
    `AUTH_DEV_EMAIL`. Com `CF_ACCESS_AUD`, essa linha é ignorada.
- **Sem anúncios, doações e tarefas do site original.** Usuários do shim são
  `isAdFree`, e `DEPLOY_ENV=preview` desliga os crons.
- **Ícones locais.** `NEXT_PUBLIC_SELF_HOSTED=true` no build serve os ícones de
  `public/items` em vez do CDN do original.
- **Banco sem contas de demonstração.** `bun run db:seed-base` põe só
  categorias, itens e tags (o `db:seed` original precisa do Clerk).

## Kits prontos

Um kit é um conjunto de filtros em pastas, escrito em código e gravado numa
conta por script. O kit `rivals` (`src/lib/kits/rivals.ts`) tem os 58 filtros
da logística da base do clã: começo, triagem da doca, fornalhas, armas,
roupas por peça, ferramentas, abastecer (bancadas, TC, química, reciclar) e
kits de locker.

- `src/lib/kits/rivals.test.ts` confere os itens, os ícones, o limite de 30
  entradas e que nenhum item cai em dois filtros da mesma estação (os filtros
  de uma estação puxam do mesmo baú e disputariam o item).
- Gravar numa conta: `bun run kit:apply rivals toddy`. Pode rodar de novo:
  filtro que o kit já gravou fica como está (eles têm `[kit:rivals/...]` no
  fim da descrição). Com `--update`, reescreve esses filtros com o que está no
  código. `--dry-run` só mostra o que faria. Filtros que não são do kit nunca
  são tocados.
- O script usa o `DATABASE_URL` do ambiente; pra produção, aponte pro banco
  `rcf` no ToddyLab (mesmo túnel da porta 5436).

## Rodar local

```sh
bun install
ssh -f -N -L 5436:127.0.0.1:5436 ToddyLab   # banco rcf_dev no ToddyLab
# .env: DATABASE_URL=postgres://rcf:<senha>@127.0.0.1:5436/rcf_dev
#       AUTH_DEV_EMAIL=toddy@dev.local
bun run db:migrate && bun run db:seed-base
bun dev
```

## No ToddyLab

- Endereço: **https://filtros.toddy.work**, atrás do Cloudflare Access (app
  "Rust Conveyor Filters", regra "So o Toddy", copiada do `work.toddy.work`).
  Para liberar o time, adicione os e-mails nessa regra no Zero Trust.
  Na rede de casa também abre em `http://192.168.31.5:9310`, mas sem o login
  do Access quem entra por ali é anônimo (só vê as páginas públicas).
- Túnel próprio `rcf-filtros` (container `rcf-tunnel`, perfil `tunel` do
  compose), com o token em `X:\toddy\segredos\rcf\tunnel.token`. O
  `cloudflared` compartilhado não é usado.
- Stack: `X:\toddy\stacks\rcf` (`compose.yaml`: `rcf-app`, `rcf-db` e `rcf-tunnel`).
  Subir tudo: `docker compose --profile tunel up -d`.
- Segredos: `X:\toddy\segredos\rcf\app.env`.
- Fonte do build: `X:\toddy\projetos\rust-conveyor-filters`.
- Versão nova, na pasta da fonte (o build lê o banco para pré-renderizar a
  home, por isso `--network=host` e o segredo com a URL do banco em
  `127.0.0.1:5436`):

  ```sh
  docker build --network=host \
    --secret id=DATABASE_URL,src=/mnt/dados/toddy/segredos/rcf/build-database-url \
    --build-arg NEXT_PUBLIC_SELF_HOSTED=true -t rcf:latest .
  ```

  Depois, na pasta da stack: `docker compose up -d app`.

## Puxar novidades do Daniel

```sh
git fetch upstream
git checkout main && git merge upstream/main
git checkout toddy && git merge main
```

Item novo do Rust chega assim: o site sincroniza os itens sozinho ao subir.
