#!/bin/sh
# ------------------------------------------------------------
# Grava assets/versao.json: o carimbo de versão e a lista de
# módulos JS que o carregador do index.html versiona.
#
# Rodar ANTES de cada commit que vai para o ar:
#   sh scripts/versao.sh
# Sem isso o site continua funcionando, só que quem abriu a página
# nos últimos 10 minutos pode ver a versão anterior até recarregar.
# ------------------------------------------------------------
cd "$(git rev-parse --show-toplevel)" || exit 1
v=$(date +%Y%m%d-%H%M%S)
{
  printf '{\n  "v": "%s",\n  "modulos": [\n' "$v"
  git ls-files --cached --others --exclude-standard -- 'assets/js/*.js' 'assets/js/**/*.js' config.js \
    | sort -u | sed 's/.*/    "&"/' | sed '$!s/$/,/'
  printf '  ]\n}\n'
} > assets/versao.json
echo "assets/versao.json -> $v"
