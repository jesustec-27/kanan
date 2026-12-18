import { defineBackend } from '@aws-amplify/backend';
import { Names } from 'aws-cdk-lib';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { CfnAPIKey } from 'aws-cdk-lib/aws-location';
import {
  AwsCustomResource,
  AwsCustomResourcePolicy,
  PhysicalResourceId,
} from 'aws-cdk-lib/custom-resources';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { ingestaDiaria } from './functions/ingesta-diaria/resource';

const backend = defineBackend({
  auth,
  data,
  ingestaDiaria,
});

// Textract y Bedrock no son recursos de Amplify: el permiso va a mano, acotado
// a las operaciones y modelos que la función usa.
backend.ingestaDiaria.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['textract:DetectDocumentText'],
    resources: ['*'],
  }),
);
backend.ingestaDiaria.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['bedrock:InvokeModel'],
    resources: [
      `arn:aws:bedrock:${backend.ingestaDiaria.stack.region}::foundation-model/amazon.nova-micro-v1:0`,
      // Explicación del impacto y preguntas para la MIA (shared/impacto.ts).
      `arn:aws:bedrock:${backend.ingestaDiaria.stack.region}::foundation-model/amazon.nova-lite-v1:0`,
    ],
  }),
);

// Mapa base de Amazon Location (API de mapas v2): no hace falta un recurso de
// mapa, solo una llave que el navegador manda con cada mosaico. La llave es
// pública por diseño; la protege la lista de sitios que la pueden usar.
const geoStack = backend.createStack('MapaStack');
const llaveMapa = new CfnAPIKey(geoStack, 'LlaveMapa', {
  // El nombre es único por cuenta: sandbox y main no pueden compartirlo.
  keyName: Names.uniqueResourceName(geoStack, { maxLength: 60 }),
  noExpiry: true,
  restrictions: {
    allowActions: ['geo-maps:GetTile', 'geo-maps:GetStaticMap'],
    allowResources: [`arn:aws:geo-maps:${geoStack.region}::provider/default`],
    allowReferers: [
      'https://main.d1u13qwtnbl9gt.amplifyapp.com/*',
      'http://localhost:5173/*',
    ],
  },
});
// CloudFormation no devuelve el valor de la llave; se lee una vez al desplegar.
const valorLlave = new AwsCustomResource(geoStack, 'ValorLlaveMapa', {
  onUpdate: {
    service: 'Location',
    action: 'DescribeKey',
    parameters: { KeyName: llaveMapa.keyName },
    physicalResourceId: PhysicalResourceId.of(llaveMapa.keyName),
  },
  policy: AwsCustomResourcePolicy.fromStatements([
    new PolicyStatement({
      actions: ['geo:DescribeKey'],
      resources: [llaveMapa.attrArn],
    }),
  ]),
});
backend.addOutput({
  custom: {
    mapa: {
      region: geoStack.region,
      llave: valorLlave.getResponseField('Key'),
    },
  },
});
