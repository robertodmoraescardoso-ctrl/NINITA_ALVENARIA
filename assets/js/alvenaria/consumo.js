import { esc } from "../ui.js";
import { lerEstoque } from "./nuvem.js";
import { est, nf, ni, palletsDe, percentual, porPallet, temPallets, todasAsTorres, torreDe } from "./modelo.js";

/* ------------------------------------------------------------
   CONSUMO DO PRÉDIO INTEIRO POR SKU — aba Material

   Assentado = blocos de projeto de cada parede × % de levante do
   último apontamento (a mesma conta do pavimento), somado por torre.
   Enviado líquido = envios − devoluções do almoxarifado (aba
   Estoque). "No andar" = enviado − assentado: o que subiu e ainda
   não virou parede (negativo = falta lançar envio).
   SKU sem número de pallet não passa pelo almoxarifado: "—".
   ------------------------------------------------------------ */

let movs = null, lendo = false, erro = "";

/* lê o estoque uma vez; ao chegar, redesenha a aba */
function garantirEstoque(redesenhar){
  if(movs !== null || lendo || erro) return;
  lendo = true;
  lerEstoque()
    .then(function(r){ movs = r; })
    .catch(function(e){ erro = (e && e.message) || String(e); })
    .then(function(){ lendo = false; if(est.aba === "material" && est.materialEscopo === "predio") redesenhar(); });
}
export function recarregarConsumo(){ movs = null; erro = ""; }

function calcular(){
  const torres = todasAsTorres();
  const previsto = {}, assentado = {}, porTorre = {};
  let semTorre = false;
  for(const w of est.paredes){
    if(!w.sku) continue;
    const f = percentual(w, "elevacao") / 100;
    const t = torreDe(w) || "—";
    if(t === "—") semTorre = true;
    for(const k in w.sku){
      previsto[k] = (previsto[k] || 0) + w.sku[k];
      assentado[k] = (assentado[k] || 0) + w.sku[k] * f;
      const pt = porTorre[k] || (porTorre[k] = {});
      pt[t] = (pt[t] || 0) + w.sku[k] * f;
    }
  }
  /* enviado líquido por SKU, só dos SKUs do almoxarifado */
  const enviado = {};
  const idx = {};
  est.skus.forEach(function(n, i){ idx[n] = i; });
  (movs || []).forEach(function(m){
    if(m.tipo !== "envio" && m.tipo !== "devolucao") return;
    const i = idx[m.sku];
    if(i === undefined || porPallet(i) === null) return;
    enviado[i] = (enviado[i] || 0) + (m.tipo === "envio" ? 1 : -1) * (Number(m.blocos) || 0);
  });
  const ordem = Object.keys(previsto).map(Number).sort(function(a, b){ return a - b; });
  const ehBloco = function(i){ return String(est.skus[i]).indexOf("TELA") !== 0; };
  return { torres: semTorre ? torres.concat(["—"]) : torres, previsto: previsto, assentado: assentado,
           porTorre: porTorre, enviado: enviado, ordem: ordem,
           blocos: ordem.filter(ehBloco), telas: ordem.filter(function(i){ return !ehBloco(i); }) };
}

function ind(numero, rotulo, detalhe){
  return '<div class="ind"><span class="ind__n">' + esc(String(numero)) + "</span>" +
    '<span class="ind__r">' + esc(rotulo) + "</span>" +
    (detalhe ? '<span class="ind__d">' + esc(detalhe) + "</span>" : "") + "</div>";
}

export function htmlConsumoPredio(redesenhar){
  garantirEstoque(redesenhar);
  const c = calcular();
  if(!c.ordem.length){
    return '<h2 class="alv-titulo">Consumo por SKU · prédio inteiro</h2>' +
      '<div class="vazio">Nenhum pavimento tem quantitativo de material publicado.</div>';
  }
  /* sem nenhum envio lançado, "no andar" seria só o assentado com sinal trocado */
  const semEnvio = movs !== null && !(movs || []).some(function(m){ return m.tipo === "envio"; });
  const comEstoque = movs !== null && !semEnvio;
  const comPallet = temPallets();
  const r = function(v){ return Math.round(v || 0); };
  const soma = function(ids, obj){ return ids.reduce(function(s, i){ return s + (obj[i] || 0); }, 0); };
  const somaT = function(ids, t){ return ids.reduce(function(s, i){ return s + ((c.porTorre[i] || {})[t] || 0); }, 0); };
  const doEstoque = function(i){ return porPallet(i) !== null; };

  const celEnviado = function(i){
    if(!doEstoque(i) || !comEstoque) return "<td>—</td><td>—</td>";
    const e = c.enviado[i] || 0, no = e - (c.assentado[i] || 0);
    return "<td>" + ni(r(e)) + "</td>" +
      '<td class="' + (no < -0.5 ? "alv-neg" : "") + '">' + ni(r(no)) + "</td>";
  };
  const linha = function(i){
    const p = c.previsto[i], a = c.assentado[i] || 0;
    const pal = comPallet ? palletsDe(p - r(a), i) : null;
    return "<tr><td>" + esc(est.skus[i]) + "</td><td>" + ni(p) + "</td>" +
      c.torres.map(function(t){ return "<td>" + ni(r((c.porTorre[i] || {})[t])) + "</td>"; }).join("") +
      "<td><b>" + ni(r(a)) + "</b></td><td>" + nf(p > 0 ? a / p * 100 : 0, 1) + "%</td>" +
      celEnviado(i) +
      "<td>" + ni(p - r(a)) + "</td>" +
      (comPallet ? "<td>" + (pal === null ? "—" : ni(pal)) + "</td>" : "") + "</tr>";
  };
  const total = function(rotulo, ids, comEnv){
    const p = soma(ids, c.previsto), a = soma(ids, c.assentado);
    const est_ = ids.filter(doEstoque);
    const e = soma(est_, c.enviado), aEst = soma(est_, c.assentado);
    let pal = 0, algum = false;
    if(comPallet) ids.forEach(function(i){ const x = palletsDe(c.previsto[i] - r(c.assentado[i]), i); if(x !== null){ pal += x; algum = true; } });
    return "<tr><td>" + rotulo + "</td><td>" + ni(p) + "</td>" +
      c.torres.map(function(t){ return "<td>" + ni(r(somaT(ids, t))) + "</td>"; }).join("") +
      "<td>" + ni(r(a)) + "</td><td>" + nf(p > 0 ? a / p * 100 : 0, 1) + "%</td>" +
      (comEnv && comEstoque ? "<td>" + ni(r(e)) + "</td><td>" + ni(r(e - aEst)) + "</td>" : "<td>—</td><td>—</td>") +
      "<td>" + ni(p - r(a)) + "</td>" +
      (comPallet ? "<td>" + (algum ? ni(pal) : "—") + "</td>" : "") + "</tr>";
  };

  const pB = soma(c.blocos, c.previsto), aB = soma(c.blocos, c.assentado);
  const blocosEst = c.blocos.filter(doEstoque);
  const eB = soma(blocosEst, c.enviado), noB = eB - soma(blocosEst, c.assentado);

  const aviso = erro
    ? '<div class="alv-msg erro">O estoque não pôde ser lido: as colunas de envio ficam em branco. <small>' + esc(erro) + "</small></div>"
    : semEnvio
      ? '<div class="alv-msg">Nenhum envio para os andares foi lançado na aba Estoque: as colunas <b>Enviado líquido</b> e ' +
        "<b>No andar</b> ficam em branco até o primeiro envio.</div>"
    : (!comEstoque ? '<div class="alv-msg">Lendo o estoque…</div>' : "");

  return '<h2 class="alv-titulo">Consumo por SKU · prédio inteiro</h2>' +
    '<div class="indicadores" style="margin-bottom:8px">' +
      ind(ni(pB) + " bl", "Blocos de projeto", "todos os pavimentos com quantitativo") +
      ind(ni(r(aB)) + " bl", "Assentado até hoje", nf(pB > 0 ? aB / pB * 100 : 0, 1) + "% do previsto · estimado") +
      ind(comEstoque ? ni(r(eB)) + " bl" : "—", "Enviado do almoxarifado", "envios − devoluções") +
      ind(comEstoque ? ni(r(noB)) + " bl" : "—", "Nos andares", "enviado e ainda não assentado") +
    "</div>" + aviso +
    '<div class="alv-tabela-rolante"><table class="alv-tabela">' +
      "<thead><tr><th>SKU</th><th>Previsto</th>" +
        c.torres.map(function(t){ return "<th>" + (t === "—" ? "Sem torre" : "Torre " + esc(t)) + "</th>"; }).join("") +
        "<th>Assentado</th><th>%</th><th>Enviado líquido</th><th>No andar</th><th>Falta assentar</th>" +
        (comPallet ? "<th>Pallets a assentar</th>" : "") + "</tr></thead><tbody>" +
      c.ordem.map(linha).join("") +
    "</tbody><tfoot>" + total("Blocos", c.blocos, true) + (c.telas.length ? total("Telas", c.telas, false) : "") +
    "</tfoot></table></div>" +
    '<div class="alv-msg">As colunas de torre e <b>Assentado</b> são estimadas: quantidade de projeto × % de levante ' +
      "do último apontamento de cada parede. <b>Enviado líquido</b> vem da aba Estoque (envios − devoluções). " +
      "<b>No andar</b> = enviado − assentado; negativo (vermelho) = levantou mais do que foi enviado, falta lançar envio. " +
      "SKU sem número de pallet (família 19, XVAR, telas) não passa pelo almoxarifado e fica com “—”. " +
      "Pallets a assentar = falta assentar ÷ blocos por pallet, arredondado para cima. " +
      "Sem torre = academia.</div>";
}
