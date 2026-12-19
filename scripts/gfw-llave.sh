#!/usr/bin/env bash
# Saca una llave de la API de Global Forest Watch (gratis, dura un año).
#
# Antes: crea tu cuenta (una sola vez) con
#   curl -X POST https://data-api.globalforestwatch.org/auth/sign-up \
#     -H 'Content-Type: application/json' -d '{"name":"Tu nombre","email":"tu@correo"}'
# y pon tu contraseña con la liga que te llega por correo.
#
# Luego corre este script en tu propia terminal: pide correo y contraseña sin
# mostrarlos ni guardarlos, y solo imprime la llave. Guárdala cifrada en
# Parameter Store, donde la lee la ingesta (ingesta/plantilla.yaml):
#   aws ssm put-parameter --name /kanan/GFW_API_KEY --type SecureString \
#     --overwrite --value "<la llave>"
set -euo pipefail
API=https://data-api.globalforestwatch.org

read -rp 'Correo de tu cuenta de GFW: ' correo
read -rsp 'Contraseña: ' clave
echo

token=$(curl -sf -X POST "$API/auth/token" \
  --data-urlencode "username=$correo" --data-urlencode "password=$clave" |
  python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["access_token"])')
unset clave

# Alias distinto cada vez: GFW no deja repetirlo.
alias="kanan-luum-$(date +%Y%m%d%H%M)"
respuesta=$(curl -s -X POST "$API/auth/apikey" \
  -H "Authorization: Bearer $token" -H 'Content-Type: application/json' \
  -d "{\"alias\":\"$alias\",\"organization\":\"Kanan Luum\",\"email\":\"$correo\",\"domains\":[]}")
python3 -c '
import json, sys
r = json.loads(sys.argv[1] or "{}")
d = r.get("data")
if isinstance(d, dict) and d.get("api_key"):
    print("Tu llave:", d["api_key"])
else:
    print("GFW no dio la llave. Respondió:", sys.argv[1] or "(nada)")
    sys.exit(1)
' "$respuesta"
