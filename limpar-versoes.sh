#!/usr/bin/env bash
# Apaga daqui os instaladores das versões anteriores. Roda depois de publicar (publicar.yml).
# Só apaga com a versão atual no ar e com uma cópia idêntica (mesmo SHA-256) guardada no repositório do código.
# As tags ficam. SIMULAR=1 só mostra o que faria.
set -euo pipefail
sha() { gh api "repos/$1/releases/tags/$2" --jq '.assets[]|select(.name=="TelecelBothSetup.exe" and .state=="uploaded")|.digest' 2>/dev/null || true; }
copia() { GH_TOKEN="${CHAVE:-$GH_TOKEN}" sha "$CODIGO" "$1"; }

atual="$(gh api "repos/$GITHUB_REPOSITORY/releases/latest" --jq .tag_name)"
[ "$atual" = "$TAG" ] || { echo "::error::A mais nova no ar é $atual, e não $TAG. Nada foi apagado."; exit 1; }
novo="$(sha "$GITHUB_REPOSITORY" "$TAG")"
[[ "$novo" == sha256:* && "$novo" == "$(copia "$TAG")" ]] || { echo "::error::O instalador da $TAG não confere. Nada foi apagado."; exit 1; }
curl -fsSL -r 0-1023 -o /dev/null "https://github.com/$GITHUB_REPOSITORY/releases/latest/download/TelecelBothSetup.exe" || { echo "::error::O link de instalação não responde. Nada foi apagado."; exit 1; }

for tag in $(gh api --paginate "repos/$GITHUB_REPOSITORY/releases?per_page=100" --jq '.[]|select(.draft|not)|.tag_name'); do
  [ "$tag" != "$TAG" ] || continue
  antigo="$(sha "$GITHUB_REPOSITORY" "$tag")"
  if [[ "$antigo" != sha256:* || "$antigo" != "$(copia "$tag")" ]]; then
    echo "::warning::$tag mantida: sem cópia idêntica no repositório do código."
  elif [ -n "${SIMULAR:-}" ]; then
    echo "$tag seria apagada."
  else
    gh release delete "$tag" -R "$GITHUB_REPOSITORY" --yes && echo "$tag apagada."
  fi
done
