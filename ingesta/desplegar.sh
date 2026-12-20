#!/bin/sh
# Despliega la ingesta diaria y la llave del mapa (ingesta/plantilla.yaml),
# apuntando al backend del entorno production de Amplify Gen 3.
#
#   sh ingesta/desplegar.sh
#
# La primera vez, antes: la llave de Global Forest Watch en Parameter Store
# (SecureString, /kanan/GFW_API_KEY). Ver scripts/gfw-llave.sh.
# Y la llave privada de las notificaciones del navegador (SecureString,
# /kanan/VAPID_PRIVADA); la pública está en compartido/notificaciones.ts.
#
# CORREO_ALERTAS=tu@correo sh ingesta/desplegar.sh cambia el correo que recibe
# el aviso cuando la ingesta falla. Sin la variable se queda el que ya estaba.
# El correo no se guarda en el repo.
set -eu
cd "$(dirname "$0")/.."
export AWS_REGION=us-east-1 AWS_AMPLIFY_TELEMETRY=0
PILA=kanan-ingesta
SALIDA=.salida/ingesta

# La rama del backend de producción: debe haber exactamente una.
RAMA=$(aws amplifygen3 branch list --env production --output json |
  python3 -c "import json,sys; b=json.load(sys.stdin)['branches']; assert len(b)==1, f'{len(b)} ramas en production'; print(b[0]['BranchName'])")
DATOS=$(aws amplifygen3 branch get --name "$RAMA" --env production --output json)
URL=$(echo "$DATOS" | python3 -c "import json,sys; print(json.load(sys.stdin)['Backend']['Url'])")
ARN=$(echo "$DATOS" | python3 -c "import json,sys; print(json.load(sys.stdin)['BranchArn'])")
# Las URLs de production y preview: las que pueden usar la llave del mapa.
SITIOS=$(aws amplifygen3 app get --app kanan-luum --output json |
  python3 -c "import json,sys; print(','.join(e['url'] + '/*' for e in json.load(sys.stdin)['Environments'] if e['url'].startswith('https://')))")
echo "Backend: $URL"
echo "Sitios:  $SITIOS"

rm -rf "$SALIDA" && mkdir -p "$SALIDA"
npx esbuild ingesta/handler.ts --bundle --platform=node --target=node22 \
  --format=esm --outfile="$SALIDA/index.mjs" --log-level=warning \
  --banner:js="import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"
(cd "$SALIDA" && zip -q -r ingesta.zip index.mjs)

aws cloudformation deploy --stack-name "$PILA" \
  --template-file ingesta/plantilla.yaml --capabilities CAPABILITY_IAM \
  --no-fail-on-empty-changeset \
  --parameter-overrides "BackendUrl=$URL" "BranchArn=$ARN" \
  "SitiosMapa=$SITIOS,http://localhost:5173/*,http://localhost:5174/*" \
  ${CORREO_ALERTAS:+"CorreoAlertas=$CORREO_ALERTAS"}

aws lambda update-function-code --function-name kanan-ingesta-diaria \
  --zip-file "fileb://$SALIDA/ingesta.zip" --query LastModified --output text
aws lambda wait function-updated --function-name kanan-ingesta-diaria
echo "Listo. Probar a mano:"
echo "  aws lambda invoke --function-name kanan-ingesta-diaria --cli-binary-format raw-in-base64-out --payload '{\"detail\":{\"fecha\":\"2026-06-01\"}}' /dev/stdout"
