import { $, esc } from "../ui.js";
import { lerEstoque } from "./nuvem.js";
import { est, nf, ni, percentual, porPallet } from "./modelo.js";

/* ------------------------------------------------------------
   PERDAS — recebido × gasto × projeto, e o replanejamento

   Por SKU (só os que passam pelo almoxarifado, com número de pallet):
     Recebido   soma dos recebimentos (aba Estoque)
     Saldo      o que está na obra sem assentar: a última contagem
                física acerta o saldo, e o que veio depois dela entra
                e sai como no Estoque (mesma conta)
     Gasto      recebido − saldo
     Projeto    blocos de projeto já assentados: blocos de cada
                parede × % do último levante apontado
     A mais     gasto − projeto
     Perda      gasto ÷ projeto − 1

   A perda NEGATIVA é o sinal da paginação fora do projeto: aquele
   bloco foi trocado por outro (o 39 cortado no lugar do 19, p. ex.).

   Replanejar pelo consumo real:
     fator      gasto ÷ projeto do próprio SKU, quando ele já tem
                projeto assentado suficiente (MIN_BASE blocos); senão,
                o fator geral da obra
     precisa    falta assentar (projeto) × fator
     pedir      precisa − saldo, em blocos e em pallets (para cima)
   ------------------------------------------------------------ */

const LIMITE = 0.05;     // perda acima de 5% em vermelho (mesmo limite do Estoque)
const MIN_BASE = 300;    // blocos de projeto assentados para o SKU ter fator próprio

let movs = null, lendo = false, erro = "";

export function desenharPerdas(recarregar){
  const alvo = $("#alvPerdasTela");
  if(!alvo) return;
  if(recarregar){ movs = null; erro = ""; }
  if(movs === null && !lendo && !erro){
    lendo = true;
    alvo.innerHTML = '<div class="alv-msg">Carregando estoque…</div>';
    lerEstoque()
      .then(function(r){ movs = r; })
      .catch(function(e){ erro = (e && e.message) || String(e); })
      .then(function(){ lendo = false; if(est.aba === "perdas") pintar(); });
    return;
  }
  pintar();
}

export function calcularPerdas(movimentos){
  const linhas = [], porNome = {};
  est.skus.forEach(function(nome, i){
    if(porPallet(i) === null) return;
    const l = { i: i, nome: nome, bpp: porPallet(i), recebido: 0, quebra: 0, saldo: 0, cont: null,
                prev: 0, proj: 0, obra: 0, envios: 0 };
    porNome[nome] = l; linhas.push(l);
  });
  (movimentos || []).forEach(function(m){
    const l = porNome[m.sku]; if(!l) return;
    const b = Number(m.blocos) || 0;
    if(m.tipo === "entrada"){ l.saldo += b; l.obra += b; l.recebido += b; }
    else if(m.tipo === "envio"){ l.saldo -= b; l.envios++; }
    else if(m.tipo === "devolucao"){ l.saldo += b; }
    else if(m.tipo === "quebra"){ l.saldo -= b; l.obra -= b; l.quebra += b; }
    else if(m.tipo === "contagem"){ l.saldo = b; l.obra = b; l.cont = m; }
  });
  /* Com contagem física (almoxarifado + andares), o saldo é o da obra:
     envio para o andar só muda o material de lugar e não conta como
     gasto. Sem contagem, vale o saldo do almoxarifado: tudo o que subiu
     conta como gasto, inclusive o que está empilhado no andar. */
  linhas.forEach(function(l){ if(l.cont) l.saldo = l.obra; });
  for(const w of est.paredes){
    if(!w.sku) continue;
    const f = percentual(w, "elevacao") / 100;
    for(const k in w.sku){
      const l = porNome[est.skus[k]]; if(!l) continue;
      l.prev += w.sku[k];
      l.proj += w.sku[k] * f;
    }
  }
  let gT = 0, pT = 0;
  linhas.forEach(function(l){
    /* só mede perda quem tem recebimento e saldo conhecido (contagem
       física ou envios lançados): sem isso, gasto 0 viraria -100% */
    l.valido = l.recebido > 0 && (!!l.cont || l.envios > 0);
    l.situacao = l.valido ? "" : (l.recebido > 0 ? "falta contagem" : "sem recebimento");
    l.gasto = l.valido ? l.recebido - l.saldo : null;
    l.amais = l.valido ? l.gasto - l.proj : null;
    l.perda = l.valido && l.proj > 0 ? l.gasto / l.proj - 1 : null;
    l.falta = Math.max(0, l.prev - l.proj);
    if(l.valido && l.proj > 0){ gT += l.gasto; pT += l.proj; }
  });
  const fatorGeral = pT > 0 ? gT / pT : null;
  linhas.forEach(function(l){
    if(l.valido && l.proj >= MIN_BASE && l.gasto > 0){ l.fator = l.gasto / l.proj; l.origem = "próprio"; }
    else if(fatorGeral !== null){ l.fator = fatorGeral; l.origem = "geral"; }
    else { l.fator = 1; l.origem = "projeto"; }
    l.precisa = l.falta * l.fator;
    /* recebido sem contagem: o saldo de hoje é desconhecido, não dá para dizer quanto pedir */
    l.conhecido = l.valido || l.recebido === 0;
    if(!l.conhecido){ l.pedir = l.pedirPal = l.projPal = null; return; }
    l.pedir = Math.max(0, Math.ceil(l.precisa - Math.max(0, l.saldo)));
    l.pedirPal = Math.ceil(l.pedir / l.bpp);
    l.projPal = Math.ceil(Math.max(0, l.falta - Math.max(0, l.saldo)) / l.bpp);
  });
  return { linhas: linhas, gasto: gT, proj: pT, fatorGeral: fatorGeral,
           recebido: linhas.reduce(function(s, l){ return s + l.recebido; }, 0),
           validos: linhas.filter(function(l){ return l.valido; }).length };
}

function ind(numero, rotulo, detalhe, classe){
  return '<div class="ind ' + (classe || "") + '"><span class="ind__n">' + esc(String(numero)) + "</span>" +
    '<span class="ind__r">' + esc(rotulo) + "</span>" +
    (detalhe ? '<span class="ind__d">' + esc(detalhe) + "</span>" : "") + "</div>";
}
function pct(v){ return v === null ? "—" : (v > 0 ? "+" : "") + nf(v * 100, 1) + "%"; }
function dataBR(s){ s = String(s || ""); return s.slice(8, 10) + "/" + s.slice(5, 7); }
const r = Math.round;

/* barra centrada no zero: para a direita = perda, para a esquerda = usou menos */
function barra(v){
  if(v === null) return "";
  const w = Math.min(50, Math.abs(v) * 100);   // 50% de perda enche a metade
  const cor = v > LIMITE ? "var(--st-atraso)" : (v < 0 ? "#3987e5" : "var(--st-ok)");
  return '<span class="alv-perda__barra"><i style="' + (v >= 0 ? "left:50%" : "right:50%") +
    ";width:" + w + "%;background:" + cor + '"></i></span>';
}

function pintar(){
  const alvo = $("#alvPerdasTela");
  if(!alvo) return;
  if(erro){
    alvo.innerHTML = '<div class="vazio" style="margin-top:20px">Não foi possível ler o estoque. Confira a conexão e se você está logado.' +
      "<br><small>" + esc(erro) + "</small></div>";
    return;
  }
  const c = calcularPerdas(movs);
  const titulo = '<h2 class="alv-titulo">Perdas · recebido × gasto × projeto</h2>';
  if(!(c.recebido > 0)){
    alvo.innerHTML = titulo +
      '<div class="vazio">Nenhum recebimento lançado ainda. Na aba <b>Estoque</b>, lance:<br>' +
      "1. <b>Recebimento</b> — tudo o que chegou na obra até hoje, por SKU;<br>" +
      "2. <b>Contagem física</b> — o que sobrou sem assentar, somando almoxarifado e andares.<br>" +
      "A perda aparece aqui assim que os dois estiverem lançados.</div>";
    return;
  }
  const perdaG = c.fatorGeral === null ? null : c.fatorGeral - 1;
  const comDado = c.linhas.filter(function(l){ return l.recebido > 0 || l.proj > 0; });
  const ranking = comDado.filter(function(l){ return l.valido; }).sort(function(a, b){ return b.amais - a.amais; })
    .concat(comDado.filter(function(l){ return !l.valido; }));
  const estourados = ranking.filter(function(l){ return l.perda !== null && l.perda > LIMITE; });
  const pedidoPal = c.linhas.reduce(function(s, l){ return s + (l.pedirPal || 0); }, 0);
  const projPal = c.linhas.reduce(function(s, l){ return s + (l.projPal || 0); }, 0);

  const semCont = c.linhas.filter(function(l){ return l.recebido > 0 && !l.valido; });
  const avisoCont = semCont.length
    ? '<div class="alv-msg erro">' + semCont.length + " bloco(s) recebidos ainda sem <b>contagem física</b>: " +
      esc(semCont.map(function(l){ return l.nome.replace("CER-", ""); }).join(", ")) +
      ". Eles ficam fora da perda até a contagem ser lançada na aba Estoque (almoxarifado + andares).</div>"
    : "";

  const cabRank = "<tr><th>SKU</th><th>Recebido</th><th>Contagem</th><th>Saldo hoje</th><th>Gasto</th>" +
    "<th>Projeto assentado</th><th>A mais</th><th>Perda</th><th></th></tr>";
  const linhaRank = function(l){
    if(!l.valido){
      return '<tr class="alv-perda__sem"><td>' + esc(l.nome) + "</td><td>" + (l.recebido ? ni(r(l.recebido)) : "—") + "</td>" +
        "<td>—</td><td>—</td><td>—</td><td>" + ni(r(l.proj)) + "</td><td>—</td><td><small>" + l.situacao + "</small></td><td></td></tr>";
    }
    const verm = l.perda !== null && l.perda > LIMITE;
    return "<tr><td>" + esc(l.nome) + "</td><td>" + ni(r(l.recebido)) + "</td>" +
      "<td>" + (l.cont ? ni(r(Number(l.cont.blocos) || 0)) + " <small>" + dataBR(l.cont.data) + "</small>" : "—") + "</td>" +
      '<td class="' + (l.saldo < 0 ? "alv-neg" : "") + '">' + ni(r(l.saldo)) + "</td>" +
      "<td><b>" + ni(r(l.gasto)) + "</b></td><td>" + ni(r(l.proj)) + "</td>" +
      '<td class="' + (verm ? "alv-neg" : "") + '">' + (l.amais > 0 ? "+" : "") + ni(r(l.amais)) + "</td>" +
      '<td class="' + (verm ? "alv-neg" : "") + '"><b>' + pct(l.perda) + "</b></td>" +
      "<td>" + barra(l.perda) + "</td></tr>";
  };

  const cabPed = "<tr><th>SKU</th><th>Falta assentar<br><small>projeto</small></th><th>Fator real</th>" +
    "<th>Vai precisar</th><th>Saldo hoje</th><th>Pedir (bl)</th><th>Pedir (pal)</th><th>Pelo projeto (pal)</th></tr>";
  const linhaPed = function(l){
    if(!l.conhecido){
      return '<tr class="alv-perda__sem"><td>' + esc(l.nome) + "</td><td>" + ni(r(l.falta)) + "</td><td>—</td><td>—</td><td>—</td>" +
        '<td colspan="3"><small>aguardando contagem física</small></td></tr>';
    }
    const dif = l.pedirPal - l.projPal;
    return "<tr><td>" + esc(l.nome) + "</td><td>" + ni(r(l.falta)) + "</td>" +
      "<td>" + nf(l.fator, 2) + (l.origem === "próprio" ? "" : ' <small>' + l.origem + "</small>") + "</td>" +
      "<td>" + ni(r(l.precisa)) + "</td><td>" + ni(r(Math.max(0, l.saldo))) + "</td>" +
      "<td>" + ni(l.pedir) + "</td><td><b>" + ni(l.pedirPal) + "</b></td>" +
      "<td>" + ni(l.projPal) + (dif ? ' <small class="' + (dif > 0 ? "alv-neg" : "") + '">(' + (dif > 0 ? "+" : "") + dif + ")</small>" : "") +
      "</td></tr>";
  };

  alvo.innerHTML = titulo +
    '<div class="indicadores">' +
      ind(ni(r(c.recebido)) + " bl", "Recebido", "soma dos recebimentos lançados") +
      ind(c.validos ? ni(r(c.gasto)) + " bl" : "—", "Gasto", c.validos + " bloco(s) com contagem") +
      ind(c.validos ? ni(r(c.proj)) + " bl" : "—", "Projeto assentado", "dos mesmos blocos · projeto × % levantado") +
      ind(pct(perdaG), "Perda geral", (c.validos ? ni(r(c.gasto - c.proj)) + " blocos a mais" : "aguardando contagem"), perdaG !== null && perdaG > LIMITE ? "ind--atrasado" : "") +
      ind(estourados.length, "Blocos acima de " + nf(LIMITE * 100, 0) + "%",
          estourados.slice(0, 3).map(function(l){ return l.nome.replace("CER-VER-", ""); }).join(", ") || "nenhum") +
    "</div>" + avisoCont +

    '<h2 class="alv-titulo">Quais blocos estouraram</h2>' +
    '<div class="alv-tabela-rolante"><table class="alv-tabela alv-perda"><thead>' + cabRank + "</thead><tbody>" +
      ranking.map(linhaRank).join("") + "</tbody></table></div>" +
    '<div class="alv-msg">Ordenado pelo que foi gasto <b>a mais</b>, em blocos. <b>Perda</b> = gasto ÷ projeto assentado − 1; ' +
      "em vermelho acima de " + nf(LIMITE * 100, 0) + "%. Perda <b>negativa</b> (barra azul) = gastou menos do que o projeto " +
      "pede: é a paginação fora do projeto, aquele bloco foi trocado por outro — veja qual estourou na mesma família.</div>" +

    '<h2 class="alv-titulo">Replanejar os próximos pedidos · consumo real</h2>' +
    '<div class="indicadores">' +
      ind(ni(pedidoPal) + " pal", "Pedir para terminar", "pelo consumo real" + (semCont.length ? " · sem os " + semCont.length + " aguardando contagem" : "")) +
      ind(ni(projPal) + " pal", "Se fosse pelo projeto", (pedidoPal - projPal >= 0 ? "+" : "") + ni(pedidoPal - projPal) + " pal de diferença") +
    "</div>" +
    '<div class="alv-tabela-rolante"><table class="alv-tabela"><thead>' + cabPed + "</thead><tbody>" +
      c.linhas.filter(function(l){ return l.falta > 0 || l.recebido > 0; }).map(linhaPed).join("") +
      "</tbody></table></div>" +
    '<div class="alv-msg"><b>Fator real</b> = gasto ÷ projeto assentado do próprio bloco (1,20 = gasta 20% a mais). ' +
      "Bloco com menos de " + ni(MIN_BASE) + " blocos de projeto assentados ainda não tem base: usa o fator <small>geral</small> da obra. " +
      "<b>Vai precisar</b> = falta assentar × fator. <b>Pedir</b> = vai precisar − saldo hoje, em pallets arredondados para cima. " +
      "Entre parênteses, a diferença para o pedido pelo projeto.</div>" +
    '<div class="alv-msg">O <b>projeto assentado</b> sai dos apontamentos: parede levantada e não apontada aparece como perda. ' +
      "Mantenha o levante em dia antes de ler este número. A contagem física deve somar o almoxarifado <b>e</b> o que está solto nos andares.</div>";
}
