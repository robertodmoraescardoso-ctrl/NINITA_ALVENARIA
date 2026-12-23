import { $, esc } from "../ui.js";
import { lerApontamentos } from "./nuvem.js";
import { htmlConsumoPredio } from "./consumo.js";
import { ORDEM_SERVICOS, SERVICOS, apartamentosDe, aptosAtivos, composicao, dataCurta, datasDe, est, executado, hojeISO, linearDe, m2Executado, meuNome, nf, ni, nomeServico, percentual, pessoasDaEquipe, palletsDe, paredesDosAptos, paredesEmFoco, previsto, producaoPorEquipe, quantitativoMaterial, resumoDatas, ROTULO, servicoAtual, somaPallets, status, temAviso, temPallets, temArea, temPrevisto, unidade, visiveis } from "./modelo.js";

/* ------------------------------------------------------------
   PAINÉIS — indicadores, filtros, prazos, equipes e material
   ------------------------------------------------------------ */

const COR = { ok:"var(--alv-ok)", andamento:"var(--alv-andamento)", atraso:"var(--alv-atraso)",
              zero:"var(--alv-zero)", semquant:"var(--alv-semquant)" };

/* ---------- barra de pavimentos ---------- */
export function desenharPavimentos(){
  const un = unidade();
  $("#alvPavs").innerHTML = est.pavimentos.map(function(p){
    const lista = est.porPavimento[p.c] || [];
    const prev = lista.reduce(function(s,w){ return s + (temPrevisto(w) ? previsto(w) : 0); }, 0);
    const feito = lista.reduce(function(s,w){ return s + executado(w); }, 0);
    const pc = prev > 0 ? Math.round(feito/prev*100) : null;
    return '<button type="button" class="alv-pav" data-pav="' + p.c + '" aria-pressed="' + (p.c === est.pav) + '">' +
      "<b>" + esc(p.n) + "</b><i>" + lista.length + " par · " +
      (pc === null ? "s/ " + un : pc + "%") + "</i></button>";
  }).join("");
}

/* ---------- apartamentos no mapa ---------- */
/* Mesma escolha da aba Material. Só aparece no pavimento dividido
   em apartamentos; o número é a quantidade de paredes. */
export function desenharAptosMapa(){
  const alvo = $("#alvAptos");
  if(!alvo) return;
  const lista = apartamentosDe(est.pav);
  alvo.classList.toggle("oculto", !lista.length);
  if(!lista.length){ alvo.innerHTML = ""; return; }
  const sel = aptosAtivos(est.pav);
  const chip = function(valor, rotulo, ligado, n){
    return '<button type="button" class="chip-filtro" data-apto="' + esc(valor) + '" aria-pressed="' + ligado + '">' +
      esc(rotulo) + ' <span class="chip-filtro__n">' + n + "</span></button>";
  };
  alvo.innerHTML = '<span class="alv-chips__r">Apartamento</span>' +
    chip("", "Pavimento inteiro", !sel.length, (est.porPavimento[est.pav] || []).length) +
    lista.map(function(a){
      return chip(a, a, sel.indexOf(a) !== -1, paredesDosAptos(est.pav, [a]).length);
    }).join("");
}

/* ---------- indicadores ---------- */
export function desenharIndicadores(){
  const lista = paredesEmFoco();
  const sel = aptosAtivos(est.pav);
  const un = unidade();
  const prev = lista.reduce(function(s,w){ return s + (temPrevisto(w) ? previsto(w) : 0); }, 0);
  const feito = lista.reduce(function(s,w){ return s + executado(w); }, 0);
  const pc = prev > 0 ? feito/prev*100 : 0;
  const prontas = lista.filter(function(w){ return status(w) === "ok"; }).length;
  const atrasadas = lista.filter(function(w){ return status(w) === "atraso"; }).length;
  const semApont = lista.filter(function(w){ return percentual(w) === 0; }).length;
  const semResp = lista.filter(function(w){ const p = est.plano[w.id]; return !p || !p.responsavel; }).length;

  $("#alvIndicadores").innerHTML =
    ind(prev > 0 ? nf(pc,1) + "%" : "—", SERVICOS[est.servico].rotuloExec,
        nf(feito) + " de " + nf(prev) + " " + un + (sel.length ? " · " + sel.join(" + ") : "")) +
    ind(prontas + " / " + lista.length, "Paredes concluídas", semApont + " sem apontamento") +
    ind(atrasadas, "Fora do prazo", atrasadas ? "ver aba Prazos" : "nenhuma atrasada", atrasadas ? "ind--atrasado" : "") +
    ind(semResp, "Sem responsável", "de " + lista.length + " paredes");
}
function ind(numero, rotulo, detalhe, classe){
  return '<div class="ind ' + (classe || "") + '"><span class="ind__n">' + esc(String(numero)) + "</span>" +
    '<span class="ind__r">' + esc(rotulo) + "</span>" +
    (detalhe ? '<span class="ind__d">' + esc(detalhe) + "</span>" : "") + "</div>";
}

/* ------------------------------------------------------------
   DATAS DO LOCAL

   Quando a faixa, a marcação e o levante começaram naquele local,
   e quando a última parede fechou. O recorte é o mesmo do resto do
   mapa: pavimento em foco e apartamentos escolhidos nos chips —
   nenhum apartamento marcado significa pavimento inteiro.

   · 1º apontamento  a data do primeiro lançamento do serviço no local
   · Última parede   a data em que a última parede do local chegou a
                     100% naquele serviço. Enquanto faltar uma, fica
                     "em andamento": término só existe com o local
                     inteiro concluído (definido em 23/12/2026).
   · Último apont.   o lançamento mais recente, inclusive correção
   · Dias úteis      do início ao término (ou até hoje), fora domingos
                     e feriados, pela mesma regra da RUP

   As datas saem do histórico inteiro (alvenaria_apontamentos), não
   da situação atual: a situação só guarda o último lançamento de
   cada parede e não sabe quando o serviço começou.
   ------------------------------------------------------------ */

/* o cálculo varre o histórico três vezes, uma por serviço; sem
   cache ele rodaria a cada clique de filtro */
let datasCache = { chave: "", valor: null };

function recorteAtual(){
  const sel = aptosAtivos(est.pav);
  return { sel: sel, lista: paredesEmFoco(),
           chave: est.pav + "|" + sel.join(",") + "|" + (apontamentosLidos ? apontamentosLidos.length : -1) };
}

function datasDoRecorte(r){
  if(datasCache.chave === r.chave && datasCache.valor) return datasCache.valor;
  const v = datasDe(apontamentosLidos || [], r.lista);
  datasCache = { chave: r.chave, valor: v };
  return v;
}

export function desenharDatasLocal(){
  const alvo = $("#alvDatas");
  if(!alvo) return;
  if(est.aba !== "mapa"){ alvo.innerHTML = ""; return; }

  const r = recorteAtual();
  const nomePav = (est.pavPorCodigo[est.pav] || {}).n || est.pav;
  const onde = nomePav + " · " + (r.sel.length ? r.sel.join(" + ") : "pavimento inteiro") +
               " · " + r.lista.length + (r.lista.length === 1 ? " parede" : " paredes");
  const cab = '<div class="alv-datas__cab"><h3>Datas do local</h3><span>' + esc(onde) + "</span></div>";

  if(!est.conectado){
    alvo.innerHTML = cab + '<div class="alv-msg">Sem conexão com o banco: as datas vêm do histórico de apontamentos.</div>';
    return;
  }
  if(apontamentosLidos === null){
    alvo.innerHTML = cab + '<div class="alv-msg">Carregando o histórico de apontamentos…</div>';
    return;
  }
  if(erroLanc){
    alvo.innerHTML = cab + '<div class="alv-msg">Não foi possível ler o histórico: ' + esc(erroLanc) + "</div>";
    return;
  }

  const datas = datasDoRecorte(r);
  const resumo = resumoDatas(datas);

  const cartoes = ORDEM_SERVICOS.map(function(sv){
    const d = datas[sv], nome = SERVICOS[sv].nome;
    if(!d || !d.inicio){
      return '<div class="alv-dcard alv-dcard--zero">' +
        '<div class="alv-dcard__cab"><b>' + esc(nome) + "</b><span>0,0%</span></div>" +
        '<div class="alv-dcard__vazio">Nenhum apontamento neste local</div></div>';
    }
    const classe = d.concluido ? "alv-dcard--ok" : "alv-dcard--andamento";
    const pct = nf(d.pct, 1) + "%" + (d.porParedes ? "*" : "");
    const ultima = d.termino
      ? '<b>' + esc(dataCurta(d.termino)) + "</b>"
      : '<i class="alv-dcard__and">em andamento</i>';
    return '<div class="alv-dcard ' + classe + '">' +
      '<div class="alv-dcard__cab"><b>' + esc(nome) + "</b><span>" + esc(pct) + "</span></div>" +
      '<div class="alv-dcard__l"><span>1º apontamento</span><b>' + esc(dataCurta(d.inicio)) + "</b></div>" +
      '<div class="alv-dcard__l"><span>Última parede</span>' + ultima + "</div>" +
      '<div class="alv-dcard__l"><span>Último apont.</span><b>' + esc(dataCurta(d.ultimoLanc || d.ultimo)) + "</b></div>" +
      '<div class="alv-dcard__l"><span>Dias úteis</span><b>' + d.dias +
        (d.termino ? "" : " <small>até hoje</small>") + "</b></div>" +
    "</div>";
  }).join("");

  let rodape;
  if(!resumo.inicio){
    rodape = "Alvenaria não iniciada neste local.";
  } else if(resumo.concluido){
    rodape = "<b>Local concluído em " + esc(dataCurta(resumo.termino)) + "</b> · " +
             esc(dataCurta(resumo.inicio)) + " a " + esc(dataCurta(resumo.termino)) +
             " · " + resumo.dias + " dias úteis da faixa ao levante.";
  } else {
    rodape = "Em execução desde <b>" + esc(dataCurta(resumo.inicio)) + "</b> · " +
             resumo.dias + " dias úteis até hoje. O término do local sai quando os três serviços fecharem 100%.";
  }
  const nota = ORDEM_SERVICOS.some(function(sv){ return datas[sv] && datas[sv].porParedes; })
    ? ' <small>* pavimento sem quantitativo no serviço: % é a média das paredes.</small>' : "";

  alvo.innerHTML = cab + '<div class="alv-datas__g">' + cartoes + "</div>" +
                   '<div class="alv-msg">' + rodape + nota + "</div>";
}

/* ---------- filtros ---------- */
export function desenharFiltros(){
  const lista = paredesEmFoco();
  const conta = {};
  lista.forEach(function(w){ const s = status(w); conta[s] = (conta[s] || 0) + 1; });
  const comAviso = lista.filter(temAviso).length;
  const minhas = lista.filter(function(w){
    const p = est.plano[w.id];
    return !!(p && p.responsavel && meuNome() && p.responsavel.toLowerCase() === meuNome().toLowerCase());
  }).length;

  const defs = [
    ["todas", "Todas", null, lista.length],
    ["zero", "Não iniciadas", "zero", conta.zero || 0],
    ["andamento", "Em execução", "andamento", conta.andamento || 0],
    ["ok", "Concluídas", "ok", conta.ok || 0],
    ["atraso", "Fora do prazo", "atraso", conta.atraso || 0],
    ["semquant", "Sem " + unidade(), "semquant", conta.semquant || 0],
    ["avisos", "Com aviso", null, comAviso]
  ];
  if(meuNome()) defs.push(["minhas", "Minhas", null, minhas]);

  $("#alvFiltros").innerHTML = defs.map(function(d){
    const cor = d[2] ? '<i class="alv-cor" style="background:' + COR[d[2]] + '"></i>' : "";
    return '<button type="button" class="chip-filtro" data-filtro="' + d[0] + '" aria-pressed="' + (est.filtro === d[0]) + '">' +
      cor + esc(d[1]) + ' <span class="chip-filtro__n">' + d[3] + "</span></button>";
  }).join("");
}

/* ---------- prazos ---------- */
export function desenharPrazos(){
  const hoje = hojeISO();
  const d7 = new Date(); d7.setDate(d7.getDate() + 7);
  const limite = d7.getFullYear() + "-" + String(d7.getMonth()+1).padStart(2,"0") + "-" + String(d7.getDate()).padStart(2,"0");

  const comPlano = est.paredes.filter(function(w){
    const p = est.plano[w.id];
    return p && (p.fim || p.inicio || p.responsavel);
  });
  const atrasadas = [], semana = [], programadas = [], semPrazo = [], concluidas = [];
  comPlano.forEach(function(w){
    const p = est.plano[w.id];
    if(percentual(w) >= 100){ concluidas.push(w); return; }
    if(!p.fim){ semPrazo.push(w); return; }
    if(p.fim < hoje) atrasadas.push(w);
    else if(p.fim <= limite) semana.push(w);
    else programadas.push(w);
  });

  function ordenar(arr){
    return arr.sort(function(a,b){
      const fa = (est.plano[a.id].fim || "9999") + a.id;
      const fb = (est.plano[b.id].fim || "9999") + b.id;
      return fa.localeCompare(fb);
    });
  }
  function linha(w){
    const p = est.plano[w.id], s = status(w);
    return '<div class="alv-linha">' +
      '<span class="alv-linha__cod">' + esc(w.codigo) + "</span>" +
      '<span class="alv-linha__pav">' + esc(est.pavPorCodigo[w.pav].n) + "</span>" +
      '<span class="alv-linha__meio">' + esc(p.responsavel || "sem responsável") +
        (p.inicio ? " · início " + dataCurta(p.inicio) : "") + "</span>" +
      '<span class="alv-linha__fim">' + (p.fim ? dataCurta(p.fim) : "—") + "</span>" +
      '<span class="alv-selo ' + s + '">' + percentual(w) + "%</span>" +
      '<button type="button" class="btn btn--p" data-peca="' + w.id + '">abrir</button>' +
    "</div>";
  }
  function grupo(titulo, arr){
    if(!arr.length) return "";
    return '<h2 class="alv-titulo">' + titulo + ' <span style="color:var(--texto-3)">' + arr.length + "</span></h2>" +
      '<div class="alv-linhas">' + ordenar(arr).map(linha).join("") + "</div>";
  }

  const html = grupo("Fora do prazo", atrasadas) + grupo("Vencem em 7 dias", semana) +
               grupo("Programadas", programadas) + grupo("Sem prazo definido", semPrazo) +
               grupo("Concluídas", concluidas);
  $("#alvPrazos").innerHTML = html ||
    '<div class="vazio">Nenhuma parede tem responsável ou prazo lançado ainda. ' +
    'Abra uma parede no Mapa e preencha o planejamento.</div>';
}

/* ---------- equipes ---------- */
/* O cadastro vem primeiro e sempre aparece: é o que o Roberto
   precisa para alimentar a lista de "quem executou". A produção
   depende de ler os lançamentos, que pode falhar; o cadastro não. */
function blocoCadastro(){
  /* O formulário aparece sempre, mesmo sem permissão de gravar: se
     estiver escondido, quem tentar cadastrar não encontra nada e não
     descobre por quê. Se a gravação falhar, a mensagem explica. */
  const formulario =
    '<div class="alv-nova-equipe">' +
      '<label class="alv-campo"><span>Profissional(is)</span>' +
        '<input id="alvEqNome" maxlength="200" placeholder="ex.: Matias; Severino" autocomplete="off"></label>' +
      '<label class="alv-campo"><span>Servente(s)</span>' +
        '<input id="alvEqServ" maxlength="200" placeholder="ex.: João; Pedro" autocomplete="off"></label>' +
      '<button type="button" class="btn btn--marca" id="alvEqAdd">Adicionar</button>' +
    "</div>" +
    '<div class="alv-msg" id="alvEqPreview">Mais de um nome? Separe por <b>ponto e vírgula</b>. ' +
      "Os profissionais são o nome da equipe na hora de apontar.</div>" +
    '<div class="alv-msg" id="alvEqMsg"></div>';

  const lista = est.equipes.length
    ? '<div class="alv-linhas" style="margin-top:10px">' + est.equipes.map(function(e){
        const p = pessoasDaEquipe(e);
        return '<div class="alv-linha">' +
          '<span class="alv-linha__meio" style="color:var(--texto)">' +
            '<b>' + esc(p.profissionais.join("; ") || e.nome) + "</b>" +
            '<span style="display:block;color:var(--texto-3);font-size:11.5px">' +
              (p.serventes.length ? "servente" + (p.serventes.length > 1 ? "s" : "") + ": " +
                esc(p.serventes.join("; ")) + " · " : "") +
              esc(composicao(e)) +
              (e.empresa ? " · " + esc(e.empresa) : "") +
            "</span>" +
          "</span>" +
          '<button type="button" class="alv-apagar" data-eqdel="' + esc(e.id) +
            '" aria-label="Remover ' + esc(e.nome) + '">&times;</button>' +
        "</div>";
      }).join("") + "</div>"
    : '<div class="vazio" style="margin-top:10px">Nenhuma equipe cadastrada ainda. ' +
      'O que você adicionar aqui aparece na lista de "quem executou" ao apontar uma parede.</div>';

  return '<h2 class="alv-titulo">Equipes cadastradas</h2>' + formulario + lista;
}

/* os lançamentos ficam guardados aqui para trocar o período sem
   bater no banco a cada clique. O quadro de datas do mapa lê daqui
   também, por isso a carga virou função própria. */
let apontamentosLidos = null, lendoLanc = false, erroLanc = "";

/* carrega uma vez e avisa quem pediu quando terminar; chamada a
   cada repintura do mapa, por isso a trava de cache */
export function garantirLancamentos(aoTerminar){
  if(apontamentosLidos !== null || lendoLanc || !est.conectado) return;
  lendoLanc = true;
  lerApontamentos()
    .then(function(r){ apontamentosLidos = r; erroLanc = ""; })
    .catch(function(e){ apontamentosLidos = []; erroLanc = (e && e.message) || String(e); })
    .then(function(){ lendoLanc = false; if(aoTerminar) aoTerminar(); });
}

/* depois de gravar ou excluir apontamento o histórico mudou: a
   próxima repintura relê, senão as datas ficam velhas na tela */
export function invalidarLancamentos(){
  apontamentosLidos = null; erroLanc = "";
}

function iso(d){
  return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0");
}
export function definirPeriodo(dias){
  if(!dias){ est.periodoDe = ""; est.periodoAte = ""; return; }
  const ate = new Date(), de = new Date();
  de.setDate(de.getDate() - (dias - 1));
  est.periodoAte = iso(ate);
  est.periodoDe = iso(de);
}

export async function desenharEquipes(){
  const alvo = $("#alvEquipesTela");
  alvo.innerHTML = blocoCadastro() +
    '<div id="alvEquipesProd"><div class="alv-msg">Carregando lançamentos…</div></div>' +
    '<div id="alvPerfis"></div>';
  desenharPerfis();
  try{ if(apontamentosLidos === null) apontamentosLidos = await lerApontamentos(); }
  catch(e){
    apontamentosLidos = null;
    $("#alvEquipesProd").innerHTML = '<div class="vazio" style="margin-top:20px">' +
      'Não foi possível ler os lançamentos. Se a migração ainda não foi rodada no Supabase, ' +
      'a produção por equipe fica vazia.</div>';
    return;
  }
  if(!est.periodoDe && !est.periodoAte) definirPeriodo(30);
  desenharProducao();
}

/* ------------------------------------------------------------
   QUEM TEM ACESSO

   Só o admin vê — com uma exceção: enquanto não existir nenhum
   perfil, qualquer um vê, senão ninguém conseguiria criar o
   primeiro admin. É a mesma exceção de arranque que a regra do
   banco faz na migração 002.
   ------------------------------------------------------------ */
export function desenharPerfis(){
  const destino = $("#alvPerfis");
  if(!destino) return;
  const arranque = est.perfis.length === 0;
  if(est.papel !== "admin" && !arranque){ destino.innerHTML = ""; return; }

  const formulario =
    '<div class="alv-nova-equipe">' +
      '<label class="alv-campo"><span>E-mail do usuário</span>' +
        '<input id="alvPerfEmail" type="email" inputmode="email" autocapitalize="off" ' +
        'autocomplete="off" placeholder="pessoa@empresa.com"></label>' +
      '<label class="alv-campo"><span>Nome</span>' +
        '<input id="alvPerfNome" maxlength="60" placeholder="como chamar" autocomplete="off"></label>' +
      '<label class="alv-campo"><span>Papel</span><select id="alvPerfPapel">' +
        '<option value="apontador">Apontador</option>' +
        '<option value="gestor">Gestor (só acompanha)</option>' +
        '<option value="admin">Administrador</option>' +
      "</select></label>" +
      '<button type="button" class="btn btn--marca" id="alvPerfAdd">Adicionar</button>' +
    "</div>" +
    '<div class="alv-msg" id="alvPerfMsg"></div>';

  const lista = est.perfis.length
    ? '<div class="alv-linhas" style="margin-top:10px">' + est.perfis.map(function(p){
        const eu = String(p.email || "").trim().toLowerCase() === est.meuEmail;
        return '<div class="alv-linha">' +
          '<span class="alv-linha__meio" style="color:var(--texto)">' +
            "<b>" + esc(p.nome || p.email) + "</b>" + (eu ? " (você)" : "") +
            '<span style="display:block;color:var(--texto-3);font-size:11.5px">' + esc(p.email) + "</span>" +
          "</span>" +
          '<span class="alv-selo ' + (p.papel === "gestor" ? "semquant" : p.papel === "admin" ? "ok" : "andamento") +
            '">' + esc(p.papel) + "</span>" +
          (eu ? "" : '<button type="button" class="alv-apagar" data-perfdel="' + esc(p.id) +
            '" aria-label="Remover ' + esc(p.email) + '">&times;</button>') +
        "</div>";
      }).join("") + "</div>"
    : "";

  destino.innerHTML =
    '<h2 class="alv-titulo">Quem tem acesso ao sistema</h2>' +
    (arranque
      ? '<div class="alv-lote-aviso">Nenhum perfil cadastrado ainda. Enquanto estiver assim, ' +
        "qualquer pessoa logada entra como apontador e pode criar perfis. " +
        "<b>Comece cadastrando você mesmo como Administrador</b> — a partir daí só admin mexe aqui.</div>"
      : "") +
    formulario + lista +
    '<div class="alv-msg">Cadastrar aqui define o <b>papel</b> de quem entra. Não cria a conta: ' +
      "o usuário em si é criado no Supabase, em Authentication &gt; Users. Quem não estiver nesta " +
      "lista entra como apontador." +
    "</div>";
}

/* o que a tela leu por último, para a planilha sair igual a ela */
export function lancamentosLidos(){ return apontamentosLidos || []; }

export function desenharProducao(){
  const destino = $("#alvEquipesProd");
  if(!destino) return;
  const prod = producaoPorEquipe(apontamentosLidos || [], est.periodoDe, est.periodoAte, est.servico);
  const un = unidade();
  const nomes = Object.keys(prod.equipes).sort(function(a,b){
    return prod.equipes[b].m2 - prod.equipes[a].m2;
  });

  const controles =
    '<div class="alv-periodo">' +
      '<label class="alv-campo"><span>De</span><input type="date" id="alvPerDe" value="' + esc(est.periodoDe) + '"></label>' +
      '<label class="alv-campo"><span>Até</span><input type="date" id="alvPerAte" value="' + esc(est.periodoAte) + '"></label>' +
      '<div class="alv-periodo__rapido">' +
        '<button type="button" class="btn btn--p" data-periodo="7">7 dias</button>' +
        '<button type="button" class="btn btn--p" data-periodo="30">30 dias</button>' +
        '<button type="button" class="btn btn--p" data-periodo="90">90 dias</button>' +
        '<button type="button" class="btn btn--p" data-periodo="0">Tudo</button>' +
      "</div>" +
    "</div>";

  const tabela = nomes.length
    ? '<div class="alv-tabela-rolante"><table class="alv-tabela">' +
        "<thead><tr><th>Equipe</th><th>" + un + " no período</th><th>" + un + "/dia</th>" +
        "<th>Dias em obra</th><th>Paredes</th><th>Lanç.</th></tr></thead><tbody>" +
        nomes.map(function(k){
          const g = prod.equipes[k], dias = Object.keys(g.dias).length;
          return "<tr><td>" + esc(k) + "</td><td>" + nf(g.m2) + " " + un + "</td><td>" +
                 (dias ? nf(g.m2/dias, 1) : "—") + "</td><td>" + dias + "</td><td>" +
                 Object.keys(g.pecas).length + "</td><td>" + g.lancamentos + "</td></tr>";
        }).join("") +
        "</tbody><tfoot><tr><td>Total</td><td>" + nf(prod.m2Total) + " " + un + "</td><td>" +
          (prod.diasTotais ? nf(prod.m2Total/prod.diasTotais, 1) : "—") + "</td><td>" +
          prod.diasTotais + "</td><td></td><td></td></tr></tfoot></table></div>"
    : '<div class="vazio">Nenhuma execução lançada neste período.</div>';

  const porResp = carteiraPorResponsavel();

  destino.innerHTML =
    '<h2 class="alv-titulo">Produção por equipe · ' + nomeServico() + " (" + un + ")</h2>" + controles + tabela +
    '<div class="alv-exportar">' +
      '<button type="button" class="btn btn--p" id="alvExpEquipes">Exportar por equipe (.xlsx)</button>' +
      '<span class="alv-msg" id="alvExpEqMsg" role="status">Faixa, marcação e levante, com a lista de peças, no período acima.</span>' +
    "</div>" +
    '<div class="alv-msg">Cada lançamento guarda o percentual <i>acumulado</i> da parede. ' +
      "O que entra aqui é o <b>avanço</b> sobre o lançamento anterior da mesma peça, creditado a " +
      "quem assinou o mais novo — senão uma parede apontada em 50% e depois em 100% contaria " +
      "uma vez e meia. Se o % baixou numa correção, o excesso sai; se a parede foi relançada no mesmo % " +
      "com outra equipe, o crédito passa para ela. <b>Dias em obra</b> são os dias de trabalho (segunda a sexta, sem feriados) cobertos pelos intervalos dos " +
      "lançamentos, sem contar duas vezes o dia em que dois deles se encontram: uma parede " +
      "levantada de segunda a quarta vale três dias. " + un + "/dia é RUP aproximada, não medição de folha." +
      (prod.semAreaTotal ? " " + prod.semAreaTotal + " lançamento(s) em peça sem quantitativo entram na contagem de paredes, mas não em " + un + "." : "") +
    "</div>" + porResp;
}

function carteiraPorResponsavel(){
  const porResp = {};
  est.paredes.forEach(function(w){
    const p = est.plano[w.id];
    if(!p || !p.responsavel) return;
    const k = p.responsavel.trim();
    const r = porResp[k] || (porResp[k] = { n:0, m2:0, prev:0, atraso:0, ok:0 });
    r.n++; r.m2 += executado(w); r.prev += temPrevisto(w) ? previsto(w) : 0;
    const s = status(w);
    if(s === "atraso") r.atraso++;
    if(s === "ok") r.ok++;
  });

  const resps = Object.keys(porResp).sort(function(a,b){ return porResp[b].n - porResp[a].n; });

  /* A carteira é do estado de hoje, não do período: mostra o que
     cada responsável tem na mão agora. */
  return '<h2 class="alv-titulo">Carteira por responsável</h2>' +
    (resps.length
      ? '<div class="alv-linhas">' + resps.map(function(k){
          const r = porResp[k];
          return '<div class="alv-linha">' +
            '<span class="alv-linha__meio" style="color:var(--texto);font-weight:600">' + esc(k) + "</span>" +
            '<span class="alv-linha__fim" style="width:72px">' + r.n + " par</span>" +
            '<span class="alv-linha__fim" style="width:100px">' + nf(r.m2,0) + "/" + nf(r.prev,0) + " " + unidade() + "</span>" +
            (r.atraso ? '<span class="alv-selo atraso">' + r.atraso + " atras.</span>"
                      : '<span class="alv-selo ok">' + r.ok + " ok</span>") +
          "</div>";
        }).join("") + "</div>"
      : '<div class="vazio">Nenhuma parede atribuída ainda.</div>');
}

/* ---------- material ---------- */
function blocosDe(paredes){
  return paredes.reduce(function(s, w){ return s + (w.blocos || 0); }, 0);
}

/* chips de apartamento: vários ao mesmo tempo; "Pavimento inteiro"
   zera a escolha. O número é o total de blocos de projeto. */
function seletorApartamentos(lista, sel){
  if(!lista.length) return "";
  const todas = est.porPavimento[est.pav] || [];
  /* pavimento sem quantitativo de blocos (semienterrado, cobertura):
     o chip mostra quantas paredes, não "0 bl" */
  const emBlocos = blocosDe(todas) > 0;
  const chip = function(valor, rotulo, ligado, paredes){
    const n = emBlocos ? ni(blocosDe(paredes)) + " bl" : paredes.length + " par";
    return '<button type="button" class="chip-filtro" data-apto="' + esc(valor) + '" aria-pressed="' + ligado + '">' +
      esc(rotulo) + ' <span class="chip-filtro__n">' + n + "</span></button>";
  };
  return '<h2 class="alv-titulo">Apartamentos</h2>' +
    '<div class="chips" role="group" aria-label="Apartamentos">' +
      chip("", "Pavimento inteiro", !sel.length, todas) +
      lista.map(function(a){
        return chip(a, a, sel.indexOf(a) !== -1, paredesDosAptos(est.pav, [a]));
      }).join("") +
    "</div>" +
    '<div class="alv-msg" style="margin-top:0">Toque em um ou mais apartamentos: a marcação, o material ' +
      "e a planilha passam a somar só as paredes deles. A escolha vale também no Mapa.</div>";
}

function avisoDivisas(q){
  const lista = function(ws){
    return ws.map(function(w){ return esc(w.codigo) + " (" + esc(w.divisa.join("/")) + ")"; }).join(", ");
  };
  const d = q.divisas;
  return (d.levadas.length
      ? '<div class="alv-msg">Inclui ' + d.levadas.length + " parede(s) de divisa que ficaram com esta seleção " +
        "(" + ni(blocosDe(d.levadas)) + " blocos): " + lista(d.levadas) + ".</div>"
      : "") +
    (d.deixadas.length
      ? '<div class="alv-msg">Não inclui ' + d.deixadas.length + " parede(s) de divisa que ficaram com o vizinho " +
        "(" + ni(blocosDe(d.deixadas)) + " blocos): " + lista(d.deixadas) + ".</div>"
      : "");
}

function resumoServico(q, nome){
  const levante = servicoAtual() === "elevacao";
  const sv = servicoAtual(), faixa = sv === "faixa";
  const r = levante ? q.area : faixa ? q.faixa : q.linear;
  const un = levante ? " m²" : " ML";
  const titulo = '<h2 class="alv-titulo">' + nomeServico(sv) + " · " + nome + "</h2>";
  if(!(r.total > 0)){
    return titulo + '<div class="vazio">' + (levante
      ? "Nenhuma peça desta seleção tem área de projeto: sem elevação publicada no ConstruCode, não há m² para medir."
      : "Nenhuma peça desta seleção tem comprimento levantado.") + "</div>";
  }
  return titulo +
    '<div class="indicadores" style="margin-bottom:8px">' +
      ind(nf(r.total, levante ? 2 : 1) + un, levante ? "Área prevista" : "Metro linear previsto",
          levante ? "soma das paredes com quantitativo" : "soma das paredes levantadas") +
      ind(nf(r.total - r.falta, levante ? 2 : 1) + un, SERVICOS[sv].rotuloExec,
          nf(r.total > 0 ? (r.total - r.falta) / r.total * 100 : 0, 1) + "% do previsto") +
      ind(nf(r.falta, levante ? 2 : 1) + un, levante ? "Falta levantar" : faixa ? "Falta faixa" : "Falta marcar", "desconta o que já foi apontado") +
    "</div>" +
    (r.sem
      ? '<div class="alv-msg">' + r.sem + " peça(s) sem " +
        (levante ? "área de projeto (pavimento sem elevação publicada)"
                 : "comprimento na planilha de cotação (o semienterrado e a academia não constam dela)") +
        " ficam fora desta conta.</div>"
      : "");
}

/* escolha entre o pavimento do alto e o prédio inteiro */
function seletorEscopo(predio){
  const nomePav = (est.pavPorCodigo[est.pav] || {}).n || est.pav;
  const chip = function(valor, rotulo, ligado){
    return '<button type="button" class="chip-filtro" data-mescopo="' + valor + '" aria-pressed="' + ligado + '">' +
      esc(rotulo) + "</button>";
  };
  return '<div class="chips" role="group" aria-label="Escopo do material" style="margin-bottom:10px">' +
    chip("pavimento", "Pavimento · " + nomePav, !predio) + chip("predio", "Prédio inteiro", predio) + "</div>";
}

export function desenharMaterial(){
  const alvo = $("#alvMaterial");
  if(est.materialEscopo === "predio"){
    alvo.innerHTML = seletorEscopo(true) +
      '<div class="alv-exportar">' +
        '<button type="button" class="btn btn--p" id="alvExpPredio">Exportar prédio inteiro (.xlsx)</button>' +
        '<span class="alv-msg" id="alvExpMsg" role="status"></span>' +
      "</div>" + htmlConsumoPredio(desenharMaterial);
    return;
  }
  const sel = aptosAtivos(est.pav);
  const q = quantitativoMaterial(est.pav, sel);
  const nome = esc(q.nome) + (sel.length ? " · " + esc(sel.join(" + ")) : "");

  const exportar =
    '<div class="alv-exportar">' +
      '<button type="button" class="btn btn--p" id="alvExpPav">Exportar ' + nome + " (.xlsx)</button>" +
      '<button type="button" class="btn btn--p" id="alvExpPredio">Exportar prédio inteiro (.xlsx)</button>' +
      '<span class="alv-msg" id="alvExpMsg" role="status"></span>' +
    "</div>";

  const topo = seletorEscopo(false) + exportar + seletorApartamentos(apartamentosDe(est.pav), sel);

  /* o resumo segue o serviço escolhido no alto: levante em m²,
     marcação em metro linear. A tabela de blocos é sempre do levante. */
  const blocoLinear = resumoServico(q, nome);

  if(!q.pecas){
    alvo.innerHTML = topo + blocoLinear +
      '<h2 class="alv-titulo">Levante · material</h2>' +
      '<div class="vazio">Este pavimento não tem quantitativo publicado: ' +
      "sem elevação no ConstruCode, não há tabela de material.</div>";
    return;
  }

  const soma = function(arr, obj){ return arr.reduce(function(s,i){ return s + (obj[i] || 0); }, 0); };
  /* pallets do saldo: o que ainda falta subir */
  const comPallet = temPallets();
  const saldoDe = function(i){ return (q.previsto[i] || 0) - Math.round(q.assentado[i] || 0); };
  const pBlocos = somaPallets(q.blocos, saldoDe);
  const celPallet = function(i){
    if(!comPallet) return "";
    const p = palletsDe(saldoDe(i), i);
    return "<td>" + (p === null ? "—" : ni(p)) + "</td>";
  };

  alvo.innerHTML = topo + blocoLinear +
    '<h2 class="alv-titulo">Levante · material · ' + nome + "</h2>" +
    '<div class="alv-tabela-rolante"><table class="alv-tabela">' +
      "<thead><tr><th>SKU</th><th>Previsto (un)</th><th>Estimado assentado</th><th>Saldo</th>" +
        (comPallet ? "<th>Pallets</th>" : "") + "</tr></thead><tbody>" +
      q.ordem.map(function(i){
        const p = q.previsto[i], a = Math.round(q.assentado[i]);
        return "<tr><td>" + esc(est.skus[i]) + "</td><td>" + ni(p) + "</td><td>" + ni(a) + "</td><td>" + ni(p-a) + "</td>" +
          celPallet(i) + "</tr>";
      }).join("") +
      "</tbody><tfoot>" +
      linhaTotal("Blocos", soma(q.blocos, q.previsto), Math.round(soma(q.blocos, q.assentado)),
                 comPallet ? ni(pBlocos.total) : null) +
      linhaTotal("Telas", soma(q.telas, q.previsto), Math.round(soma(q.telas, q.assentado)),
                 comPallet ? "—" : null) +
      "</tfoot></table></div>" +
    (comPallet ? avisoPallets(pBlocos) : "") +
    avisoDivisas(q) +
    '<div class="alv-msg">O assentado é estimado: quantidade de projeto × % apontado da parede. ' +
      "Nenhuma contagem de bloco é feita no apontamento. XVAR é bloco cortado, sem dimensão em projeto. " +
      "O bloco calha (CER-CAL) entra como alvenaria; isole-o para separar verga.</div>";
}
function linhaTotal(rotulo, previsto, assentado, pallets){
  return "<tr><td>" + rotulo + "</td><td>" + ni(previsto) + "</td><td>" + ni(assentado) +
         "</td><td>" + ni(previsto - assentado) + "</td>" +
         (pallets === null || pallets === undefined ? "" : "<td>" + pallets + "</td>") + "</tr>";
}
function avisoPallets(pb){
  return '<div class="alv-msg">Pallets do <b>saldo</b> (o que falta subir): blocos ÷ blocos por pallet do ' +
    "almoxarifado, <b>arredondado para cima</b>, SKU a SKU — um pallet não mistura SKU." +
    (pb.semDado.length
      ? " Sem número de pallet (—): " + pb.semDado.map(function(i){ return esc(est.skus[i]); }).join(", ") + "."
      : "") +
    " Tela não vai em pallet.</div>";
}
