import { $, esc } from "../ui.js";
import { ORDEM_SERVICOS, SERVICOS, apartamentosDe, dataCurta, datasPorApartamento, datasPorPavimento, datasPorTorre, est, hojeISO,
         todasAsTorres, nf, percentual, previsto, producaoPorEquipe,
         producaoPorPavimento, temPrevisto } from "./modelo.js";
import { lerApontamentos } from "./nuvem.js";
import { exportarEquipes } from "./exportar.js";

/* lançamentos lidos para as datas e a produção; relidos a cada vez
   que a aba é aberta, para o relatório sair com o que foi apontado */
let aps = null, lendo = false, erroLeitura = "";

/* pavimentos abertos na tabela de datas: toque no nome do
   pavimento e ele abre as linhas dos apartamentos. Fica no módulo
   para a escolha sobreviver à repintura do relatório. */
const abertos = {};
export function alternarDatasPav(codigo){
  if(!codigo) return;
  if(abertos[codigo]) delete abertos[codigo]; else abertos[codigo] = true;
  desenharRelatorio();
}

export function recarregarRelatorio(){
  aps = null; erroLeitura = "";
  desenharRelatorio();
}

function garantirLancamentos(){
  if(aps !== null || lendo || !est.conectado) return;
  lendo = true;
  lerApontamentos().then(function(r){ aps = r; })
    .catch(function(e){ aps = []; erroLeitura = (e && e.message) || String(e); })
    .then(function(){ lendo = false; if(est.aba === "relatorio") desenharRelatorio(); });
}

export function exportarDoRelatorio(botao){
  exportarEquipes(aps || [], botao, "#alvRelExpMsg");
}

/* ------------------------------------------------------------
   RELATÓRIO — executado × total

   Três esquemas verticais do prédio (Faixa, Marcação, Levante),
   cada pavimento uma faixa preenchida até o % executado, e um
   gráfico de colunas com o % de cada pavimento nos três.
   Sai na tela e, pelo botão, em A4 (imprimir / salvar PDF).

   Como cada número é calculado:
   - Cada serviço: executado ÷ previsto na unidade do
     serviço (m e m²), somando as paredes do pavimento.
   - Pavimento sem quantitativo no serviço (semienterrado,
     academia, levante da cobertura): média do % das paredes,
     marcado com * — não entra no total em m/m² da obra.
   - Sem coluna Total: cada serviço aparece separado (pedido do
     Roberto em 10/12/2026, quando a Faixa entrou).
   ------------------------------------------------------------ */

const ORDEM = ORDEM_SERVICOS;
const NOME = { faixa: "Faixa", marcacao: "Marcação", elevacao: "Levante" };

function calcularPavimento(p){
  const lista = est.porPavimento[p.c] || [];
  const r = { c: p.c, n: p.n, paredes: lista.length };
  for(const s of ORDEM){
    const comQ = lista.filter(function(w){ return temPrevisto(w, s); });
    if(comQ.length){
      let tot = 0, exe = 0;
      for(const w of comQ){
        const b = previsto(w, s);
        tot += b; exe += b * percentual(w, s) / 100;
      }
      r[s] = { pct: tot > 0 ? exe / tot * 100 : 0, exe: exe, tot: tot, porParedes: false };
    }else if(lista.length){
      const soma = lista.reduce(function(a, w){ return a + percentual(w, s); }, 0);
      r[s] = { pct: soma / lista.length, exe: null, tot: null, porParedes: true };
    }else{
      r[s] = null;
    }
  }
  return r;
}

export function dadosRelatorio(){
  const pavs = est.pavimentos.map(calcularPavimento);
  const obra = {};
  for(const s of ORDEM){
    let tot = 0, exe = 0; const fora = [];
    for(const r of pavs){
      if(!r[s]) continue;
      if(r[s].porParedes){ fora.push(r.n); continue; }
      tot += r[s].tot; exe += r[s].exe;
    }
    obra[s] = { pct: tot > 0 ? exe / tot * 100 : 0, exe: exe, tot: tot, fora: fora };
  }

  return { pavs: pavs, obra: obra };
}

function pc(v){ return nf(v, 1) + "%"; }

/* ---------- peças do relatório ---------- */

function cartoes(obra){
  return '<div class="alv-rel__cartoes">' + ORDEM.map(function(s){
    const o = obra[s];
    const sub = nf(o.exe) + " de " + nf(o.tot) + " " + SERVICOS[s].unidade;
    return '<div class="alv-rel__cartao alv-rel--' + s + '">' +
      '<div class="alv-rel__cartao-r"><i></i>' + NOME[s] + "</div>" +
      '<div class="alv-rel__cartao-v">' + pc(o.pct) + "</div>" +
      '<div class="alv-rel__barra"><b style="width:' + Math.min(100, o.pct).toFixed(2) + '%"></b></div>' +
      '<div class="alv-rel__cartao-s">' + esc(sub) + "</div>" +
    "</div>";
  }).join("") + "</div>";
}

/* um prédio: cobertura em cima, semienterrado embaixo */
function predio(pavs, s, datas){
  const andares = pavs.slice().reverse().map(function(r){
    const d = r[s];
    if(!d) return "";
    const pct = Math.max(0, Math.min(100, d.pct));
    /* datas do serviço no pavimento, ao lado do % */
    const dt = s !== "total" && datas && datas[r.c] && datas[r.c][s];
    const quando = !dt || !dt.inicio ? ""
      : dt.termino ? " · " + dataCurta(dt.inicio) + "–" + dataCurta(dt.termino)
      : " · desde " + dataCurta(dt.inicio) + " · últ. " + dataCurta(dt.ultimoLanc || dt.ultimo);
    const qtd = (s !== "total" && !d.porParedes)
      ? nf(d.exe) + " de " + nf(d.tot) + " " + SERVICOS[s].unidade
      : (d.porParedes ? "por paredes (sem quantitativo)" : "");
    return '<div class="alv-rel__andar' + (pct >= 100 ? " cheio" : "") + '" title="' +
        esc(r.n + " · " + NOME[s] + ": " + pc(d.pct) + (qtd ? " · " + qtd : "")) + '">' +
      '<span class="alv-rel__andar-n">' + esc(r.n) + "</span>" +
      '<span class="alv-rel__andar-f"><b style="width:' + pct.toFixed(2) + '%"></b>' +
        '<em>' + pc(d.pct) + (d.porParedes ? "*" : "") + (quando ? "<small>" + quando + "</small>" : "") + "</em></span>" +
    "</div>";
  }).join("");
  return '<figure class="alv-rel__predio alv-rel--' + s + '">' +
    '<figcaption><i></i>' + NOME[s] + "</figcaption>" +
    '<div class="alv-rel__telhado" aria-hidden="true"></div>' +
    '<div class="alv-rel__andares">' + andares + "</div>" +
    '<div class="alv-rel__chao" aria-hidden="true"></div>' +
  "</figure>";
}

/* colunas agrupadas: % de cada pavimento nos três */
function grafico(pavs){
  const L = 720, A = 300, mE = 38, mD = 8, mT = 12, mB = 46;
  const w = L - mE - mD, h = A - mT - mB;
  const grupo = w / pavs.length;
  const larg = Math.min(16, (grupo - 10) / ORDEM.length);
  const y = function(v){ return mT + h - h * Math.max(0, Math.min(100, v)) / 100; };
  let svg = "";
  for(const t of [0, 25, 50, 75, 100]){
    svg += '<line class="g" x1="' + mE + '" x2="' + (L - mD) + '" y1="' + y(t) + '" y2="' + y(t) + '"/>' +
           '<text class="ey" x="' + (mE - 6) + '" y="' + (y(t) + 3.5) + '">' + t + "%</text>";
  }
  pavs.forEach(function(r, i){
    const x0 = mE + grupo * i + (grupo - (larg * ORDEM.length + 2 * (ORDEM.length - 1))) / 2;
    ORDEM.forEach(function(s, k){
      const d = r[s];
      if(!d) return;
      const v = Math.max(0, Math.min(100, d.pct));
      const x = x0 + k * (larg + 2);
      const topo = y(v), alt = mT + h - topo;
      const rr = Math.min(4, larg / 2, alt);
      /* ponta arredondada só em cima, presa na base */
      const caminho = alt <= 0 ? "" :
        "M" + x + "," + (mT + h) + "V" + (topo + rr) + "Q" + x + "," + topo + " " + (x + rr) + "," + topo +
        "H" + (x + larg - rr) + "Q" + (x + larg) + "," + topo + " " + (x + larg) + "," + (topo + rr) +
        "V" + (mT + h) + "Z";
      svg += '<g class="c alv-rel--' + s + '"><title>' + esc(r.n + " · " + NOME[s] + ": " + pc(d.pct) +
               (d.porParedes ? " (por paredes)" : "")) + "</title>" +
             '<rect class="alvo" x="' + (x - 1) + '" y="' + mT + '" width="' + (larg + 2) + '" height="' + h + '"/>' +
             (caminho ? '<path d="' + caminho + '"/>' : "") + "</g>";
    });
    const nome = r.n.replace(/^(\d)o Tipo$/, "$1º Tipo");
    svg += '<text class="ex" x="' + (mE + grupo * i + grupo / 2) + '" y="' + (A - mB + 16) + '">' +
           esc(nome.length > 10 ? nome.slice(0, 9) + "." : nome) + "</text>";
  });
  svg += '<line class="base" x1="' + mE + '" x2="' + (L - mD) + '" y1="' + (mT + h) + '" y2="' + (mT + h) + '"/>';
  return '<figure class="alv-rel__grafico">' +
    '<div class="alv-rel__legenda">' + ORDEM.map(function(s){
      return '<span class="alv-rel--' + s + '"><i></i>' + NOME[s] + "</span>";
    }).join("") + "</div>" +
    '<svg viewBox="0 0 ' + L + " " + A + '" role="img" aria-label="Percentual executado por pavimento">' + svg + "</svg>" +
  "</figure>";
}

/* cabeçalho de dois andares: o nome de cada serviço sobre as suas colunas */
function cabServicos(primeira, colunas){
  return '<tr><th rowspan="2">' + primeira + "</th>" + ORDEM.map(function(s){
      return '<th colspan="' + colunas(s).length + '">' + NOME[s] + "</th>";
    }).join("") + "</tr>" +
    "<tr>" + ORDEM.map(function(s){
      return colunas(s).map(function(c){ return "<th>" + c + "</th>"; }).join("");
    }).join("") + "</tr>";
}

function tabela(pavs, obra){
  const cel = function(d){
    if(!d) return "<td>—</td>";
    const q = !d.porParedes ? '<small>' + nf(d.exe) + " / " + nf(d.tot) + "</small>" : "";
    return "<td>" + pc(d.pct) + (d.porParedes ? "*" : "") + q + "</td>";
  };
  return '<div class="alv-tabela-rolante"><table class="alv-tabela alv-rel__tab"><thead><tr>' +
      "<th>Pavimento</th><th>Paredes</th>" +
      ORDEM.map(function(s){ return "<th>" + NOME[s] + " <small>(" + SERVICOS[s].unidade + ")</small></th>"; }).join("") +
      "</tr></thead><tbody>" +
    pavs.slice().reverse().map(function(r){
      return "<tr><td>" + esc(r.n) + "</td><td>" + r.paredes + "</td>" +
             ORDEM.map(function(s){ return cel(r[s]); }).join("") + "</tr>";
    }).join("") +
    '</tbody><tfoot><tr><td>Obra</td><td>' + pavs.reduce(function(a, r){ return a + r.paredes; }, 0) + "</td>" +
      ORDEM.map(function(s){ return cel(obra[s]); }).join("") +
      "</tr></tfoot></table></div>";
}

/* ---------- datas: início, término e dias por pavimento ---------- */
function tabelaDatas(pavs, datas, datasAp){
  const cels = function(d){
    if(!d || !d.inicio) return "<td>—</td><td>—</td><td>—</td><td>—</td>";
    return "<td>" + dataCurta(d.inicio) + "</td>" +
           "<td>" + dataCurta(d.ultimoLanc || d.ultimo) + "</td>" +
           "<td>" + (d.termino ? dataCurta(d.termino) : '<span class="alv-rel__andamento">em andamento</span>') + "</td>" +
           "<td>" + d.dias + (d.termino ? "" : "<small>até hoje</small>") + "</td>";
  };
  const cab = ["Início", "Último lanç.", "Término", "Dias úteis"];
  /* linha do pavimento e, se estiver aberto, uma linha por
     apartamento com as mesmas colunas */
  const linhaPav = function(r){
    const aptos = apartamentosDe(r.c);
    const d = datas[r.c] || {};
    const aberto = !!abertos[r.c];
    const nome = aptos.length
      ? '<button type="button" class="alv-rel__exp" data-reldatas="' + esc(r.c) +
        '" aria-expanded="' + aberto + '"><span class="alv-rel__exp-s" aria-hidden="true">' +
        (aberto ? "\u2212" : "+") + "</span>" + esc(r.n) + "</button>"
      : esc(r.n);
    let fora = '<tr class="' + (aberto ? "alv-rel__pav-aberto" : "") + '"><td>' + nome + "</td>" +
               ORDEM.map(function(s){ return cels(d[s]); }).join("") + "</tr>";
    if(!aberto || !datasAp) return fora;
    const chaves = aptos.map(function(a){ return [a, r.c + "|" + a]; });
    if(datasAp[r.c + "|\u2014"]) chaves.push(["Sem apartamento", r.c + "|\u2014"]);
    fora += chaves.map(function(k){
      const x = datasAp[k[1]] || {};
      return '<tr class="alv-rel__torre-pav"><td>' + esc(k[0]) + "</td>" +
             ORDEM.map(function(s){ return cels(x[s]); }).join("") + "</tr>";
    }).join("");
    return fora;
  };

  return '<div class="alv-tabela-rolante"><table class="alv-tabela alv-rel__tab alv-rel__datas"><thead>' +
      cabServicos("Pavimento", function(){ return cab; }) + "</thead><tbody>" +
    pavs.slice().reverse().map(linhaPav).join("") + "</tbody></table></div>" +
    '<div class="alv-msg">Toque no nome do pavimento para abrir as datas de cada apartamento. ' +
      "<b>Término</b> é o dia em que a <b>última parede</b> daquele recorte fechou 100% no serviço: " +
      "enquanto faltar uma, fica em andamento e os dias correm até hoje.</div>";
}

/* ---------- por torre: a torre e, abaixo, cada pavimento dela ---------- */
function tabelaTorres(pavs, dt){
  const nomes = todasAsTorres();
  const cels = function(d){
    if(!d || !d.inicio) return '<td>0,0%</td><td colspan="4" class="alv-rel__nao">não iniciada</td>';
    return "<td>" + pc(d.pct) + (d.porParedes ? "*" : "") + "</td>" +
           "<td>" + dataCurta(d.inicio) + "</td>" +
           "<td>" + dataCurta(d.ultimoLanc || d.ultimo) + "</td>" +
           "<td>" + (d.termino ? dataCurta(d.termino) : '<span class="alv-rel__andamento">em andamento</span>') + "</td>" +
           "<td>" + d.dias + "</td>";
  };
  const todos = function(x){ return ORDEM.map(function(s){ return cels(x[s]); }).join(""); };
  const cab = ["%", "Início", "Último lanç.", "Término", "Dias úteis"];
  return '<div class="alv-tabela-rolante"><table class="alv-tabela alv-rel__tab alv-rel__datas alv-rel__torres"><thead>' +
      cabServicos("Torre / pavimento", function(){ return cab; }) + "</thead><tbody>" +
    nomes.map(function(t){
      const T = dt.torres[t] || {};
      const linhas = pavs.slice().reverse().map(function(p){
        const d = dt.porPav[t + "|" + p.c];
        if(!d) return "";
        return '<tr class="alv-rel__torre-pav"><td>' + esc(p.n) + "</td>" + todos(d) + "</tr>";
      }).join("");
      return '<tr class="alv-rel__torre"><td>Torre ' + esc(t) + "</td>" + todos(T) + "</tr>" + linhas;
    }).join("") + "</tbody></table></div>";
}

/* ---------- produção no período ---------- */
function rotuloPeriodo(){
  const de = est.periodoDe, ate = est.periodoAte;
  if(!de && !ate) return "todo o período";
  return (de ? dataCurta(de) + "/" + de.slice(0, 4) : "início") + " a " +
         (ate ? dataCurta(ate) + "/" + ate.slice(0, 4) : "hoje");
}

function controlesPeriodo(){
  return '<div class="alv-periodo alv-rel__periodo">' +
      '<label class="alv-campo"><span>De</span><input type="date" id="alvRelDe" value="' + esc(est.periodoDe) + '"></label>' +
      '<label class="alv-campo"><span>Até</span><input type="date" id="alvRelAte" value="' + esc(est.periodoAte) + '"></label>' +
      '<div class="alv-periodo__rapido">' +
        [["7", "7 dias"], ["30", "30 dias"], ["90", "90 dias"], ["0", "Tudo"]].map(function(b){
          return '<button type="button" class="btn btn--p" data-periodo="' + b[0] + '">' + b[1] + "</button>";
        }).join("") +
      "</div>" +
    "</div>";
}

const ordemNome = function(a, b){
  return (a === "sem equipe") - (b === "sem equipe") || a.localeCompare(b, "pt-BR");
};
function n(o){ return Object.keys(o).length; }
function porDia(q, dias){ return dias ? nf(q / dias, 1) : "—"; }


function producaoPeriodo(){
  const P = {};
  for(const s of ORDEM) P[s] = producaoPorEquipe(aps, est.periodoDe, est.periodoAte, s);
  const unicas = function(p){ const s = {}; p.trechos.forEach(function(t){ s[t.id] = 1; }); return n(s); };
  const cartao = function(s){
    const p = P[s];
    return '<div class="alv-rel__cartao alv-rel--' + s + '">' +
      '<div class="alv-rel__cartao-r"><i></i>' + NOME[s] + " no período</div>" +
      '<div class="alv-rel__cartao-v">' + nf(p.m2Total) + " <small>" + SERVICOS[s].unidade + "</small></div>" +
      '<div class="alv-rel__cartao-s">' + unicas(p) + " paredes · " + p.diasTotais + " dias · " +
        porDia(p.m2Total, p.diasTotais) + " " + SERVICOS[s].unidade + "/dia</div>" +
    "</div>";
  };
  const nomes = Object.keys(Object.assign.apply(null, [{}].concat(ORDEM.map(function(s){ return P[s].equipes; })))).sort(ordemNome);
  const linha = function(g, un){
    if(!g) return "<td>—</td><td></td><td></td><td></td>";
    const d = n(g.dias);
    return "<td>" + nf(g.m2) + " " + un + "</td><td>" + n(g.pecas) + "</td><td>" + d + "</td><td>" + porDia(g.m2, d) + "</td>";
  };
  const tab = nomes.length
    ? '<div class="alv-tabela-rolante"><table class="alv-tabela alv-rel__tab"><thead>' +
        cabServicos("Profissional", function(s){
          const un = SERVICOS[s].unidade;
          return [un, "Paredes", "Dias", un + "/dia"];
        }) +
      "</thead><tbody>" +
      nomes.map(function(k){
        return "<tr><td>" + esc(k) + "</td>" +
          ORDEM.map(function(s){ return linha(P[s].equipes[k], SERVICOS[s].unidade); }).join("") + "</tr>";
      }).join("") +
      "</tbody><tfoot><tr><td>Total</td>" +
        ORDEM.map(function(s){
          const p = P[s];
          return "<td>" + nf(p.m2Total) + " " + SERVICOS[s].unidade + "</td><td>" + unicas(p) + "</td><td>" +
                 p.diasTotais + "</td><td>" + porDia(p.m2Total, p.diasTotais) + "</td>";
        }).join("") +
      "</tr></tfoot></table></div>"
    : '<div class="vazio">Nenhuma execução lançada neste período.</div>';
  return '<div class="alv-rel__cartoes alv-rel__cartoes--2">' + ORDEM.map(cartao).join("") + "</div>" + tab;
}

/* ---------- por pavimento, cada profissional ---------- */
function porPavimento(pavs){
  const r = producaoPorPavimento(aps, est.periodoDe, est.periodoAte);
  const blocos = pavs.slice().reverse().filter(function(p){ return r[p.c]; }).map(function(p){
    const P = r[p.c];
    const cel = function(q, un){
      const d = n(q.dias);
      return q.qtd > 0 || n(q.pecas)
        ? "<td>" + nf(q.qtd) + " " + un + "</td><td>" + n(q.pecas) + "</td><td>" + d + "</td>"
        : "<td>—</td><td></td><td></td>";
    };
    const todos = function(g){
      return ORDEM.map(function(s){ return cel(g[s], SERVICOS[s].unidade); }).join("");
    };
    return '<div class="alv-rel__pav">' +
      "<h4>" + esc(p.n) + "</h4>" +
      '<div class="alv-tabela-rolante"><table class="alv-tabela alv-rel__tab"><thead>' +
        cabServicos("Profissional", function(s){ return [SERVICOS[s].unidade, "Paredes", "Dias"]; }) +
        "</thead><tbody>" +
        Object.keys(P.equipes).sort(ordemNome).map(function(k){
          return "<tr><td>" + esc(k) + "</td>" + todos(P.equipes[k]) + "</tr>";
        }).join("") +
        "</tbody><tfoot><tr><td>Total " + esc(p.n) + "</td>" + todos(P.total) +
      "</tr></tfoot></table></div></div>";
  });
  return blocos.length ? blocos.join("") : '<div class="vazio">Nenhuma execução lançada neste período.</div>';
}

function agora(){
  const d = new Date();
  return hojeISO().split("-").reverse().join("/") + " " +
         String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

export function desenharRelatorio(){
  const el = $("#alvRelatorioTela");
  if(!el) return;
  const { pavs, obra } = dadosRelatorio();
  garantirLancamentos();
  const temAps = aps !== null && !erroLeitura;
  const datas = temAps ? datasPorPavimento(aps) : null;
  /* uma passada só cobre todos os apartamentos de todos os
     pavimentos; as linhas abertas leem daqui */
  const datasAp = temAps ? datasPorApartamento(aps) : null;
  const espera = !est.conectado ? '<div class="vazio">Entre na obra para ver as datas e a produção.</div>'
    : erroLeitura ? '<div class="vazio">Não foi possível ler os lançamentos: ' + esc(erroLeitura) + "</div>"
    : '<div class="alv-msg">Carregando lançamentos…</div>';
  const notaFora = [];
  if(obra.faixa.fora.length) notaFora.push("faixa de " + obra.faixa.fora.join(", "));
  if(obra.marcacao.fora.length) notaFora.push("marcação de " + obra.marcacao.fora.join(", "));
  if(obra.elevacao.fora.length) notaFora.push("levante de " + obra.elevacao.fora.join(", "));

  el.innerHTML =
    '<div class="alv-rel">' +
      '<div class="alv-rel__topo">' +
        '<div><h2>Relatório de execução — executado × total</h2>' +
          '<div class="alv-rel__sub">Alvenaria de vedação · Villa Ninita · Poço da Panela · Rio Ave · ' +
          "emitido em " + agora() + (est.conectado ? "" : " · <b>sem conexão: apontamentos não carregados</b>") +
        "</div></div>" +
        '<div class="alv-rel__botoes">' +
          '<button type="button" class="btn btn--p alv-rel__imprimir" id="alvRelExportar">Exportar planilha (.xlsx)</button>' +
          '<button type="button" class="btn btn--marca alv-rel__imprimir" id="alvRelImprimir">Imprimir / salvar PDF</button>' +
          '<span class="alv-msg alv-rel__imprimir" id="alvRelExpMsg" role="status"></span>' +
        "</div>" +
      "</div>" +

      "<section><h3>Obra — avanço acumulado</h3>" + cartoes(obra) + "</section>" +

      '<section class="alv-rel__quebra"><h3>Esquema do prédio — o que já foi feito e desde quando</h3>' +
        '<div class="alv-rel__predios">' + ORDEM.map(function(s){ return predio(pavs, s, datas); }).join("") + "</div>" +
      "</section>" +

      '<section class="alv-rel__quebra"><h3>Por torre — início, último lançamento e término</h3>' +
        (temAps ? tabelaTorres(pavs, datasPorTorre(aps)) : espera) + "</section>" +

      '<section class="alv-rel__quebra"><h3>Início e término por pavimento e apartamento</h3>' +
        (temAps ? tabelaDatas(pavs, datas, datasAp) : espera) + "</section>" +

      '<section class="alv-rel__quebra"><h3>Percentual executado por pavimento</h3>' + grafico(pavs) + "</section>" +

      '<section class="alv-rel__quebra"><h3>Números</h3>' + tabela(pavs, obra) + "</section>" +

      '<section class="alv-rel__quebra alv-rel__novapag"><h3>Produção no período — ' + esc(rotuloPeriodo()) + "</h3>" +
        controlesPeriodo() + (temAps ? producaoPeriodo() : espera) + "</section>" +

      '<section><h3>Por pavimento e profissional — ' + esc(rotuloPeriodo()) + "</h3>" +
        (temAps ? porPavimento(pavs) : espera) + "</section>" +

      '<p class="alv-rel__nota">' +
        "Faixa e marcação em ML (metro linear) e levante em m², pelo último apontamento de cada parede. " +
        "Cada serviço é medido separado, sem total combinado. " +
        "Início = 1º apontamento do serviço no pavimento; término = último apontamento, quando o pavimento chega a 100%; " +
        "dias de trabalho: segunda a sexta, sem feriados nacionais, de Pernambuco e de Recife. A produção do período credita a cada profissional o avanço que ele fez em cada parede; " +
        "paredes e dias do total não repetem a mesma parede nem o mesmo dia. " +
        "* Pavimento sem quantitativo no serviço: percentual pela média das paredes" +
        (notaFora.length ? " — fica fora do total em ML/m² da obra (" + esc(notaFora.join("; ")) + ")." : ".") +
      "</p>" +
    "</div>";
}

export function imprimirRelatorio(){
  desenharRelatorio();
  window.print();
}
