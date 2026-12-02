import { $, esc } from "../ui.js";
import { SERVICOS, est, hojeISO, nf, percentual, previsto, temPrevisto } from "./modelo.js";

/* ------------------------------------------------------------
   RELATÓRIO — executado × total

   Três esquemas verticais do prédio (Marcação, Levante, Total),
   cada pavimento uma faixa preenchida até o % executado, e um
   gráfico de colunas com o % de cada pavimento nos três.
   Sai na tela e, pelo botão, em A4 (imprimir / salvar PDF).

   Como cada número é calculado:
   - Marcação e Levante: executado ÷ previsto na unidade do
     serviço (m e m²), somando as paredes do pavimento.
   - Pavimento sem quantitativo no serviço (semienterrado,
     academia, levante da cobertura): média do % das paredes,
     marcado com * — não entra no total em m/m² da obra.
   - Total: média simples de Marcação e Levante. Onde só um dos
     dois existe, vale ele.
   ------------------------------------------------------------ */

const ORDEM = ["marcacao", "elevacao", "total"];
const NOME = { marcacao: "Marcação", elevacao: "Levante", total: "Total" };

function calcularPavimento(p){
  const lista = est.porPavimento[p.c] || [];
  const r = { c: p.c, n: p.n, paredes: lista.length };
  for(const s of ["marcacao", "elevacao"]){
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
  const m = r.marcacao, e = r.elevacao;
  const partes = [m, e].filter(Boolean);
  r.total = partes.length
    ? { pct: partes.reduce(function(a, x){ return a + x.pct; }, 0) / partes.length,
        porParedes: partes.some(function(x){ return x.porParedes; }) }
    : null;
  return r;
}

export function dadosRelatorio(){
  const pavs = est.pavimentos.map(calcularPavimento);
  const obra = {};
  for(const s of ["marcacao", "elevacao"]){
    let tot = 0, exe = 0; const fora = [];
    for(const r of pavs){
      if(!r[s]) continue;
      if(r[s].porParedes){ fora.push(r.n); continue; }
      tot += r[s].tot; exe += r[s].exe;
    }
    obra[s] = { pct: tot > 0 ? exe / tot * 100 : 0, exe: exe, tot: tot, fora: fora };
  }
  obra.total = { pct: (obra.marcacao.pct + obra.elevacao.pct) / 2 };
  return { pavs: pavs, obra: obra };
}

function pc(v){ return nf(v, 1) + "%"; }

/* ---------- peças do relatório ---------- */

function cartoes(obra){
  return '<div class="alv-rel__cartoes">' + ORDEM.map(function(s){
    const o = obra[s];
    const sub = s === "total"
      ? "média de marcação e levante"
      : nf(o.exe) + " de " + nf(o.tot) + " " + SERVICOS[s].unidade;
    return '<div class="alv-rel__cartao alv-rel--' + s + '">' +
      '<div class="alv-rel__cartao-r"><i></i>' + NOME[s] + "</div>" +
      '<div class="alv-rel__cartao-v">' + pc(o.pct) + "</div>" +
      '<div class="alv-rel__barra"><b style="width:' + Math.min(100, o.pct).toFixed(2) + '%"></b></div>' +
      '<div class="alv-rel__cartao-s">' + esc(sub) + "</div>" +
    "</div>";
  }).join("") + "</div>";
}

/* um prédio: cobertura em cima, semienterrado embaixo */
function predio(pavs, s){
  const andares = pavs.slice().reverse().map(function(r){
    const d = r[s];
    if(!d) return "";
    const pct = Math.max(0, Math.min(100, d.pct));
    const qtd = (s !== "total" && !d.porParedes)
      ? nf(d.exe) + " de " + nf(d.tot) + " " + SERVICOS[s].unidade
      : (d.porParedes ? "por paredes (sem quantitativo)" : "");
    return '<div class="alv-rel__andar' + (pct >= 100 ? " cheio" : "") + '" title="' +
        esc(r.n + " · " + NOME[s] + ": " + pc(d.pct) + (qtd ? " · " + qtd : "")) + '">' +
      '<span class="alv-rel__andar-n">' + esc(r.n) + "</span>" +
      '<span class="alv-rel__andar-f"><b style="width:' + pct.toFixed(2) + '%"></b>' +
        '<em>' + pc(d.pct) + (d.porParedes ? "*" : "") + "</em></span>" +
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
  const larg = Math.min(16, (grupo - 10) / 3);
  const y = function(v){ return mT + h - h * Math.max(0, Math.min(100, v)) / 100; };
  let svg = "";
  for(const t of [0, 25, 50, 75, 100]){
    svg += '<line class="g" x1="' + mE + '" x2="' + (L - mD) + '" y1="' + y(t) + '" y2="' + y(t) + '"/>' +
           '<text class="ey" x="' + (mE - 6) + '" y="' + (y(t) + 3.5) + '">' + t + "%</text>";
  }
  pavs.forEach(function(r, i){
    const x0 = mE + grupo * i + (grupo - (larg * 3 + 4)) / 2;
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

function tabela(pavs, obra){
  const cel = function(d, s){
    if(!d) return "<td>—</td>";
    const q = (s !== "total" && !d.porParedes) ? '<small>' + nf(d.exe) + " / " + nf(d.tot) + "</small>" : "";
    return "<td>" + pc(d.pct) + (d.porParedes ? "*" : "") + q + "</td>";
  };
  return '<div class="alv-tabela-rolante"><table class="alv-tabela alv-rel__tab"><thead><tr>' +
      "<th>Pavimento</th><th>Paredes</th><th>Marcação <small>(ML)</small></th>" +
      "<th>Levante <small>(m²)</small></th><th>Total</th></tr></thead><tbody>" +
    pavs.slice().reverse().map(function(r){
      return "<tr><td>" + esc(r.n) + "</td><td>" + r.paredes + "</td>" +
             cel(r.marcacao, "marcacao") + cel(r.elevacao, "elevacao") + cel(r.total, "total") + "</tr>";
    }).join("") +
    '</tbody><tfoot><tr><td>Obra</td><td>' + pavs.reduce(function(a, r){ return a + r.paredes; }, 0) + "</td>" +
      cel(obra.marcacao, "marcacao") + cel(obra.elevacao, "elevacao") +
      "<td>" + pc(obra.total.pct) + "</td></tr></tfoot></table></div>";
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
  const notaFora = [];
  if(obra.marcacao.fora.length) notaFora.push("marcação de " + obra.marcacao.fora.join(", "));
  if(obra.elevacao.fora.length) notaFora.push("levante de " + obra.elevacao.fora.join(", "));

  el.innerHTML =
    '<div class="alv-rel">' +
      '<div class="alv-rel__topo">' +
        '<div><h2>Relatório de execução — executado × total</h2>' +
          '<div class="alv-rel__sub">Alvenaria de vedação · Villa Ninita · Poço da Panela · Rio Ave · ' +
          "emitido em " + agora() + (est.conectado ? "" : " · <b>sem conexão: apontamentos não carregados</b>") +
        "</div></div>" +
        '<button type="button" class="btn btn--marca alv-rel__imprimir" id="alvRelImprimir">Imprimir / salvar PDF</button>' +
      "</div>" +

      "<section><h3>Obra</h3>" + cartoes(obra) + "</section>" +

      '<section class="alv-rel__quebra"><h3>Esquema do prédio — o que já foi feito</h3>' +
        '<div class="alv-rel__predios">' + ORDEM.map(function(s){ return predio(pavs, s); }).join("") + "</div>" +
      "</section>" +

      '<section class="alv-rel__quebra"><h3>Percentual executado por pavimento</h3>' + grafico(pavs) + "</section>" +

      '<section class="alv-rel__quebra"><h3>Números</h3>' + tabela(pavs, obra) + "</section>" +

      '<p class="alv-rel__nota">' +
        "Marcação em ML (metro linear) e levante em m², pelo último apontamento de cada parede. " +
        "Total = média simples de marcação e levante. " +
        "* Pavimento sem quantitativo no serviço: percentual pela média das paredes" +
        (notaFora.length ? " — fica fora do total em ML/m² da obra (" + esc(notaFora.join("; ")) + ")." : ".") +
      "</p>" +
    "</div>";
}

export function imprimirRelatorio(){
  desenharRelatorio();
  window.print();
}
