#!/usr/bin/env bash
# Crée une clé pour le connecteur Claude (docs/connecteur.md). macOS.
# Rien n'est écrit sur le disque ni affiché : la clé passe par le presse-papiers,
# et seule son empreinte va dans la base.
set -euo pipefail
CLE="wkr_$(openssl rand -hex 32)"
EMPREINTE=$(printf %s "$CLE" | shasum -a 256 | cut -d' ' -f1)
printf "insert into private.connector_keys (name, key_hash) values ('Claude', '\\\\x%s');" "$EMPREINTE" | pbcopy
read -rp "1. SQL copié. Le coller et l'exécuter dans l'éditeur SQL Supabase, puis Entrée. "
printf %s "$CLE" | pbcopy
read -rp "2. Clé copiée. La coller dans Claude, puis Entrée pour vider le presse-papiers. "
pbcopy < /dev/null
