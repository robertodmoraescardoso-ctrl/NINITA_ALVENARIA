import { $, esc } from "../ui.js";
import { campoEquipe, valorEquipe } from "./ficha.js";
import { gravarApontamento } from "./nuvem.js";
import { ANTERIOR, SERVICOS, dataCurta, diasDoIntervalo, emMetros, est, hojeISO, nf, percentual,
         periodoCurto, previsto, temPrevisto } from "./modelo.js";

/* ------------------------------------------------------------
   IMPORTAR APONTAMENTOS

   Entrada em lote a partir de uma tabela colada: a leitura do
   vídeo da ronda volta como texto, você confere na tela, escolhe
   a equipe e grava. Cada linha vira um apontamento igual ao que a
   ficha grava, no mesmo histórico — não existe caminho paralelo.

   O FORMATO (cabeçalho obrigatório, colunas em qualquer ordem,
   separador tabulação, ponto e vírgula ou vírgula):

     pavimento  parede  servico  percentual  inicio  fim  confianca  equipe  observacao

   · pavimento   código (TE, TP01…) ou o nome do andar ("Térreo")
   · parede      PR045 ou SH012
   · servico     faixa, marcacao ou elevacao (levante também serve)
   · percentual  0 a 100; aceita "80%" e vírgula decimal
   · inicio/fim  AAAA-MM-DD ou DD/MM/AAAA; sem fim, vale o início;
                 sem nenhum dos dois, vale hoje
   · confianca   alta, media ou baixa — baixa entra desmarcada e
                 só grava depois de você conferir (opcional)
   · equipe      só se a linha tiver equipe diferente da escolhida
                 na tela (opcional)
   · observacao  vai junto no lançamento (opcional)

   NADA É GRAVADO SEM CONFERÊNCIA. A tela mostra, linha a linha, o
   que a parede tem hoje e o que o lançamento vai fazer com ela.
   ------------------------------------------------------------ */

/* o que foi colado e analisado, à espera da gravação */
let linhas = [];
let analisado = false;

export function limparImportacao(){ linhas = []; analisado = false; }

/* ---------- normalização do que vem colado ---------- */

function semAcento(t){
  return String(t == null ? "" : t).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}
function chave(t){ return semAcento(t).trim().toLowerCase().replace(/[^a-z0-9]/g, ""); }

/* tabulação, ponto e vírgula ou vírgula — o que aparecer primeiro
   na linha de cabeçalho manda */
function separadorDe(linha){
  if(linha.indexOf("\t") !== -1) return "\t";
  if(linha.indexOf(";") !== -1) return ";";
  return ",";
}

const COLUNAS = {
  pavimento: ["pavimento", "pav", "andar"],
  parede: ["parede", "peca", "codigo", "pr"],
  servico: ["servico", "etapa"],
  percentual: ["percentual", "pct", "porcento", "executado"],
  inicio: ["inicio", "datainicio", "de", "comeco"],
  fim: ["fim", "data", "datafim", "ate", "termino"],
  confianca: ["confianca", "conf"],
  equipe: ["equipe", "quemexecutou"],
  observacao: ["observacao", "obs", "nota"]
};
const ORDEM_SEM_CABECALHO = ["pavimento", "parede", "servico", "percentual", "inicio", "fim", "confianca", "equipe", "observacao"];

function mapaDeColunas(celulas){
  const mapa = {};
  let achou = 0;
  celulas.forEach(function(c, i){
    const k = chave(c);
    for(const campo in COLUNAS){
      if(COLUNAS[campo].indexOf(k) !== -1 && mapa[campo] === undefined){ mapa[campo] = i; achou++; }
    }
  });
  /* só é cabeçalho se trouxer a parede e mais alguma coisa */
  return (mapa.parede !== undefined && achou >= 2) ? mapa : null;
}

/* pavimento pelo código (TE, TP01) ou pelo nome do andar */
function acharPavimento(t){
  const v = chave(t);
  if(!v) return null;
  for(const p of est.pavimentos){ if(chave(p.c) === v) return p.c; }
  for(const p of est.pavimentos){ if(chave(p.n) === v) return p.c; }
  /* "1 tipo", "1o tipo", "tipo 1" → TP01 */
  const n = v.match(/^(?:tipo)?(\d{1,2})(?:o|a)?(?:tipo)?$/);
  if(n){
    const alvo = "tp" + String(Number(n[1])).padStart(2, "0");
    for(const p of est.pavimentos){ if(chave(p.c) === alvo) return p.c; }
  }
  return null;
}

const APELIDO_SERVICO = { levante: "elevacao", elevacao: "elevacao", elevar: "elevacao",
                          marcacao: "marcacao", marcar: "marcacao", primeirafiada: "marcacao",
                          faixa: "faixa" };
function acharServico(t){
  const v = chave(t);
  return APELIDO_SERVICO[v] || (SERVICOS[v] ? v : null);
}

function acharData(t){
  const v = String(t || "").trim();
  if(!v) return "";
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(m) return v;
  m = v.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if(m){
    const ano = m[3] ? (m[3].length === 2 ? "20" + m[3] : m[3]) : String(new Date().getFullYear());
    return ano + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0");
  }
  return null;   /* veio escrito, mas não é data */
}

function acharPercentual(t){
  const v = String(t == null ? "" : t).replace("%", "").replace(",", ".").trim();
  if(!v) return null;
  const n = Number(v);
  if(isNaN(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n)));
}

const CONF = { alta: "alta", media: "media", baixa: "baixa", "": "" };

/* ---------- análise ---------- */

export function analisarImportacao(){
  const campo = $("#alvImpTexto");
  const texto = (campo && campo.value) || "";
  linhas = [];
  analisado = true;

  const cruas = texto.split(/\r?\n/).map(function(l){ return l.trim(); }).filter(Boolean);
  if(!cruas.length){ desenharImportar(); return; }

  const sep = separadorDe(cruas[0]);
  const parte = function(l){ return l.split(sep).map(function(c){ return c.trim().replace(/^"|"$/g, ""); }); };
  let mapa = mapaDeColunas(parte(cruas[0]));
  let inicio = 0;
  if(mapa){ inicio = 1; }
  else { mapa = {}; ORDEM_SEM_CABECALHO.forEach(function(c, i){ mapa[c] = i; }); }

  const hoje = hojeISO();
  for(let i = inicio; i < cruas.length; i++){
    const c = parte(cruas[i]);
    const pega = function(campo){ return mapa[campo] === undefined ? "" : (c[mapa[campo]] || ""); };
    const r = { n: i + 1, bruto: cruas[i], erros: [], avisos: [], marcada: false,
                obs: pega("observacao"), equipe: pega("equipe").trim() };

    /* parede e pavimento: juntos são a peça do catálogo */
    const cod = String(pega("parede")).trim().toUpperCase().replace(/\s+/g, "");
    r.codigo = cod;
    r.pav = acharPavimento(pega("pavimento"));
    if(!cod) r.erros.push("sem código de parede");
    if(!r.pav) r.erros.push("pavimento não reconhecido: \"" + pega("pavimento") + "\"");
    r.w = (r.pav && cod) ? est.porId[r.pav + "__" + cod] : null;
    if(r.pav && cod && !r.w) r.erros.push(cod + " não existe no " + (est.pavPorCodigo[r.pav] || {}).n);

    /* serviço */
    r.servico = acharServico(pega("servico"));
    if(!r.servico) r.erros.push("serviço não reconhecido: \"" + pega("servico") + "\"");

    /* percentual */
    r.pct = acharPercentual(pega("percentual"));
    if(r.pct === null) r.erros.push("percentual inválido: \"" + pega("percentual") + "\"");

    /* intervalo */
    const di = acharData(pega("inicio")), df = acharData(pega("fim"));
    if(di === null) r.erros.push("data de início inválida: \"" + pega("inicio") + "\"");
    if(df === null) r.erros.push("data de fim inválida: \"" + pega("fim") + "\"");
    r.fim = df || di || hoje;
    r.ini = di || r.fim;
    if(r.ini && r.fim && r.ini > r.fim) r.erros.push("o começo está depois do término");
    if(r.fim > hoje) r.avisos.push("data no futuro");

    /* confiança */
    const cf = chave(pega("confianca"));
    r.conf = CONF[cf] !== undefined ? CONF[cf] : "";
    if(cf && CONF[cf] === undefined) r.avisos.push("confiança \"" + pega("confianca") + "\" não reconhecida");

    /* o que a peça tem hoje, para a conferência valer alguma coisa */
    if(r.w && r.servico){
      r.atual = percentual(r.w, r.servico);
      if(r.pct !== null && r.pct < r.atual) r.avisos.push("abaixa de " + r.atual + "% para " + r.pct + "% (correção)");
      if(r.pct !== null && r.pct === r.atual) r.avisos.push("já está em " + r.atual + "%");
      const antes = ANTERIOR[r.servico];
      if(antes && r.pct > 0 && percentual(r.w, antes) <= 0)
        r.avisos.push("sem " + SERVICOS[antes].nome.toLowerCase() + " lançada");
      r.qtd = temPrevisto(r.w, r.servico) && r.pct !== null
        ? Math.round(previsto(r.w, r.servico) * r.pct) / 100 : null;
    }

    /* duplicada no próprio colado: a última venceria sem aviso */
    for(const a of linhas){
      if(a.pav === r.pav && a.codigo === r.codigo && a.servico === r.servico && !a.erros.length)
        r.avisos.push("repetida na linha " + a.n);
    }

    r.marcada = !r.erros.length && r.conf !== "baixa";
    linhas.push(r);
  }
  desenharImportar();
}

export function marcarLinha(n){
  const r = linhas.find(function(x){ return String(x.n) === String(n); });
  if(r && !r.erros.length){ r.marcada = !r.marcada; desenharImportar(); }
}
export function marcarTodasLinhas(){
  const faltam = linhas.some(function(r){ return !r.erros.length && !r.marcada; });
  linhas.forEach(function(r){ if(!r.erros.length) r.marcada = faltam; });
  desenharImportar();
}

/* ---------- tela ---------- */

const SELO = { alta: ["ok", "alta"], media: ["andamento", "média"], baixa: ["atraso", "baixa"] };

/* A tela é montada uma vez e depois só o resultado é refeito: a
   repintura acontece a cada clique do app e não pode apagar o que
   você está colando no campo. */
export function desenharImportar(recriar){
  const alvo = $("#alvImportarTela");
  if(!alvo) return;
  if(!est.podeGravar){
    alvo.innerHTML = '<div class="vazio">Seu perfil é de acompanhamento: a importação grava apontamentos e ' +
      "fica disponível para apontador e administrador.</div>";
    return;
  }

  const validas = linhas.filter(function(r){ return !r.erros.length; });
  const marcadas = validas.filter(function(r){ return r.marcada; });
  const comErro = linhas.length - validas.length;

  const campo = $("#alvImpTexto");
  if(campo && !recriar){
    const caixa = $("#alvImpResultado");
    if(caixa) caixa.innerHTML = analisado ? resultado(validas, marcadas, comErro) : "";
    return;
  }
  const texto = campo ? campo.value : "";

  alvo.innerHTML =
    '<h2 class="alv-titulo">Importar apontamentos</h2>' +
    '<div class="alv-msg">Cole a tabela da ronda, confira linha a linha e escolha a equipe. ' +
      "Cada linha vira um lançamento igual ao da ficha, no mesmo histórico. " +
      "Linhas de <b>confiança baixa</b> entram desmarcadas: elas são as que a leitura não fechou sozinha.</div>" +
    '<textarea id="alvImpTexto" class="alv-imp-texto" rows="7" spellcheck="false" ' +
      'placeholder="pavimento&#9;parede&#9;servico&#9;percentual&#9;inicio&#9;fim&#9;confianca&#10;' +
      'TE&#9;PR045&#9;marcacao&#9;100&#9;23/12/2026&#9;23/12/2026&#9;alta"></textarea>' +
    '<div class="alv-imp-acoes">' +
      '<button type="button" class="btn btn--marca" id="alvImpAnalisar">Analisar</button>' +
      '<button type="button" class="btn btn--p" id="alvImpLimpar">Limpar</button>' +
      '<span class="alv-msg" id="alvImpMsg" role="status"></span>' +
    "</div>" +
    '<div id="alvImpResultado">' + (analisado ? resultado(validas, marcadas, comErro) : "") + "</div>" +
    '<details class="alv-notas"><summary>Formato aceito</summary><div class="alv-notas__corpo">' +
      "<ul>" +
        "<li><b>Colunas</b>: pavimento, parede, servico, percentual, inicio, fim e, se quiser, confianca, equipe e observacao. " +
          "A ordem não importa quando vem o cabeçalho; sem cabeçalho, vale essa ordem.</li>" +
        "<li><b>Separador</b>: tabulação (colando direto de planilha), ponto e vírgula ou vírgula.</li>" +
        "<li><b>Pavimento</b>: o código (TE, TP01) ou o nome do andar (Térreo, 1º tipo).</li>" +
        "<li><b>Serviço</b>: faixa, marcacao ou elevacao — levante também é aceito.</li>" +
        "<li><b>Datas</b>: AAAA-MM-DD ou DD/MM/AAAA. Sem fim, vale o início; sem nenhum dos dois, vale hoje.</li>" +
        "<li><b>Equipe</b>: a da tela vale para todas as linhas; a coluna equipe, quando vier preenchida, " +
          "manda naquela linha.</li>" +
      "</ul>" +
    "</div></details>";

  const t = $("#alvImpTexto");
  if(t) t.value = texto;
}

/* deixa no campo só o que ainda não foi gravado */
function sincronizarTexto(){
  const t = $("#alvImpTexto");
  if(t) t.value = linhas.map(function(r){ return r.bruto; }).join("\n");
}

export function limparTela(){
  limparImportacao();
  const t = $("#alvImpTexto");
  if(t) t.value = "";
  desenharImportar();
}

function resultado(validas, marcadas, comErro){
  if(!linhas.length)
    return '<div class="vazio" style="margin-top:14px">Nada para analisar: cole a tabela no campo acima.</div>';

  const cab = "<thead><tr><th></th><th>Parede</th><th>Pavimento</th><th>Serviço</th><th>%</th>" +
              "<th>Período</th><th>Confiança</th><th>O que vai acontecer</th></tr></thead>";

  const corpo = linhas.map(function(r){
    const selo = SELO[r.conf];
    const nomePav = r.pav ? ((est.pavPorCodigo[r.pav] || {}).n || r.pav) : "—";
    const caixa = r.erros.length
      ? '<span class="alv-imp-erro" title="linha com erro">!</span>'
      : '<button type="button" class="alv-imp-caixa" data-impsel="' + r.n + '" aria-pressed="' + r.marcada +
        '" aria-label="Incluir a linha ' + r.n + '">' + (r.marcada ? "✓" : "") + "</button>";

    let efeito;
    if(r.erros.length){
      efeito = '<span class="alv-imp-falha">' + esc(r.erros.join(" · ")) + "</span>";
    } else {
      const q = r.qtd !== null && r.qtd !== undefined
        ? nf(r.qtd) + " " + SERVICOS[r.servico].unidade : "sem quantitativo";
      const dd = diasDoIntervalo(r.ini, r.fim);
      efeito = esc("de " + (r.atual || 0) + "% para " + r.pct + "% · " + q +
                   (dd > 1 ? " · " + dd + " dias" : ""));
      if(r.avisos.length) efeito += '<small class="alv-imp-aviso">' + esc(r.avisos.join(" · ")) + "</small>";
    }

    return '<tr class="' + (r.erros.length ? "alv-imp-l--erro" : (r.marcada ? "" : "alv-imp-l--fora")) + '">' +
      "<td>" + caixa + "</td>" +
      "<td><b>" + esc(r.codigo || "—") + "</b></td>" +
      "<td>" + esc(nomePav) + "</td>" +
      "<td>" + (r.servico ? esc(SERVICOS[r.servico].nome) : "—") + "</td>" +
      "<td>" + (r.pct === null ? "—" : r.pct + "%") + "</td>" +
      "<td>" + esc(r.erros.length ? "—" : periodoCurto(r.ini, r.fim)) + "</td>" +
      "<td>" + (selo ? '<span class="alv-selo ' + selo[0] + '">' + selo[1] + "</span>" : "—") + "</td>" +
      "<td class=\"alv-imp-ef\">" + efeito + "</td>" +
    "</tr>";
  }).join("");

  const semEquipe = marcadas.filter(function(r){ return !r.equipe; }).length;

  return '<div class="alv-imp-resumo">' +
      '<b>' + linhas.length + (linhas.length === 1 ? " linha lida" : " linhas lidas") + "</b> · " +
      marcadas.length + " marcada" + (marcadas.length === 1 ? "" : "s") + " para gravar" +
      (comErro ? ' · <span class="alv-imp-falha">' + comErro + " com erro, fora da gravação</span>" : "") +
      (validas.length ? ' · <button type="button" class="btn btn--p" id="alvImpTodas">' +
        (validas.every(function(r){ return r.marcada; }) ? "Desmarcar todas" : "Marcar todas") + "</button>" : "") +
    "</div>" +
    '<div class="alv-tabela-rolante"><table class="alv-tabela alv-imp-tab">' + cab + "<tbody>" + corpo + "</tbody></table></div>" +
    '<div class="alv-grade" style="margin-top:12px">' +
      campoEquipe("alvImpEquipe", "alvImpEquipeOutra", "", "") +
    "</div>" +
    (semEquipe ? '<div class="alv-lote-aviso">' + semEquipe + " linha" + (semEquipe === 1 ? "" : "s") +
      " sem equipe própria: " + (semEquipe === 1 ? "vai" : "vão") + " com a equipe escolhida aqui. " +
      "Sem escolher nenhuma, o lançamento fica sem equipe e não entra na produção por equipe.</div>" : "") +
    '<button type="button" class="alv-salvar" id="alvImpGravar"' + (marcadas.length ? "" : " disabled") + ">" +
      "Gravar " + marcadas.length + (marcadas.length === 1 ? " apontamento" : " apontamentos") + "</button>" +
    '<div class="alv-msg" id="alvImpGravMsg"></div>';
}

/* ---------- gravação ---------- */

export async function gravarImportacao(botao, aoTerminar){
  const marcadas = linhas.filter(function(r){ return r.marcada && !r.erros.length; });
  const msg = $("#alvImpGravMsg");
  if(!marcadas.length) return;
  const equipeTela = valorEquipe("alvImpEquipe", "alvImpEquipeOutra");

  botao.disabled = true;
  let ok = 0; const falhas = [];
  for(let i = 0; i < marcadas.length; i++){
    const r = marcadas[i];
    if(msg){ msg.className = "alv-msg"; msg.textContent = "Gravando " + (i + 1) + " de " + marcadas.length + "…"; }
    const equipe = r.equipe || equipeTela;
    const qtd = (r.qtd === null || r.qtd === undefined) ? null : r.qtd;
    const area = r.servico === "elevacao" ? qtd : null;
    const metros = emMetros(r.servico) ? qtd : null;
    try{
      await gravarApontamento({ pavimento: r.w.pav, parede: r.w.codigo, servico: r.servico,
                                data_inicio: r.ini, data: r.fim, percentual: r.pct,
                                area_m2: area, metros_m: metros, equipe: equipe,
                                observacao: r.obs || "" });
      est.situacao[r.w.id + "__" + r.servico] = { pavimento: r.w.pav, parede: r.w.codigo, servico: r.servico,
                                                  data_inicio: r.ini, data: r.fim, percentual: r.pct,
                                                  area_m2: area, metros_m: metros, equipe: equipe };
      r.gravada = true;
      ok++;
    }catch(e){
      falhas.push(r.codigo + " (" + ((e && (e.message || e.code)) || "erro") + ")");
    }
  }

  /* o que gravou sai da lista: reapertar o botão não duplica */
  linhas = linhas.filter(function(r){ return !r.gravada; });
  if(!linhas.length) analisado = false;
  if(aoTerminar) aoTerminar();
  sincronizarTexto();
  desenharImportar();
  const m2 = $("#alvImpGravMsg");
  if(m2){
    m2.className = falhas.length ? "alv-msg erro" : "alv-msg";
    m2.innerHTML = ok + (ok === 1 ? " apontamento gravado" : " apontamentos gravados") +
      (falhas.length ? ". Não entraram: " + esc(falhas.join(", ")) + "."
                     : ". As linhas gravadas saíram da lista.");
  }
}
