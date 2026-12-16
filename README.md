# Villa Ninita — Alvenaria de vedação

Apontamento da execução da alvenaria da obra Villa Ninita
(Poço da Panela, Recife/PE — Rio Ave) sobre a planta de 1ª fiada:
o apontador toca na parede no desenho e lança quanto foi executado,
por quem e em que prazo.

Site estático: HTML, CSS e JavaScript puros, sem etapa de compilação.
Os dados ficam no Supabase (banco Postgres).

> Separado de propósito do **NINITA_SERVI-OS**, que acompanha os
> serviços da obra: outro repositório, outro endereço, outro visual e
> outras chaves de aparelho. O que os dois dividem é o **projeto
> Supabase** — banco e login — porque o plano gratuito permite só
> dois projetos por conta e as duas vagas já estavam ocupadas.
>
> Na prática isso ajuda: quem aponta usa um único usuário nos dois
> sistemas. As tabelas desta disciplina têm o prefixo `alvenaria_` e
> não encostam nas dos serviços. Para separar o banco mais à frente,
> basta apontar o `config.js` para outro projeto e rodar a migração
> lá — ela é idempotente.

---

## Estrutura de pastas

```
index.html              a página (única)
config.js               URL e chave publicável do Supabase
assets/
  css/estilo.css        casca: carimbo, abas, botões, portão de login
  css/alvenaria.css     planta, mosaico, ficha e listas
  dados/
    alvenaria-catalogo.json   as 1.272 peças do projeto (953 PR entram no sistema)
    alvenaria-plantas.json    as marcações clicáveis das plantas (só as PR aparecem)
    alvenaria-apartamentos.json  em que apartamento fica cada parede
    alvenaria-pallets.json       quantos blocos vêm em cada pallet
  img/plantas/          as cinco pranchas de 1ª fiada, em PNG
  js/ui.js              utilitários de tela
  js/alvenaria/
    main.js             arranque, login, eventos e equipes
    nuvem.js            conexão e gravação
    modelo.js           catálogo em memória e regras de situação
    vistas.js           planta de 1ª fiada e mosaico
    ficha.js            ficha da parede e lançamento
    lote.js             seleção múltipla: material, apontar, planejar
    paineis.js          indicadores, prazos, equipes e material
    exportar.js         planilha Excel do quantitativo de material
    estoque.js          estoque central: recebimento, contagem, consumo a mais, curva ABC
    kanban.js           kanban de reposição: ponto de pedido e pedido em caminhão fechado
migracoes/              scripts SQL do banco, numerados (rodar em ordem)
```

> **Atenção ao publicar:** o `index.html`, o `config.js` e a pasta
> `assets/` inteira têm que ir juntos. Se faltar algo, o site mostra
> um aviso em vez de abrir — não fica em branco.

---

## O que vem do projeto e o que vem da obra

O **catálogo** das paredes (área líquida, blocos por SKU, espessura,
avisos) e a **geometria das plantas** moram em `assets/dados/`,
versionados no git. Eles saem das pranchas da Tecomat publicadas no
ConstruCode e só mudam quando sai revisão nova.

No **banco** fica só o que a obra produz: apontamento, planejamento e
as equipes. Trocar uma prancha por revisão nova significa refazer os
dois arquivos de `assets/dados/` junto com o PNG — não mexe no banco.

### Paredes PR e shafts SH

O projeto numera dois tipos de peça: paredes (`PRxxx`) e shafts
(`SHxxx`). Os shafts ficaram fora do controle de 12/11 a 10/12/2026 e
voltaram a pedido do Roberto: o filtro `ehParede`, em
`carregarCatalogo` (`modelo.js`), aceita PR e SH.

- **Quantitativo:** térreo e tipo têm m², blocos e SKU por shaft
  (881 blocos no térreo, 578 em cada tipo). Cobertura e semienterrado
  só têm o código, sem m², como as PR desses andares.
- **Faixa e marcação (ML):** o projeto não traz metro linear de shaft.
  O comprimento foi medido bloco a bloco nos PDFs das plantas de 1ª
  fiada (`TP-1FIA_R02` e `TE-1FIA_R03`, com a mesma geometria da R00 e
  da R04 que o site mostra) e aprovado pelo Roberto em 16/12/2026.
  Valem os 34 shafts do tipo (43,91 m por andar) e 41 dos 47 do térreo
  (64,13 m). Regra: soma dos trechos pela face externa, descontando a
  largura no canto; vão de porta e pilarete de concreto (PLR) não
  entram. Margem de uns 3 cm por trecho. SH006 e SH019 do tipo, de
  10/12, foram corrigidos (1,65 para 1,74 e 0,89 para 1,46). No SH028 do
  tipo e no SH020 do térreo, o trecho curto encostado na PR ficou fora:
  os blocos dele não estão no quantitativo do shaft. Seguem sem ML, só
  em %: SH032, 036, 037, 041, 042 e 046 do térreo (zero bloco no
  projeto) e os da cobertura e do semienterrado.
- **Apartamento:** o croqui só lista PR. `aptoDosShafts` põe cada shaft
  no apartamento da parede PR mais próxima na prancha de 1ª fiada
  (`w.aptoPorPosicao` guarda qual PR decidiu).

| Pavimento | Paredes PR | Shafts SH |
|---|---|---|
| Semienterrado | 81 | 3 |
| Térreo | 119 | 47 |
| Tipo (cada, ×6) | 104 | 34 |
| Academia | 5 | 0 |
| Cobertura | 124 | 65 |
| **Prédio** | **953** | **319** |

---

## Três serviços, duas unidades

A alvenaria tem três serviços (faixa → marcação → levante), medidos em
dois jeitos, e o painel trata cada um como
serviço separado — o seletor no alto da página troca entre eles, e
mapa, indicadores, prazos e produção seguem o que estiver escolhido:

| Serviço | O que é | Unidade | De onde vem o previsto |
|---|---|---|---|
| **Levante** | subir a parede | m² | tabelas QUANTITATIVO das elevações (soma modular dos blocos) |
| **Marcação** | a 1ª fiada | metro linear | `LEV_COTAÇÃO_M² ALVENARIA DETALHADO_R00.xlsx`, aba MEMORIA |
| **Faixa** | antes da marcação (desde 10/12/2026) | metro linear | o mesmo comprimento da marcação |

Ordem e ligação: `ORDEM_SERVICOS` e `ANTERIOR` em `modelo.js`. Lançar um
serviço com o anterior em 0% não é bloqueado; `avisosSequencia` põe a
parede no filtro *Com aviso* ("Marcação lançada sem faixa", "Levante
lançado sem marcação"). O banco só aceita `servico = 'faixa'` depois da
`migracoes/009_faixa.sql`.

Cada parede guarda um apontamento por serviço: marcar não conclui o
levante, e o histórico mostra os serviços lado a lado, etiquetados.

**O metro linear não cobre tudo.** A planilha de cotação traz só as
paredes `PR` do térreo, do tipo e da cobertura:

| Pavimento | Peças | Com metro linear |
|---|---|---|
| Semienterrado | 81 | 0 |
| Térreo | 119 | 119 |
| Tipo (cada) | 104 | 104 |
| Academia | 5 | 0 |
| Cobertura | 124 | 123 (falta a PR039) |

Onde não há comprimento, a marcação só
pode ser apontada como concluída ou não, sem metros — do mesmo jeito
que o levante nos pavimentos sem elevação publicada.

> **Atenção à área.** A planilha de cotação também traz m², calculado
> por comprimento × altura − vãos. **Não é o m² do painel**, que vem da
> contagem de blocos das elevações. Os totais ficam perto (2,7% no
> térreo, 2,8% no tipo), mas parede a parede há divergências grandes:
> cerca de 18% delas diferem mais de 15%, e algumas chegam a dobrar.
> O painel usa a planilha **apenas para o metro linear**. Se for cotar
> pela planilha e medir pelo painel, os dois números não vão fechar —
> vale decidir qual é a referência antes de fechar contrato.

### Onde as duas fontes brigam

Das 212 paredes que as duas fontes descrevem com número, **40 diferem
mais de 15%**. O quadro abaixo diz o que explicaria cada diferença — não
quem está certo, porque isso só a peça no andar resolve.

| O que explicaria | Peças | Efeito na obra¹ | Em módulo¹ |
|---|---|---|---|
| Equivale a altura | 9 | +85,9 m² | 89,3 m² |
| Vão que a planilha não desconta | 7 | −60,5 m² | 60,5 m² |
| Vão ocupa quase a parede toda | 15 | +1,5 m² | 39,3 m² |
| Equivale a comprimento | 9 | −25,7 m² | 34,1 m² |

¹ térreo uma vez + tipo seis vezes. *Efeito* soma com sinal, *módulo*
ignora o sinal.

**O total engana.** Na obra inteira a diferença líquida é de 1,2 m² —
os erros se cancelam quase perfeitamente. Mas são **223 m² de quantidade
assentados em peças onde as duas fontes discordam**. Para fechar o total
de um contrato, tanto faz. Para medir peça a peça — que é o que o painel
faz — não dá para ignorar.

**As maiores, em ordem:**

| Pavimento | Peça | L | H | vão | planilha | projeto | dif |
|---|---|---|---|---|---|---|---|
| Térreo | PR001, PR002, PR003 | 2,58 | 1,77 | 1,16 | 3,40 | **7,07** | +3,67 (108%) |
| Tipo | PR066 | 3,14 | 2,38 | 0,00 | 7,47 | 4,12 | −3,35 |
| Tipo | PR098 | 2,00 | 2,72 | 0,00 | 5,43 | 2,17 | −3,26 |
| Térreo | PR040 | 4,97 | 2,41 | 6,10 | 5,89 | 3,04 | −2,85 |
| Tipo | PR029, PR030, PR031 | 4,74 | 2,43 | 4,37 | 7,15 | **9,99** | +2,84 |

Sobre a **PR001/002/003 do térreo** — o nicho da prumada, três peças
idênticas: a altura de 1,77 m da planilha está certa, confirmada na
obra. Então quem não fecha é o quantitativo da elevação, que traz 159
blocos = 7,07 m² para uma parede de 2,58 × 1,77. Aquele quantitativo
cobre mais do que esse trecho de 1,77 m. **São as três peças em que o
previsto do painel está mais alto do que a parede real** — 11,0 m² no
térreo. Enquanto a elevação não for revista, medir essas três pelo
painel paga mais que o dobro.

O diagnóstico peça a peça, com as três correções possíveis para cada
uma (altura, vão e comprimento), está em
`doc/divergencias-diagnostico.csv`.

---

## Quem entra e o que pode fazer

Duas coisas separadas:

1. **A conta** — criada no Supabase, em *Authentication > Users*. Sem
   conta ninguém entra. O convite por e-mail deixa a pessoa escolher a
   própria senha.
   Quem esqueceu a senha usa *Esqueci minha senha* na tela de entrada.
   Para o link funcionar, o Supabase precisa ter, em *Authentication >
   URL Configuration*, o **Site URL** e as **Redirect URLs** apontando
   para `https://robertodmoraescardoso-ctrl.github.io/NINITA_ALVENARIA/`.
2. **O papel** — definido na página, em *Equipes > Quem tem acesso*:

| Papel | Pode |
|---|---|
| `admin` | lança e gerencia os papéis |
| `apontador` | lança execução, prazo e equipes |
| `gestor` | só acompanha: vê tudo, não grava nada |

A trava é no banco, não só na tela: as regras de acesso (RLS) checam
o papel antes de aceitar qualquer gravação. Esconder botão protege do
engano; a regra do banco protege de verdade.

**Quem não está na lista entra como `apontador`.** É de propósito:
assim ninguém perde acesso quando a migração 002 roda, e não há risco
de todo mundo ficar trancado do lado de fora. Enquanto a lista estiver
vazia, qualquer pessoa logada pode criar perfis — então a primeira
coisa a fazer depois da migração é **se cadastrar como `admin`**.

Remover um perfil aqui não apaga a conta no Supabase: a pessoa volta a
entrar como apontador. Para tirar o acesso de vez, desative o usuário
no Supabase.

---

## O apontamento é um intervalo, não um dia

Parede não nasce e termina no mesmo dia. O lançamento guarda **quando
começou** e **quando terminou**:

| Campo | O que é |
|---|---|
| *Este lançamento: de* | o dia em que a equipe pegou aquele trecho (conta os dias da equipe) |
| *até* | o dia em que parou ali e foi medido. O início da parede é sempre o do 1º apontamento do serviço, fixo |

Os dois vêm preenchidos com hoje, então quem fez tudo num dia só toca
no botão e pronto. Mexer numa ponta arrasta a outra se elas se
cruzarem, e abaixo dos campos a tela diz quantos dias de trabalho o
lançamento está cobrindo. No banco, `data` continua sendo a data de
referência — a que ordena o histórico e decide qual é o apontamento
mais recente da peça; `data_inicio` é a ponta nova.

---

## A equipe é gente, não um rótulo

O cadastro, na aba **Equipes**, tem dois campos:

| Campo | O que vai nele |
|---|---|
| *Profissional(is)* | os pedreiros — `Matias; Severino` |
| *Servente(s)* | os serventes — `João; Pedro` |

Mais de um nome, **separado por ponto e vírgula**. Enquanto você digita,
a linha abaixo mostra como está sendo lido (*"Vai gravar 2 profissionais
e 1 servente · 3 pessoas"*), porque descobrir o separador depois de
gravar é tarde.

**Os profissionais são a identidade da equipe.** É esse texto que o
apontamento guarda em `equipe`, é ele que aparece na lista de *quem
executou* e é por ele que a produção é somada. Por isso a mesma pessoa
não pode estar nos dois campos, e duas equipes não podem ter a mesma
lista de profissionais — a tela recusa os dois casos.

No banco, `nome` continua sendo a coluna da identidade (agora com a
lista), `serventes` é nova e `empresa` saiu da tela mas não foi apagada.

---

## Desfazer: excluir equipe e excluir lançamento

Nada neste sistema é apagado de verdade. **Não existe `DELETE` em
lugar nenhum** — excluir preenche `excluido_em`, a linha some das
leituras e continua no banco. Medição apagada para valer não se
audita depois, e engano de apontador acontece.

**Equipe** — o `×` à direita de cada equipe, na aba *Equipes*. A
equipe sai da lista de *quem executou*, mas os lançamentos que ela
já assinou continuam dizendo o nome dela no histórico e na produção.

**Lançamento** — o `×` à direita de cada linha do *Histórico*, dentro
da ficha da parede. São **dois toques**: o primeiro vira *Excluir?* em
vermelho, o segundo confirma. Tocar em outro lançamento desarma o
primeiro. Não há `alert()`: no celular, no meio de uma folha
deslizante, o diálogo some atrás do teclado.

Ao excluir, **a parede volta ao lançamento anterior daquele serviço**,
não a zero. Se alguém apontou 50%, depois 100%, e o 100% estava
errado, a peça volta a 50% e ao status *em execução*. Só quando não
sobra nenhum lançamento do serviço é que ela volta a *não iniciada*.
O outro serviço não é tocado: excluir um levante não mexe na marcação.

O gestor não vê nenhum dos dois botões.

---

## Produtividade por equipe

Na aba **Equipes**, a produção é apurada num período que você escolhe
(campos *De* e *Até*, mais atalhos de 7, 30 e 90 dias ou *Tudo*).

O cálculo tem duas sutilezas que valem entender.

**O avanço, não o acumulado.** Cada apontamento guarda o percentual
**acumulado** da parede, não o que foi feito no dia. Somar `area_m2`
direto contaria a mesma parede duas vezes — uma peça apontada em 50% e
depois em 100% viraria uma vez e meia. Então o que entra na conta é o
**avanço** sobre o lançamento anterior da mesma peça, creditado a quem
assinou o lançamento mais novo.

**Correções não contam em dobro.** Se o % baixa, o excesso sai dos
trechos mais novos (100% → 0% → 100% é uma parede, não duas). Se a peça é
relançada no mesmo % com outra equipe, o último trecho passa para ela,
com a data original; relançar sem equipe não tira o crédito de ninguém.
A soma dos trechos é sempre o executado atual do mapa (`trechosDaPeca`,
em `modelo.js`).

**Quem pode assinar cada serviço.** `EQUIPES_FIXAS`, em `modelo.js`, está
vazio: os três serviços aceitam qualquer equipe ativa da aba Equipes,
mais "Outra (digitar)". Para prender um serviço a uma lista fechada,
ponha `{ marcacao: ["Nome", ...] }`.

**Planilha por equipe.** *Exportar por equipe (.xlsx)* sai no período da
tela, com os três serviços: `Resumo por equipe` (SOMASES da outra aba) e
`Peças por equipe` (uma linha por trecho, com filtro e SUBTOTAL).

**Dias de trabalho, não corridos.** Contam só segunda a sexta, fora os
feriados nacionais, de Pernambuco e de Recife (`assets/dados/alvenaria-feriados.json`;
paralisação da obra pode entrar lá). Se a equipe trabalhou só num sábado ou
feriado, aquele dia conta (`ehDiaUtil`, `diasDoIntervalo`, `marcarDias`).

**Dias em obra, não dias com lançamento.** A coluna *Dias em obra* soma
os dias de trabalho cobertos pelos intervalos, sem contar duas vezes o dia
em que dois lançamentos se encontram. Uma parede levantada de segunda a
quarta vale três dias, não um. É isso que faz o `m²/dia` ser RUP de
verdade: antes, lançar o acumulado uma vez por semana dava uma RUP sete
vezes maior que a real.

`m²/dia` é RUP aproximada: quantidade do período ÷ dias em obra. Serve
para comparar equipes e projetar prazo, não como medição de folha.

O **período** filtra pela data de referência. Um trecho que começou
antes do período entra inteiro se terminou dentro dele: o avanço é
creditado na medição, não rateado dia a dia.

---

## Exportar o material em planilha

No alto da aba **Material**, o resumo segue o serviço escolhido na
barra de cima: com **Levante**, área prevista, executada e falta
levantar, em m²; com **Marcação**, os mesmos três números em metro
linear. A tabela de blocos é sempre do levante — bloco é o que sobe a
parede. Pavimento sem elevação publicada (semienterrado, academia,
cobertura) não tem m²: o Levante avisa e a Marcação mostra o metro
linear que existir.

Dois botões geram um arquivo Excel (`.xlsx`):

- **Exportar &lt;pavimento&gt;** — para o pavimento aberto: a área do
  levante (previsto, executado, falta, em m²), a tabela de blocos
  (SKU, previsto, estimado assentado e saldo, totais de blocos e
  telas) e o metro linear da marcação (previsto, executado, falta).
  Os dois serviços vão sempre, qualquer que seja o escolhido na tela.
  Arquivo `Material_Alvenaria_TP01_2026-11-12.xlsx`.

  Na aba do pavimento, a tabela de SKUs começa **sempre na linha 9**
  (cabeçalho na 8): A SKU, B previsto, C estimado assentado,
  D saldo (`=B−C`), E blocos por pallet (azul, editável; família 19 em
  branco até o almoxarifado informar), F **pallets c/ 20% de perda**
  (`=ROUNDUP(D×1,2÷E;0)`), G pallets sem perda. Os blocos que vão em
  pallet vêm primeiro e contíguos; depois XVAR; depois telas.

  Logo depois vem a aba **Programação Entregas**, 100% em fórmulas:
  entradas em azul (capacidade do caminhão = 120, data da 1ª entrega =
  próxima segunda, dias entre a 1ª e a 2ª entrega da semana = 3),
  links para a aba do pavimento em verde, datas das entregas por
  fórmula, e o rateio **pelo maior resto**: em cada caminhão, a parte
  ideal de cada SKU é o que falta dele × carga do caminhão ÷ o que
  falta no total (tabela auxiliar em cinza, abaixo da nota); todos
  arredondam para baixo e só as maiores frações sobem 1 pallet, até
  fechar a carga. Assim todo caminhão sai cheio (120) e nenhum passa
  da capacidade — a primeira versão, que arredondava SKU a SKU,
  deixava o 2º caminhão do 1o Tipo com 123. O último caminhão leva o
  resto, e o espaço livre dele (G4 = capacidade − (total −
  MIN((caminhões−1)×capacidade; total))) é completado com reforço pelo
  peso de uso. São 4 colunas de entrega, ou mais se o total pedir;
  se alguém baixar a capacidade na planilha e faltar coluna, aparece
  um aviso em vermelho para exportar de novo. Validações: *Confere*
  por SKU e *Limite de carga* por caminhão. Com os dados de
  17/11/2026: 1o Tipo 460 pallets = 4 caminhões de 120 + reforço de
  20; Térreo 552 = 5 caminhões de 120 + 48.
- **Exportar prédio inteiro** — uma aba *Resumo* com cada SKU numa
  linha e um pavimento por coluna, mais previsto total, assentado e
  saldo; a área do levante e o metro linear de todos os pavimentos; e
  depois uma aba por pavimento, igual à exportação individual.
  Arquivo `Material_Alvenaria_Predio_2026-11-12.xlsx`.

Os números da tela e da planilha saem da mesma função
(`quantitativoMaterial`, em `modelo.js`): as duas não têm como
discordar. Os valores vão como **número**, não texto — dá para somar,
filtrar e montar tabela dinâmica direto no Excel.

### Consumo do prédio inteiro (tela)

No alto da aba Material, os chips **Pavimento · &lt;nome&gt;** e
**Prédio inteiro** (`est.materialEscopo`) trocam a visão. No prédio
inteiro (`consumo.js`), uma linha por SKU: previsto, assentado por
torre (`torreDe`; "Sem torre" só aparece se alguma parede com material
não tiver apartamento), assentado total, %, **enviado líquido**
(envios − devoluções de `alvenaria_estoque`, lido ao abrir a visão),
**no andar** (enviado − assentado, vermelho se negativo), falta
assentar e pallets. SKU sem número de pallet fica com "—" nas colunas
do almoxarifado. Tocar num pavimento volta para a visão do pavimento.

O assentado continua sendo estimado (previsto × % de levante
apontado); a nota vai no rodapé de cada aba. Semienterrado, Academia
e Cobertura aparecem sem material porque não têm elevação publicada.

O gerador de planilha (SheetJS 0.18.5, via cdnjs) só é baixado no
primeiro clique. Sem internet, o botão avisa e não faz nada.

### Pallets

A tabela de material tem a coluna **Pallets**: quantos pallets ainda
faltam subir de cada SKU.

**Pallets = saldo ÷ blocos por pallet, sempre arredondado para cima,
SKU a SKU.** Um pallet não mistura SKU, então o total é a soma dos
pallets de cada SKU — não o total de blocos dividido por alguma média.
A conta usa o **saldo** (previsto − assentado estimado): à medida que o
levante é apontado, os pallets caem junto. Divisão exata não ganha
pallet a mais (1.100 ÷ 20 = 55).

A quantidade por pallet veio do almoxarifado da obra em 13/11/2026 e
mora em `assets/dados/alvenaria-pallets.json`. A canaleta da lista é o
bloco calha do projeto (CER-CAL):

| Família | ×19×39 | ×19×19 | ×19×09 | ×19×04 | Canaleta ×19×19 |
|---|---|---|---|---|---|
| 9 | 28 | 52 | 104 | 182 | 52 |
| 14 | 20 | 40 | 80 | 160 | 40 |

Sem número de pallet, e mostrados com **—**: a família 19
(19×19×4/9/19/39, uns 80 blocos por pavimento), o bloco cortado XVAR
e as telas. A família 11,5 veio na lista mas o projeto não usa; ficou
guardada no JSON, fora da conta.

| Pavimento | Pallets (sem nada assentado) |
|---|---|
| Térreo | 462 |
| Cada tipo | 384 |

Na planilha, a tabela do pavimento ganha a coluna **Pallets a subir**;
cada pavimento com apartamentos ganha **pallets por apartamento**; e o
Resumo do prédio ganha **pallets a subir por pavimento**. Como cada
apartamento arredonda o seu pallet, a soma dos apartamentos pode dar
um ou dois pallets a mais que o pavimento inteiro — subindo um
apartamento por vez, vale a coluna dele.

---

## Material por apartamento

Todos os pavimentos, menos a academia, são divididos nos seis
apartamentos — **01A, 02A, 01B, 02B, 01C, 02C**. A aba **Material** e
a aba **Mapa** mostram chips com eles; dá para marcar **um ou
vários**, e **Pavimento inteiro** volta ao total. A escolha é uma só
para o sistema todo:

- **Mapa:** os indicadores (% executado, paredes concluídas, fora do
  prazo, sem responsável), os chips de situação e o mosaico passam a
  contar só as paredes escolhidas; na planta, os pinos dos outros
  apartamentos ficam apagados. O número no chip é a quantidade de
  paredes.
- **Material:** o resumo do serviço (m² no levante, metro linear na
  marcação), a tabela de material e a planilha exportada somam só as
  paredes escolhidas. O número no chip
  é o total de blocos — ou de paredes, no semienterrado e na cobertura,
  que não têm quantitativo de bloco publicado.

Marcar no Mapa vale no Material e vice-versa, e a escolha atravessa a
troca de pavimento: o 01A do térreo, do 4º tipo e da cobertura são a
mesma prumada. As abas de pavimento, no alto, continuam mostrando o
andar inteiro. A **academia** (5 paredes) é outra prancha, sem os eixos
do prédio, e fica sem divisão.

### De onde vem a divisão

Do croqui do Roberto (12/11/2026), casado com a prancha de 1ª fiada do
tipo pelos eixos Y3, Y2 e Y1 — a escala bateu nos dois intervalos.
Térreo, semienterrado e cobertura têm os **mesmos eixos, na mesma
escala**; a prancha de cada um só está deslocada (−0,038, −0,016 e
−0,019 da largura da prancha em relação ao tipo). As divisas são as
mesmas, deslocadas junto. No semienterrado, que é garagem, a divisão
funciona como zona: só os núcleos têm parede perto das divisas.

A atribuição de cada parede está em
`assets/dados/alvenaria-apartamentos.json`, um bloco por jogo de
pranchas: mudar uma parede de apartamento é editar uma linha ali. As
plantas pintadas por apartamento, para conferir, estão em `doc/`:
`apartamentos-tipo.png`, `apartamentos-terreo.png`,
`apartamentos-semienterrado.png` e `apartamentos-cobertura.png`.

| Apartamento | Tipo (bl) | Térreo (bl) | Semienterrado (par) | Cobertura (par) |
|---|---|---|---|---|
| 01A | 2.614 | 2.955 | 18 | 25 |
| 02A | 1.720 | 2.094 | 15 | 19 |
| 01B | 2.471 | 2.731 | 10 | 22 |
| 02B | 1.724 | 2.215 | 9 | 18 |
| 01C | 2.051 | 2.142 | 13 | 18 |
| 02C | 2.264 | 2.667 | 16 | 22 |
| **Pavimento** | **12.844** | **14.804** | **81** | **124** |

### O que ficou na divisa

O traço à mão não decide a parede que está em cima dele. As paredes
perto das divisas foram conferidas na prancha, pavimento por
pavimento.

**A parede de divisa fica com um apartamento só: o que vem antes na
sequência 01A, 02A, 01B, 02B, 01C, 02C** — o da esquerda na planta,
que é quem chega primeiro nela se a execução seguir essa ordem.
Decisão do Roberto em 12/11/2026. Com isso os seis apartamentos somam
exatamente o pavimento. No JSON, a lista `divisas` de cada pavimento
guarda os dois vizinhos de cada uma: trocar o lado de uma parede é
mudar o apartamento dela em `paredes`.

- **Tipo.** Entre 02A e 01B a parede é **dupla** (critério acústico):
  PR067/PR068 são a folha do 02A, PR069/PR070 a do 01B. Perto do eixo
  de cada núcleo, PR023 é do 02 (o rótulo está do lado do 01, a parede
  não); PR026, PR057 e PR058 são do 01 — e as equivalentes dos blocos
  B e C. Em cima da divisa (17 paredes, 2.521 blocos): PR001, PR029,
  PR045, PR059, PR060 (bloco A); PR002, PR030, PR046, PR077, PR078
  (B); PR003, PR031, PR050, PR093, PR094 (C); PR085, PR086 (entre B
  e C).
- **Térreo.** O núcleo tem a escada no eixo. Em cima da divisa: PR001,
  PR067, PR018 (A); PR002, PR089, PR019 (B); PR003, PR107, PR020 (C);
  PR097, PR098, PR099 (parede única entre B e C). Parede dupla entre A
  e B: PR075/076/077 do 02A, PR078/079/080 do 01B. Nenhum rótulo do
  lado errado.
- **Semienterrado.** Em cima da divisa: PR001, PR052 e a PR037 (longa,
  atravessa o eixo) no A; PR002, PR063 no B; PR003, PR074 no C. A
  PR039 tem o rótulo à esquerda da linha, mas a parede está à direita,
  encostada no muro: é do 02C.
- **Cobertura.** Em cima da divisa: PR001, PR035, PR051, PR063, PR064
  (A); PR002, PR036, PR085, PR087 (B); PR003, PR037 (C); PR097, PR098,
  PR099 e PR039, que cruza a parede única entre B e C. Do lado certo
  por conferência: PR026 e PR066 são do 02A, PR027 do 02B, PR028 do
  02C (a parede está à direita do eixo; o rótulo, à esquerda). A
  PR062/PR065, no eixo embaixo, é parede dupla: PR062 do 01A, PR065
  do 02A.

A tela avisa as duas pontas: ao escolher o 01A do tipo, "inclui 5
paredes de divisa que ficaram com esta seleção"; ao escolher o 02A,
"não inclui 5 paredes de divisa que ficaram com o vizinho". Escolhendo
os dois juntos, não há aviso. A planilha lista para onde foi cada uma.

Na planilha, cada aba de pavimento com quantitativo de bloco (térreo e
tipos) ganha a tabela **saldo por apartamento** (o que ainda falta
subir), com uma coluna por apartamento e, na última, o pavimento ou o
conjunto escolhido — as colunas somam o total.

---

## Estoque de blocos

A aba **Estoque** controla o almoxarifado central da obra e o material
que já subiu para os andares. O passo a passo de campo está no
[manual.html](manual.html) (também no link **Manual** do cabeçalho); aqui fica a regra de cálculo.

**Movimentos** (tabela `alvenaria_estoque`, migrações 006 e 007), em
pallets inteiros + blocos avulsos (o recebimento é só em pallets):

| Tipo | O que é | Almoxarifado | Andar |
|---|---|---|---|
| Recebimento | chegou na obra | + | |
| Envio | almoxarifado → pavimento/apartamento | − | + |
| Devolução | sobra do andar volta | + | − |
| Quebra | perda/avaria no almoxarifado | − | |
| Contagem | contagem física do almoxarifado | acerta o saldo | |

- **Saldo do almoxarifado** = recebido − enviado + devolvido − quebra.
  A contagem física substitui o saldo pelo contado; a diferença aparece
  como **divergência** (negativa = sumiu material sem lançamento).
- **Consumo acima do projeto**, por andar e por apartamento: enviado
  líquido (envios − devoluções) ÷ blocos de projeto já levantados
  (blocos de cada parede × % do último apontamento) − 1. Enquanto o
  destino não chega a 100%, o número é **parcial** — parte do enviado
  ainda está empilhada no andar. O indicador do alto soma só andares e
  apartamentos **concluídos**; vermelho acima de 5%.
- **No andar (estimado)** = enviado líquido − levantado. Negativo quer
  dizer que se levantou mais do que foi enviado: falta lançar envio.
- **Falta enviar** (na tela de envio) = previsto do destino − enviado
  líquido para ele, em pallets arredondados para cima. O botão
  *Sugerir* preenche com isso.
- **Cobertura** = saldo do almoxarifado ÷ consumo médio semanal de
  projeto nas últimas 4 semanas. Vermelho abaixo de 2 semanas: hora de
  pedir.
- **Curva ABC** sobre o saldo do almoxarifado, em pallets: A até 80%,
  B até 95%, C o resto.

Só admin e apontador lançam; o gestor vê. Exclusão lógica com dois
toques, como nos apontamentos. Ficam fora, por não terem número de
pallet: família 19, bloco cortado XVAR e telas.

Código: `assets/js/alvenaria/estoque.js`.

### Kanban de reposição

No alto da aba Estoque, um quadro com uma linha de cartões por bloco
que vai em pallet, em quatro colunas: **Pedir**, **Pedido feito**,
**Em trânsito** e **OK**. Regras combinadas com o Roberto em
23/11/2026 (constantes `KB` em `assets/js/alvenaria/kanban.js`):

- **Consumo semanal** = ritmo de levante das últimas 4 semanas (o
  mesmo da cobertura).
- **Ponto de pedido** = consumo semanal × 2 semanas (1 de prazo do
  fornecedor + 1 de segurança). **Posição** = saldo do almoxarifado +
  pedido em aberto. Posição abaixo do ponto → cartão em **Pedir**.
- **Montar pedido** sugere repor até 3 semanas de consumo (prazo +
  segurança + 1 semana de ciclo, para não pedir toda semana) e fecha
  **caminhão de 120 pallets**, completando pelos blocos de maior
  consumo (maior resto). Editável antes de registrar; avisa se o total
  não fechar caminhão.
- **Em aberto** = pedido − recebimentos do mesmo SKU lançados a partir
  da data do pedido, na ordem dos pedidos. O cartão sai de Pedido
  feito/Em trânsito sozinho quando o recebimento é lançado; chegada
  parcial deixa só o resto em aberto. Previsão vencida → "atrasado".
- Admin e apontador movem (Em trânsito, Cancelar); gestor vê.
  Cancelar é exclusão lógica.

Banco: tabela `alvenaria_pedidos` (migração `008_pedidos.sql`, rodada
em 23/11/2026).


---

## Relatório (executado × total)

Aba *Relatório* (`assets/js/alvenaria/relatorio.js`): obra inteira, os três serviços.

- Faixa, marcação e levante = executado ÷ previsto (m e m²) somando as paredes; pavimento sem quantitativo no serviço usa a média do % das paredes, marcado com *, e fica fora do total em m/m² da obra.
- Sem coluna Total: cada serviço separado (pedido de 10/12/2026, quando a Faixa entrou).
- Esquema vertical do prédio por serviço, colunas agrupadas por pavimento (SVG) e tabela.
- Início e término por pavimento (`datasPorPavimento`): início = começo do 1º
  trecho do serviço no andar; término = último trecho, só quando o andar chega a
  100%; dias de trabalho até o término ou até hoje. Usa os trechos, então lançamento
  desfeito numa correção não vira início.
- Produção no período e por pavimento × profissional (`producaoPorPavimento`),
  com o mesmo De/Até da aba Equipes (`est.periodoDe/periodoAte`). O avanço e o
  esquema seguem acumulados. Os lançamentos são relidos a cada abertura da aba.
- Por torre (`datasPorTorre`, `torreDe`): torre = letra do apartamento da
  parede (divisa fica na torre do apartamento a que pertence; academia não tem
  torre). Mesmas datas e % de `datasPor`, por torre e por torre × pavimento;
  torre sem lançamento aparece como não iniciada. Na planilha, aba `Datas por torre`.
- *Exportar planilha (.xlsx)*: a mesma planilha por equipe, agora com as abas
  `Por pavimento` (SOMASES por profissional e pavimento) e `Datas por pavimento`.
- *Imprimir / salvar PDF* usa `window.print()` com `@media print` em A4 retrato, claro, só o relatório.

---

## Seleção em lote

Na **Planta** ou no **Mosaico**, o botão *Selecionar várias* entra no modo de seleção:
cada toque marca ou desmarca uma parede e uma barra no rodapé mostra
quantas peças e quantos m² estão escolhidos. Dali saem três ações:

- **Material** — quanto bloco e tela a seleção precisa, por SKU, com
  uma coluna de *falta assentar* que desconta o que já foi apontado.
  É o número para subir material ao andar.
- **Apontar** — o mesmo percentual em todas. Cada parede recebe o
  **seu próprio** lançamento, com a **sua** área: nada vira um
  registro só, senão a medição por peça e a produtividade por equipe
  deixam de fechar.
- **Planejar** — responsável e prazo para todas. Campo em branco não
  apaga o que já existe.

Na planta, no modo de seleção os pinos não escolhidos esmaecem e o
escolhido ganha anel amarelo, ✓ e o código (sem crescer, para não
cobrir o vizinho); com pinos colados vale o de centro mais perto do toque; peça com o código
impresso mais de uma vez na prancha (PR080, PR103 do tipo, shafts) acende
só o pino tocado, mas a parede inteira conta uma vez. O botão mostra quantas: *Sair da
seleção (N)*. (Antes o escolhido tinha só um anel claro, quase igual
à borda branca de todo pino, e parecia que um toque marcava várias.)
**Marcar visíveis** (aparece no modo de seleção)
marca de uma vez tudo o que passa no filtro, na busca e nos
apartamentos escolhidos. A seleção atravessa a troca entre planta e
mosaico e zera ao trocar de pavimento — apontar em peça que não está
na tela é pedido de engano.

---

## Rodar no computador (VS Code + Live Server)

Os arquivos de `assets/js` são *módulos*, e o navegador só carrega
módulos quando a página vem de um endereço `http://`. **Abrir o
`index.html` com dois cliques não funciona** — use o Live Server e
clique em **Go Live**.

Atenção: rodando local, o sistema usa **o mesmo banco da produção**
(o do `config.js`). Tudo o que for gravado aparece para a equipe.

---

## Aplicar migrações do banco

1. Supabase > **SQL Editor > New query**.
2. Copie o conteúdo inteiro do arquivo `.sql` e cole.
3. **Run**. Deve aparecer *Success. No rows returned*.
4. Rode na ordem dos números e uma vez só cada arquivo.
5. Só depois publique a versão do site que usa a migração.

Depois da `001`, cadastre em **Authentication > Users** quem vai
apontar. Sem usuário ninguém entra, e sem entrar ninguém grava.

---

## Publicar

O GitHub Pages publica a branch `main`. Antes do commit, grave a
versão nova:

```bash
sh scripts/versao.sh
git add -A && git commit -m "..."
git push origin main
```

**Por que a versão.** O GitHub Pages deixa cada arquivo 10 minutos no
cache do navegador. Sem versão, o navegador juntava o `index.html` novo
com módulos antigos e o que era novo só aparecia com Ctrl+Shift+R. O
carregador no fim do `index.html` lê `assets/versao.json` sempre sem
cache e, com um import map, manda cada módulo da lista para
`arquivo.js?v=<carimbo>`. Os CSS marcados com `data-versao` e os JSON de
`assets/dados/` (`comVersao`, em `modelo.js`) levam o mesmo carimbo.
Carimbo novo = endereço novo = o navegador baixa de novo.

`scripts/versao.sh` grava o carimbo (data e hora) e a lista de módulos
(`git ls-files` de `assets/js` e `config.js`). Módulo novo entra na
lista sozinho ao rodar o script. Esquecer o script não quebra nada:
volta só o atraso de até 10 minutos. O próprio `index.html` continua
com os 10 minutos do GitHub Pages; para ver uma tela nova na hora,
basta recarregar a página uma vez.

---

## Paleta

A identidade segue a construtora **Rio Ave**, em tema escuro porque
quem aponta usa o celular no andar, muitas vezes contra a luz:

| Token | Cor |
|---|---|
| darkest blue | `#101b30` |
| dark blue | `#1a253c` |
| medium blue | `#005e71` |
| light blue | `#5daaab` |
| light gray | `#e8eaed` |

A prancha de 1ª fiada é preta sobre branco; o site a mostra invertida
por padrão, para não virar uma lâmina de luz no meio do painel. O
botão **Invertida**, na barra da planta, volta ao desenho original.

## Aba Perdas (`perdas.js`)

Por SKU com número de pallet:

- **Recebido**: soma das `entrada`.
- **Saldo**: se há `contagem`, é a contagem e, depois dela, as entradas
  menos as quebras posteriores. Envio e devolução não mudam esse saldo,
  porque a contagem deve somar almoxarifado e andares. Sem contagem,
  vale o saldo do almoxarifado: tudo o que subiu conta como gasto.
- **Gasto** = recebido − saldo.
- **Projeto assentado** = Σ blocos da parede × % de levante.
- **Perda** = gasto ÷ projeto − 1. Fica em vermelho acima de 5%.
  Perda negativa indica paginação fora do projeto: houve troca de
  bloco.

Replanejamento pelo consumo real:

- **Fator**: é gasto ÷ projeto do SKU quando o SKU já tem pelo menos
  300 blocos de projeto assentados. Senão, usa o fator geral da obra
  (Σ gasto ÷ Σ projeto dos SKUs com recebimento).
- **Pedir** = ⌈falta × fator − saldo⌉, convertido em pallets com
  ⌈÷ blocos por pallet⌉.
- Ao lado vem o pedido pelo projeto (fator 1), para comparar.
